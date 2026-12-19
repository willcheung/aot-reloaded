import { Vector4 } from "three";
import { smooth, lerp, pi } from "../shared.mjs";
import { fangs } from "./talons.js";

const bump = (x, y, cx, cy, w, h) => Math.exp(-(((x - cx) / w) ** 2 + ((y - cy) / h) ** 2));
const skulls = {
  // atlas radius, eye level, mouth, chin, nose projection and jaw half width
  attack: [266, 274, 517, 684, 0.41, 0.746],
  jaw: [289, 302, 449, 592, 0.26, 0.926],
  beast: [277, 280, 490, 634, 0.44, 0.81],
  female: [181, 209, 350, 437, 0.34, 0.68],
  armored: [176, 188, 338, 437, 0.34, 0.84],
  war: [164, 186, 368, 438, 0.25, 0.85],
  colossal: [153, 153, 325, 435, 0.42, 0.87],
};

// The glow on Attack and Jaw and the blue iris on Female already
// use custom shading. Add a small reflection on each remaining
// painted pupil. Both pupils share the same catchlight offset.
const eyesByAtlas = {
  beast: [1813, 280, 115, 15, 0.047, 0.019, 0.004],
  war: [1111.5, 633, 76.5, 10, 0.023, 0.04, 0.045],
  colossal: [1556, 596, 74, 11, 0.009, 0.02, 0.026],
  armored: [1113, 188, 72, 8, 0.13, 0.057, 0.011],
};
export function iris(id, { width, height }) {
  const [x, y, offset, radius, r, g, b] = eyesByAtlas[id] || [0, 0, 0, 0, 0, 0, 0];
  return {
    eyeRegion: { value: new Vector4(x / width, 1 - y / height, offset / width, radius / width) },
    eyeReflect: { value: new Vector4(r, g, b, height / width) },
  };
}

// Width in head radii, then the centre and corner of the lips relative
// to each portrait's mouth landmark. The grin is especially curved.
const lipsByAtlas = {
  attack: [0.542, 9, -28],
  beast: [0.433, 11, -1],
  colossal: [0.422, 5, 3],
  female: [0.32, 4, 5],
  armored: [0.42, -4, 3],
};

// The two uncovered ears sit just behind the cheek plates. Give the helix
// thickness in profile and fold the inner ridge back over the ear canal.
// Both sides use the clear ear on the right edge of the original painting.
function pinnae({ head, sweep, push, H, ht, front, back, top, plated }) {
  const upper = plated ? 0.452 : 0.405;
  const length = plated ? 0.238 : 0.273;
  for (const s of [-1, 1]) {
    sweep(31, 29, [[0], [1]], (_, u, c, t) => {
      const arc = Math.sin(t * pi) ** 0.57;
      const lateral = u * s * arc;
      const rim = (lateral + 0.054) ** 2 + ((t - 0.46) / 0.49) ** 2;
      const roll = bump(rim, t, 0.628, 0.39, 0.185, 0.46);
      const hollow = bump(lateral, t, -0.137, 0.544, 0.487, 0.196);
      const fold = bump(lateral, t, 0.118, 0.419, 0.21, 0.181);
      const relief = 0.079 * c * arc + smooth(c) * (0.066 * roll - 0.082 * hollow + 0.027 * fold);
      const x = 0.986 + 0.139 * lateral + 0.074 * arc - 0.106 * t + 0.81 * relief;
      const z = 0.009 + 0.199 * t - 0.188 * lateral + 0.58 * relief;
      const shade = 1.178 + smooth(c) * (0.184 * roll - 0.176 * hollow + 0.214 * fold);
      const y = top + ht * (upper + length * t);
      const px =
        (plated ? 1297 : 1740) +
        lateral * (plated ? 10.52 : 11.72) * smooth(c + 0.68) +
        4.3 * smooth(-c) -
        (plated ? 17.78 : 13.61) * t ** 1.6;
      const py = (plated ? 153 : 566) + (plated ? 108 : 117) * t;
      push(s * H * x, y, H * z, front + s * H * 0.81, y, back - s * H * 0.71, y, c, px, py, 1, shade, [head]);
    });
  }
}

