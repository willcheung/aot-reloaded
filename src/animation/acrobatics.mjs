// The scout can keep steering on descent. These reactions change how the
// skeleton carries that motion, never the controller's collision capsule.
import { Quaternion } from "three";
import { V, decay, sat, smooth, lerp, pi } from "../shared.mjs";
import { resetFlight } from "../game/flight.mjs";
import { resetTraversal } from "../game/traversal.mjs";
import { joint } from "./articulation.mjs";
import { reach } from "./reach.mjs";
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
export function absorb(g, speed, x, y, z) {
  const { p } = g;
  // Two-stage compression. The boot arrives before the hip, the shoulder
  // follows the hip, then the spine unwinds as the scout pushes back off.
  p.land = 0.001;
  p.compression = sat((speed - 6.5) / 20);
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
  if (p.drop < 0.02 && descent > 0.02) p.plant = sin(p.phase) > 0 ? 1 : -1;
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
function loadFoot(m, leg, lead, weight, depth, reachAhead = 0) {
  const step = lead ? 0.194 : -0.237;
  setAnkle(
    m,
    leg,
    weight,
    0.125 + depth * 0.077,
    0.127,
    0.027 + step * depth + reachAhead,
    0.36 + depth * 0.42,
  );
}
export function setAnkle(m, leg, weight, width, y, z, bend, yaw = 0, tilt = 0, toe = 0.28) {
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
  reach(thigh, shin, foot, goal, 1, pole, 0.042 + smooth((y - 0.135) / 0.16) * 0.068);
  thigh.quaternion.slerp(startHip, 1 - weight);
  shin.quaternion.slerp(startKnee, 1 - weight);
  boot
    .setFromAxisAngle(up, yaw + s * toe)
    .multiply(stepAngle.setFromAxisAngle(pitch, tilt))
    .premultiply(m.root.quaternion);
  shin.getWorldQuaternion(inverse);
  foot.quaternion.slerp(inverse.invert().multiply(boot), weight);
}
// Landing and recoil share a blend weight across several joints.
const ease = (bone, x, y, z, weight) => joint(bone, weight, x, y, z);
function catchSelf(m, p, fade) {
  const { hips, spine, chest, neck, head } = m.bones;
  const t = p.land / p.impactDuration;
  const strength = 0.26 + p.compression * 0.74;
  const plant =
    fade *
    smooth((p.land + 0.003) / Math.min(0.124, 0.2 * p.impactDuration)) *
    (1 - smooth((t - 0.38) / 0.62));
  const spring = smooth(t / 0.205) * (1 - smooth((t - 0.205) / 0.795));
  const fold = strength * spring,
    lag = strength * smooth((t - 0.044) / 0.23) * (1 - smooth((t - 0.274) / 0.704));
  // Arms keep travelling while the knees take the impact. The trailing
  // wrist is the last point to stop, then both arms push back on the rise.
  const follow = fade * (1 - smooth((t - 0.41) / 0.59));
  const side = p.plant;
  hips.position.y = lerp(
    hips.position.y,
    hips.userData.rest.y - 0.06 - 0.43 * fold - p.skid * 0.21 * (1 - spring),
    plant,
  );
  ease(hips, 0.087 + 0.46 * fold, -side * 0.21 * fold, side * 0.029 * fold, plant);
  ease(spine, 0.14 + 0.38 * lag, side * 0.3 * lag, -side * 0.14 * lag, plant);
  ease(chest, 0.1 + 0.14 * lag, side * 0.14 * lag, -side * 0.12 * lag, plant);
  ease(neck, -0.03 - 0.34 * lag, 0, 0, plant);
  ease(head, 0.05 - 0.43 * fold + 0.22 * lag, 0, 0, plant);
  for (const leg of m.sides) {
    const { s, arm, fore, hand } = leg,
      lead = s === side;
    const support = lead ? 1 : 0.66 + smooth(t / 0.18) * 0.34;
    const delay = lead ? 0 : 0.012;
    const catchArm = (offset) => follow * smooth((t - offset - delay) / 0.252);
    ease(
      arm,
      lead ? -0.43 - 0.68 * lag : 0.32 + 0.75 * lag,
      -s * 0.18,
      s * (lead ? 0.48 : 1.06),
      catchArm(0),
    );
    // Move the free arm sideways around the bending knee rather than
    // taking the shortest path through the ground.
    const flare = Math.sin(pi * smooth((t + 0.009) / 0.31)) ** 2;
    arm.rotateZ(s * follow * flare * strength * (lead ? 0.13 : 0.47));
    ease(fore, lead ? -0.1 : -0.56, 0, s * 0.03, catchArm(0.024));
    ease(hand, 0.39, -0.1 * s, 0.12 * s, catchArm(0.045));
    const slip = p.skid * (Math.exp(-14 * p.land) - 0.36);
    loadFoot(m, leg, lead, plant * support, strength, lead ? slip : slip * 0.44);
  }
}
export function balancePose(m, t, p) {
  const { hips, spine, chest, neck, head } = m.bones;
  const k = p.drop,
    ready = p.prepare;
  if (k > 0.001) {
    const side = p.plant,
      age = p.dropAge;
    const pulse = sin(6.7 * age + 0.3),
      kick = sin(7.6 * age - 0.6);
    // The upper body counters the lifted knee. The trailing hand comes
    // forward while the other sweeps up, then both brace for the plant.
    const reach = smooth((age - 0.16) / 0.37) * (1 - ready);
    const rock = side * (0.12 + 0.15 * pulse) * (1 - ready);
    ease(hips, 0.22 - 0.31 * ready, -0.24 * side, rock, k);
    ease(spine, 0.24 + 0.19 * ready, 0.37 * side, -0.64 * rock, k);
    ease(chest, 0.07 * ready, 0.18 * side * kick, -0.41 * rock, k);
    ease(neck, 0.05, -0.12 * side, 0, k);
    ease(head, 0.18 - 0.29 * ready, -0.11 * side, -0.08 * pulse, k);
    for (const leg of m.sides) {
      const { s, arm, fore, hand, thigh, shin, foot } = leg,
        lead = p.plant === s;
      const lift = lead ? 0.93 + 0.38 * kick : 0.21 - 0.17 * kick;
      ease(thigh, -lift - 0.15 * ready, -s * (lead ? 0.28 : 0.13), s * (lead ? 0.21 : 0.13), k);
      ease(shin, (lead ? 1.21 + 0.21 * kick : 0.72 - 0.42 * kick) + 0.19 * ready, 0, 0, k);
      ease(foot, 0.31 - 0.47 * ready, 0, 0, k);
      ease(
        arm,
        (lead ? 0.48 + 0.64 * reach : -0.43 - 0.46 * reach) - 0.31 * ready,
        -0.19 * s,
        s * (1.32 + (lead ? -0.54 : 0.45) * reach + 0.09 * pulse * s - 0.56 * ready),
        k,
      );
      ease(fore, -0.36 + (lead ? 0.1 : -0.49) * reach - 0.11 * pulse, 0, s * 0.07, k);
      ease(hand, 0.15 + 0.29 * reach, 0.16 * s, -0.1 * s, k);
      if (ready > 0.02) {
        const depth = 0.26 + 0.74 * lerp(sat((-p.vel.y - 6.5) / 20), p.compression, p.hold || 0);
        loadFoot(m, leg, lead, smooth(ready / 0.8) * (lead ? 0.99 : 0.71), depth, lead ? 0.12 : 0);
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
