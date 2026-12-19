import { V } from "../shared.mjs";

// Frequency is in cycles per second. Ratio 0 is undamped, 1 is critical.
export function spring3(hz, damping) {
  if (!(hz > 0 && Number.isFinite(hz) && damping >= 0 && damping <= 1)) {
    throw new RangeError("Expected a positive frequency and a damping ratio from zero to one");
  }
  const omega = 2 * Math.PI * hz;
  return {
    value: new V(),
    rate: new V(),
    stiffness: omega * omega,
    decay: omega * damping,
    wave: omega * Math.sqrt(1 - damping * damping),
  };
}

const difference = new V();
// Exact response for a fixed target during this interval. The three
// channels are independent, so a guide can carry metres or radians.
export function stepSpring(spring, goal, dt) {
  const { value, rate, stiffness, decay, wave } = spring;
  const phase = wave * dt;
  const fade = Math.exp(-decay * dt);
  const c = fade * Math.cos(phase);
  const s = wave > 0 ? (fade * Math.sin(phase)) / wave : fade * dt;
  difference.subVectors(value, goal);
  value
    .copy(goal)
    .addScaledVector(difference, c + decay * s)
    .addScaledVector(rate, s);
  rate.multiplyScalar(c - decay * s).addScaledVector(difference, -stiffness * s);
  return value;
}
