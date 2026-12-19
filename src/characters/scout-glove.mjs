// A fitted leather glove. Coordinates are metres in the rest frame of the
// wrist, +Z towards the trigger. The thumb opposes the fingers at the
// brass switch. Each hand and its control share the same grip centreline.
import { CatmullRomCurve3 } from "three";
import { V, clamp, lerp, smooth } from "../shared.mjs";

export const control = {
  x: -0.005,
  y: -0.0565,
  slope: -0.147,
  radius: 0.0142,
};
const bend = (u, t, width) => Math.exp(-(((u - t) / width) ** 2));
const { y: cy, slope } = control;
const digits = [0.032, 0.0105, -0.0109, -0.0306, 0].map((z, i) => {
  const y = cy + slope * z;
  const r = [0.0106, 0.011, 0.0105, 0.0098, 0.013][i];
  const thumb = i === 4,
    index = i === 0;
  const path = thumb
    ? [
        [-0.009, -0.009, 0.012],
        [-0.018, -0.018, 0.025],
        [-0.026, -0.027, 0.033],
        [-0.035, -0.039, 0.033],
        [-0.04, -0.052, 0.029],
        [-0.039, -0.061, 0.021],
      ]
    : [
        [0.019, y + 0.024, z * 0.77],
        [0.022, y + 0.004, z],
        [0.016, y - 0.013, z],
        [0.002, y - 0.025, z + 0.001],
        [-0.017, y - 0.024, z + 0.001],
        [-0.029, y - 0.012, z],
        [-0.03, y + 0.003, z],
        [index ? -0.026 : -0.024, y + (i === 3 ? 0.012 : 0.019), z - (index ? 0.004 : 0)],
      ];
  return { thumb, r, curve: new CatmullRomCurve3(path.map((p) => new V(...p))) };
});

export function gloveHinges({ sides, profile, scale, addDetail }) {
  if (!addDetail || sides[0].glove) return;
  const D = profile.arm[6],
    wrist = profile.joints[8];
  for (const side of sides) {
    const { s, hand } = side;
    function hinge(name, parent, p) {
      const b = addDetail(name, parent, s * (D + p.x / scale), wrist - p.y / scale, 3 + p.z / scale);
      b.userData.cosmetic = true;
      return b;
    }
    side.glove = digits.map(({ curve }, i) => {
      const base = hinge("glove" + s + "." + i, hand, curve.getPoint(0.151));
      const end = hinge("pad" + s + "." + i, base, curve.getPoint(0.499));
      return { base, end };
    });
  }
}

export function scoutGlove({ s, hand, glove }, scale, D, wrist, sweep, bodyPoint) {
  // Keep all samples within the glove on both views of the source sheet.
  const emit = (x, y, z, shade, c, bind, tx, ty) =>
    bodyPoint(
      s * D + x / scale,
      wrist - y / scale,
      3 + z / scale,
      c,
      bind,
      shade,
      s * (D + tx),
      wrist + ty,
      0,
      0,
      s * D,
    );
  // The heel of the palm rounds over the handle and the four tendons
  // emerge from the back of the wrist. Keep that surface continuous.
  const palm = [
    [0, 0, 0.021, 0.024, 0.001],
    [0.009, 0, 0.024, 0.028, 0],
    [0.017, 0, 0.024, 0.029, 0],
    [0.036, 0.008, 0.021, 0.038, 0],
    [0.049, 0.015, 0.017, 0.042, 0],
    [0.061, 0.016, 0.015, 0.041, 0],
    [0.068, 0.016, 0.012, 0.035, 0.004],
    [0.072, 0.017, 0.003, 0.014, 0.012],
    [0.073, 0.018, 0.0001, 0.0001, 0.012],
  ];
  sweep(36, 27, palm, ([h, x, w, d, offset], u, c, t) => {
    const band = bend(h, 0.011, 0.0032);
    const seam = bend(h, 0.015, 0.0018) + bend(h, 0.0068, 0.0019);
    const drape = smooth(u * s) * smooth(t);
    const ridge = Math.cos(c * 11.8) * drape;
    const depth = 1 + 0.061 * band - 0.036 * seam + 0.052 * ridge;
    const shade = 0.96 + 0.15 * band - 0.28 * seam + 0.11 * ridge;
    emit(
      s * x + u * w * depth,
      -h - 0.004 * c * smooth(t),
      offset + c * d * depth,
      shade,
      c,
      [hand],
      s * 8 * u + 2 * c,
      clamp(3 + h * 515, 5, 40),
    );
  });

  const pos = new V(),
    tangent = new V(),
    wide = new V(),
    normal = new V();
  for (const [i, { thumb, r, curve }] of digits.entries()) {
    const { base, end } = glove[i];
    const axis = thumb ? new V(1, 0, 0) : new V(0, 0, 1);
    sweep(12, 22, [[0], [1]], (_, u, c, t) => {
      curve.getPoint(t, pos);
      curve.getTangent(t, tangent);
      tangent.x *= s;
      wide.crossVectors(axis, tangent).normalize();
      normal.crossVectors(tangent, wide).normalize();
      const crease = bend(t, 0.333, 0.027) + bend(t, 0.658, 0.029);
      const dome = bend(t, 0.18, 0.12) + bend(t, 0.48, 0.083);
      const taper = Math.sqrt(1 - smooth((t - 0.894) / 0.106));
      const radius = r * (lerp(1.027, 0.86, t) + 0.092 * dome - 0.081 * crease) * taper;
      const seam = bend(c, thumb ? 0.08 : -0.38, 0.12);
      const shade = (0.96 + 0.14 * dome - 0.24 * crease + 0.118 * seam) * (0.88 + 0.14 * Math.abs(u));
      pos.x *= s;
      pos.addScaledVector(wide, u * radius).addScaledVector(normal, c * radius);
      const bind = t < 0.333 ? [hand, base, smooth(t / 0.255)] : [base, end, smooth((t - 0.356) / 0.284)];
      emit(pos.x, pos.y, pos.z, shade, c, bind, 4 * u + 0.96 * (i - 2), 13 + 22 * t + 2 * c);
    });
  }
}
