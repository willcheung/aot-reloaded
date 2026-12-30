import { scoutFace } from "./mikasa.js";
import { pi, tau, random, smooth, lerp } from "../shared.mjs";

// Use a local 1254 x 1254 portrait projection on each tile so the same
// moving lids, jaw and gaze track all four sets of eyes.
export const hairstyles = {
  Levi: { tile: 0, color: [0.011, 0.013, 0.018], glint: [0.052, 0.055, 0.072] },
  Hange: { tile: 1, color: [0.071, 0.028, 0.019], glint: [0.12, 0.062, 0.043] },
  Armin: { tile: 2, color: [0.63, 0.407, 0.119], glint: [0.46, 0.392, 0.205] },
};

const { sin, cos, abs, sqrt } = Math;
export function wardHead(args, name) {
  const { sweep, push, bones, p } = args;
  const short = name === "Levi",
    tied = name === "Hange";
  scoutFace(args, short ? 1.02 : tied ? 0.98 : 1, short ? 1.11 : tied ? 0.99 : 1.05);
  const hair = (x, y, z, along, across, light, bone = bones.head, weight = 0) =>
    push(x, y, z, p.front, 35, p.back, 85, 1, across, along, 3, light, [bones.head, bone, weight]);

  // Helix, tragus and lobe are part of the head. Keep skin under the
  // exposed temples and behind the spectacle arms on an oblique view.
  for (const sign of [-1, 1]) {
    sweep(
      18,
      18,
      [
        [79, 0.2, 2],
        [85, 6, 10],
        [97, 7, 12],
        [108, 5, 9],
        [117, 3, 5],
        [119, 0.2, 1],
      ],
      ([y, w, d], u, c) => {
        const side = Math.max(0, u * sign);
        const shade = 0.89 - 0.41 * side * smooth((y - 86) / 8) * smooth((111 - y) / 8);
        push(
          sign * (52 + (120 - y) * 0.09) + u * w,
          y,
          4 + c * d,
          p.front,
          110,
          p.back,
          85,
          1,
          627 + sign * (319 + c * 47),
          722 + (y - 96) * 3,
          1,
          shade,
          [bones.head],
        );
      },
    );
  }

  // Under the part, a cropped continuous layer wraps the back of the
  // skull. The long sections below are sewn to it only at the roots.
  function crown(a, y, offset = 0) {
    const bulb = sqrt(Math.max(0.00001, 1 - Math.max(0, (83 - y) / 78) ** 2));
    const tuck = smooth((y - 79) / (short ? 54 : 82));
    const width = (short ? 61 : tied ? 62 : 66) - tuck * (short ? 19 : 9);
    return [sin(a) * (width + offset) * bulb, y, cos(a) * (71 + offset - tuck * 10) * bulb - 4 + tuck * 5];
  }
  sweep(96, 44, [[0], [1]], (_, u, c, t, angle) => {
    const a = angle > pi ? angle - tau : angle;
    const side = smooth((abs(a) - 0.48) / 0.79),
      back = smooth((abs(a) - 1.31) / 0.71);
    const rim =
      (short ? 48 : tied ? 52 : 63) +
      side * (short ? 25 : 21) +
      back * (short ? 46 : tied ? 49 : 56) +
      2 * sin(13 * a);
    const y = 5 + (rim - 5) * t ** 1.35;
    hair(...crown(a, y), (y - 5) / 154, 30 * a, 0.88 - 0.47 * smooth((y - 67) / 45));
  });

  const rand = random(1201);
  const locks = short ? 39 : tied ? 34 : 47;
  for (let i = 0; i < locks; i++) {
    const a = 0.77 + ((tau - 1.54) * i) / (locks - 1);
    const side = a < pi ? 1 : -1;
    const rear = smooth((Math.min(a, tau - a) - 0.9) / 1.58);
    const base = short ? 62 + 21 * rear : tied ? 77 + 36 * rear : 116 + 15 * rear;
    const length = base + rand() * (short ? 13 : 18);
    const drift = side * (0.09 + rand() * 0.25);
    const w = 6 + rand() * 6;
    const shade = 0.75 + rand() * 0.32;
    const bone = rear > 0.55 ? bones.napeLocks : side < 0 ? bones.bobLeft : bones.bobRight;
    sweep(10, 24, [[0], [1]], (_, u, c, t) => {
      const y = 6 + length * t;
      const bend = drift * (1 - t) * (1 - t) + 0.089 * sin(t * pi) * side;
      const width = (0.05 + smooth(t / 0.25)) * (1 - smooth((t - 0.63) / 0.4)) * w;
      const angle = a - bend + (u * width) / 60;
      const offset = sin(t * pi) * 3 + c * width * 0.38 + smooth((t - 0.8) / 0.2) * (short ? 2 : -2);
      hair(
        ...crown(angle, y, offset),
        (y - 5) / 164,
        a * 30 + u * width * 0.5,
        shade * (1 - 0.22 * t),
        bone,
        smooth((y - 52) / 80) * (short ? 0.25 : 0.81),
      );
    });
  }

  // Forelocks follow a set of hand-placed arcs. Rows are bind height,
  // centre x, depth and half-width. The ends follow the player's bank.
  function tuft(rows, bone = bones.fringe, depth = 0.48, loose = 0.8) {
    const phase = 80 * rand(),
      light = 0.81 + rand() * 0.28;
    sweep(12, 24, rows, ([y, x, z, w], u, c, t) => {
      const edge = u * w;
      hair(
        x + edge,
        y,
        z + c * w * depth - edge * x * 0.012,
        (y - 4) / 157,
        phase + edge * 0.59,
        light * (1 - 0.18 * t),
        bone,
        loose * smooth(t),
      );
    });
  }
  if (short) {
    for (const s of [-1, 1]) {
      const h = s < 0 ? 5 : -3;
      // A narrow off-centre part over a cropped underlayer. The shorter
      // wisps lie on the outer arc, crossing the heavier temple locks.
      tuft([
        [6, -4, 4, 1],
        [18, 9 * s - 4, 40, 11],
        [37, 24 * s - 3, 61, 14],
        [61, 35 * s, 61, 9],
        [92 + h, 36 * s - 3, 57, 0.2],
      ]);
      tuft([
        [10, 6 * s, 18, 1],
        [32, 32 * s, 49, 17],
        [54, 47 * s, 47, 13],
        [80, 53 * s, 35, 6],
        [98, 47 * s, 37, 0.2],
      ]);
      tuft([
        [13, -3, 32, 1],
        [31, 8 * s - 3, 60, 8],
        [48, 15 * s - 2, 69, 8],
        [63, 20 * s, 69, 5],
        [79 + h, 18 * s, 67, 0.2],
      ]);
      tuft([
        [21, 24 * s, 41, 3],
        [43, 43 * s, 57, 7],
        [59, 51 * s, 48, 6],
        [82, 55 * s, 38, 0.1],
      ]);
      tuft([
        [19, 5 * s, 49, 1],
        [46, 18 * s + 3, 70, 5],
        [67, 25 * s + 4, 68, 3],
        [88 - h, 23 * s, 64, 0.1],
      ]);
      tuft([
        [15, -3, 30, 1],
        [30, 5 * s, 63, 4],
        [49, 9 * s, 72, 3],
        [68 + h, 6 * s, 71, 0.1],
      ]);
      tuft([
        [22, 9 * s - 4, 51, 1],
        [42, 22 * s, 68, 6],
        [61, 36 * s, 64, 4],
        [79 + h, 43 * s, 57, 1.7],
        [99, 41 * s, 52, 0.1],
      ]);
      tuft([
        [24, 26 * s, 41, 1],
        [50, 44 * s, 56, 5],
        [79, 45 * s, 54, 3],
        [101 + h, 39 * s, 53, 0.2],
      ]);
    }
  } else if (tied) {
    for (const s of [-1, 1]) {
      const side = s < 0 ? bones.bobLeft : bones.bobRight;
      tuft(
        [
          [7, 0, 13, 2],
          [21, 17 * s, 36, 17],
          [36, 31 * s, 48, 15],
          [65, 42 * s, 44, 10],
          [86, 43 * s, 41, 0.2],
        ],
        side,
        0.88,
        0.48,
      );
      tuft(
        [
          [9, -8, 19, 2],
          [30, 29 * s, 50, 14],
          [57, 47 * s, 48, 11],
          [93, 50 * s, 39, 7],
          [137, 38 * s, 54, 0.2],
        ],
        side,
      );
      tuft(
        [
          [32, 40 * s, 37, 4],
          [67, 57 * s, 32, 7],
          [120, 55 * s, 24, 5],
          [159, 60 * s, 39, 0.15],
        ],
        side,
      );
    }
    tuft([
      [8, -15, 14, 2],
      [32, -10, 61, 14],
      [55, 9, 70, 10],
      [78, 36, 63, 4],
      [85, 50, 51, 0.2],
    ]);
    tuft([
      [14, -22, 34, 2],
      [37, -31, 60, 13],
      [60, -44, 59, 9],
      [86, -57, 51, 0.2],
    ]);
    tuft([
      [15, -17, 34, 1],
      [44, -18, 68, 5],
      [74, -2, 70, 0.2],
    ]);
    // Tied fan. Roots rise behind the crown, tails share the nape joint.
    for (let i = 0; i < 22; i++) {
      const a = (tau * i) / 22,
        x = sin(a),
        spread = 29 + rand() * 11;
      const z = cos(a),
        length = 115 + rand() * 65;
      tuft(
        [
          [17, x * 7, -57, 4],
          [10 + rand() * 9, x * 20, -76 + z * 13, 12],
          [25, x * 27, -88 + z * 24, 14],
          [57, x * spread, -101 + z * 30, 13],
          [92, x * spread * 0.92, -108 + z * 27, 10],
          [length, x * (spread + 4), -101 + z * 27 - 28 * sin(a * 4), 0.2],
        ],
        bones.napeLocks,
        0.91,
        0.98,
      );
    }
    tuft(
      [
        [9, 0, -47, 4],
        [28, 1, -59, 25],
        [53, 0, -76, 22],
        [72, 0, -78, 0.1],
      ],
      bones.head,
      1.13,
    );
  } else {
    for (let i = -6; i <= 6; i++) {
      const x = i * 7.9,
        a = abs(x) / 49,
        h = 71 + a * a * 18 + rand() * 7;
      const w = 6.1 + rand() * 3;
      tuft([
        [9, x * 0.1 + 7, 20, 1],
        [28, x * 0.58 + 5, 53 - a * a * 7, w],
        [50, x * 0.87 + 2, 66 - a * a * 15, w],
        [h - 9, x, 68 - a * a * 20, w * 0.7],
        [h, x - 3 + 2 * sin(i), 66 - a * a * 17, 1.3],
      ]);
    }
    for (const s of [-1, 1]) {
      tuft(
        [
          [21, 29 * s, 39, 3],
          [54, 49 * s, 50, 12],
          [90, 56 * s, 37, 10],
          [123, 49 * s, 39, 6],
          [143, 38 * s, 42, 0.1],
        ],
        s < 0 ? bones.bobLeft : bones.bobRight,
      );
    }
  }
}
