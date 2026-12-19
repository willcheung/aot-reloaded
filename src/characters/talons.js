import { pi, lerp, smooth } from "../shared.mjs";
import { frontClaws, rearClaws } from "./claw-shape.mjs";
export function fangs({ sweep, push, head, mandible }) {
  // An inset lining bridges both halves even at full hinge extension.
  sweep(52, 17, [[0], [1]], (_, u, c, t) => {
    let x = u * 61,
      y = 198 + t * 19,
      z = 30 + c * 50 - 4 * Math.sin(t * pi);
    let shade = 0.16 + 0.29 * (1 - Math.sin(t * pi));
    push(x, y, z, 312, 330, 940, 330, c, 947 + u * 9, 302 + t * 6, 1, shade, [head, mandible, smooth(t)]);
  });
  sweep(28, 12, [[0], [1]], (_, u, c, t) => {
    const r = Math.sin(pi * t);
    const groove = Math.exp(-u * u * 31) * smooth(c * 2);
    push(
      38 * u * r * (1 - 0.19 * c),
      190 + t * 25 + r * (7 * c + 3.8 * groove - 2 * u * u),
      60 + 27 * c * r,
      312,
      330,
      940,
      330,
      c,
      965 + u * 9,
      304 + t * 4,
      1,
      (1.41 - groove * 0.56) * (0.58 + 0.27 * c),
      [mandible],
    );
  });
  // Upper teeth are fixed. The lower row follows its own hinge on the pounce.
  for (let side of [-1, 1])
    for (let i = 0; i < 11; i++) {
      const k = i - 5,
        angle = k * 0.19 + (side > 0 ? 0.095 : 0);
      const x = 69 * Math.sin(angle),
        z = 24 + 72 * Math.cos(angle);
      const y = 207 - 5.16 * Math.sin(angle) ** 2;
      const fang = k === -3 || k === (side > 0 ? 2 : 3);
      sweep(13, 11, [[0], [1]], (_, u, c, t) => {
        const d = side === -1 ? t : 1 - t;
        const w =
          (fang ? 6.23 : 7.11) *
          (0.59 + 0.41 * smooth(d * 4)) *
          (1 - smooth((d - 0.35) * 1.53) * (fang ? 0.98 : 0.857));
        const dy = (t - 0.5) * (fang ? 29 : 21) + (fang ? 8.09 : 7.26) * side;
        const dx = u * w;
        // Upper canines overlap the outside of the lower row. Both
        // sets can slide into their gaps when the bite snaps closed.
        const offset = fang ? (side === -1 ? 5.75 : -1.64) : 0.82;
        const dz = c * w * 0.89 - d ** 2 * 3.63 + offset - 9 * (1 - smooth(d * 2));
        const attach = side === -1 ? head : mandible;
        push(
          x + dx * Math.cos(angle) + dz * Math.sin(angle),
          y + dy,
          z + dz * Math.cos(angle) - dx * Math.sin(angle),
          312,
          330,
          940,
          330,
          c,
          1068 + 18 * u + k * 8,
          164 + t * 52,
          1,
          0.57 + 0.28 * c + 0.271 * d,
          [attach],
        );
      });
    }
}
// Planted, weight-bearing palms with a shallow profiled arch, independent
// knuckles, nail beds and forward-curving tips. The thumb sits more proximally.
export function talons({ s, hand, foot, toes, claws, wrist, ankle, D, Z, push, sweep, bodyPoint }) {
  for (const front of [true, false]) {
    const x = (front ? D : Z) * s,
      y = front ? wrist : ankle,
      b = front ? hand : foot;
    const height = front ? 110 : 100,
      forward = front ? 1 : 0.892;
    // The vertices at the base of each palm overlap the wrist/ankle under flexion.
    const pads = front
      ? [
          [-12, 2, 3, 1],
          [0, 21, 23, 4],
          [26, 24, 27, 6],
          [51, 32, 33, 17],
          [63, 42, 37, 23],
          [79, 49, 42, 31],
          [89, 42, 31, 32],
          [96, 0.01, 0.01, 30],
        ]
      : [
          [-12, 2, 2, 0],
          [1, 27, 29, -2],
          [27, 25, 30, 2],
          [48, 26, 43, 13],
          [69, 35, 54, 23],
          [84, 38, 58, 25],
          [95, 32, 51, 25],
          [99, 23, 35, 22],
          [100, 2, 2, 22],
        ];
    sweep(30, 23, pads, ([v, w, r, mid], u, c) => {
      let f = front ? x + s * Math.max(0, v * 0.046) : x;
      let dx = u * w;
      const dest = front ? s * (260 + v * 0.17) : s * (184 + v * 0.04);
      bodyPoint(
        f + dx,
        y + v,
        mid + r * c,
        c,
        front ? [b] : [b, toes, smooth((mid + r * c - 20) / 39) * smooth((v - 37) / 30)],
        0.96,
        dest + dx * 0.51,
        y + v * (front ? 0.55 : 0.73),
        0.62,
        0,
        dest,
      );
    });
    for (let j = -2; j <= 2; j++) {
      const thumb = front && j === -2,
        k = j / 2;
      const len = (front ? frontClaws : rearClaws)[j + 2];
      const span = (front ? 87 : 60) * s * k,
        off = thumb ? 19 : front ? 36 : 52;
      const thick = thumb ? 14.7 : !front && j === -2 ? 13.3 : 12.3 - 1.52 * Math.abs(k);
      sweep(18, 43, [[0], [1]], (_, u, c, t) => {
        const t2 = Math.max(0, (t - 0.59) / 0.41);
        const knuckle = Math.exp(-(((t - 0.307) / 0.084) ** 2)) + Math.exp(-(((t - 0.553) / 0.079) ** 2));
        const groove = Math.min(Math.abs(t - 0.404 + 0.027 * u), Math.abs(t - 0.651 + 0.019 * u));
        const joint = 1 - smooth(groove / 0.042);
        const section =
          thick *
          (0.973 - 0.26 * t + 0.246 * knuckle - 0.158 * joint) *
          (1 - t2 ** 1.31) *
          (1 + 0.078 * c ** 6);
        // Extend the last segment forward over the ground, then curve the
        // tip sharply down. Its last ring is exactly on the contact plane.
        const rise = front ? 35.8 : 24.6;
        const crest = height - rise + 5.9 * Math.sin(2 * pi * t) + rise * t2 ** 1.48 - 1.9 * knuckle;
        const dy = crest - section * c;
        const dx =
          x + span * (0.42 + 0.68 * t + 0.091 * Math.sin(t * pi)) + section * u + (thumb ? -s * 14 * t : 0);
        const z =
          lerp(off, len, t + 0.108 * Math.sin(t * pi)) * forward + (thumb ? -4 : 0) + c * t2 * section * 0.91;
        const bed = smooth((t - 0.197 + 0.111 * c) / 0.084);
        const chalk = bed * smooth((c + 0.651 + t2 * 2.1 - 0.9 * joint) * 6) * (1 - 0.48 * joint);
        const shade = (0.88 + 0.29 * c) * (1 + 0.13 * knuckle - 0.205 * joint) * (1 + chalk * 0.44);
        // The atlas has a strip of exposed sinew along the inside of
        // the thumb. It shows through between the interlocking plates.
        const tx = 672 + u * 4 + t * 3,
          ty = 667 + t * 12 - 3 * c;
        const bind = !front ? [toes] : claws ? [hand, claws[j + 2], smooth((t - 0.035) / 0.31)] : [hand];
        push(dx, y + dy, z, tx, ty, tx, ty, 1, 945 + u * 19 + t * 21, 142 + 84 * t, chalk, shade, bind);
      });
    }
  }
}
