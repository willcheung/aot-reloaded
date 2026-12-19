import { V, clamp, deltaAngle } from "../shared.mjs";
import { obstruction } from "./anchors.mjs";
import { stemRadius } from "./grove.mjs";

// One slipped edge is enough to carry a turn. A second obstruction, a
// knot or a torn support lets go instead of pulling through the scenery.
const { abs, acos, atan2, cos, hypot, sin, sqrt } = Math;
const near = new V(),
  far = new V(),
  edge = new V(),
  point = new V(),
  best = new V();
const corners = Array.from({ length: 10 }, () => new V());
// Four vertical corners, eaves, ridge and sloping gables. The two ends
// of the ridge coincide on a tower.
const edges = [
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
  [4, 5],
  [6, 7],
  [4, 6],
  [5, 7],
  [8, 9],
  [4, 8],
  [5, 8],
  [6, 9],
  [7, 9],
];
function roof(b) {
  const w = b.w * 0.5 + 0.08,
    d = b.d * 0.5 + 0.08;
  for (let i = 0; i < 4; i++) {
    const x = b.x + (i & 1 ? w : -w),
      z = b.z + (i & 2 ? d : -d);
    corners[i].set(x, b.base || 0, z);
    corners[i + 4].set(x, b.h + 0.13, z);
  }
  const x = b.tower || b.axis === "x" ? 0 : w,
    z = b.tower || b.axis === "z" ? 0 : d;
  corners[8].set(b.x - x, b.h + b.rise + 0.13, b.z - z);
  corners[9].set(b.x + x, b.h + b.rise + 0.13, b.z + z);
  edges[10][1] = b.axis === "x" ? 8 : 9;
  edges[11][1] = b.axis === "x" ? 9 : 8;
}
// Unfold the two straight spans about an edge. The shortest route
// meets that edge at the weighted projection of the span endpoints.
function slide(from, to, i) {
  const [a, b] = edges[i],
    base = corners[a];
  edge.subVectors(corners[b], base);
  const length = edge.length();
  if (length < 1e-5) return false;
  edge.divideScalar(length);
  const u = near.subVectors(from, base).dot(edge);
  const v = far.subVectors(to, base).dot(edge);
  const du = sqrt(Math.max(0, near.lengthSq() - u * u)),
    dv = sqrt(Math.max(0, far.lengthSq() - v * v));
  const distance = clamp((u * dv + v * du) / Math.max(0.0001, du + dv), 0, length);
  point.copy(base).addScaledVector(edge, distance);
  return true;
}

// The intersection of the two tangent lines gives a waypoint with
// both segments clear of the bark. Try either side of the trunk.
function tangent(tree, from, to, side) {
  const x = from.x - tree.x,
    z = from.z - tree.z;
  const u = to.x - tree.x,
    v = to.z - tree.z;
  const r = (tree.radius ?? stemRadius(tree)) + 0.038;
  const a = atan2(z, x) + side * acos(clamp(r / hypot(x, z), 0, 1));
  const b = atan2(v, u) - side * acos(clamp(r / hypot(u, v), 0, 1));
  const half = deltaAngle(a, b) * 0.5;
  if (abs(half) > 0.99) return false;
  const radial = r / cos(half);
  point.set(tree.x + radial * cos(a + half), 0, tree.z + radial * sin(a + half));
  const da = hypot(point.x - from.x, point.z - from.z),
    db = hypot(point.x - to.x, point.z - to.z);
  point.y = (da * to.y + db * from.y) / Math.max(0.0001, da + db);
  return true;
}

export function routeCable(district, from, anchor) {
  const line = anchor.line;
  const hit = obstruction(district, from, anchor, 0.12);
  if (!hit) {
    line.range = from.distanceTo(anchor);
    line.axis.subVectors(anchor, from).normalize();
    line.guide = line.support = null;
    return true;
  }
  if (hit.wall) return false;
  const house = hit.w && !hit.trunk ? district.block(hit) : null;
  if (house) roof(house);
  const previous = line.guide;
  let score = Infinity;
  const direct = from.distanceTo(anchor);
  const count = house ? (house.rise ? edges.length : 8) : 2;
  for (let i = 0; i < count; i++) {
    const valid = house ? slide(from, anchor, i) : tangent(hit, from, anchor, i ? -1 : 1);
    if (!valid) continue;
    const u = near.subVectors(point, from).length(),
      v = far.subVectors(anchor, point).length();
    if (u < 0.38 || v < 0.017 || u + v > direct + 3.6 || near.dot(far) < -0.47 * u * v) continue;
    const cost = u + v + (previous?.distanceTo(point) ?? 0) * 0.29;
    if (cost >= score) continue;
    if (obstruction(district, from, point, 0.012) || obstruction(district, point, anchor, 0.12)) continue;
    score = cost;
    best.copy(point);
  }
  if (score === Infinity) return false;
  if (previous && previous.distanceToSquared(best) > 2.3 ** 2) return false;
  line.guide = (line.bend ??= new V()).copy(best);
  line.support = hit;
  line.range = from.distanceTo(best) + best.distanceTo(anchor);
  line.axis.subVectors(best, from).normalize();
  return true;
}
