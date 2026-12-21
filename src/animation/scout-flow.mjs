// Hip-mounted grapples. A line impulse banks the harness, then the
// knee on that side absorbs it. The shoulders can stay on the tangent
// and either hand is free to draw. No repeating cycle in open flight.
import { aerialCut } from "../game/strike-drive.mjs";
import { stagePounce } from "./scout-pounce.mjs";
import { rebound, stepRebound } from "./scout-rebound.mjs";
import { Quaternion } from "three";
import { V, clamp, decay, lerp, smooth } from "../shared.mjs";
import { armPose, joint, legs } from "./articulation.mjs";
import { stepOrbit, turnBlades } from "./scout-orbit.mjs";
import { spring3, stepSpring } from "./spring.mjs";

const { atan2, hypot, max, min } = Math;
const goal = new V(),
  up = new V(0, 1, 0),
  forward = new V(0, 0, 1);
const q = new Quaternion();

// During a pounce the low spine can lift the hindquarters into the
// scout before the line to the nape has time to follow. Use the live
// pelvis to seat the harness behind the rising back.
// Keep both the reel and the strike cue on the controller trajectory.
function clearHaunch(a, p, dt) {
  const e = p.cable === "titan" && !p.pass && !p.zone && p.hooked;
  const near = e?.low && (e.smash || e.wind > 0.68) && Math.abs(p.angle) > 2.25;
  if (!near && !a.haunch) return;
  goal.setScalar(0);
  if (near) {
    const at = goal.setFromMatrixPosition(e.model.bones.hips.matrixWorld).sub(p.pos);
    const sn = Math.sin(e.yaw),
      cs = Math.cos(e.yaw);
    const depth = at.x * sn + at.z * cs;
    const side = at.x * cs - at.z * sn;
    const width = e.model.profile.body[4] * e.model.scale * e.model.root.scale.x;
    const coverage = (1 - smooth((Math.abs(side) - width) / 0.82)) * (1 - smooth((at.y - 1.56) / 0.74));
    // Lift the inside edge before the belt needs to yield. The middle
    // channel carries this guard, the other two a shift in rider space.
    const guard =
      coverage * smooth((depth + 0.58) / 0.69) * smooth((at.y + 1.79) / 0.62) * smooth((2.13 - depth) / 0.69);
    const gap = clamp(1.82 - depth - 0.16 * side * side, 0, 0.72);
    const seat = coverage * gap * smooth((at.y + 1.08) / 1.52) * smooth((depth + 0.1) / 0.53);
    const yaw = e.yaw + p.yaw;
    goal.set(Math.sin(yaw) * seat, guard, Math.cos(yaw) * seat);
    if (guard || seat) a.haunch ??= spring3(10, 1);
  }
  if (a.haunch) {
    const release = !goal.lengthSq() || goal.y < a.haunch.value.y - 0.005;
    stepSpring(a.haunch, goal, release ? dt * 0.37 : dt);
  }
}

// Hold the hip and the inside boot above the high scapula on a
// lateral reel. In chest space the ridge slopes down to the armpit.
// Follow it as it rotates, leaving the last few ticks for the draw.
const ridge = new V();
function clearShoulder(a, p, dt) {
  const e = p.hooked;
  // Specials and driven passes have their own approach arcs. Decay
  // the last shift instead of chasing a shoulder under the blades.
  const hook = p.pass ? !p.pass.move && !p.pass.direct && !aerialCut(p.pass) : p.cable === "titan";
  if (e?.model.profile.shoulderRidge && hook && !p.zone) {
    const { chest, neck } = e.model.bones;
    const { width: span, depth } = e.model.profile.shoulderRidge;
    chest.getWorldQuaternion(q);
    goal.setFromMatrixPosition(neck.matrixWorld);
    ridge.copy(p.pos).sub(goal);
    ridge.y += 0.96;
    ridge.applyQuaternion(q.invert());
    const { x, y, z } = ridge;
    const width = Math.abs(x);
    const side = smooth((width - 0.39) / 1.56) * (1 - smooth((width - span) / 1.45));
    const along = smooth((z + 5) / 1.65) * (1 - smooth((z + 1.15) / 1.25));
    const rise = smooth((y + 5) / 1.5) * (1 - smooth((y + 0.29) / 1.45));
    const room = clamp(depth - (0.38 * width + 0.42 * y - 0.82 * z), 0, 1.425);
    const open = p.pass ? smooth(((p.pass.duration || 0.158) - p.pass.age) / 0.089) : 1;
    const lift = room * along * rise * side * open;
    if (!lift && !a.ridge) return;
    goal
      .set(Math.sign(x) * 0.38, 0.42, -0.82)
      .applyQuaternion(q.invert())
      .multiplyScalar(lift);
    const shift = (a.ridge ??= new V());
    // The last centimetres unwind on the contact clock, even at
    // low frame rates. Do not filter across the moment of impact.
    const follow = 1 - open * (1 - decay(57, dt));
    shift.lerp(goal, follow);
  } else if (a.ridge) {
    a.ridge.multiplyScalar(1 - decay(18, dt));
    if (a.ridge.lengthSq() < 1e-8) a.ridge = null;
  }
}
export function carryShoulder(m, p, shift) {
  goal.copy(shift).applyAxisAngle(up, p.yaw - Math.PI);
  m.bones.hips.position.addScaledVector(goal, 1 / m.root.scale.y);
}

