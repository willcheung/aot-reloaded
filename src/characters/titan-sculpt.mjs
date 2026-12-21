import { smooth } from "../shared.mjs";

// All dimensions are in the front/back sheet's bind coordinates. Keep
// the central collar strip exact: the line and blade solve against it.
const bell = (x, width) => Math.exp(-((x / width) ** 2));

export function sculptTorso(rig, x, y, c, skin, out) {
  const { id, profile: p } = rig;
  const [, neck, shoulder, rib, waist, hip] = p.joints;
  const [S, P, , W, B] = p.body;
  const side = rig.sides[x < 0 ? 0 : 1];
  const a = Math.abs(x);
  const span = a / S;
  const t = (y - shoulder) / (waist - shoulder);
  const pec = (y - shoulder) / (rib - shoulder);
  const strength = id === "armored" ? 0.53 : id === "beast" ? 0.54 : id === "female" ? 0.73 : 1;
  const upper = smooth((y - neck) / (shoulder - neck));
  const center = smooth((a - 0.11 * S) / (0.27 * S));
  const sideWall = bell(span - 0.685 + 0.19 * t, 0.252) * bell(t - 0.55, 0.368);
  let depth = 0,
    width = 0,
    shade = 1;
  if (c > 0) {
    // A shallow fan from the sternal head of each pec into the upper arm.
    const line = pec + 0.52 * span - 0.941 - 0.152 * Math.sin(span * 4.4);
    const fold = bell(line, 0.074) * bell(span - 0.46, 0.324);
    const cap = bell(line + 0.255, 0.29) * bell(span - 0.47, 0.352);
    const clavicle = bell(pec + 0.115 + 0.256 * span, 0.084) * bell(span - 0.41, 0.344);
    const notch = bell(a / P, 0.075) * bell(pec - 0.4, 0.67);
    const serratus = Math.cos(39 * t + span * 15.6 + 0.52 * Math.cos(span * 12)) * sideWall;
    const flank = bell(t - 0.78, 0.346) * bell(span - 0.492, 0.102);
    const row = (y - rib) / (hip - rib);
    const rectus = smooth(row / 0.09) * smooth((0.88 - row) / 0.32) * bell(a / W - 0.255, 0.24);
    const band = Math.cos((row - 0.083 + 0.11 * span * span) * 28);
    depth = 0.034 * clavicle + 0.047 * cap - 0.036 * fold - 0.019 * notch;
    depth += 0.019 * serratus + 0.037 * flank + 0.036 * rectus * (0.95 + band);
    width = 0.025 * sideWall + 0.014 * serratus;
    shade += 0.086 * clavicle - 0.225 * fold - 0.173 * notch + 0.094 * serratus + 0.045 * rectus * band;
  } else {
    const blade = bell(span - 0.57 + 0.34 * t, 0.231) * bell(t - 0.235, 0.31);
    const ridge = bell(t + 0.342 * span - 0.29, 0.068) * center * bell(span - 0.52, 0.319);
    const lat = bell(span - 0.834 + 0.438 * t, 0.174) * bell(t - 0.485, 0.374);
    const channel = bell(span - 0.271 + 0.107 * t, 0.078) * bell(t - 0.681, 0.424);
    const lumbar = bell(a / W - 0.169, 0.121) * bell(t - 1.01, 0.42);
    const iliac = bell((y - hip) / B + 0.17 + 0.38 * (a / B), 0.081) * bell(a / B - 0.553, 0.32);
    depth = 0.049 * blade + 0.032 * ridge + 0.057 * lat - 0.029 * channel + 0.023 * lumbar + 0.025 * iliac;
    width = 0.047 * lat + 0.028 * blade;
    shade += 0.094 * ridge - 0.196 * channel - 0.11 * iliac;
    const safe = smooth((y - neck - 53) / 26) + center;
    depth *= Math.min(1, safe);
    shade = 1 + (shade - 1) * Math.min(1, safe);
  }
  // The thorax expands beneath the shoulder. Cross-fade at the sternum,
  // spine, axilla and the floating ribs so neither side pulls the other.
  const sheet = smooth(Math.abs(c) / 0.58) * upper * smooth((0.78 - t) / 0.36);
  if (sheet * center > 0) {
    skin[3] = c > 0 ? side.pectoral : side.scapula;
    // On Beast the upper ridge is largely mantle. Keep a strip of
    // fixed fascia across the top as the long arm reaches forward.
    const glide = id === "beast" && c < 0 ? 0.36 + 0.64 * smooth((t - 0.08) / 0.43) : 1;
    skin[4] = 0.91 * sheet * center * glide;
  }
  out.x = x * (1 + strength * width * upper);
  out.z = c * P * depth * strength;
  out.shade = 1 + strength * (shade - 1) * Math.abs(c);
}

