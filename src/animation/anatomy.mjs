import { Quaternion } from "three";
import { V, rad, smooth } from "../shared.mjs";

const down = new V(0, -1, 0);
const x = new V(1, 0, 0),
  y = new V(0, 1, 0);

// Jaw pushes off the ball of the foot. The toe pad counter-rotates so
// the five individual claws can stay flat while the heel peels up.
export const toePivot = { drop: 77, forward: 51, sole: 100 };
export function padHeight(m, pitch) {
  const { drop, forward, sole } = toePivot;
  return m.scale * (sole + drop * (Math.cos(pitch) - 1) + forward * Math.sin(pitch));
}

// The rest mesh has splayed limbs. Measure bend in the coordinates of
// each actual bone, not the vertical axis of the texture or the world.
export function restAxes(bone) {
  const axis = bone.position.clone().normalize();
  const align = new Quaternion().setFromUnitVectors(down, axis);
  return { axis, align, undo: align.clone().invert() };
}

const upper = new Quaternion(),
  lower = new Quaternion(),
  palm = new Quaternion();
const parent = new Quaternion(),
  turn = new Quaternion();
// In this moving frame Y points up the radius and Z is the inside of
// the elbow. Bending the elbow and rolling the forearm are independent.
// Keep both bone lengths fixed, even at the extremes of the animation.
export function poseArm(root, side, frame, bend, roll, tilt) {
  const { arm, fore, hand, humerus, radius } = side;
  upper.copy(frame).multiply(turn.setFromAxisAngle(x, bend)).multiply(humerus.undo);
  lower.copy(frame).multiply(turn.setFromAxisAngle(y, roll));
  palm.copy(lower).multiply(turn.setFromAxisAngle(x, tilt));
  lower.multiply(radius.undo);
  arm.parent.getWorldQuaternion(parent);
  arm.quaternion.copy(parent.invert()).multiply(root.quaternion).multiply(upper);
  fore.quaternion.copy(upper.invert()).multiply(lower);
  hand.quaternion.copy(lower.invert()).multiply(palm);
}

const vector = new V(),
  axis = new V();
const joint = new Quaternion(),
  twist = new Quaternion(),
  swing = new Quaternion();

// Give the upper arm the turn into the bend plane. Exactly at extension
// there is no such plane, so keep the authored shoulder rotation.
// The opposite turn on the child preserves every solved contact point.
function hingePlane(first, second, proximal, distal, sign) {
  joint.copy(proximal.undo).multiply(second.quaternion).multiply(distal.align);
  vector.copy(down).applyQuaternion(joint);
  if (vector.x * vector.x + vector.z * vector.z < 1e-12) return vector;
  const angle = Math.atan2(sign * vector.x, sign * vector.z);
  twist.setFromAxisAngle(proximal.axis, -angle);
  first.quaternion.multiply(twist);
  second.quaternion.premultiply(twist.invert());
  return vector;
}

export function setElbow({ arm, fore, humerus, radius }) {
  hingePlane(arm, fore, humerus, radius, 1);
}

export function setKnees(m) {
  for (const { thigh, shin, foot, femur, tibia } of m.sides) {
    const direction = hingePlane(thigh, shin, femur, tibia, -1);
    // At extension the knee is nearly locked. Deep flexion permits a
    // modest swivel. Split the required turnout with the foot, rather
    // than winding the calf around the shin to flatten the sole.
    joint.copy(femur.undo).multiply(shin.quaternion).multiply(tibia.align);
    const swivel = 2 * Math.atan2(joint.y, joint.w);
    const flex = down.angleTo(direction);
    const limit = rad * (5 + 29 * smooth(flex / 1.85));
    joint.premultiply(turn.setFromAxisAngle(x, -flex)).multiply(tibia.undo).multiply(foot.quaternion);
    const toe = Math.atan2(2 * joint.y * joint.w, joint.w * joint.w - joint.y * joint.y);
    const share = limit * Math.tanh((toe * 0.63) / limit);
    twist.setFromAxisAngle(tibia.axis, swivel - share);
    shin.quaternion.multiply(twist);
    foot.quaternion.premultiply(twist.invert());
  }
}

