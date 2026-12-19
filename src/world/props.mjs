// Narrow phase for free-standing scenery. A tall awning can have a lot
// of empty space under it. Check its individual tilted pieces, including
// the actual side of the board or stone that faces the moving limb.
import { Quaternion } from "three";
import { V, clamp } from "../shared.mjs";
import { market } from "./market.mjs";
import { perimeter, perimeterStart } from "./perimeter.mjs";

const grids = new WeakMap();
const key = (x, z) => x * 128 + z;
const cell = (x) => Math.floor(x / 12);
const empty = [];
export function propsAt(arena, point, radius) {
  if (point.y - radius > (arena ? 4.5 : 3.5)) return empty;
  if (arena && point.x ** 2 + point.z ** 2 < (perimeterStart - radius) ** 2) return empty;
  const plan = arena ? perimeter() : market.stock;
  // Very large contacts are uncommon. Keep the normal footprint small.
  if (radius > 4) return plan;
  let grid = grids.get(plan);
  if (!grid) {
    grid = new Map();
    for (const item of plan) {
      if (item.anchored) continue;
      const { min, max } = item.box;
      for (let i = cell(min.x - 4); i <= cell(max.x + 4); i++) {
        for (let j = cell(min.z - 4); j <= cell(max.z + 4); j++) {
          const k = key(i, j);
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(item);
        }
      }
    }
    grids.set(plan, grid);
  }
  return grid.get(key(cell(point.x), cell(point.z))) || empty;
}

const local = new V(),
  inverse = new Quaternion();
export function propContact(part, point, radius, normal) {
  if (part.box.distanceToPoint(point) >= radius) return 0;
  local.subVectors(point, part.start).applyQuaternion(inverse.copy(part.rot).invert());
  const { x, y, z } = part.size;
  normal.set(clamp(local.x, -x, x), clamp(local.y, -y, y), clamp(local.z, -z, z)).sub(local);
  const distance = normal.length();
  if (distance >= radius) return 0;
  if (distance > 1e-6) normal.divideScalar(distance);
  else {
    // A buried hand can still push against the nearest interior face.
    const a = x - Math.abs(local.x),
      b = y - Math.abs(local.y),
      c = z - Math.abs(local.z);
    const axis = a < b && a < c ? "x" : b < c ? "y" : "z";
    normal.set(0, 0, 0);
    normal[axis] = -Math.sign(local[axis]) || 1;
  }
  normal.applyQuaternion(part.rot);
  return radius - distance;
}
