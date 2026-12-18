// A strike is a short transfer between two moving tangents. Enter with
// the actual line velocity, draw a curve through the contact, then release
// along a clear lane. Collision still resolves each step of the curve.
import { V, decay, pi, smooth } from "../shared.mjs";
import { facing } from "../characters/giant.mjs";
import { neckLead } from "./pounce.mjs";
import { partExit } from "./zones.mjs";
import { strikeDuration, followTime } from "./flight.mjs";

function leave(g, pass, at, out) {
  if (pass.direct) return partExit(g, pass, at, out);
  const angle = g.e.yaw - pi * 0.647 * pass.dir;
  return out.set(23.2 * Math.sin(angle), 10.3, 23.2 * Math.cos(angle));
}

// A clean strike with room to recover earns a full roll. Check the
// predicted flight path, including gravity. A skim uses a smaller bank.
export function releasePose(g, pass) {
  const { pos, vel } = g.p;
  let roll = pass.crit && !pass.low && vel.y > 4 && vel.length() > 16;
  for (let i = 0; roll && i <= 9; i++) {
    const t = (i * (followTime.turn + followTime.delay)) / 9,
      x = pos.x + vel.x * t,
      z = pos.z + vel.z * t;
    const feet = pos.y + t * (vel.y - 11.5 * t);
    if (feet < g.district.surface(x, z, 1.2) + 1.26 || g.district.treeAt?.(x, z, 1.2)) roll = false;
  }
  const heading = pass.heading ?? pi - g.e.yaw;
  const side = Math.sign(vel.x * Math.cos(heading) + vel.z * Math.sin(heading)) || pass.dir;
  return { axis: vel.clone().normalize(), side, roll };
}

// Integral of the decelerating half of a smoothstep ramp.
function rampArea(x, width) {
  const k = Math.min(x / width, 1);
  return width * k * (1 - k * k * (1 - 0.5 * k));
}
// Keep velocity, acceleration and jerk continuous when the pass
// reaches the outgoing tangent, including on a short 19-tick strike.
function clearanceEase(x) {
  x = Math.min(Math.max(0, x), 1);
  return x ** 4 * (35 - x * (84 - x * (70 - 20 * x)));
}

// A direct Hermite curve nearly stops when a limb comes towards the
// blades and the release heads back out along the same line. Bank away
// from the cut plane, then sweep back in. Pick the side once, before
// a moving elbow or a new route around a roof can flip that plane.
function bankOffset(pass, aim) {
  const incoming = pass.entry.clone().normalize();
  const outgoing = pass.exit.clone().normalize();
  const approach = aim.clone().sub(pass.start).normalize();
  const along = incoming.dot(outgoing);
  const bend = smooth((0.45 - Math.min(along, approach.dot(outgoing))) / 1.1);
  const side = incoming.clone().cross(outgoing);
  const away = side.dot(approach) > 0 ? -1 : 1;
  const sweep = outgoing.addScaledVector(incoming, -along);
  // About a shoulder width at most. Fade out for parallel paths.
  const offset = side
    .multiplyScalar(away * 0.4)
    .addScaledVector(sweep, -0.2)
    .multiplyScalar(bend / Math.max(0.42, sweep.length()));
  // The extra arc may travel across the skin or away from it.
  return offset.addScaledVector(pass.axis, -Math.min(0, offset.dot(pass.axis)));
}

// When a foot plants or a guard comes up during a cut, steer into
// the correction instead of reversing the belt in a single tick.
// Carry part of the offset forward. Let the blade take the final
// four ticks at 120 Hz, and always test the exact endpoint for a hit.
function roundTurn(p, pass, target, remaining, dt) {
  const weight = smooth(remaining / 0.033);
  const stride = target.clone().sub(p.pos);
  if (pass.slip) stride.addScaledVector(pass.slip, 0.5 * weight);
  const excess = p.vel.angleTo(stride) - 70 * dt;
  if (excess > 0 && p.vel.lengthSq() > 1e-4) {
    const normal = stride.clone().cross(p.vel);
    if (normal.lengthSq() < 1e-10) {
      // Exactly opposite vectors have no unique turn plane.
      normal.set(0, 1, 0).cross(p.vel);
      if (normal.lengthSq() < 1e-10) normal.set(pass.dir, 0, 0);
    }
    const brake = 1 - 0.25 * weight * smooth(excess);
    const length = Math.max(3.4 * dt * weight, stride.length() * brake);
    stride.applyAxisAngle(normal.normalize(), excess * weight).setLength(length);
  } else if (!pass.slip) return;
  pass.slip ??= new V();
  pass.slip.copy(stride).add(p.pos).sub(target).clampLength(0, 0.26);
  target.add(pass.slip);
}

