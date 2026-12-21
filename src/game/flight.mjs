// Follow the controller on the simulation clock. Nothing here steers a
// cable, extends a hit window, spends gas or changes the camera.
import { aerialCut } from "./strike-drive.mjs";
import { carriesLanding, readEdge } from "./parkour.mjs";
import { secondsToLanding } from "../world/approach.mjs";
import { samplePace, sprintRate, trackStep } from "../animation/scout-pace.mjs";
import { curve } from "../animation/tracks.mjs";
import { wallBearing } from "../animation/scout-wall.mjs";
import { startLanding, stepLanding, landingSpeed } from "../animation/scout-landing.mjs";
import { stepTravel } from "../animation/scout-flow.mjs";
import { stepExpression } from "../animation/scout-expression.mjs";
import { swingBearing } from "../animation/scout-rigging.mjs";
import { aerialBeats } from "../animation/scout-flight.mjs";
import { advanceCorkscrew } from "../animation/corkscrew.mjs";
import { advanceWake } from "./slipstream.mjs";
import { followHooks, pinPair } from "./cables.mjs";
import { projectCollar } from "../characters/collar.mjs";
import { guidedPoint } from "./zones.mjs";
import { V, clamp, decay, deltaAngle, lerp, pi, tau, sat, smooth } from "../shared.mjs";

const pulse = (u) => Math.sin(pi * sat(u));
export const strikeDuration = 0.158;
export const followTime = { delay: 0.037, turn: 0.615, settle: 1.15 };
export function turnPhase(a, age = a.age) {
  return (age - a.duration - followTime.delay) / (a.exit?.turn ?? followTime.turn);
}
export function firstContactFraction(a) {
  return a.move !== "crosscut" ? 1 : a.double ? 2 / 7 : 2 / 3;
}

