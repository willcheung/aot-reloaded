import { cuttingStep, forwardGait, strideCadence } from "./titan-run.mjs";
import { flightAngle } from "./titan-gait.mjs";
import { brokenGround } from "./rubble-footing.mjs";
import { stamp } from "./attack-steps.mjs";
import { advancePounceLanding } from "./jaw-landing.mjs";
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
export function advanceStride(e, dt, scout, target = false, district) {
  const { pose, yaw, h, groundVelocity } = e;
  const vel = groundVelocity?.pending ? groundVelocity : e.vel;
  if (groundVelocity) groundVelocity.pending = false;
  // A pounce carries the feet in flight. Airspeed is not stride speed.
  if (e.low) advancePounceLanding(e, dt);
  const airborne = pose.rise || e.loft || e.dropSpeed != null || e.pos.y >= 0.01 || (e.low && e.smash);
  const speed = airborne ? 0 : Math.hypot(vel.x, vel.z) / h;
  const spin = dt > 0 && !airborne ? clamp(deltaAngle(e.model.root.rotation.y, yaw) / dt, -3.2, 3.2) : 0;
  loadShift(e, vel, dt, airborne, spin);
  const pace = speed + Math.abs(spin) * (e.low ? 0.27 : 0.094);
  // Change from pursuit to a broad base as the scout closes or a
  // tether takes the shoulder. This also leaves an arm free to swat.
  if (e.normal && scout) {
    // Other Titans in the crowd keep their full swing.
    const taut = scout.hooked === e || (target && (scout.cable === "titan" || scout.pass || scout.ready));
    const release = taut ? -dt / 0.23 : dt / 0.41;
    pose.slack = sat((pose.slack ?? 1) + release);
  } else if (scout?.pos && !e.low && !e.normal && pose.link === undefined) {
    // Even the Colossal can advance across the whole width of a street.
    const d = Math.hypot(e.pos.x - scout.pos.x, e.pos.z - scout.pos.z) / Math.min(28, h);
    const closing =
      scout.cable === "titan" || scout.pass || scout.ready || e.guard || e.stun
        ? 0
        : smooth((d - 0.63) / 0.47);
    pose.pursuit = lerp(pose.pursuit || 0, closing, decay(closing ? 7.1 : 12.6, dt));
    if (pose.pursuit < 1e-5) pose.pursuit = 0;
  }
  const strideSpeed = e.id === "colossal" ? lerp(0.2, 0.092, pose.pursuit || 0) : 0.2;
  // A starting step is shorter than the nominal stride. Keep the
  // wider stance while the hips first move away from a standing foot.
  const shortestStride = 0.42;
  const runner = !e.low && !e.normal && e.id !== "beast";
  e.walk += (sat(pace / strideSpeed) - e.walk) * decay(9, dt);
  // Translation, not controller intent or turning speed, selects a run.
  // Filter the gait so an interrupted dash lands before changing stride.
  const fast = smooth((speed - 0.235) / 0.285);
  const response = decay(fast > (pose.run || 0) ? 9 : 12, dt);
  pose.run = lerp(pose.run || 0, fast, response);
  const b = pose.balance;
  // A charge or knockback can carry a hunting Titan faster than a run.
  // Only open the stride on a self-powered approach. Filter its release
  // alongside the actual step rate so the legs can land under a guard.
  if (runner && pose.pursuit !== undefined) {
    const free = e.attackTime || e.stun || e.guard ? 0 : fast;
    b.freeRun = lerp(b.freeRun || 0, free, response);
    const approach =
      pose.opening || scout?.cable || e.stun || e.attackTime || brokenGround(e.pos, h, district)
        ? 0
        : pose.pursuit * smooth(e.walk / shortestStride);
    const transition = decay(6.7, dt);
    b.approach = lerp(b.approach || 0, approach, transition);
    // At a comfortable walk the hands hang loose. The guard comes
    // up on a brisk advance and opens into an arm pump in pursuit.
    b.easy = lerp(b.easy || 0, approach * (1 - smooth((pace - 0.175) / 0.021)), transition);
  }
  const cadence = e.model.profile.cadence ?? (e.low ? 14 : strideCadence);
  const natural = (pace * cadence) / Math.max(shortestStride, e.walk);
  // Take another step before rotating the hip too far over the stance leg.
  const rate = Math.max(natural, Math.min(8, Math.abs(spin) * 5.8));
  const maxRate = e.low ? 10.4 : 8.6;
  e.phase += dt * Math.min(maxRate, rate);
  // The dodge impulse expires before the body has slowed to a pace
  // the legs can match. Do not replant mid-slide and wrench the knee.
  if (runner && pose.link !== undefined) b.dash = !!e.sprint || (!e.attackTime && speed * cadence > maxRate);
  if (pace * h > 0.02) {
    const s = Math.sin(yaw),
      c = Math.cos(yaw);
    // Let the free knee come through before reversing its full reach.
    // A dodge skips the ordinary deceleration through zero speed.
    const moving = runner && (b.freeRun ?? pose.run) > 0.1;
    const follow = moving ? 4 + 12 * smooth(speed / 0.22) : 16;
    const k = decay(b.dash ? 4.9 : follow, dt);
    const stride = natural / (pace * rate);
    const dx = ((vel.x * c - vel.z * s) * stride) / h,
      dz = ((vel.x * s + vel.z * c) * stride) / h;
    pose.stepX = lerp(pose.stepX ?? dx, dx, k);
    pose.stepZ = lerp(pose.stepZ ?? dz, dz, k);
    pose.arc = lerp(pose.arc ?? spin * stride, spin * stride, k);
  }
  // The foot changes direction first. Give the hips and the pumping
  // arm time to catch up, especially on an immediate reversal.
  if (!runner) return;
  // Fade the long step into a pivot over the same interval as the
  // forward drive. The angular velocity can change in a single tick.
  const across = Math.max(Math.abs(pose.stepX || 0), Math.abs(pose.arc || 0));
  const aim = 1 - (1 - pose.run) * smooth((across - 0.086) / 0.32);
  b.lane = e.walk < 0.07 ? aim : lerp(b.lane ?? aim, aim, decay(19, dt));
  const forward = b.lane * smooth(((pose.stepZ ?? 1) - 0.24) / 0.65);
  b.forward = e.walk < 0.07 ? forward : lerp(b.forward ?? forward, forward, decay(13, dt));
  b.overlap = forwardGait(e.id, pose) * (1 - pose.run);
  b.pump = lerp(b.pump || 0, smooth((pose.run - 0.55) / 0.39), decay(8.1, dt));
}

