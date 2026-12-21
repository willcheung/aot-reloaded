import { nearby } from "../world/ward.mjs";
import { smooth } from "../shared.mjs";
import { secondsToLanding } from "../world/approach.mjs";

// Hold a closer over-the-shoulder shot through a clean arc. Open the
// lens before foot contact, or as soon as the player aims a hook.
export function followArc(g, locked, still, speed) {
  const p = g.p;
  if (
    still ||
    locked ||
    !p.free ||
    !p.grappleAssist ||
    !p.hookAssist ||
    g.trial ||
    p.pin ||
    p.lookHold ||
    p.pass ||
    p.ready ||
    p.stun ||
    p.cable === "titan"
  )
    return null;
  if (p.ground || speed <= 11) return 0;
  return p.air * smooth((speed - 11) / 18) * smooth(secondsToLanding(p, g.district) / 0.39);
}

// A raised boom can look straight across a ridge even while the
// trailing leg is still dipping below it. Keep the silhouette inside
// the lower edge by pitching down. Preserve the orbit and heading.
export function frameBoots(eye, focus, anchor, fov, weight) {
  const x = focus.x - eye.x,
    y = focus.y - eye.y,
    z = focus.z - eye.z;
  const flat = Math.hypot(x, z);
  if (!weight || flat < 1e-6) return;
  const depth = ((anchor.x - eye.x) * x + (anchor.z - eye.z) * z) / flat;
  if (depth <= 0.08) return;
  const height = anchor.y - eye.y;
  const pilot = Math.atan2(height, depth);
  const pitch = Math.atan2(y, flat);
  const margin = Math.asin(Math.min(0.75, 1.03 / Math.hypot(height, depth)));
  const edge = Math.atan(0.89 * Math.tan((fov * Math.PI) / 360));
  const excess = pitch - pilot - Math.max(0.03, edge - margin);
  // Join the unconstrained track with a continuous slope at the edge.
  const band = 0.087;
  if (excess <= -band) return;
  const angle = pitch - weight * (excess > band ? excess : (excess + band) ** 2 / (4 * band));
  const length = Math.hypot(y, flat);
  const scale = (length * Math.cos(angle)) / flat;
  focus.set(eye.x + x * scale, eye.y + length * Math.sin(angle), eye.z + z * scale);
}

// A camera on the opposite slope can clear the waist and still
// hide the landing behind the half-round caps. Solve for the eye
// height required to see the boot on the downslope, allowing a
// small margin for the tiles on either side of the centreline.
const underfoot = {};
export function acrossRidge(district, feet, eye, velocity) {
  if (district.trunks || district.arena || feet.y < 2) return 0;
  const level = district.surface(feet.x, feet.z, 0.29, underfoot);
  const b = underfoot.support;
  if (!b?.rise || b.tower || b.fixture || b.rubble || feet.y < level - 0.18) return 0;
  const axis = b.axis === "x" ? "x" : "z";
  // At a sprint project both ends of the boom through the next
  // tenth of a second, including the change of pitch at the apex.
  const delta = feet[axis] - b[axis];
  const start = delta + (velocity ? Math.max(-1.12, Math.min(1.12, velocity[axis] * 0.105)) : 0);
  const span = feet[axis] - eye[axis];
  if (start * span <= 0 || Math.abs(span) < 0.01) return 0;
  const t = start / span;
  // Fade in just before the eye crosses the apex. A near-vertical
  // sight line to a scout already astride the seam needs no lift.
  const amount =
    smooth((Math.abs(span) - Math.abs(start) + 0.27) / 0.51) * smooth((Math.abs(start) - 0.13) / 0.45);
  if (!amount) return 0;
  const drop = velocity ? ((Math.abs(start) - Math.abs(delta)) * 2 * b.rise) / (axis === "x" ? b.w : b.d) : 0;
  const boot = feet.y + 0.14;
  const gap = b.h + b.rise + 0.642 + drop - (boot + (eye.y - boot) * t);
  return amount * Math.min(2.26, Math.max(0, gap / t));
}