export function resetFlight(p) {
  p.surface = p.floor;
  p.flightState = {
    age: 0,
    descentAge: 0,
    lineAge: 0,
    jumpAge: 2,
    jumpSide: 1,
    evadeAge: 2,
    evadeSide: 1,
    lateral: 0,
    drive: 0,
    arc: 0,
    punch: 0,
    reelAge: 0,
    releaseAge: 1,
    releaseSide: 1,
    releaseDrive: 0,
    catchLoad: 0,
    reelStretch: 0,
    reelGather: 0,
    reelSwing: 0,
    reelSweep: 0,
    lineLoad: 0,
    lineBrake: 0,
    tension: 0,
    coil: 0,
    coilRate: 0,
    trail: 0,
    torque: 0,
    torqueRate: 0,
    unwind: 0,
    stretch: 0,
    stretchRate: 0,
    burstRate: 0,
    climb: 0,
    jetSide: 1,
    dive: 0,
    diveAge: 0,
    unroll: 0,
    brake: 0,
    brakeRate: 0,
    climbAge: 0,
    slideAge: 0,
    slideSide: 1,
    skid: 0,
    skidRate: 0,
    skimStep: 0,
    skimRate: 0,
    preparation: 0,
    touchdown: 0,
    touchdownRate: 0,
    bladeGap: 1,
    bladeGuard: 0,
    tensionRate: 0,
    hangRate: 0,
    inclineRate: 0,
    sideRate: 0,
    hang: 0,
    hangingKnee: 0,
    sidePull: 0,
    follow: 0,
    incline: 0,
    recoil: 0,
    recoilRate: 0,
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
    focusLoad: 0,
    highGuard: 0,
    openGuard: 0,
    openRate: 0,
    prep: 0,
    prepRate: 0,
    drawAge: 0,
    low: 0,
    flank: 0,
    clearance: 0,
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
    if (a?.exit?.roll && a.cancel == null) a.cancel = a.age;
    f.outgoing = a;
    const move = pass?.move || "strike";
    a = f.action = {
      move,
      age: 0,
      duration: pass?.duration ?? (p.counter ? Math.max(0.112, p.counter.remaining) : strikeDuration),
      dir: (pass?.dir ?? f.hand) * (pass?.second ? -1 : 1),
      double: !!pass?.double,
      paired: !!pass?.paired,
      form: pass?.form,
      launch: pass?.launch,
      drive: pass?.drive,
      wide: !!pass?.wide,
      crowd: !!pass?.crowd,
      diving: !!pass?.diving,
      zone: pass?.zone ?? p.zone ?? 0,
      speed: pass?.speed ?? p.vel.length(),
      clearance: f.clearance,
      inverted: pass ? 0 : f.dive,
      ground: p.ground && !pass,
      reach: pass?.reach || 0,
      low: !!pass && (pass.direct ? !!pass.low : !!e.low),
      locked: !!pass,
      prone: !!pass?.direct && !pass.zone,
      heading: pass?.heading ?? pi - e.yaw,
      height: pass?.level != null ? -pass.level : pass?.low || (e.low && !pass?.direct) ? -0.51 : 0.84,
    };
    // A slash in open air has no contact to constrain the wrist.
    // Remember the incoming angle once, even when releasing the line
    // during the cut. A fresh target pass owns its own contact solve.
    a.flying =
      !pass &&
      !p.counter &&
      !p.ground &&
      !p.land &&
      (p.free || f.assisted) &&
      p.cable !== "titan" &&
      f.weight > 0.58 &&
      f.dive < 0.13 &&
      !f.rollAngle &&
      a.speed > 14;
    if (a.flying) a.lift = clamp((p.pitch || 0) * 1.09 + p.vel.y / 32, -1, 1);
    a.corner =
      pass && move === "strike"
        ? smooth((Math.abs(deltaAngle(f.yaw, a.heading)) - 1.24) / 1.1) * smooth((a.speed - 29) / 17)
        : 0;
    a.end = a.duration + release(a);
    f.hand = -a.dir;
  }
  f.swung = p.swing;
  if (a && pass && a.locked) {
    if (pass.duration && a.duration !== pass.duration) {
      a.duration = pass.duration;
      a.end = a.duration + release(a);
    }
    a.age = pass.age;
    if (pass.slope != null) {
      a.slope = pass.slope;
      a.reach = pass.reach;
      a.height = 0.84 - Math.sin(a.slope) * (1.04 + a.reach);
    }
    a.heading += deltaAngle(a.heading, pass.heading ?? pi - e.yaw);
    if (a.low && a.move === "crosscut") {
      const height = clamp(e.nape.y - p.pos.y, -1.4, -0.42);
      a.level = lerp(a.level ?? height, height, decay(37, dt));
      a.height = height;
    }
  }
  return a;
}
// A fast approach carries steady angular momentum through the middle
// three quarters of the draw. Ease into and out of that velocity in an
// eighth of the available time. The contact tick remains fixed.
const fastEntry = curve([
  [0, 0],
  [1 / 8, 1 / 14, 8 / 7],
  [7 / 8, 13 / 14, 8 / 7],
  [1, 1],
]);
// Weight the incoming and outgoing actions independently. A fast second
// input can arrive before the first recovery has finished.
export function strokeWeight(a) {
  if (!a) return 0;
  // A free slash out of an inverted power dive must first bring the
  // shoulders back over the belt. Finish before the original hit tick.
  const enter = a.drive
    ? a.drive.overhead
      ? 0.174
      : 0.105
    : a.move === "strike"
      ? 0.129 + 0.013 * (a.corner || 0) + 0.02 * (a.inverted || 0)
      : a.move === "crosscut"
        ? 0.173
        : 0.149;
  const cancel = a.cancel == null ? 1 : 1 - smooth((a.age - a.cancel) / 0.14);
  const t = a.age / enter;
  const fast = a.move === "strike" && !a.ground && a.speed > 24 ? smooth((a.speed - 24) / 18) : 0;
  const rate = aerialCut(a) ? Math.max(0.6, fast) : fast;
  const draw = rate ? lerp(smooth(t), fastEntry(t), rate) : smooth(t);
  return cancel * draw * (1 - smooth((a.age - a.duration - 0.027) / (release(a) - 0.027)));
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
function lineResponse(f, cable, dt) {
  // The outgoing cast still has angular velocity when a second hook
  // arrives. Feed the belt the changing reel pressure, so a new catch
  // cannot bring an overhead blade to a dead stop on its input frame.
  const reels = cable === "titan" ? null : f.reels;
  const pull = reels ? reels.manual : cable ? 1 : 0;
  const rate = reels ? (cable ? 23 : 14.5) : cable ? 29 : 17.8;
  response(f, "pull", "pullRate", pull, rate, dt);
  f.sleeve = lerp(f.sleeve, f.pull, decay(20, dt));
  f.glove = lerp(f.glove, f.sleeve, decay(17, dt));
}

// The harness pulls at the pelvis. Estimate its load from the change in
// world velocity along the tether, including gravity that the cable
// supports. Both anchors share a single centre of pull in the controller.
const rope = new V(),
  change = new V();
function suspension(f, p, e, dt) {
  let point;
  if (p.cable === "roof") {
    const [a, b] = p.roof;
    const left = a?.line?.guide ?? a;
    const right = b?.line?.guide ?? b;
    point = left && right ? rope.copy(left).lerp(right, 0.5) : left || right;
  } else if (p.cable === "titan" && e) {
    point = guidedPoint(p, e);
    pinPair((f.sockets ??= [new V(), new V()]), p, e);
  }
  let rise = 0,
    across = 0,
    load = 0,
    brake = 0,
    shear = 0;
  if (point) {
    rope.subVectors(point, p.pos);
    rope.y -= 0.91;
    rope.normalize();
    rise = rope.y;
    across = -Math.cos(f.yaw) * rope.x - Math.sin(f.yaw) * rope.z;
    // The time constants of the first two wind samples differ by 1/13s.
    change.subVectors(f.wind[0], f.wind[1]).multiplyScalar(13);
    change.y += 23;
    const pull = Math.max(0, change.dot(rope));
    const radial = p.vel.dot(rope);
    const transverse = Math.max(0, p.vel.lengthSq() - radial * radial);
    // A catch behind the belt reverses momentum. Measure approach
    // along the new line before the controller can finish turning.
    const incoming = f.wind[2];
    const closing = incoming.dot(rope);
    brake = smooth((-closing - 1.8) / 19);
    const sideways = incoming.x * rope.z - incoming.z * rope.x;
    shear = clamp(-sideways / 24, -1, 1);
    load = smooth(f.lineAge / 0.107) * sat(0.13 + pull / 112 + transverse / 1550);
  }
  // The line acts close to the centre of mass. Rotate the chest
  // toward the new tangent, while the feet finish the old arc.
  // The scout tucks into a tighter arc near a moving target.
  // Keep the wider recovery for travel through open streets.
  const capture = smooth(f.lineAge / 0.075) * (p.cable === "titan" ? 0.52 : 1);
  response(f, "coil", "coilRate", brake * capture, point ? 24 : 15, dt);
  response(f, "torque", "torqueRate", shear * capture, point ? 22 : 14, dt);
  f.trail = lerp(f.trail, f.coil, decay(11, dt));
  f.unwind = lerp(f.unwind, f.torque, decay(8.6, dt));
  const glide = !p.ground && !p.cable && !p.pass ? smooth((p.vel.length() - 11) / 25) : 0;
  response(f, "stretch", "stretchRate", glide, 19, dt);
  response(f, "tension", "tensionRate", load, point ? 28 : 20, dt);
  response(f, "hang", "hangRate", Math.max(0, rise) * (0.55 + 0.45 * load), 26, dt);
  response(f, "incline", "inclineRate", rise, 19, dt);
  response(f, "sidePull", "sideRate", across * (0.46 + 0.54 * load), point ? 26 : 18, dt);
  // Lag the boots and elbows through a direction change. Shoulder recoil
  // follows the change in belt load, so a slack release barely registers.
  response(f, "recoil", "recoilRate", f.tension - load, 22, dt);
  f.hangingKnee = lerp(f.hangingKnee, f.hang, decay(8.7, dt));
  f.follow = lerp(f.follow, f.sidePull, decay(8.1, dt));
}

// Crossing an eave can raise the support height by an entire storey in
// one tick. Spot the landing several metres ahead of a fast dive. Only
// the animation sees this estimate. Contacts still use the actual roof.
function spotLanding(p, f, district, dt) {
  const { pos, vel } = p;
  const down = -vel.y;
  let remaining = Infinity;
  let preview = 0;
  // Letting go on final approach cannot undo a diving pilot's
  // momentum. Keep spotting the same landing until lift takes over.
  const coasting = !p.cable && !p.ground && f.dive > 0.13 && pos.y - p.floor < 0.32 * down;
  if ((p.plunge || coasting) && down > 4) {
    remaining = (pos.y - p.floor) / down;
    if (district && Math.hypot(vel.x, vel.z) > 5.2) {
      for (let i = 1; i <= 4; i++) {
        const t = 0.069 * i;
        if (remaining < t) break;
        const y = district.surface(pos.x + t * vel.x, pos.z + t * vel.z, 0.29);
        if (y < p.floor + 0.73 || y > pos.y) continue;
        remaining = Math.min(remaining, Math.max(t, (pos.y - y) / down));
        preview = 0.84 * smooth(1 - remaining / 0.29);
      }
    }
  }
  // Keep a sword raised for a moment as the rear foot leaves a roof.
  // Approaching the next eave, sample the blade's line ahead of the
  // controller so the shoulder can lift before the support changes.
  const gap = pos.y - (p.surface ?? p.floor);
  let bladeGap = gap;
  if (district && gap > 0.07 && vel.x * vel.x + vel.z * vel.z > 49) {
    for (let i = 1; i <= 3; i++) {
      const t = i * 0.024;
      const height = district.surface(pos.x + t * vel.x, pos.z + t * vel.z, vel.y > 0 ? 0.46 : 0.29);
      const step = pos.y + t * vel.y - height;
      if (step < -0.55 || step > 0.66) continue;
      bladeGap = Math.min(bladeGap, Math.max(0, step) + 4.6 * t);
    }
  }
  // A fast climb can briefly lose the roof between successive probes.
  // Let the arm rest only when the elbow has cleared the whole eave.
  const leave = f.push && !p.ground ? smooth(f.age / 0.051) : 1;
  const reach = dt * (7 + 0.17 * Math.max(0, vel.y)) * leave;
  f.bladeGap = Math.min(1, gap, clamp(bladeGap, f.bladeGap - dt * 21, f.bladeGap + reach));
  // One low roof sample can arrive between two clear ones. Carry the
  // shoulder through the gap and retain bladeGap for exact tip clearance.
  const guard = smooth((0.96 - f.bladeGap) / 0.69);
  f.bladeGuard = lerp(f.bladeGuard, guard, decay(guard > f.bladeGuard ? 46 : 34, dt));
  const unroll = smooth(1 - remaining / 0.53);
  f.unroll = lerp(f.unroll, unroll, decay(unroll ? 26 : 12, dt));
  response(f, "brake", "brakeRate", preview, preview ? 37 : 17, dt);
}

const landingSite = { support: null };
export function advanceFlight(p, e, dt, district, input) {
  const f = p.flightState,
    v = p.vel;
  // Narrow the two trailing edges on approach and hold them tucked
  // until the tips have passed the supply valve.
  const spare = district?.supply;
  f.narrow = 0;
  if (spare && !spare.spent && p.pos.distanceToSquared(spare.pos) < 3.6 ** 2) {
    const toX = spare.pos.x - p.pos.x,
      toZ = spare.pos.z - p.pos.z;
    const across = Math.abs(toX * v.z - toZ * v.x) / Math.max(1, Math.hypot(v.x, v.z));
    f.narrow = smooth((3.6 - p.pos.distanceTo(spare.pos)) / 1.5) * smooth((1.44 - across) / 0.29);
  }
  const a = advanceStroke(f, p, e, dt);
  // Crossing a roof edge can replace the ground plane in one tick.
  // Read the trajectory early enough to reach with one foot first.
  // A dive has its own high-speed unroll and braking path below.
  const approach =
    !p.ground &&
    !p.pass &&
    !p.plunge &&
    !p.dash &&
    !p.cable &&
    !p.stun &&
    v.y < -3 &&
    f.dive < 0.04 &&
    f.weight > 0.35;
  const toFloor = approach ? secondsToLanding(p, district, landingSite) : Infinity;
  readEdge(p, district, toFloor, landingSite.support, input?.z, dt);
  // A fast, low pass can turn into a slide within a few strides.
  // Let the lead heel pass the hips before the real impact, without
  // entering a skid or adding friction on the strength of a forecast.
  const street = f.travel?.skirtSide && p.floor < 0.35;
  const downhill = f.facade?.approach && !f.ledge && v.y < -18 && p.floor > 0.35;
  const brace =
    f.assisted &&
    (street || downhill) &&
    input?.z > 0.4 &&
    toFloor < 0.188 &&
    carriesLanding(v, -v.y + 23 * toFloor, p.floor) &&
    !f.vault &&
    !p.jet &&
    !p.kick;
  const leadFoot = brace
    ? downhill
      ? 0.5 * smooth(f.facade.age / 0.066)
      : 0.46 * smooth((0.19 - toFloor) / 0.18)
    : 0;
  if (brace || p.skate) {
    f.skimStep = lerp(f.skimStep, leadFoot, decay(p.skate ? 5.6 : 27, dt));
    f.skimRate = 0;
  } else response(f, "skimStep", "skimRate", 0, 34, dt);
  const pot = toFloor < 0.27 && landingSite.support?.fixture === "chimney";
  f.aimStack = pot && !input?.x && !input?.z ? landingSite.support : null;
  const prepare =
    smooth((0.398 - toFloor) / 0.327) * smooth((-v.y - 3) / 11) * smooth((Math.hypot(v.x, v.z) - 7) / 17);
  response(f, "touchdown", "touchdownRate", prepare, 31, dt);
  f.preparation = lerp(f.preparation, Math.max(p.prepare || 0, 0.86 * f.touchdown), decay(52, dt));
  // Keep the cut intact through contact. A new movement can take
  // over the follow-through once the leading edge has passed.
  if (
    f.assisted &&
    a?.exit &&
    !a.exit.cork &&
    !a.exit.sweep &&
    (p.cable === "roof" || p.jet || p.plunge || p.kick || p.dash)
  )
    a.redirect ??= a.age;
  const atPart = p.finishedPass;
  if (atPart && a?.locked) {
    const point = atPart.contact;
    if (atPart.slope != null) {
      a.slope = atPart.slope;
      a.reach = atPart.reach;
    }
    a.age = a.duration;
    a.exit = atPart.follow;
    if (a.exit) a.end = a.duration + followTime.delay + (a.exit.turn ?? followTime.turn) * followTime.settle;
    a.height = point.y - p.pos.y;
    a.heading += deltaAngle(a.heading, Math.atan2(point.x - p.pos.x, p.pos.z - point.z));
  }
  // Aim the cutting edge at the outside of a folding collar. Sample the
  // approach as well as contact, then carry that offset through release.
  if (a?.locked && !a.zone && a.move === "strike" && !a.prone && (p.pass || atPart) && e) {
    if (e.model.profile.collar) projectCollar(e.model, e.nape, (a.collar ??= new V())).sub(e.nape);
    if (e.low) {
      const elevation = (e.nape.y - e.pivot.y) / Math.max(1e-6, e.nape.distanceTo(e.pivot));
      a.pawDrop = 0.115 * smooth((0.405 - elevation) / 0.132);
    }
  }
  p.finishedPass = null;
  // A glancing roof contact can outlast a pass by one tick.
  f.skim = !!p.land && (!!p.pass || !!atPart || f.skim);
  const brake = a?.exit?.roll && (p.skate || (p.plunge && p.pos.y - p.floor < 3 - 0.52 * v.y));
  if ((p.land && !f.skim) || p.stun || brake) {
    if (a && a.cancel == null) a.cancel = a.age;
    if (f.outgoing && f.outgoing.cancel == null) f.outgoing.cancel = f.outgoing.age;
  }
  // Brushing a roof mid-pass is not a planted landing. Solving an
  // upright crouch halfway through a roll would reverse the spin.
  if (p.land && !f.skim) {
    // Capture the last descent frame. Once grounded, vertical speed is
    // zero and the normal flight controller releases its brace rapidly.
    if (!f.unplant || f.landing > p.land)
      f.approach = {
        drop: f.descent,
        prepare: f.preparation,
        age: p.dropAge,
        stance: p.land,
        stop: startLanding(f, p, input, dt),
      };
    if (p.ground) f.approach.stance = p.land;
    f.landing = p.land;
    f.unplant = 1;
  } else if (f.unplant > 0) {
    // Crossing the edge of a pitched roof can take the support away
    // before the scout has risen from the crouch.
    f.landing += dt;
    f.unplant = Math.max(0, f.unplant - dt / 0.11);
    if (!f.unplant) f.approach = null;
  }
  stepLanding(f, p, input, dt);
  // Aim into a pass before its closest point. A bearing taken from a
  // near-zero radius turns wildly when the scout crosses the target.
  let face = wallBearing(f, p, district, dt, swingBearing(f, p, p.yaw), input);
  if (a?.locked && a.move !== "vault") {
    const time = strokeTime(a);
    const lock = smooth((time + 0.24) / 0.17) * (1 - smooth((time - 0.07) / 0.19));
    face += lock * deltaAngle(face, a.heading);
    if (a.exit) {
      const lead = smooth((time - 0.052) / 0.27) * (1 - smooth((time - 0.38) / 0.25));
      face += lead * deltaAngle(face, Math.atan2(v.x, -v.z));
    }
  }
  // Keep the pelvis moving through reversals. A short lead on the head
  // and different response times for the trailing leg and arms give the
  // silhouette a sense of weight when changing direction.
  const steering = p.ground && !a && !p.stun && !p.cable && !p.dash && !p.skate && (!e || p.dist >= 5);
  const revise = steering && f.setoff?.cancel && f.lane != null;
  const redirect = revise || (steering && f.cutback?.cancel && (input?.x || input?.z));
  const corner = steering && f.running && Math.hypot(v.x, v.z) > 2.6;
  if (corner || redirect) face = Math.atan2(v.x, -v.z);
  // When the first step is abandoned, the direction of the remaining
  // momentum can point to the wrong side of a half-turn. Spot the new
  // lane while the run accelerates into it.
  if (revise) face = f.lane + deltaAngle(f.lane, face) * smooth((Math.hypot(v.x, v.z) - 4.2) / 3.7);
  const gather = f.gatherStep;
  if (steering && gather && !gather.redirect && !gather.release) {
    // Let the boots close under the waist before reorienting to the view.
    // The small resting steps can then keep up with the shoulders.
    const gap = deltaAngle(gather.yaw, face);
    const arc = smooth((gather.age - 0.312) / (0.274 + Math.abs(gap) * 0.14));
    face = gather.yaw + gap * arc;
  }
  const diff = deltaAngle(f.yaw, face);
  // A loaded line can take the fighter past the shoulder facing
  // the opposite way. Complete the turn over the draw so the wrist
  // can still reach the nape at the original contact time.
  // A tightening reel can leave very little speed but more than a
  // quarter turn to go. Spend the burst getting both shoulders around
  // before contact instead of stretching the rear wrist to compensate.
  const shoulder = aerialCut(a) ? smooth((Math.abs(diff) - 0.64) / 1.62) : 0;
  const spin =
    a && !a.zone && !a.low
      ? Math.max(a.corner || 0, shoulder) * (1 - smooth((strokeTime(a) + 0.026) / 0.062))
      : 0;
  const limit = revise ? 23 : redirect || corner ? 17.2 : 10.8 + 13.8 * spin;
  const rate = clamp(diff * (corner ? 33 : 24 + 9 * spin), -limit, limit);
  f.turn = lerp(f.turn, rate, decay(redirect ? 68 : corner ? 55 : 37 + 15 * spin, dt));
  const turn = f.cutback || f.setoff;
  if (dt && turn?.lock) {
    f.turn = lerp(f.turn, deltaAngle(f.yaw, turn.face) / dt, turn.lock);
  }
  f.yaw += f.turn * dt;
  // Carry sprint posture through the temporary loss of speed in a
  // lateral cut. Releasing movement still enters the ordinary stop.
  const bend = corner ? smooth((Math.abs(f.turn) - 2) / 7) * smooth((f.run - 0.39) / 0.34) : 0;
  f.cornerLoad = lerp(f.cornerLoad || 0, bend, decay(bend ? 25 : 17, dt));
  // Reeling out of free fall resets the controller's drop timer.
  // Keep the arm and leg phases running until the pose has faded.
  // On a brief rehook keep the old descent moving until it fades. A
  // true second descent after a boost gets a fresh catch, even if a tiny
  // fraction of the previous fall is still present.
  if (p.dropAge > 0 && p.dropAge <= dt * 1.5 && f.descent < 0.048) f.descentAge = p.dropAge;
  else if (p.drop > 0.001 || f.descent > 0.001) f.descentAge += dt;
  else f.descentAge = 0;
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
  advanceWake(f, dt);
  f.age = air ? f.age + dt : 0;
  f.lineAge = p.cable ? f.lineAge + dt : 0;
  const windUp =
    !p.ground && !p.pass && !p.stun && !p.dash && !p.swing && p.divingSlash && p.cable === "titan";
  if (windUp && !f.raisedBlade) f.raisedSide = p.dir;
  // Cancel smoothly if a new target or special takes over mid-draw.
  f.raisedBlade = clamp((f.raisedBlade || 0) + dt * (windUp ? 6.8 : -7.4), 0, 1);
  samplePace(f, p, input, dt);
  aerialBeats(f, p, dt, district);
  advanceCorkscrew(f, p, dt, district, input?.x);
  suspension(f, p, e, dt);
  followHooks(f, p, dt);
  // The hand follows the tension after the line has disappeared.
  // A second hook can arrive before the first braking arc is over.
  f.lineLoad = lerp(f.lineLoad, pulse(f.lineAge / 0.67), decay(32, dt));
  f.lineBrake = lerp(f.lineBrake, pulse((f.lineAge - 0.48) / 0.57), decay(32, dt));
  f.gather = lerp(f.gather, pulse(f.age / 0.34), decay(35, dt));
  // Propulsion should not accelerate a half-completed running stride.
  // A skid carries both boots together. Don't run a 35 m/s sprint cycle
  // underneath a slide or spin the knees as it blends out.
  // Finish the push over the ball of the foot. A ledge can remove
  // support in one tick, but the running arms and knees still have
  // momentum. Ease them out as the harness takes the weight.
  const release = air && f.push ? smooth(f.age / (f.push.cruise ? 0.074 : 0.032)) : 1;
  if (f.push) f.push.release = release;
  f.strideSpeed =
    air || p.skate
      ? f.strideSpeed * Math.exp(-dt * 14 * release)
      : landingSpeed(Math.hypot(v.x, v.z), f.approach?.stop?.run);
  f.gait += f.strideSpeed * dt * (f.cadence ? tau / f.cadence.span : sprintRate);
  response(f, "weight", "weightRate", air * release, air ? 21 : 24, dt);
  f.weight = sat(f.weight);
  // Carry the current arm spread for a moment when a fresh hook or
  // boost interrupts a fall. The physics and input remain instantaneous.
  f.descent = lerp(f.descent, p.drop || 0, decay(36, dt));
  const balancing = f.footing?.stack && !input?.x && !input?.z;
  const pace = air ? f.run * (1 - release) : balancing ? 0 : sat(f.strideSpeed / 9);
  f.accelerate = lerp(f.accelerate, clamp((pace - f.run) * 1.65, -1, 1), decay(11, dt));
  f.run = lerp(f.run, pace, decay(air ? 8 : 15, dt));
  trackStep(f, p, dt);
  f.shift = lerp(f.shift, clamp(f.turn / 7, -1, 1) * f.run, decay(8, dt));
  f.bankLoad = lerp(
    f.bankLoad,
    clamp((v.x - wind[2].x) * Math.cos(f.yaw) + (v.z - wind[2].z) * Math.sin(f.yaw), -14, 14) / 14,
    decay(11, dt),
  );
  f.rush = lerp(f.rush, sat(Math.max(along * 0.7, v.length() * 0.62) / 22), decay(12, dt));
  f.look = lerp(f.look, clamp(-diff, -0.74, 0.74), decay(15, dt));
  f.lift = lerp(f.lift, clamp(v.y / 16, -1, 1), decay(9, dt));
  response(f, "burst", "burstRate", p.dash ? 1 : 0, p.dash ? 40 : 17, dt);
  f.bank = lerp(f.bank, clamp(p.lean * 0.82 - f.turn * 0.09, -1, 1), decay(10, dt));
  // An impact resets the traversal controls before their pose has faded.
  // Keep the old bank through that release, including a canceled dive.
  const sideOfJet = p.bankSide ?? p.springSide ?? 1;
  const jetActive = Math.max(f.climb, f.dive) > 0.01;
  if (!jetActive) f.jetSide = sideOfJet;
  else if (!p.stun) f.jetSide = lerp(f.jetSide, sideOfJet, decay(23, dt));
  f.climbAge = p.jet || f.climb > 0.025 ? f.climbAge + dt : 0;
  f.diveAge = p.plunge || f.dive > 0.025 ? f.diveAge + dt : 0;
  spotLanding(p, f, district, dt);
  // A wall kick can reverse springSide before the old skid fades out.
  // Keep that skid on its planted leg until the transfer is complete.
  if (!f.slideAge) f.slideSide = p.springSide || 1;
  const skid = Math.min(p.slide || 0, f.skid + dt * (f.skimStep > 0.018 ? 5.6 : 9.6));
  if ((f.dive > 0.16 && !p.ground) || f.skidRate) {
    response(f, "skid", "skidRate", p.slide || 0, 61, dt);
    if (f.dive <= 0.16 && Math.abs(f.skidRate) < 0.01) f.skidRate = 0;
  } else {
    f.skid = skid;
    f.skidRate = 0;
  }
  f.slideAge = p.slide > 0.001 || f.brake > 0.001 ? f.slideAge + dt : 0;
  f.climb = lerp(f.climb, p.climbing || 0, decay(24, dt));
  f.dive = lerp(f.dive, p.diving || 0, decay(29, dt));
  lineResponse(f, p.cable, dt);
  response(f, "flinch", "flinchRate", (p.stun || 0) * 2.4, 35, dt);
  f.shoulderLoad = lerp(f.shoulderLoad, f.bankLoad, decay(15, dt));
  f.counter = lerp(f.counter, f.bank, decay(9, dt));
  f.lead = lerp(f.lead, side, decay(18, dt));
  f.reach = lerp(f.reach, f.lead, decay(16, dt));
  f.foot = lerp(f.foot, f.reach, decay(10, dt));
  f.trailingFoot = lerp(f.trailingFoot, f.foot, decay(12, dt));
  const onLine = p.cable === "titan" && !p.pass;
  f.focusLoad = lerp(f.focusLoad, onLine && p.ready ? 1 : 0, decay(p.pass ? 34 : 15, dt));
  // Get the guards up before blue, even on a fast reel. Measure the last
  // few metres of line, not time spent waiting for the player's click.
  const guard =
    onLine && !p.zone && !p.divingSlash
      ? smooth(((p.driveWindow ? 13 : 10) - p.dist) / 3.4) * (1 - smooth((p.focus - 0.17) / 0.21))
      : 0;
  f.highGuard = lerp(f.highGuard, guard, decay(p.pass ? 11 : 21, dt));
  // A longer look lets the swords separate before the click. Let the
  // cable take the weight again if the player holds through the window.
  const open =
    onLine && p.ready && !p.zone && !p.divingSlash
      ? smooth((p.focus - 0.17) / 0.25) * (1 - smooth((p.focus - 0.69) / 0.45))
      : 0;
  // Cutting the wire unloads the harness first. Keep the arc of the
  // open wrist through release, then let the blade stream behind it.
  if (p.pass) {
    f.openGuard *= 1 - decay(aerialCut(p.pass) ? 5 : 25, dt);
    f.openRate = 0;
  } else response(f, "openGuard", "openRate", open, onLine ? 44 : 21, dt);
  f.brace = lerp(f.brace, onLine ? smooth((9 - p.dist) / 5) : 0, decay(12, dt));
  // Load the back shoulder before committing to the pass. Maintain
  // that side for the first frames after letting go of the cable.
  const close = onLine ? smooth(((p.driveWindow ? 13.25 : 10.5) - p.dist) / 4.5) : 0;
  // Anticipate the selected target but keep the committed swing on its
  // original line. Cycling zones can happen right in the middle of a draw.
  const zone = p.zone;
  f.drawAge = Math.abs(f.prep) > 0.025 ? f.drawAge + dt : 0;
  f.low = lerp(f.low, zone === 1 || zone === 2 || (!zone && e?.low) ? 1 : 0, decay(15, dt));
  f.flank = lerp(f.flank, zone === 3 || zone === 4 ? 1 : 0, decay(15, dt));
  f.clearance = lerp(f.clearance, smooth((p.pos.y - p.floor - 1.4) / 6), decay(9, dt));
  // During a target switch, the free arm must first cross the body.
  // Keep speed continuous as the old guard unwinds through neutral.
  const winding = onLine && f.prep * p.dir < 0 && close > 0.08;
  response(f, "prep", "prepRate", close * p.dir, onLine ? (winding ? 16 : 27) : a?.locked ? 12 : 20, dt);
  stepTravel(f, p, dt, input?.z || 0);
  stepExpression(f, dt, strokeWeight(f.action));
}
