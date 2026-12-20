// Spend gas and grant the dodge on the press. Build velocity around
// the belt over several ticks instead of reversing the body in one.
// A small overshoot keeps dash range and exit speed unchanged in the
// clear. The integral of u(1-u)^5's derivative over [0,1] is zero.
const pulse = 0.156;
const lag = (age) => {
  const u = Math.min(1, age / pulse);
  return 0.87 * age * (1 - u) ** 5;
};

export function loadThrust(p, exit, move) {
  p.thrust = {
    move,
    age: 0,
    previous: 0,
    exit,
    impulse: exit.clone().sub(p.vel),
  };
}

export function driveThrust(p, dt) {
  const jet = p.thrust;
  if (!jet) return;
  if (!p.dash || p.stun || p.pass) {
    p.thrust = null;
    return;
  }
  const age = jet.age;
  // Average over the simulation step. This makes distance independent
  // of whether a frame used one, two or four physics steps.
  const weight = 1 - (lag(age + dt) - lag(age)) / dt;
  p.vel.addScaledVector(jet.impulse, weight - jet.previous);
  jet.previous = weight;
  jet.age += dt;
  if (age >= pulse) p.thrust = null;
}

// If the wall, terrain or a moving body stopped an axis, don't repay
// that velocity on the next tick. The free axes retain the curved arc.
export function trimThrust(p, incoming) {
  const jet = p.thrust;
  if (!jet) return;
  for (const axis of ["x", "y", "z"]) {
    if (Math.abs(p.vel[axis] - incoming[axis]) > 1e-6) jet.impulse[axis] = 0;
  }
}
