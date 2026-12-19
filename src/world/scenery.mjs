// Small solid scenery isn't a height field. A scout can pass under an
// awning, meet the leading edge, or land on top. Keep those volumes
// separate from the building/terrain support queried by titans and debris.
import { V, clamp, random } from "../shared.mjs";
import { launch, roofs } from "./ward.mjs";
import { trees, stemRadius, scatterStones, parapets } from "./grove.mjs";
import { market } from "./market.mjs";
import { scatterForest, rings } from "./forest-plan.mjs";

const { min, max, abs, sin, cos, floor, hypot, sqrt } = Math;
const radius = 0.32,
  skin = 0.001,
  size = 6;
const cache = new WeakMap();
const key = (i, j) => i + j * 100;
const cell = (n) => floor(n / size);
const empty = [];
function build(layout) {
  const cells = new Map();
  function add(o, r) {
    const reach = r + radius + 0.08;
    for (let i = cell(o.x - reach); i <= cell(o.x + reach); i++)
      for (let j = cell(o.z - reach); j <= cell(o.z + reach); j++) {
        const k = key(i, j);
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(o);
      }
  }
  const round = (x, z, r, lo, hi, extra) => add({ x, z, r, lo, hi, ...extra }, r);
  function box(x, z, w, d, lo, hi, yaw = 0, extra) {
    const c = cos(yaw),
      s = sin(yaw);
    add({ x, z, w: w * 0.5, d: d * 0.5, lo, hi, c, s, ...extra }, hypot(w, d) * 0.5);
  }
  if (layout === market) {
    for (const tree of trees) round(tree.x, tree.z, stemRadius(tree), 0, tree.h * 0.79, { tree });
    parapets(launch.y, (_, x, y, z, w, h, d) => box(x, z, w, d, y - h / 2, y + h / 2));
    for (const [owner, r] of roofs)
      if (r.balcony) {
        const z = owner.z + owner.d * 0.5 + 0.53,
          y = owner.h * 0.394;
        box(owner.x, z, 3.82, 1.2, y - 0.14, y + 0.14, 0, { balcony: owner });
        box(owner.x, z + 0.51, 3.78, 0.066, y + 0.06, y + 1.05, 0, { balcony: owner });
      }
    for (const shop of market.stock)
      for (const part of shop.chunks) {
        const { start: v, size: a, yaw, box: b, type, geo } = part;
        if (geo === "stone") continue; // Fruit travels with the counter.
        if (type === "cask") round(v.x, v.z, a.x, b.min.y, b.max.y, { shop });
        else {
          // Tie each row of canvas panels to its actual slope, leaving the
          // space below the canopy open. The perimeter posts stay solid.
          const tilt = part.pieces[0].values[7];
          const roof = geo === "cloth" && tilt > 0.2;
          const lo = roof ? v.y - a.y : b.min.y,
            hi = roof ? v.y + a.y : b.max.y;
          box(v.x, v.z, a.x * 2, a.z * 2 * (roof ? cos(tilt) : 1), lo, hi, yaw, {
            shop,
            slope: roof ? -Math.tan(tilt) : 0,
          });
        }
      }
    for (const {
      values: [, x, y, z, w, h, d, , yaw],
      geo,
      facade,
    } of market.fixed) {
      if (geo === "plank" && facade) box(x, z, w, d, y - h / 2, y + h / 2, yaw, { facade });
      if (geo === "wall") box(x, z, w, d, y - h / 2, y + h / 2, yaw);
    }
    scatterStones(
      random(1048366257),
      false,
      (_, x, y, z, r, h, d, tilt, yaw) => {
        const top = y + hypot(h * cos(tilt), d * sin(tilt)) * 0.94;
        if (top > 0.15) box(x, z, 1.58 * r, 1.61 * d, 0, top, yaw, { rock: true });
      },
      (x, y, z, w, h, d, _, yaw, roll) => box(x, z, w, d, 0, y + h * 0.5, yaw, { roll: Math.tan(roll) }),
    );
  } else {
    scatterForest(layout, {
      trunk(tree) {
        round(tree.x, tree.z, tree.radius * 1.55, tree.y - 2, tree.y + 7.4, { flare: tree });
      },
      boulder(x, y, z, r, a, h, sx, sz) {
        if (h > 0.22) box(x, z, r * sx * 1.91, r * sz * 1.91, y, y + h, 0, { rock: true });
      },
      branch(a, b, r) {
        // Three tapered sections follow the actual arc of the bark mesh.
        let last = a;
        for (let i = 1; i <= 3; i++) {
          const t = i / 3,
            end = a.clone().lerp(b, t);
          end.y += sin(t * 3.14) * r * 0.49;
          const mid = last.clone().lerp(end, 0.5);
          const rod = limb(last, end, r * (1.02 - 0.92 * (t - 1 / 6)));
          add(
            { x: mid.x, z: mid.z, rod, lo: min(last.y, end.y) - r, hi: max(last.y, end.y) + r },
            last.distanceTo(end) * 0.5 + r,
          );
          last = end;
        }
      },
    });
  }
  return cells;
}
function limb(a, b, r) {
  const x = b.x - a.x,
    z = b.z - a.z,
    y = b.y - a.y;
  return { a, x, z, y, r, length: x * x + z * z };
}
function field(d) {
  const plan = d.layout || market;
  if (!cache.has(plan)) cache.set(plan, build(plan));
  return cache.get(plan);
}
const near = (grid, x, z) => grid.get(key(cell(x), cell(z))) || empty;
function bark(t, y) {
  const height = y - t.y;
  for (let i = 1; i < rings.length; i++) {
    const [h0, r0] = rings[i - 1],
      [h1, r1] = rings[i];
    if (h1 >= height) return t.radius * (r0 + (r1 - r0) * clamp((height - h0) / (h1 - h0), 0, 1));
  }
  return t.radius;
}

