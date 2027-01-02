import { Matrix4, Quaternion } from "three";
import { spring3, stepSpring } from "../animation/spring.mjs";
import { V, smooth, sat, decay, deltaAngle, clamp } from "../shared.mjs";

const local = new Matrix4(),
  inverse = new Quaternion();
const direction = new V(),
  target = new V(),
  across = new V(),
  delta = new V(),
  gust = new V();
const sky = new V();
const segments = 7;
const axis = new V(),
  pressure = new V();
function initialWake(yaw) {
  const back = new V(-Math.sin(yaw), -2.1, Math.cos(yaw)).normalize();
  return Array.from({ length: segments + 1 }, () => ({ tangent: back.clone(), spin: new V() }));
}

// Carry the acceleration of the turn past the point where the head
// checks it. Sample rotation on flight ticks. A skipped draw or a scrub
// through a flip cannot add a second kick to the loose ends.
function advanceHair(f, dt) {
  const roll = f.rollAngle || 0;
  const locks = (f.locks ??= {
    air: spring3(5.9, 0.78),
    turn: spring3(4.6, 0.56),
    previous: roll,
  });
  // Incoming air and the short impulse of a catch act in world space.
  // The tips keep their velocity through a reversal at the top of an arc.
  pressure
    .subVectors(f.wind[0], f.wind[1])
    .multiplyScalar(0.94)
    .add(f.wind[0])
    .multiplyScalar(1 / 31)
    .clampLength(0, 1.5);
  stepSpring(locks.air, pressure, dt);
  const spin = dt > 0 ? clamp(deltaAngle(locks.previous, roll) / dt, -23, 23) : 0;
  locks.previous = roll;
  const tumble = f.pike ? Math.abs(spin) * 0.79 : 0;
  // Angular deflections are relative to the head. A forward somersault
  // lifts both sides while a roll carries the two ends across the jaw.
  axis.set(0.009 * tumble, 0.017 * (f.turn || 0), -0.012 * spin * (f.pike ? 0.61 : 1));
  stepSpring(locks.turn, axis, dt);
}

// Swing a small number of directions in world space on the simulation
// clock. Each follows its own relative wind with rotational inertia.
// Normalising a near-zero wind at the top of an arc used to reverse
// the scarf all at once.
export function advanceWake(f, dt) {
  advanceHair(f, dt);
  const knots = (f.wake ??= initialWake(f.yaw));
  for (let i = 0; i <= segments; i++) {
    const u = i / segments,
      { tangent, spin } = knots[i];
    const phase = u * 1.45,
      j = Math.floor(phase);
    pressure.lerpVectors(f.wind[j], f.wind[j + 1], phase - j).negate();
    // At the middle of a planted turn the belt almost stops. The
    // shoulders still travel round it, keeping air in the cloth.
    // The outer links carry the old direction longer than the knot.
    const turn = f.cutback || f.setoff;
    if (turn) {
      const lead = 0.012 - 0.065 * u * u;
      const yaw = turn.from + turn.arc * smooth(((turn.cancel ?? turn.age) + lead) / turn.duration);
      const swing =
        turn.fade *
        smooth((turn.age - 0.022) / 0.079) *
        (1 - smooth((turn.age - turn.duration + 0.017) / 0.087));
      target.set(-Math.sin(yaw), 0.019 + 0.029 * u, Math.cos(yaw));
      pressure.lerp(target.multiplyScalar(9.1), swing);
    }
    const speed = pressure.length(),
      rest = 1 - smooth(speed / 9);
    pressure.y += Math.min(5.8, speed * 0.16) - 1.3 - 4.2 * rest;
    pressure.z += 2.27 * rest * Math.cos(f.yaw);
    pressure.x -= 2.27 * rest * Math.sin(f.yaw);
    pressure.multiplyScalar(1 / Math.sqrt(1.7 + pressure.lengthSq()));
    const follow = (1 - 0.29 * u) * (49 - 26 * rest);
    axis.crossVectors(tangent, pressure).multiplyScalar(follow);
    spin.lerp(axis, decay(1.95 * follow, dt));
    const omega = spin.length();
    if (omega > 1e-6)
      tangent.applyAxisAngle(axis.copy(spin).multiplyScalar(1 / omega), omega * dt).normalize();
  }
}

const samples = 34;
const points = () => Array.from({ length: samples + 1 }, () => ({ p: new V(), edge: new V() }));

function newSilk(m) {
  const { head, chest, spine, neck } = m.bones;
  return {
    paths: [points(), points()],
    bounds: [
      [head, 0.15],
      [neck, 0.111],
      [chest, 0.194],
      [spine, 0.155],
      ...m.sides.map((s) => [s.arm, 0.088]),
    ].map(([bone, r]) => ({ bone, r, center: new V() })),
    weight: 0,
  };
}

