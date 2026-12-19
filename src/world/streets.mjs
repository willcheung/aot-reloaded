import { V, clamp } from "../shared.mjs";
import { surface } from "./ward.mjs";

// Navigation uses the same roof footprints as the scout. A reusable occupancy
// grid lets large enemies route around entire blocks, even when the player
// is on a roof that no giant can stand on.
const stride = 3,
  side = 95,
  half = 47,
  size = side * side;
const xAt = (i) => ((i % side) - half) * stride,
  zAt = (i) => (Math.floor(i / side) - half) * stride;
const grids = new Map();
const from = new Int32Array(size),
  queue = new Int32Array(size);
function gridFor(margin, woods) {
  let key = Math.ceil(margin * 2) / 2;
  const cache = woods ? (woods.paths ??= new Map()) : grids;
  if (!cache.has(key)) {
    let cells = new Uint8Array(size);
    for (let i = 0; i < size; i++) {
      const x = xAt(i),
        z = zAt(i);
      cells[i] = Math.hypot(x, z) < 138 && !blocked(x, z, key + 0.15, woods) ? 1 : 0;
    }
    cache.set(key, cells);
  }
  return cache.get(key);
}
function closest(p, grid) {
  const u = Math.round(p.x / stride) + half,
    v = Math.round(p.z / stride) + half;
  let best = -1,
    error = Infinity;
  for (let r = 0; r < 17; r++) {
    for (let x = u - r; x <= u + r; x++)
      for (let z = v - r; z <= v + r; z++) {
        if (Math.abs(x - u) < r && Math.abs(z - v) < r) continue;
        let i = z * side + x;
        if (!grid[i]) continue;
        let d = (xAt(i) - p.x) ** 2 + (zAt(i) - p.z) ** 2;
        if (d < error) {
          best = i;
          error = d;
        }
      }
    if (best >= 0 && r * stride > Math.sqrt(error) + stride) return best;
  }
  return best;
}
const blocked = (x, z, m, woods) => (woods ? woods.treeAt(x, z, m) : surface(x, z, m));
function clear(a, b, m, woods) {
  let len = Math.hypot(b.x - a.x, b.z - a.z),
    n = Math.ceil(len);
  for (let i = 1; i <= n; i++)
    if (blocked(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n, m, woods)) return false;
  return true;
}
function findPath(a, b, m, woods) {
  const cells = gridFor(m, woods);
  let start = closest(a, cells),
    end = closest(b, cells);
  if (start < 0 || end < 0 || start === end) return [];
  let read = 0,
    tail = 0;
  from.fill(-1);
  from[start] = start;
  queue[tail++] = start;
  while (read < tail && from[end] === -1) {
    let point = queue[read++];
    for (let offset of [side, -side, 1, -1]) {
      let i = point + offset;
      if (cells[i] && from[i] === -1) {
        from[i] = point;
        queue[tail++] = i;
      }
    }
  }
  if (from[end] === -1) return [];
  let route = [];
  for (let i = end; i !== start; i = from[i]) route.push(new V(xAt(i), 0, zAt(i)));
  route.push(new V(xAt(start), 0, zAt(start)));
  return route;
}
export const torsoRadius = (e) => Math.min(3.9, e.h * 0.134);
// Use one upright proxy for both arm clearance and toppling bodies.
// Its base is local so it can slide with the feet during a collision.
export function torsoCapsule(e, s) {
  s.base.set(0, s.radius + e.h * 0.038, 0);
  s.line.subVectors(e.face, e.pos).sub(s.base);
  if (!e.low) {
    // Preserve a full stride of space near the knees, without following a
    // flailing limb or a tilted head outside the walkable street.
    s.line.x *= 0.44;
    s.line.z *= 0.44;
    s.line.y -= e.h * 0.029;
  }
  s.inv = 1 / Math.max(0.0001, s.line.lengthSq());
}

export function neighbours(e, units, others) {
  others.length = 0;
  if (!units) return;
  for (const other of units) {
    if (
      other === e ||
      !other.hp ||
      other.fall ||
      other.pos.distanceToSquared(e.pos) > (e.h * 0.65 + other.h * 0.48) ** 2
    )
      continue;
    const shape = (other.torsoShape ??= {
      start: new V(),
      base: new V(),
      line: new V(),
      radius: torsoRadius(other),
    });
    torsoCapsule(other, shape);
    shape.start.addVectors(other.pos, shape.base);
    others.push(shape);
  }
}

export function distanceToBody(other, p, nearest) {
  const t = clamp(nearest.subVectors(p, other.start).dot(other.line) * other.inv, 0, 1);
  return nearest.addScaledVector(other.line, -t).length() - other.radius;
}

// A crouching titan's support polygon runs from the heels to the
// planted palms. Reserve room to swing the leading shoulder around a
// corner. Upright walkers need a shorter margin for the forward step.
export const footprint = (e) => (e.normal ? torsoRadius(e) : Math.min(4.9, e.h * (e.low ? 0.35 : 0.185)));
export const treeClearance = (e) => Math.min(11.2, e.h * 0.23 + 3.4);
export function waypoint(e, target, t, woods) {
  let margin = woods ? treeClearance(e) : footprint(e);
  if (!e.path || t >= e.routeUntil) {
    e.routeUntil = t + 0.55;
    e.path = clear(e.pos, target, margin, woods) ? [] : findPath(e.pos, target, margin, woods);
  }
  if (!e.path.length) return target;
  let waypoint = e.path.at(-1);
  if (e.pos.distanceToSquared(waypoint) < 2.42) e.path.pop();
  if (!e.path.length) return target;
  if (e.nextTurn === undefined || t >= e.nextTurn || e.waypoint !== e.path.at(-1)) {
    for (let i = 0; i < e.path.length; i++) {
      if (clear(e.pos, e.path[i], margin + 0.07, woods)) {
        e.path.length = i + 1;
        break;
      }
    }
    e.waypoint = e.path.at(-1);
    e.nextTurn = t + 0.32;
  }
  return e.path.at(-1);
}