// Local contact interval and outward normal at the closest point.
// Reuse one result through the inner loop, including all high-speed slices.
const c = {};
function circle(x, z, r) {
  const d2 = x * x + z * z;
  if (d2 >= (r + radius) ** 2) return false;
  const d = sqrt(d2);
  c.nx = d > 1e-7 ? x / d : 1;
  c.nz = d > 1e-7 ? z / d : 0;
  c.depth = r + radius - d;
  return true;
}
function rodContact(o, x, z, y, head, rounded = false) {
  const { a, x: dx, y: dy, z: dz, r, length } = o;
  x -= a.x;
  z -= a.z;
  let t = length > 1e-8 ? clamp((x * dx + z * dz) / length, 0, 1) : 0;
  if (rounded && a.y + dy * t > head - radius) {
    // On a sloping branch the point nearest the crown will usually
    // be farther down the branch than its horizontal projection.
    t = clamp((x * dx + z * dz + (head - radius - a.y) * dy) / (length + dy * dy || 1), 0, 1);
  } else if (abs(dy) > 0.0001) {
    // A leaning stem must only block at the height occupied by the scout.
    const lower = (y - a.y - r) / dy,
      upper = (head - a.y + r) / dy;
    if (min(lower, upper) > 1 || max(lower, upper) < 0) return false;
    t = clamp(t, max(0, min(lower, upper)), min(1, max(lower, upper)));
  }
  if (!circle(x - dx * t, z - dz * t, r)) return false;
  const cy = a.y + dy * t;
  c.lo = cy - r;
  c.hi = cy + r;
  return true;
}
function contact(o, d, x, z, y, head) {
  if ((o.shop && d.wrecks.has(o.shop)) || (o.facade && d.changed.get(o.facade)?.course < 3)) return false;
  if (o.balcony && d.changed.get(o.balcony)?.course < 2) return false;
  if (o.rod) return rodContact(o.rod, x, z, y, head, true);
  if (o.tree) {
    const bent = d.timber.get(o.tree);
    if (bent) {
      if (bent.angle !== bent.scoutAngle) {
        const h = o.tree.h * 0.79;
        const a = new V(o.x, 0, o.z);
        bent.rod = limb(
          a,
          a
            .clone()
            .addScaledVector(bent.dir, h * sin(bent.angle))
            .setY(h * cos(bent.angle)),
          o.r,
        );
        bent.scoutAngle = bent.angle;
      }
      return rodContact(bent.rod, x, z, y, head);
    }
  }
  const dx = x - o.x,
    dz = z - o.z;
  c.lo = o.lo;
  c.hi = o.hi;
  if (o.r) {
    if (o.flare) {
      if (y >= o.hi) return false;
      // A sloping root collar redirects a descending body outward.
      c.hi = Infinity;
      return circle(dx, dz, bark(o.flare, y + 0.18));
    }
    if (o.tree) c.hi = Infinity;
    return circle(dx, dz, o.r);
  }
  let u = dx * o.c - dz * o.s,
    v = dx * o.s + dz * o.c;
  if (abs(u) > o.w + radius || abs(v) > o.d + radius) return false;
  if (o.rock) {
    const r = hypot(u / o.w, v / o.d);
    const horizontal = r > 1e-7 ? hypot(u, v) / r : min(o.w, o.d);
    if (!circle(dx, dz, horizontal)) return false;
    const offset = clamp((hypot(u, v) - radius) / horizontal, 0, 1);
    c.hi = o.lo + (o.hi - o.lo) * sqrt(1 - 0.84 * offset * offset);
    return true;
  }
  const a = u - clamp(u, -o.w, o.w),
    b = v - clamp(v, -o.d, o.d),
    dist = hypot(a, b);
  if (dist >= radius) return false;
  if (o.slope) {
    const shift = o.slope * clamp(v, -o.d, o.d);
    c.lo += shift;
    c.hi += shift;
  }
  if (o.roll) c.hi += o.roll * clamp(u, -o.w, o.w);
  let nx, nz;
  if (dist > 0.000001) {
    nx = a / dist;
    nz = b / dist;
    c.depth = radius - dist;
  } else if (o.w - abs(u) < o.d - abs(v)) {
    nx = u < 0 ? -1 : 1;
    nz = 0;
    c.depth = o.w - abs(u) + radius;
  } else {
    nz = v < 0 ? -1 : 1;
    nx = 0;
    c.depth = o.d - abs(v) + radius;
  }
  c.nx = nx * o.c + nz * o.s;
  c.nz = -nx * o.s + nz * o.c;
  return true;
}

