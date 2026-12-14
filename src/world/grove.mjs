import { V, clamp, random } from "../shared.mjs";
import { nearby } from "./ward.mjs";
import { houseContact } from "../animation/contact.mjs";

// Both the renderer and the collision grid use these same tree locations.
// Separate seeds keep changes to decorative masonry from moving a trunk.
export function plant(rand, arena = false) {
  const rows = [];
  for (let t = 0; t < 3; t++) {
    for (let j = 0; j < 79; j++) {
      const x = (Math.floor(rand() * 8) - 4) * 36 + 6.13,
        z = rand() * 268 - 134,
        h = 6 + rand() * 8;
      if ((Math.abs(x) < 8 && z > 3) || (arena && Math.hypot(x, z) < 64)) continue;
      rows.push({ x, z, h, t, turns: [0, 1, 2].map((k) => k * 1.047 + rand() * 0.16) });
    }
  }
  return rows;
}
export const trees = plant(random(1625388920));
const rows = new Map();
for (const tree of trees) {
  const i = Math.floor(tree.x / 36);
  if (!rows.has(i)) rows.set(i, []);
  rows.get(i).push(tree);
}
const point = new V(),
  vel = new V(),
  out = new V(),
  n = new V(),
  houses = new Set();
export function brushTrees(g, body, x0, z0, x1, z1) {
  const { district } = g;
  if (district.arena) return;
  for (let i = Math.floor((x0 - 5) / 36); i <= Math.floor((x1 + 5) / 36); i++) {
    const strip = rows.get(i);
    if (!strip) continue;
    for (const tree of strip) {
      if (
        tree.x < x0 - 5 ||
        tree.x > x1 + 5 ||
        tree.z < z0 - 5 ||
        tree.z > z1 + 5 ||
        district.timber.has(tree)
      )
        continue;
      for (const c of body.contacts) {
        point.lerpVectors(c.a.p, c.b.p, c.t);
        const y = clamp(point.y, 0, tree.h * 0.89);
        const dx = tree.x - point.x,
          dz = tree.z - point.z;
        const easy = tree.h * (tree.t === 1 ? 0.133 : 0.24);
        const crown = easy * clamp((y / tree.h - 0.27) * 4, 0, 1);
        const r = c.r + 0.16 + crown;
        if (dx * dx + dz * dz + (point.y - y) ** 2 >= r * r) continue;
        vel.lerpVectors(c.a.v, c.b.v, c.t);
        if (vel.lengthSq() < 5.3) continue;
        // A yielding trunk carries negligible mass relative to a Titan.
        // Drive it away from the limb, with a share of the limb's travel.
        out.set(dx, 0, dz).normalize().multiplyScalar(1.32);
        out.addScaledVector(n.copy(vel).setY(0).normalize(), 0.76);
        if (out.lengthSq() < 1e-6) out.set(1, 0, 0);
        out.normalize();
        const omega = clamp(((vel.length() + 6) * 1.45) / (tree.h * 0.7), 1.85, 5.8);
        district.timber.set(tree, { dir: out.clone(), omega, angle: 0, version: -1 });
        g.emit("timber", new V(tree.x, y, tree.z), clamp(vel.length() / 16, 0.3, 1), body.e.id, {
          tree,
          normal: out.clone(),
        });
        break;
      }
    }
  }
}
export function dropTrees(district, dt) {
  for (const [tree, b] of district.timber) {
    if (b.version === district.version) continue;
    const { dir } = b;
    // Pendulum about the break at the root. A wall can arrest its swing.
    b.omega += ((1.5 * 23) / tree.h) * Math.sin(b.angle) * dt;
    let next = b.angle + b.omega * dt;
    const end = Math.acos(0.18 / tree.h);
    const dx = dir.x * Math.sin(next),
      dz = dir.z * Math.sin(next),
      dy = Math.cos(next);
    let hit = next >= end;
    for (let r = tree.h; r > 0.6 && !hit; r -= 0.72) {
      point.set(tree.x + dx * r, dy * r, tree.z + dz * r);
      nearby(point.x - 0.25, point.z - 0.25, point.x + 0.25, point.z + 0.25, houses, district);
      for (const house of houses) {
        if (houseContact(district.block(house), point, 0.18, n) > 0) {
          hit = true;
          break;
        }
      }
    }
    if (hit) {
      b.angle = Math.min(end, b.angle);
      b.omega = 0;
      b.version = district.version;
    } else b.angle = next;
  }
}

export const stemRadius = (t) => 0.135 + t.h * (t.t === 1 ? 0.008 : 0.013);
export function parapets(h, ledge) {
  for (let s of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      let xx = s * (2.7 + i * 0.885);
      ledge(0xb6a691, xx, h + 0.253, 59.69, 0.875, 0.51, 0.84);
      ledge(0xedddc8, xx, h + 0.57, 59.69, 0.886, 0.17, 0.946);
    }
    ledge(0xdccdbd, 6.5 * s, h + 0.37, 65.5, 0.64, 0.74, 12);
    ledge(0xeddcca, 6.5 * s, h + 0.81, 65.5, 0.81, 0.18, 12);
  }
}
export function scatterStones(rand, arena, boulder, board) {
  for (let i = 0; i < 360; i++) {
    let x = (Math.floor(rand() * 8) - 4) * 36 + rand() * 18 - 9,
      z = rand() * 264 - 132,
      k = rand() ** 3 * 1.35 + 0.083;
    if (Math.abs(x) < 2.7 || (arena && Math.hypot(x, z) < 58)) continue;
    boulder(rand() > 0.45 ? 0x8d7a67 : 0x615244, x, k * 0.16, z, k, k * 0.42, k * 0.67, rand(), rand() * 4);
    if (k > 0.51) board(x, 0.29, z, k * 2.19, 0.26, 0.19, 0, rand() * 2, rand() * 0.31);
  }
}