// The center of mass leads the shoulders under acceleration. Compare the
// actual horizontal velocity to a filtered copy in WORLD space. Rotating in
// place must not be mistaken for a sideways shove. All speeds here are in
// standing heights per second, so the same response scales across the cast.
function loadShift(e, vel, dt, airborne, spin) {
  const { yaw, h, pose } = e;
  const vx = vel.x / h,
    vz = vel.z / h;
  const b = (pose.balance ??= { vx, vz, lean: 0, bank: 0, brake: 0, turn: 0, drop: 0, load: 0 });
  const rate = clamp(Math.sqrt(18 / h), 0.64, 1.44);
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const x = vx - b.vx,
    z = vz - b.vz;
  const drive = airborne ? 0 : clamp(6 * (x * s + z * c), -1, 1);
  const bank = airborne ? 0 : clamp(8 * (x * c - z * s), -1, 1);
  const spring = decay(13 * rate, dt);
  b.vx = lerp(b.vx, vx, decay(5.6 * rate, dt));
  b.vz = lerp(b.vz, vz, decay(5.6 * rate, dt));
  b.lean = lerp(b.lean, drive, spring);
  b.bank = lerp(b.bank, bank, spring);
  b.turn = lerp(b.turn, clamp(spin * 0.57, -1, 1), spring);
  if (airborne) b.drop = Math.max(b.drop, sat(e.pos.y / (h * 0.27)));
  else b.drop *= Math.exp(-dt * 9 * rate);
  // Take a bent-knee catch after a jump or sudden deceleration.
  const landing = airborne ? 0 : b.drop * 1.55;
  b.load = lerp(b.load, Math.max(landing, -drive * 0.42, Math.abs(bank) * 0.13), spring);
}

