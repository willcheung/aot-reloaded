import { V, clamp, sat, lerp, decay, deltaAngle, smooth, pi } from "../shared.mjs";

// Stance has constant velocity relative to the hips. Match its velocity
// and acceleration at both ends of the airborne part of the stride.
export function stepArc(sine, cosine) {
  const angle = Math.asin(sine);
  if (cosine <= 0) return angle;
  // Integrate smoothstep over the first and last fifth of the swing.
  // This avoids a sprint through mid-swing, especially on short legs.
  const edge = pi * 0.5 - Math.abs(angle);
  if (edge >= pi * 0.2) return 1.5 * angle;
  const u = edge / (pi * 0.2);
  return Math.sign(angle) * (pi * 0.5 + edge * (1 - 2.5 * u * u * (1 - 0.5 * u)));
}

// Pivoting travels a real distance even with stationary hips. Include
// the arc traced by the outer foot when calculating the step rate, then
// lead that foot on the next swing. Keep airborne and interrupted poses
// from accumulating steps just because the torso is turning.
export function advanceStride(e, dt) {
  const { pose, yaw, vel, h } = e;
  // A pounce carries the feet in flight. Airspeed is not stride speed.
  const airborne = pose.rise || e.loft || e.dropSpeed != null || e.pos.y >= 0.01 || (e.low && e.smash);
  const speed = airborne ? 0 : Math.hypot(vel.x, vel.z) / h;
  const spin = dt > 0 && !airborne ? clamp(deltaAngle(e.model.root.rotation.y, yaw) / dt, -3.2, 3.2) : 0;
  const pace = speed + Math.abs(spin) * (e.low ? 0.27 : 0.094);
  e.walk += (sat(pace / 0.2) - e.walk) * decay(9, dt);
  const cadence = e.model.profile.cadence ?? (e.low ? 14 : 10.1);
  const natural = (pace * cadence) / Math.max(0.42, e.walk);
  // Take another step before rotating the hip too far over the stance leg.
  const rate = Math.max(natural, Math.min(8, Math.abs(spin) * 5.8));
  e.phase += dt * Math.min(e.low ? 10.4 : 8.6, rate);
  if (pace * h > 0.02) {
    const s = Math.sin(yaw),
      c = Math.cos(yaw),
      k = decay(16, dt);
    const stride = natural / (pace * rate);
    const dx = ((vel.x * c - vel.z * s) * stride) / h,
      dz = ((vel.x * s + vel.z * c) * stride) / h;
    pose.stepX = lerp(pose.stepX ?? dx, dx, k);
    pose.stepZ = lerp(pose.stepZ ?? dz, dz, k);
    pose.arc = lerp(pose.arc ?? spin * stride, spin * stride, k);
  }
}

function contact(state, bone, cosine, sine, release) {
  const lock = (state[bone.name] ??= { planted: false, weight: 0, anchor: new V() });
  lock.previousLift = lock.lift || 0;
  const plant = cosine <= 0;
  if (plant && !lock.planted && !release) {
    // The previous solved joint, including the last fraction of a turn.
    // No dependency on which frames the renderer happened to draw.
    const m = bone.matrixWorld;
    lock.anchor.setFromMatrixPosition(m);
    lock.angle = Math.atan2(m.elements[8], m.elements[10]);
    lock.weight = 1;
  }
  if (release) lock.weight *= release;
  else if (!plant && lock.weight) {
    lock.weight = sine >= 0 ? 0 : Math.min(lock.weight, 1 - smooth(cosine / 0.88));
  }
  lock.planted = plant && !release;
}

// Touchdown is a world-space constraint. A pivoting Titan takes the
// weight on one foot, letting the hips turn independently. The toes of
// Jaw and the diagonally opposite paw form a second pair of supports.
export function strideContacts(e, dt) {
  const { pose, model } = e;
  if (pose.opening || pose.rise || e.pos.y > 0.01 || e.dropSpeed != null) {
    pose.steps = null;
    return;
  }
  const state = (pose.steps ??= {});
  state.dt = dt;
  const release =
    e.attackTime || pose.punch || e.sprint || pose.cover || pose.flinch || e.walk < 0.065
      ? Math.exp(-dt * 10)
      : 0;
  const cosine = Math.cos(e.phase),
    sine = Math.sin(e.phase);
  for (const { s, foot, toes, hand } of model.sides) {
    contact(state, toes || foot, s * cosine, s * sine, release);
    if (e.low) contact(state, hand, -s * cosine, -s * sine, release);
  }
}

export function plantedHeading(root, p, bone, target, yaw, offset = 0) {
  const lock = p.steps?.[bone.name];
  if (!lock?.weight) return yaw;
  const direction = root.rotation.y + yaw;
  const angle = deltaAngle(direction, lock.angle);
  offset *= root.scale.y;
  const dx = lock.anchor.x - target.x - offset * Math.sin(lock.angle);
  const dz = lock.anchor.z - target.z - offset * Math.cos(lock.angle);
  const drift = Math.hypot(dx, dz) / root.scale.y;
  // A shove, abrupt reversal or long pivot can put the old footprint
  // out of reach. Yield smoothly rather than wrenching the leg sideways.
  const ease = Math.max(smooth((drift - 0.16) / 0.28), smooth((Math.abs(angle) - 0.65) / 0.74));
  const w = lock.weight * (1 - ease);
  target.x += w * dx;
  target.z += w * dz;
  return yaw + angle * w;
}
