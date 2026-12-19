import { random, smooth, lerp, tau, pi } from "../shared.mjs";

const { sin, cos } = Math;
const ring = [[0], [1]];

// Fringe, temple and nape depth as fractions of skull height. The broken
// edges follow the cuts painted in the nine supplied portraits. The last
// three values are curl, radial flick at the tips, and the crown part.
const cuts = {
  Pout: [0.266, 0.47, 0.646, 0.012, 0.054, -0.5],
  Sway: [0.343, 0.51, 0.81, 0.005, 0.028, 0.26],
  Howl: [0.171, 0.374, 0.527, 0.036, 0.129, 0.52],
  Prance: [0.232, 0.364, 0.54, 0.117, 0.192, 0.36],
  Trudge: [0.344, 0.412, 0.556, 0.002, 0.007, 0.073],
  Waddle: [0.184, 0.279, 0.409, 0.023, 0.213, 0.113],
  Scuttle: [0.26, 0.433, 0.668, 0.112, 0.129, 0.69],
  Bank: [0.246, 0.406, 0.56, 0.043, 0.229, 0.978],
};

const temple = (a) => smooth((0.837 - cos(a)) / 0.648);
const rear = (a) => smooth((0.251 - cos(a)) / 0.823);

function cap(a, t) {
  const k = Math.min(1, t / 0.369);
  const back = rear(a);
  const spread = 1 + back * smooth((t - 0.48) / 0.29) * 0.041;
  return [
    Math.sqrt(k * (2 - k)) * spread,
    -0.116 + 0.159 * smooth(t / 0.53) - back * smooth((t - 0.42) / 0.35) * 0.066,
  ];
}

export function swarmHair({ p, sweep, emit, bones }) {
  const { head, locks, hairLeft, hairRight, hairBack, hairFront } = bones;
  const {
    head: h,
    face,
    gait,
    joints: [height],
  } = p;
  const rand = random(5623 + face * 127);
  const [fringe, side, nape, curl, flick, part] = cuts[gait];
  const bob = gait === "Trudge";
  const long = gait === "Sway";
  const cropped = gait === "Waddle" || gait === "Howl";
  const blunt = long || bob;
  function hairline(a) {
    const variation = (blunt ? 0.009 : 0.026) * sin(3 * a + face) + 0.011 * cos(7 * a);
    return lerp(lerp(fringe, side, temple(a)), nape, rear(a)) + variation;
  }

  // Curve the last few rings under the hairline into the skull. A cap
  // ending above the temple makes a dark straight seam behind the fringe.
  sweep(112, 36, ring, (_, u, c, t, a) => {
    const v = t * hairline(a);
    const [r, z] = cap(a, v);
    const edge = smooth((t - 0.56) / 0.44);
    const volume = 1.096 + 0.014 * sin(a * 13 + v * 6) - edge * (0.238 + rear(a) * 0.48);
    const x = u * r * volume * h;
    const zz = (z + c * r * volume * 1.163) * h;
    emit(x, height * v - 4 * (1 - t), zz, a * 0.32 + v * 0.076, v * 0.47, 0, 0.834, [head], 1);
  });

  const count = long ? 107 : bob ? 91 : 88;
  for (let i = 0; i < count; i++) {
    const ang = ((i + rand() * 0.74) / count) * tau;
    const front = cos(ang) > 0.718;
    const strand = i % 4 === 2;
    const start = i % 2 ? 0.006 + 0.017 * rand() : 0.026 + 0.089 * rand();
    const line = hairline(ang);
    const waterfall = long ? smooth((0.802 - cos(ang)) / 0.526) : 0;
    const tail = (gait === "Waddle" ? 0.058 : front ? 0.094 : 0.118) * rand();
    const end = blunt
      ? lerp(line + 0.027 + 0.024 * rand(), 1.23 + 0.261 * rand(), waterfall)
      : line + 0.049 + tail;
    const width = h * (strand ? 0.025 + rand() * 0.027 : 0.091 + rand() * 0.054) * (long ? 1.16 : 1);
    const turn = (blunt ? 0.061 : cropped ? 0.285 : 0.379) * (rand() - 0.51);
    const comb = front && face === 0 ? -0.369 : turn;
    const kick = (rand() - 0.5) * (blunt ? 0.072 : 0.273);
    const tone = (strand ? 0.864 : 0.742) + 0.417 * rand();
    const flow = rand();
    const peak = (strand ? 0.033 : 0.018) * rand();
    const tip = flick * (0.513 + 0.732 * rand());
    const hinge = front ? hairFront : cos(ang) < -0.42 ? hairBack : sin(ang) < 0 ? hairLeft : hairRight;
    sweep(10, long ? 32 : curl > 0.08 ? 27 : 21, ring, (_, u, c, t) => {
      const v = lerp(start, end, t);
      const [r, z0] = cap(ang, v);
      const swerve = curl * sin(t * 7 + ang * 4);
      const a = ang + (t - 0.66) * comb + swerve + kick * t ** 4 + part * (1 - t) ** 2;
      const thick = width * (0.011 + sin(pi * (0.079 + 0.92 * t)) ** (blunt ? 0.47 : 0.67) * (1 - 0.24 * t));
      const rise = sin(pi * t) * (0.082 + peak + 0.268 * curl);
      const volume = 0.947 + 0.166 * smooth(t / 0.316) + rise + tip * t ** 4;
      const trail = waterfall * smooth((v - 0.523) / 0.89);
      const x = sin(a) * (r * volume + 0.126 * trail) * h + u * thick * cos(a);
      const z = (z0 + cos(a) * r * volume * 1.16 - 0.95 * trail) * h - u * thick * sin(a);
      const y = v * height - (cropped ? 12 : blunt ? 6 : 9) * sin(t * pi) - height * peak * sin(t * pi);
      const shade = tone * (0.773 + 0.301 * sin(t * pi) + 0.093 * c);
      const sway = waterfall * smooth((v - 0.65) / 0.45);
      const follow = smooth((t - 0.33) / 0.64) * (blunt ? 0.46 : 0.72);
      const skin = hinge ? [head, hinge, follow, locks, sway] : [head];
      emit(
        x + c * thick * sin(a) * 0.52,
        y,
        z + c * thick * cos(a) * 0.52,
        flow + 0.036 * u,
        t * 0.127,
        0,
        shade,
        skin,
        1,
      );
    });
  }
}
