import { V, clamp, decay, lerp, smooth } from "../shared.mjs";

const { min, max, sin, cos, hypot } = Math;
export const flightCeiling = 68;
export const groundResponse = 14;
// One equipped tank and a single spare on the ground. Costs are in points on the 100-point gauge.
// Long forest crossings have the biggest reserve. The time trial only has
// to cover one 20-gate lap. Discrete bursts cost the same in every mode.
export const dashGas = 0.5;
const ignitionGas = 0.5;
export function spendGas(g, cost) {
  const p = g.p;
  if (cost <= 0 || p.gas <= 0) return;
  p.gas = max(0, p.gas - cost);
  if (p.gas < 1e-8) {
    p.gas = 0;
    breakLine(p);
    p.jet = false;
    p.assist = 0;
    p.queue = p.relay = null;
    g.emit("empty");
  }
}

export function runGear(g, dt) {
  const p = g.p;
  const line = !p.cable || p.dash ? 0 : p.cable === "roof" ? 8 : 9.35;
  if (!line && !p.jet) return;
  const reserve = g.trial ? 310 : g.forest ? 2400 : g.swarm ? 900 : 1200;
  const flow = (line + (p.jet ? 17 : 0)) * (1 - 0.25 * (g.swarm?.ranks[1] || 0));
  spendGas(g, (100 * dt * flow) / reserve);
}

const walls = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

// Flight is still governed by the same capsule, gas tank and impact solver.
// These controls give the scout a way to trade height for speed and back.
export function resetTraversal(p) {
  p.afterCut = false;
  p.rollOut = 0;
  p.edge = p.ignition = p.kick = p.climbing = p.diving = p.slide = p.skate = 0;
  p.jet = p.plunge = p.crouch = p.pinDown = p.braking = false;
  p.brakeTime = 0;
  p.lineBrake = 0;
  p.order = null;
  p.powerState = "";
  p.autoAt = 0;
  p.hookDistance = 0;
  p.technique = null;
  p.springSide = p.bankSide = 1;
  p.kickNormal = null;
  p.pin = p.sight = p.preview = p.aimRay = p.hooked = null;
  p.primaryPin = false;
  p.counter = null;
}
// Unweight the belt once, on a deliberate release. Turn part of the existing
// speed upward. Slack, hard dives and short taps cannot manufacture lift.
function carry(p) {
  const v = p.vel;
  const across = hypot(v.x, v.z);
  // A high exit already has time to line up the next shot. Estimate the
  // remaining ballistic flight to street level using the normal gravity.
  const time = (v.y + Math.sqrt(v.y * v.y + 46 * max(0, p.pos.y))) / 23;
  const lift = smooth((across - 5) / 10) * smooth((v.y + 10) / 8) * smooth((1.95 - time) / 0.5);
  if (!lift || p.pos.y > flightCeiling - 4) return;
  const speed = v.length();
  const up = min(0.72 * speed, v.y + lift * (6.8 - 2.2 * smooth(v.y / 10)));
  if (up <= v.y) return;
  const scale = Math.sqrt(speed * speed - up * up) / across;
  v.set(v.x * scale, up, v.z * scale);
}

// Distinguish a tap from a sustained feet-first check on an open arc.
// Only defer an actual held button. A completed tap, scripted dash, dodge
// warning or double-tap burst still takes effect on the input edge.
export function swingBrake(p, input, dt, danger) {
  const released = !input.dashHeld;
  // A held trigger restores this same line as the Scout clears a cut.
  // Let a new hold arrive during that recovery, even before the cable
  // is visible again. A tap still dodges on release.
  const returning = p.afterCut && input.hook && p.hooked;
  // A buffered click already owns the pull even though attackInput waits
  // for blade range before it raises the strike flag.
  const busy =
    p.order ||
    p.stun ||
    p.pass ||
    p.queue ||
    p.assist ||
    (p.swing && !returning) ||
    p.kick ||
    input.strike ||
    input.skill ||
    input.jump ||
    input.dive ||
    input.rise ||
    input.burst;
  if (busy || released) {
    if (!busy && p.brakeTime && !p.braking) input.dash = true;
    p.brakeTime = 0;
    p.braking = false;
    return;
  }
  if (input.dash) {
    if (
      danger ||
      (p.ready && !p.driveWindow) ||
      p.ground ||
      p.dash ||
      !(returning || p.cable || p.flightState.travel?.flight)
    )
      return;
    input.dash = false;
  } else if (!p.brakeTime) return;
  p.brakeTime = min(0.12, (p.brakeTime || 0) + dt);
  p.braking = p.brakeTime >= 0.12;
}

