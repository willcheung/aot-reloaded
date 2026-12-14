import { random, smooth, clamp, lerp, tau, pi } from "../shared.mjs";

// Furthest skin landmarks on the painted 418px tiles. The shout needs a
// much deeper jaw than the pout. Fitting eyes, nose and lips independently
// lets the upper face stay still as the lower mouth opens on its hinge.
// center, width radius, eyes y, nose y, lip y, lower edge, jaw width,
// relative eye/nose/mouth height, recess width/height/depth in head units
const landmarks = [
  [218, 175, 145, 207, 288, 412, 0.851, 0.524, 0.653, 0.805, 0, 0, 0],
  [220, 161, 115, 173, 252, 403, 0.728, 0.5, 0.634, 0.776, 0.477, 0.061, 0.107],
  [211, 142, 77, 126, 267, 410, 0.671, 0.39, 0.5, 0.727, 0.43, 0.143, 0.33],
  [218, 199, 92, 123, 236, 409, 0.996, 0.45, 0.556, 0.714, 0.39, 0.098, 0.22],
  [211, 159, 120, 208, 293, 412, 0.71, 0.485, 0.651, 0.789, 0.492, 0.057, 0.124],
  [210, 169, 139, 205, 283, 412, 1.054, 0.51, 0.648, 0.786, 0, 0, 0],
  [214, 179, 115, 170, 275, 414, 0.914, 0.49, 0.623, 0.775, 0.564, 0.055, 0.021],
  [214, 157, 115, 196, 295, 414, 0.714, 0.5, 0.636, 0.791, 0.14, 0.033, 0.077],
  [218, 151, 127, 197, 268, 411, 0.741, 0.5, 0.65, 0.772, 0.466, 0.066, 0.125],
];
const { sin, cos, exp, abs } = Math;
const bump = (x, y, a, b, w, h) => exp(-(((x - a) / w) ** 2 + ((y - b) / h) ** 2));
const ring = [[0], [1]];

