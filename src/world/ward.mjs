import { V, random } from "../shared.mjs";
export const fortification = { segments: 92, radius: 184, depth: 6, height: 51 };
export const limit = 145,
  launch = new V(0, 15.6, 60.12),
  blocks = [],
  towers = [];
export const spawns = [
  [0, 29],
  [36, -2],
  [-36, 0],
  [-36, -36],
  [0, 0],
  [0, -36],
  [0, -72],
];
let rng = random(232021);
function tower(x, z, h) {
  let b = { x, z, w: 8.7, d: 8.7, h, rise: 8.6, tower: true };
  blocks.push(b);
  towers.push(b);
}
function home(x, z, w, d, h, axis) {
  const rise = 2.3 + rng() * 1.9;
  blocks.push({ x, z, w, d, h, rise, axis, type: Math.floor(rng() * 4), tone: 0.7 + rng() * 0.32 });
}
for (let i = -4; i <= 3; i++)
  for (let j = -4; j <= 3; j++) {
    let ox = 36 * i + 18,
      oz = 36 * j + 18;
    let church =
      (i === -2 && j === -1) ||
      (i === 1 && j === -2) ||
      (i === 2 && j === 1) ||
      (i === -1 && j === 2) ||
      (i === -3 && j === 2) ||
      (i === 1 && j === 2) ||
      (i === 0 && j === -4);
    if (church) {
      tower(ox, oz, 26 + rng() * 10);
      continue;
    }
    let width = 19.8 + rng() * 2.7,
      depth = 20.5 + rng() * 3.4;
    if (Math.abs(ox) === 18) width = 16.2;
    if (Math.abs(ox) === 18 && j === 1) ox += Math.sign(ox) * 2.6;
    for (let a of [-1, 1])
      for (let b of [-1, 1]) {
        let x = ox + a * width * 0.251,
          z = oz + b * depth * 0.251;
        let h = 7 + rng() * 6;
        if (Math.abs(x) < 20 && z > 20 && z < 65) h = 8.7 + rng() * 2.4;
        let w = width * 0.5 - rng() * 0.42,
          d = depth * 0.5 - rng() * 0.35;
        home(x, z, w, d, h, rng() > 0.64 ? "z" : "x");
      }
  }
blocks.push({ x: 0, z: 65.5, w: 13.45, d: 12.4, h: launch.y, rise: 0, platform: true });
// Titan Clash clears the centre of the district. The actual outer piers
// can still catch a very tall fighter driven to the edge.
export const arcade = Array.from({ length: 12 }, (_, i) => {
  const angle = ((i + 0.5) * Math.PI) / 6;
  const x = 81 * Math.sin(angle),
    z = 81 * Math.cos(angle);
  return i % 3 === 0
    ? { x, z, w: 8.7, d: 8.7, h: 23 + i, rise: 9, tower: true }
    : { x, z, w: 4, d: 4, h: 19.25, rise: 6.2, pier: true, tower: true };
});
// Collision and tether targeting use the same analytic roof sections as the renderer.
function key(x, z) {
  return (Math.floor(x / 12) + 100) * 300 + Math.floor(z / 12) + 100;
}
function grid(plan) {
  const cells = new Map();
  for (let b of plan) {
    for (let x = b.x - b.w / 2 - 1; x < b.x + b.w / 2 + 13; x += 12)
      for (let z = b.z - b.d / 2 - 1; z < b.z + b.d / 2 + 13; z += 12) {
        let k = key(x, z);
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(b);
      }
  }
  return cells;
}
// Design the roof once. Each fixture is also a small, breakable collider,
// so the camera, landing checks and the masonry agree about its location.
export function designRoof(b, roll) {
  const { w, d, h, rise } = b,
    swap = b.axis === "x",
    len = swap ? d : w,
    width = swap ? w : d;
  const tint = [1, 0.87 + roll() * 0.13, 0.8 + roll() * 0.2, 0.63 + roll() * 0.44];
  function fixture(kind, u, v, a, c, cap, base) {
    return {
      fixture: kind,
      owner: b,
      u,
      v,
      x: b.x + (swap ? v : u),
      z: b.z + (swap ? -u : v),
      w: swap ? c : a,
      d: swap ? a : c,
      h: cap,
      base,
      rise: 0,
    };
  }
  const dormers = [];
  for (const s of [-1, 1])
    if (roll() > 0.56) {
      const u = (roll() - 0.5) * len * 0.6;
      dormers.push({
        ...fixture("dormer", u, s * width * 0.32, 1.84, 1.78, h + rise * 0.43 + 1, h + rise * 0.43 - 0.72),
        side: s,
      });
    }
  const chimney = fixture(
    "chimney",
    (roll() - 0.5) * len * 0.76,
    (roll() - 0.5) * width * 0.68,
    0.82,
    1.021,
    h + rise + 0.975 + roll() * 1.02,
    h,
  );
  return { tint, dormers, chimney, smoke: roll() < 0.091, balcony: b.type === 1 && roll() < 0.5 };
}
const roofRoll = random(1911);
export const roofs = new Map();
const extras = [];
for (const b of blocks)
  if (!b.tower && !b.platform) {
    const design = designRoof(b, roofRoll);
    roofs.set(b, design);
    extras.push(...design.dormers, design.chimney);
  }