// A held line keeps its old recovery and target. Letting go after contact
// frees the spools for a different shot without resetting blade cooldown.
export function releaseGear(p, input) {
  const afterCut = p.afterCut && p.grip && !p.stun && !p.pass;
  if (afterCut && input.hook && p.hookDown && !input.hookStart) return;
  p.afterCut = false;
  if (afterCut) p.grip = 0;
  if (input.hook || input.left || input.right || input.pin) return;
  if (!afterCut && (!p.cable || p.hookTime < 0.18)) return;
  if (p.ground || p.dash || p.pass || p.stun || p.assist || p.queue || !p.gas) return;
  if (p.braking || input.dive || input.rise || input.dash || input.skill || input.strike) return;
  p.hookTime = 0;
  carry(p);
}

export function breakLine(p) {
  p.cable = "";
  p.pin = p.hooked = null;
  p.primaryPin = false;
  p.roof.fill(null);
  p.hookTime = 0;
}
function wallNormal(g, p, input) {
  // A small amount of anticipation lets a jump on the last approach frame
  // count as a plant. Do not kick off a ledge the boots have already cleared.
  const { pos, vel } = p;
  let best = -Infinity,
    normal;
  for (const [x, z] of walls) {
    const speed = vel.x * x + vel.z * z;
    if (speed < -3) continue;
    const reach = 0.82 + clamp(speed * 0.045, 0, 0.83);
    if (g.district.surface(pos.x + x * reach, pos.z + z * reach, 0.03) < pos.y + 0.73) continue;
    const face =
      (x * sin(p.view) - z * cos(p.view)) * input.z + (x * cos(p.view) + z * sin(p.view)) * input.x;
    const score = speed + face * 3;
    if (score > best) {
      normal = new V(-x, 0, -z);
      best = score;
    }
  }
  return normal;
}
function leap(g, p, input) {
  const { pos, vel } = p;
  const n = !p.kick && wallNormal(g, p, input);
  if (n) {
    const incoming = vel.dot(n);
    const outward = clamp(10.2 - incoming * 0.53, 10.2, 19.7);
    vel.addScaledVector(n, outward - incoming);
    vel.y = clamp(14.5 + max(0, vel.y) * 0.49 - min(0, incoming) * 0.18, 14.5, 24);
    p.springSide = n.x * cos(p.yaw) + n.z * sin(p.yaw) < 0 ? 1 : -1;
    p.kick = 0.47;
    p.kickNormal = n;
    p.grip = max(p.grip, 0.18);
    p.dash = 0;
    breakLine(p);
    g.emit("spring", pos.clone().addScaledVector(n, -0.31), outward);
  } else if (p.ground || p.edge) {
    vel.y = p.skate ? 12.5 : 10.6;
    g.emit("jump", pos);
  } else if (!p.ignition && p.gas >= ignitionGas && pos.y < flightCeiling - 0.2) {
    vel.y = max(vel.y, clamp(vel.y + 9.5, 7.4, 22.4));
    spendGas(g, ignitionGas);
    p.boost = max(p.boost, 0.228);
    g.emit("jet", pos);
  } else return;
  p.ignition = 0.27;
  p.edge = 0;
  p.skate = 0;
  p.ground = false;
}
export function takeOff(g, input, dt) {
  const { p } = g;
  // The last boot can still push off for a few frames at a roof edge.
  p.edge = p.ground && !p.cable && !p.dash ? 0.105 : max(0, p.edge - dt);
  p.kick = max(0, p.kick - dt);
  p.ignition = max(0, p.ignition - dt);
  if (input.jump && !p.stun) leap(g, p, input);
  // Leave the beginning of a normal ground jump unpowered. A brief tap
  // costs no gas. Opposite vertical controls cancel each other.
  const blocked = !!(p.stun || p.pass || p.dash || p.queue || p.assist);
  const lift = !blocked && input.rise && !input.dive && p.gas > 0 && !p.ground && p.ignition < 0.15;
  if (lift && !p.jet && !p.boost) g.emit("jet", p.pos);
  p.jet = !!lift;
  const down = !!(
    !blocked &&
    input.dive &&
    !input.rise &&
    !input.hook &&
    !input.left &&
    !input.right &&
    !input.pin
  );
  if (down && !p.ground && !p.plunge && !p.kick && p.slide < 0.02 && p.diving < 0.02 && p.climbing < 0.02)
    p.springSide = p.plant || 1;
  p.plunge = down && !p.ground;
  if (down && p.ground && !p.crouch) startSlide(g, p, 0, p.pos);
  p.crouch = down;
  // An assisted landing only carries while the player keeps pushing
  // forward. Reversing, jumping or reeling cuts it short immediately.
  p.rollOut =
    g.assisted &&
    !blocked &&
    input.z > 0.35 &&
    !input.hook &&
    !input.rise &&
    !input.left &&
    !input.right &&
    !input.pin &&
    !input.jump
      ? Math.max(0, (p.rollOut || 0) - dt)
      : 0;
  p.skate = (down || p.rollOut || p.braking) && p.ground ? max(0, p.skate - dt) : 0;
  if (p.skate && hypot(p.vel.x, p.vel.z) < 3.1) p.skate = 0;
}
export function startSlide(g, p, drop, where) {
  const { vel } = p;
  const across = hypot(vel.x, vel.z);
  if (across < 5.2 || p.stun || p.pass) return false;
  // Carry some of the fall into forward motion. Only part of the available
  // energy survives contact and a static vertical drop still lands in place.
  const speed = min(37, hypot(across * (drop ? 0.92 : 1), drop * 0.42));
  vel.x *= speed / across;
  vel.z *= speed / across;
  if (!drop && p.slide < 0.02 && p.climbing < 0.02 && !p.kick) p.springSide = sin(p.phase) > 0 ? 1 : -1;
  p.skate = min(1.4, 0.48 + speed * 0.038);
  p.land = 0;
  g.emit("slide", where, speed);
  if (drop > 8) g.emit("land", where, clamp((drop - 6.5) / 20, 0, 1));
  return true;
}
export function steerSlide(p, move, dt) {
  const { vel } = p;
  const speed = hypot(vel.x, vel.z);
  const brake = max(0, -vel.dot(move) / speed);
  const remaining = max(0, speed - (6.7 + speed * 0.32 + brake * 16) * dt);
  const turn = clamp((vel.z * move.x - vel.x * move.z) / speed, -1, 1) * dt * 2.68;
  const a = Math.atan2(vel.x, vel.z) + turn;
  vel.x = sin(a) * remaining;
  vel.z = cos(a) * remaining;
}

