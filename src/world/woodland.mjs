import { V, clamp, random } from "../shared.mjs";
import { District } from "./ward.mjs";

// Metres above the forest floor. Short climbs lead into long curving
// descents. Successive gates share a corridor free of trunks and rocks.
const track = [
  [0, 1, 114],
  [0, 5.8, 89],
  [0, 9, 61],
  [-6, 18, 31],
  [-20, 25, 5],
  [-38, 19, -17],
  [-45, 9, -43],
  [-40, 7.4, -72],
  [-21, 14, -94],
  [7, 21, -103],
  [37, 26, -98],
  [61, 30, -83],
  [76, 21, -59],
  [77, 10, -32],
  [67, 6.7, -5],
  [48, 12, 17],
  [39, 23, 43],
  [44, 29, 70],
  [61, 23, 91],
  [87, 12, 98],
  [107, 7.4, 82],
];
const { sin, cos, hypot, sqrt } = Math;
export function ground(x, z) {
  return (
    1.08 +
    0.41 * sin(0.127 * x + 0.06 * z) +
    0.35 * cos(z * 0.112 - 0.06 * x) +
    0.25 * sin(x * 0.165 + z * 0.178)
  );
}
export const startPoint = new V(0, ground(0, 114), 114);
// Optional Nightfall pickups sit on the gate plane and follow the turn.
// Leave an unmarked gate between them to let the player change sides.
const lanes = { 3: -1, 5: 1, 7: 1, 9: -1, 12: -1, 14: 1, 16: -1, 19: 1 };
export const featherCount = Object.keys(lanes).length;
export const featherRadius = 1.49;
const points = track.map(([x, y, z]) => new V(x, ground(x, z) + y, z));
export const gates = points.slice(1).map((center, i) => {
  const incoming = center.clone().sub(points[i]);
  const dir = incoming.clone().normalize();
  if (i + 2 < points.length) dir.add(points[i + 2].clone().sub(center).normalize()).normalize();
  const right = new V(-dir.z, 0, dir.x).normalize();
  const up = right.clone().cross(dir).normalize();
  const side = lanes[i + 1] || 0;
  const feather = side ? center.clone().addScaledVector(right, side * 2.32) : null;
  return { center, dir, right, up, distance: incoming.length(), side, feather };
});
export const lengthMetres = Math.round(gates.reduce((s, v) => s + v.distance, 0));
export function routeDistance(x, z, path = points) {
  let d = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      dx = b.x - a.x,
      dz = b.z - a.z;
    const u = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
    d = Math.min(d, (x - a.x - u * dx) ** 2 + (z - a.z - u * dz) ** 2);
  }
  return sqrt(d);
}
// Hunt arenas are linked by a trail, with space to approach each nape
// from either side. Level ground here is also the fall solver's floor.
export const clearingStart = new V(0, 0, 68);
export const forestSpawns = [
  [0, 27],
  [-37, -4],
  [-23, -49],
  [23, -61],
  [57, -28],
  [61, 19],
  [37, 57],
];
const clearingPath = [clearingStart, ...forestSpawns.map(([x, z]) => new V(x, 0, z))];
const cell = (i, j) => i + j * 80;
const empty = [];
function plant(hunt) {
  const rng = random(hunt ? 2021 : 326370);
  const grid = new Map(),
    trunks = [];
  const trail = hunt ? (x, z) => routeDistance(x, z, clearingPath) : routeDistance;
  const terrain = hunt ? () => 0 : ground;
  for (let j = -11; j <= 11; j++) {
    for (let i = -11; i <= 11; i++) {
      const x = (i + 0.13 + 0.63 * rng()) * 18,
        z = (j + 0.13 + 0.68 * rng()) * 18;
      if (hypot(x, z) > 202) continue;
      const radius = 1.23 + 3.64 * rng() ** 1.62;
      if (trail(x, z) < radius + (hunt ? 11.1 : 8.3)) continue;
      if (hunt && clearingPath.some((p) => hypot(p.x - x, p.z - z) < radius + 18.8)) continue;
      const tree = {
        x,
        z,
        radius,
        y: terrain(x, z),
        h: 78 + 36 * rng(),
        phase: 7 * rng(),
        trunk: true,
        w: 2 * radius,
        d: 2 * radius,
        rise: 0,
      };
      trunks.push(tree);
      // All point and camera queries use the same trunks as the bark mesh.
      for (let row = j - 1; row <= j + 1; row++)
        for (let col = i - 1; col <= i + 1; col++) {
          const k = cell(col, row);
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(tree);
        }
    }
  }
  return { trunks, grid, routeDistance: trail, ground: terrain };
}
export const course = plant(false),
  glade = plant(true);
export const trunks = course.trunks;