// A hit can throw a body past the walkable boundary. Share the skyline
// between physics and rendering so those last roof ridges take contact too.
export const outskirts = [];
const skyline = random(759247);
for (let j = -10; j <= 10; j++)
  for (let i = -10; i <= 10; i++) {
    const x = i * 15.4,
      z = j * 15.4,
      d = Math.hypot(x, z);
    if (d > 177 || d < 154 || Math.max(Math.abs(x), Math.abs(z)) <= 138 || skyline() < 0.21) continue;
    outskirts.push({
      x,
      z,
      w: 13.74,
      d: 13.45,
      h: 8 + skyline() * 13,
      rise: 4,
      axis: skyline() > 0.4 ? "x" : "z",
      type: i % 2 ? 0 : 3,
      tone: 0.8,
      outer: true,
    });
  }
const cells = grid([...blocks, ...extras, ...outskirts]),
  square = grid([...arcade, ...outskirts, ...blocks.filter((b) => Math.hypot(b.x, b.z) >= 87)]);
export function topAt(b, x, z) {
  let dx = Math.abs(x - b.x) / b.w,
    dz = Math.abs(z - b.z) / b.d;
  let offset = b.tower ? Math.max(dx, dz) : b.axis === "x" ? dx : dz;
  return b.h + b.rise * Math.max(0, 1 - 2 * offset);
}
const empty = [];
export function surface(x, z, pad = 0.12, district) {
  const map = district?.arena ? square : cells;
  let h = 0;
  for (let b of map.get(key(x, z)) || empty) {
    if (Math.abs(b.x - x) > b.w * 0.5 + pad || Math.abs(b.z - z) > b.d * 0.5 + pad) continue;
    if (b.fixture && (!district || !district.intact(b))) continue;
    h = Math.max(h, topAt(district?.changed.get(b) || b, x, z));
  }
  return h;
}
export function tether(p, yaw, pitch, side, district) {
  if (district?.arena) return null;
  let f = new V(Math.sin(yaw), 0, -Math.cos(yaw)),
    r = new V(-f.z, 0, f.x);
  let score = Infinity,
    best = null;
  for (let original of blocks) {
    let b = district?.changed.get(original) || original;
    const ridge = district ? district.surface(b.x, b.z, 0) : b.h + b.rise;
    let a = new V(b.x, ridge + 0.14, b.z),
      delta = a.clone().sub(p);
    let d = delta.length();
    if (d < 6 || d > 77) continue;
    let fore = delta.dot(f),
      across = delta.dot(r) * side;
    if (fore < 1 || across < 0.5) continue;
    let value = 1 - ((fore * 0.89 + across * 0.43) * Math.cos(pitch)) / d - (delta.y * Math.sin(pitch)) / d;
    value = value * 52 + Math.abs(d - 29) * 0.22 - Math.min(21, delta.y) * 0.25;
    if (value < score) {
      score = value;
      best = a;
      if (district) best.building = original;
    }
  }
  return best;
}

// The shared street plan is immutable. A run only owns the houses it has hit.
export class District {
  constructor(arena = false) {
    this.arena = arena;
    this.changed = new Map();
    this.broken = new Set();
    this.timber = new Map();
    this.wrecks = new Map();
    this.loose = [];
    this.version = 0;
    this.clock = 0;
  }
  intact(b) {
    return !this.broken.has(b) && !(this.changed.get(b.owner)?.stage >= 2);
  }
  block(b) {
    return this.changed.get(b) || b;
  }
  surface(x, z, pad) {
    return surface(x, z, pad, this);
  }
  tether(p, yaw, pitch, side) {
    return tether(p, yaw, pitch, side, this);
  }
  // Keep lower floors, the bell towers and the departure point load bearing.
  // Impact energy is normalized to one average street Titan's chest.
  hit(b, point, normal, energy) {
    if (this.arena || b.platform || b.tower || b.outer) return 0;
    if (b.fixture) {
      if (energy < 3 || !this.intact(b)) return 0;
      this.broken.add(b);
      this.version++;
      return 1;
    }
    if (energy < 6) return 0;
    const prev = this.changed.get(b);
    const stress = energy + (prev?.stress || 0);
    const stage = stress >= 83 ? 3 : stress >= 36 ? 2 : 1;
    if (prev?.stage === 3) return 0;
    if (stage === prev?.stage) {
      prev.stress = stress;
      return 0;
    }
    this.changed.set(b, {
      ...b,
      stress,
      stage,
      point: point.clone(),
      normal: normal.clone(),
      h: stage === 3 ? b.h * 0.64 : b.h,
      rise: stage >= 2 ? 0 : b.rise,
    });
    this.version++;
    return stage;
  }
}
// Broad phase uses the same grid as the scout. Deduplicate houses that
// cross cell boundaries before traversing the contact spheres.
export function nearby(x0, z0, x1, z1, found, district) {
  if (district?.nearby) return district.nearby(x0, z0, x1, z1, found);
  const map = district?.arena ? square : cells;
  found.clear();
  for (let i = Math.floor(x0 / 12); i <= Math.floor(x1 / 12); i++) {
    for (let j = Math.floor(z0 / 12); j <= Math.floor(z1 / 12); j++) {
      for (const b of map.get((i + 100) * 300 + j + 100) || empty)
        if (!b.fixture || district?.intact(b)) found.add(b);
    }
  }
}
