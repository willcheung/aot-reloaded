import { Quaternion, Vector3 } from "three";

const target = new Vector3(),
  axis = new Vector3(),
  knee = new Vector3(),
  pole = new Vector3(),
  from = new Vector3(),
  to = new Vector3(),
  delta = new Vector3();
const orientation = new Quaternion(),
  upper = new Quaternion(),
  lower = new Quaternion();

// The incoming contact skeleton locates the ankle high on the shin.
// Fit the two skin segments to the same hip and sole, in thigh space.
// Keep the original bend plane and distal orientation, including when
// the foot is pointed down or turned out for a strike. No world reads.
export function fitLeg({ thigh, shin, foot }, drop) {
  const a = shin.userData.rest,
    b = foot.userData.rest;
  // Direct posing and gallery playback already use the sculpt's bones.
  if (shin.position.equals(a) && foot.position.equals(b)) return;
  orientation.multiplyQuaternions(shin.quaternion, foot.quaternion);
  target.copy(foot.position).applyQuaternion(shin.quaternion).add(shin.position);
  axis.copy(target).normalize();
  pole.copy(shin.position).addScaledVector(axis, -shin.position.dot(axis));
  // A straight leg has no unique bend plane. Bias it toward the
  // front of the kneecap as the upper and lower axes line up.
  pole.z += Math.max(0, 0.025 - pole.length());
  delta.set(0, -drop, 0).applyQuaternion(orientation);
  target.add(delta);
  const d = Math.max(1e-6, target.length());
  axis.copy(target).divideScalar(d);
  pole.addScaledVector(axis, -axis.dot(pole)).normalize();
  const u = a.length(),
    v = b.length();
  const along = Math.min(u, (u * u - v * v + d * d) / (2 * d));
  knee
    .copy(axis)
    .multiplyScalar(along)
    .addScaledVector(pole, Math.sqrt(Math.max(0, u * u - along * along)));
  upper.setFromUnitVectors(from.copy(a).normalize(), to.copy(knee).normalize());
  to.subVectors(target, knee);
  lower.setFromUnitVectors(from.copy(b).normalize().applyQuaternion(shin.quaternion), to.normalize());
  lower.multiply(shin.quaternion);
  thigh.quaternion.multiply(upper);
  shin.quaternion.multiplyQuaternions(upper.invert(), lower);
  foot.quaternion.multiplyQuaternions(lower.invert(), orientation);
  shin.position.copy(a);
  foot.position.copy(b);
}