export function strikeArc(g, pass, point, dt) {
  const { p, e } = g;
  const axis = pass.direct ? pass.axis : facing(e.yaw).negate();
  const aim = point.clone().addScaledVector(axis, 1.04 + (pass.reach || 0));
  aim.y += pass.low || (e.low && !pass.direct) ? 0.51 : -0.84;
  const intended = aim.y;
  if (!g.forest) aim.y = Math.max(aim.y, g.district.surface(aim.x, aim.z, 0.33) + 0.64);
  if (!pass.entry) {
    // The first travel tick runs at full speed after the slow strike
    // window. Align the curve to that interval to avoid a short last step.
    let length = pass.duration ?? strikeDuration;
    if (e.low && e.smash > 0) {
      pass.pounce = true;
      // A leaping nape can drop several metres during a cut. Budget for
      // the dive and its recovery before committing to the turn.
      for (let i = 0; i < 4; i++) {
        const travel = Math.abs(aim.y + neckLead(e, length - dt) - p.pos.y);
        length = Math.max(length, Math.min(0.37, 0.1 + travel / 29));
      }
    }
    pass.duration = Math.ceil(length / dt - 1e-8) * dt;
    pass.entry = p.vel.clone();
    pass.previous = null;
    pass.drift = new V();
    pass.exit = leave(g, pass, aim, new V());
  }
  // Compensate for the motion of the target plane. Let the tangent
  // follow turns smoothly even when a wall changes the preferred exit.
  const projected = aim.clone();
  projected.y += neckLead(e, Math.max(0, pass.duration - pass.age));
  if (pass.previous) {
    const drift = projected
      .clone()
      .sub(pass.previous)
      .multiplyScalar(1 / dt)
      .clampLength(0, 26);
    pass.drift.lerp(drift, decay(pass.pounce ? 19 : 49, dt));
  }
  pass.previous = projected;
  const exit = leave(g, pass, aim, new V());
  // Commit to the chosen side over the final 90 ms. A different
  // opening between houses must not pull the belt backwards on contact.
  const turning = pass.direct && pass.zone && !pass.low && !pass.pounce;
  const steer = turning ? smooth((pass.duration - pass.age) / 0.09) : 1;
  pass.exit.lerp(exit, decay(22, dt) * steer);
  // The velocity measured between two positions belongs to the
  // middle of their interval. Aim for the release tangent half a
  // tick early, without advancing the swing clock or the hit.
  const lead = turning ? dt * 0.5 : 0;
  const duration = pass.duration - lead;
  const t = pass.age >= duration - 1e-8 ? 1 : pass.age / duration;
  // Quintic Hermite interpolation with zero endpoint acceleration.
  // The target is sampled each tick. Project it forward over the
  // remaining time to avoid adding its speed to the outgoing tangent.
  const u = 1 - t;
  let blend = t * t * t * (10 - 15 * t + 6 * t * t);
  let entry = t * u * u * u * (1 + 3 * t) * duration;
  let leaveBy = u * t * t * t * (1 + 3 * u) * duration;
  if (pass.pounce && duration > 0.21) {
    // On a long dive the quintic would hit the speed limit halfway, then
    // have to catch up. Ease onto a longer cruise between the two ramps.
    const w = 0.257,
      half = w * 0.5;
    const a = rampArea(t, w),
      b = half - rampArea(u, w);
    blend = (t - a - b) / (1 - w);
    entry = (a - half * blend) * duration;
    leaveBy = (half * blend - b) * duration;
  }
  const remaining = t === 1 ? 0 : u * duration + lead;
  leaveBy += blend * Math.min(lead, remaining);
  const contact = projected
    .clone()
    .addScaledVector(pass.drift, pass.pounce ? 0.043 * Math.tanh(remaining / 0.043) : remaining);
  if (pass.pounce) {
    // When the paws plant, the neck compresses. In the last 35 ms
    // soften corrections so the body keeps the chosen exit tangent.
    if (!pass.plan) pass.plan = contact;
    else pass.plan.lerp(contact, smooth(remaining / 0.035));
  }
  const target = pass.start
    .clone()
    .lerp(pass.plan ?? contact, blend)
    .addScaledVector(pass.entry, entry)
    .addScaledVector(pass.exit, -leaveBy);
  // Leave elbow room while reaching across a broad surface. This
  // term peaks before the swing and vanishes at both endpoints.
  if (!pass.low && !pass.pounce) {
    // Keep both hands clear of a raised elbow or brow a little longer.
    const high = turning && pass.zone >= 3;
    const room = (high ? 0.142 : 0.092) + (pass.reach || 0) * 1.77;
    const release = clearanceEase((remaining - 0.005) / (high ? 0.063 : 0.078));
    target.addScaledVector(axis, room * clearanceEase(t / 0.6) * release);
  }
  if (turning && t < 1) {
    pass.bank ??= bankOffset(pass, aim);
    // Vanish with zero slope and curvature at both ends.
    target.addScaledVector(pass.bank, (4 * t * u) ** 4 * (1.5 - t));
    roundTurn(p, pass, target, remaining, dt);
  }
  return { target, aim, intended, done: t === 1 };
}
