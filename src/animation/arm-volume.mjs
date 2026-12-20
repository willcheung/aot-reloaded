import { V, smooth } from "../shared.mjs";
import { Quaternion } from "three";

const direction = new V();
const back = new V();
const rest = new Quaternion();
const roll = new Quaternion();

// The shoulder blade rises and turns with an overhead reach. Rotate
// around a partially elevated upper arm to preserve the cap even when
// an exaggerated stride twists the palm all the way over.
export function shoulderCap({ deltoid, upperTwist, humerus, arm, s }, scale, profile, cover = 0) {
  const from = humerus.axis;
  direction.copy(from).applyQuaternion(arm.quaternion);
  const raise = smooth((direction.y - from.y) / 1.66);
  if (upperTwist) {
    // A continuous shoulder sleeve needs a progressive turn from the rib
    // cage to the humerus. Follow the swing and only part of the roll,
    // keeping the axilla open even when the arm passes overhead.
    const depth = profile.arm[1] * scale;
    const q = arm.quaternion;
    const twist = q.x * from.x + q.y * from.y + q.z * from.z;
    // The hand can travel over the shoulder to the nape. Project the
    // axial turn about that posture instead of assuming a hanging arm.
    // Products of quaternion components are unchanged by a sign flip
    // and soften the twist at full extension, where roll is ambiguous.
    const center = 2.06 * s * cover;
    const u = Math.cos(0.5 * center),
      v = Math.sin(0.5 * center);
    const a = q.w * u + twist * v;
    const b = twist * u - q.w * v;
    const across = raise * smooth((-s * direction.x - 0.06) / 0.61);
    const turn = center + (2.21 * a * b) / (0.079 + 0.42 * across + a * a + 0.315 * b * b);
    back.copy(direction).lerp(from, 0.57 + 0.12 * across);
    back.x += s * 0.369 * raise;
    back.normalize();
    deltoid.quaternion.setFromUnitVectors(from, back).multiply(roll.setFromAxisAngle(from, 0.302 * turn));
    deltoid.position.copy(deltoid.userData.rest);
    deltoid.position.y += depth * 0.231 * raise;
    deltoid.position.z += depth * 0.114 * direction.z;
    // Carry the swing down the limb with a larger share of the twist.
    // Across the face the elbow can point almost opposite the cap.
    // Ease out of the bisector before its direction becomes ambiguous.
    back
      .multiplyScalar(1.49 - 0.53 * back.dot(direction))
      .add(direction)
      .normalize();
    upperTwist.quaternion.setFromUnitVectors(from, back).multiply(roll.setFromAxisAngle(from, 0.654 * turn));
    upperTwist.position.copy(upperTwist.userData.rest);
    upperTwist.position.y += depth * 0.096 * raise;
    upperTwist.position.z += depth * 0.071 * direction.z;
    return;
  }
  if (!profile.normal) {
    // The humerus turns inside the socket. Its skin weights cannot
    // maintain the volume of the covering muscle at high elevation.
    const depth = profile.arm[1] * scale;
    deltoid.position.copy(deltoid.userData.rest);
    deltoid.position.y += depth * 0.29 * raise;
    deltoid.position.z += depth * 0.23 * direction.z;
    deltoid.position.x -= s * depth * 0.095;
    deltoid.rotation.set(-0.23 * direction.z, 0, s * 0.24 * raise);
    const size = 0.72 + 0.28 * raise;
    deltoid.scale.set(size, size, size);
    return;
  }
  direction.lerp(from, 0.42);
  direction.x += s * 0.573 * raise;
  direction.normalize();
  deltoid.quaternion.setFromUnitVectors(from, direction);
  // Project the twist onto the long axis. The bounded response fades
  // at a half turn, so crossing that angle never inverts the shoulder.
  const q = arm.quaternion;
  const twist = q.x * from.x + q.y * from.y + q.z * from.z;
  const turn = (q.w * twist) / (0.078 + q.w * q.w + 0.287 * twist * twist);
  deltoid.quaternion.multiply(roll.setFromAxisAngle(from, turn));
  deltoid.position.copy(deltoid.userData.rest);
  deltoid.position.y += 0.19 * profile.arm[1] * scale * raise;
}

// Drive skin correctives from the *final* elbow angle. This includes
// moving targets, interrupted strikes and a forearm taking body weight
// on the ground. Neither extra joint can move the wrist or a hit target.
export function armVolume(side, scale, profile) {
  const { humerus, radius, fore, brachium, olecranon } = side;
  direction.copy(radius.axis).applyQuaternion(fore.quaternion);
  const bend = humerus.axis.dot(direction);
  const flex = smooth((0.95 - bend) / 1.38);
  const width = profile.arm[1] * scale;
  const elbow = profile.arm[3] * scale;

  // The biceps shortens and rises toward the shoulder as the elbow
  // closes. The muscle is shallower at full extension.
  brachium.position.copy(brachium.userData.rest);
  brachium.position.z += (0.274 * flex - 0.053) * width;
  brachium.position.y += 0.184 * flex * width;
  brachium.scale.set(1 + 0.107 * flex, 1 - 0.154 * flex, 1 + 0.092 * flex);

  // A straight blend of the two joint matrices pinches the back of
  // the elbow. Carry its bony point around the bisector, leaving axial
  // rotation to the radius as the palm turns over.
  olecranon.quaternion.setFromUnitVectors(radius.axis, direction).slerp(rest, 0.5);
  back.set(0, 0, -1).applyQuaternion(olecranon.quaternion);
  olecranon.position.copy(olecranon.userData.rest).addScaledVector(back, 0.147 * flex * elbow);
  if (side.radialis) {
    // The brachioradialis bridges the outside of the elbow. Its belly
    // rises when the elbow bends, and follows the radius part way as
    // the palm turns. The bony point on the back stays independent.
    const muscle = side.radialis;
    muscle.quaternion.copy(olecranon.quaternion);
    const q = fore.quaternion,
      from = radius.axis;
    const twist = q.x * from.x + q.y * from.y + q.z * from.z;
    const turn = (q.w * twist) / (0.21 + q.w * q.w + 0.4 * twist * twist);
    muscle.quaternion.multiply(roll.setFromAxisAngle(from, 0.41 * turn));
    back.set(side.s * 0.142, -0.037, 0.084).applyQuaternion(muscle.quaternion);
    muscle.position.copy(muscle.userData.rest).addScaledVector(back, flex * elbow);
    muscle.scale.set(1 + 0.059 * flex, 1 - 0.073 * flex, 1 + 0.037 * flex);
  }
}
