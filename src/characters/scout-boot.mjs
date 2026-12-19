import { bootHinge } from "../animation/scout-sole.mjs";
import { smooth } from "../shared.mjs";

// The sole bends over the ball of the foot. Coordinates are pixels in
// the suit atlas. The ankle, heel counter and calf stay on the foot.
const { forward: roll, lift: seam } = bootHinge;
export function bootHinges({ sides, profile, addDetail }) {
  const Z = profile.leg[6];
  for (const leg of sides) {
    const { s, foot } = leg;
    const bone = addDetail("forefoot" + s, foot, s * (Z + 4), profile.bottom - seam, roll);
    bone.userData.cosmetic = true;
    leg.forefoot = bone;
  }
}

const rounded = (v, power) => Math.sign(v) * Math.abs(v) ** power;
const dome = (z, center, width) => Math.exp(-(((z - center) / width) ** 2));
export function scoutBoot(s, foot, Z, O, ankle, bottom, sweep, bodyPoint) {
  const toe = foot.getObjectByName("forefoot" + s);
  // Use the same cross-fade for all four pieces, including the tread.
  // A boot must stay closed even when the heel is off the ground.
  function emit(x, y, z, c, shade, tx, ty) {
    const bind = [foot, toe, smooth((z - roll + 14) / 28)];
    bodyPoint(x, y, z, c, bind, shade, tx, ty, 0, 0, s * (Z + 3));
  }
  // Start inside the calf, round over the instep and flare at the welt.
  // The leather has a short arch on the inside and a lifted toe cap.
  const upper = [
    [ankle - 8, 0, 1, -2, 0],
    [ankle + 2, 0, O * 0.95, -28, 29],
    [ankle + 23, 0, O * 1.07, -30, 37],
    [ankle + 38, 1, O * 1.1, -31, 51],
    [bottom - 35, 2, 28, -31, 72],
    [bottom - 27, 3, 30, -31, 90],
    [bottom - 20, 3, 31, -30, 96],
    [bottom - 13, 3, 31, -30, 98],
    [bottom - 10, 3, 30, -29, 97],
  ];
  const arch = (z, inside) => (2.6 + 2.7 * inside) * dome(z, 23, 16) + 4.4 * smooth((z - 76) / 20);
  function profile(y, dx, w, rear, front, u, c, expand, shade) {
    const flat = smooth((y - ankle - 25) / 39);
    const z = (front + rear) * 0.5 + (front - rear) * 0.5 * rounded(c, 1 - 0.23 * flat);
    const inside = smooth(-s * u);
    const archLift = arch(z, inside) * flat;
    const taper = 1 + flat * (0.143 * c - (0.046 + inside * 0.095) * dome(z, 19, 20));
    const width = (w * taper + expand) * rounded(u, 1 - 0.22 * flat);
    const x = s * (Z + dx) + width;
    const tx = s * (Z + dx) + width * (c > 0 ? 0.86 : 0.74);
    emit(x, y - archLift, z, c, shade, tx, Math.min(bottom - 4, y));
  }
  sweep(32, 22, upper, ([y, x, w, rear, front], u, c) => {
    const crease = dome(y + 6 * c, ankle + 34, 2.6);
    const toeCap = smooth((c - 0.18) / 0.55) * dome(y, bottom - 24, 2.1);
    profile(y, x, w, rear, front, u, c, -1.23 * crease + toeCap, 0.95 - 0.19 * crease + 0.15 * toeCap);
  });
  // Welt, short heel and fore sole, all in one skinned draw.
  const welt = [
    [0, 0.4, 0.74],
    [0.14, 1.59, 1.03],
    [0.3, 1.4, 0.64],
    [0.49, 1.1, 0.69],
    [0.73, 0.8, 0.51],
    [0.85, 0, 0.46],
    [1, 0, 0.39],
  ];
  sweep(32, 9, welt, ([t, lip, tone], u, c) => {
    const outer = 1 - smooth((t - 0.85) / 0.15);
    profile(
      bottom - 13 + 8 * t,
      3,
      31 * outer,
      -31 * outer + 32 * (1 - outer),
      99 * outer + 32 * (1 - outer),
      u,
      c,
      lip * outer,
      tone,
    );
  });
  const sole = [
    [0, 0.84, 0.69],
    [0.13, 1, 0.73],
    [0.68, 1, 0.63],
    [0.79, 0.993, 0.74],
    [0.94, 0.984, 0.47],
    [1, 0, 0.44],
  ];
  for (const heel of [true, false]) {
    const depth = heel ? 21.5 : 33.2;
    const mid = heel ? -8.4 : 62.5;
    sweep(24, 10, sole, ([t, r, shade], u, c) => {
      const size = Math.min(r, 1);
      const z = mid + depth * rounded(c, 0.62) * size;
      const dx = (heel ? 22.8 : 30.9) * (1 - (heel ? 0 : 0.12) * c) * rounded(u, 0.65) * size;
      const shift = heel ? 1 : 4;
      const y = bottom - (heel ? 14 : 10) * (1 - t) - 4.6 * smooth((z - 75) / 20);
      emit(s * (Z + shift) + dx, y, z, c, shade, s * (Z + shift) + dx * 0.79, bottom - 13 + 9 * t);
    });
  }
}