// The large pieces of broken cargo remain in the world with their own
// transforms. Small loose splinters can slide underfoot.
function loose(d, x, z) {
  const out = [];
  for (const [tree, b] of d.timber)
    if (abs(tree.x - x) < 13 && abs(tree.z - z) < 13)
      out.push({ x: tree.x, z: tree.z, tree, r: stemRadius(tree), lo: 0, hi: tree.h });
  for (const pieces of d.wrecks.values())
    for (const piece of pieces) {
      const { part, pos, rotation } = piece;
      if (abs(pos.x - x) > 4 || abs(pos.z - z) > 4 || part.size.lengthSq() < 0.3) continue;
      const { x: w, y: h, z: depth } = part.size;
      const up = new V(0, 1, 0).applyQuaternion(rotation);
      const across = new V(1, 0, 0).applyQuaternion(rotation);
      const front = new V(0, 0, 1).applyQuaternion(rotation);
      const rise = abs(up.y) * h + abs(across.y) * w + abs(front.y) * depth;
      const flat = abs(up.y) > 0.6;
      out.push({
        x: pos.x,
        z: pos.z,
        r: clamp(flat ? min(w, depth) : min(w, h), 0.12, 0.61),
        lo: pos.y - rise,
        hi: pos.y + rise,
      });
    }
  return out;
}

