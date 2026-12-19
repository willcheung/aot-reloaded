// The scout can keep steering on descent. These reactions change how the
// skeleton carries that motion, never the controller's collision capsule.
import { Quaternion } from "three";
import { V, decay, sat, smooth, lerp, pi } from "../shared.mjs";
import { resetFlight } from "../game/flight.mjs";
import { resetTraversal } from "../game/traversal.mjs";
import { armPose, joint } from "./articulation.mjs";
import { motionTrack } from "./tracks.mjs";
import { reach } from "./reach.mjs";
import { fallArc, fallWeight } from "./scout-fall.mjs";
const { sin, cos, max } = Math;

export function resetBalance(p) {
  resetFlight(p);
  resetTraversal(p);
  p.drop = p.prepare = p.recoil = p.land = p.compression = p.fallView = p.dropAge = p.skid = 0;
  p.plant = 1;
}
export function loseBalance(p, impulse) {
  p.recoil = 0.52;
  const right = cos(p.yaw) * impulse.x + sin(p.yaw) * impulse.z;
  const front = sin(p.yaw) * impulse.x - cos(p.yaw) * impulse.z;
  p.offAxis = Math.abs(right) > 0.8 ? Math.sign(right) : p.dir;
  p.rear = front < 0 ? 1 : -1;
  p.land = 0;
}
const impact = (speed) => sat((speed - 6.5) / 20);
const hardStop = (compression) => smooth((compression - 0.4) / 0.48);

export function absorb(g, speed, x, y, z) {
  const { p } = g;
  // Two-stage compression. The boot arrives before the hip, the shoulder
  // follows the hip, then the spine unwinds as the scout pushes back off.
  p.land = 0.001;
  p.compression = impact(speed);
  if (p.drop < 0.02) p.plant = sin(p.phase) > 0 ? 1 : -1;
  p.impactDuration = 0.31 + 0.34 * p.compression;
  const forward = p.vel.x * sin(p.yaw) - p.vel.z * cos(p.yaw);
  // A hard plant absorbs some of the forward speed as well. The lead
  // foot reaches ahead by the remaining stopping distance on the ground.
  const braking = 1 - 0.68 * p.compression;
  p.vel.x *= braking;
  p.vel.z *= braking;
  p.skid = Math.min(0.27, (max(0, forward) * braking) / 14);
  g.emit("land", new V(x, y, z), p.compression);
}
export function balance(p, dt) {
  p.recoil = max(0, p.recoil - dt);
  const loose = !p.pass && !p.cable && !p.ground && !p.dash;
  const down = -p.vel.y;
  const descent = loose ? smooth((down - 0.6) / 12) : 0;
  p.dropAge = descent > 0 ? p.dropAge + dt : 0;
  if (p.drop < 0.02 && descent > 0.02) {
    // The jet stride exchanges knees after the apex. In a fast glide
    // the reaching leg should finish that exchange, independent of
    // the last running step or a deflection against a Titan's leg.
    const f = p.flightState;
    const scissor = f?.stretch > 0.55 && f.jumpAge < 0.86 && !f.push && f.pull < 0.05;
    p.plant = scissor ? -f.jumpSide : sin(p.phase) > 0 ? 1 : -1;
  }
  p.drop = lerp(p.drop, descent, decay(descent ? 11 : 18, dt));
  p.fallView = lerp(p.fallView, Math.max(descent, p.land ? 0.81 : 0), decay(7.5, dt));
  const anticipation = descent * smooth(1 - (p.pos.y - p.floor) / max(0.8, down * 0.26));
  p.prepare = lerp(p.prepare, anticipation, decay(24, dt));
  if (p.land) {
    p.land += dt;
    if (p.land >= p.impactDuration || !p.ground) p.land = 0;
  }
}
export function pilotMotion(p) {
  return {
    ...p,
    flight: p.air,
    speed: p.vel.length(),
    anchor: p.cable ? 1 : 0,
    boost: Math.min(1, p.boost * 4),
    hit: p.stun * 2.4,
  };
}
const goal = new V(),
  pole = new V(),
  inverse = new Quaternion(),
  boot = new Quaternion(),
  startHip = new Quaternion(),
  startKnee = new Quaternion();
const up = new V(0, 1, 0),
  pitch = new V(1, 0, 0),
  stepAngle = new Quaternion();