// Sweep two inextensible ribbons through the recent air velocities.
// Work in the moving neck frame so an inversion doesn't invert the wind.
// No previous rendered pose is required when pausing or replaying.
export function streamers(m, f, t) {
  if (!f) return;
  const strength = smooth((f.wind[1].length() - 0.75) / 9.8);
  const cloth = (m.silk ??= newSilk(m));
  cloth.weight = strength;
  const { neck } = m.bones;
  m.bones.hips.updateWorldMatrix(true, true);
  local.copy(neck.matrixWorld).invert();
  neck.getWorldQuaternion(inverse).invert();
  for (const { bone, center } of cloth.bounds)
    center.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(local);
  const knots = f.wake ?? initialWake(f.yaw);
  sky.set(0, 1, 0).applyQuaternion(inverse);
  const wake = smooth(f.wind[0].distanceTo(f.wind[2]) / 23);
  const flurry = smooth((f.wind[0].length() - 8) / 38);
  // The tails emerge from a knot to the left of the spine. At speed
  // the slipstream around that shoulder fans out past the bob. The
  // shorter strip rides lower in the wake of the outer one.
  const shoulder =
    strength *
    smooth((f.wind[1].length() - 5) / 20) *
    (1 - smooth((Math.abs(f.turn || 0) - 1.9) / 5.5)) *
    (1 - (f.travel?.tuck || 0));
  // A fast barrel roll carries the loose ends around the shoulder
  // and down the back. Keep the first links in that channel until
  // the wind can straighten the tips, even when the collar reverses.
  const action = f.action;
  const turn = action?.move === "cyclone" ? action.age / action.duration : 0;
  const spin = smooth(turn / 0.14) * (1 - smooth((turn - 0.68) / 0.16));
  const stepLift = 0.15 * f.run * Math.sin(2 * f.gait);
  const catchAir = 0.19 * f.reelGather - 0.13 * f.reelStretch + 0.12 * f.dive;
  for (const [s, path] of cloth.paths.entries()) {
    const length = s ? 0.745 : 1.045;
    const step = length / samples;
    path[0].p.set(0.046, 0.012 - 0.019 * s, -0.091);
    path[0].edge.set(0, 1, 0);
    direction.set(0.55 - 0.27 * s, 0.18 * strength, -0.83).normalize();
    for (let i = 1; i <= samples; i++) {
      const u = i / samples,
        prev = path[i - 1],
        q = path[i];
      const phase = (u * length * segments) / 1.045;
      const j = Math.min(segments - 1, Math.floor(phase));
      gust.lerpVectors(knots[j].tangent, knots[j + 1].tangent, phase - j).applyQuaternion(inverse);
      const flowing = strength,
        slack = 1 - strength;
      const wave = 11.7 * u - 11 * t + 2.74 * s;
      const billow = Math.sin(6.6 * u - 8.6 * t + 1.7 * s);
      const flutter = Math.sin(18.8 * u - 18.6 * t + 0.7 * s);
      // A pressure pulse travels down each strip after a turn. Offset
      // their phase so the short end lifts before the heavier long tail.
      const ripple =
        (0.27 + 0.25 * u) * Math.sin(wave) +
        (0.14 + 0.19 * wake) * billow +
        (0.06 + 0.18 * flurry) * flutter * u;
      const sweep = shoulder * (1 - smooth((gust.z + 0.69) / 0.53));
      const offset = 0.143 - 0.284 * s + 0.147 * Math.sin(8.7 * u - 8.3 * t + s);
      const vertical = ripple + (catchAir + stepLift) * (1 - u) + offset * sweep;
      target.copy(gust).addScaledVector(sky, vertical * (0.07 + 0.93 * flowing));
      target.x +=
        (0.21 - 0.14 * slack) * Math.cos(wave * 0.62) +
        (0.27 - 0.16 * s) * (1 - u) +
        0.11 * f.bankLoad * u +
        sweep * (0.433 - 0.067 * s + 0.23 * f.bankLoad * u + 0.144 * Math.cos(8.9 * u - 7.9 * t)) +
        slack * (0.19 - 0.16 * s + 0.13 * Math.sin(5 * u - 2.9 * t + s));
      target.z -= slack * (0.24 + 0.096 * Math.sin(9 * u - 3.3 * t + 1.4 * s));
      // When travelling backwards the loose ends must pass around a
      // shoulder. Keep a cushion of air behind the neck until they are
      // far enough out to turn. Otherwise the strip can snap from one
      // side of the head to the other in a single tick.
      const backwind = smooth((target.z + 0.5) / 0.8);
      const clear = smooth((u - 0.27) / 0.38);
      const near = backwind * (1 - clear);
      target.x += near * (1 - 0.5 * spin);
      target.y -= spin * (0.9 * near + 0.3 * backwind);
      target.z -= 0.7 * (1 - smooth(u * 2.3)) + 0.12 * backwind + near * (1.48 - 0.7 * spin);
      // A few segments leave the collar tangentially before they can
      // blow around the shoulders. Bend away from the head and jacket.
      direction.lerp(target, 0.11 + 0.41 * smooth(u * 3.7)).normalize();
      for (const b of cloth.bounds) {
        delta.subVectors(prev.p, b.center);
        const r = delta.length();
        if (r > b.r + 0.103 || r < 0.00001) continue;
        delta.multiplyScalar(1 / r);
        const k = smooth((b.r + 0.078 - r) / 0.09);
        direction.addScaledVector(delta, k * (Math.max(0, -delta.dot(direction)) + 0.14));
      }
      if (direction.lengthSq() < 0.0001) direction.set(0.77, 0, -0.56);
      direction.normalize();
      q.p.copy(prev.p).addScaledVector(direction, step);
      // Parallel transport across the centre line. A fixed world up
      // vector flips the fabric by 180 degrees at the top of a roll.
      across.copy(prev.edge).addScaledVector(direction, -direction.dot(prev.edge));
      if (across.lengthSq() < 0.001) across.set(1, 0, 0).cross(direction);
      q.edge
        .copy(across)
        .normalize()
        .applyAxisAngle(
          direction,
          (s ? 0.086 : -0.077) * Math.sin(5 * u - 6.4 * t) * (0.26 + 0.74 * flowing) +
            0.024 * f.torque +
            (s ? -0.067 : 0.072) * slack +
            0.041 * flurry * flutter * u,
        );
    }
  }
  return cloth;
}
// The short end falls past the rear arm. The long end rolls over the
// shoulder. Advance along each ribbon by arc length to keep its size.
export function diveSilk(m, t) {
  const cloth = (m.diveSilk ??= { paths: [points(), points()], weight: 0.63 });
  for (const [s, path] of cloth.paths.entries()) {
    const step = (s ? 0.745 : 1.045) / samples;
    path[0].p.set(0.038, 0, -0.072);
    path[0].edge.set(0, 1, 0);
    for (let i = 1; i <= samples; i++) {
      const u = i / samples;
      const wave = Math.sin(9 * u - 3.1 * t);
      const angle = -0.495 + 3.812 * smooth((u - 0.19) / 0.81) + 0.163 * wave;
      if (s)
        direction.set(
          -0.47 - 0.73 * smooth(u * 3.1),
          -0.48 - 0.14 * u + 0.22 * Math.sin(6 * u - t * 2.4),
          -0.86 + u * 0.8,
        );
      else direction.set(Math.cos(angle) * 0.594, Math.sin(angle) * 0.594 - 0.129, -0.81 + 0.674 * u);
      direction.normalize();
      const prev = path[i - 1],
        q = path[i];
      q.p.copy(prev.p).addScaledVector(direction, step);
      q.edge
        .copy(prev.edge)
        .addScaledVector(direction, -direction.dot(prev.edge))
        .normalize()
        .applyAxisAngle(direction, (s ? -0.008 : 0.079) + 0.048 * wave);
    }
  }
  return cloth;
}

