// Follow the controller on the simulation clock. Nothing here steers a
// cable, extends a hit window, spends gas or changes the camera.
import { V, clamp, decay, deltaAngle, lerp, pi, sat, smooth } from "../shared.mjs";

const pulse = (u) => Math.sin(pi * sat(u));
export const strikeDuration = 0.158;
export function firstContactFraction(a) {
  return a.move !== "crosscut" ? 1 : a.double ? 2 / 7 : 2 / 3;
}

export function resetFlight(p) {
  p.surface = p.floor;
  p.flightState = {
    age: 0,
    descentAge: 0,
    lineAge: 0,
    lineLoad: 0,
    lineBrake: 0,
    gather: 0,
    gait: p.phase,
    strideSpeed: 0,
    yaw: p.yaw,
    turn: 0,
    look: 0,
    bank: 0,
    pull: 0,
    pullRate: 0,
    weightRate: 0,
    descent: 0,
    flinchRate: 0,
    sleeve: 0,
    glove: 0,
    counter: 0,
    trailingFoot: 0,
    shoulderLoad: 0,
    flinch: 0,
    reach: 0,
    lead: 0,
    accelerate: 0,
    shift: 0,
    bankLoad: 0,
    foot: 0,
    lift: 0,
    rush: 0,
    burst: 0,
    weight: 0,
    run: 0,
    brace: 0,
    wind: [new V(), new V(), new V()],
    action: null,
    outgoing: null,
    swung: 0,
    hand: 1,
    unplant: 0,
    landing: 0,
    approach: null,
    skim: false,
  };
}

// A pass ends when the controller lets go of the line. The body takes
// another fraction of a second to unwind, even if another pass has begun.
function release(a) {
  return a.move === "vault" ? 0.28 : a.move === "cyclone" ? 0.37 : a.move === "strike" ? 0.34 : 0.32;
}
function advanceStroke(f, p, e, dt) {
  let a = f.action;
  if (f.outgoing) {
    f.outgoing.age += dt;
    if (f.outgoing.age > f.outgoing.end) f.outgoing = null;
  }
  if (a) {
    a.age += dt;
    if (a.age > a.end) a = f.action = null;
  }
  const pass = p.pass;
  const special = pass?.move && !pass.age;
  const strike = p.swing && p.swing < f.swung;
  if (special || strike || (p.swing && !f.swung)) {
    f.outgoing = a;
    const move = pass?.move || "strike";
    a = f.action = {
      move,
      age: 0,
      duration: pass?.duration ?? (p.counter ? Math.max(0.112, p.counter.remaining) : strikeDuration),
      dir: (pass?.dir ?? f.hand) * (pass?.second ? -1 : 1),
      double: !!pass?.double,
      low: !!pass && (pass.direct ? !!pass.low : !!e.low),
      locked: !!pass,
      heading: pass?.heading ?? pi - e.yaw,
      height: pass?.level != null ? -pass.level : pass?.low || (e.low && !pass?.direct) ? -0.51 : 0.84,
    };
    a.end = a.duration + release(a);
    f.hand = -a.dir;
  }
  f.swung = p.swing;
  if (a && pass && a.locked) {
    a.age = pass.age;
    a.heading += deltaAngle(a.heading, pass.heading ?? pi - e.yaw);
    if (a.low && a.move === "crosscut") a.height = clamp(e.nape.y - p.pos.y, -1.4, -0.42);
  }
  return a;
}
// Weight the incoming and outgoing actions independently. A fast second
// input can arrive before the first recovery has finished.
export function strokeWeight(a) {
  if (!a) return 0;
  const enter = a.move === "strike" ? 0.129 : a.move === "crosscut" ? 0.173 : 0.149;
  const cancel = a.cancel == null ? 1 : 1 - smooth((a.age - a.cancel) / 0.14);
  return (
    cancel * smooth(a.age / enter) * (1 - smooth((a.age - a.duration - 0.027) / (a.end - a.duration - 0.027)))
  );
}
export function firstContact(a) {
  return a.duration * firstContactFraction(a);
}
export function strokeTime(a) {
  const first = firstContact(a);
  return a.double && a.age > 2 * first ? a.age - 3 * first : a.age - first;
}

