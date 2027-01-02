import { clamp, lerp, pi, random, smooth, tau } from "../shared.mjs";

const { abs, sin, cos, sqrt, exp } = Math;
const bell = (x, y, w, h) => exp(-((x / w) ** 2 + (y / h) ** 2));

// Match the soft areas to the eye and mouth heights in the portrait.
function expressionWeights(b, x, y, c) {
  if (c < 0.08 || y < 64) return [b.head];
  const s = x < 0 ? -1 : 1;
  const a = abs(x);
  if (y < 91) {
    // Keep the lash line on the skull, independent of the drawn brow.
    const brow =
      smooth((a - 1) / 8) * smooth((y - 64) / 15) * (1 - smooth((y - 85) / 5)) * (1 - smooth((a - 32) / 13));
    return [b.head, s < 0 ? b.browLeft : b.browRight, brow];
  }
  const cheek = bell(a - 27, y - 105, 13, 8) * smooth((y - 94) / 6);
  const jaw = smooth((y - 126) / 6) * smooth((c - 0.08) / 0.71);
  return [b.head, b.chin, jaw, b["malar" + s], cheek];
}

// In the scout's bind pose, +z points out of the face and y runs down the
// uniform sheet. The portrait is a separate higher resolution material.
// Use the sharpest part for the eyes, with a new projection over the jaw.
export function scoutFace({ sweep, push, bones, p }, width = 1, jawWidth = 1) {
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
    const nose = 10.4 * bell(x, y - 112, 6.8, 6.4) + 3.6 * bell(a - 6.1, y - 113, 4.3, 3.3);
    const brow = 2.5 * bell(a - 21, y - 81, 15, 5.4);
    const eye = -3.7 * bell(a - 23, y - 91, 13, 6.9) + 2.7 * bell(a - 23, y - 92, 7.9, 5.1);
    const cheek = 3.5 * bell(a - 27, y - 104, 15, 10);
    // Support the lips with a gently convex upper jaw. The small dip
    // between them should never cut into the plane of the cheeks.
    const maxilla = 4.3 * bell(x, y - 122, 32, 22);
    const mouth =
      3.2 * bell(x, y - 126, 14, 3.6) + 2.1 * bell(x, y - 130, 11, 2.6) - 1.3 * bell(x, y - 128, 12, 1.3);
    const chin = 4.2 * bell(x, y - 146, 17, 10);
    const front = c > 0 ? 1 - 0.76 * (1 - c) - 0.24 * (1 - c) ** 3 : c;
    const height =
      z + d * front + Math.max(0, c) * (bridge + nose + brow + eye + cheek + maxilla + mouth + chin);
    // Projected eye line at 530 and closed lips at 985 in the face atlas.
    // Tighten the UVs as the jaw narrows. Sampling beyond the painted chin
    // would put a straight strip of the atlas neck on the underside.
    const jaw = smooth((y - 128) / 33);
    const cheekEdge = smooth((a - 24) / 26) * smooth((y - 92) / 20);
    const offset = x * (9.76 - 3.8 * jaw) * (1 - 0.23 * cheekEdge);
    const py = clamp(y < 92 ? 530 + (y - 92) * 10.5 : 530 + (y - 92) * 12.45 - 178 * jaw, 78, 1210);
    const outline = 0.87 * (1254 - py);
    const px = 627 + clamp(offset, -outline, outline);
    const shade = 1.03 - 0.22 * (1 - smooth((y - 42) / 48)) - 0.24 * smooth((y - 144) / 17);
    const temple = smooth((0.28 - c) / 0.5);
    push(
      x * width * lerp(1, jawWidth, smooth((y - 101) / 40)),
      y,
      height,
      p.front,
      127,
      p.back,
      85,
      c,
      lerp(px, 627 + u * 281, temple),
      lerp(py, 749 + (y - 115) * 2, temple),
      1,
      shade * (1 - 0.22 * temple),
      expressionWeights(bones, x, y, c),
    );
  });
}