export class Woodland extends District {
  constructor(layout = course) {
    super();
    this.layout = layout;
    this.trunks = layout.trunks;
    this.hunt = layout === glade;
  }
  close(x, z) {
    return this.layout.grid.get(cell(Math.floor(x / 18), Math.floor(z / 18))) || empty;
  }
  // The fall solver, scarf and splinters query the same circular trunks.
  nearby(x0, z0, x1, z1, found) {
    found.clear();
    for (let i = Math.floor(x0 / 18); i <= Math.floor(x1 / 18); i++)
      for (let j = Math.floor(z0 / 18); j <= Math.floor(z1 / 18); j++)
        for (const b of this.layout.grid.get(cell(i, j)) || empty) {
          if (b.x + b.radius >= x0 && b.x - b.radius <= x1 && b.z + b.radius >= z0 && b.z - b.radius <= z1)
            found.add(b);
        }
  }
  hit() {
    return 0;
  }
  // Follow the outside tangent when a Titan reel would run into a tree.
  // The pilot keeps the chosen orbit direction and controls altitude.
  skirt(pos, vel, side) {
    const speed = hypot(vel.x, vel.z);
    if (speed < 0.1) return;
    const dx = vel.x / speed,
      dz = vel.z / speed;
    let nearest = Infinity,
      turn = 0;
    for (const tree of this.close(pos.x, pos.z)) {
      const x = tree.x - pos.x,
        z = tree.z - pos.z;
      const along = x * dx + z * dz;
      if (along < 0 || along > Math.min(15, 4 + speed * 0.35) || along >= nearest) continue;
      const across = x * dz - z * dx;
      const clear = tree.radius + 1.29;
      if (Math.abs(across) > clear) continue;
      nearest = along;
      const sign = Math.abs(across) > 0.083 ? Math.sign(across) : side;
      turn = sign * (Math.asin(Math.min(1, clear / hypot(x, z))) - Math.atan2(Math.abs(across), along));
    }
    if (!turn) return;
    vel.x = speed * (dx * cos(turn) - dz * sin(turn));
    vel.z = speed * (dx * sin(turn) + dz * cos(turn));
  }
  slide(pos, vel, x, z) {
    // Resolve a glancing blow against the round trunk, not two axes.
    const hit = this.treeAt(x, z, 0.3);
    if (!hit) return null;
    const dx = x - hit.x,
      dz = z - hit.z,
      d = hypot(dx, dz) || 1;
    const nx = dx / d,
      nz = dz / d;
    const inward = Math.min(0, vel.x * nx + vel.z * nz);
    vel.x -= inward * nx;
    vel.z -= inward * nz;
    const a = hit.x + (hit.radius + 0.301) * nx,
      b = hit.z + (hit.radius + 0.301) * nz;
    return this.treeAt(a, b, 0.29) ? [pos.x, pos.z] : [a, b];
  }
  treeAt(x, z, margin = 0) {
    for (const tree of this.close(x, z))
      if ((x - tree.x) ** 2 + (z - tree.z) ** 2 < (tree.radius + margin) ** 2) return tree;
    return null;
  }
  surface(x, z, margin = 0) {
    return this.treeAt(x, z, margin)?.h ?? this.layout.ground(x, z);
  }
  // The usable airspace is below the crowns. A cylinder sweep works
  // for both a thin grapple ray and the horizontal part of a throw.
  firstTree(origin, x, z, limit, radius = 0) {
    const a = x * x + z * z;
    let dist = limit,
      tree;
    for (const v of this.trunks) {
      const dx = origin.x - v.x,
        dz = origin.z - v.z;
      const c = dx * dx + dz * dz - (v.radius + radius) ** 2;
      if (c <= 0) return { tree: v, dist: 0 };
      const b = dx * x + dz * z;
      if (b >= 0 || a < 1e-8) continue;
      const disc = b * b - a * c;
      if (disc < 0) continue;
      const t = (-b - sqrt(disc)) / a;
      if (t > dist) continue;
      dist = t;
      tree = v;
    }
    return tree ? { tree, dist } : null;
  }
  // The grapple stops at the first piece of bark on both the camera
  // ray and the gear's line of sight.
  cast(origin, dir, pilot) {
    const result = this.firstTree(origin, dir.x, dir.z, 86);
    if (!result || result.dist < 0.05) return null;
    const { tree, dist } = result;
    const end = origin.clone().addScaledVector(dir, dist);
    if (end.y < tree.y + 0.7 || end.y > 65 || end.distanceTo(pilot) > 78 || end.distanceTo(pilot) < 3.4)
      return null;
    const dx = end.x - pilot.x,
      dz = end.z - pilot.z;
    for (const b of this.trunks) {
      const u = clamp(((b.x - pilot.x) * dx + (b.z - pilot.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      if ((b.x - pilot.x - u * dx) ** 2 + (b.z - pilot.z - u * dz) ** 2 < (b.radius - 0.025) ** 2)
        return null;
    }
    end.tree = tree;
    return end;
  }
  tether(pos, yaw, pitch, side) {
    let rank = -Infinity,
      b;
    for (const t of this.trunks) {
      const dx = t.x - pos.x,
        dz = t.z - pos.z;
      const across = (dx * cos(yaw) + dz * sin(yaw)) * side;
      const along = dx * sin(yaw) - dz * cos(yaw);
      if (along < 5 || along > 59 || across < t.radius + 1.5 || across > 31) continue;
      const score = -Math.abs(along - 26) - Math.abs(across - 12) * 1.53;
      if (score > rank) {
        rank = score;
        b = t;
      }
    }
    if (!b) return null;
    const h = clamp(pos.y + 11 + pitch * 18, b.y + 4, 62);
    const start = pos.clone();
    start.y += 1;
    return this.cast(start, new V(b.x, h, b.z).sub(start).normalize(), pos);
  }
}
