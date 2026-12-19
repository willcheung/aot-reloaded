// A four-post timber frame on each storey. Loads are in the game’s normal
// impact-energy units. A floor can bridge one missing corner. When the
// next post fails, the deck and everything above it lose their support.
// This is evaluated on contact only, never on the render clock.
import { clamp } from "../shared.mjs";

const capacity = [600, 295, 83];

export function cornerShare(b, x, z, corner) {
  const u = clamp((x - b.x) / b.w, -0.5, 0.5);
  const v = clamp((z - b.z) / b.d, -0.5, 0.5);
  return (0.5 + (corner & 1 ? u : -u)) * (0.5 + (corner & 2 ? v : -v));
}

function deposit(row, shares, energy, missing) {
  // The joists distribute a quarter of the strike over the whole floor.
  // At a broken corner the two adjacent lintels carry its share, so a
  // repeat hit there can pull down an otherwise undamaged neighbouring bay.
  for (let i = 0; i < 4; i++) {
    const force = energy * (0.0625 + 0.75 * shares[i]);
    if (!(missing & (1 << i))) row[i] += force;
    else {
      row[i ^ 1] += force * 0.5;
      row[i ^ 2] += force * 0.5;
    }
  }
}

export function loadFrame(b, previous, point, normal, energy, levels, standing = 3) {
  const frame = previous || {
    wear: capacity.map(() => new Float64Array(4)),
    lost: 0,
    floors: 3,
    marks: [],
  };
  frame.floors = Math.min(frame.floors, standing);
  const shares = [0, 1, 2, 3].map((i) => cornerShare(b, point.x, point.z, i));
  const height = point.y / b.h;
  // A lateral hit cuts across short posts below a heavy floor. A top
  // strike works down through several complete rows of bracing instead.
  const side = (1 - Math.abs(normal.y)) ** 2;
  const row = height < levels[1] ? 0 : height < levels[2] ? 1 : 2;
  let fresh = false;
  for (let i = Math.min(row, frame.floors - 1); i >= 0; i--) {
    const wear = frame.wear[i];
    const direct = i === row ? side * (1 - clamp(height, 0, 1)) : 0;
    const load = energy * (1 + 5.5 * direct);
    deposit(wear, shares, load / (0.52 * capacity[i]), frame.lost >>> (4 * i));
    let remaining = 4;
    for (let j = 0; j < 4; j++) {
      if (wear[j] < 1) continue;
      const flag = 1 << (4 * i + j);
      if (!(frame.lost & flag)) fresh = true;
      frame.lost |= flag;
      remaining--;
    }
    if (remaining < 3) frame.floors = i;
  }
  // Retain the footprint of distinct hits instead of teleporting all
  // the cracks to the last point of contact. One run owns only four
  // such decals per house, even in a very long Swarm session.
  const near = frame.marks.find(
    (m) => m.point.distanceToSquared(point) < 2.25 && m.normal.dot(normal) > 0.75,
  );
  if (near) {
    if (energy > near.energy * 1.25) fresh = true;
    near.energy = Math.max(near.energy, energy);
  } else {
    if (frame.marks.length === 4) frame.marks.shift();
    frame.marks.push({ point: point.clone(), normal: normal.clone(), energy });
    fresh = true;
  }
  return { frame, fresh };
}

// Destruction reaches overhanging material first. A surviving corner
// holds its panels briefly while the sheared edge is already in motion.
export function supportAt(b, frame, x, z, course) {
  if (!frame) return 1;
  const wear = frame.wear[Math.min(course, 2)];
  let strength = 0;
  for (let i = 0; i < 4; i++) {
    strength += cornerShare(b, x, z, i) * Math.max(0, 1 - wear[i]);
  }
  return strength;
}
