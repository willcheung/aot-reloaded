import { strikeSegment } from "../game/strike-contact.mjs";
import { V, clamp, smooth, tau } from "../shared.mjs";

const tip = new V(),
  base = new V(),
  axis = new V();

// Keep the arc attached to the real hitting surface. There is no trace
// on anticipation, contact holds its last shape and the tail fades as
// the elbow comes back. The trail buffer is shared with the kick effect.
export function traceBlow(draw, a, time, reduced) {
  if (!a?.light || reduced || a.light < 0.14 || a.light > 0.74) {
    draw(null);
    return;
  }
  const m = a.model,
    limb = m.sides[a.link === 2 ? 0 : 1];
  const hook = a.link === 3;
  const shaft = a.id === "war" && limb.s > 0 && !a.pose.kick;
  strikeSegment(a, base, tip);
  if (shaft) {
    axis.subVectors(tip, base);
    const length = axis.length();
    axis.normalize();
    const near = clamp(tip.subVectors(a.pose.contact, base).dot(axis), 0, length);
    // Show only the part of the haft that passes through the contact.
    tip.copy(base).addScaledVector(axis, Math.min(length, near + 0.055 * a.h));
    base.addScaledVector(axis, Math.max(0, near - 0.113 * a.h));
  } else base.setFromMatrixPosition((a.pose.kick ? limb.shin : limb.fore).matrixWorld);
  const amount = smooth((a.light - 0.16) / 0.18) * (1 - smooth((a.light - 0.44) / 0.25));
  const color = shaft ? 0xc7edff : a.low ? 0xffedbc : 0xfff9eb;
  draw(tip, base, time, (hook ? 0.4 : 0.32) * amount, color, (hook ? 0.75 : 0.51) * amount);
}

// A hard plate spits chips back at the attacker. An unarmored hit
// carries vapor in the direction of travel. Blocks stay small and cold.
export function strikeSpray(pieces, rng, t, origin, impact) {
  const { direction: dir, force, hard, blocked, heavy, cross } = impact;
  const size = clamp(Math.sqrt(force / 19), 0.58, 1.42);
  const sparks = blocked ? 17 : hard ? 32 : 8;
  const dust = blocked ? 5 : heavy ? 22 : 12;
  const chips = hard && !blocked ? 6 : 0;
  for (let i = 0; i < sparks + dust + chips; i++) {
    const spark = i < sparks;
    const cloud = !spark && i < sparks + dust;
    const a = rng() * tau;
    const tangent = (Math.cos(a) + (blocked ? 0 : cross * 0.57)) * (0.4 + 0.77 * rng());
    const speed = size * (cloud ? 6.9 : 10.5 + 15 * rng());
    const forward = (spark && hard ? -1 : 1) * (0.14 + 0.65 * rng());
    const v = new V(
      dir.x * forward - dir.z * tangent,
      Math.sin(a) * 0.87 + 0.28,
      dir.z * forward + dir.x * tangent,
    ).multiplyScalar(speed);
    pieces.push({
      loc: origin,
      v,
      a,
      t,
      cold: blocked,
      kind: cloud ? "dust" : spark ? "spark" : "rock",
      life: cloud ? 0.32 + 0.26 * rng() : 0.14 + 0.26 * rng(),
      w: (cloud ? 1.15 : 1.63) * (0.51 + 0.89 * rng()) * size,
    });
  }
  if (pieces.length > 490) pieces.splice(0, pieces.length - 490);
  return size;
}