export function stepTravel(f, p, dt, forward = 0) {
  const target = p.cable === "titan";
  const hooked = target || p.cable === "roof";
  const jump = p.ignition && !p.cable && f.age > f.jumpAge + 0.075 && f.jumpAge < 0.18 && !p.pass;
  const flip = f.pike && f.evadeAge < 0.74;
  if (!f.travel && !hooked && !jump && !flip) return;
  const entering = !f.travel;
  const a = (f.travel ??= {
    harness: spring3(6.4, 1),
    rider: spring3(3.9, 1),
    thread: spring3(4.9, 1),
    legs: spring3(4.6, 0.94),
    heel: spring3(5.8, 1),
    sweep: spring3(4.8, 1),
    skirt: spring3(5.5, 1),
    side: target ? p.dir : f.jumpSide || 1,
    line: 0,
    flight: false,
    weight: 0,
    track: spring3(5.2, 1),
    edge: spring3(5.5, 0.99),
    orbit: spring3(5.4, 1),
    brakePose: spring3(4.1, 1),
    blend: spring3(f.descent > 0.31 ? 2.95 : 4.3, 1),
  });
  if (p.pass?.pounce && p.hooked?.low && f.action?.move === "strike" && !p.pass.direct)
    stagePounce(f.action, p);
  stepRebound(a, p, dt);
  clearHaunch(a, p, dt);
  clearShoulder(a, p, dt);
  // A jet can fire a fraction of a second after the roof falls
  // away. Start each spring in the departing stride so the knee
  // never straightens between leaving the tiles and seating the wire.
  const step = f.push;
  if (entering && jump && step && !step.jump && step.age < 0.36) {
    const support = step.power * (1 - smooth((step.age - 0.246) / 0.114));
    a.harness.value.set(0.82, -0.25 * step.side, -0.133 * step.side).multiplyScalar(support);
    a.legs.value.set(1.41, step.side, 0.065).multiplyScalar(support);
    a.heel.value.set(1.11, step.side, 0.042).multiplyScalar(support);
    a.side = lerp(a.side, step.side, support);
    a.takeoff = support;
  }
  const v = f.wind[0],
    speed = hypot(v.x, v.z);
  if (hooked || flip) a.flight = true;
  else if (p.ground || p.cable || p.stun || p.pass || p.kick || (speed < 6 && f.releaseAge > 0.48))
    a.flight = false;
  const fast = smooth((speed - 5) / 12);
  const airborne = !p.stun && (!p.ground || (hooked && speed > 17 && !p.land)) && !p.pass && !p.kick;
  const coast = a.flight ? fast : 0;
  const earlyCatch = f.catchRoll ? 1 - smooth(f.catchRoll.at / 0.135) : 0;
  const dodge =
    !f.pike && (f.kickThrough || f.barrel) ? 1 - smooth((f.evadeAge - 0.41 + 0.184 * earlyCatch) / 0.29) : 0;
  const weight = airborne ? (hooked || flip || jump ? 1 : coast) * (1 - dodge) : 0;
  const settling = a.flight && !hooked && !p.cable && !p.ground && f.releaseAge > 0.21;
  const approach = settling ? smooth(((f.pike ? f.evadeAge - 0.47 : f.releaseAge) - 0.21) / 0.87) : 0;
  // The last few metres can disappear in a handful of ticks. Show
  // the elbow loading before the close guard takes over. The hips
  // keep the incoming tangent even on a late change of strike zone.
  const range = target ? smooth((18 - p.dist) / 11) : 0;
  const blend = stepSpring(a.blend, goal.set(weight, approach, range), dt);
  a.line = lerp(a.line, +target, decay(19, dt));
  a.guard = blend.z;
  // Start pitching through the next arc as soon as the target passes
  // under the eyes. A vertical dive clears the line with the trailing
  // leg instead of sitting upright with a wire across the knee.
  const tight = target ? smooth((3.9 - p.dist) / 1.86) : 0;
  a.close = lerp(a.close || 0, tight, decay(22, dt));
  let dive = 0;
  if (target && f.sockets) {
    goal.lerpVectors(f.sockets[0], f.sockets[1], 0.5).sub(p.pos);
    const slope = (1.14 - goal.y) / max(1.15, hypot(goal.x, goal.z));
    dive = smooth((slope - 0.22 + 0.48 * tight) / 0.84) * smooth((9 - p.dist) / 5.6);
  }
  // A sharp change of heading sweeps a wire across the near shoulder.
  // Lead it with the elbow on the inside of the turn. On the outside
  // the wrist stays aft while the line passes under the arm.
  const crossing = Math.sign(f.sidePull) * smooth((Math.abs(f.sidePull) - 0.12) / 0.39) * a.line;
  const into = crossing * smooth((-Math.sign(crossing) * f.turn - 1.5) / 4.6);
  const response = stepSpring(a.thread, goal.set(dive, into, crossing - into), dt);
  a.dive = response.x;
  a.weight = smooth((blend.x - 0.004) / 0.99);
  if (!weight && !a.weight && !a.flight) {
    f.travel = null;
    return;
  }

  const { left, right, lead } = f.reels || {};
  const load = (left?.load || 0) - (right?.load || 0);
  const pulse = (left?.pulse || 0) + (right?.pulse || 0);
  const seat = min(1, pulse);
  if (hooked) a.side = lerp(a.side, target ? f.lead : lead, decay(24, dt));
  const rise = clamp(atan2(v.y, max(9, speed)), -0.89, 0.87);
  // Bank through the arc about the direction of travel. An opposing
  // line can steer the belt under a still level pair of shoulders.
  // After a fast release, unfold along the exit first. As the flight
  // steepens roll the belt to free the landing knee. The opposite
  // elbow folds in to guard, with the blade still trailing the wrist.
  // Keep independent lags so a new line can absorb the motion in place.
  const brake =
    approach * fast * smooth((0.17 - rise) / 0.66) * smooth((approach - f.preparation - 0.05) / 0.31);
  const counter = 4 * brake * (1 - brake);
  const carriage = stepSpring(a.brakePose, goal.set(brake, counter, brake * a.side), dt);
  const cock = a.side * a.guard;
  const bank = clamp(
    0.23 * cock * (f.low - 0.5) +
      0.37 * f.bankLoad +
      0.21 * carriage.z -
      0.4 * f.sidePull -
      0.24 * load +
      0.12 * f.bank,
    -0.68,
    0.68,
  );
  const turn = clamp(
    0.34 * cock - 0.37 * carriage.z - 0.41 * load - 0.24 * f.sidePull - 0.19 * f.torque + 0.098 * f.turn,
    -0.62,
    0.62,
  );
  const stride = smooth(a.takeoff || 0);
  if (a.takeoff) a.takeoff = max(0, a.takeoff - dt / 0.213);
  const extension = clamp(
    0.68 +
      0.196 * stride +
      0.46 * smooth((speed - 7) / 30) -
      (0.33 + 0.21 * fast) * rise -
      0.19 * seat -
      0.23 * f.hang -
      0.056 * f.incline -
      0.55 * f.coil -
      0.31 * carriage.x -
      (0.26 + 0.16 * f.low) * a.guard,
    0.19,
    1.5,
  );
  // The wire pulls at the belt. A high line lifts the hips before the
  // heels, and the feet pass under them as the line pitches up. Hand
  // control back to the existing draw, flip or landing before contact.
  const clear =
    (1 - smooth((a.guard - 0.44) / 0.51)) * (1 - a.dive) * (1 - a.edge.value.x) * (1 - f.preparation);
  // A released wire no longer supports the hips. Preserve the tangent
  // of a full-speed roof cast, including its independent elbow catch.
  const braking = p.braking ? 1 : p.lineBrake || 0;
  const press = smooth(forward) * (1 - braking);
  const swing =
    (hooked || p.braking) &&
    airborne &&
    !flip &&
    !dodge &&
    !p.dash &&
    !p.pass &&
    !p.jet &&
    !p.plunge &&
    !p.grip;
  const suspend = swing ? clear * (target ? 1 : 1 - press) : 0;
  const rider = stepSpring(a.rider, goal.set(suspend, suspend * press, braking * suspend), dt);

  // A roof line picks up the belt while the heels are still hanging.
  // Lengthen under acceleration, fold back into the seat on a reversing
  // pull. A second hook changes the bank without replaying takeoff.
  const speedGain = v.length() - f.wind[2].length();
  const powered = smooth((speedGain + 2) / 15);
  const pace = smooth((speed - 17) / 22);
  const carry = swing && !target ? clear * fast * (1 - press) * (1 - braking) : 0;
  const lift = carry * (1 - f.coil) * (1 - 0.53 * seat);
  const stretchOut = lift * (0.65 * pace + 0.35 * powered);
  const curve = -f.sidePull * lift * pace;
  stepSpring(a.sweep, goal.set(stretchOut, curve, a.sweep.value.x), dt);
  // A fast, shallow pass over the paving needs room for the blades.
  // Deep drops keep the existing feet-first recovery. Once the line
  // lifts again, the rear boot is the last thing to leave the bank.
  const low =
    f.assisted &&
    a.flight &&
    airborne &&
    !target &&
    !flip &&
    !dodge &&
    !p.dash &&
    !p.plunge &&
    !p.braking &&
    !p.jet &&
    !p.swing &&
    !p.pass &&
    !f.rollAngle &&
    !f.cork &&
    !f.wall &&
    !f.vault &&
    !f.ledge &&
    !f.action;
  const skim = low
    ? smooth((3.4 - (p.pos.y - p.floor)) / 1.94) *
      smooth((speed - 21) / 17) *
      smooth((10 + p.vel.y) / 6) *
      smooth((11 - p.vel.y) / 6)
    : 0;
  if (skim || a.skirtSide) {
    if (skim && a.skirt.value.x < 0.018)
      a.skirtSide = Math.sign(f.sidePull) || f.releaseSide || Math.sign(a.side) || 1;
    const stream = stepSpring(a.skirt, goal.set(skim, a.skirt.value.x, a.skirt.value.y), dt);
    if (!skim && stream.lengthSq() < 1e-8) a.skirtSide = 0;
  }
  const seatPitch =
    0.31 + 0.2 * fast - 0.32 * rise - 0.17 * seat - 0.12 * f.tension - 0.13 * f.incline - 0.18 * f.coil;
  const lean = lerp(extension, seatPitch, rider.x) + 0.47 * rider.y - 0.87 * rider.z;
  // A reversing line first compresses the legs under the belt.
  // As the hips take the lateral pull, open the inside knee to
  // clear the other leg. Lag the reaching heel behind the knee.
  // A steep line approaching from below passes close to the shin.
  // Keep the loaded knee tucked in as the outlet pitches down.
  const clearShin = 1 - smooth((-f.incline - 0.46) / 0.304);
  const stretch = target
    ? 0
    : clearShin *
      smooth(Math.abs(load)) *
      fast *
      (1 - smooth(f.coil * 1.65)) *
      (1 - smooth((Math.abs(f.turn) - 1.62) / 2.41));
  const lateral = stretch * smooth((Math.abs(f.sidePull) - 0.096) / 0.49);
  stepSpring(a.track, goal.set(stretch, lateral, a.track.value.x), dt);
  const reel = stepOrbit(a, f, p, fast, dt);
  const belt = stepSpring(a.harness, goal.set(lean, turn, bank), dt);

  // One leg goes long while the inside heel floats up beneath the
  // seat. Trail the ankle through a change of foot without exchanging
  // the entire split in a frame.
  const leadLeg = clamp(0.24 * load + 0.76 * a.side, -1, 1);
  const settle = blend.y;
  const open = f.pike ? smooth((f.evadeAge - 0.21) / 0.36) * (1 - smooth((f.evadeAge - 0.58) / 0.51)) : 0;
  const draw =
    0.67 +
    0.558 * stride +
    0.37 * f.tension +
    0.51 * seat +
    0.37 * f.coil +
    0.24 * f.hang +
    0.38 * settle +
    0.31 * carriage.x -
    0.5 * open +
    0.42 * a.guard;
  const compression = max(0, rise) + 0.27 * settle + 0.32 * a.guard;
  const knee = stepSpring(a.legs, goal.set(draw, leadLeg, compression), dt);
  stepSpring(a.heel, knee, dt);
  const exit =
    f.stopTurn == null ? 1 : 1 - smooth((0.78 * f.evadeAge - f.stopTurn) / max(0.16, f.settleTurn));
  a.tuck = f.pike ? exit * smooth(f.evadeAge / 0.224) * (1 - smooth((f.evadeAge - 0.333) / 0.282)) : 0;
  a.open = open * exit;
  a.load = load;
  a.catch = seat;
  a.brake = settle;
  a.slope = clamp(belt.x + 0.15 + 0.29 * rise + 0.326 * reel.x + 0.145 * reel.z, 0.35, 1.09 + 0.172 * reel.x);
}

