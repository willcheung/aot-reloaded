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
export const arenaTrees = plant(random(1283961016), true);
function index(grove) {
  const rows = new Map();
  for (const tree of grove) {
    const i = Math.floor(tree.x / 36);
    if (!rows.has(i)) rows.set(i, []);
    rows.get(i).push(tree);
  }
  return rows;
}
const streetRows = index(trees),
  arenaRows = index(arenaTrees);
const point = new V(),
  vel = new V(),
  out = new V(),
  n = new V(),
  houses = new Set();
function fell(g, id, tree, sample, radius, speed, load = 0) {
  const { district } = g;
  const y = clamp(sample.y, 0, tree.h * 0.89);
  const dx = tree.x - sample.x,
    dz = tree.z - sample.z;
  const easy = tree.h * (tree.t === 1 ? 0.133 : 0.24);
  const crown = easy * clamp((y / tree.h - 0.27) * 4, 0, 1);
  const r = radius + 0.16 + crown;
  const distance = dx * dx + dz * dz + (sample.y - y) ** 2;
  if (distance >= r * r) return false;
  // Leaves flex under a slow brush. A trunk trapped inside a descending
  // forearm can still snap from the weight as the arm comes to rest.
  const incoming = speed.x * dx + speed.z * dz + speed.y * (y - sample.y);
  if (!(load > 0.43 && distance < radius * radius) && (speed.lengthSq() < 5.3 || incoming <= 0)) return false;
  // A yielding trunk carries negligible mass relative to a Titan.
  // Drive it away from the limb, with a share of the limb's travel.
  out.set(dx, 0, dz).normalize().multiplyScalar(1.32);
  out.addScaledVector(n.copy(speed).setY(0).normalize(), 0.76);
  if (out.lengthSq() < 1e-6) out.set(1, 0, 0);
  out.normalize();
  const omega = clamp(((speed.length() + 6) * 1.45) / (tree.h * 0.7), 1.85, 5.8);
  district.timber.set(tree, { dir: out.clone(), omega, angle: 0, version: -1 });
  g.emit("timber", new V(tree.x, y, tree.z), clamp(speed.length() / 16, 0.3, 1), id, {
    tree,
    normal: out.clone(),
  });
  return true;
}

// Only the small urban trees yield. Forest trunks are solid grappling
// anchors, both while fighting and while a hook is already under load.
export function strikeTrees(g, id, at, r, velocity) {
  const { district } = g;
  if (district.trunks || !district.timber || at.y > 14 + r) return;
  const rows = district.arena ? arenaRows : streetRows;
  const reach = r + 3.55;
  for (let i = Math.floor((at.x - reach) / 36); i <= Math.floor((at.x + reach) / 36); i++) {
    const strip = rows.get(i);
    if (!strip) continue;
    for (const tree of strip) {
      if (Math.abs(at.x - tree.x) > reach || Math.abs(at.z - tree.z) > reach || district.timber.has(tree))
        continue;
      fell(g, id, tree, at, r, velocity);
    }
  }
}
export function brushTrees(g, body, x0, z0, x1, z1) {
  const { district } = g;
  const rows = district.arena ? arenaRows : streetRows;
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
        vel.lerpVectors(c.a.v, c.b.v, c.t);
        if (fell(g, body.e.id, tree, point, c.r, vel, body.mass * c.weight)) break;
      }
    }
  }
}
// Sample the length of a falling tree. The last sample is the first
// branch which meets masonry or paving, and is also where dust is shed.
function caught(district, tree, dir, angle) {
  const dx = dir.x * Math.sin(angle),
    dz = dir.z * Math.sin(angle),
    dy = Math.cos(angle);
  for (let r = tree.h; r > 0.6; r -= 0.72) {
    point.set(tree.x + dx * r, dy * r, tree.z + dz * r);
    nearby(point.x - 0.25, point.z - 0.25, point.x + 0.25, point.z + 0.25, houses, district);
    for (const house of houses) {
      if (houseContact(district.block(house), point, 0.18, n) > 0) return r;
    }
  }
  return 0;
}

// Recheck settled timber only if its support changed or another tree
// was broken. Keep the map intact for the renderer and low obstacles.
export function movingTrees(district) {
  return (
    district.timber.size > 0 &&
    (district.timber.size !== district.restingTrees || district.version !== district.treeVersion)
  );
}
export function dropTrees(district, dt, g) {
  let resting = 0;
  for (const [tree, b] of district.timber) {
    if (b.version === district.version) {
      resting++;
      continue;
    }
    const { dir } = b;
    // Pendulum about the root. Keep both the visual trunk and the
    // scout's low obstacle on the same side of a wall.
    b.omega += ((1.5 * 23) / tree.h) * Math.sin(b.angle) * dt;
    const end = Math.acos(0.18 / tree.h);
    const next = Math.min(end, b.angle + b.omega * dt);
    const branch = caught(district, tree, dir, next);
    if (!branch && next < end) {
      b.angle = next;
      continue;
    }
    if (!branch) {
      point.copy(dir).multiplyScalar(tree.h * Math.sin(end));
      point.x += tree.x;
      point.z += tree.z;
      point.y = 0.18;
      n.set(0, 1, 0);
    }
    const speed = b.omega * (branch || tree.h);
    const bounce = !b.rebounded && speed > 5 && next > 0.27;
    if (bounce && g) {
      const drift = dir.clone().multiplyScalar(Math.cos(next)).setY(-Math.sin(next)).multiplyScalar(speed);
      drift.addScaledVector(n, -drift.dot(n)).clampLength(0, 7);
      g.emit("bough", point.clone(), clamp(speed / 31, 0.26, 1), "", {
        normal: n.clone(),
        drift,
        secondary: true,
        material: "leaves",
      });
    }
    if (branch) {
      let lo = b.angle,
        hi = next;
      for (let j = 0; j < 4; j++) {
        const mid = (lo + hi) * 0.5;
        if (caught(district, tree, dir, mid)) hi = mid;
        else lo = mid;
      }
      b.angle = lo;
    } else b.angle = end;
    if (bounce) {
      b.omega = -Math.min(0.48, b.omega * 0.114);
      b.rebounded = true;
    } else {
      b.omega = 0;
      b.version = district.version;
      resting++;
    }
  }
  district.restingTrees = resting;
  district.treeVersion = district.version;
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
