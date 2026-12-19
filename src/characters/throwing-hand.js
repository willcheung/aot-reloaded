import { V, pi, smooth, lerp } from "../shared.mjs";
import { palmAgainstStone, throwingDigits } from "../animation/boulder.mjs";
import { chain, palmRim, wrapPalm } from "./palm.js";

const edge = palmRim((k) => {
  const inside = k > 36;
  const j = inside ? 72 - k : k;
  if (j === 0 || j === 36) {
    const { base, width } = throwingDigits[j === 0 ? 0 : 3];
    return new V(base.x, -base.y - 0.074, base.z + (j === 0 ? width : -width));
  }
  const a = (j - 6) / 8,
    i = Math.floor(a);
  const { base, width } = throwingDigits[i];
  const pt = base.clone(),
    web = i !== a;
  if (web) pt.lerp(throwingDigits[i + 1].base, 0.5);
  pt.x += (inside ? -1 : 1) * (web ? 0.199 : width);
  pt.y = -pt.y - (web ? 0.12 : inside ? 0.103 : 0.06);
  return pt;
});

// Keep the hollow of the hand in contact with the rounded face of the
// stone. The opposite side rolls from the wrist to the four knuckles.
function palm({ wristStart, hand, h, G, sweep, paint }) {
  const ratio = G / h;
  const emit = (p, tone, c) => {
    const bind = [hand.parent, hand, smooth((p.y + ratio) / (2 * ratio))];
    return paint(p.x, p.y, p.z, c, bind, tone, 0, 0, 0);
  };
  return wrapPalm(
    wristStart,
    sweep,
    (p, k, u, c, t) => {
      const to = edge[k],
        round = Math.sin(pi * t);
      const y = lerp(1.42, to.y, smooth(1.12 * t)) * t;
      const z = lerp(2 / h + 1.11 * ratio * c, to.z, smooth(1.24 * t)) + 0.079 * c * round;
      const base = Math.exp(-(((y - 0.68) / 0.53) ** 2 + ((z - 0.683) / 0.49) ** 2)) * smooth(-2.44 * u);
      const tendons = round * smooth(u * 1.45) * Math.cos(((z - 0.09) * 2 * pi) / 0.604);
      const knuckles = 0.5 + 0.5 * Math.cos(((z - 0.09) * 2 * pi) / 0.604);
      const x = lerp(u * ratio, to.x, smooth(t)) + round * (0.13 * u - 0.104 * base) - 0.036 * tendons;
      p.set(palmAgainstStone(x, -y, z), y, z);
      return emit(p, 0.97 + 0.096 * u - 0.1 * tendons - 0.153 * knuckles * t * t - 0.133 * base, c);
    },
    (p, shade) => emit(p, shade, p.z * 0.86),
  );
}

// Rig and mesh share three joint positions on each finger. The palm
// vertices at the start of each loop are reused, including the thumb.
export function throwingHand({ hand, fingers, h, D, wrist, G, bodyPoint, sweep, wristStart }) {
  const paint = (x, y, z, side, bind, shade, tx, ty, blend = 0) =>
    bodyPoint(
      D + x * h,
      wrist + y * h,
      3 + z * h,
      lerp(z * 0.81, side, blend),
      bind,
      shade,
      D - h * lerp(0.32 + 0.319 * y - 0.296 * z, tx, blend),
      wrist + h * lerp(0.249 + 0.701 * y, ty, blend),
      0.24,
      0,
      D,
    );
  const seams = palm({ wristStart, hand, h, G, sweep, paint });
  for (const [j, { links }] of fingers.entries()) {
    const { base, width, length, joints, thumb } = throwingDigits[j];
    const { ids, roots } = seams[j];
    const chainLinks = [[hand], ...links.map((bone, i) => [bone, joints[i].offset, width * 1.19])];
    sweep(
      ids.length,
      39,
      [[0], [length]],
      (_, u, c, t, angle) => {
        const at = t * length;
        const crease = Math.min(...joints.map(({ offset }) => Math.abs(at - offset)));
        const joint = Math.exp(-((crease / (width * 0.69)) ** 2));
        const fold = Math.exp(-(((crease - width * 0.59) / (width * 0.183)) ** 2));
        const cap = Math.sqrt(1 - smooth((at - length + width * 0.86) / (width * 0.86)));
        const pad = 0.084 * Math.sin(3 * pi * t) ** 2;
        const nail = smooth((u - 0.58) * 3.3) * smooth((t - 0.806) / 0.047) * smooth((1 - t) / 0.055);
        const radius = width * (1 - 0.216 * t + 0.136 * joint - 0.048 * fold + pad) * cap;
        let x = base.x + radius * (u + 0.08 * nail + 0.093 * joint);
        let y = at - base.y;
        let z = base.z + radius * c;
        const bank = smooth(t / (thumb ? 0.224 : 0.161));
        if (bank < 1) {
          const root = roots[Math.round((angle * ids.length) / (2 * pi)) % ids.length];
          const arc = bank * (1 - bank) * 4;
          x = lerp(root.x, x, bank) + arc * (thumb ? -0.14 : 0.031 * u);
          y = lerp(root.y + (thumb ? 0.19 : 0.94) * at, y, bank);
          z = lerp(root.z, z, bank) + arc * (thumb ? 0.049 : 0.016) * c;
        }
        if (thumb) {
          // The base of the thumb rolls away from the index as the
          // fingers unfold. Leave the final joint on the stone.
          const fan = smooth((t - 0.101) / 0.118) * smooth((0.521 - t) / 0.184);
          x -= fan * 0.291;
          z += fan * 0.128;
        }
        let bind = chain(at, chainLinks);
        if (at < 0.59) bind = [hand, links[0], smooth(at / (thumb ? 0.602 : 0.426))];
        return paint(
          x,
          y,
          z,
          c,
          bind,
          (0.95 + 0.13 * u - 0.163 * fold + 0.4 * nail) * (0.953 + 0.047 * bank),
          0.33 + 0.14 * j + 0.38 * t - u * radius * 0.89,
          0.65 + t * (thumb ? 0.83 : 1.18),
          smooth(t / 0.216),
        );
      },
      ids,
    );
  }
}
