import { V, pi, sat, smooth, decay, lerp } from "../shared.mjs";
import { facing } from "../characters/giant.mjs";

// A move starts at the end of an ordinary cable step. Match that
// velocity in world space, including the motion of the neck. Remove
// the velocity offset with a curve that settles back onto the path.
// The last part of the approach must remain on the actual strike path.
export function enterSkill(p, pass, to, dt) {
  const duration = pass.move === "crosscut" ? 0.157 : 0.24;
  if (pass.age >= duration) return;
  if (!pass.inlet) {
    const v = to
      .clone()
      .sub(p.pos)
      .multiplyScalar(1 / dt);
    pass.inlet = p.vel.clone().sub(v);
  }
  const t = pass.age / duration;
  const u = 1 - t;
  to.addScaledVector(pass.inlet, pass.age * u * u * u * (1 + 3 * t));
}

export function departure(e, pass) {
  const spiral = pass.move === "cyclone";
  // Leave along the far shoulder rather than reversing over the head.
  const v = facing(e.yaw - pi * (spiral ? 0.78 : 0.63) * pass.dir);
  v.multiplyScalar(spiral ? 27 : 23);
  v.y = spiral ? 13 : 9;
  return v;
}

const collar = new V(),
  back = new V(),
  up = new V(0, 1, 0);

// The first cut dives under the near shoulder. The nape follows the
// neck, but the broad slope below it follows the chest. Turn the sweep
// with the neck and pitch the low part of the arc along the upper back.
// Phase 1 and 3 are the two contacts, with the bank between them.
export function crossShoulder(e, pass, local, forward, right, phase) {
  const { neck, chest } = e.model.bones;
  collar.setFromMatrixColumn(neck.matrixWorld, 2).normalize().negate();
  back.setFromMatrixColumn(chest.matrixWorld, 2).normalize().negate();
  const lateral = collar.dot(right);
  const rear = -collar.dot(forward);
  const across = lateral * pass.dir;
  const radius = e.pivot.distanceTo(e.nape);
  const broad = smooth((radius - 1.36) / 0.68);
  const narrow = smooth((1 - radius) / 0.25);

  // Commit to the clearance on approach. A recoil must not switch
  // routes halfway through the turn. Leave an open lane untouched.
  if (!pass.connected)
    pass.clearance = Math.max(
      pass.clearance || 0,
      broad,
      narrow,
      smooth((Math.abs(back.y) - 0.18) / 0.16),
      smooth((across - 0.17) / 0.25),
    );
  if (!pass.clearance) return;

  // Round the bank so the retreating neck cannot stall the belt.
  // Leave room for the returning glove on a broad back or high skull.
  const bank = sat((phase - 1.14) / 1.38);
  pass.standoff = (0.23 * broad + 0.21 * narrow) * smooth((phase - 2.38) / 0.45);
  local.z -= pass.standoff + 0.53 * broad * (4 * bank * (1 - bank)) ** 2;

  const weight = pass.clearance * smooth(phase / 0.86) * (1 - smooth((phase - 1.53) / 1.12));
  const oblique = smooth((across - 0.39) / 0.4);
  const steer = 1 - oblique * (1 - smooth((phase - 0.27) / 0.7));
  const turn = Math.atan2(-lateral, Math.max(0.3, rear)) * weight * steer;
  // The blade can cut more obliquely than the harness. As the neck
  // turns side-on, keep the belt inside the valid rear approach cone.
  const lane = Math.max(0, 1 + radius * (rear - 0.64 * Math.abs(lateral)));
  const angle = Math.sign(turn) * Math.min(Math.abs(turn) * (0.73 - 0.405 * broad), lane);
  const arc = turn * 0.91;
  pass.heading = pi - e.yaw - angle;

  // Duck under a head tilted back. Match the arm pitch and reach
  // used by the stroke so the working blade still crosses the nape.
  const tilt = Math.max(0, back.y, collar.y);
  const bend = (1 - broad) * smooth((-collar.y - 0.015) / 0.3);
  const duck = bend * weight * (1 - smooth((phase - 0.73) / 0.34));
  local.y -= 0.6 * duck;
  local.z -= 0.49 * duck;
  const slope =
    weight * (1.16 * tilt * smooth((tilt - 0.08) / 0.22) - 0.27 * bend * (1 - smooth((phase - 1) / 0.4)));
  pass.slope = slope;
  pass.reach = slope * 0.09;
  const space =
    weight *
    (0.115 +
      0.09 * broad +
      0.145 * narrow +
      (0.405 * oblique + 0.14 * broad) * smooth((phase - 0.94) / 0.24));
  const height = local.y - pass.level;
  // Smooth the hinge at neck height instead of snapping from one
  // tangent to the other as the pilot passes through the cut.
  const dive = 0.5 * (Math.hypot(height, 0.082) - height);
  local.y += space * (0.37 + slope) + Math.sin(slope) * (1.04 + pass.reach) + dive * (1 - Math.cos(slope));
  const x = local.x;
  const z = local.z - space * (0.82 - 0.36 * slope) - dive * Math.sin(slope);
  local.x = x * Math.cos(arc) + z * Math.sin(angle);
  local.z = -x * Math.sin(arc) + z * Math.cos(angle);
}

// Round the approach to a clearance height so that the harness never
// has to snap from a dive to a horizontal line in one step.
function lift(gap, rounding) {
  return 0.5 * (gap + Math.hypot(gap, rounding));
}

