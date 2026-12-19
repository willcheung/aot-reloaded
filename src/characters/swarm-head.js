import { smooth, clamp, lerp, pi } from "../shared.mjs";
import { swarmHair } from "./swarm-hair.js";
import { eyeLine } from "./swarm-gaze.mjs";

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
const { sin, exp, abs } = Math;
const bump = (x, y, a, b, w, h) => exp(-(((x - a) / w) ** 2 + ((y - b) / h) ** 2));
const ring = [[0], [1]];

export function swarmHead({ p, sweep, emit, bones }) {
  const { head, mandible } = bones;
  const { head: H, face } = p,
    ht = p.joints[0];
  const [cx, r, sy, sn, sm, sy1, jaw, eye, nose, mouth, wide, tall, deep] = landmarks[face];
  const tilt = eyeLine(face, sy);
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
    [0.737, plump ? 1.042 : 0.936, 0.932, 0.256],
    [0.839, jaw, 0.827, 0.374],
    [0.91, jaw * (plump || bob ? 0.894 : 0.812), 0.697, 0.451],
    [0.971, jaw * (plump ? 0.618 : 0.506), 0.448, 0.519],
    [1, 0.007, 0.005, 0.652],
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
    const brow = (long ? 0.047 : 0.081) * bump(xa, t, 0.423, eye - 0.06, 0.31, 0.044);
    const orbit = (long ? -0.047 : -0.106) * bump(xa, t, 0.42, eye, 0.218, 0.058);
    const cheek = (plump ? 0.18 : 0.107) * bump(xa, t, 0.628, nose - 0.014, 0.256, 0.083);
    // The bridge, nostrils and upper lip meet on a rounded plane in
    // profile. The cheek remains forward of the sides of the mouth.
    const bridge = 0.112 * bump(q, t, 0, nose - 0.074, 0.161, 0.093);
    const tip =
      (plump ? 0.166 : 0.195) * bump(q, t, 0, nose, 0.162, 0.061) +
      0.126 * bump(xa, t, 0.164, nose + 0.01, 0.106, 0.037);
    const upper =
      0.042 * bump(q, t, 0, mouth - 0.015, 0.526, 0.048) + 0.087 * bump(q, t, 0, mouth - 0.055, 0.463, 0.087);
    const lower = (face === 0 ? 0.173 : 0.073) * bump(q, t, 0, mouth + 0.043, 0.385, 0.035);
    const chin = 0.125 * bump(q, t, 0, 0.929, 0.51, 0.046);
    const opening = deep ? deep * smooth(1.57 - ((q / wide) ** 2 + ((t - mouth) / tall) ** 2)) : 0;
    v += h * (brow + orbit + cheek + bridge + tip + upper + lower + chin - opening);
    const px = clamp(cx + q * r, 6, 412);
    let py = clamp(photoY(t), 5, 412);
    if (tilt && h > 0 && abs(t - eye) < 0.19) {
      const fit = smooth(xa / 0.27) * smooth((0.94 - xa) / 0.29) * smooth((0.19 - abs(t - eye)) / 0.146);
      const open = long ? 0.226 : 0;
      py += fit * (tilt[q < 0 ? 0 : 1] + open * (sy - py));
    }
    const templeEdge = smooth(((plump ? 0.896 : 0.93) - xa) / 0.266);
    let blend =
      templeEdge * smooth(c / 0.5) * smooth((t - 0.214) / 0.099) * (1 - smooth((t - 0.939) / 0.063));
    if (face === 8) {
      // Remove the painted tongue where it leaves the cheek. The same
      // patch is wrapped over a separate moving surface below.
      const lip = smooth((t - 0.805) / 0.049);
      const patch = smooth((q - 0.14) / 0.12) * smooth((0.936 - q) / 0.166);
      blend *= 1 - lip * patch;
    }
    const weight = smooth((t - mouth + 0.024) / 0.082) * smooth((c + 0.04) / 0.74);
    const ao = 1 - 0.121 * smooth((t - 0.88) / 0.119) - 0.18 * opening;
    const temple = bald ? smooth((0.54 - c) / 0.42) * smooth((0.48 - t) / 0.18) : 0;
    const stubble = 0.3 * temple * smooth((t - 0.103) / 0.162);
    // The brow has its own channel above the socket. The iris and lid
    // stay at exactly the same height, even during a one-sided flinch.
    const browBone = q < 0 ? bones.browLeft : bones.browRight;
    const raise = h * smooth((eye - t - 0.058) / 0.059) * bump(xa, t, 0.37, eye - 0.109, 0.31, 0.072);
    const skin = [head, mandible, weight, browBone, raise];
    emit(q * H, t * ht, v * H, originX + px, originY + py, blend, ao - stubble, skin);
  });

  if (face === 8) {
    // The tongue rolls over the lip, curls down and drags behind the jaw.
    // Atlas rows are centre x/y, depth, half-width, thickness and UV centre.
    const tongue = [
      [0, 0.208, 0.839, 0.882, 0.167, 0.066, 247, 293],
      [0.254, 0.296, 0.827, 1.063, 0.232, 0.11, 259, 299],
      [0.522, 0.406, 0.841, 1.218, 0.197, 0.138, 281, 322],
      [0.734, 0.502, 0.878, 1.287, 0.166, 0.118, 296, 347],
      [0.891, 0.524, 0.922, 1.283, 0.128, 0.084, 306, 362],
      [1, 0.497, 0.948, 1.261, 0.006, 0.006, 306, 371],
    ];
    sweep(46, 40, tongue, ([t, x, y, z, width, thick, px, py], u, c) => {
      const angle = smooth((t - 0.311) / 0.468) * 1.68;
      const depth = thick * c * (1 - 0.197 * exp(-17 * u * u));
      const hue = 0.344 + 0.21 * c + 0.292 * t;
      const follow = smooth((t - 0.12) / 0.71);
      emit(
        H * (x + u * width),
        ht * y - H * depth * Math.cos(angle),
        H * (z + depth * sin(angle)),
        originX + px + u * width * 116,
        originY + py,
        1,
        hue,
        [mandible, bones.tongue, follow],
      );
    });
  }

  for (const s of [-1, 1]) {
    // The ear cups, lobe and rolled outer rim are visible in a fly-by.
    sweep(51, 52, ring, (_, u, c, t) => {
      const curve = sin(t * pi) ** 0.58;
      const across = u * s * curve;
      const rim = abs(across + 0.074) ** 2 + ((t - 0.48) / 0.488) ** 2;
      const curl = bump(rim, t, 0.576, 0.36, 0.188, 0.44);
      const cup = bump(across, t, 0.033, 0.49, 0.575, 0.263);
      const ridge = bump(across, t, 0.112, 0.516, 0.193, 0.196);
      const relief = 0.09 * c * curve + Math.max(0, c) * (0.054 * curl - 0.082 * cup + 0.035 * ridge);
      const x = s * ((plump ? 1.03 : 0.994) + 0.132 * across + 0.055 * curve - 0.071 * t + 0.8 * relief);
      const z = 0.041 + 0.161 * t - 0.201 * across + 0.6 * relief;
      const ao = 0.919 + smooth(c) * (0.16 * curl - 0.52 * cup + 0.214 * ridge);
      // Reuse the intact helix on the right edge of the blond tile.
      const ink = 0.697 * smooth(c) * smooth((0.53 - abs(t - 0.5)) / 0.24);
      emit(
        H * x,
        ht * (eye - 0.023 + t * 0.228),
        H * z,
        398 + across * 15 - t * 11,
        1016 + t * 138,
        ink,
        ao,
        [head],
      );
    });
  }

  if (!bald) swarmHair({ p, sweep, emit, bones });
}
