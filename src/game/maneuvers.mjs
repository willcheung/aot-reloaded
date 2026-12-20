// The button edge is separate from held steering. A complete tap can fit
// between renders. Stick motion needs to return through neutral to rearm.
export function directionalTaps() {
  let last, until, tilted;
  function press(direction, time) {
    if (direction === last && time <= until) {
      last = null;
      return direction;
    }
    last = direction;
    until = time + 0.31;
  }
  function stick(x, z, time) {
    const h = Math.abs(x),
      v = Math.abs(z);
    if (Math.max(h, v) < 0.28) tilted = false;
    if (tilted || Math.max(h, v) < 0.78) return;
    tilted = true;
    if (Math.min(h, v) > 0.55) {
      last = null;
      return;
    }
    return press(h > v ? (x < 0 ? "left" : "right") : z < 0 ? "back" : "forward", time);
  }
  return {
    press,
    stick,
    clear() {
      last = null;
      tilted = false;
    },
  };
}

// Preserve the normal steering input, even if an action cannot start.
// Only a powered burst consumes the same gas and cooldown as Shift.
export function maneuver(g, input) {
  const { p } = g;
  const tap = input.tap;
  if (!tap || g.you || g.down || g.next || g.swarm?.shift || g.freeze) return;
  // A committed attack and an explicit button press both take priority.
  if (p.stun || p.pass || p.queue || p.assist || p.relay || p.intent || p.swing || p.dash || p.grip) return;
  if (input.dash || input.strike || input.skill || input.rewind || input.shift || input.dive || input.jump)
    return;
  if (p.ground && !p.cable && !input.hook && !input.left && !input.right) return;
  const side = tap === "left" ? -1 : tap === "right" ? 1 : 0;
  const f = p.flightState;
  if (side && !p.ready && (!g.e || p.dist > 8)) {
    if (!f.cork && !f.bankRest) {
      f.bankRequest = { side, gate: !!g.trial, remaining: 0.38 };
      if (p.cable === "titan") p.dir = side;
    }
    return;
  }
  if (p.cd || f.cork) return;
  input.dash = true;
  input.burst = tap;
}