// Jaw carries the neck nearly parallel to the ground. A pounce can
// put the first cut high in the air and the return at ground level.
// All heights here are relative to the moving nape, except crossHeight.
export function crossLow(e, pass, local, phase, dt) {
  const floor = e.h * 0.33 - e.nape.y;
  const crouch = smooth((floor - 1.27) / 0.31);
  const entry = smooth((phase - 0.09) / 0.57);
  const first = entry * (1 - smooth((phase - 0.92) / 0.68));
  const second = smooth((phase - 2.09) / 0.55);

  // Stay just clear of the collision volume even when the skull sinks
  // below it. In flight lift the trailing shin over the shoulder.
  local.y += lift(floor + 0.075 - 0.057 * crouch - local.y, 0.235) * smooth(pass.progress / 0.25);
  const shoulder = 0.86 - 1.41 * smooth((phase - 1) / 0.73);
  local.y += lift(shoulder - local.y, 0.38 - 0.24 * crouch) * entry * (1 - smooth((phase - 1.75) / 0.55));
  local.z += 0.46 * smooth((2.22 - Math.abs(local.x)) / 1.8);

  // Round the far turn and let the belt follow through as the paws
  // arrest the fall. Track the neck exactly again before the next cut.
  if (pass.double) {
    const bank = sat((phase - 1.02) / 1.24);
    // Leave lateral speed in reserve for a descending neck. Both
    // ends stay on the contact curve with their original tangents.
    local.z -= 1.13 * (4 * bank * (1 - bank)) ** 2;
    const bridge = smooth((phase - 1.05) / 0.43) * (1 - smooth((phase - 2.2) / 0.53));
    local.y += lift(floor + 0.9 - local.y, 0.5) * bridge;
    const height = e.nape.y + local.y;
    pass.crossHeight = lerp(pass.crossHeight ?? height, height, decay(39, dt));
    const follow = smooth((phase - 1.03) / 0.24) * (1 - smooth((phase - 2.51) / 0.45));
    local.y += (pass.crossHeight - height) * follow;
  }

  // Cut obliquely across the mane, then roll out on the other wrist.
  // Move the hips with the shoulder so only the blade enters the back.
  const dir = pass.second ? -pass.dir : pass.dir;
  pass.heading = pi - e.yaw + 0.74 * dir * first;
  pass.slope = (0.13 + 0.1 * crouch) * first - 1.2 * second;
  pass.reach = 0;
  const offset = (pass.lowOffset ??= new V());
  offset.set((0.38 * first + 0.05 * second) * dir, 0.17 * second, -0.032 * first - 0.39 * second);
  local.add(offset);
}

// On the last descending cut the outgoing line leads across the
// incoming one. Use the interval between contact and release to
// circle the harness away from the back. Integrate the changing
// velocity over each step, including partial steps during hit-stop.
export function bankCrosscut(p, pass, e, dt) {
  if (!pass.arc) {
    const out = departure(e, pass);
    const entry = p.vel.clone();
    const turn = pass.double || pass.second;
    const side = facing(e.yaw + pi / 2).multiplyScalar(turn ? pass.dir * 1.47 : 0);
    // Pay the extra distance back over the bow, keeping departure velocity.
    side.addScaledVector(facing(e.yaw), turn ? -1.13 + (pass.standoff || 0) : -0.59);
    side.y = e.low ? 0.34 : turn ? -1.08 : -0.68;
    if (pass.lowOffset) side.sub(pass.lowOffset.clone().applyAxisAngle(up, e.yaw));
    pass.arc = {
      out,
      side,
      origin: p.pos.clone(),
      entry,
      span: pass.duration - pass.age + dt,
    };
  }
  const { out, origin, entry, span, side } = pass.arc;
  const age = pass.age - pass.duration + span;
  const t = sat(age / span);
  const blend = t * t * t * (1 - 0.5 * t);
  const bow = t * t * t * (10 + t * (6 * t - 15));
  return new V()
    .copy(origin)
    .addScaledVector(entry, (t - blend) * span)
    .addScaledVector(out, blend * span + Math.max(0, age - span))
    .addScaledVector(side, bow);
}

// Carry the belt through the last turn of the spiral. Take the actual
// velocity at the end of the orbit, since the speed limit can put the
// pilot behind the nominal cable path. Curl across the neck and open
// into the release, tracking the live target through the turn.
export function finishSpiral(p, pass, e, dt) {
  // Aim for the middle of the same 120 Hz contact tick as the blades.
  const left = pass.duration - pass.age + 0.004;
  if (!pass.spiral) {
    pass.spiral = {
      span: left + dt,
      from: p.pos.clone(),
      entry: p.vel.clone(),
    };
  }
  const { span, from, entry } = pass.spiral;
  const u = sat(left / span),
    t = 1 - u;
  const forward = facing(e.yaw);
  const across = facing(e.yaw + pi / 2);
  const end = e.nape.clone().addScaledVector(forward, -1.03);
  end.y += pass.level;
  const out = departure(e, pass);
  // The end has zero curvature. The sideways bow vanishes with
  // both derivatives so the outgoing velocity survives the handoff.
  const sweep = (4 * t * u) ** 3;
  // Rise over the back at three quarters of the turn. Without
  // this lift the downward leg of the arc clips a crouched shoulder
  // and the collision sweep has to push the scout out in one step.
  const lift = (t * t * t * u) / (0.75 ** 3 * 0.25);
  // A crouching neck needs a wider, shorter crest to clear the last shoulder.
  end.y += e.low ? 0.4 * lift ** 4 : 0.325 * lift ** 3;
  return from
    .clone()
    .lerp(end, t * t * (1 + 2 * u + 3 * t * t * u * u))
    .addScaledVector(entry, span * t * u * u * u * (1 + t))
    .addScaledVector(out, -left * t * t * (1 + 2 * u))
    .addScaledVector(across, (e.low ? 1.15 : 0.81) * pass.dir * sweep)
    .addScaledVector(forward, -0.694 * sweep);
}