const buildings = new Set();
// The scout can skim past a chimney while the offset over her right
// shoulder would hit it. Slide the boom toward her clear path before
// it retracts. The ordinary wall sweep still gets the final say.
export function fixtureOffset(district, anchor, right, velocity, shoulder, range, locked = false) {
  if (district.trunks || district.arena || (locked && anchor.y < 4)) return 0;
  const { x, y, z } = anchor;
  const extent = range + (locked ? 6.1 : 3.2);
  nearby(x - extent, z - extent, x + extent, z + extent, buildings, district);
  let blend = 0,
    wall = 0,
    retreat = 0;
  const drop = locked ? Math.min(2.94, Math.max(0, -velocity.y * 0.152)) : 0;
  for (const b of buildings) {
    if ((b.fixture && y < 4) || b.h < y - 0.6 - drop || b.base > y + 3.4) continue;
    const rx = b.x - x,
      rz = b.z - z;
    const lateral = rx * right.x + rz * right.z;
    const width = 0.5 * (Math.abs(right.x) * b.w + Math.abs(right.z) * b.d);
    const depth = rz * right.x - rx * right.z;
    const approach = right.z * velocity.x - right.x * velocity.z;
    // A wall parallel to the flight path will swallow a right-shoulder
    // camera before the hip reaches it. Slide into the street on the
    // existing shoulder spring. The lens still sweeps all geometry.
    if (!b.fixture) {
      if (locked || b.rubble || lateral < width - 2.9) continue;
      const half = 0.5 * (Math.abs(right.z) * b.w + Math.abs(right.x) * b.d);
      const cross = Math.max(0, right.x * velocity.x + right.z * velocity.z);
      const lead = Math.max(1.28, Math.min(7.5, 0.26 * approach));
      const margin = 1.28 + Math.min(5.2, cross * 0.26);
      const along = smooth((depth + half + lead) / lead) * smooth((range + half - depth + 1.6) / 1.4);
      const near = smooth((width + shoulder + margin - lateral) / margin);
      const high = smooth((b.h - y + 0.6) / 1.16);
      // Crossing the end of the wall can hide a stationary lens behind
      // its corner. Keep the sightline tangent until the boom is clear.
      const behind = depth - half;
      const across = width - lateral;
      const sight = (across + 0.27 + cross * 0.16) / Math.max(0.48, behind - 0.22 + approach * 0.16);
      const angle = smooth((behind + 0.78) / 0.9) * smooth((2.9 - across) / 1.45);
      const extra = angle * Math.min(range * 0.96, Math.max(0, sight * range - 0.28));
      const edge = smooth((0.12 - across) / 0.23);
      wall = Math.max(wall, along * near * high * ((shoulder + 0.37) * Math.max(angle, edge) + extra));
      continue;
    }
    if (locked) {
      // With a target lock the scout can travel backwards and carry
      // the lens into a chimney first. Anticipate both sides of the
      // corner, including the lateral component of the approach.
      const back = Math.min(4.2, Math.max(0, -0.21 * approach));
      const slide = Math.min(2.7, Math.max(0, 0.228 * (right.x * velocity.x + right.z * velocity.z)));
      const depthWeight = smooth((depth + 0.7) / 1.65) * smooth((range + 1.68 + back - depth) / 1.92);
      const sideWeight =
        smooth((lateral - width + 0.83) / 0.7) * smooth((shoulder + width + 0.87 + slide - lateral) / 1.28);
      const vertical = smooth((b.h - y + 0.6 + drop) / (1.58 + drop * 0.55));
      retreat = Math.max(retreat, (shoulder + 1.69) * depthWeight * sideWeight * vertical);
      continue;
    }
    // A fast diagonal over a chimney reaches the opposite corner
    // before the shoulder spring can react to the current position.
    const cross = Math.max(0, right.x * velocity.x + right.z * velocity.z);
    const diagonalSpeed = cross * smooth((cross - 0.5 * approach) / 9);
    const reach = Math.min(5.4, diagonalSpeed * 0.18);
    if (lateral < width - 0.16 - reach || lateral > shoulder + width + 0.73 + reach) continue;
    const lead = Math.max(2.1, Math.min(5.85, 0.47 * approach));
    const ahead = smooth((depth + lead + 1.39) / lead);
    const past = 1 - smooth((depth - range - 0.36) / 1.55);
    const above = smooth((b.h - y + 0.6) / 1.51);
    const aside = smooth((width + shoulder + reach + 0.73 - lateral) / (0.83 + 0.28 * reach));
    const diagonal = smooth((reach - 0.41) / 2.86);
    const hold = smooth((lateral - width + 0.25 + 0.55 * reach) / Math.max(0.08, 0.35 * reach));
    blend = Math.max(blend, ahead * past * above * aside * hold * (1 + diagonal * 1.82));
  }
  return locked ? -retreat : -Math.max((shoulder + 0.19) * blend, wall);
}

