import { clamp, lerp, pi, random, smooth, tau } from "../shared.mjs";

const { abs, sin, cos, sqrt, exp } = Math;
const bell = (x, y, w, h) => exp(-((x / w) ** 2 + (y / h) ** 2));

// In the scout's bind pose, +z points out of the face and y runs down the
// uniform sheet. The portrait is a separate higher resolution material.
// Use the sharpest part for the eyes, with a new projection over the jaw.
function face({ sweep, push, bones, p }) {
  const skull = [
    // height, half width, half depth, z centre
    [16, 0.1, 0.1, -8],
    [24, 31, 39, -7],
    [43, 49, 57, -6],
    [66, 55, 63, -2],
    [81, 54, 62, 1],
    [95, 53, 58, 4],
    [108, 51, 51, 11],
    [123, 46, 44, 16],
    [135, 39, 35, 24],
    [146, 28, 24, 32],
    [154, 16, 15, 39],
    [159, 7, 7, 44],
    [160, 0.15, 0.15, 45],
  ];
  sweep(84, 80, skull, ([y, w, d, z], u, c) => {
    const x = u * w,
      a = abs(x);
    const bridge = 7.1 * bell(x, y - 97, 7.2, 16);
    const nose = 11.6 * bell(x, y - 112, 6.8, 6.4) + 3.6 * bell(a - 6.1, y - 113, 4.3, 3.3);
    const brow = 2.5 * bell(a - 21, y - 81, 15, 5.4);
    const eye = -3.7 * bell(a - 23, y - 91, 13, 6.9) + 2.7 * bell(a - 23, y - 92, 7.9, 5.1);
    const cheek = 3.5 * bell(a - 27, y - 104, 15, 10);
    const mouth = 2.8 * bell(x, y - 128, 16, 5.4) - 1.7 * bell(x, y - 128, 12, 1.1);
    const chin = 3.1 * bell(x, y - 146, 13, 8);
    const front = c > 0 ? 1 - 0.76 * (1 - c) - 0.24 * (1 - c) ** 3 : c;
    const height = z + d * front + Math.max(0, c) * (bridge + nose + brow + eye + cheek + mouth + chin);
    // Projected eye line at 530 and closed lips at 985 in the face atlas.
    // Tighten the UVs as the jaw narrows. Sampling beyond the painted chin
    // would put a straight strip of the atlas neck on the underside.
    const jaw = smooth((y - 128) / 33);
    const cheekEdge = smooth((a - 24) / 26) * smooth((y - 92) / 20);
    const px = 627 + x * (9.76 - 3.8 * jaw) * (1 - 0.23 * cheekEdge);
    const py = clamp(y < 92 ? 530 + (y - 92) * 10.5 : 530 + (y - 92) * 12.45 - 178 * jaw, 78, 1210);
    const shade = 1.03 - 0.22 * (1 - smooth((y - 42) / 48)) - 0.32 * smooth((y - 144) / 17);
    const temple = smooth((0.28 - c) / 0.5);
    push(
      x,
      y,
      height,
      p.front,
      127,
      p.back,
      85,
      c,
      lerp(px, 872 + u * 36, temple),
      lerp(py, 749 + (y - 115) * 2, temple),
      1,
      shade * (1 - 0.22 * temple),
      [bones.head],
    );
  });
}

