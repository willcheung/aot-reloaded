import * as T from "three";
import { random, smooth } from "../shared.mjs";

// A flight of rooks provides a scale reference in the gap between towers.
// One dynamic mesh. The wrist trails the shoulder during each downstroke.
export function rooks(scene) {
  const rng = random(91723),
    vertices = [],
    index = [];
  const flock = Array.from({ length: 16 }, (_, i) => {
    const base = vertices.length / 3;
    vertices.push(...new Array(18 * 3).fill(0));
    const tri = (...a) => index.push(...a.map((j) => base + j));
    tri(0, 1, 2, 0, 2, 3, 0, 3, 1, 1, 2, 3, 1, 4, 5, 1, 5, 2);
    for (let j of [6, 12]) tri(j, j + 1, j + 2, j, j + 2, j + 3, j + 1, j + 4, j + 5, j + 1, j + 5, j + 2);
    return {
      base,
      second: i >= 9,
      long: rng() * 1.11,
      radius: 18 + rng() * 10,
      lift: 43 + rng() * 7.1,
      phase: 6.28 * rng(),
      size: 0.87 + rng() * 0.31,
    };
  });
  const geo = new T.BufferGeometry();
  const pos = new T.Float32BufferAttribute(vertices, 3);
  pos.setUsage(T.DynamicDrawUsage);
  geo.setAttribute("position", pos);
  geo.setIndex(index);
  const birds = new T.Mesh(geo, new T.MeshBasicMaterial({ color: 0x302625, side: T.DoubleSide }));
  birds.frustumCulled = false;
  scene.add(birds);
  return (t, night) => {
    birds.visible = !night;
    if (night) return;
    for (const f of flock) {
      const dir = f.second ? -1 : 1;
      const turn = 0.358 * t + (f.second ? 2.28 : 0.1) + f.long + 0.082 * Math.sin(t * 0.8 + f.phase);
      const x = (f.second ? 54 : -54) + Math.sin(turn) * f.radius;
      const z = (f.second ? -54 : -18) + Math.cos(turn) * f.radius * dir;
      const y = f.lift + 1.92 * Math.sin(0.93 * t + f.phase) + 1.31 * Math.sin(turn * 2);
      const flap = smooth(0.42 + 0.73 * Math.sin(2.7 * t + f.phase));
      const beat = (18 + f.phase) * t + f.phase;
      const bank = -0.35 * dir + 0.32 * Math.sin(t * 1.41 + f.phase);
      const s = Math.sin(turn) * dir,
        c = Math.cos(turn);
      const point = (i, span, h, ahead) => {
        const side = (span * Math.cos(bank) - h * Math.sin(bank)) * f.size;
        const rise = (span * Math.sin(bank) + h * Math.cos(bank)) * f.size;
        pos.setXYZ(
          f.base + i,
          x + side * s + c * ahead * f.size,
          y + rise,
          z + side * c - s * ahead * f.size,
        );
      };
      point(0, 0, 0, 0.355);
      point(1, -0.094, -0.04, -0.096);
      point(2, 0.094, -0.04, -0.096);
      point(3, 0, 0.076, -0.041);
      point(4, -0.079, 0.028, -0.392);
      point(5, 0.079, 0.028, -0.392);
      for (const sign of [-1, 1]) {
        const j = sign < 0 ? 6 : 12;
        const arm = 0.12 + flap * 0.75 * Math.sin(beat);
        const tip = -0.29 + flap * 1.21 * Math.sin(beat - 0.81);
        const a = 0.33 * Math.cos(arm),
          h = 0.33 * Math.sin(arm);
        const b = 0.37 * Math.cos(tip),
          k = 0.37 * Math.sin(tip);
        point(j, 0, 0, 0.157);
        point(j + 1, a * sign, h, 0.153);
        point(j + 2, a * sign, h, -0.116);
        point(j + 3, 0, 0, -0.14);
        point(j + 4, (a + b) * sign, h + k, -0.063);
        point(j + 5, (a + 0.78 * b) * sign, h + k * 0.78, -0.172);
      }
    }
    pos.needsUpdate = true;
  };
}