export function sweepScenery(d, p, end) {
  if (d.arena) return 0;
  const grid = field(d),
    { pos, vel } = p;
  const height = 1.76 - 0.68 * (p.slide || 0) - 0.34 * (p.diving || 0);
  const extra =
    !d.layout && (d.timber.size || d.wrecks.size) && min(pos.y, end.y) < 15 ? loose(d, end.x, end.z) : empty;
  const count = max(1, Math.ceil(max(hypot(end.x - pos.x, end.z - pos.z), abs(end.y - pos.y)) / 0.206));
  let dx = (end.x - pos.x) / count,
    dy = (end.y - pos.y) / count,
    dz = (end.z - pos.z) / count;
  let x = pos.x,
    y = pos.y,
    z = pos.z,
    support = 0;
  for (let i = 0; i < count; i++) {
    const prev = y;
    x += dx;
    y += dy;
    z += dz;
    const upper = max(prev, y) + height,
      lower = min(prev, y);
    const step = p.ground ? 0.266 : 0.052;
    const items = near(grid, x, z);
    let list = extra.length ? items.concat(extra) : items;
    if (d.bellFrame && upper > launch.y && abs(z - 68) < 4 && abs(x) < 4)
      list = list.concat(d.bellFrame.obstacles);
    const tank = d.supply;
    if (tank && !tank.spent && abs(tank.pos.x - x) < 1 && abs(tank.pos.z - z) < 1)
      list = list.concat(tank.collider);
    for (let iter = 0; iter < 4; iter++) {
      support = 0;
      let pushed = false;
      for (const o of list) {
        if (o.lo > upper + 0.03 || o.hi < lower - 0.48) continue;
        if (!contact(o, d, x, z, max(0, lower), upper)) continue;
        if (c.hi <= prev + step && c.hi <= max(y, prev) + step) {
          support = max(support, c.hi);
          continue;
        }
        // Glance off the underside of a projecting ledge with the rounded
        // crown of the scout capsule. A flat top catches on a few cm of
        // trim forever when a line pulls the scout up alongside a wall.
        // A tree limb has a rounded underside too. Treating its end as
        // a flat ceiling can wedge a reeling Scout against a flared root.
        const bark = o.rod?.r || 0;
        const combined = radius + bark;
        const below = c.lo + bark - (y + height - radius);
        if (below > 0 && c.depth < combined && !o.tree) {
          const out = combined - c.depth;
          const dist = hypot(out, below);
          if (dist >= combined) continue;
          // On a solid floor the capsule cannot resolve a low overhang
          // (notably the swinging rim) by moving its feet into the deck.
          if (
            (p.ground && dy <= 0 && y >= pos.y - skin) ||
            (o.rod && y < ((combined - dist + skin) * below) / dist)
          ) {
            c.depth = sqrt(combined * combined - below * below) - out;
          } else {
            const nx = (c.nx * out) / dist,
              nz = (c.nz * out) / dist,
              ny = -below / dist;
            const push = combined - dist + skin;
            x += push * nx;
            y += push * ny;
            z += push * nz;
            const incoming = min(0, vel.x * nx + vel.y * ny + vel.z * nz);
            const stepIn = min(0, dx * nx + dy * ny + dz * nz);
            vel.x -= nx * incoming;
            vel.y -= ny * incoming;
            vel.z -= nz * incoming;
            dx -= nx * stepIn;
            dy -= ny * stepIn;
            dz -= nz * stepIn;
            pushed = true;
            continue;
          }
        }
        if (prev + height <= c.lo + 0.013) {
          if (y + height > c.lo && dy > 0) {
            y = c.lo - height;
            vel.y = min(0, vel.y);
            dy = 0;
          }
          continue;
        }
        if (y >= c.hi || y + height <= c.lo) continue;
        const { nx, nz } = c;
        x += nx * (c.depth + skin);
        z += nz * (c.depth + skin);
        const v = min(0, vel.x * nx + vel.z * nz),
          stepIn = min(0, dx * nx + dz * nz);
        vel.x -= v * nx;
        vel.z -= v * nz;
        dx -= stepIn * nx;
        dz -= stepIn * nz;
        pushed = true;
      }
      if (!pushed) break;
    }
    if (y <= support && dy <= 0) {
      y = support;
      dy = 0;
    }
  }
  end.set(x, y, z);
  return support;
}
