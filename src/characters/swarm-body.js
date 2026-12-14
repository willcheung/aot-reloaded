import { lerp, pi, tau, smooth } from "../shared.mjs";

const { sin, cos, exp, abs } = Math;
const bump = (x, y, x0, y0, w, h) => exp(-(((x - x0) / w) ** 2 + ((y - y0) / h) ** 2));
const circle = (n, fn) => Array.from({ length: n }, (_, i) => fn((i * tau) / n, i));

// Build one continuous skin from the collar to the wrists and ankles. Each
// opening below the collar becomes an arm loop. The last trunk ring splits
// into two legs sharing a short, curved saddle. No separate socket meshes.
export function swarmBody({ p, table, sides, chain, section, indices, emit }) {
  const [chin, neck, shoulder, rib, waist, hip, seat, elbow, wrist, knee, ankle] = p.joints;
  const [S, P, R, W, B, N] = p.body,
    [U, A, E, L, F, Q, D, G] = p.arm,
    [J, K, Y, M, C, X, Z, O] = p.leg;
  const { hips, spine, chest, neck: throat } = table;
  const vertices = [],
    triangles = [];
  function point(x, y, z, shade, bones) {
    const i = vertices.length;
    vertices.push({ x, y, z, shade, bones, edges: [] });
    return i;
  }
  function link(i, j) {
    vertices[i].edges.push(j);
    vertices[j].edges.push(i);
  }
  function stitch(a, b, s = 1, cut = false) {
    const n = a.length;
    for (let i = 0; i < n; i++) {
      if (cut && ((i >= 5 && i < 11) || (i >= 21 && i < 27))) continue;
      const j = (i + 1) % n;
      if (s > 0) triangles.push(a[i], b[i], b[j], a[i], b[j], a[j]);
      else triangles.push(a[i], b[j], b[i], a[i], a[j], b[j]);
      link(a[i], b[i]);
      link(a[j], b[j]);
      link(b[i], b[j]);
      link(a[i], a[j]);
    }
  }
  const shoulderTop = Math.max(neck + 6, shoulder - 1.14 * A),
    pit = shoulder + 1.32 * A;
  const pec = lerp(shoulder, rib, 0.55);
  const split = hip + (seat - hip) * 0.09;
  const ribline = Math.max(pit + 1, rib + 8);
  const torso = [
    [chin - N * 1.34, N * 0.76, N * 0.84, -5],
    [chin - N * 0.42, N * 0.942, N * 0.99, -2],
    [neck, N * 1.047, N * 1.09, -2],
    [shoulderTop, 0.73 * S, 0.45 * P, 0],
    [shoulder, 0.962 * S, 0.597 * P, 0],
    [pec, P, 0.626 * P, 0],
    [ribline, R, 0.631 * R, 0],
    [lerp(ribline, waist, 0.48), lerp(R, W, 0.65), lerp(R * 0.64, W * 0.677, 0.55), 1],
    [waist, W, 0.69 * W, 1],
    [lerp(waist, hip, 0.49), lerp(W, B, 0.5), lerp(0.7 * W, 0.706 * B, 0.44), 1],
    [split, B, 0.691 * B, -2],
  ];
  const spinePath = [
    [throat],
    [chest, neck, N * 0.8],
    [spine, rib + 18, (waist - rib) * 0.58],
    [hips, waist, (hip - waist) * 0.57],
  ];
  const middle = lerp(rib, hip, 0.574);
  function trunk(y, cut = false) {
    const [, radius, depth, z] = section(torso, y);
    return circle(32, (a, j) => {
      if (cut && ((j > 5 && j < 11) || (j > 21 && j < 27))) return null;
      const u = sin(a),
        c = cos(a),
        x = radius * u,
        s = abs(x);
      let height = z + c * depth,
        light = 1;
      const belowJaw = bump(x, y, 0, chin, N * 1.91, N * 0.91);
      const weights = chain(y, spinePath);
      light -= 0.43 * belowJaw;
      if (c > 0) {
        const breast = bump(s, y, P * 0.498, pec, P * 0.44, (rib - shoulder) * 0.444);
        const crease = bump(
          s,
          y,
          P * 0.458,
          pec + 0.338 * (rib - shoulder) - 0.19 * abs(s - P * 0.47),
          P * 0.421,
          10,
        );
        const hollow = bump(s, y, 0, pec, 10, rib - shoulder);
        const collar = bump(s, y, N * 0.82, shoulder - 9 - s * 0.063, N * 0.91, 8);
        const hollowNeck = bump(s, y, N * 0.48, shoulder - 20, N * 0.41, 19);
        const belly = bump(x, y, 0, middle, W * 0.98, (hip - rib) * 0.55);
        if (table.belly && y > rib && y < hip) {
          // Taper the extra influence to zero at the ribs and hip seam.
          weights[3] = table.belly;
          weights[4] = c * belly * smooth((y - rib) / 58) * smooth((hip - y) / 78);
        }
        const navel = bump(x, y, 0, middle + 16, 7, 5.3);
        const oblique = bump(s, y, W * 0.79, rib + 38, W * 0.222, 47);
        const tendon = bump(
          s,
          y,
          N * (0.93 - 0.57 * smooth((y - neck) / (shoulder - neck))),
          neck + 9,
          N * 0.16,
          shoulder - neck + 10,
        );
        const lean = p.gait === "Pout" || p.gait === "Bank" || p.gait === "Scuttle";
        const center = bump(x, y, 0, rib + 29, 0.059 * W, (hip - rib) * 0.34);
        const ribArc = bump(s, y, W * 0.523, rib + 8 + 0.46 * s, 0.47 * W, 11);
        height +=
          c *
          (16 * breast -
            4 * crease -
            6 * hollow +
            7 * collar -
            5 * hollowNeck +
            p.belly * belly -
            5 * navel +
            4 * oblique +
            4 * tendon -
            (lean ? 4 : 1) * center);
        light *=
          1 -
          c *
            (0.36 * crease +
              0.14 * hollow +
              0.27 * hollowNeck +
              0.51 * navel +
              0.16 * oblique +
              (lean ? 0.15 : 0.044) * center +
              0.113 * ribArc -
              0.082 * collar -
              0.07 * tendon);
        light *= 1 - 0.17 * smooth((y - middle) / (hip - middle)) * smooth((hip + 33 - y) / 51);
      } else {
        const back = bump(s, y, 0.52 * S, pec, 0.429 * P, 66);
        const line = bump(s, y, 0, rib, 11, hip - pec);
        height += c * (8 * back - 7 * line);
        light *= 1 - 0.12 * line;
      }
      return point(x, y, height, light, weights);
    });
  }
  const top = torso[0][0];
  let band = trunk(top);
  const collar = [];
  function row(y, cut = false, inside = false) {
    const next = trunk(y, inside);
    stitch(band, next, 1, cut);
    band = next;
  }
  for (let j = 1; j <= 8; j++) row(lerp(top, shoulderTop, j / 8));
  collar.push(band);
  for (let j = 1; j <= 6; j++) {
    row(lerp(shoulderTop, pit, j / 6), true, j < 6);
    collar.push(band);
  }
  for (let j = 1; j <= 31; j++) row(lerp(pit, split, j / 31));
  const seam = circle(7, (_, j) => {
    const t = ((j + 1) * pi) / 8;
    return point(0, split + 0.694 * (seat - split) * sin(t), -2 - B * 0.69 * cos(t), 0.889 - 0.173 * sin(t), [
      hips,
    ]);
  });
  for (const { s, arm, fore, hand, thigh, shin, foot } of sides) {
    // Trace each shoulder clockwise from its front midpoint. Reuse every
    // boundary vertex so a raised hand never opens a crack under the arm.
    const at = (row, col) => collar[row][s === 1 ? col : 32 - col];
    let sleeve = [];
    for (let i = 3; i > 0; i--) sleeve.push(at(i, 5));
    for (let j = 5; j < 11; j++) sleeve.push(at(0, j));
    for (let i = 0; i < 6; i++) sleeve.push(at(i, 11));
    for (let j = 11; j > 5; j--) sleeve.push(at(6, j));
    for (let i = 6; i > 3; i--) sleeve.push(at(i, 5));
    for (const [offset, y, rx, ry, rz, weight] of [
      [-0.095, 0.068, 0.338, 1.153, 1.133, 0.27],
      [0.237, 0.289, 0.65, 1.207, 1.177, 0.565],
      [0.425, 0.681, 0.801, 0.919, 1.036, 0.844],
    ]) {
      const next = circle(24, (a) => {
        const u = sin(a),
          c = cos(a);
        return point(
          s * (U + A * (offset + rx * u)),
          shoulder + A * (y - ry * u),
          c * A * rz,
          1 - 0.264 * smooth((-u - 0.16) / 0.74),
          [chest, arm, weight],
        );
      });
      stitch(sleeve, next, s);
      sleeve = next;
    }
    const armPath = [[arm], [fore, elbow, L * 1.42], [hand, wrist, G * 0.93]];
    const start = shoulder + 1.266 * A;
    const sections = [
      [start, lerp(U, E, (start - shoulder) / (elbow - shoulder)), A * 0.82, A * 0.91, 0],
      [lerp(start, elbow, 0.436), lerp(U, E, 0.689), A * 0.801, A * 0.944, 1],
      [elbow - 0.57 * L, E - 0.17 * L, L * 1.103, L * 1.165, -2],
      [elbow, E, L, L * 1.112, -3],
      [lerp(elbow, wrist, 0.175), lerp(E, F, 0.59), Q * 0.957, Q * 1.034, 1],
      [lerp(elbow, wrist, 0.346), F, Q, Q * 1.117, 2],
      [lerp(elbow, wrist, 0.71), lerp(F, D, 0.611), lerp(Q, G, 0.659), lerp(Q, G, 0.566), 4],
      [wrist, D, G, G * 1.147, 5],
      [wrist + 0.39 * G, D, 0.869 * G, 0.945 * G, 6],
    ];
    for (let k = 0; k <= 21; k++) {
      const y = lerp(start, sections.at(-1)[0], k / 21);
      const [, x, w, d, z] = section(sections, y);
      const next = circle(24, (a) => {
        const u = sin(a),
          c = cos(a);
        const crease = bump(y, c, elbow, 0.95, L * 0.23, 0.565);
        const dy = -u * A * 0.452 * (1 - smooth(k / 4));
        return point(
          s * (x + u * w),
          y + dy,
          z + c * (d - 1.98 * crease),
          0.998 - 0.185 * crease,
          chain(y + dy, armPath),
        );
      });
      stitch(sleeve, next, s);
      sleeve = next;
    }
    const rim = circle(17, (_, i) => band[(s * i + 32) % 32]).concat(seam);
    let thighRing = rim;
    const h = knee - hip;
    const cross = hip + 0.467 * h;
    const legs = [
      [cross, lerp(J, Y, 0.424), K * 0.967, K * 1.054, 0],
      [hip + 0.627 * h, lerp(J, Y, 0.64), K * 0.844, K * 1.013, 3],
      [knee - M * 0.965, Y - M * 0.126, M * 1.068, M * 1.186, 5],
      [knee, Y, M, M * 1.133, 6],
      [knee + M * 0.704, Y + 1, M * 0.942, M * 1.034, 4],
      [lerp(knee, ankle, 0.32), C, X, X * 1.131, -4],
      [lerp(knee, ankle, 0.465), C + 1, X * 0.951, X * 1.07, -6],
      [lerp(knee, ankle, 0.674), lerp(C, Z, 0.51), lerp(O, X, 0.513), lerp(O, X, 0.565), -5],
      [ankle - O * 0.77, Z, O * 0.98, O * 1.1, -2],
      [ankle, Z, O * 1.071, O * 1.208, 0],
      [ankle + O * 0.614, Z, O * 0.893, O * 1.008, 1],
    ];
    const legPath = [[thigh], [shin, knee, M * 1.255], [foot, ankle, O * 1.17]];
    const legRing = (y, weight = 1) => {
      const [, cx, w, d, z] = section(legs, y);
      return circle(24, (a, i) => {
        const ang = a - pi / 6,
          u = sin(ang),
          c = cos(ang);
        const ridge = bump(u, y, 0.094, knee, 0.683, 0.837 * M);
        let x = cx + u * w,
          height = y,
          depth = z + c * d + Math.max(c, 0) * ridge * 5;
        let shade = 0.995 - 0.128 * bump(u, y, 0.071, knee + 0.64 * M, 0.89, 0.43 * M);
        let bone = chain(y, legPath);
        if (weight < 1) {
          const pt = vertices[rim[i]];
          x = lerp(s * pt.x, x, weight) + K * 0.174 * weight * (1 - weight);
          height = lerp(pt.y, y, weight);
          depth = lerp(pt.z, depth, weight) + c * K * 0.287 * weight * (1 - weight);
          shade = lerp(pt.shade, shade, weight);
          bone = [hips, thigh, smooth(weight * 1.31)];
        }
        return point(s * x, height, depth, shade, bone);
      });
    };
    for (let k = 1; k < 5; k++) {
      const next = legRing(cross, k / 5);
      stitch(thighRing, next, s);
      thighRing = next;
    }
    for (let k = 0; k <= 27; k++) {
      const next = legRing(lerp(cross, legs.at(-1)[0], k / 27));
      stitch(thighRing, next, s);
      thighRing = next;
    }
  }
  // Relax the changes in ring direction at the four junctions.
  for (let pass = 0; pass < 3; pass++) {
    for (const v of vertices) {
      let dx = 0,
        dy = 0,
        dz = 0;
      for (const j of v.edges) {
        const b = vertices[j];
        dx += b.x - v.x;
        dy += b.y - v.y;
        dz += b.z - v.z;
      }
      const k =
        ((v.y >= shoulderTop - 3 && v.y <= pit + A) || (v.y >= split - 9 && v.y <= hip + (seat - hip) * 0.966)
          ? 0.46
          : 0.13) / v.edges.length;
      v.x1 = v.x + dx * k;
      v.y1 = v.y + dy * k;
      v.z1 = v.z + dz * k;
    }
    for (const v of vertices) {
      v.x = v.x1;
      v.y = v.y1;
      v.z = v.z1;
    }
  }
  const startIndex = emit(vertices[0]);
  for (let i = 1; i < vertices.length; i++) emit(vertices[i]);
  for (const i of triangles) indices.push(startIndex + i);
}
