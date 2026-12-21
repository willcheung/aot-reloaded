import { lerp, smooth, tau } from "../shared.mjs";

// Cap a terminal ring inside the head, under the palm or beneath the sole.
// Use the actual perimeter so animated normals and weights stay shared.
export function capRing(indices, start, count, atStart = false) {
  for (let j = 1; j < count - 1; j++) {
    const a = start + j;
    if (atStart) indices.push(start, a, a + 1);
    else indices.push(start, a + 1, a);
  }
}

// The collar sampler uses the 72 x 98 trunk lattice. Leave its midline
// unchanged and open an 18 x 18 patch on each side. The four edges are
// the neck, the front fold of the pec, the armpit and the scapula.
export function loftTrunk(p, body, section, paint, indices, hips, bodyPoint) {
  const shoulder = p.joints[2];
  const start = body[0][0];
  const delta = (body.at(-1)[0] - start) / 98;
  const top = Math.round((shoulder - p.arm[1] - start) / delta);
  const collar = { opening: [], rise: [] };
  const [, , , , , hip, seat] = p.joints;
  // Start the leg surface above the hip socket. A rim below the
  // socket pins a strip of the raised thigh to the abdomen, forcing a
  // second crest ahead of the hip crease. Keep the fur seam on Beast.
  const rim = p.map === "beast" ? hip + 0.057 * (seat - hip) : hip - 0.52 * p.leg[1];
  const split = Math.round((rim - start) / delta);
  let previous;
  for (let i = 0; i <= split; i++) {
    const row = section(body, start + delta * i);
    const band = [];
    for (let j = 0; j < 72; j++) {
      const side = Math.abs((j % 36) - 18);
      if (i > top && i < top + 18 && side < 9) continue;
      const angle = (j * tau) / 72;
      band[j] = paint(row, Math.sin(angle), Math.cos(angle));
    }
    if (!i) capRing(indices, band[0], 72, true);
    if (i) {
      for (let j = 0; j < 72; j++) {
        const k = (j + 1) % 72;
        if (previous[j] == null || previous[k] == null || band[j] == null || band[k] == null) continue;
        indices.push(previous[j], band[j], band[k], previous[j], band[k], previous[k]);
      }
    }
    if (i >= top && i <= top + 18) collar.opening.push(band);
    if (i >= top - 4 && i <= top) collar.rise.push(band);
    previous = band;
  }
  // The two legs share one short saddle. Its ends are the front and
  // back centers of the last trunk ring. Its sides become the inner thighs.
  const belt = start + delta * split;
  const [, , radius, center] = section(body, belt);
  const seam = [];
  for (let i = 1; i < 12; i++) {
    const a = (i * Math.PI) / 12;
    const c = -Math.cos(a);
    const y = belt + (seat - belt) * 0.874 * Math.sin(a);
    seam.push(bodyPoint(0, y, center + radius * c, c, [hips], 0.916 - 0.22 * Math.sin(a), 0, y, 0.56));
  }
  return { collar, belt, pelvis: previous, seam };
}

function boundary(collar, s) {
  const loop = [];
  const at = (row, col) => collar[row][s > 0 ? col : 72 - col];
  for (let i = 9; i > 0; i--) loop.push(at(i, 9));
  for (let i = 9; i < 27; i++) loop.push(at(0, i));
  for (let i = 0; i < 18; i++) loop.push(at(i, 27));
  for (let i = 27; i > 9; i--) loop.push(at(18, i));
  for (let i = 18; i > 9; i--) loop.push(at(i, 9));
  if (s < 0) loop.push(...loop.splice(1).reverse());
  return loop;
}

// Sections tilt progressively from a vertical opening to a horizontal
// upper arm. Leave the outer head round and turn under the inner fold.
// Each row is [center x, radius x, top, bottom, depth, twist fraction].
const wrap = [
  [-0.283, 0.219, -1.056, 1.024, 1.031, 0.053],
  [-0.143, 0.292, -1.131, 0.969, 1.112, 0.149],
  [0.042, 0.396, -1.144, 0.965, 1.166, 0.264],
  [0.222, 0.528, -1.026, 1.016, 1.209, 0.375],
  [0.355, 0.681, -0.824, 1.064, 1.221, 0.482],
  [0.422, 0.832, -0.521, 1.131, 1.185, 0.581],
  [0.439, 0.923, -0.152, 1.197, 1.129, 0.675],
  [0.456, 0.965, 0.256, 1.256, 1.074, 0.774],
  [0.476, 0.954, 0.637, 1.336, 1.041, 0.862],
  [0.492, 0.927, 1.042, 1.401, 1.015, 0.944],
];

function bind(side, chest, c, t) {
  const { deltoid, upperTwist, arm, pectoral, scapula } = side;
  if (t < 0.432) {
    // The anterior and posterior folds converge along the axilla.
    const origin = c > 0 ? pectoral : scapula;
    const share = t / 0.432;
    return [chest, origin, smooth(Math.abs(c) / 0.82) * 0.81, deltoid, share];
  }
  if (t < 0.731) return [deltoid, upperTwist, (t - 0.432) / 0.299];
  return [upperTwist, arm, (t - 0.731) / 0.269];
}