// Back on a taut wire checks the actual incoming speed, including the
// climb. A smaller motor alone cannot slow a fast swing. Keep a little
// tension for steering and let the existing reel accelerate on release.
export function checkReel(p, input, previous, dt) {
  p.lineBrake =
    p.cable && !p.dash && !p.stun && !p.queue && !p.assist && !p.jet && !input.dive
      ? smooth((-input.z - 0.12) / 0.88)
      : 0;
  if (!p.lineBrake) return;
  const creep = lerp(51, 4.2, p.lineBrake);
  p.vel.clampLength(0, max(creep, previous * Math.exp(-8.4 * dt)));
}

export function trimFlight(p, dt) {
  // Present the boots to the slipstream. Bleed horizontal speed without
  // cancelling the vertical arc, extending invulnerability or adding lift.
  if (p.braking && !p.ground && !p.ready && !p.dash && !p.pass) {
    const drag = Math.exp(-dt * (p.cable ? 1.65 : 0.78));
    p.vel.x *= drag;
    p.vel.z *= drag;
  }
  if (p.jet) {
    // Ease into a powered hover at the ceiling. Cutting the jet here
    // would restart it every few ticks while the player holds climb.
    const climb = max(p.vel.y, lerp(p.vel.y, 18.7, decay(p.cable ? 17 : 6.4, dt)));
    p.vel.y = min(climb, max(0, flightCeiling - p.pos.y) * 3.1);
  }
  if (p.plunge) p.vel.y = min(p.vel.y, lerp(p.vel.y, -37, decay(5.3, dt)));
}
export function blendTraversal(p, dt) {
  // A wall plant may change the leading leg in the middle of a jet
  // climb. Transfer the load across the body before the new knee leads.
  const switching = p.climbing > 0.01 || p.diving > 0.01 || p.kick;
  p.bankSide = switching ? lerp(p.bankSide, p.springSide, decay(20, dt)) : p.springSide;
  const loose = !p.stun && !p.pass && !p.swing;
  const coast = loose && p.skate > 0 && p.ground;
  // Unroll into the boot that will meet the ground. Keep the same lead
  // through touchdown instead of choosing a new leg on the landing tick.
  const brake =
    loose && p.plunge && !p.ground && p.vel.y < -4 && hypot(p.vel.x, p.vel.z) > 5.2
      ? smooth(1 - (p.pos.y - p.floor) / (-p.vel.y * 0.274))
      : 0;
  const tuck = loose && p.plunge && !p.ground ? smooth((-p.vel.y - 2) / 15) * (1 - smooth(p.prepare)) : 0;
  p.diving = lerp(p.diving, tuck, decay(tuck ? 11 : 21, dt));
  p.climbing = lerp(p.climbing, loose && p.jet ? 1 : 0, decay(11, dt));
  // Cushion the first steps out of a skid. A pure exponential drops
  // fastest on the release frame, before the supporting boot can push.
  if (coast || brake) {
    p.slideOut = 0;
    p.slide = lerp(p.slide, coast ? 1 : brake * 0.95, decay(22, dt));
  } else if (p.slide > 0) {
    p.slideOut = Math.min(0.3, (p.slideOut || 0) + dt);
    p.slide = Math.max(0, p.slide - dt * Math.min(5.75, 88 * p.slideOut, 13 * p.slide));
    if (p.slide < 0.001) p.slide = 0;
  }
}
