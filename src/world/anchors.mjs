import { V, clamp } from "../shared.mjs";
import { nearby, topAt, fortification } from "./ward.mjs";
import { trees, stemRadius } from "./grove.mjs";

// Clip a ray against the building's walls, then each of its pitched roof
// planes. The equations here match topAt including the four-sided towers.
const candidates = new Set();
const ray = new V(),
  end = new V(),
  start = new V();
const reach = 78;
function intersection(b, o, d, far) {
  let lo = 0,
    hi = far;
  function clip(gap, rate) {
    if (Math.abs(rate) < 1e-9) return gap >= 0;
    const t = gap / rate;
    if (rate > 0) hi = Math.min(hi, t);
    else lo = Math.max(lo, t);
    return hi >= lo;
  }
  if (!clip(o.y, -d.y)) return Infinity;
  for (const axis of ["x", "z"]) {
    const half = (axis === "x" ? b.w : b.d) / 2;
    const offset = o[axis] - b[axis];
    for (const sign of [-1, 1]) {
      if (!clip(half - sign * offset, sign * d[axis])) return Infinity;
      if (!b.tower && (b.axis === "x") !== (axis === "x")) continue;
      const slope = (sign * b.rise) / half;
      if (!clip(b.h + b.rise - o.y - slope * offset, d.y + slope * d[axis])) return Infinity;
    }
  }
  return lo;
}
// The big wall is a polygon around the playable streets. The cable can
// reach its inside face, but movement still stops at the district boundary.
const { segments, radius, depth, height } = fortification;
const normals = Array.from({ length: segments }, (_, i) => {
  const a = (2 * Math.PI * i) / segments;
  return new V(Math.sin(a), 0, Math.cos(a));
});
const wall = { wall: true };
const trunks = trees.filter((tree) => tree.h >= 10);
function cityHit(district, origin, dir, far) {
  end.copy(origin).addScaledVector(dir, far);
  nearby(
    Math.min(origin.x, end.x),
    Math.min(origin.z, end.z),
    Math.max(origin.x, end.x),
    Math.max(origin.z, end.z),
    candidates,
    district,
  );
  let distance = far,
    object;
  for (const b of candidates) {
    if (b.rubble) continue;
    const t = intersection(district.block(b), origin, dir, distance);
    if (t < distance) {
      distance = t;
      object = b;
    }
  }
  const across = dir.x * dir.x + dir.z * dir.z;
  if (across > 1e-8) {
    for (const tree of trunks) {
      if (district.timber.has(tree)) continue;
      const x = tree.x - origin.x,
        z = tree.z - origin.z;
      const dot = x * dir.x + z * dir.z;
      if (dot <= 0 || dot > distance * across + 0.4) continue;
      const disc = dot * dot - across * (x * x + z * z - stemRadius(tree) ** 2);
      if (disc < 0) continue;
      const t = (dot - Math.sqrt(disc)) / across;
      const y = origin.y + dir.y * t;
      if (t > 0 && t < distance && y >= 0 && y <= tree.h * 0.79) {
        distance = t;
        object = tree;
      }
    }
    if (Math.hypot(origin.x, origin.z) + distance >= radius - depth / 2) {
      for (const n of normals) {
        const speed = dir.dot(n);
        if (speed <= 0) continue;
        const t = (radius - depth / 2 - origin.dot(n)) / speed;
        const y = origin.y + dir.y * t;
        if (t > 0 && t < distance && y > 0 && y <= height) {
          distance = t;
          object = wall;
        }
      }
    }
  }
  return object ? { object, distance } : null;
}

// Test both sides of an over-the-shoulder shot. A high camera must not
// let a line from the gear travel through the ridge under the reticle.
export function clearShot(district, from, to) {
  return !obstruction(district, from, to);
}