// A reach behind the head can put the pole on the far side of the
// shoulder. Rebuild the solved elbow as flexion plus pronation, never
// as a sideways bend. Shoulder roll preserves both contact positions.
export function guardArm(side, swat, across) {
  const { s, arm, fore, hand, humerus, radius } = side;
  joint.copy(humerus.undo).multiply(fore.quaternion).multiply(radius.align);
  vector.copy(down).applyQuaternion(joint);
  const plane = Math.atan2(vector.x, vector.z);
  const bend = down.angleTo(vector);
  arm.quaternion.multiply(turn.setFromAxisAngle(humerus.axis, -plane));
  fore.quaternion
    .copy(humerus.align)
    .multiply(turn.setFromAxisAngle(x, -bend))
    .multiply(turn.setFromAxisAngle(y, -s * 0.72 * (1 - swat * 0.86)))
    .multiply(radius.undo);
  fore.getWorldQuaternion(parent);
  parent.multiply(radius.align).invert();
  vector.copy(across).applyQuaternion(parent);
  axis.crossVectors(down, vector).normalize();
  const aim = Math.min(down.angleTo(vector), 0.48) * (1 - swat * 0.82);
  hand.quaternion.copy(radius.align).multiply(turn.setFromAxisAngle(axis, aim));
}

// Measure the forearm in palm coordinates. An elliptical cone allows
// more flexion than sideways motion. A soft edge avoids a velocity
// discontinuity as the wrist approaches its stop.
function solveWrist({ fore, hand, radius, humerus }, flex, sideways, soft = 0.78) {
  joint.copy(radius.undo).multiply(hand.quaternion);
  twist.set(0, joint.y, 0, joint.w).normalize();
  // Pronation belongs to the forearm. Use a quaternion projection, not
  // a wrapped half-angle that can jump when the palm turns over.
  fore.quaternion.multiply(radius.align).multiply(twist).multiply(radius.undo);
  // When a high support would require turning the palm all the way
  // around, let the fingers change heading and carry the body on the
  // heel of the hand. Do not send the excess roll back to the wrist.
  lower.copy(humerus.undo).multiply(fore.quaternion).multiply(radius.align);
  const roll = 2 * Math.atan2(lower.w < 0 ? -lower.y : lower.y, Math.abs(lower.w));
  const extra = Math.abs(roll) - 82 * rad;
  if (extra > 0) {
    const free = 12 * rad;
    const excess = extra - free * Math.tanh(extra / free);
    fore.quaternion.multiply(turn.setFromAxisAngle(radius.axis, Math.sign(roll) * excess));
  }
  swing.copy(twist).invert().multiply(joint);
  vector.copy(down).applyQuaternion(joint.invert());
  const distance = Math.hypot(vector.x, vector.z);
  if (distance > 1e-8) {
    const limit = (rad * distance) / Math.hypot(vector.x / flex, vector.z / sideways);
    const bend = Math.atan2(distance, -vector.y);
    const edge = limit * soft;
    if (bend > edge) {
      const free = limit - edge;
      const stop = edge + free * Math.tanh((bend - edge) / free);
      axis.crossVectors(vector, down).normalize();
      swing.setFromAxisAngle(axis, stop);
    }
  }
  hand.quaternion.copy(radius.align).multiply(swing);
}

export function articulateArms(m) {
  for (const side of m.sides) {
    setElbow(side);
    // Jaw bears weight through a broad pad. Allow the extension of a
    // planted palm. A hanging hand has much less sideways travel.
    if (m.id === "jaw") solveWrist(side, 67, 68, 0.9);
    else if (m.id === "rider") solveWrist(side, 40, 36);
    else if (m.id === "female") solveWrist(side, 43, 31);
    else solveWrist(side, 36, 29);
  }
}