export function bossHead({ id, p, table, height, portrait, section, sweep, push }) {
  const { head } = table;
  const { front, back, top, face, head: H } = p;
  const chin = p.joints[0];
  const ht = chin - top;
  const cat = id === "jaw",
    ape = id === "beast",
    plated = id === "armored",
    giant = id === "colossal",
    mask = id === "war",
    updated = p.revised !== undefined;
  const faceData = skulls[id];
  const [fw, eyes, mouth, gy, pr, jaw] = faceData;
  const topH = top + 2;
  const headRows = [
    [topH, 1, 1, -H * 0.13],
    [top + 0.05 * ht, 0.49, 0.63, -0.12],
    [top + 0.14 * ht, 0.79, 0.966, -0.106],
    [top + 0.28 * ht, 0.97, 1.16, -0.066],
    [top + 0.4 * ht, 1, 1.14, 0.02],
    [top + 0.53 * ht, 0.958, 1.085, 0.085],
    [top + 0.61 * ht, 0.941, 0.985, 0.18],
    [top + 0.72 * ht, 0.865, 0.865, 0.275],
    [top + 0.835 * ht, jaw, 0.713, 0.423],
    [top + 0.939 * ht, jaw * 0.66, 0.505, 0.56],
    [chin - 1, 0.274, 0.296, 0.676],
    [chin + 1, 0.04, 0.04, 0.7],
  ].map(([y, w, d, z], i) => [y, i ? w * H : 0.002, i ? d * H : 0.002, i ? z * H : z]);
  const eye = cat ? 0.615 : face === 7 ? 0.49 : 0.53,
    mt = cat ? 0.824 : 0.805;
  const jawLine = lipsByAtlas[id];
  sweep(88, jawLine ? 80 : 74, headRows, ([y, w, d, z], u, c, t) => {
    // Reserve three rings for the interior. At rest they occupy only
    // a few texels along the mouth. The lower lip follows the jaw
    // bone, exposing the shadow under the teeth without stretching them.
    const lipRow = t - 0.8;
    let inside = 0;
    if (jawLine && c > 0 && Math.abs(lipRow) < 0.145) {
      const [width, centre, edge] = jawLine;
      const x = Math.abs((w * u) / H);
      const ratio = Math.min(1, x / width);
      const px = lerp(centre, edge, ratio ** 2);
      const seam = mt + px * (px >= 0 ? (1 - mt) / (gy - mouth) : (mt - eye) / (mouth - eyes));
      inside = smooth((width + 0.044 - x) / 0.122);
      const conform = smooth((0.145 - Math.abs(lipRow)) / 0.09) * smooth(c / 0.68);
      const pinch = Math.min(0.023, Math.abs(lipRow) * 0.92);
      t += conform * (seam - 0.8 - Math.sign(lipRow) * pinch * inside);
      [y, w, d, z] = section(headRows, lerp(topH, chin + 1, t));
    }
    let x = u * w,
      v = z + c * d,
      q = x / H,
      xa = Math.abs(q);
    let ty =
      t < eye
        ? lerp(10, eyes, t / eye)
        : t < mt
          ? lerp(eyes, mouth, (t - eye) / (mt - eye))
          : lerp(mouth, gy, (t - mt) / (1 - mt));
    if (cat) {
      // Let the eye recesses project around the side of the mask. Keep
      // the pupil centres fixed while opening up the space under the brow.
      if (t < eye) ty = t < 0.39 ? lerp(16, 92, t / 0.39) : lerp(92, 302, (t - 0.39) / (eye - 0.39));
      ty += (40 * (xa - 0.37) + 116 * (eye - t)) * bump(xa, t, 0.394, eye, 0.54, 0.083);
    }
    let px = updated ? [400, 1086, 1811][p.revised] + q * fw : ((face % 4) + 0.5) * 443.5 + q * fw,
      py = updated ? ty : Math.floor(face / 4) * 443.5 + ty;
    let sc = Math.max(0, c);
    let nose = pr * 0.78 * bump(q, t, 0, 0.657, 0.176, 0.084) + 0.135 * bump(q, t, 0, 0.561, 0.135, 0.118);
    let brow = 0.085 * bump(xa, t, 0.4, 0.46, 0.367, 0.044);
    let socket = -0.087 * bump(xa, t, 0.388, eye, 0.21, 0.052);
    let cheek = 0.114 * bump(xa, t, 0.53, 0.622, 0.26, 0.06);
    let lips = 0.093 * bump(q, t, 0, mt, 0.47, 0.05) - 0.048 * bump(q, t, 0, mt, 0.45, 0.009);
    let mandible = 0.11 * bump(q, t, 0, 0.93, 0.42, 0.052);
    if (cat || ape) lips += (cat ? 0.054 : 0.139) * bump(q, t, 0, 0.75, 0.75, 0.154);
    if (cat) {
      brow += 0.106 * bump(xa, t, 0.425, 0.626 - 0.17 * xa, 0.487, 0.039);
      cheek += 0.191 * bump(xa, t, 0.597, 0.711 - 0.092 * xa, 0.276, 0.045);
      socket -= 0.062 * bump(xa, t, 0.387, eye + 0.044 - 0.111 * xa, 0.241, 0.047);
      x *= 1 + 0.115 * bump(xa, t, 0.686, 0.61, 0.67, 0.201);
    }
    if (plated) {
      // Faceted cheek plates need a distinct silhouette in profile.
      const plate = 0.118 * bump(xa, t, 0.62, 0.73 - 0.17 * xa, 0.29, 0.036);
      cheek += plate + 0.061 * bump(xa, t, 0.62, 0.834 - 0.173 * xa, 0.25, 0.027);
      brow += 0.082 * bump(xa, t, 0.45, 0.563 - 0.209 * xa, 0.45, 0.051);
    }
    if (giant) {
      cheek += 0.046 * bump(xa, t, 0.54, 0.604, 0.32, 0.084);
      mandible += 0.062 * bump(q, t, 0, 0.941, 0.48, 0.064);
    }
    if (mask) {
      lips = 0.036 * bump(q, t, 0, 0.816, 0.614, 0.139);
      mandible *= 0.29;
      cheek *= 0.68;
    }
    v += sc * H * (nose + brow + socket + cheek + lips + mandible);
    let blend = smooth((c - 0.07) / 0.53) * smooth((t - 0.065) / 0.214);
    if (face === 7 || face === 6) blend *= smooth((t - 0.18) / 0.14);
    if (plated || giant) {
      // Let the outer edge of the painted arch turn around the skull,
      // fading under the ear instead of across the middle of the cheek.
      const temple = smooth((0.78 - c) / 0.29) * smooth((t - 0.163) / 0.137) * smooth((0.989 - t) / 0.112);
      const lower = smooth((t - 0.582) / 0.127);
      const boundary = plated ? 156 : 162;
      const edge = boundary + lower * (10 - 15 * smooth((t - 0.769) / 0.112));
      const corner = bump(c, t, 0.48, eye - 0.027, 0.248, 0.084);
      const side =
        lerp(xa * fw, edge - (plated ? 60 : 79) * c - 6 * lower, temple) + corner * (plated ? 7 : 10);
      const slope = 0.47 - c;
      py += temple * slope * (plated ? -41 : -26);
      px = 443.5 * ((face % 4) + 0.5) + Math.sign(q) * side + temple * 3;
      blend = lerp(blend, smooth((c + 0.085) / 0.161), temple);
      x *=
        1 +
        temple *
          (0.048 * bump(c, t, 0.44, 0.585, 0.209, 0.049) -
            0.031 * bump(c, t, 0.169, 0.601, 0.14, 0.083) -
            0.067 * bump(c, t, 0.339, 0.757, 0.273, 0.093));
    }
    if (cat) blend = smooth((c + 0.06) / 0.44) * smooth((t - 0.29) / 0.122);
    let depth = blend ? portrait(px, py) : height(front + x * 0.93, y);
    v += sc * (depth - 0.4) * (mask ? 1.4 : 3.2);
    if (mask) {
      // Keep the flutes pronounced when the player sees the lower mask edge-on.
      let bars = smooth((t - 0.708) * 28) * smooth((1 - t) * 19) * smooth((c - 0.31) * 5);
      v += bars * 1.4 * (depth - 0.27);
    }
    if (ape) v += H * 0.52;
    // The lower mask flutes end before the temple. Use the crown
    // for the pale shell beyond it instead of stretching the grille.
    const shell = mask ? smooth((0.83 - c) / 0.19) * smooth((c + 0.87) / 0.23) : 0;
    const sampleY = lerp(y, top + ht * (0.17 + 0.29 * t), shell);
    const span = 1 - 0.32 * shell;
    let link = [head],
      shade = 1.01;
    if (cat) {
      const hinge = smooth((c - 0.075) / 0.54);
      let bite = smooth((t - 0.806) * 29);
      link = [head, table.mandible, hinge * bite];
      let interior = smooth((t - 0.788) * 38) * smooth((0.863 - t) * 41) * hinge;
      v -= interior * 35;
      shade *= 1 - interior * 0.995;
      if (interior > 0.28) {
        px = 945 + x * 0.11;
        py = 305;
      }
    } else if (table.jawFlex) {
      const hinge = smooth((c - 0.08) / 0.56);
      const open = lerp(smooth((t - 0.684) / 0.206), smooth((lipRow + 0.017) / 0.034), inside);
      const interior = (1 - smooth((Math.abs(lipRow) - 0.0125) / 0.0125)) * inside;
      v -= H * 0.042 * interior;
      shade *= 1 - 0.962 * interior;
      if (t > 0.674) link = [head, table.jawFlex, open * hinge];
      else {
        const brow = xa > 0.023 ? smooth((xa - 0.023) / 0.16) * smooth((0.84 - xa) / 0.17) : 0;
        const compress = brow * smooth((t - eye + 0.219) / 0.124) * smooth((eye + 0.012 - t) / 0.059);
        link = [head, x < 0 ? table.browLeft : table.browRight, compress * hinge];
      }
    }
    push(
      x,
      y,
      v,
      height.inset(front + x * 0.934 * span, sampleY, front),
      sampleY,
      height.inset(back - x * 0.91 * span, sampleY, back),
      sampleY,
      c,
      px,
      py,
      blend,
      shade,
      link,
    );
  });
  if (cat) fangs({ sweep, push, head, mandible: table.mandible });
  if (plated || giant) pinnae({ head, sweep, push, H, ht, front, back, top, plated });
}