// Leave a small margin at the point itself, where an embedded hook is
// expected to touch. A sliding cable guide uses a much tighter margin.
export function obstruction(district, from, to, trim = 0.24) {
  ray.subVectors(to, from);
  const span = ray.length();
  if (span <= trim) return null;
  ray.divideScalar(span);
  const limit = span - trim;
  return district.firstTree
    ? district.firstTree(from, ray.x, ray.z, limit)?.tree
    : cityHit(district, from, ray, limit)?.object;
}

export function castLine(district, origin, dir, pilot) {
  if (district.cast) return district.cast(origin, dir, pilot);
  const contact = cityHit(district, origin, dir, reach + 10);
  if (!contact || contact.distance < 0.15) return null;
  const { object, distance } = contact;
  const hit = origin.clone().addScaledVector(dir, distance);
  const range = hit.distanceTo(pilot);
  if (range < 3.4 || range > reach || hit.y < 0.6) return null;
  start.copy(pilot);
  start.y += 1.05;
  if (!clearShot(district, start, hit)) return null;
  if (object.wall) hit.wall = true;
  else if (!object.w) hit.tree = object;
  else hit.building = object;
  return hit;
}

const from = new V(),
  direction = new V(),
  goal = new V();
// Side hooks favor a high hold on their own side. Aim at the ridge, but
// pay out only to the first visible surface between the spool and that ridge.
export function sideAnchor(district, p, side) {
  const { pos, view, pitch } = p;
  const hold = district.tether(pos, view, pitch, side);
  from.copy(pos);
  from.y += 1.05;
  const yaw = view + side * 0.45;
  direction.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  if (hold) {
    goal.subVectors(hold, from);
    if (hold.building) goal.y -= 0.17;
    goal.normalize();
    if (goal.dot(direction) > 0.7) {
      const hit = hold.tree ? hold : castLine(district, from, goal, pos);
      if (hit) return hit;
    }
  }
  const hit = nearestAnchor(district, pos, from, direction);
  if (!hit) return null;
  const across = (hit.x - pos.x) * Math.cos(view) + (hit.z - pos.z) * Math.sin(view);
  return across * side > 0.5 ? hit : null;
}

const aim = new V(),
  choice = new V(),
  delta = new V(),
  near = new Set();
// A direct hit wins. In a gap between rooftops, give the nearest usable
// surface in the forward cone a chance. Never invent an anchor in the sky.
export function nearestAnchor(district, pilot, gear, dir) {
  const direct = castLine(district, gear, dir, pilot);
  if (direct) return direct;
  const lateral = Math.hypot(dir.x, dir.z);
  if (lateral < 0.2) return null;
  let best = reach;
  function consider(x, z, low, high) {
    const ahead = ((x - gear.x) * dir.x + (z - gear.z) * dir.z) / lateral;
    if (ahead < 2.5 || ahead > best) return;
    const y = clamp(gear.y + (dir.y * ahead) / lateral, low, high);
    aim.set(x, y, z);
    delta.subVectors(aim, gear);
    const d = delta.length();
    if (d < 3.5 || d > best || delta.dot(dir) < d * 0.89) return;
    best = d;
    choice.copy(delta);
  }
  nearby(gear.x - reach, gear.z - reach, gear.x + reach, gear.z + reach, near, district);
  for (const original of near) {
    if (original.fixture || original.rubble) continue;
    const b = district.block(original);
    if (b.trunk) {
      consider(b.x, b.z, b.y + 3, 64);
      continue;
    }
    if (Math.abs(gear.x - b.x) < b.w * 0.5 && Math.abs(gear.z - b.z) < b.d * 0.5) continue;
    const x = clamp(gear.x, b.x - b.w / 2, b.x + b.w / 2);
    const z = clamp(gear.z, b.z - b.d / 2, b.z + b.d / 2);
    consider(x, z, Math.min(4, b.h), topAt(b, x, z));
    consider(b.x, b.z, Math.min(4, b.h), b.h + b.rise);
  }
  if (!district.trunks)
    for (const tree of trunks) if (!district.timber.has(tree)) consider(tree.x, tree.z, 3, tree.h * 0.78);
  return best < reach ? castLine(district, gear, choice.normalize(), pilot) : null;
}