// Reuse both edges of the skin. The bridge, arm and trunk share the same
// vertex indices, normals, atlas coordinates and skin weights at the join.
export function joinShoulder({ p, id, side, chest, collar, index, paint, surface, armRing, buffers }) {
  const { s } = side;
  const [U, A, E] = p.arm;
  const shoulder = p.joints[2],
    length = p.joints[7] - shoulder;
  const lateral = (E - U) / length;
  const upper = id === "attack" ? 1.128 : id === "armored" ? 1.052 : id === "female" ? 0.987 : 1.024;
  const rings = [boundary(collar.opening, s)];
  const circle = (n, fn) =>
    Array.from({ length: n }, (_, j) => fn(Math.sin((j * tau) / n), Math.cos((j * tau) / n)));
  for (const [center, radius, top, pit, depth, t] of wrap) {
    const n = t < 0.432 ? 72 : 36;
    rings.push(
      circle(n, (u, c) => {
        const outer = s * u;
        const pull = smooth((t - 0.55) / 0.45);
        const v = lerp(pit, top, 0.5 + 0.5 * outer);
        const cap = smooth(outer + 0.143) * Math.sin(Math.PI * t);
        const y = shoulder + A * (v - 0.102 * cap);
        const form = surface(y, outer, c, outer);
        const slope = lerp(center, lateral * v, pull);
        const sideWidth = lerp(1, upper, smooth(outer + 0.41));
        const plate = id === "armored" ? form.shape : 1;
        const shape = lerp(1, plate, 0.79 * smooth((t - 0.098) / 0.31));
        const x = s * (U + A * (slope + radius * outer * sideWidth * shape));
        const tendon = Math.exp(-(((v - 0.13 - 0.36 * outer) / 0.212) ** 2)) * smooth(outer + 0.13);
        const z = A * c * depth * shape * (1 + 0.05 * tendon + 0.083 * cap) + 3.3 * pull;
        const axilla = smooth((-outer - 0.32) / 0.68);
        const shadow = (1 - 0.279 * axilla + 0.031 * tendon) * lerp(1, form.shade, 0.79 * smooth(t / 0.438));
        // Project the fold back to the painted cap before handing off to
        // the figure-space arm projection. Never sample beyond the outline.
        const width = id === "colossal" || id === "attack" ? 0.705 : 0.845;
        const tx = s * (U + A * (slope + radius * outer * width + 0.68 * form.uv));
        const ty = y + A * (0.228 * smooth((0.46 - v) / 1.41) + 0.62 * form.shear);
        return paint(x, y, z, c, bind(side, chest, c, t), shadow, tx, ty, 1.29, 0, s * U);
      }),
    );
  }
  rings.push(circle(36, armRing));
  // The trapezius slopes into the deltoid. Fair across the top edge
  // as well as along it so a raised arm cannot expose a sharp notch.
  // Keep the hard lip of an armor plate and the nape out of this pass.
  const crest = [];
  if (id !== "armored") {
    const rise = collar.rise;
    const mid = s === 1 ? 18 : 54;
    for (let k = 1; k < rise.length; k++) {
      for (let j = mid - 7; j <= mid + 7; j++) {
        const band = rise[k];
        const down = k + 1 === rise.length ? rings[1][j] : rise[k + 1][j];
        crest.push([band[j], rise[k - 1][j], down, down, band[j - 1], band[j + 1]]);
      }
    }
  }
  connect(rings, index, buffers, crest);
}

function connect(rings, index, buffers, crest = []) {
  for (let i = 1; i < rings.length; i++) {
    const a = rings[i - 1],
      b = rings[i];
    for (let j = 0; j < b.length; j++) {
      const k = (j + 1) % b.length;
      if (a.length === b.length) index.push(a[j], b[j], b[k], a[j], b[k], a[k]);
      else index.push(a[2 * j], b[j], a[2 * j + 1], a[2 * j + 1], b[j], b[k], a[2 * j + 1], b[k], a[2 * k]);
    }
  }
  relax(rings, buffers, crest);
}

// Fair the turning rings and both texture sheets. Extra vertices at
// the collar only move in space. Their painted coordinates stay fixed.
function relax(rings, buffers, crest) {
  const pins = [];
  for (let k = 1; k < rings.length - 1; k++) {
    const prev = rings[k - 1],
      band = rings[k],
      next = rings[k + 1];
    const n = band.length;
    for (let j = 0; j < n; j++) {
      const up = prev[Math.floor((j * prev.length) / n)];
      const down = next[Math.floor((j * next.length) / n)];
      const other = next[Math.ceil((j * next.length) / n) % next.length];
      pins.push([band[j], up, down, other, band[(j + n - 1) % n], band[(j + 1) % n]]);
    }
  }
  const fixed = pins.length;
  pins.push(...crest);
  const tmp = new Float32Array(pins.length);
  for (const [data, stride] of buffers) {
    const n = data === buffers[0][0] ? pins.length : fixed;
    for (let d = 0; d < stride; d++) {
      for (let pass = 0; pass < 5; pass++) {
        for (let i = 0; i < n; i++) {
          const [v, a, b, c, l, r] = pins[i];
          const mid =
            0.32 * data[stride * a + d] +
            0.16 * (data[stride * b + d] + data[stride * c + d]) +
            0.18 * (data[stride * l + d] + data[stride * r + d]);
          tmp[i] = lerp(data[stride * v + d], mid, 0.56);
        }
        for (let i = 0; i < n; i++) data[pins[i][0] * stride + d] = tmp[i];
      }
    }
  }
}

