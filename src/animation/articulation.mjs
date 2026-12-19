// Joint controls for the scout. The arms in the atlas spread slightly at
// rest. Remove that spread before flexing an elbow about its own axis.
import { Euler, Matrix4, Quaternion } from "three";
import { V, clamp, lerp, sat, smooth, tau } from "../shared.mjs";
import { rig } from "./rig.mjs";
const euler = new Euler(0, 0, 0, "YXZ"),
  rotation = new Quaternion(),
  q = new Quaternion();
const X = new V(1, 0, 0),
  Y = new V(0, 1, 0);
const down = new V(0, -1, 0);

// Angles here are authored relative to neutral. With a high guard and
// the other arm trailing a dodge, two shoulder poses can be more than
// half a turn apart. Shortest-path slerp then flips shoulders through
// the back on the next frame. Split at the authored arc's midpoint.
const middle = new Quaternion();
function blendPose(from, to, w) {
  if (w >= 1) return from.copy(to);
  if (w <= 0) return from;
  if (from.dot(to) >= 0) return from.slerp(to, w);
  middle.set(from.x + to.x, from.y + to.y, from.z + to.z, from.w + to.w).normalize();
  if (w < 0.5) return from.slerp(middle, w * 2);
  return from.copy(middle).slerp(to, w * 2 - 1);
}
export function joint(b, w, x, y = 0, z = 0) {
  if (w >= 1) b.rotation.set(x, y, z, "YXZ");
  else {
    rotation.setFromEuler(euler.set(x, y, z, "YXZ"));
    if (b.name === "hips" || b.name.startsWith("arm")) blendPose(b.quaternion, rotation, w);
    else b.quaternion.slerp(rotation, w);
  }
}
// A raised arm swings forward, opens away from the ribs and can turn its
// bend plane. Carry the wrist along that arc. Keep the prop fixed in the
// glove throughout, including while the hand rolls over on follow-through.
export function armPose(side, w, raise, open, bend, sweep = 0, swivel = 0, roll = 0, flex = 0, cant = 0) {
  const { s } = side;
  rotation
    .setFromEuler(euler.set(-raise, s * sweep, s * open, "YXZ"))
    .multiply(q.setFromAxisAngle(Y, s * swivel));
  directArm(side, w, rotation, bend, roll, flex, cant);
}
// A stroke authored in the direction of travel can supply the upper
// arm's orientation directly. Use the same elbow, forearm and grip.
export function directArm(side, w, aim, bend, roll, flex, cant) {
  const { s, arm, fore, hand, humerus, radius } = side;
  blendPose(arm.quaternion, rotation.copy(aim).multiply(humerus.undo), w);
  rotation.copy(humerus.align).multiply(q.setFromAxisAngle(X, -bend)).multiply(radius.undo);
  fore.quaternion.slerp(rotation, w);
  rotation.copy(radius.align).multiply(q.setFromEuler(euler.set(flex, s * roll, s * cant, "YXZ")));
  hand.quaternion.slerp(rotation, w);
}
export function legs(side, w, fold, bend, spread, point, turn = -0.08) {
  const { s, thigh, shin, foot } = side;
  joint(thigh, w, -fold, turn * s, s * spread);
  joint(shin, w, bend);
  joint(foot, w, point, s * 0.055, -s * 0.046);
}
const mount = [-1, 1].map((s) => new Quaternion().setFromEuler(euler.set(1.22, 0.07 * s, 0.13 * s, "YXZ")));
export const defaultGrip = (s) => mount[s === 1 ? 1 : 0];
// The same local marker works on the visible gear, the bare solver rig
// and the proxy used when the fall simulation takes over.
const grips = [-1, 1].map((s) => new V(s * 0.006, -0.051, 0.013));
export const gripOffset = (s) => grips[s === 1 ? 1 : 0];
export const tipDistance = 0.917;
export function propPoint({ hand, s }, out, length = tipDistance) {
  out.set(0, 0, length).applyQuaternion(defaultGrip(s)).add(gripOffset(s));
  return hand.localToWorld(out);
}
export function grip({ blade, s }) {
  if (blade) blade.quaternion.copy(defaultGrip(s));
}

// Point masses at each end of the links, including some extra weight for
// the belt and gloves. The same estimate drives the pivot and spin rate.
const torsoMass = { hips: 0.175, spine: 0.1, chest: 0.17, neck: 0.041, head: 0.078 };
const limbMass = { thigh: 0.055, shin: 0.072, foot: 0.038, arm: 0.015, fore: 0.02, hand: 0.018 };
function samples(m) {
  if (m.massPoints) return m.massPoints;
  const list = Object.entries(torsoMass).map(([id, mass]) => ({ bone: m.bones[id], mass }));
  for (const leg of m.sides)
    for (const [id, mass] of Object.entries(limbMass)) list.push({ bone: leg[id], mass });
  return (m.massPoints = list);
}
const center = new V(),
  offset = new V(),
  inverse = new Matrix4();
export function massCenter(m, out) {
  m.bones.hips.updateWorldMatrix(true, true);
  out.set(0, 0, 0);
  for (const { bone, mass } of samples(m))
    out.addScaledVector(offset.setFromMatrixPosition(bone.matrixWorld), mass);
  return out;
}
export function carry(m, weight, height, depth) {
  if (weight <= 0) return;
  massCenter(m, center).applyMatrix4(inverse.copy(m.root.matrixWorld).invert());
  const { hips } = m.bones;
  hips.position.addScaledVector(offset.set(0, height, depth).sub(center), weight);
}

// Integrate angular speed over the changing body shape. Build each curve
// just once on the *same* rig the player uses. Normalise the accumulated
// angle to the controller's time budget, with torque at entry and release.
const steps = 120;
export function makeSpin(shape, turns, axisFor, stop) {
  let cumulative;
  function sample(dir) {
    const proxy = rig("rider"),
      sum = new Float64Array(steps + 1);
    proxy.root.add(proxy.bones.hips);
    for (let j = 0; j <= steps; j++) {
      const u = j / steps,
        phase = u * stop;
      shape(proxy, phase, dir, 1);
      const axis = axisFor(phase, dir);
      massCenter(proxy, center);
      let inertia = 0;
      for (const { bone, mass } of samples(proxy)) {
        offset.setFromMatrixPosition(bone.matrixWorld).sub(center);
        inertia += mass * offset.cross(axis).lengthSq();
      }
      // The jacket, belt and limbs have width even in a very tight tuck.
      const load = smooth((u - 0.015) / 0.18) * smooth((1 - u) / 0.18);
      sum[j] = (j ? sum[j - 1] : 0) + load / (0.033 + inertia);
    }
    for (let j = 0; j <= steps; j++) sum[j] /= sum[steps];
    return sum;
  }
  function phase(t) {
    if (!cumulative) cumulative = sample(1);
    const f = sat(t / stop) * steps,
      j = clamp(Math.floor(f), 0, steps - 1);
    return lerp(cumulative[j], cumulative[j + 1], f - j) * turns * tau;
  }
  function spin(m, t, d, w, turn = m.bones.hips.quaternion) {
    shape(m, t, d, w);
    if (t <= 0 || t >= stop) return;
    const angle = phase(t) * (turns === 1 ? 1 : d);
    turn.premultiply(q.setFromAxisAngle(axisFor(t, d), angle));
  }
  spin.phase = phase;
  return spin;
}