function contact(state, bone, cosine, sine, release, fade = 0.88) {
  const lock = (state[bone.name] ??= { planted: false, weight: 0, anchor: new V() });
  lock.previousLift = lock.lift || 0;
  const plant = cosine <= 0;
  // Braking can put a just-released toe back inside the support
  // interval. Keep its original anchor through that brief reversal.
  if (plant && !lock.grounded && !release && (sine >= 0 || !lock.weight)) {
    // The previous solved joint, including the last fraction of a turn.
    // No dependency on which frames the renderer happened to draw.
    const m = lock.pad || bone.matrixWorld;
    lock.anchor.setFromMatrixPosition(m);
    lock.angle = Math.atan2(m.elements[8], m.elements[10]);
    // The ankle is behind its flat position when a raised toe lands.
    // Store the footprint so the heel can stay put as the sole lowers.
    if (lock.rock) {
      lock.anchor.x -= lock.rock * Math.sin(lock.angle);
      lock.anchor.z -= lock.rock * Math.cos(lock.angle);
    }
    lock.weight = 1;
  }
  if (release) lock.weight *= release;
  else if (!plant && lock.weight) {
    lock.weight = sine >= 0 ? 0 : Math.min(lock.weight, 1 - smooth(cosine / fade));
  }
  lock.grounded = lock.planted = plant && !release;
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
  stamp(e, state);
  const dash = pose.balance?.dash;
  const free =
    dash || e.attackTime || pose.punch || e.sprint || pose.cover || pose.intercept || e.walk < 0.065;
  const release = free ? Math.exp(-dt * (dash ? 26 : 10)) : 0;
  // After an interrupted swipe the front pad can be above and far
  // ahead of the shoulder. Let the paw finish returning before a
  // stance phase can turn that raised hand into a footprint.
  const pawRelease = pose.release ? Math.exp(-dt * 10) : release;
  const takeoff = e.low ? 0 : Math.sin(flightAngle(pose));
  // Once the heel rolls over the toes it must be free to trail behind
  // the hip. A long walking lock would pull it back to the old footprint.
  const fade = lerp(
    0.88,
    0.327 - 0.075 * (pose.run || 0),
    Math.max(forwardGait(model.id, pose), 0.52 * cuttingStep(model.id, pose)),
  );
  const cosine = Math.cos(e.phase),
    sine = Math.sin(e.phase);
  for (const { s, foot, toes, hand } of model.sides) {
    contact(state, toes || foot, (s * cosine + takeoff) / (1 + takeoff), s * sine, release, fade);
    if (e.low) contact(state, hand, -s * cosine, -s * sine, pawRelease);
  }
}

export function plantedHeading(root, p, bone, target, yaw, offset = 0) {
  const post = p.steps?.stamp;
  const lock = post?.name === bone.name ? post : p.steps?.[bone.name];
  const heading = matchFoot(root, lock, target, yaw, offset, lock === post);
  const brace = p.steps?.brace?.[bone.name];
  return brace ? matchFoot(root, brace, target, heading, 0, true) : heading;
}

function matchFoot(root, lock, target, yaw, offset, wide) {
  if (!lock?.weight) return yaw;
  const direction = root.rotation.y + yaw;
  const angle = deltaAngle(direction, lock.angle);
  offset *= root.scale.y;
  const dx = lock.anchor.x - target.x - offset * Math.sin(lock.angle);
  const dz = lock.anchor.z - target.z - offset * Math.cos(lock.angle);
  const drift = Math.hypot(dx, dz) / root.scale.y;
  // A shove, abrupt reversal or long pivot can put the old footprint
  // out of reach. Yield smoothly rather than wrenching the leg sideways.
  // The support leg of a kick covers an entire lunge. Let it travel
  // a little farther behind the hip before giving up its footprint.
  const span = wide ? 0.274 : 0.16;
  const ease = Math.max(smooth((drift - span) / 0.28), smooth((Math.abs(angle) - 0.65) / 0.74));
  const w = lock.weight * (1 - ease);
  target.x += w * dx;
  target.z += w * dz;
  return yaw + angle * w;
}
