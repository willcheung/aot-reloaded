import { V, clamp, decay, lerp, smooth } from "../shared.mjs";
import { sideAnchor } from "../world/anchors.mjs";
import { topAt } from "../world/ward.mjs";

import { breakLine } from "./traversal.mjs";

// Line lifetime belongs to a physical anchor, independently for each hand.
// Passing a ridge, stalling against a wall, or losing the surface ends the
// pull. Another key press is the only way to spend gas on the next line.
const axis = new V(),
  target = new V();
function rigLine(p, anchor) {
  const delta = axis.subVectors(anchor, p.pos);
  delta.y -= 0.91;
  const range = delta.length();
  const bearing = delta.clone().setY(0);
  if (bearing.lengthSq() < 1) bearing.setScalar(0);
  else bearing.normalize();
  anchor.line = { bearing, closest: range, age: 0, stalled: 0, duration: 0.52 + range / 22 };
  return anchor;
}

function inTension(g, a, dt) {
  const { district, p } = g;
  if (a.tree && district.timber.has(a.tree)) return false;
  if (a.building) {
    const b = district.block(a.building);
    if ((b.fixture && !district.intact(b)) || topAt(b, a.x, a.z) < a.y - 0.18) return false;
  }
  const line = a.line;
  if (!line) return false;
  const d = axis.subVectors(a, p.pos);
  d.y -= 0.91;
  const range = d.length();
  line.age += dt;
  if (range < 2.25 || line.age > line.duration) return false;
  if (line.bearing.lengthSq() && d.dot(line.bearing) < 0.35 && (a.tree || d.y < 1)) return false;
  if (range + 0.05 < line.closest) {
    line.stalled = 0;
    line.closest = range;
  } else line.stalled += dt;
  return line.stalled < 0.34 && (line.age < 0.23 || range < line.closest + 1.1);
}

export function swing(g, p, input, dt, f, r, press) {
  target.setScalar(0);
  let count = 0;
  for (let i = 0; i < 2; i++) {
    const held = i === 0 ? input.left : input.right;
    if (!held) p.roof[i] = null;
    else if (press & (1 << i)) {
      p.roof[i] = null;
      const a = sideAnchor(g.district, p, i * 2 - 1);
      if (a) {
        p.roof[i] = rigLine(p, a);
        g.emit("roof", a);
      }
    }
    const a = p.roof[i];
    if (!a) continue;
    if (!inTension(g, a, dt)) {
      p.roof[i] = null;
      continue;
    }
    target.add(a);
    count++;
  }
  if (!count) return false;
  target.multiplyScalar(1 / count);
  axis.subVectors(target, p.pos);
  axis.y -= 0.91;
  const distance = axis.length();
  if (distance < 2.25) {
    p.roof.fill(null);
    return false;
  }
  if (p.cable !== "roof") p.hookTime = 0;
  p.cable = "roof";
  // Catch the shot during a dash. The burst keeps its velocity until
  // it ends, then the tension takes over from that moving position.
  if (p.dash) return true;
  const t = p.hookTime;
  p.hookTime += dt;
  const { vel } = p;
  axis.divideScalar(distance);
  // Take up slack progressively. Only pull inward; the tangential velocity
  // belongs to the scout. One brief launch impulse clears the lip, then
  // gravity bends the arc down even if the player holds the key.
  const tension = smooth(p.hookTime / 0.125);
  const speed = clamp(distance * 2.7, 17, 36) * (1 + 0.24 * input.z);
  const inward = Math.max(0, speed - vel.dot(axis)) * decay(8.8, dt) * tension;
  vel.addScaledVector(axis, inward);
  vel.addScaledVector(r, 28 * dt * input.x).addScaledVector(f, 20 * dt * input.z);
  const lift = smooth(p.hookTime / 0.24) - smooth(t / 0.24);
  vel.y += lift * clamp(15.5 - 22 * axis.y, 0, 19) - 23 * dt;
  if (g.district.skirt) g.district.skirt(p.pos, vel, p.roof[1] ? -1 : 1);
  p.lean = lerp(p.lean, input.x || Number(!!p.roof[1]) - Number(!!p.roof[0]), decay(7, dt));
  return true;
}

// An aimed grapple and a precision shot share the same reel.
export function attachPin(g, point, primary) {
  const { p } = g;
  p.pin = rigLine(p, point);
  p.primaryPin = primary;
  p.cable = "roof";
  p.hookTime = 0;
  const dx = point.x - p.pos.x,
    dz = point.z - p.pos.z;
  p.roof.fill(null);
  p.roof[dx * Math.cos(p.view) + dz * Math.sin(p.view) > 0 ? 1 : 0] = p.pin;
  g.emit("roof", p.pin);
}

export function pinLine(g, input, canHook) {
  const { p } = g;
  const precise = input.pin && p.free && !input.hook && !input.left && !input.right;
  const primary = input.hook && p.primaryPin;
  if (p.pin && (!canHook || p.queue || p.assist || !(p.primaryPin ? primary : precise))) breakLine(p);
  if (precise && canHook && !p.pinDown && p.sight && !p.queue && !p.assist) attachPin(g, p.sight, false);
  p.pinDown = !!input.pin;
}

export function reelPin(g, p, input, dt, move) {
  const { vel, pos, pin } = p;
  p.hookTime += dt;
  if (!inTension(g, pin, dt)) {
    breakLine(p);
    return;
  }
  axis.subVectors(pin, pos);
  axis.y -= 0.91;
  const distance = axis.length();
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
  if (pin.tree && g.district.skirt) g.district.skirt(pos, vel, p.roof[1] ? -1 : 1);
  p.lean = lerp(p.lean, input.x || (p.roof[1] ? 0.64 : -0.64), decay(8, dt));
}
