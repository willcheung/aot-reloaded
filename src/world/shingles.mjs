import { clamp, pi, random } from "../shared.mjs";

export const isSlate = (b) => b.type === 3 && Math.sin(b.x * b.z) > 0.13;

// One frame for intact shingles, local breaks and whole detached panels.
export function roofFrame(b) {
  const swap = b.axis === "x";
  const width = swap ? b.w : b.d;
  const length = swap ? b.d : b.w;
  const half = width * 0.5 + 0.32;
  return {
    swap,
    width,
    length,
    half,
    ridge: length + 0.73,
    yaw: swap ? pi / 2 : 0,
    angle: Math.atan2(b.rise, half),
    span: Math.hypot(half, b.rise),
  };
}

// The surface of the visible tile shell extends beyond the collision
// prism. Boots and blade tips must follow the same pitch.
export function tilePlane(b) {
  const { swap, half, ridge, angle } = roofFrame(b);
  return {
    x: b.x,
    z: b.z,
    swap,
    half,
    end: ridge * 0.5,
    slope: b.rise / half,
    eave: b.h,
    top: b.h + b.rise + 0.072 / Math.cos(angle) - 0.025,
  };
}

// A roof can take several small blows before giving way. Only a strike
// near the supporting wall sends a crack down into the facade.
export function markSurface(b, shapes, piece, crack) {
  for (const mark of b.frame?.marks ?? [b]) {
    const { point, normal } = mark;
    const load = mark.energy ?? b.stress;
    if (normal.y > 0.12 && point.y > b.h - 0.24) {
      brokenTiles(b, point, load, shapes, piece);
      if (point.y > b.h + 0.34) continue;
    }
    crack(point, load, point.distanceToSquared(b.point) > 2.25);
  }
}

// Expose split battens under the displaced tile courses. The visible
// roof overhangs the solid wall and carries a 144 mm thick clay shell.
// Stamp onto that outer face, in the same ridge frame as the city mesh.
function brokenTiles(b, point, energy, { clay, beam, decks }, piece) {
  const { swap, half, ridge, yaw, angle } = roofFrame(b);
  const edge = ridge * 0.5;
  const pitch = Math.cos(angle);
  const u = swap ? b.z - point.z : point.x - b.x;
  const v = swap ? point.x - b.x : point.z - b.z;
  const rand = random(Math.floor(point.x * 2513 + point.y * 197 + point.z * 83));
  const reach = clamp(0.76 + 0.21 * Math.sqrt(energy), 0.98, 1.94);
  const span = reach * 0.36 * pitch;
  const tileTint = isSlate(b) ? 0x7ebad5 : 0xeeb698;
  for (let i = -2; i <= 2; i++) {
    const t = v + i * span;
    if (Math.abs(t) > half) continue;
    const s = Math.sign(t) || 1;
    // Trim a run at the ridge and at the eaves instead of suspending
    // fragments above the other side or outside the building.
    const lo = Math.max(0, Math.abs(t) - span * 0.52);
    const hi = Math.min(half, Math.abs(t) + span * 0.52);
    const offset = (s * (lo + hi)) / 2;
    const rise = b.h + b.rise * (1 - Math.abs(offset) / half) - 0.025 + 0.072 / pitch;
    const width = reach * (1 - i * i * 0.159);
    const left = Math.max(-edge, u - width * (0.65 + rand() * 0.43));
    const right = Math.min(edge, u + width * (0.65 + rand() * 0.43));
    if (right <= left) continue;
    function place(shape, tint, center, length, height, depth, lift, tilt = 0, roll = 0) {
      const x = b.x + (swap ? offset : center);
      const z = b.z + (swap ? -center : offset);
      piece(shape, tint, x, rise + lift, z, length, height, depth, angle * s + tilt, yaw, roll);
    }
    const depth = (hi - lo) / pitch;
    const length = right - left;
    place(decks, 0x271b17, (left + right) / 2, length, 0.047, depth, 0);
    if (i % 2 === 0) {
      const strip = length * (0.47 + rand() * 0.39);
      const start = i === 0 ? right - strip : left;
      place(beam, 0xc59b7b, start + strip / 2, strip, 0.052, depth * 0.42, 0.042, 0.12);
    }
    for (const side of [-1, 1]) {
      const width = 0.29 + 0.24 * rand();
      const center = (side < 0 ? left : right) + side * width * (rand() - 0.62);
      if (Math.abs(center) + width * 0.5 > edge) continue;
      const tint = rand() < 0.32 ? 0xffefd8 : tileTint;
      place(
        clay,
        tint,
        center,
        width,
        0.119,
        depth,
        0.102,
        s * (rand() - 0.48) * 0.69,
        -side * (0.17 + rand() * 0.39),
      );
    }
  }
}
