// A collision capsule extends past both boots. Braking to rest at
// its first overlap with a chimney would leave both feet in mid-air.
// Move over the cap only while balancing there without movement input.
// The correction is a critically damped velocity on the normal sweep.
export function balanceOnCap(p, move, dt, district) {
  const cap = p.flightState.footing?.stack;
  if (!cap || move.lengthSq() > 0.0001 || !district.intact(cap)) return false;
  const k = Math.exp(-20 * dt);
  const pull = (1 - k) ** 2 / dt;
  const { pos, vel } = p;
  vel.x = k * k * vel.x + pull * (cap.x - pos.x);
  vel.z = k * k * vel.z + pull * (cap.z - pos.z);
  return true;
}

// A fast, shallow approach still needs a plant when there is only
// room for one step. A bump into a chimney wall must not trigger it.
export function landingLoad(p, surface, speed) {
  if (surface?.fixture !== "chimney" || speed < 2 || p.pass || p.cable || p.stun) return speed;
  const horizontal = Math.hypot(p.vel.x, p.vel.z);
  return Math.hypot(speed, Math.min(17, horizontal * 0.91));
}
