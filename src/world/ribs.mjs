import { V, clamp, smooth } from "../shared.mjs";
import { contactHull } from "./checks.mjs";

const belt = new V(),
  normal = new V(),
  closest = new V(),
  shift = new V(),
  tangent = new V(),
  back = new V();

// A second Titan can step into the exit lane before it becomes the
// next target. Slide over its moving rib cage without spending a hook.
export function brushRibs(p, e, next, dt) {
  if (p.ground || p.stun || p.pass || e.pose.rise) return;
  if (next.y < e.pos.y + e.h * 0.55 || next.y > e.pos.y + e.h * 1.08) return;
  if (Math.abs(e.pos.x - next.x) + Math.abs(e.pos.z - next.z) > 0.69 * e.h) return;
  const hull = contactHull(e);
  const vel = p.vel;
  // Allow for both reaching hands at speed. At a slow reel the pilot
  // can come closer to the neck and line up the final cut.
  const room = 0.44 + 0.72 * smooth((vel.length() - 5) / 8);
  const { chest, neck, head } = e.model.bones;
  for (const { start, at, line, r, span } of hull) {
    if (start !== chest && start !== neck && start !== head) continue;
    const radius = r + room;
    belt.copy(next);
    belt.y += 0.97;
    normal.subVectors(belt, at);
    const t = clamp(normal.dot(line) / span, 0, 1);
    closest.copy(at).addScaledVector(line, t);
    normal.subVectors(belt, closest);
    // Travel around the chest before passing under the clavicle.
    const below = smooth((next.y + 1.15 - e.heart.y) / (0.2 * e.h));
    normal.y = Math.max(normal.y, normal.y * (1 - below));
    const distance = normal.length();
    const gap = distance - radius;
    if (distance < 1e-5 || gap > 6.2) continue;
    normal.divideScalar(distance);
    shift.subVectors(vel, e.vel);
    const closing = -normal.dot(shift);
    // Spread a fast turn over the approach. Only remove the part of
    // the relative closing speed that would take us through the skin.
    const brace = 0.11 * smooth((closing - 4) / 8);
    const reduce = closing - Math.max(0, gap) / Math.max(dt, brace);
    if (gap >= 0 && reduce <= 0) continue;
    const correction = gap < 0 ? Math.min(-gap, dt * 32) : 0;
    next.addScaledVector(normal, correction);
    if (reduce <= 0) continue;
    vel.addScaledVector(normal, reduce);
    const effort = smooth((closing - 2) / 7);
    if (!effort) continue;

    // Choose the side the pilot is already taking. Spend part of
    // the lost normal kinetic energy on climbing around that shoulder.
    tangent.copy(shift).addScaledVector(normal, closing);
    back.subVectors(e.nape, e.pivot).normalize();
    back.y = 0.42;
    back.addScaledVector(normal, -normal.dot(back)).normalize();
    if (back.dot(tangent) < -2) back.negate();
    tangent.addScaledVector(back, 0.84 * closing).normalize();
    const speed = tangent.dot(shift);
    const lost = reduce * (2 * closing - reduce);
    const redirect = Math.hypot(speed, 0.92 * effort * Math.sqrt(lost)) - Math.abs(speed);
    vel.addScaledVector(tangent, redirect);
    next.addScaledVector(tangent, dt * redirect);
    if (gap > 0) next.addScaledVector(normal, dt * reduce);
    p.brush = Math.max(p.brush, smooth(closing / 14) * smooth((1.2 - gap) / 1.14));
  }
}
