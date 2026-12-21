import { lerp, smooth, pi } from "../shared.mjs";
import { ballRatio, toeReach } from "./foot-shape.mjs";
// Loft the heel into the ball of the foot, lifting the inside of the arch.
// All distances share the rest-space scale of the shin and ankle.
export function bareFoot({
  side: s,
  connected = false,
  bone: foot,
  center: x,
  radius: r,
  ankle,
  atlasAnkle = ankle,
  bottom,
  top,
  ape,
  attack,
  sweep,
  bodyPoint,
}) {
  const w = r * (ape ? 1.54 : 1.65),
    length = bottom - ankle;
  const toe = toeReach(bottom - top, r, ape);
  const joint = foot.getObjectByName("ball" + s);
  // The pads and the arch overlap here. Share their weights so the
  // crease opens across the whole width when the heel pushes off.
  const bind = (z) => [foot, joint, smooth((z / toe - ballRatio + 0.14) / 0.28)];
  const depth = (toe * 0.766 + r * 1.21) * 0.5;
  // In the atlas each forefoot points away from the shin. Slide the UVs
  // out as the arch opens. Stop on the instep, before the painted toes,
  // since the toes have their own geometry. Attack's front view is offset
  // ten texels left of its rear view at the ankles.
  const frontShift = attack ? -10 : 0;
  const instep = (dx, t) => s * (x + (attack ? 4 : 0) + r * 0.46 * smooth(t / 0.75)) + 0.63 * dx + frontShift;
  const rows = [
    [ankle - r * 0.44, 0, 1, 1, -2],
    [ankle, 0, r * 0.91, r * 1.15, -1],
    [ankle + length * 0.26, 0, r * 1.06, r * 1.28, r * 0.066],
    [ankle + length * 0.49, 0.044, w * 0.78, r * 1.56, r * 0.26],
    [ankle + length * 0.66, 0.063, w * 0.88, depth * 0.834, depth * 0.82 - r * 1.21],
    [ankle + length * 0.79, 0.058, w, depth, depth - r * 1.21],
    [bottom - 3, 0.053, w * 0.978, depth * 0.978, depth - r * 1.21],
    [bottom - 1, 0.053, w * 0.926, depth * 0.939, depth - r * 1.21],
    [bottom, 0, 0.1, 0.1, depth - r * 1.21],
  ];
  // The boss skin already runs down to the ankle. Reuse that ring
  // and distribute the first heel weights up the Achilles tendon.
  if (connected) {
    rows.shift();
    rows[0][2] = r * 1.16;
    rows[0][3] = r * 1.27;
  }
  sweep(
    connected ? 48 : 38,
    33,
    rows,
    ([y, off, rx, rz, mid], u, c) => {
      let z = mid + rz * c;
      const ball = smooth((z / toe - 0.19) / 0.34);
      const arch =
        Math.exp(-(((z / toe - 0.202) / 0.214) ** 2)) * smooth((y - bottom + length * 0.5) / (length * 0.49));
      const dx = s * off * w + u * rx * (1 + ball * 0.12);
      const t = (y - ankle) / length;
      const tendon = Math.exp(-(((z / toe - 0.48) / 0.217) ** 2)) * smooth((bottom - y) / (0.2 * length));
      const above = y - arch * r * (0.26 - 0.24 * s * u) - tendon * (0.64 + 0.63 * Math.cos(14 * u));
      const sole = 1 - smooth((y - bottom + 5) / 5);
      bodyPoint(
        s * x + dx,
        above,
        z,
        Math.min(1, 0.86 * c + 0.37 * ball),
        connected && t < 0.23 ? [foot.parent, foot, 0.5 + 0.5 * smooth(t / 0.23)] : bind(z),
        0.71 + 0.23 * sole + (connected ? 0.29 * (1 - smooth(t / 0.526)) : 0),
        instep(dx, t),
        atlasAnkle + t * (bottom - atlasAnkle) * (0.72 - 0.12 * smooth(t)),
        0.33,
        frontShift,
        s * x + frontShift,
      );
    },
    connected,
    null,
    connected,
  );
  // Individual, slightly curled toes. The first projects on the medial edge.
  for (let i = 0; i < 5; i++) {
    const axis = [-0.665, -0.181, 0.221, 0.561, 0.856][i] * w;
    const radius = [0.262, 0.216, 0.191, 0.17, 0.149][i] * w;
    const end = [1, 0.988, 0.936, 0.869, 0.784][i] * toe;
    const base = (0.361 - 0.031 * Math.abs(2 - i)) * toe;
    sweep(14, 19, [[0], [1]], (_, u, c, t) => {
      const tip = Math.sqrt(Math.max(0.001, 1 - smooth((t - 0.823) / 0.177)));
      const knuckle = Math.exp(-(((t - 0.651) / 0.105) ** 2));
      const cross = radius * (1 - 0.18 * t + 0.074 * Math.cos(t * 4 * pi) + 0.157 * knuckle) * tip;
      const dx = axis * s * lerp(0.66, 1, t) + u * cross;
      const z = lerp(base, end, t);
      let y = bottom - radius * (1.14 + 0.13 * Math.cos(4 * pi * t) + 0.1 * knuckle) - cross * c;
      y = Math.min(y, bottom - 0.26);
      const highlight = smooth((t - 0.706) / 0.105) * smooth((c - 0.46) / 0.27);
      const shade = 0.79 + 0.13 * c + 0.11 * highlight - 0.16 * (1 - smooth(t * 1.92));
      bodyPoint(
        s * x + dx,
        y,
        z,
        1,
        bind(z),
        shade,
        instep(dx, 0.54 + t * 0.21),
        atlasAnkle + (bottom - atlasAnkle) * (0.49 + 0.211 * t) - r * 0.058 * c,
        0,
        frontShift,
        s * x + frontShift,
      );
    });
  }
}