// Keep the handoff between thigh and shin on the existing joint.
// The long outer sweep sits higher than the teardrop inside the knee.
export function sculptLeg(rig, side, y, u, c, skin, out) {
  const { profile: p, id } = rig;
  const [, , , , , hip, , , , knee, ankle] = p.joints;
  const v = (y - hip) / (knee - hip);
  const lower = (y - knee) / (ankle - knee);
  const along = side.s * u;
  const front = smooth(c);
  const back = smooth(-c);
  const strength = id === "beast" ? 0.46 : id === "female" ? 0.85 : id === "colossal" ? 1.24 : 1;
  const lateral = bell(v - 0.49, 0.303) * bell(along - 0.644, 0.52);
  const medial = bell(v - 0.795, 0.137) * bell(along + 0.529, 0.44);
  const tendon = bell(v - 0.664, 0.218) * bell(along + 0.503 - 0.69 * v, 0.146);
  const kneeCap = bell(v - 0.982 - 0.031 * along, 0.104) * bell(along, 0.692);
  const shin = bell(lower - 0.4, 0.342) * bell(along + 0.255 - 0.457 * lower, 0.173);
  // Two long sweeps separate toward the knee, leaving a shallow
  // channel between the medial and lateral tendons.
  const ham = side.hamstring
    ? bell(v - 0.51, 0.39) *
      (0.68 * bell(along - 0.19 - 0.39 * v, 0.325) + 0.54 * bell(along + 0.17 + 0.32 * v, 0.31))
    : bell(v - 0.548, 0.336) * (bell(along - 0.48, 0.37) + 0.83 * bell(along + 0.422, 0.36));
  const hollow = bell(v - 0.942, 0.143) * bell(along, 0.359);
  const calf = bell(lower - 0.334 - along * 0.098, 0.174) * bell(Math.abs(along) - 0.371, 0.312);
  const arch = bell(lower - 0.792, 0.188) * bell(along, 0.184);
  out.shape =
    1 +
    strength *
      (0.061 * lateral +
        0.064 * medial +
        front * (0.075 * kneeCap + 0.067 * shin - 0.012 * tendon) +
        back * (0.091 * ham + 0.071 * calf - 0.085 * hollow + 0.068 * arch));
  out.shade =
    1 +
    strength *
      (front * (0.064 * kneeCap + 0.092 * shin - 0.092 * tendon) +
        back * (0.062 * ham - 0.182 * hollow + 0.082 * calf));
  const cap = Math.abs(y - knee) / (p.leg[3] * 1.31);
  if (cap < 1 && c > -0.49) {
    skin[5] = side.patella;
    skin[6] = 0.78 * smooth(1 - cap) * smooth((c + 0.49) / 1.077);
  }
  if (v > 0.11 && v < 0.87) {
    const posterior = side.hamstring && c < -0.48;
    const muscle = posterior ? side.hamstring : side.quad;
    const around = posterior ? smooth((-c - 0.48) / 0.475) : smooth((c + 0.48) / 0.85);
    const tension = smooth((v - 0.11) / 0.238) * smooth((0.87 - v) / 0.272) * around;
    if (skin[3] === side.thigh) {
      const share = skin[4];
      skin[5] = muscle;
      skin[6] = tension * share;
      skin[4] = ((1 - tension) * share) / (1 - skin[6]);
    } else {
      skin[3] = muscle;
      skin[4] = tension;
    }
  }
}