// A changing sight line can drive the camera sideways into a gable
// while the player moves along a clear street. Sample the leading
// corner along the lens velocity, not just the actor's velocity.
export function eaveLift(district, eye, velocity) {
  if (velocity.lengthSq() < 0.25) return 0;
  let height = 0;
  for (let i = 1; i <= 6; i++) {
    const t = i / 40;
    const wall = district.surface(eye.x + velocity.x * t, eye.z + velocity.z * t, 0.23);
    const lift = wall + 0.29 - (eye.y + velocity.y * t);
    // A tall wall needs the ordinary retraction, not a high shot.
    if (lift > 0 && lift < 4.6) height = Math.max(height, Math.min(3.8, lift) * smooth(1 - t / 0.17));
  }
  return height;
}

// If a neck rolls to rest just outside a gable, going higher alone
// would require looking almost straight down. Begin the sideways move
// during the fall. The ordinary sweep still checks both lines of sight.
export function neckAtEave(district, neck, eye, hit, offset) {
  const roof = district.surface(neck.x, neck.z, 0.87, hit);
  const b = hit.support;
  if (!b?.rise || b.fixture || b.tower || b.rubble || roof < neck.y - 0.46) return;
  const dx = Math.abs(neck.x - b.x) - b.w / 2;
  const dz = Math.abs(neck.z - b.z) - b.d / 2;
  const axis = dx > dz ? "x" : "z";
  const gap = Math.max(dx, dz);
  if (gap <= 0) return;
  const sign = Math.sign(neck[axis] - b[axis]);
  const cross = sign * (neck[axis] - eye[axis]);
  const amount = smooth((roof - neck.y + 0.46) / 0.88) * smooth((0.87 - gap) / 0.48);
  const room = (Math.max(0, eye.y - neck.y) * Math.max(0, gap - 0.143)) / Math.max(0.2, roof - neck.y + 0.19);
  offset[axis] = sign * amount * Math.min(3.78, Math.max(0, cross - room));
}

// Evaluate the path of the pilot once for each look-ahead interval.
// The whole boom shares this motion. A rising roof catches a falling
// scout before it catches the lens, a wall stops both, and an empty
// street never counts as a wall.
export function projectBoom(path, district, origin, desired, velocity, grounded) {
  const behind = (desired.x - origin.x) * velocity.x + (desired.z - origin.z) * velocity.z < 0;
  const descending = !grounded && velocity.y < -1;
  const speed = Math.hypot(velocity.x, velocity.z);
  for (const sample of path) {
    const t = sample.t;
    sample.dx = velocity.x * t;
    sample.dz = velocity.z * t;
    const dy = velocity.y * t;
    let floor =
      grounded || descending || behind
        ? district.surface(origin.x + sample.dx, origin.z + sample.dz, 0.29)
        : 0;
    const step = 2 * speed * t;
    sample.blocked = behind && floor > origin.y + dy + 0.58 && floor - origin.y > Math.min(step, 1.65);
    // At a glancing contact movement stops the component into the wall.
    // The scout can still travel along its face. Retain that forecast
    // to start retracting before the sightline meets the next corner.
    if (sample.blocked && !district.trunks && speed > 9) {
      const alongX = Math.abs(velocity.x) > Math.abs(velocity.z);
      const dx = alongX ? sample.dx : 0,
        dz = alongX ? 0 : sample.dz;
      const across = Math.abs(alongX ? velocity.z : velocity.x);
      if (across < 0.49 * speed) {
        const side = district.surface(origin.x + dx, origin.z + dz, 0.29);
        if (side < origin.y + dy + 0.28) {
          floor = side;
          sample.blocked = false;
          sample.dx = dx;
          sample.dz = dz;
        }
      }
    }
    const lift =
      floor && floor - origin.y < step ? Math.max(0, floor + 1.05 - origin.y - (descending ? dy : 0)) : 0;
    sample.height = dy + lift;
  }
}
