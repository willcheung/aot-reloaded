import { clamp, smooth } from "../shared.mjs";
import { nearby, topAt } from "../world/ward.mjs";

const sites = new Set();

// Use the wider, flat-footed approach near a broken slab. Look far
// enough ahead that the foot is already on its wider line on landing.
export function brokenGround({ x, z }, height, district) {
  if (!district?.rubble?.size) return false;
  const span = 0.42 * height;
  nearby(x - span, z - span, x + span, z + span, sites, district);
  for (const site of sites) {
    if (
      site.rubble &&
      Math.abs(x - site.x) < span + site.w * 0.5 &&
      Math.abs(z - site.z) < span + site.d * 0.5
    )
      return true;
  }
  return false;
}

// Round off the edge over the width of a contact pad. The foot starts
// to rise as the outer pad touches, before its centre crosses a wall.
function level(b, x, z, pad) {
  const gap = Math.max(Math.abs(x - b.x) - b.w * 0.5, Math.abs(z - b.z) - b.d * 0.5);
  if (gap >= pad) return 0;
  return (b.rubble ? topAt(b, x, z) : b.deck) * smooth(1 - gap / pad);
}

// Sample the heel, arch and ball independently. A narrow pile under the
// arch bears the load even when both ends of the foot overhang it.
export function rubbleFooting(steps, lock, at, h, fx, fz, span) {
  const district = steps.terrain;
  // Jaw leans toward its pads before solving the wrists. Both passes
  // must use the same lift instead of advancing the paw twice.
  if (district && lock.stone && lock.stone.time === steps.sampleTime) return lock.stone;
  const pad = h * 0.012;
  let heel = 0,
    arch = 0,
    ball = 0;
  if (district) {
    const { x, z } = at;
    const tx = x + span * fx,
      tz = z + span * fz;
    nearby(
      Math.min(x, tx) - pad,
      Math.min(z, tz) - pad,
      Math.max(x, tx) + pad,
      Math.max(z, tz) + pad,
      sites,
      district,
    );
    for (const site of sites) {
      const b = site.rubble ? site : district.changed.get(site);
      // Only a fully crushed foundation is walkable. Standing walls
      // remain the responsibility of the clearance solver.
      if (!b || (!b.rubble && (b.course !== 0 || b.deck > h * 0.12))) continue;
      heel = Math.max(heel, level(b, x, z, pad));
      if (!span) continue;
      arch = Math.max(arch, level(b, (x + tx) / 2, (z + tz) / 2, pad));
      ball = Math.max(ball, level(b, tx, tz, pad));
    }
    sites.clear();
  }
  if (!lock.stone && !heel && !arch && !ball) return null;
  const stone = (lock.stone ??= { height: 0, slope: 0, posted: lock.planted });
  stone.time = steps.sampleTime;
  // A sliding slab can arrive underneath an already planted foot.
  // Bound both the ankle bend and its vertical speed in simulation time.
  const shift = 2.4 * steps.dt;
  const slope = span ? clamp((ball - heel) / span, -0.27, 0.27) : 0;
  stone.slope = clamp(slope, stone.slope - shift, stone.slope + shift);
  const rise = stone.slope * span;
  const height = Math.max(heel, arch - rise * 0.5, ball - rise);
  const limit = h * steps.dt * 0.24;
  stone.height = clamp(height, stone.height - limit, stone.height + limit);
  if (!stone.height && !stone.slope) lock.stone = null;
  return lock.stone;
}
