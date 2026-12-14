// Run the same seeded placement stream for the render batches and the
// collision grid. No WebGL, texture loads or per-frame mesh traversal.
import { V, random, tau } from "../shared.mjs";
import { glade } from "./woodland.mjs";
const { sin, cos } = Math;
export const rings = [
  [-2, 1.55],
  [0.22, 1.49],
  [1.32, 1.28],
  [3.61, 1.066],
  [7.4, 1.02],
  [15, 1],
  [26, 0.983],
  [37, 0.964],
  [49, 0.926],
  [61, 0.852],
  [74, 0.77],
  [98, 0.54],
  [116, 0.318],
];

export function scatterForest(layout, { bough = () => {}, trunk = () => {}, branch, boulder }) {
  const { ground, routeDistance, trunks } = layout;
  const rnd = random(42222);
  function rock(x, z, r) {
    const y = ground(x, z) - 0.21 * r,
      a = tau * rnd(),
      h = r * (0.56 + rnd() * 0.54);
    const sx = 0.75 + 0.73 * rnd(),
      sz = 0.82 + 0.33 * rnd();
    boulder(x, y, z, r, a, h, sx, sz);
  }
  for (const tree of trunks) {
    const { x, y, z, radius: r, phase } = tree;
    trunk(tree, 0.59 + 0.53 * rnd(), rnd() * 2);
    for (let i = 0; i < 4; i++) {
      const a = i * 1.57 + phase;
      const len = r * (1.56 + rnd() * 0.55);
      const q = x + len * sin(a),
        w = z + len * cos(a);
      branch(new V(x, y + r * 1.7, z), new V(q, ground(q, w) - 0.27, w), r * 0.472);
      if (i % 2) rock(q, w, 0.71 + rnd() * 1.38);
      for (let j = 0; j < 2; j++) {
        const dx = q + 2 * rnd() - 1,
          dz = w + 2 * rnd() - 1;
        bough(dx, ground(dx, dz) - 0.11, dz, 2.46, 1.58, a + j * 1.71, 0.18, 2, 0.69 + rnd() * 0.62);
      }
    }
    for (let j = 0; j < 5; j++) {
      const a = (tau * j) / 5 + phase,
        y0 = 41 + rnd() * 18 + 3.44 * j,
        span = 7 + 5 * rnd();
      const q = x + span * cos(a),
        w = z + span * sin(a);
      branch(new V(x, y0, z), new V(q, y0 + 5, w), r * 0.29);
      for (let k = 0; k < 3; k++)
        bough(
          q,
          y0 + 4,
          w,
          10 + rnd() * 8,
          9 + rnd() * 5,
          a + k * 1.77,
          1.49 - 0.59 * rnd(),
          rnd() > 0.82 ? 1 : 0,
          0.62 + rnd() * 0.59,
        );
    }
    // Lower sprays hang towards the track without obstructing a gate.
    if (routeDistance(x, z) > (layout === glade ? 19 : 13) && r > 1.51) {
      for (let j = 0; j < 3; j++) {
        // The oldest branches on the far side of the first clearing bend
        // away from the trail. Keep the vertical sightline clear at spawn.
        const a = layout === glade && Math.hypot(x, z) < 12 ? Math.PI + (rnd() - 0.5) * 2.8 : rnd() * tau,
          d = r + 5;
        const v = 9 + rnd() * 23,
          xx = x + d * sin(a),
          zz = z + d * cos(a);
        branch(new V(x, v, z), new V(xx, v + 3, zz), 0.56);
        for (let k = 0; k < 6; k++)
          bough(
            xx,
            v + 2.9,
            zz,
            6 + 4 * rnd(),
            5 + 3 * rnd(),
            a + k * 1.83,
            0.79 + 0.94 * rnd(),
            +(k === 1 || k === 5),
            0.72 + rnd() * 0.59,
          );
      }
    }
  }
  for (let i = 0; i < 21000; i++) {
    const x = 340 * rnd() - 170,
      z = 340 * rnd() - 170;
    const d = routeDistance(x, z);
    if (d < 2.8 || (d > 22 && rnd() > 0.18)) continue;
    const scale = 0.24 + rnd() ** 2 * (d < 4 ? 0.37 : layout === glade && d < 14 ? 0.68 : 1.34);
    const tile = rnd() > 0.3 ? 3 : 2;
    for (let j = 0; j < 2; j++)
      bough(
        x,
        ground(x, z) - 0.09,
        z,
        scale * 1.64,
        scale,
        rnd() * tau,
        rnd() * 0.41,
        tile,
        0.57 + 0.46 * rnd(),
      );
    if (d > (layout === glade ? 17 : 8) && rnd() < 0.045) rock(x, z, 0.19 + rnd() * 1.5);
    if (d < 18) {
      // A ragged boundary of little clumps on each side of the leaf trail.
      for (let j = 0; j < 4; j++) {
        const a = x + (rnd() - 0.5) * 2.8,
          b = z + (rnd() - 0.5) * 2.8;
        const s = (d < 4 ? 0.31 : 0.69) * (0.5 + rnd());
        bough(a, ground(a, b) - 0.08, b, s * 1.41, s, rnd() * tau, 0.31, 3, 0.78 + rnd() * 0.36);
      }
    }
  }
}