// Broken warp ends give the two tails different outlines. Spread the
// displacement over the last few rows so the tip cannot fold backwards.
const ends = [
  [-0.013, -0.054, -0.014, -0.038, 0.041, 0.018, -0.051, -0.022, -0.034],
  [-0.03, -0.004, -0.039, 0.023, 0.034, -0.029, -0.011, -0.044, -0.004],
];
export function hemOffset(s, v) {
  const f = sat(v + 0.5) * 8;
  const k = Math.min(7, Math.floor(f));
  const row = ends[s];
  return row[k] + (row[k + 1] - row[k]) * (f - k);
}
const fabric = new V(),
  height = new V();
export function weave(out, cloth, s, u, v, t) {
  const f = sat(u) * samples,
    j = Math.min(samples - 1, Math.floor(f));
  const prev = cloth.paths[s][j],
    next = cloth.paths[s][j + 1];
  height.lerpVectors(prev.edge, next.edge, f - j);
  // Keep the cloth folded until it clears the bottom of the bob.
  const w = (s ? 0.098 : 0.143) * (1 - 0.24 * u) * (0.62 + 0.38 * smooth(u / 0.21));
  fabric
    .lerpVectors(prev.p, next.p, f - j)
    .addScaledVector(height, w * v + 0.006 * Math.sin(8 * v + 6 * u - 5 * t));
  fabric.addScaledVector(delta.subVectors(prev.p, next.p).normalize(), hemOffset(s, v) * u ** 8);
  // Fold across the width as well as along the centreline. Keep the
  // two edges distinct when the strip twists through the light.
  across.crossVectors(height, delta);
  const crease = Math.cos(v * 8.1 + 0.88 * Math.sin(4.1 * u - t * 3.04 + s));
  const flap = Math.sin(12.8 * u - t * 13.1 + v * 3 + s);
  fabric.addScaledVector(across, w * (0.053 * crease + 0.073 * flap * cloth.weight * u));
  return out.copy(fabric);
}
