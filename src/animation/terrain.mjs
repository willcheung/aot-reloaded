import { Quaternion } from "three";
import { V, clamp, decay, lerp, smooth, pi } from "../shared.mjs";
import { reach } from "./reach.mjs";

// Capture the roof that actually stopped the scout on this tick. Both
// boots can be on different pitches of that roof. Never use the building
// across a gap just because a toe projects past the eave.
const surfaceHit = { support: null };

// During a stationary turn the gaze leads. Let one sole stay planted
// until the other has swung around and taken the weight. These headings
// live on the physics clock, independently of the render frame rate.
function turnInPlace(g, f, still, dt) {
  const yaw = f.yaw;
  const turn = (g.turn ??= { angle: [yaw, yaw], weight: 0, age: 0, step: -1, lift: 0 });
  turn.weight = lerp(turn.weight, still ? 1 : 0, decay(still ? 14 : 24, dt));
  if (!still && turn.weight < 0.005) {
    turn.angle.fill(yaw);
    turn.step = -1;
    turn.lift = 0;
    return;
  }
  const angle = turn.angle;
  if (turn.step < 0 && still) {
    const left = yaw - angle[1],
      right = yaw - angle[0];
    const side =
      Math.abs(left - right) < 0.025 ? (left < 0 ? 1 : 0) : Math.abs(left) > Math.abs(right) ? 1 : 0;
    if (Math.abs(yaw - angle[side]) > (Math.abs(left - right) > 0.16 ? 0.13 : 0.31)) {
      turn.step = side;
      turn.start = angle[side];
      turn.age = 0;
      turn.duration = lerp(0.216, 0.128, smooth(Math.abs(f.turn) / 7.5));
    }
  }
  if (turn.step >= 0) {
    const s = turn.step;
    const t = (turn.age = Math.min(1, turn.age + dt / turn.duration));
    angle[s] = lerp(turn.start, yaw, smooth(t));
    turn.lift = Math.sin(pi * t) ** 2;
    if (t >= 1) turn.step = -1;
  }
  // A very fast mouse turn can outrun the second step. Release the
  // heel and pivot on the toe before the planted knee can twist.
  for (let i = 0; i < 2; i++) angle[i] = yaw + clamp(angle[i] - yaw, -0.91, 0.91);
}
export function sampleFooting(p, district, dt) {
  const ground = (p.flightState.footing ??= { dx: 0, dz: 0, pitchX: 0, pitchZ: 0, support: 0 });
  const { x, y, z } = p.pos;
  const planted =
    p.ground && !p.pass && !p.skate && !p.stun && Math.abs(y - p.surface) < 0.11 && !district.trunks;
  if (planted) {
    surfaceHit.support = null;
    if (p.surface > 0.01) district.surface(x, z, 0.29, surfaceHit);
    const b = surfaceHit.support;
    if (b?.rise) {
      ground.dx = x - b.x;
      ground.dz = z - b.z;
      ground.pitchX = b.tower || b.axis === "x" ? Math.min(1.1, (2 * b.rise) / b.w) : 0;
      ground.pitchZ = b.tower || b.axis === "z" ? Math.min(1.1, (2 * b.rise) / b.d) : 0;
      ground.cap = b.rise;
    } else {
      ground.pitchX = ground.pitchZ = 0;
    }
  }
  turnInPlace(
    ground,
    p.flightState,
    planted &&
      !p.land &&
      !p.flightState.action &&
      !p.recoil &&
      p.flightState.weight < 0.04 &&
      p.flightState.run < 0.07 &&
      Math.hypot(p.vel.x, p.vel.z) < 0.45,
    dt,
  );
  ground.support = lerp(ground.support, planted ? 1 : 0, decay(planted ? 31 : 23, dt));
}

const up = new V(0, 1, 0),
  forward = new V(),
  pole = new V(),
  hip = new V();
const normal = new V(),
  align = new Quaternion(),
  flat = new Quaternion(),
  parent = new Quaternion();
const point = new V(),
  axis = new V(),
  direction = new Quaternion();
const oldHip = new Quaternion(),
  oldKnee = new Quaternion();
function slopeDepth(g, x, z) {
  return Math.min(g.cap, Math.max(Math.abs(x + g.dx) * g.pitchX, Math.abs(z + g.dz) * g.pitchZ));
}
export function groundHeight(g, x, z) {
  if (!g || !(g.pitchX || g.pitchZ)) return 0;
  return clamp(slopeDepth(g, 0, 0) - slopeDepth(g, x, z), -0.46, 0.61);
}
function endHeight(z, q, scale, g, x, v) {
  point.set(0, -0.127, z).applyQuaternion(q).multiplyScalar(scale);
  return groundHeight(g, x + point.x, v + point.z) - point.y;
}
const boots = [-1, 1].map(() => ({ goal: new V(), q: new Quaternion(), weight: 0 }));