function loadFoot(m, leg, lead, weight, depth, reachAhead = 0, poised = 0) {
  const step = lead ? 0.194 : -0.237;
  setAnkle(
    m,
    leg,
    weight,
    0.125 + depth * 0.077,
    0.127 + poised * (lead ? 0.039 : 0.125),
    0.027 + step * depth + reachAhead,
    0.36 + depth * 0.42,
    0,
    poised * (lead ? 0.277 : 0.416),
  );
}
export function setAnkle(m, leg, weight, width, y, z, bend, yaw = 0, tilt = 0, toe = 0.28, soft = 0.042) {
  const { s, thigh, shin, foot } = leg;
  m.root.localToWorld(goal.set(s * width, y, z).applyAxisAngle(up, yaw));
  pole
    .set(s * bend, 0, 1)
    .applyAxisAngle(up, yaw)
    .applyQuaternion(m.root.quaternion);
  // Ease into the bend plane too. Solving a partly blended ankle position
  // alone still snaps the knee sideways on the first frame of contact.
  startHip.copy(thigh.quaternion);
  startKnee.copy(shin.quaternion);
  reach(thigh, shin, foot, goal, 1, pole, soft + smooth((y - 0.135) / 0.16) * 0.068);
  thigh.quaternion.slerp(startHip, 1 - weight);
  shin.quaternion.slerp(startKnee, 1 - weight);
  boot
    .setFromAxisAngle(up, yaw + s * toe)
    .multiply(stepAngle.setFromAxisAngle(pitch, tilt))
    .premultiply(m.root.quaternion);
  shin.getWorldQuaternion(inverse);
  inverse.invert().multiply(boot);
  // During a head-first dive the sole may be a half turn from the
  // floor. Wait for a stable rotation axis before matching boot pitch.
  const match = smooth(Math.abs(foot.quaternion.dot(inverse)) / 0.32);
  foot.quaternion.slerp(inverse, weight * lerp(match, 1, smooth((weight - 0.32) / 0.36)));
}
// Landing and recoil share a blend weight across several joints.
const ease = (bone, x, y, z, weight) => joint(bone, weight, x, y, z);
// Landing is keyed in fractions of the impact duration. One arm
// braces as the torso drops. The other continues the incoming arc and
// whips back after compression, then the chest opens to regain balance.
const landing = motionTrack({
  stop: [
    [0, 0],
    [0.225, 1],
    [0.38, 0.93],
    [0.71, 0],
  ],
  spring: [
    [0, 0],
    [0.27, 0],
    [0.54, 1],
    [0.65, 0.91],
    [0.93, 0],
  ],
  return: [
    [0, 0],
    [0.37, 0],
    [0.645, 1],
    [0.847, 0.46],
    [1, 0],
  ],
});
const weightShift = {};
function catchSelf(m, p, fade) {
  const { hips, spine, chest, neck, head } = m.bones;
  const t = p.land / p.impactDuration;
  const running = p.flightState?.approach?.stop?.run || 0;
  const strength = (0.26 + p.compression * 0.74) * (1 - 0.43 * running);
  // A one-frame roof brush can turn straight into a wall kick. Keep
  // unwinding the arms but stop loading the boot as soon as it lifts.
  const stance = p.flightState?.approach?.stance ?? p.land;
  const plant =
    fade *
    (1 - running * smooth((t - 0.165) / 0.31)) *
    smooth((stance + 0.003) / Math.min(0.139, 0.246 * p.impactDuration)) *
    (1 - smooth((t - 0.38) / 0.62));
  const spring = smooth(t / 0.205) * (1 - smooth((t - 0.205) / 0.795));
  const fold = strength * spring,
    lag = strength * smooth((t - 0.044) / 0.23) * (1 - smooth((t - 0.274) / 0.704));
  // Arms keep travelling while the knees take the impact. The trailing
  // wrist is the last point to stop, then both arms push back on the rise.
  const follow = fade * (1 - smooth((t - 0.41) / 0.59)) * (1 - 0.91 * running);
  const side = p.plant;
  const beat = landing(t, weightShift);
  const absorb = strength * beat.stop,
    rebound = strength * beat.spring;
  const push = strength * beat.return;
  hips.position.x += side * plant * (0.062 * absorb - 0.024 * rebound);
  hips.position.z += plant * (0.083 * absorb + 0.05 * rebound);
  const hard = hardStop(p.compression) * (1 - running);
  hips.position.y = lerp(
    hips.position.y,
    hips.userData.rest.y - 0.06 - 0.43 * fold - p.skid * 0.21 * (1 - spring),
    plant,
  );
  // A fast stop already has bent knees. Sink from first contact at
  // diminishing speed. Waiting for both the foot and trunk blends to
  // finish here would lock the lead knee before dropping straight down.
  if (hard > 0) {
    const bottom = 0.275;
    const drive = (1 - (1 - sat(t / bottom)) ** 2) * (1 - smooth((t - bottom) / (1 - bottom)));
    const load = hard * smooth(stance / 0.012) * fade * (1 - smooth((t - 0.32) / 0.36));
    const depth = 0.039 + 0.444 * strength * drive + p.skid * 0.137 * (1 - drive);
    hips.position.y = lerp(hips.position.y, hips.userData.rest.y - depth, load);
  }
  ease(
    hips,
    0.087 + 0.41 * fold - 0.23 * rebound + 0.137 * hard * (1 - spring) * (1 - smooth(t / 0.37)),
    side * (-0.38 * fold + 0.13 * rebound),
    -side * 0.13 * absorb,
    plant,
  );
  ease(spine, 0.14 + 0.39 * lag + 0.15 * rebound, side * 0.44 * lag, -side * 0.21 * lag, plant);
  ease(
    chest,
    0.1 + 0.14 * lag - 0.24 * push,
    side * (0.19 * lag - 0.31 * rebound),
    -side * 0.13 * lag,
    plant,
  );
  ease(neck, -0.03 - 0.34 * lag, 0, 0, plant);
  ease(
    head,
    0.05 - 0.46 * fold + 0.16 * lag - 0.21 * rebound,
    -0.16 * side * absorb,
    side * 0.19 * lag,
    plant,
  );
  for (const leg of m.sides) {
    const { s } = leg,
      lead = s === side;
    const support = lead ? 1 : 0.66 + smooth(t / 0.18) * 0.34;
    const brace = follow * smooth((t - (lead ? 0 : 0.038)) / 0.25);
    armPose(
      leg,
      brace,
      lead ? 0.37 + 0.81 * lag - 0.56 * rebound : -0.37 - 0.66 * lag + 0.59 * push,
      lead ? 0.712 + 0.27 * rebound + 0.41 * lag : 0.923 + 0.56 * absorb + 0.21 * push,
      lead ? 0.52 - 0.24 * absorb + 0.67 * push : 0.42 + 0.58 * push,
      0.11 + (lead ? -0.27 : 0.31) * lag,
      lead ? -0.31 : 0.13,
      lead ? 1.39 - 0.31 * push : 1.38,
      lead ? -0.32 + 0.24 * rebound : -0.18 + 0.44 * absorb,
      0.14,
    );
    const slip = p.skid * (Math.exp(-14 * p.land) - 0.36);
    loadFoot(m, leg, lead, plant * support * (1 - running), strength, lead ? slip : slip * 0.44);
  }
}
export function balancePose(m, t, p) {
  const { hips, spine, chest, neck, head } = m.bones;
  const drop = p.drop,
    ready = p.prepare;
  if (drop > 0.001) {
    const arc = fallWeight(p.flightState, ready);
    // Share a single drop weight between both shapes. Applying the
    // entire blend twice also pulls both feet away from a live slash.
    const k = (drop * (1 - arc)) / (1 - drop * arc);
    const side = p.plant,
      age = p.dropAge;
    const pulse = sin(6.7 * age + 0.3),
      kick = sin(7.6 * age - 0.6);
    // The upper body counters the lifted knee. The trailing hand comes
    // forward while the other sweeps up, then both brace for the plant.
    const reach = smooth((age - 0.16) / 0.37) * (1 - ready);
    const rock = side * (0.16 + 0.19 * pulse + 0.21 * reach) * (1 - ready);
    const brace = smooth((age - 0.12) / 0.38);
    // In a vertical drop check the pitch first, then bring the elbows
    // back towards the ribs. Forward travel already holds the torso up.
    const air = p.flightState?.wind?.[1] || p.vel;
    const spread = (1 - smooth((Math.hypot(air.x, air.z) - 2) / 10)) * (1 - brace) * (1 - ready);
    ease(hips, 0.31 - 0.42 * ready - 0.31 * reach, -0.38 * side, rock, k);
    ease(spine, 0.19 + 0.19 * ready + 0.17 * reach, 0.43 * side, -0.49 * rock, k);
    ease(chest, 0.07 * ready, 0.18 * side * kick, -0.41 * rock, k);
    ease(neck, 0.05, -0.12 * side, 0, k);
    ease(head, 0.18 - 0.29 * ready, -0.11 * side, -0.08 * pulse, k);
    for (const leg of m.sides) {
      const { s, thigh, shin, foot } = leg,
        lead = p.plant === s;
      const lift = lead ? 0.97 + 0.38 * kick + 0.61 * reach : 0.17 - 0.21 * kick - 0.29 * reach;
      ease(thigh, -lift - 0.15 * ready, -s * (lead ? 0.28 : 0.13), s * (lead ? 0.21 : 0.13), k);
      ease(shin, (lead ? 1.21 + 0.21 * kick + 0.46 * reach : 0.72 - 0.42 * kick) + 0.19 * ready, 0, 0, k);
      ease(foot, 0.31 - 0.47 * ready, 0, 0, k);
      // Clear the lead knee with the near blade. The opposite elbow
      // moves in to guard before the feet meet the roof. Keep the hilt
      // outside the thigh throughout the change of support.
      if (lead)
        armPose(
          leg,
          k,
          -0.64 - 0.35 * reach + 0.36 * ready,
          0.96 - 0.24 * reach - 0.14 * ready + 0.14 * pulse + 0.61 * spread,
          0.31 + 0.18 * brace + 0.13 * ready,
          0.23 - 0.21 * reach,
          0.03,
          1.11 - 0.23 * ready,
          0.08,
          -0.13,
        );
      else
        armPose(
          leg,
          k,
          -0.19 + 0.42 * brace + 0.19 * ready,
          0.98 - 0.43 * brace + 0.15 * ready - 0.07 * pulse + 1.05 * spread,
          0.54 + 0.91 * brace - 0.49 * ready - 0.21 * spread,
          -0.12 + 0.15 * ready,
          -0.12,
          0.73 + 0.21 * ready,
          0.21 - 0.36 * brace,
          -0.1,
        );
    }
    fallArc(m, p.flightState, side, age, arc * drop);
    if (ready > 0.02) {
      // Close over the lead forefoot and let the rear heel settle a beat later.
      // A skid or immediate jump clears vertical speed in one tick.
      // Carry the incoming velocity through the contact instead.
      const state = p.flightState;
      const descending = impact(-(state?.wind?.[0].y ?? p.vel.y));
      const compression = lerp(descending, p.compression, p.hold || 0);
      const depth = 0.26 + 0.74 * compression;
      const poised = hardStop(compression) * smooth((ready - 0.28) / 0.57) * smooth(drop);
      const run = state?.approach?.stop?.run;
      const brace = run ? poised * (1 - run * smooth(state.landing / 0.057)) : poised;
      hips.position.y -= 0.034 * brace;
      hips.rotation.x += 0.29 * brace;
      head.rotation.x -= 0.135 * brace;
      for (const leg of m.sides) {
        const lead = p.plant === leg.s;
        loadFoot(
          m,
          leg,
          lead,
          smooth(drop / 0.68) * smooth(ready / 0.8) * (lead ? 0.99 : 0.71),
          depth,
          lead ? 0.12 - 0.005 * poised : -0.095 * poised,
          poised,
        );
      }
    }
  }
  if (p.land && !p.flightState?.skim) return catchSelf(m, p, 1);
  const f = p.flightState;
  if (f?.unplant && f.landing < p.impactDuration) catchSelf(m, { ...p, land: f.landing }, smooth(f.unplant));
  if (p.recoil > 0) {
    const f = 1 - p.recoil / 0.52,
      a = p.offAxis,
      w = sin(pi * smooth(f)) ** 0.72;
    ease(hips, -0.48 * p.rear, 0.53 * a, 0.61 * a, w);
    ease(spine, -0.3 * p.rear, -0.4 * a, 0.13 * a, w);
    ease(chest, -0.05, -0.21 * a, 0.12 * a, w);
    ease(neck, 0.14, -0.14 * a, 0, w);
    ease(head, 0.37 - 0.58 * cos(f * pi), -0.12 * a, 0.14 * a, w);
    for (const { s, arm, fore, thigh, shin } of m.sides) {
      ease(arm, 0.56 * s * a, -0.12 * s, s * (1.31 + s * a * 0.55), w);
      ease(fore, -0.71 + 0.35 * s * a, 0, s * 0.12, w);
      ease(thigh, -0.74 + 0.48 * s * a, 0, s * 0.29, w);
      ease(shin, 0.91 - 0.51 * s * a, 0, 0, w);
    }
  }
}
