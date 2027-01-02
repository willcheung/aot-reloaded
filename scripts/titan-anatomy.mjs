// Pose authoring overlay. All distances are geometric, in actor space.
// No force estimates, response to injury, or gameplay constraints.
import { Vector3, Matrix4 } from "three";
// Artist guidance from https://github.com/robin38n/human-muscle-rig/blob/main/rig/limits.yaml
// Adapted from forearm and shin flexion and foot dorsiflexion (degrees).
// Source blob 81e8b81e654b52a7f9f913d81bd1c03b7208e879
/*
MIT License

Copyright (c) 2026 Robin Neubauer

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
const ranges = {
  elbow: { limit: [-10, 150], easy: [0, 145] },
  knee: { limit: [-2, 161], easy: [0, 138] },
  ankle: { limit: [-70, 40], easy: [-55, 20] },
};

const degrees = 180 / Math.PI;
const v = (...p) => new Vector3(...p);
const reference = (b) => b.userData.ref.clone();
const span = (a, b) => reference(a).distanceTo(reference(b));
const angle = (a, b) => a.angleTo(b) * degrees;
const length = (ps) => ps.slice(1).reduce((acc, p, i) => acc + p.distanceTo(ps[i]), 0);
function bend(from, mid, to) {
  const axis = to.clone().sub(from);
  const delta = mid.clone().sub(from);
  const other = to.clone().sub(mid);
  const projected = delta.clone().projectOnVector(axis).add(from);
  const ray = mid.clone().sub(projected);
  const pole =
    ray.lengthSq() > 1e-9 ? mid.clone().addScaledVector(ray.normalize(), 0.33 * delta.length()) : null;
  return { angle: angle(delta, other), points: [from, mid, to], projected, pole };
}
function interval(what, value) {
  const { limit, easy } = ranges[what];
  return value < limit[0] || value > limit[1]
    ? "outside"
    : value < easy[0] || value > easy[1]
      ? "near limit"
      : "within";
}

// Each anchor is rigidly attached to a render joint. A via point can
// follow a sliding kneecap, tip of the elbow or the shoulder blade.
// Lengths use the complete broken line, including each via point.
export function pathDefinitions(m) {
  const paths = [];
  const { hips, spine, chest, neck } = m.bones;
  const add = (part, s, name, ...knots) => {
    if (knots.every(Boolean)) paths.push({ part, s, name, knots, base: length(knots.map((k) => k.rest)) });
  };
  const point = (bone, location) => {
    if (!bone) return null;
    return { name: bone.name, offset: location.clone().sub(reference(bone)), rest: location };
  };
  const pin = (bone, origin, x, y, z) => point(bone, reference(origin).add(v(x, y, z)));
  const on = (bone, a, b, t, x, y, z) =>
    point(
      bone,
      reference(a)
        .lerp(reference(b), t)
        .add(v(x, y, z)),
    );
  for (const side of m.sides) {
    const { s, arm, fore, hand, thigh, shin, foot, scapula, deltoid, patella, olecranon } = side;
    const h = span(arm, fore),
      w = span(fore, hand),
      t = span(thigh, shin),
      c = span(shin, foot);
    const r = span(chest, arm),
      d = span(chest, spine);
    add(
      "shoulder",
      s,
      "Pectoralis major",
      pin(chest, chest, s * 0.054 * r, 0.22 * r, 0.541 * r),
      pin(side.pectoral || chest, chest, s * 0.484 * r, 0.37 * r, 0.619 * r),
      on(arm, arm, fore, 0.288, -s * 0.11 * h, 0, 0.154 * h),
    );
    add(
      "shoulder",
      s,
      "Deltoid",
      pin(scapula || chest, arm, -s * 0.07 * h, 0.105 * h, -0.044 * h),
      pin(deltoid || chest, arm, s * 0.26 * h, 0.025 * h, 0.102 * h),
      on(arm, arm, fore, 0.487, s * 0.11 * h, 0, 0.043 * h),
    );
    add(
      "back",
      s,
      "Trapezius",
      pin(neck, neck, s * 0.091 * r, 0.06 * r, -0.28 * r),
      pin(scapula || chest, arm, -s * 0.22 * r, 0.017 * r, -0.29 * r),
    );
    add(
      "back",
      s,
      "Latissimus",
      pin(hips, hips, s * 0.16 * r, 0.38 * r, -0.27 * r),
      pin(chest, chest, s * 0.59 * r, -0.148 * r, -0.34 * r),
      on(arm, arm, fore, 0.26, -s * 0.115 * h, 0, -0.093 * h),
    );
    add(
      "elbow",
      s,
      "Biceps",
      pin(scapula || chest, arm, -s * 0.077 * h, 0.033 * h, 0.135 * h),
      on(side.brachium || arm, arm, fore, 0.525, 0, 0, 0.214 * h),
      on(fore, fore, hand, 0.163, 0, 0, 0.071 * w),
    );
    add(
      "elbow",
      s,
      "Triceps",
      on(arm, arm, fore, 0.173, 0, 0, -0.127 * h),
      on(arm, arm, fore, 0.683, 0, 0, -0.218 * h),
      pin(olecranon || arm, fore, 0, -0.012 * h, -0.176 * h),
      on(fore, fore, hand, 0.073, 0, 0, -0.126 * w),
    );
    add(
      "forearm",
      s,
      "Brachioradialis",
      on(arm, arm, fore, 0.804, s * 0.11 * h, 0, 0.041 * h),
      on(side.radialis || fore, fore, hand, 0.166, s * 0.148 * w, 0, 0.115 * w),
      pin(fore, hand, s * 0.087 * w, 0.067 * w, 0.011 * w),
    );
    add(
      "forearm",
      s,
      "Wrist extensors",
      pin(arm, fore, s * 0.12 * h, 0.025 * h, -0.071 * h),
      on(fore, fore, hand, 0.48, s * 0.08 * w, 0, -0.117 * w),
      pin(hand, hand, s * 0.06 * w, -0.135 * w, -0.091 * w),
    );
    add(
      "torso",
      s,
      "Rectus abdominis",
      pin(hips, hips, s * 0.19 * d, -0.318 * d, 0.7 * d),
      pin(spine, spine, s * 0.257 * d, -0.11 * d, 0.973 * d),
      pin(chest, chest, s * 0.31 * d, 0.092 * d, 1.024 * d),
    );
    add(
      "torso",
      s,
      "External oblique",
      pin(chest, chest, s * 0.73 * r, -0.038 * r, 0.188 * r),
      pin(spine, spine, s * 0.483 * r, -0.044 * r, 0.256 * r),
      pin(hips, hips, s * 0.256 * r, -0.05 * r, 0.344 * r),
    );
    add(
      "knee",
      s,
      "Vasti",
      on(thigh, thigh, shin, 0.121, s * 0.059 * t, 0, 0.135 * t),
      on(side.quad || thigh, thigh, shin, 0.59, s * 0.028 * t, 0, 0.216 * t),
      pin(patella || thigh, shin, 0, 0.006 * t, 0.149 * t),
      on(shin, shin, foot, 0.114, 0, 0, 0.09 * c),
    );
    add(
      "knee",
      s,
      "Hamstrings",
      pin(hips, thigh, -s * 0.03 * t, -0.12 * t, -0.129 * t),
      on(side.hamstring || thigh, thigh, shin, 0.52, 0, 0, -0.17 * t),
      on(shin, shin, foot, 0.067, s * 0.024 * c, 0, -0.076 * c),
    );
    add(
      "ankle",
      s,
      "Gastrocnemius",
      on(thigh, thigh, shin, 0.915, s * 0.056 * t, 0, -0.097 * t),
      on(shin, shin, foot, 0.317, s * 0.032 * c, 0, -0.159 * c),
      on(shin, shin, foot, 0.79, 0, 0, -0.098 * c),
      pin(foot, foot, 0, -0.134 * c, -0.103 * c),
    );
    add(
      "ankle",
      s,
      "Tibialis anterior",
      on(shin, shin, foot, 0.126, s * 0.042 * c, 0, 0.088 * c),
      on(shin, shin, foot, 0.73, 0, 0, 0.085 * c),
      pin(foot, foot, -s * 0.032 * c, -0.119 * c, 0.217 * c),
    );
  }
  return paths;
}

export function anatomy(m) {
  const paths = pathDefinitions(m);
  const inverse = new Matrix4();
  const local = (b, offset = v()) => offset.clone().applyMatrix4(b.matrixWorld).applyMatrix4(inverse);
  const facing = (b, axis) => axis.clone().transformDirection(b.matrixWorld).transformDirection(inverse);
  const vector = (a, b) => a.clone().sub(b);
  return () => {
    m.root.updateMatrixWorld(true);
    inverse.copy(m.root.matrixWorld).invert();
    const muscles = paths.map(({ part, s, name, knots, base }) => {
      const points = knots.map((k) => local(m.bones[k.name], k.offset));
      const distance = length(points);
      return { part, s, name, points, base, distance, change: 100 * (distance / base - 1) };
    });
    const sides = m.sides.map(({ s, arm, fore, hand, thigh, shin, foot }) => {
      const elbow = bend(local(arm), local(fore), local(hand));
      const knee = bend(local(thigh), local(shin), local(foot));
      const palm = facing(hand, v(0, -1, 0)),
        toe = facing(foot, v(0, 0, 1));
      const axis = vector(local(hand), local(fore));
      const wrist = angle(axis, palm);
      const shank = vector(local(shin), local(foot));
      const up = facing(foot, v(0, 1, 0));
      const ankle = degrees * Math.atan2(shank.dot(toe), shank.dot(up));
      // Compare the direction of the bend to the toes on the same plane.
      // In a long stride the knee can sit behind the ankle yet track well.
      const longAxis = vector(local(foot), local(thigh)).normalize();
      const footDirection = toe.clone().projectOnPlane(longAxis);
      const kneeDirection = vector(local(shin), knee.projected);
      const tracking =
        kneeDirection.lengthSq() > 1e-9 && footDirection.lengthSq() > 1e-9
          ? angle(footDirection, kneeDirection)
          : null;
      const flags = {
        elbow: interval("elbow", elbow.angle),
        knee: interval("knee", knee.angle),
        ankle: interval("ankle", ankle),
      };
      return {
        s,
        elbow,
        knee,
        wrist,
        ankle,
        tracking,
        flags,
        hand: [local(hand), local(hand).addScaledVector(palm, 0.397 * span(fore, hand))],
        foot: [local(foot), local(foot).addScaledVector(toe, 0.354 * span(shin, foot))],
      };
    });
    return { sides, muscles };
  };
}
