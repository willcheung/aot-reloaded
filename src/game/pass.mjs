// A strike is a short transfer between two moving tangents. Enter with
// the actual line velocity, draw a curve through the contact, then release
// along a clear lane. Collision still resolves each step of the curve.
import { aerialCut, driveBend } from "./strike-drive.mjs";
import { V, decay, deltaAngle, pi, smooth, tau } from "../shared.mjs";
import { projectCollar } from "../characters/collar.mjs";
import { facing } from "../characters/giant.mjs";
import { neckLead } from "./pounce.mjs";
import { followNape, partExit } from "./zones.mjs";
import { strikeDuration, followTime } from "./flight.mjs";
import { clearArc } from "../animation/corkscrew.mjs";

function leave(g, pass, at, out) {
  if (pass.direct) return partExit(g, pass, at, out);
  const bank = pass.bankOut || 0;
  // A defender can twist through a quarter turn while the Scout is
  // inverted. Cut across the live collar. A deep fold needs a flatter
  // exit to clear the moving upper back.
  if (pass.drive?.overhead) {
    const fold = pass.fold || 0;
    const across = (pass.heading == null ? g.e.yaw : pi - pass.heading) - (2.17 + 0.34 * fold) * pass.dir;
    // A high entry has room to level through the cut. Carry its speed
    // across the shoulder instead of driving the boots into the street.
    if (pass.drive.high) return out.set(24 * Math.sin(across), -2.5 + 8.4 * bank, 24 * Math.cos(across));
    return out.set(19 * Math.sin(across), -12 + 16 * fold + 5 * bank, 19 * Math.cos(across));
  }
  // A turning shoulder is already off the foot axis. Follow its actual
  // bearing on release so the blade clears the moving upper back.
  const twist = pass.drive && pass.heading != null ? deltaAngle(g.e.yaw, pi - pass.heading) : 0;
  const angle = g.e.yaw + twist - pi * (0.647 + 0.159 * bank) * pass.dir;
  // Shape the tangent before impact. Adding a vertical impulse only
  // after the hit would snap the pelvis up on the first recovery frame.
  // Rise for a return pass. On a takedown, carry through to the next
  // target without adding the reel's lift to the falling body.
  const returning = g.assisted && g.e.hp > 1 && !pass.crowd && aerialCut(pass);
  const lift = returning ? (pass.quick ? 4.5 : 2.9) * (1 - bank) : 0;
  out.set(23.2 * Math.sin(angle), 10.3 + 19 * bank + lift, 23.2 * Math.cos(angle));
  return bank ? out.setLength(Math.hypot(10.3, 23.2)) : out;
}

// A low cut from above can skim a roof before dropping to the knee.
// Take the open side of a nearby eave as the belt descends. The
// strike still has to clear the wall and reach the same blade contact.
const edge = { support: null };
function roundEave(district, target, aim, t) {
  const height = district.surface(target.x, target.z, 0.82, edge);
  const roof = edge.support;
  if (!roof || roof.fixture || roof.rubble || height <= aim.y || target.y >= height + 3) return;
  const dx = Math.abs(aim.x - roof.x) - roof.w / 2;
  const dz = Math.abs(aim.z - roof.z) - roof.d / 2;
  const gap = Math.max(dx, dz);
  if (gap < 0.44) return;
  const along = dx > dz ? "x" : "z";
  const sign = Math.sign(aim[along] - roof[along]);
  const room = gap + sign * (target[along] - aim[along]);
  const clearance = Math.min(gap - 0.06, 0.75);
  if (room >= clearance) return;
  const press = smooth(t / 0.42) * smooth((height + 3 - target.y) / 3) * smooth((room + 1.8) / 1.2);
  target[along] += sign * (clearance - room) * press;
}