// The half circumference of the belt has 36 segments. The shared
// saddle contributes another 12, giving a 48-point loop for each leg.
// Carry the upper thigh through a half-angle hip joint before giving
// full weight to the femur. This avoids a cut line across a lifted leg.
export function joinHip({ p, scale, side, hips, sockets, section, legs, paint, index, buffers }) {
  const { belt, pelvis, seam } = sockets;
  const { s, thigh, hipFold } = side;
  const [, , , , , hip, seat, , , knee] = p.joints;
  const radius = p.leg[1];
  const edge = Array.from({ length: 37 }, (_, i) => pelvis[(72 + s * i) % 72]).concat(seam);
  const rim = Array.from({ length: 48 }, (_, i) => edge[(54 + s * i) % 48]);
  const rings = [rim];
  const end = Math.max(seat + 0.17 * (knee - hip), hip + 0.7 * (knee - hip));
  const [positions] = buffers[0];
  const rows = 17;
  for (let row = 1; row <= rows; row++) {
    const t = row / rows;
    const profile = section(legs, lerp(belt, end, t));
    const loop = [];
    for (let i = 0; i < 48; i++) {
      const a = (i * tau) / 48;
      const u = Math.sin(a),
        c = Math.cos(a);
      const curve = 4 * t * (1 - t);
      const outer = s * u;
      // Gluteus wraps around the trochanter. The inner fold stays
      // close to the pelvis until the femur has room to swing.
      const inside = smooth((-outer - 0.23) / 0.71);
      // The inner arcs start much closer to the knee. Carry their
      // share of the turn more evenly down the adductors so a folded
      // leg cannot concentrate the whole bend in a few short edges.
      const wrap = smooth(t + curve * (0.1 + 0.032 * c + 0.014 * outer - 0.14 * inside));
      const rear = smooth((-c - 0.19) / 0.68);
      // The back of the leg clears the seat earlier than the inner
      // thigh. Keeping it on the pelvis bends the femur into a bow.
      const outside = smooth((outer + 0.61) / 0.98);
      const carry = side.hamstring ? outside * smooth((t - 0.12) / 0.54) : 0;
      const foldWeight = lerp(wrap, t, lerp(0.31, side.hamstring ? 0.92 : 0.685, inside));
      // Let the front sweep follow the femur up to the hip crease.
      // Delaying that rotation leaves a ridge halfway up a raised thigh.
      // Keep this extra rotation away from the inner adductor fold.
      const front = side.hamstring ? smooth(c) * smooth(1 + outer / 0.56) : 0;
      const sweep = (0.38 - 0.13 * t) * smooth((t + 0.05) / 0.55);
      const amount = lerp(foldWeight, 1, (0.62 - 0.1 * c) * carry + front * sweep);
      // Quadratic weights keep the surface tangent continuous when the
      // fold swings through its halfway angle. Let the muscle layer
      // share only the weight that has already reached the thigh.
      const fold = (2 * amount) / (1 + amount);
      const bind = row === rows ? null : [hips, hipFold, fold, thigh, amount ** 2];
      const v = paint(profile, u, c, bind);
      loop.push(v);
      const blend = t + 0.178 * curve;
      for (const [data, n] of buffers)
        for (let d = 0; d < n; d++) {
          const j = v * n + d;
          data[j] = lerp(data[rim[i] * n + d], data[j], blend);
        }
      const k = v * 3;
      // Positions are in rig units. Use the same scale as the thigh.
      const crest = smooth((outer + 0.32) / 1.07);
      const flare = (side.hamstring ? 0.148 : 0.105) * crest * curve * (1.21 - 0.72 * t);
      positions[k] += scale * s * radius * (flare + 0.045 * curve);
      // The inside of the loop starts lower than the crest. Space
      // every strip from its own rim vertex to the same thigh section.
      const drop = t + (side.hamstring ? 0.025 : 0.045) * curve * inside;
      positions[k + 1] = lerp(positions[rim[i] * 3 + 1], scale * (p.bottom - end), drop);
      const seatDepth = side.hamstring ? 0.16 - 0.19 * smooth((t - 0.16) / 0.51) : 0.142;
      positions[k + 2] -= scale * radius * curve * (seatDepth * rear + 0.023);
    }
    rings.push(loop);
  }
  connect(rings, index, buffers);
  return end;
}