// Compute both sole contacts first. Lower the pelvis enough to reach
// the downhill boot, then solve both knees without scaling either leg.
export function conformFeet(m, p, action) {
  const f = p.flightState;
  const g = f?.footing;
  if (!g || g.support < 0.001) return;
  const slope = Math.max(g.pitchX, g.pitchZ);
  const stand =
    (1 - smooth(f.run / 0.79)) *
    (1 - smooth(action / 0.39)) *
    (1 - smooth(f.weight / 0.42)) *
    (1 - f.unplant);
  const strength = smooth(g.support) * (1 - (p.slide || 0)) * (1 - smooth(f.weight / 0.74));
  const blend = strength * Math.max(stand, smooth(slope / 0.17));
  if (blend < 0.001) return;
  const root = m.root;
  const scale = root.scale.y;
  let drop = 0;
  const turn = g.turn;
  const pivot = turn ? smooth(turn.weight) * stand : 0;
  const load = pivot && turn.step >= 0 ? (turn.step ? 1 : -1) * turn.lift * pivot : 0;
  m.bones.hips.position.x -= 0.047 * load;
  m.bones.hips.position.y -= 0.03 * Math.abs(load);
  for (const side of m.sides) {
    const { foot, shin, thigh, s } = side;
    const sample = boots[s === 1 ? 1 : 0],
      { goal, q } = sample;
    foot.getWorldPosition(goal);
    foot.getWorldQuaternion(q);
    let lift = 0;
    if (pivot) {
      const index = s === 1 ? 1 : 0;
      const heading = pi - turn.angle[index];
      if (index === turn.step) lift = turn.lift * pivot;
      forward.set(s * (0.148 + 0.046 * lift), 0, s * 0.025).applyAxisAngle(up, heading);
      goal.x = lerp(goal.x, p.pos.x + forward.x * scale, pivot);
      goal.z = lerp(goal.z, p.pos.z + forward.z * scale, pivot);
      q.slerp(flat.setFromAxisAngle(up, heading + s * 0.14), pivot);
    }
    const x = goal.x - p.pos.x,
      z = goal.z - p.pos.z;
    const rise = groundHeight(g, x, z);
    // Average over one sole width, so the ankle rolls over a ridge
    // instead of snapping when its centre crosses the peak.
    const spanX = groundHeight(g, x - 0.148, z) - groundHeight(g, x + 0.148, z);
    const spanZ = groundHeight(g, x, z - 0.148) - groundHeight(g, x, z + 0.148);
    normal.set(spanX, 0.296, spanZ).normalize();
    forward.set(0, 0, 1).applyQuaternion(q);
    flat.setFromAxisAngle(up, Math.atan2(forward.x, forward.z));
    q.slerp(flat, stand);
    align.setFromUnitVectors(up, normal);
    q.premultiply(align);
    // At toe-off the pivot moves from heel to forefoot. Use the lower
    // end of the real boot instead of forcing the ankle to a fixed Y.
    const contact = Math.max(
      endHeight(-0.04, q, scale, g, x, z),
      endHeight(0.117, q, scale, g, x, z),
      endHeight(0.038, q, scale, g, x, z),
    );
    const swing = Math.max(0, goal.y - p.pos.y - 0.128 * scale);
    const low = p.pos.y + contact + lift * 0.106;
    const free = smooth(swing / 0.31) * (1 - stand);
    const height = lerp(low, Math.max(low, goal.y + Math.max(0, rise) * 0.66), free);
    const weight = blend * (1 - free * 0.86 * smooth((goal.y - low) / 0.13));
    sample.weight = weight;
    goal.y += clamp(height - goal.y, -0.267, 0.51);
    thigh.getWorldPosition(hip);
    const span = (shin.position.length() + foot.position.length()) * scale - 0.013;
    const horizontal = (hip.x - goal.x) ** 2 + (hip.z - goal.z) ** 2;
    const vertical = Math.sqrt(Math.max(0.001, span * span - horizontal));
    drop = Math.max(drop, (hip.y - goal.y - vertical) * weight);
  }
  m.bones.hips.position.y -= Math.min(0.164, drop) / scale;
  for (const { s, thigh, shin, foot } of m.sides) {
    const { goal, q, weight } = boots[s === 1 ? 1 : 0];
    // Keep the current knee plane while correcting its bend. Bias
    // toward the toe heading near full extension, where that plane
    // has no stable direction.
    thigh.getWorldPosition(hip);
    shin.getWorldPosition(pole).sub(hip);
    axis.subVectors(goal, hip).normalize();
    pole.addScaledVector(axis, -pole.dot(axis));
    forward.set(s * 0.16, 0, 1).applyQuaternion(q);
    pole.addScaledVector(forward, 0.123).normalize();
    oldHip.copy(thigh.quaternion);
    oldKnee.copy(shin.quaternion);
    reach(thigh, shin, foot, goal, 1, pole, 0.021);
    thigh.quaternion.slerp(oldHip, 1 - weight);
    shin.quaternion.slerp(oldKnee, 1 - weight);
    shin.getWorldQuaternion(parent);
    foot.quaternion.slerp(direction.copy(parent).invert().multiply(q), weight);
  }
}