// A critically damped response keeps position *and velocity* continuous
// across a release or a quick re-hook. Integrate on the fixed game clock so
// a replay, a missed render and a high refresh display see the same pose.
function response(f, angle, speed, target, rate, dt) {
  const offset = f[angle] - target;
  const slope = f[speed] + rate * offset;
  const drag = Math.exp(-rate * dt);
  f[angle] = target + (offset + slope * dt) * drag;
  f[speed] = (f[speed] - rate * slope * dt) * drag;
}
function lineResponse(f, attached, dt) {
  response(f, "pull", "pullRate", attached ? 1 : 0, attached ? 29 : 19, dt);
  f.sleeve = lerp(f.sleeve, f.pull, decay(20, dt));
  f.glove = lerp(f.glove, f.sleeve, decay(17, dt));
}

export function advanceFlight(p, e, dt) {
  const f = p.flightState,
    v = p.vel;
  const a = advanceStroke(f, p, e, dt);
  const atPart = p.finishedPass;
  if (atPart && a?.locked) {
    const point = atPart.contact;
    a.age = a.duration;
    a.height = point.y - p.pos.y;
    a.heading += deltaAngle(a.heading, Math.atan2(point.x - p.pos.x, p.pos.z - point.z));
  }
  p.finishedPass = null;
  // A glancing roof contact can outlast a pass by one tick.
  f.skim = !!p.land && (!!p.pass || !!atPart || f.skim);
  if ((p.land && !f.skim) || p.stun) {
    if (a && a.cancel == null) a.cancel = a.age;
    if (f.outgoing && f.outgoing.cancel == null) f.outgoing.cancel = f.outgoing.age;
  }
  // Brushing a roof mid-pass is not a planted landing. Solving an
  // upright crouch halfway through a roll would reverse the spin.
  if (p.land && !f.skim) {
    // Capture the last descent frame. Once grounded, vertical speed is
    // zero and the normal flight controller releases its brace rapidly.
    if (!f.unplant || f.landing > p.land)
      f.approach = { drop: f.descent, prepare: p.prepare, age: p.dropAge };
    f.landing = p.land;
    f.unplant = 1;
  } else if (f.unplant > 0) {
    // Crossing the edge of a pitched roof can take the support away
    // before the scout has risen from the crouch.
    f.landing += dt;
    f.unplant = Math.max(0, f.unplant - dt / 0.11);
    if (!f.unplant) f.approach = null;
  }
  // Aim into a pass before its closest point. A bearing taken from a
  // near-zero radius turns wildly when the scout crosses the target.
  let face = p.yaw;
  if (a?.locked && a.move !== "vault") {
    const time = strokeTime(a);
    const lock = smooth((time + 0.24) / 0.17) * (1 - smooth((time - 0.07) / 0.19));
    face += lock * deltaAngle(face, a.heading);
  }
  // Keep the pelvis moving through reversals. A short lead on the head
  // and different response times for the trailing leg and arms give the
  // silhouette a sense of weight when changing direction.
  const diff = deltaAngle(f.yaw, face);
  const rate = clamp(diff * 24, -10.8, 10.8);
  f.turn = lerp(f.turn, rate, decay(37, dt));
  f.yaw += f.turn * dt;
  // Reeling out of free fall resets the controller's drop timer.
  // Keep the arm and leg phases running until the pose has faded.
  f.descentAge = p.drop > 0.001 ? (f.descentAge || Math.max(0, p.dropAge - dt)) + dt : 0;
  const air = p.ground && !p.pass ? 0 : 1;
  const along = v.x * Math.sin(f.yaw) - v.z * Math.cos(f.yaw);
  const reach = p.cable === "roof" ? +!!p.roof[0] - +!!p.roof[1] : p.dir;
  // With two roof anchors the last leading arm stays in front. Running
  // phase keeps advancing in the controller, even during a long swing.
  const side = p.cable ? reach || Math.sign(f.lead) || -Math.sign(Math.sin(p.phase)) || 1 : f.lead;
  const wind = f.wind;
  wind[0].lerp(v, decay(24, dt));
  wind[1].lerp(wind[0], decay(13, dt));
  wind[2].lerp(wind[1], decay(10, dt));
  f.age = air ? f.age + dt : 0;
  f.lineAge = p.cable ? f.lineAge + dt : 0;
  // The hand follows the tension after the line has disappeared.
  // A second hook can arrive before the first braking arc is over.
  f.lineLoad = lerp(f.lineLoad, pulse(f.lineAge / 0.67), decay(32, dt));
  f.lineBrake = lerp(f.lineBrake, pulse((f.lineAge - 0.48) / 0.57), decay(32, dt));
  f.gather = lerp(f.gather, pulse(f.age / 0.34), decay(35, dt));
  // Propulsion should not accelerate a half-completed running stride.
  // A skid carries both boots together. Don't run a 35 m/s sprint cycle
  // underneath a slide or spin the knees as it blends out.
  f.strideSpeed = air || p.skate ? f.strideSpeed * Math.exp(-dt * 14) : Math.min(10.3, Math.hypot(v.x, v.z));
  f.gait += f.strideSpeed * dt * 1.49;
  response(f, "weight", "weightRate", air, air ? 21 : 24, dt);
  f.weight = sat(f.weight);
  // Carry the current arm spread for a moment when a fresh hook or
  // boost interrupts a fall. The physics and input remain instantaneous.
  f.descent = lerp(f.descent, p.drop || 0, decay(36, dt));
  const pace = sat(f.strideSpeed / 9) * (1 - air);
  f.accelerate = lerp(f.accelerate, clamp((pace - f.run) * 1.65, -1, 1), decay(11, dt));
  f.run = lerp(f.run, pace, decay(air ? 8 : 15, dt));
  f.shift = lerp(f.shift, clamp(f.turn / 7, -1, 1) * f.run, decay(8, dt));
  f.bankLoad = lerp(
    f.bankLoad,
    clamp((v.x - wind[2].x) * Math.cos(f.yaw) + (v.z - wind[2].z) * Math.sin(f.yaw), -14, 14) / 14,
    decay(11, dt),
  );
  f.rush = lerp(f.rush, sat(Math.max(along * 0.7, v.length() * 0.62) / 22), decay(12, dt));
  f.look = lerp(f.look, clamp(-diff, -0.74, 0.74), decay(15, dt));
  f.lift = lerp(f.lift, clamp(v.y / 16, -1, 1), decay(9, dt));
  f.burst = lerp(f.burst, p.dash ? 1 : 0, decay(p.dash ? 22 : 8, dt));
  f.bank = lerp(f.bank, clamp(p.lean * 0.82 - f.turn * 0.09, -1, 1), decay(10, dt));
  lineResponse(f, !!p.cable, dt);
  response(f, "flinch", "flinchRate", (p.stun || 0) * 2.4, 35, dt);
  f.shoulderLoad = lerp(f.shoulderLoad, f.bankLoad, decay(15, dt));
  f.counter = lerp(f.counter, f.bank, decay(9, dt));
  f.lead = lerp(f.lead, side, decay(18, dt));
  f.reach = lerp(f.reach, f.lead, decay(16, dt));
  f.foot = lerp(f.foot, f.reach, decay(10, dt));
  f.trailingFoot = lerp(f.trailingFoot, f.foot, decay(12, dt));
  const onLine = p.cable === "titan" && !p.pass;
  f.brace = lerp(f.brace, onLine ? smooth((9 - p.dist) / 5) : 0, decay(12, dt));
  // Load the back shoulder before committing to the pass. Maintain
  // that side for the first frames after letting go of the cable.
  const close = onLine ? smooth((10.5 - p.dist) / 5.5) : 0;
  f.prep = lerp(f.prep || 0, close * p.dir, decay(onLine ? 12 : a?.locked ? 4 : 10, dt));
}