export function swingPose(m, f, w) {
  const a = f.travel;
  const { hips, spine, chest, neck, head } = m.bones;
  const { x: lean, y: twist, z: bank } = a.harness.value;
  const k = a.legs.value,
    heel = a.heel.value;
  const { x: ride, y: drive, z: slide } = a.rider.value;
  const hang = max(0, ride - drive - slide);
  const tuck = a.tuck,
    line = 1 - tuck;
  const { x: brake, y: flare, z: seat } = a.brakePose.value;
  const { x: loadHip, y: drawArm, z: reach } = a.orbit.value;
  const stretch = a.open ? a.open * line * smooth((f.evadeAge - 0.508) / 0.162) : 0;
  const delay = a.open ? a.open * (1 - smooth((f.evadeAge - 0.501) / 0.224)) : 0;
  const brace = loadHip - 0.434 * reach;
  const wind = a.side * (0.27 * loadHip - 0.33 * reach);
  const fold = 0.14 * a.catch + 0.16 * f.coil + 0.17 * brake;
  // Load transfers through the reel. Lift the inside heel and let
  // the outside leg trail below the belt. Oppose part of the twist
  // so the free boot clears the knee when the reels exchange sides.
  const arc = a.track.value.x * line,
    cutback = a.track.value.y * line,
    curl = a.track.value.z * line;
  const driveOut = a.sweep.value.x * line;
  const leanIn = a.sweep.value.y * line;
  const unfold = a.sweep.value.z * line;
  const pitch =
    lerp(lerp(lean + 0.394 * loadHip + 0.244 * reach, 1.227, a.skim), 0.45, tuck) +
    driveOut * (0.58 * hang + 0.16 * drive);
  const roll =
    -(0.133 * a.open * line + 0.198 * stretch) * a.side +
    0.345 * brace * a.side +
    0.38 * leanIn +
    bank * line * (1 - 0.202 * cutback - 0.18 * arc);
  const swivel =
    -wind +
    (0.183 * a.open * line + 0.132 * stretch) * a.side +
    twist * line * (1 - 0.256 * cutback - 0.304 * arc);
  const check = 0.21 * seat * line;
  const arch = lerp(
    -0.095 - 0.081 * driveOut - 0.238 * a.skim + fold + 0.032 * f.recoil + 0.23 * slide,
    0.74,
    tuck,
  );
  // Rotate the belt on its own axis. A roll around the body instead
  // of around a fixed world axis keeps the feet trailing in a dive.
  q.setFromAxisAngle(up, swivel);
  const r = hips.quaternion;
  const old = prior.copy(r);
  r.setFromAxisAngle(across, pitch).multiply(q).premultiply(q.setFromAxisAngle(forward, roll));
  if (w < 1) r.slerp(old, 1 - w);
  joint(spine, w, 0.58 * arch - 0.024 * brace, -0.43 * swivel + 0.143 * wind + 0.33 * check, -0.08 * roll);
  joint(
    chest,
    w,
    0.42 * arch - 0.021 * drawArm,
    0.593 * wind + (-0.51 + 0.87 * a.guard) * swivel - 0.08 * k.y * line + 0.67 * check,
    -0.13 * roll,
  );
  joint(
    neck,
    w,
    lerp(-0.39 * a.slope - 0.18 * driveOut * hang + 0.29 * slide, 0.14, tuck),
    -0.04 * swivel - 0.37 * check,
    -0.18 * roll,
  );
  joint(
    head,
    w,
    lerp(-0.51 * a.slope - 0.194 * driveOut * hang + 0.36 * slide, 0.21, tuck),
    0.16 * f.look * line - 0.53 * check,
    -0.31 * roll,
  );
  for (const b of m.sides) {
    const s = b.s;
    const near = 0.5 + 0.5 * s * k.y;
    const behind = 0.5 + 0.5 * s * heel.y;
    // A gymnast opens one knee first. Let the other heel finish
    // the tuck a few frames later as the opposite elbow recovers.
    const tuckLeg = tuck + 0.112 * delay * line * near;
    // On an oblique reel the belt catches the inside heel first.
    // Release that extra bend as the outside elbow takes the load.
    const catchHeel = max(0, s * a.side) * loadHip * (1 - 0.82 * drawArm);
    const bend =
      (0.313 * a.open + 0.704 * stretch) * behind +
      0.61 * catchHeel +
      (0.436 * behind - 0.182) * drawArm +
      0.37 * reach * (1 - behind) +
      0.15 +
      0.4 * heel.z +
      curl * (0.552 * behind - 0.079) +
      (0.19 + 1.04 * behind) * heel.x -
      0.31 * brake * behind +
      0.21 * brake * (1 - behind);
    // When the target crosses over the loaded hip, let the knee
    // drop a little ahead of the wire passing back across the thigh.
    const thread = max(0, s * a.thread.value.y);
    const knee =
      (0.177 * a.open + 0.69 * stretch) * near -
      0.1 * (1 - near) * stretch +
      0.316 * near * loadHip -
      0.24 * (1 - near) * drawArm -
      0.22 * near * reach +
      0.03 +
      0.44 * k.z +
      arc * (0.129 + 0.174 * near) +
      (1.43 * near - 0.192) * k.x +
      0.19 * brake * near +
      0.13 * flare * near -
      0.37 * brake * (1 - near) -
      0.19 * thread;
    legs(
      b,
      w,
      lerp(lerp(knee, -0.491 + 0.176 * near, a.skim), 1.91 + 0.12 * near, tuckLeg),
      lerp(lerp(bend, 0.33 + 0.553 * behind, a.edge.value.y), 2.22 + 0.12 * behind, tuckLeg),
      lerp(0.058 + 0.09 * near + 0.224 * arc * near - 0.047 * a.open, -0.004, tuck),
      lerp(0.65 - 0.22 * behind + 0.064 * f.rush, 0.51, tuck),
      lerp(-0.051 - 0.039 * near + (0.28 * arc + 0.17 * cutback) * near, -0.005, tuck),
    );

    // Through the bottom of a swing the inside knee leads. At speed
    // the trailing heel lifts. A check extends one boot beyond the gear
    // while the other knee stays ready to take the next step.
    const pump = clamp(0.36 * f.incline + 0.32 * f.hang - 0.2 * f.coil, -0.22, 0.39);
    legs(
      b,
      w * hang * 0.82,
      0.04 + 1.28 * near + pump,
      0.9 + 0.63 * behind - 0.31 * pump,
      0.16 + 0.19 * near,
      0.52 - 0.26 * near,
    );
    legs(
      b,
      w * drive * 0.84,
      -0.14 + 1.49 * near,
      0.44 + 0.89 * behind,
      0.11 + 0.22 * near,
      0.62 - 0.34 * near,
    );
    legs(b, w * unfold, -0.29 + 1.54 * near, 0.47 + 1.24 * behind, 0.12 + 0.19 * near, 0.63 - 0.19 * near);
    legs(b, w * slide, 1.34 - 0.48 * near, 1.54 - 1.31 * behind, 0.23 + 0.11 * near, 0.24 - 0.47 * near);

    const reel = s === 1 ? f.reels?.left : f.reels?.right;
    const working = max(reel?.load || 0, a.line * 0.74);
    const give = reel?.pulse || 0;
    // A line behind the belt sweeps back past the forearm as it
    // brakes. Open the shoulder before the wire passes the sword.
    const reverse =
      f.coil * (reel?.load || 0) * (1 - ((s === 1 ? f.reels?.right : f.reels?.left)?.load || 0));
    const retract = working * 0.24 + 0.13 * give;
    const trail = 0.5 - 0.5 * s * a.side;
    // Shoulder extension keeps the hilt up and behind the port as
    // a high line lifts the pelvis. Let it lower on the descent.
    const guard = a.guard * (1 - 0.73 * tuck);
    const raise = guard * (0.47 + (1 - f.low) * 0.27 + 0.32 * trail);
    const clear = guard * (1 - guard) * 4;
    const inside = max(0, s * a.thread.value.y);
    const reachBack = max(0, s * a.thread.value.z);
    const guardArm = trail * brake;
    const wake = (1 - trail) * flare;
    const shield = inside * f.flank;
    // Carry the high blade through the tug, then relax its point
    // down and out as the glove settles behind the belt.
    const relax = curl * trail * (1 - 0.67 * a.catch);
    const clearance = 0.31 * f.incline * working * (1 - reverse);
    // Keep each blade outside the gear. The trigger finger acts on
    // the launch. The shoulders and wrists respond to the slipstream.
    armPose(
      b,
      w,
      lerp(
        -0.78 +
          0.43 * (lean - 0.85) -
          0.38 * hang +
          arc * (0.094 * trail - 0.021) +
          0.21 * trail -
          0.22 * give -
          0.14 * a.open +
          0.49 * reverse +
          0.4 * inside +
          0.49 * shield +
          raise -
          0.11 * clear -
          0.34 * reachBack -
          clearance -
          0.19 * wake +
          0.09 * guardArm,
        -0.52,
        tuck,
      ),
      lerp(
        0.39 +
          0.14 * trail +
          0.084 * arc +
          0.11 * give +
          0.1 * a.brake +
          0.72 * reverse +
          0.42 * clear +
          guard * (0.62 + 0.31 * near) +
          0.75 * inside +
          0.31 * reachBack +
          0.26 * wake -
          0.19 * guardArm,
        0.35,
        tuck,
      ),
      lerp(
        0.24 +
          0.238 * relax +
          retract -
          0.18 * reverse +
          0.17 * near +
          0.19 * a.brake * near +
          0.36 * guard +
          0.24 * clear -
          0.23 * reachBack -
          0.39 * shield +
          0.65 * guardArm -
          0.12 * wake,
        0.73,
        tuck,
      ),
      lerp(
        0.08 +
          0.22 * trail -
          0.54 * reverse -
          0.34 * guardArm +
          0.14 * guard +
          0.38 * reachBack +
          0.07 * inside,
        0.21,
        tuck,
      ),
      0.11 - 0.14 * working - 0.18 * guardArm,
      lerp(1.33 - 0.4 * near - 0.62 * guardArm + 0.182 * arc * near - 0.492 * relax, 1.1, tuck),
      0.17 + 0.31 * retract + 0.18 * inside + 0.32 * guardArm,
      -0.29 + arc * (0.436 * near - 0.116 * trail),
    );
    armPose(
      b,
      w * slide * 0.91,
      -0.58 + 0.34 * near,
      1.24 - 0.22 * trail,
      0.36 + 0.25 * near,
      -0.06,
      -0.14,
      1.09,
      -0.13,
    );
    if (unfold)
      armPose(
        b,
        w * unfold,
        -0.9 + 0.32 * trail,
        0.38 + 0.48 * trail,
        0.36 + 0.37 * near,
        0.13 + 0.29 * trail,
        0.04,
        1.21 - 0.21 * near,
        0.18,
        -0.18,
      );
    turnBlades(b, w, a, near, trail, stretch);
  }
  rebound(m, f, w);
}
const prior = new Quaternion(),
  across = new V(1, 0, 0);

// Displace the moving harness only under actual load. A free rotation
// is about the body's centre of mass.
export function beltShift(hips, f, yaw, weight) {
  const a = f?.travel;
  if (!a || !weight) return;
  const w = weight * a.weight * (1 - a.tuck);
  const x = 0.084 * f.sidePull + 0.034 * (a.load - a.legs.value.y);
  const z = 0.065 * f.tension - 0.057 * a.catch - 0.062 * f.coil;
  const sy = Math.sin(yaw),
    cy = Math.cos(yaw);
  hips.position.x += w * (cy * x + sy * z);
  hips.position.z += w * (cy * z - sy * x);
  hips.position.y += w * (0.054 * f.hang - 0.031 * a.catch);
  if (a.haunch) {
    const shift = a.haunch.value;
    hips.position.x += w * shift.x;
    hips.position.y += w * 0.31 * hypot(shift.x, shift.z);
    hips.position.z += w * shift.z;
  }
}
