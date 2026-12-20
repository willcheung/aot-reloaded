import { Matrix4, Quaternion } from "three";
import { V, clamp, rad, smooth } from "../shared.mjs";

const pivot = new Quaternion(),
  aim = new Quaternion(),
  turn = new Quaternion(),
  frame = new Quaternion();
const up = new V(),
  front = new V(),
  right = new V(),
  line = new V(),
  bend = new V();
const basis = new Matrix4(),
  x = new V(1, 0, 0),
  y = new V(0, 1, 0);

// Keep one rotation arc throughout a release. A moving base pose on the
// other side of 180 degrees must not make a joint reverse halfway through.
export function follow(bone, frame, w) {
  const to = frame.q;
  const q = bone.quaternion;
  const reference = (frame.mid ??= q.clone().slerp(to, 0.5));
  // Rebuild the halfway point on the chosen hemisphere. Both ends
  // can keep moving while we unwind, e.g. Jaw planting its lead paw.
  const k = q.dot(reference) * to.dot(reference) < 0 ? -1 : 1;
  pivot.set(q.x + k * to.x, q.y + k * to.y, q.z + k * to.z, q.w + k * to.w).normalize();
  // During a roll *both* endpoints may rotate past the starting
  // hemisphere. Carry the arc through those rotations.
  if (frame.moving) reference.copy(pivot);
  if (w > 0.5) q.slerpQuaternions(pivot, to, 2 * w - 1);
  else q.slerp(pivot, 2 * w);
}

function transfer(bone, q, frames, weight) {
  const arc = (frames[bone.name] ??= { q: new Quaternion(), moving: true });
  arc.q.copy(q);
  follow(bone, arc, weight);
  if (weight === 1) arc.mid = null;
}

// A rotation in the figure's frame moves the actual femur. The knee
// only flexes around its anatomical axis. Match both bind-pose offsets.
export function turnLeg(root, side, plane, flex, pitch, weight, frames) {
  const { thigh, shin, foot, femur, tibia } = side;
  thigh.parent.getWorldQuaternion(aim);
  aim.invert().multiply(root.quaternion).multiply(plane).multiply(femur.undo);
  transfer(thigh, aim, frames, weight);
  aim.copy(femur.align).multiply(turn.setFromAxisAngle(x, flex)).multiply(tibia.undo);
  transfer(shin, aim, frames, weight);
  aim.copy(tibia.align).multiply(turn.setFromAxisAngle(x, pitch));
  transfer(foot, aim, frames, weight);
}

// When the wrist passes across the opposite shoulder, a fixed elbow pole
// can line up with the arm and then reverse. Carry the last bend plane
// along the arm arc. A well-separated pole gradually resumes control.
function guideSweep(frames, time, pole) {
  const leverage = bend.length() / Math.max(1e-8, pole.length());
  const last = frames.sweep;
  if (!last || time < last.time || time - last.time > 0.08) {
    if (leverage < 0.001) {
      bend.copy(y);
      if (Math.abs(line.y) > 0.78) bend.copy(x);
      bend.addScaledVector(line, -bend.dot(line));
    }
    bend.normalize();
    frames.sweep = { line: line.clone(), plane: bend.clone(), time, sign: 1 };
    return;
  }
  const prev = last.plane.applyQuaternion(turn.setFromUnitVectors(last.line, line));
  bend.normalize();
  const along = prev.dot(bend);
  const cross = right.crossVectors(prev, bend).dot(line);
  let angle = Math.atan2(cross, along);
  if (along < -0.94) angle = last.sign * Math.abs(angle);
  else if (Math.abs(cross) > 0.08) last.sign = Math.sign(cross);
  const rate =
    Math.min(0.132, (time - last.time) * 10.7) * smooth(leverage / 0.65) * smooth((0.678 - time) / 0.208);
  bend.copy(prev).applyAxisAngle(line, clamp(angle, -rate, rate));
  last.plane.copy(bend);
  last.line.copy(line);
  last.time = time;
}

// A straight path to a new contact may cross a shoulder or hip, flipping
// the bend plane. Solve the destination in its own frame first. Then
// transfer weight along a continuous joint arc with fixed segment lengths.
export function reachArc(
  root,
  side,
  goal,
  pole,
  weight,
  frames,
  {
    leg = false,
    support = false,
    minimumDrop = 0.25,
    tilt = 0,
    roll = 0,
    clearance = 0.24,
    soft = 0.076,
    sweepTime,
  } = {},
) {
  if (!weight) return;
  const upper = leg ? side.thigh : side.arm,
    lower = leg ? side.shin : side.fore,
    end = leg ? side.foot : side.hand;
  const a = leg ? side.femur : side.humerus,
    b = leg ? side.tibia : side.radius;
  const L = lower.position.length(),
    F = end.position.length(),
    span = L + F;
  upper.getWorldPosition(line);
  line.subVectors(goal, line).divideScalar(root.scale.y).applyQuaternion(aim.copy(root.quaternion).invert());
  // Support stays below the socket. A strike stops reaching if the
  // opponent has already crossed behind the joint.
  if (support) line.y = Math.min(line.y, -minimumDrop * span);
  else line.z = Math.max(line.z, span * clearance);
  const length = line.length();
  if (length < 1e-7) return;
  line.divideScalar(length).applyQuaternion(root.quaternion);
  bend.copy(pole).addScaledVector(line, -pole.dot(line));
  if (sweepTime !== undefined) guideSweep(frames, sweepTime, pole);
  else {
    if (bend.lengthSq() < 1e-8) return;
    bend.normalize();
  }
  // A soft extension stop leaves the limb a few degrees short of locking,
  // even if the contact point is moving away at speed.
  const min = Math.sqrt(L * L + F * F + 2 * L * F * Math.cos(rad * 134));
  const max = span - 0.004,
    slack = span * soft;
  const d =
    length > max - slack ? max - slack * Math.exp((max - slack - length) / slack) : Math.max(length, min);
  const alpha = Math.acos(clamp((L * L + d * d - F * F) / (2 * L * d), -1, 1));
  const flex = Math.acos(clamp((d * d - L * L - F * F) / (2 * L * F), -1, 1));
  up.copy(line).multiplyScalar(-Math.cos(alpha)).addScaledVector(bend, -Math.sin(alpha));
  front.copy(bend).multiplyScalar(Math.cos(alpha)).addScaledVector(line, -Math.sin(alpha));
  if (!leg) front.negate();
  right.crossVectors(up, front);
  frame.setFromRotationMatrix(basis.makeBasis(right, up, front));
  upper.parent.getWorldQuaternion(aim);
  transfer(upper, aim.invert().multiply(frame).multiply(a.undo), frames, weight);
  aim.copy(a.align).multiply(turn.setFromAxisAngle(x, leg ? flex : -flex));
  if (roll) aim.multiply(turn.setFromAxisAngle(y, side.s * roll));
  transfer(lower, aim.multiply(b.undo), frames, weight);
  if (support && leg) {
    aim.copy(frame).multiply(turn).multiply(b.undo).invert().multiply(root.quaternion);
    aim.multiply(turn.setFromAxisAngle(y, side.s * (0.15 + 0.19 * tilt)));
  } else aim.copy(b.align);
  transfer(end, aim.multiply(turn.setFromAxisAngle(x, tilt)), frames, weight);
}