// A clean strike with room to recover earns a full roll. Check the
// predicted flight path, including gravity. A skim uses a smaller bank.
export function releasePose(g, pass) {
  const { vel } = g.p;
  const topple = (pass.zone === 1 || pass.zone === 2) && !!g.e.fall?.temporary;
  const disarm = (pass.zone === 3 || pass.zone === 4) && g.e.refractory?.[pass.zone] > 0;
  const aerial = aerialCut(pass);
  const canTurn =
    (aerial ||
      pass.crit ||
      topple ||
      disarm ||
      pass.form === "rake" ||
      (pass.form === "cross" && pass.paired)) &&
    !pass.low &&
    vel.y > 4 &&
    vel.length() > 16;
  let turn = followTime.turn;
  let roll = canTurn && clearArc(g.p, g.district, turn + followTime.delay, disarm ? 1.8 : 1.26);
  // A roof just beyond the inversion may still leave room for a tight
  // tuck. Finish before the eave or stay in a shallow bank throughout.
  if (canTurn && !roll && pass.launch === "flip" && clearArc(g.p, g.district, 0.5 + followTime.delay, 1.4)) {
    turn = 0.5;
    roll = true;
  }
  const heading = pass.heading ?? pi - g.e.yaw;
  const side = Math.sign(vel.x * Math.cos(heading) + vel.z * Math.sin(heading)) || pass.dir;
  return { axis: vel.clone().normalize(), side, roll, turn, cork: topple && roll, sweep: disarm && roll };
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

const up = new V(0, 1, 0);

// Approach a bent back from its exposed side, not horizontally
// through the raised shoulder. The same pitch guides the wrists
// and carries the outgoing tangent over the far shoulder.
function slopedNape(e, pass) {
  const axis = facing(e.yaw).negate();
  if (e.low || e.fall) return axis;
  const normal = e.nape.clone().sub(e.pivot).normalize();
  const amount = smooth((normal.y - 0.17) / 0.27);
  // When a punch winds up the shoulder girdle can turn almost a
  // quarter turn before the planted feet. Follow the open side of
  // the shoulder instead of passing through it on the old heading.
  const back = new V().setFromMatrixColumn(e.model.bones.chest.matrixWorld, 2).normalize().negate();
  const sideways = Math.atan2(axis.z * back.x - axis.x * back.z, axis.dot(back));
  const flex = e.model.profile.collar ? 1 - smooth((amount - 0.14) / 0.35) : 0;
  const turn = Math.abs(sideways);
  const twist = e.model.profile.collar ? smooth((turn - 0.21) / 0.61) : 0;
  const bank = Math.max(twist, flex * smooth((back.y - 0.31) / 0.32)) * smooth((back.y - 0.14) / 0.37);
  const under = Math.max(twist, flex * smooth((turn - 0.09) / 0.29)) * smooth((-back.y - 0.08) / 0.24);
  if (!amount && !twist && !bank && !under && pass.slope == null) return axis;
  pass.sideClear = flex * smooth((turn - 0.27) / 0.67) * smooth((sideways * pass.dir - 0.15) / 0.63);
  pass.bankOut = amount;
  pass.slope = Math.max(0.97 * amount, 0.6 * bank) - 0.39 * under;
  // The inside shoulder only obstructs a pass curving back toward it.
  pass.roundBack = bank * flex * (1 - smooth((-sideways * pass.dir - 0.18) / 0.55));
  // Paired edges need both shoulders within reach. Always interpolate
  // from the initial reach so we don't accumulate distance per frame.
  const extension = (pass.extension ??= pass.reach || 0);
  const room = 0.15 + 0.04 * bank - extension * 0.72 - (pass.paired ? 0.106 : 0);
  pass.reach = extension + 0.18 * amount + room * twist;
  normal.y = 0;
  axis.lerp(normal.normalize(), 0.65 * amount).normalize();
  if (twist) axis.applyAxisAngle(up, sideways * 0.75 * twist * (1 - amount));
  pass.heading = Math.atan2(-axis.x, axis.z);
  axis.multiplyScalar(Math.cos(pass.slope));
  axis.y = Math.sin(pass.slope);
  return axis;
}

// A folded collar can sit well outside the neck joint. Keep the belt
// on the exposed side and use the outer part of both blades. Measure
// from the original reach each tick so shoulder motion cannot accumulate.
function diveLane(e, pass, axis) {
  const rear = new V().setFromMatrixColumn(e.model.bones.chest.matrixWorld, 2).normalize().negate();
  const pitch = smooth((rear.y - 0.1) / 0.43) * (1 - smooth((axis.y - 0.01) / 0.39));
  axis.lerp(rear, 0.62 * pitch).normalize();
  const surface = projectCollar(e.model, e.nape, new V()).sub(e.nape);
  const depth = surface.length();
  axis.lerp(surface.clone().normalize(), 0.44 * smooth((depth - 0.2) / 0.49)).normalize();
  pass.fold = smooth((depth - 0.224) / 0.254);
  pass.slope = Math.asin(axis.y);
  pass.heading = Math.atan2(-axis.x, axis.z);
  pass.reach = pass.extension + 0.83 * Math.max(0, surface.dot(axis));
}

export function strikeArc(g, pass, point, dt) {
  const { p, e } = g;
  const prone = pass.direct && !pass.zone && e.fall && !g.forest;
  if (prone) followNape(e, pass, g.district, dt, point);
  let axis = pass.direct ? pass.axis : slopedNape(e, pass);
  if (pass.drive?.overhead && e.model.profile.collar) diveLane(e, pass, axis);
  // A rising target can already have turned away from its fall axis.
  if (pass.direct && !pass.zone && !pass.low && e.model.profile.collar) {
    const rear = new V(0, 0, -1).transformDirection(e.model.bones.chest.matrixWorld);
    const turn = smooth((0.96 - rear.dot(axis)) / 0.49) * (1 - smooth((Math.abs(rear.y) - 0.21) / 0.36));
    axis = axis
      .clone()
      .lerp(rear.setY(0).normalize(), 0.57 * turn)
      .normalize();
    pass.heading = Math.atan2(-axis.x, axis.z);
    pass.reach = 0.165 * turn;
  }
  const aim = point.clone().addScaledVector(axis, 1.04 + (pass.reach || 0));
  aim.y += pass.low || (e.low && !pass.direct) ? (pass.level ?? 0.51) : -0.84;
  const intended = aim.y;
  // If the stance is now behind a wall, let the collision stop the
  // pass. Chasing the roof height would fling the scout into the air.
  const floor = g.forest ? intended : g.district.surface(aim.x, aim.z, 0.33) + 0.64;
  const blocked = prone && floor > intended + 0.21;
  // A moving wrist can cross a roof edge during the pull. Steer at
  // the real surface instead of jumping to the roof and back down.
  // Scenery and the final lane test still prevent hits through it.
  if (!blocked && !(pass.drive && pass.zone && floor > intended + 0.21)) aim.y = Math.max(aim.y, floor);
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
    if (pass.drive) {
      pass.bend = driveBend(g, pass, aim, axis);
      if (pass.drive.overhead) {
        pass.approach = axis.clone().setY(0).normalize();
        pass.guide = aim.clone();
      }
      const close = 1 - smooth((pass.start.distanceTo(aim) - 3) / 4.4);
      pass.transfer = pass.low ? 0 : (pass.direct ? 0.25 : -1) * close * pass.dir;
    }
    // A climbing cut can reverse almost the whole horizontal velocity.
    // Start driving earlier so the belt never has to catch up with the
    // blades after hitting the flight speed limit.
    if (aerialCut(pass)) {
      const across = aim.clone().sub(pass.start);
      pass.reverse = across.lengthSq() > 16 && across.dot(pass.exit) < 0;
    }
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
    const rate = pass.drive?.overhead ? 68 : pass.pounce ? 19 : pass.drive ? 13 : 49;
    pass.drift.lerp(drift, decay(rate, dt));
  }
  pass.previous = projected;
  const exit = leave(g, pass, aim, new V());
  // Commit to the chosen side over the final 90 ms. A different
  // opening between houses must not pull the belt backwards on contact.
  const turning = pass.direct && pass.zone && !pass.low && !pass.pounce;
  const steer = turning ? smooth((pass.duration - pass.age) / (pass.drive ? 0.23 : 0.09)) : 1;
  pass.exit.lerp(exit, decay(22, dt) * steer);
  // The velocity measured between two positions belongs to the
  // middle of their interval. Aim for the release tangent half a
  // tick early, without advancing the swing clock or the hit.
  const lead = turning || pass.drive?.overhead ? dt * 0.5 : 0;
  const duration = pass.duration - lead;
  const t = pass.age >= duration - 1e-8 ? 1 : pass.age / duration;
  // Quintic Hermite interpolation with zero endpoint acceleration.
  // The target is sampled each tick. Project it forward over the
  // remaining time to avoid adding its speed to the outgoing tangent.
  const u = 1 - t;
  let blend = t * t * t * (10 - 15 * t + 6 * t * t);
  let entry = t * u * u * u * (1 + 3 * t) * duration;
  let leaveBy = u * t * t * t * (1 + 3 * u) * duration;
  if (pass.drive) {
    // A long quintic inherits too much of the two end velocities and
    // doubles back in the middle. Localise each tangent to its own end.
    entry = t * u ** 6 * (1 + 6 * t) * duration;
    const power = pass.drive.overhead ? 15 : 5;
    leaveBy = u * t ** power * (1 + power * u) * duration;
  } else if (pass.reverse || (pass.pounce && duration > 0.21)) {
    // On a long dive the quintic would hit the speed limit halfway, then
    // have to catch up. Ease onto a longer cruise between the two ramps.
    const w = pass.reverse ? 0.33 : 0.257,
      half = w * 0.5;
    const a = rampArea(t, w),
      b = half - rampArea(u, w);
    blend = (t - a - b) / (1 - w);
    entry = (a - half * blend) * duration;
    leaveBy = (half * blend - b) * duration;
  }
  const remaining = t === 1 ? 0 : u * duration + lead;
  leaveBy += blend * Math.min(lead, remaining);
  const horizon = pass.pounce ? 0.043 : pass.drive ? 0.052 : 0;
  const contact = projected
    .clone()
    .addScaledVector(pass.drift, horizon ? horizon * Math.tanh(remaining / horizon) : remaining);
  // Follow the large movement of a shoulder, not each small correction
  // of the surface normal. The wrists still aim at the live skin. Close
  // the remaining error progressively through the draw.
  if (pass.drive?.overhead) {
    // A counter can swing the neck and reverse its normal in the
    // middle of the dive. Track the skin progressively, keeping the
    // initial outside lane until the edge itself comes through.
    const chase = smooth((pass.guide.distanceTo(aim) - 0.85) / 1.67);
    pass.guide.lerp(aim, decay(6 + 12 * chase, dt));
    const home = smooth(1 - remaining / 0.16);
    contact.lerpVectors(pass.guide, contact, home);
    // Unwind the bank into the live shoulder plane over the last arc.
    axis = pass.approach
      .clone()
      .lerp(axis, smooth(1 - remaining / 0.32))
      .normalize();
  } else if (pass.drive && !pass.pounce) {
    pass.plan ??= contact.clone();
    pass.plan.addScaledVector(pass.drift, dt * smooth(remaining / 0.088));
    pass.plan.lerp(contact, decay(26, dt));
    const radius = 0.026 + 0.57 * smooth(remaining / 0.133);
    pass.plan.sub(contact).clampLength(0, radius).add(contact);
  }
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
  if (pass.drive) {
    if (pass.drive.high) {
      // Carry the roll sideways, then accelerate down as the gas fires.
      // Retiming only height preserves entry speed and the exit tangent.
      const drop = t * (1 - 0.72 * u);
      const descent = drop ** 3 * (10 - 15 * drop + 6 * drop * drop);
      target.y += (contact.y - pass.start.y) * (descent - blend);
    }
    const weight = (4 * t * u) ** 3;
    target.addScaledVector(pass.bend, weight);
    if (pass.drive.overhead) {
      // Stay outside the raised arm on the way up. Release the
      // sideways pull before the vertical drop to accelerate through it.
      const hold = smooth((t - 0.42) / 0.33) * clearanceEase(u / 0.38);
      target.addScaledVector(axis, 2.63 * hold);
      target.x -= axis.z * pass.dir * 1.68 * hold;
      target.z += axis.x * pass.dir * 1.68 * hold;
      if (!pass.drive.high) target.y += 2.42 * smooth((t - 0.51) / 0.25) * clearanceEase(u / 0.286);
    }
    // On a tight line, rounding the shoulder can cancel almost all of
    // the incoming speed. Carry the belt sideways through the apex.
    const transfer = pass.transfer * Math.sin(tau * t) * weight;
    target.x -= axis.z * transfer;
    target.z += axis.x * transfer;
    if (!pass.direct && !e.low) {
      // The reel starts alongside the ear. A direct chord to the
      // cutting plane clips the outer shoulder as the feet trail.
      // Round that shoulder before dropping to blade height.
      const corner = smooth(t / 0.68) * (pass.drive.overhead ? 0.31 + 0.64 * smooth((t - 0.52) / 0.28) : 1);
      const arc = (corner * remaining ** 2) / (remaining ** 2 + (pass.drive.overhead ? 0.12 : 0.092) ** 2);
      const breadth = 0.82 + 1.13 * smooth(((pass.slope || 0) - 0.1) / 0.48);
      const sweep =
        (pass.dir * breadth * corner * remaining ** 2) /
        (remaining ** 2 + (pass.drive.overhead ? 0.096 : 0.067) ** 2);
      target.addScaledVector(axis, (pass.drive.overhead ? 3.65 : 1.92) * arc);
      target.x -= axis.z * sweep;
      target.z += axis.x * sweep;
      target.y += 1.09 * arc;
    } else if (pass.zone) {
      // A forearm or shin can turn across the intended tangent. Keep
      // the belt outside its cutting plane while threading both wrists.
      const arc = (smooth(t / 0.76) * remaining ** 2) / (remaining ** 2 + 0.079 ** 2);
      target.addScaledVector(axis, (pass.zone >= 3 || pass.drive.elbow ? 1.24 : 0.72) * arc);
      if (pass.drive.elbow) {
        // The arm crosses in the first quarter of the drop. Release the
        // bank well before the steel reaches the shin.
        const slip = 4 * t * (u / 0.75) ** 3;
        target.addScaledVector(pass.drive.elbow, slip * slip);
      }
      // The outside return must go around the upper arm before the
      // hands close on the wrist. Fade to the same point and tangent.
      if (pass.drive.guardArc) {
        const round = pass.drive.guardArc * 0.5 * (arc + weight);
        target.x += axis.z * round;
        target.z -= axis.x * round;
      }
    }
    // A steep exit tangent can dip below the street just before a low
    // contact. Compress that portion of the arc above the paving.
    if (target.y < 0.64) target.y = 0.2 + 0.44 * Math.exp((target.y - 0.64) / 0.44);
  }
  // Leave elbow room while reaching across a broad surface. This
  // term peaks before the swing and vanishes at both endpoints.
  if (!pass.low && !pass.pounce) {
    // Keep both hands clear of a raised elbow or brow a little longer.
    const high = turning && pass.zone >= 3;
    const room =
      (pass.bankOut || 0) * 0.13 +
      (pass.roundBack || 0) * 0.22 +
      (pass.sideClear || 0) * 0.42 +
      (high ? 0.142 : 0.092) +
      (pass.drive?.overhead ? pass.extension : pass.reach || 0) * 1.77;
    // On a broad neck the leading glove sweeps past the trapezius
    // before the paired edges land. Hold the extra room a few ms
    // longer without moving the point or the exit tangent.
    const taper = high
      ? 0.063
      : 0.078 -
        Math.max(0.039 * Math.max(pass.roundBack || 0, pass.sideClear || 0), 0.035 * (pass.bankOut || 0)) -
        (pass.direct ? 0 : (pass.reach || 0) * 0.045);
    const release = pass.drive
      ? clearanceEase(remaining / (pass.drive.overhead ? 0.19 : 0.128))
      : aerialCut(pass)
        ? clearanceEase(remaining / 0.072)
        : clearanceEase((remaining - 0.005) / taper);
    target.addScaledVector(axis, room * clearanceEase(t / 0.6) * release);
  }
  if (pass.drive && pass.zone && pass.zone <= 2 && pass.start.y > aim.y + 2.5 && !g.forest)
    roundEave(g.district, target, aim, t);
  if (turning && t < 1 && !pass.drive) {
    pass.bank ??= bankOffset(pass, aim);
    // Vanish with zero slope and curvature at both ends.
    target.addScaledVector(pass.bank, (4 * t * u) ** 4 * (1.5 - t));
    roundTurn(p, pass, target, remaining, dt);
  }
  return { target, aim, intended, blocked, done: t === 1 };
}