export function swarmHead({ p, sweep, emit, bones }) {
  const { head, mandible, locks } = bones;
  const { head: H, face } = p,
    ht = p.joints[0],
    rand = random(5623 + face * 127);
  const [cx, r, sy, sn, sm, sy1, jaw, eye, nose, mouth, wide, tall, deep] = landmarks[face];
  const originX = (face % 3) * 418,
    originY = Math.floor(face / 3) * 418;
  const plump = face === 3 || face === 6,
    bald = face === 4,
    long = face === 1,
    bob = face === 5;
  // Leave room for the crown and the angular masseter. The width of the
  // underside of the jaw changes the profile even when the face is in shade.
  const rows = [
    [0, 0.001, 0.001, -0.18],
    [0.048, 0.502, 0.64, -0.158],
    [0.145, 0.824, 0.99, -0.097],
    [0.286, 0.982, 1.16, -0.066],
    [0.406, 1, 1.14, 0.014],
    [0.528, 0.962, 1.078, 0.071],
    [0.61, plump ? 1.04 : 0.953, 0.992, 0.17],
    [0.737, plump ? 1.06 : 0.92, 0.879, 0.241],
    [0.839, jaw, 0.743, 0.358],
    [0.916, jaw * (plump || bob ? 0.938 : 0.763), 0.586, 0.461],
    [0.98, jaw * (plump ? 0.674 : 0.434), 0.387, 0.554],
    [1, 0.007, 0.005, 0.603],
  ];
  const photoY = (t) =>
    t < eye
      ? lerp(4, sy, (t - 0.238) / (eye - 0.238))
      : t < nose
        ? lerp(sy, sn, (t - eye) / (nose - eye))
        : t < mouth
          ? lerp(sn, sm, (t - nose) / (mouth - nose))
          : lerp(sm, sy1, (t - mouth) / (1 - mouth));
  sweep(88, 88, rows, ([t, w, d, z], u, c) => {
    let q = u * w,
      xa = abs(q),
      h = Math.max(0, c);
    // Flatten the frontal arc a little so far-apart human eyes wrap naturally.
    const arc = c >= 0 ? 1 - 0.87 * (1 - c) - 0.13 * (1 - c) ** 3 : c;
    let v = z + d * arc;
    const brow = 0.081 * bump(xa, t, 0.423, eye - 0.06, 0.31, 0.044);
    const orbit = -0.106 * bump(xa, t, 0.42, eye, 0.218, 0.058);
    const cheek = (plump ? 0.18 : 0.107) * bump(xa, t, 0.628, nose - 0.014, 0.256, 0.083);
    const bridge = 0.164 * bump(q, t, 0, nose - 0.067, 0.132, 0.091);
    const tip =
      0.28 * bump(q, t, 0, nose, 0.149, 0.058) + 0.106 * bump(xa, t, 0.144, nose + 0.006, 0.097, 0.034);
    const upper = 0.072 * bump(q, t, 0, mouth - 0.015, 0.526, 0.048);
    const lower = (face === 0 ? 0.173 : 0.073) * bump(q, t, 0, mouth + 0.043, 0.385, 0.035);
    const chin = 0.125 * bump(q, t, 0, 0.929, 0.51, 0.046);
    const opening = deep ? deep * smooth(1.57 - ((q / wide) ** 2 + ((t - mouth) / tall) ** 2)) : 0;
    const tongue = face === 8 ? 0.18 * bump(q, t, 0.423, 0.865, 0.18, 0.089) : 0;
    v += h * (brow + orbit + cheek + bridge + tip + upper + lower + chin - opening + tongue);
    const px = clamp(cx + q * r, 6, 412),
      py = clamp(photoY(t), 5, 412);
    const blend =
      smooth((c - 0.274) / 0.366) * smooth((t - 0.214) / 0.099) * (1 - smooth((t - 0.939) / 0.063));
    const weight = smooth((t - mouth + 0.024) / 0.082) * smooth((c + 0.04) / 0.74);
    const ao = 1 - 0.159 * smooth((t - 0.88) / 0.119) - 0.18 * opening;
    emit(q * H, t * ht, v * H, originX + px, originY + py, blend, ao, [head, mandible, weight]);
  });

  for (const s of [-1, 1]) {
    // The ear cups, lobe and rolled outer rim are visible in a fly-by.
    sweep(51, 52, ring, (_, u, c, t) => {
      const curve = sin(t * pi) ** 0.58;
      const across = u * s * curve;
      const rim = abs(across + 0.074) ** 2 + ((t - 0.48) / 0.488) ** 2;
      const curl = bump(rim, t, 0.576, 0.36, 0.188, 0.44);
      const cup = bump(across, t, 0.033, 0.49, 0.575, 0.263);
      const ridge = bump(across, t, 0.112, 0.516, 0.193, 0.196);
      const x = s * (0.999 + 0.192 * across + 0.046 * curve - 0.115 * t + 0.015 * c * curl);
      const z =
        0.06 +
        0.145 * t -
        0.154 * across +
        0.133 * c * curve +
        Math.max(0, c) * (0.066 * curl - 0.078 * cup + 0.033 * ridge);
      const ao = 0.869 + smooth(c) * (0.154 * curl - 0.647 * cup + 0.236 * ridge);
      emit(H * x, ht * (eye - 0.023 + t * 0.228), H * z, 0, 0, 0, ao, [head]);
    });
  }

  if (bald) return;
  // Scalp and locks share a polar reference around the crown. Hair consists
  // of closed, tapered ribbons with a ridge that catches the real sun.
  const sideAt = (a) => smooth((0.89 - cos(a)) / 0.72);
  const rearAt = (a) => smooth((0.18 - cos(a)) / 0.85);
  function hairline(a) {
    const side = sideAt(a),
      rear = rearAt(a);
    let t = bob ? 0.343 : long ? 0.31 : face === 3 ? 0.228 : face === 2 ? 0.174 : 0.247;
    t += 0.034 * sin(3 * a + face) + 0.012 * cos(7 * a);
    return lerp(lerp(t, 0.492, side), long ? 0.93 : 0.767, rear);
  }
  const cap = (a, t) => {
    let k = Math.min(1, t / 0.369),
      r = Math.sqrt(k * (2 - k));
    const back = rearAt(a);
    const spread = 1 + back * smooth((t - 0.48) / 0.29) * 0.041;
    return [r * spread, -0.116 + 0.159 * smooth(t / 0.53) - back * smooth((t - 0.42) / 0.35) * 0.066];
  };
  // Trace the grain of the base cap from the crown to the hairline.
  sweep(134, 51, ring, (_, u, c, t, a) => {
    const v = t * hairline(a),
      [r, z] = cap(a, v);
    let volume = 1.1 + 0.012 * sin(a * 13 + v * 6);
    const x = u * r * volume * H;
    const zz = (z + c * r * volume * 1.163) * H;
    emit(x, ht * v - 4 * (1 - t), zz, a * 0.32 + v * 0.076, v * 0.47, 0, 0.791, [head], 1);
  });
  const locksN = long ? 112 : bob ? 75 : 94;
  const short = face === 6 || face === 8;
  const curl = face === 3 || face === 7;
  for (let i = 0; i < locksN; i++) {
    const ang = ((i + rand() * 0.78) / locksN) * tau;
    const bang = cos(ang) > 0.72;
    const strand = i % 3 === 2;
    const start = i % 2 === 1 ? 0.003 + 0.015 * rand() : 0.019 + 0.11 * rand();
    const line = hairline(ang);
    const waterfall = long ? smooth((0.846 - cos(ang)) / 0.57) : 0;
    const end = bob
      ? line + 0.041 + rand() * 0.023
      : long
        ? lerp(0.342 + rand() * 0.031, 1.26 + 0.26 * rand(), waterfall)
        : line + 0.044 + (bang ? 0.114 : 0.145) * rand();
    const width = H * (strand ? 0.012 + rand() * 0.021 : (0.046 + rand() * 0.067) * (long ? 1.09 : 1));
    const sweepA =
      bang && face === 0 ? -0.398 : long || bob ? 0.068 * (rand() - 0.5) : 0.41 * (rand() - 0.47);
    const flick = rand() - 0.5;
    const tone = (strand ? 0.85 : 0.66) + 0.65 * rand(),
      flow = rand();
    const peak = (strand ? 0.114 : 0.046) * rand(),
      part = face === 8 ? 1.18 : face === 0 ? -0.56 : 0.32;
    sweep(11, long ? 33 : curl ? 28 : 23, ring, (_, u, c, t) => {
      const v = lerp(start, end, t);
      const [r, z0] = cap(ang, v);
      const swerve = curl ? 0.085 * sin(t * 7 + ang * 4) : 0;
      const a = ang + (t - 0.66) * sweepA + swerve + 0.31 * flick * t ** 4 + part * (1 - t) ** 2;
      const thick = width * (0.014 + sin(pi * (0.08 + 0.917 * t)) ** 0.64 * (1 - 0.34 * t));
      const rise = sin(pi * t) * (0.058 + peak + (curl ? 0.079 : 0.025));
      const spike = (bob ? 0.006 : short ? 0.254 : curl ? 0.206 : 0.084) * t ** 5;
      const volume = 0.966 + 0.132 * smooth(t / 0.31) + rise + spike;
      const trail = waterfall * smooth((v - 0.523) / 0.89);
      const x = sin(a) * (r * volume + 0.126 * trail) * H + u * thick * cos(a);
      const z = (z0 + cos(a) * r * volume * 1.16 - 0.95 * trail) * H - u * thick * sin(a);
      const y = v * ht - (short ? 16 : long || bob ? 8 : 12) * sin(t * pi) - ht * peak * sin(t * pi) * 0.389;
      const sh = tone * (0.813 + 0.246 * sin(t * pi) + 0.093 * c);
      const hinge = locks ? [head, locks, waterfall * smooth((v - 0.65) / 0.45)] : [head];
      emit(
        x + c * thick * sin(a) * 0.66,
        y,
        z + c * thick * cos(a) * 0.66,
        flow + 0.036 * u,
        t * 0.127,
        0,
        sh,
        hinge,
        1,
      );
    });
  }
}