// A continuous underlayer keeps the silhouette solid at every angle. The
// part is high and off centre. Side panels wrap around the jaw, leaving the
// back of the neck clear of the scarf. The moving ends share scalp roots.
function bob({ sweep, push, bones, p }) {
  const rand = random(412);
  const lock = (x, y, z, along, across, shade, tip, weight) => {
    push(x, y, z, p.front, 35, p.back, 85, 1, across, along, 3, shade, [bones.head, tip, weight]);
  };
  const tipBone = (a) => (abs(a) > 2.32 ? bones.napeLocks : a < 0 ? bones.bobLeft : bones.bobRight);
  function shell(a, y) {
    const u = (y - 6) / 86;
    const top = sqrt(Math.max(0.000001, 1 - Math.max(0, 1 - u) ** 2));
    const bottom = smooth((y - 85) / 113);
    const rx = (65.2 - 9.4 * bottom) * top;
    const rz = (73 - 8 * bottom) * top;
    return [sin(a) * rx + 8.4 * (1 - top), y, cos(a) * rz - 4 + 5.3 * bottom];
  }
  sweep(112, 45, [[0], [1]], (_, u, c, t, angle) => {
    const a = angle > pi ? angle - tau : angle;
    const side = smooth((abs(a) - 0.36) / 0.69);
    const y = 6 + t ** 1.42 * (44 + side * 103 + 9 * u * u + 2.6 * sin(9 * a) * side);
    const [x, , z] = shell(a, y);
    const sway = smooth((y - 72) / 96);
    lock(x, y, z, (y - 6) / 166, a * 32, 0.79 - 0.23 * sway, tipBone(a), sway * 0.79);
  });

  // Lay tapered, convex sections along meridians of the bob. Their fibres
  // follow the twist instead of sliding over the head as it turns.
  for (let i = 0; i < 36; i++) {
    const a = lerp(0.79, tau - 0.79, i / 35);
    const angle = a > pi ? a - tau : a;
    const dir = Math.sign(angle);
    const start = 8.1 + 19 * rand();
    const end = 154 + 14 * rand() + 10 * sin(a) ** 2 + (i % 3 === 1 ? 8 : 0);
    const sweepBack = 0.035 + 0.098 * rand();
    const halfWidth = 8.6 + 5.3 * rand();
    const offset = rand() * 70;
    const light = 0.81 + 0.32 * rand();
    const spread = rand() * 6;
    sweep(10, 23, [[0], [1]], (_, u, c, t) => {
      const y = lerp(start, end, t);
      const arc = angle + dir * (sweepBack * sin(t * pi) - 0.06 * smooth((t - 0.71) / 0.29));
      const [x, , z] = shell(arc, y);
      const width = halfWidth * (0.41 + sin(pi * t * 0.78) * 0.71) * (1 - smooth((t - 0.62) / 0.39));
      const r = (3.2 + c * 4.9) * sin(pi * t) ** 0.43 + spread * t ** 4;
      const crease = 0.8 + 0.21 * c - 0.25 * t ** 4;
      lock(
        x + sin(arc) * r + cos(arc) * u * width,
        y,
        z + cos(arc) * r - sin(arc) * u * width,
        (y - 6) / 166,
        offset + u * width * 0.48,
        light * crease,
        tipBone(angle),
        smooth((y - 71) / 98),
      );
    });
  }

  // The front locks use their own curves. The longer fringe crosses the
  // bridge between the brows and ends on the cheek, away from the iris.
  const panels = [
    [
      bones.bobLeft,
      [
        [12, 7, 23, 2],
        [36, -25, 55, 15],
        [69, -43, 51, 12],
        [109, -50, 43, 10],
        [139, -46, 39, 5],
        [159, -40, 30, 0.1],
      ],
    ],
    [
      bones.bobRight,
      [
        [12, 11, 23, 3],
        [36, 35, 49, 14],
        [69, 47, 46, 12],
        [109, 51, 41, 9],
        [145, 46, 33, 4],
        [163, 39, 26, 0.1],
      ],
    ],
    [
      bones.bobLeft,
      [
        [11, 6, 22, 2],
        [32, -16, 58, 13],
        [60, -34, 62, 13],
        [84, -42, 57, 8],
        [104, -43, 54, 5],
        [127, -39, 51, 0.1],
      ],
    ],
    [
      bones.bobRight,
      [
        [12, 11, 21, 3],
        [31, 24, 56, 10],
        [53, 36, 63, 11],
        [76, 43, 56, 7],
        [103, 43, 52, 3],
        [118, 40, 50, 0.1],
      ],
    ],
    [
      bones.fringe,
      [
        [10, 8, 19, 2],
        [33, -3, 62, 14],
        [54, -15, 70, 15],
        [76, -27, 68, 9],
        [91, -33, 61, 4],
        [109, -32, 58, 0.1],
      ],
    ],
    [
      bones.fringe,
      [
        [11, 10, 27, 1],
        [30, 19, 58, 9],
        [50, 25, 69, 9],
        [65, 32, 67, 6],
        [87, 40, 57, 0.1],
      ],
    ],
    [
      bones.bobRight,
      [
        [21, 24, 39, 2],
        [43, 42, 54, 4],
        [73, 53, 47, 3.4],
        [116, 48, 49, 3],
        [143, 40, 46, 0.1],
      ],
    ],
    [
      bones.bobLeft,
      [
        [29, -28, 49, 2],
        [47, -46, 51, 5.1],
        [69, -55, 44, 3.3],
        [108, -51, 45, 2],
        [133, -43, 49, 0.1],
      ],
    ],
    [
      bones.fringe,
      [
        [19, 15, 45, 1],
        [50, 16, 71, 3],
        [69, 7.5, 76, 2.4],
        [97, -5, 78, 0.1],
      ],
    ],
    [
      bones.fringe,
      [
        [12, 9, 24, 0.4],
        [27, 10, 56, 11],
        [49, 7, 71, 12],
        [67, 3, 76, 11],
        [86, -3, 77, 8],
        [103, -9, 76, 4],
        [118, -17.4, 71, 0.1],
      ],
    ],
  ];
  for (const [tip, rows] of panels) {
    const offset = rand() * 40;
    // Embed each lock's open root in the curved cap. The fringe still
    // lifts independently below the hairline without a gap in profile.
    const [start, sx, sz, sw] = rows[0];
    const [rx, , rz] = shell(pi / 2, start);
    const [cx, , front] = shell(0, start);
    const dx = clamp((abs(sx - cx) + sw) / (rx - cx), 0, 1);
    const root = rz + (front - rz) * sqrt(1 - dx * dx) - 2.5;
    const inset = Math.max(0, sz + sw * 0.55 - root);
    sweep(16, 32, rows, ([y, x, z, w], u, c, t) => {
      z -= inset * (1 - smooth((y - start) / (rows[1][0] - start)));
      const shade = (0.86 + 0.17 * c) * (1 - 0.21 * t * t);
      const edge = u * w;
      lock(
        x + edge,
        y,
        z + c * w * 0.44 - edge * x * 0.014,
        (y - 6) / 166,
        offset + edge * 0.56,
        shade,
        tip,
        smooth((y - 32) / (rows.at(-1)[0] - 32)),
      );
    });
  }
}
export function mikasaHead(args) {
  face(args);
  bob(args);
}
// Slide an eyelid over each iris in atlas space, preserving eye size and
// perspective when the camera moves. The upper lash follows the blink.
export const eyelids = `
 if(closeEye>0. && vFace.z>.99 && vFace.z<1.01){
   vec2 px = vec2(vFace.x,1.-vFace.y) * 1254.;
   float u = (abs(px.x-627.)-228.)/131.;
   float open = 487.+41.*u*u-24.*u;
   float shut = 589.-27.*u*u-20.*u;
   float rim = mix(open,shut,closeEye);
   float mask = (1.-smoothstep(.91,1.29,abs(u))) * smoothstep(open-18.,open+3.,px.y)
     * (1.-smoothstep(590.,623.,px.y)) * smoothstep(.0,.22,closeEye);
   float lid = 1.-smoothstep(rim-5.,rim+6.,px.y);
   lid = max(lid, smoothstep(.78,.98,closeEye));
   vec3 skin = texture2D(faces,vec2(vFace.x,1.-(657.+(px.y-540.)*.34)/1254.)).rgb;
   float shade = .76+.23*smoothstep(open,max(open+1.,shut+15.),px.y);
   surface = mix(surface,skin*shade*vec3(1.,.96,.94),mask*lid);
   float liner = 1.-smoothstep(4.,10.,abs(px.y-rim));
   surface = mix(surface,vec3(.019,.011,.014),mask*liner);
 }
`;
