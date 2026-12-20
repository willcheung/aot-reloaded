import { V, clamp, decay, lerp, smooth } from "../shared.mjs";
import { rigLine, drawLine } from "./cables.mjs";
import { routeCable } from "../world/rope-guide.mjs";
import { sideAnchor, clearShot } from "../world/anchors.mjs";
import { topAt } from "../world/ward.mjs";

import { breakLine } from "./traversal.mjs";

// Line lifetime belongs to a physical anchor, independently for each hand.
// Passing a ridge, stalling against a wall, or losing the surface ends the
// pull. A forward primary reel may hand off once when clearing a ridge.
const belt = new V();
const axis = new V(),
  target = new V();
function inTension(g, a, dt) {
  const { district, p } = g;
  if (a.tree && district.timber.has(a.tree)) return false;
  if (a.building) {
    const b = district.block(a.building);
    if ((b.fixture && !district.intact(b)) || topAt(b, a.x, a.z) < a.y - 0.18) return false;
  }
  const line = a.line;
  if (!line) return false;
  belt.copy(p.pos);
  belt.y += 0.91;
  const d = axis.subVectors(a, belt);
  const range = d.length();
  line.age += dt;
  if (range < 2.25 || line.age > line.duration) return false;
  if (line.bearing.lengthSq() && d.dot(line.bearing) < 0.35 && (a.tree || d.y < 1)) return false;
  if (line.age < line.flight) {
    line.range = range;
    line.axis.copy(d).divideScalar(range);
  } else if (
    !line.origin?.equals(belt) ||
    line.version !== district.version ||
    line.trees !== district.timber.size
  ) {
    if (!routeCable(district, belt, a)) return false;
  }
  // The hook can be moving away from the pilot while crossing the
  // street. Start measuring a stall only after the clutch engages.
  if (line.age <= line.flight + 0.05 || line.range + 0.05 < line.closest) {
    line.stalled = 0;
    line.closest = line.range;
  } else line.stalled += dt;
  return (
    line.stalled < 0.34 + line.flight && (line.age < 0.28 + line.flight || line.range < line.closest + 1.1)
  );
}

// Resolve again after the body moves, so the wire and the next pull
// agree about the same edge. A change to the district invalidates the
// cached route before the next impulse, even if the pilot didn't move.
export function settleLines(g) {
  const { p, district } = g;
  if (p.cable !== "roof") return;
  belt.copy(p.pos);
  belt.y += 0.91;
  for (let i = 0; i < 2; i++) {
    const a = p.roof[i],
      line = a?.line;
    if (!line || line.age < line.flight) continue;
    if (!routeCable(district, belt, a)) {
      p.roof[i] = null;
      if (p.pin === a || (!p.roof[0] && !p.roof[1])) return breakLine(p);
      continue;
    }
    (line.origin ??= new V()).copy(belt);
    line.version = district.version;
    line.trees = district.timber.size;
  }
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
        p.roof[i] = rigLine(p, a, 1 - 2 * i);
        g.emit("roof", a);
      }
    }
    const a = p.roof[i];
    if (!a) continue;
    if (!inTension(g, a, dt)) {
      p.roof[i] = null;
      continue;
    }
    target.add(a.line.guide ?? a);
    count++;
  }
  if (!count) return false;
  target.multiplyScalar(1 / count);
  axis.subVectors(target, p.pos);
  axis.y -= 0.91;
  const distance = axis.length();
  if (p.cable !== "roof") p.hookTime = 0;
  p.cable = "roof";
  // Catch the shot during a dash. The burst keeps its velocity until
  // it ends, then the tension takes over from that moving position.
  if (p.dash) return true;
  const t = p.hookTime;
  p.hookTime += dt;
  const { vel } = p;
  // Push off the last planted boot. Even an emptying tank can leave
  // the parapet on that step. A second hook in mid-air gets no push.
  if (p.edge && input.z >= 0 && t < 0.084) {
    const push = smooth(p.hookTime / 0.084) - smooth(t / 0.084);
    vel.addScaledVector(f, push * clamp(4.2 - vel.dot(f), 0, 4.2));
  }
  // Two long lines can straddle the belt. Reaching their midpoint
  // isn't a reason to release either of them.
  axis.divideScalar(Math.max(0.001, distance));
  // Both spools see the same incoming velocity. Mix their pulls only
  // after each has had a chance to engage, avoiding a left/right bias.
  target.setScalar(0);
  let sharing = 0;
  for (const a of p.roof) {
    if (!a) continue;
    const { line } = a;
    const speed = clamp(line.range * 2.7, 17, 36) * (1 + 0.24 * input.z);
    const impulse = drawLine(line, vel, line.range, speed, dt);
    if (impulse > 0) {
      target.addScaledVector(line.axis, impulse);
      sharing += line.catch;
    }
  }
  if (sharing > 1) for (const a of p.roof) if (a) a.line.load /= sharing;
  vel.addScaledVector(target, 1 / Math.max(1, sharing));
  vel.addScaledVector(r, 28 * dt * input.x).addScaledVector(f, 20 * dt * input.z);
  // One compressed-gas impulse per launch clears the lip. Adding a
  // second line while the first is engaged cannot double this lift.
  const lift = smooth(p.hookTime / 0.24) - smooth(t / 0.24);
  vel.y += lift * clamp(16.3 - 22 * axis.y, 0, 19.8) - 23 * dt;
  if (g.district.skirt) g.district.skirt(p.pos, vel, p.roof[1] ? -1 : 1);
  p.lean = lerp(p.lean, input.x || Number(!!p.roof[1]) - Number(!!p.roof[0]), decay(7, dt));
  return true;
}

