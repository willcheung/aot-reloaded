import { Matrix4 } from "three";
import { V, clamp } from "../shared.mjs";

export const maxBruises = 5;
const near = new V(),
  line = new V(),
  offset = new V(),
  normal = new V(),
  center = new V();
const inverse = new Matrix4();

// Resolve the contact on a live body segment. This uses the skin's
// undeformed coordinates, including the splay of the upper arm and thigh.
// A later pose, target change or fall cannot move it to the other limb.
export function bruise(actor, time, site, direction, strength, bone) {
  if (actor.id === "rider" || strength < 0.14) return;
  const { model } = actor;
  const { bones, sides, profile: p, root } = model;
  const unit = model.scale * root.scale.y;
  let joint,
    best = Infinity,
    extent;
  function sample(start, end, width) {
    if (bone && start.name !== bone) return;
    near.setFromMatrixPosition(start.matrixWorld);
    line.setFromMatrixPosition(end.matrixWorld).sub(near);
    const u = clamp(offset.subVectors(site, near).dot(line) / Math.max(1e-6, line.lengthSq()), 0, 1);
    near.addScaledVector(line, u);
    offset.subVectors(site, near);
    const distance = offset.length();
    const radius = width * unit;
    if (distance > 1e-5) offset.divideScalar(distance);
    else offset.copy(direction);
    // At a guard, prefer the surface facing the incoming fist over the
    // other side of the forearm or the chest immediately behind it.
    const cost = Math.abs(distance - radius) + radius * Math.max(0, 0.23 - offset.dot(direction));
    if (cost >= best) return;
    best = cost;
    joint = start;
    extent = radius;
    normal.copy(offset);
    center.copy(near).addScaledVector(normal, radius);
  }
  sample(bones.hips, bones.spine, p.body[4]);
  sample(bones.spine, bones.chest, p.body[2]);
  sample(bones.chest, bones.neck, 0.51 * (p.body[0] + p.body[1]));
  sample(bones.neck, bones.head, p.body[5]);
  sample(bones.head, bones.head, p.head * 1.18);
  for (const side of sides) {
    sample(side.thigh, side.shin, p.leg[1]);
    sample(side.shin, side.foot, p.leg[5]);
    sample(side.foot, side.foot, p.leg[7] * 1.52);
    sample(side.arm, side.fore, p.arm[1]);
    sample(side.fore, side.hand, p.arm[5]);
    sample(side.hand, side.hand, p.hand * 1.67);
  }
  if (!joint || best > 0.112 * actor.h || normal.lengthSq() < 0.5) return;
  inverse.copy(joint.matrixWorld).invert();
  center.applyMatrix4(inverse).add(joint.userData.ref);
  normal.transformDirection(inverse);
  // The strike capsule uses the full breadth of the shoulders. The
  // ribcage itself has a shallower elliptical section front to back.
  if (joint === bones.chest || joint === bones.spine || joint === bones.hips) {
    const ratio = joint === bones.chest ? 0.59 : 0.69;
    const section = 1 / Math.sqrt(1 + (1 / (ratio * ratio) - 1) * normal.z ** 2);
    center.addScaledVector(normal, (extent / root.scale.y) * (section - 1));
  }
  const hard = actor.id === "war" || actor.id === "armored" || (actor.low && joint === bones.head);
  const radius = clamp(extent / root.scale.y, 0.087, 0.157) * (0.77 + 0.37 * strength);
  const marks = (actor.bruises ??= []);
  const i = marks.findIndex(
    (m) => m.bone === joint.name && m.center.distanceToSquared(center) < radius * radius * 0.56,
  );
  if (i !== -1) {
    const previous = marks.splice(i, 1)[0];
    if (time - previous.time < 4) strength = Math.max(strength, previous.strength * 0.88) + 0.09;
  }
  if (marks.length === maxBruises) marks.shift();
  marks.push({
    bone: joint.name,
    time,
    center: center.clone(),
    normal: normal.clone(),
    radius,
    strength: Math.min(strength, 1),
    hard,
  });
}
