// Predict contact only for framing and preparatory poses. A new hook,
// ledge jump or boost always takes precedence over this estimate.
const horizon = 0.42;
export function secondsToLanding(p, district, contact) {
  if (contact) contact.support = null;
  if (p.ground) return 0;
  const { pos, vel } = p;
  if (!district || vel.y > -1.6) return Infinity;
  const horizontal = Math.hypot(vel.x, vel.z);
  const samples = Math.max(3, Math.ceil((horizontal * horizon) / 0.86));
  const step = horizon / samples;
  let gap = Math.max(0, pos.y - p.floor);
  for (let i = 1; i <= samples; i++) {
    const t = i * step;
    const surface = district.surface(pos.x + t * vel.x, pos.z + t * vel.z, 0.26, contact);
    const remainder = pos.y + t * (vel.y - 11.5 * t) - surface;
    if (remainder <= 0) {
      // A vertical barrier across the route is not a landing. Crossing
      // the edge of a pitched roof, however, can raise the floor on the
      // same step that the pilot reaches it.
      if (remainder < Math.min(-1.46, -(horizontal - vel.y + 23 * t) * step - 0.23)) return Infinity;
      return t - (step * -remainder) / Math.max(1e-6, gap - remainder);
    }
    gap = remainder;
  }
  return Infinity;
}