// A continuous underlayer keeps the silhouette solid at every angle. The
// part is high and off centre. Side panels wrap around the jaw, leaving the
// back of the neck clear of the scarf. The moving ends share scalp roots.
function bob({ sweep, push, bones, p }) {
  const rand = random(412);
  const lock = (x, y, z, along, across, shade, tip, weight, end, looseness = 1) => {
    const flex = end ? smooth((y - 78) / 72) * weight * looseness : 0;
    push(x, y, z, p.front, 35, p.back, 85, 1, across, along, 3, shade, [bones.head, tip, weight, end, flex]);
  };
  const tipBone = (a) => (abs(a) > 2.32 ? bones.napeLocks : a < 0 ? bones.bobLeft : bones.bobRight);
  function shell(a, y) {
    const u = (y - 6) / 86;
    const top = sqrt(Math.max(0.000001, 1 - Math.max(0, 1 - u) ** 2));
    const bottom = smooth((y - 85) / 113);
    const rx = (64.6 - 12.15 * bottom) * top;
    const rz = (72.9 - 6.5 * bottom) * top;
    return [sin(a) * rx + 8.4 * (1 - top), y, cos(a) * rz - 4 + 5.3 * bottom];
  }
  sweep(112, 45, [[0], [1]], (_, u, c, t, angle) => {
    const a = angle > pi ? angle - tau : angle;
    const side = smooth((abs(a) - 0.36) / 0.69);
    // End the cap above the loose locks. Feather its silhouette where
    // a fast change of direction exposes the inside of the cut.
    const bevel = 0.5 + 0.5 * sin(16 * a + 1.4 * sin(5 * a));
    const y = 6 + t ** 1.42 * (44 + side * (73 + 12 * bevel) + 5.2 * u * u);
    const [x, , z] = shell(a, y);
    const sway = smooth((y - 72) / 96);
    lock(x, y, z, (y - 6) / 166, a * 32, 0.79 - 0.23 * sway, tipBone(a), sway * 0.79);
  });

  // Each section has a broad body curving in at the jaw. Narrower
  // locks share its arc until the last bend, where the tips separate.
  // Angle around the head, width, length, sweep and turn of the ends.
  const sections = [
    [0.884, 11.4, 157, 0.134, -0.14],
    [1.1, 14.3, 171, 0.17, -0.08],
    [1.39, 17.6, 163, 0.16, -0.16],
    [1.75, 17.3, 169, 0.136, -0.053],
    [2.09, 14.5, 161, 0.051, -0.118],
    [2.38, 15.3, 160, 0.123, -0.074],
    [2.7, 16.3, 162, 0.099, -0.048],
    [2.98, 16.7, 160, 0.071, 0.147],
  ];
  for (const dir of [-1, 1]) {
    for (const [a, span, length, sweepBack, curl] of sections) {
      const segment = a > 2.32 ? "nape" : a > 1.5 ? "ear" : "cheek";
      const flex = bones[segment + dir];
      const angle = dir * a;
      const bend = curl + 0.051 * dir + 0.057 * (rand() - 0.5);
      const end = length + 7 * (rand() - 0.5);
      for (let layer = 0; layer < 3; ++layer) {
        const whole = layer === 0,
          wisp = layer === 2;
        const start = whole ? 7.2 + 6 * rand() : wisp ? 37 + 29 * rand() : 21 + 14 * rand();
        const tip = end + (whole ? 0 : wisp ? 11.2 * rand() + 1 : 4.5 * rand() - 9);
        const split = (wisp ? -1 : 1) * (0.028 + rand() * 0.149);
        const offset = rand() * 70;
        const light = (whole ? 0.86 : 0.96) + 0.215 * rand();
        const looseness = Math.min(
          1,
          (whole ? 0.69 : wisp ? 0.948 : 0.9) * (1 - 0.12 * Math.cos(13 * a + dir + layer)),
        );
        const curve = (wisp ? 13.6 : whole ? 3.7 : 8.4) + 2.7 * rand();
        sweep(wisp ? 6 : whole ? 12 : 8, wisp ? 19 : whole ? 24 : 19, [[0], [1]], (_, u, c, t) => {
          const y = lerp(start, tip, t);
          const at = (y - 6) / (end - 6);
          const tipTurn = smooth((at - 0.58) / 0.43);
          const turn = sweepBack * sin(at * pi) + bend * tipTurn + 0.026 * sin(5 * a + pi * at * 2);
          const arc = angle + dir * (turn + (whole ? 0 : split * (0.91 - 0.48 * tipTurn)));
          const [x, , z] = shell(arc, y);
          const taper = 1 - 0.997 * smooth((t - (whole ? 0.66 : 0.54)) / (whole ? 0.343 : 0.463));
          const width = span * (whole ? 1 : wisp ? 0.158 : 0.457) * (0.26 + 0.77 * sin(0.7 * pi * t)) * taper;
          const ridge = (whole ? 3.06 : wisp ? 0.93 : 2.12) * Math.pow(sin(pi * t), 0.49);
          const depth =
            (whole ? 2.22 : wisp ? -0.4 : 2.37) * sin(pi * t) +
            curve * smooth((t - 0.016) / (wisp ? 0.57 : 0.65)) -
            (whole ? 0.8 : 2.86) * tipTurn;
          const radius = depth + c * ridge - (0.31 * u * u * width * width) / 65;
          lock(
            x + sin(arc) * radius + cos(arc) * u * width,
            y,
            z + cos(arc) * radius - sin(arc) * u * width,
            (y - 6) / 166,
            offset + u * width * 0.46,
            light * (0.82 + 0.19 * c - 0.21 * t ** 4),
            tipBone(angle),
            smooth((y - 63) / 86),
            flex,
            looseness,
          );
        });
      }
    }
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
        [43, 42, 57, 4.7],
        [73, 50, 51, 3.4],
        [116, 53, 47, 2.55],
        [143, 40, 46, 0.1],
      ],
    ],
    [
      bones.bobLeft,
      [
        [29, -28, 49, 2],
        [47, -43, 54, 4.1],
        [69, -53, 50, 3.3],
        [108, -54, 46, 2],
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
    const flex = tip === bones.fringe ? undefined : bones["temple" + Math.sign(rows.at(-1)[1])];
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
        flex,
      );
    });
  }
}
export function mikasaHead(args) {
  scoutFace(args);
  bob(args);
}
// Slide an eyelid over each iris in atlas space, preserving eye size and
// perspective when the camera moves. The upper lash follows the blink.
export const eyelids = `
 if(partLips>.01 && vFace.z>.99 && vFace.z<1.01) {
   // Match the centre and both corners of the closed lip line in
   // the portrait. The moving jaw supplies the depth in profile.
   vec2 px = vec2(vFace.x,1.-vFace.y)*1254.;
   float u = abs(px.x-627.)/117.;
   float line = 981.8-3.4*smoothstep(.0,.35,u)+15.4*smoothstep(.39,1.09,u);
   float v = px.y-line;
   float span = (1.-smoothstep(.35,.99,u))*(1.-.35*u*u);
   float halfGap = 27.*partLips*span;
   float aa = clamp(fwidth(v)*.66,1.5,9.);
   float opening = (1.-smoothstep(halfGap-aa,halfGap+aa,abs(v)))*smoothstep(.0,5.,halfGap);
   vec3 inside = vec3(.065,.012,.015)*(1.-.77*u);
   float tooth = smoothstep(-halfGap-1.,-halfGap+2.,v)*(1.-smoothstep(-halfGap*.48,-halfGap*.38+2.,v));
   inside += vec3(.37,.275,.212)*tooth*smoothstep(5.,17.,halfGap);
   surface = mix(surface,inside,opening);
 }
 if((closeEye>0. || dot(spotEye,spotEye)>.0001) && vFace.z>.99 && vFace.z<1.01){
   vec2 px = vec2(vFace.x,1.-vFace.y) * 1254.;
   float u = (abs(px.x-627.)-228.)/131.;
   float open = 487.+41.*u*u-24.*u;
   float shut = 589.-27.*u*u-20.*u;
   // Both irises follow the same ray. Confine their motion to the
   // whites, leaving the original canthi, lid margin and lashes fixed.
   float inside = (1.-smoothstep(.59,.94,abs(u))) * smoothstep(open+1.,open+14.,px.y)
       * (1.-smoothstep(shut-13.,shut,px.y));
   if(inside>.001) {
     vec2 pos = vFace.xy - spotEye*vec2(29.,11.)*inside/1254.;
     surface = mix(surface,portraitColor(pos),smoothstep(0.,.19,inside));
   }
   float rim = mix(open,shut,closeEye);
   float mask = (1.-smoothstep(.91,1.29,abs(u))) * smoothstep(open-18.,open+3.,px.y)
     * (1.-smoothstep(590.,623.,px.y)) * smoothstep(.0,.22,closeEye);
   float lid = 1.-smoothstep(rim-5.,rim+6.,px.y);
   lid = max(lid, smoothstep(.78,.98,closeEye));
   vec3 skin = portraitColor(vec2(vFace.x,1.-(657.+(px.y-540.)*.34)/1254.));
   float shade = .76+.23*smoothstep(open,max(open+1.,shut+15.),px.y);
   surface = mix(surface,skin*shade*vec3(1.,.96,.94),mask*lid);
   float liner = 1.-smoothstep(4.,10.,abs(px.y-rim));
   surface = mix(surface,vec3(.019,.011,.014),mask*liner);
 }
`;
