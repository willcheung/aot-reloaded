import { V, clamp, decay, lerp, smooth } from "../shared.mjs";
import { nearby, topAt, limit } from "../world/ward.mjs";
import { breakLine } from "../game/traversal.mjs";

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
export function castLine(district, origin, dir, pilot) {
  if (district.cast) return district.cast(origin, dir, pilot);
  end.copy(origin).addScaledVector(dir, reach + 10);
  nearby(
    Math.min(origin.x, end.x, pilot.x),
    Math.min(origin.z, end.z, pilot.z),
    Math.max(origin.x, end.x, pilot.x),
    Math.max(origin.z, end.z, pilot.z),
    candidates,
    district,
  );
  let distance = reach + 10,
    building;
  for (const original of candidates) {
    const t = intersection(district.block(original), origin, dir, distance);
    if (t < distance) {
      building = original;
      distance = t;
    }
  }
  if (!building || building.outer || distance < 0.15) return null;
  end.copy(origin).addScaledVector(dir, distance);
  const range = end.distanceTo(pilot);
  if (range < 3.4 || range > reach || end.y < 0.6 || Math.hypot(end.x, end.z) > limit + 2) return null;
  // Don't let the over-the-shoulder camera shoot through a nearby rooftop.
  start.copy(pilot);
  start.y += 1.05;
  ray.subVectors(end, start);
  const span = ray.length();
  ray.divideScalar(span);
  for (const b of candidates) {
    if (intersection(district.block(b), start, ray, span) < span - 0.25) return null;
  }
  const hit = end.clone();
  hit.building = building;
  return hit;
}
export function sightline(g, cam) {
  const { p } = g;
  if (g.you || !p.free || p.pin || g.down || p.stun || p.grip || p.tired || p.cable || g.swarm?.shift) {
    p.sight = null;
    return;
  }
  p.sight = castLine(g.district, cam.position, cam.getWorldDirection(ray), p.pos);
}
export function pinLine(g, input, canHook) {
  const { p, district } = g;
  if (!input.pin || !p.free || !canHook || input.hook || input.left || input.right || p.queue || p.assist) {
    if (p.pin) breakLine(p);
    p.pinDown = !!input.pin;
    return;
  }
  if (!p.pinDown && p.sight) {
    p.pin = p.sight;
    p.cable = "roof";
    p.hookTime = 0;
    const dx = p.pin.x - p.pos.x,
      dz = p.pin.z - p.pos.z;
    p.roof.fill(null);
    p.roof[dx * Math.cos(p.view) + dz * Math.sin(p.view) > 0 ? 1 : 0] = p.pin;
    p.pinLength = p.pin.distanceTo(p.pos);
    p.pinBearing = new V(dx, 0, dz).normalize();
    g.emit("roof", p.pin);
  }
  p.pinDown = true;
  if (!p.pin) return;
  if (p.pin.tree) return;
  const a = p.pin,
    b = district.block(a.building);
  if ((b.fixture && !district.intact(b)) || topAt(b, a.x, a.z) < a.y - 0.05) breakLine(p);
}
const axis = new V();
export function reelPin(g, p, input, dt, move) {
  const { vel, pos, pin } = p;
  p.hookTime += dt;
  axis.subVectors(pin, pos);
  axis.y -= 0.91;
  const distance = axis.length();
  const crossed = p.pinBearing.lengthSq() > 0 && axis.dot(p.pinBearing) < 0.35 && pin.y < pos.y + 0.4;
  if (distance < 2.3 || crossed || (distance > p.pinLength + 1.1 && p.hookTime > 0.23)) {
    breakLine(p);
    return;
  }
  p.pinLength = Math.min(p.pinLength, distance);
  axis.divideScalar(distance);
  const radial = vel.dot(axis);
  const strength = smooth(p.hookTime / 0.119);
  const speed = clamp(distance * 2.7, 16, 37) * (1 + input.z * 0.23);
  // Reel along the line, preserving the velocity perpendicular to it. Keep
  // enough lift at the end for a ledge vault instead of stopping on a wall.
  vel.addScaledVector(axis, (speed - radial) * decay(10.2, dt) * strength);
  vel.addScaledVector(move, 24 * dt);
  const gap = pin.y - pos.y;
  const step = 1 - smooth((distance - 2.5) / 6);
  const vertical = clamp(4 + step * 10 + gap * 0.47, -14, 24);
  if (vel.y < vertical) vel.y = lerp(vel.y, vertical, decay(7.2, dt));
  p.lean = lerp(p.lean, input.x || (p.roof[1] ? 0.64 : -0.64), decay(8, dt));
}