// An aimed grapple and a precision shot share the same reel.
export function attachPin(g, point, primary) {
  const { p } = g;
  p.primaryPin = primary;
  p.cable = "roof";
  p.hookTime = 0;
  const dx = point.x - p.pos.x,
    dz = point.z - p.pos.z;
  p.roof.fill(null);
  const i = dx * Math.cos(p.view) + dz * Math.sin(p.view) > 0 ? 1 : 0;
  p.pin = p.roof[i] = rigLine(p, point, 1 - 2 * i);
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

// Transfer the loose side of the harness only when flying *past* a
// purchase. A collapsed wall, broken tree, stall or snag is a real loss.
function transfer(g, p, input) {
  const { pin, vel, pos } = p;
  if (
    !g.assisted ||
    !p.grappleAssist ||
    !p.primaryPin ||
    !input.hook ||
    input.z < 0.45 ||
    input.left ||
    input.right ||
    input.pin ||
    p.ground ||
    p.gas < 1 ||
    p.jet ||
    p.dash ||
    p.stun ||
    p.pass ||
    p.swing ||
    pin.line?.transferred ||
    !pin.line?.catch ||
    pin.line.stalled > 0.12 ||
    vel.lengthSq() < 14 ** 2 ||
    pos.y - p.floor < 1.3 ||
    vel.y < -9
  )
    return false;
  belt.copy(pos).y += 0.91;
  if (belt.distanceToSquared(pin) > 4.5 ** 2 || (pin.tree && g.district.timber.has(pin.tree))) return false;
  if (pin.building && topAt(g.district.block(pin.building), pin.x, pin.z) < pin.y - 0.18) return false;
  const side = Math.abs(input.x) > 0.32 ? Math.sign(input.x) : p.roof[0] ? 1 : -1;
  const next = sideAnchor(g.district, p, side);
  if (
    !next ||
    (pin.tree && next.tree === pin.tree) ||
    (pin.building && next.building === pin.building) ||
    next.y < pos.y - 1 ||
    !clearShot(g.district, belt, next)
  )
    return false;
  const span = axis.subVectors(next, belt).length();
  if (span < 8 || axis.dot(vel) < span * vel.length() * 0.64) return false;
  // Start a physical hook flight without touching velocity or the gas
  // budget. The existing clutch takes up the new slack after contact.
  attachPin(g, next, true);
  p.pin.line.transferred = true;
  return true;
}

export function reelPin(g, p, input, dt, move) {
  const { vel, pos, pin } = p;
  p.hookTime += dt;
  if (!inTension(g, pin, dt)) {
    if (!transfer(g, p, input)) breakLine(p);
    return;
  }
  const { line } = pin,
    distance = line.range;
  const speed = clamp(distance * 2.7, 16, 37) * (1 + input.z * 0.23);
  // Reel along the line, preserving the velocity perpendicular to it. Keep
  // enough lift at the end for a ledge vault instead of stopping on a wall.
  vel.addScaledVector(line.axis, drawLine(line, vel, distance, speed, dt, 11.3));
  vel.y -= 23 * dt * (1 - line.catch);
  vel.addScaledVector(move, 24 * dt);
  const gap = pin.y - pos.y;
  const step = 1 - smooth((distance - 2.5) / 6);
  const vertical = clamp(4 + step * 10 + gap * 0.47, -14, 24);
  if (vel.y < vertical) vel.y = lerp(vel.y, vertical, decay(7.2, dt) * line.catch);
  if (pin.tree && g.district.skirt) g.district.skirt(pos, vel, p.roof[1] ? -1 : 1);
  p.lean = lerp(p.lean, input.x || (p.roof[1] ? 0.64 : -0.64), decay(8, dt));
}
