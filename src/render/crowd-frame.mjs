import { V, smooth } from "../shared.mjs";

const axis = new V(),
  bone = new V(),
  nearest = new V();

// Measure the trunk crossing the camera boom. The skin shader uses the
// overlap to widen clearance locally, without fading the whole actor.
export function crowdVeil(unit, eye, pilot) {
  axis.subVectors(pilot, eye);
  const length = axis.length();
  if (!length) return 0;
  axis.multiplyScalar(1 / length);
  const { bones } = unit.model;
  const trunk = unit.h * 0.102;
  let veil = 0;
  for (let i = 0; i < 4; i++) {
    const joint = i === 0 ? bones.hips : i === 1 ? bones.spine : i === 2 ? bones.chest : bones.head;
    if (i === 3)
      bone.set(0, unit.model.scale * unit.model.profile.head * 0.54, 0).applyMatrix4(joint.matrixWorld);
    else bone.setFromMatrixPosition(joint.matrixWorld);
    bone.sub(eye);
    const depth = axis.dot(bone);
    const radius = trunk * (i === 3 ? 0.74 : 1);
    if (depth < -radius || depth > length + radius) continue;
    const offset = nearest.copy(axis).multiplyScalar(depth).distanceTo(bone);
    const along = smooth((length + radius - depth) / (radius + 0.25)) * smooth((depth + radius) / radius);
    const overlap = smooth((radius + 1.24 - offset) / 1.48);
    veil = Math.max(veil, overlap * along);
  }
  return veil;
}

const shift = new V();
const away = new V();

// A nearby second fighter can step across a locked shot in a few
// frames. Drift around the oncoming trunk before hitting it, taking
// the view through the usual roof and wall sweep afterwards.
export function passCrowd(g, pilot, eye, offset, dt, active, aspect) {
  const { p, swarm, e } = g;
  axis.subVectors(eye, pilot);
  const length = axis.length();
  if (!length) return 0;
  axis.multiplyScalar(1 / length);
  shift.set(0, 0, 0);
  if (active) {
    for (const unit of swarm.units) {
      if (!unit.hp || unit === e) continue;
      const trunk = unit.h * 0.113;
      if (unit.heart.distanceToSquared(pilot) > (length + unit.h * 0.33 + 6) ** 2) continue;
      for (let i = 0; i < 3; i++) {
        const center =
          i === 0
            ? unit.heart
            : i === 1
              ? unit.face
              : bone.setFromMatrixPosition(unit.model.bones.hips.matrixWorld);
        const radius = i === 0 ? trunk : trunk * (i === 1 ? 0.68 : 0.79);
        for (let j = 0; j < 2; j++) {
          const t = j ? 0.056 : 0;
          away.subVectors(pilot, center).addScaledVector(p.vel, t).addScaledVector(unit.vel, -t);
          const depth = -away.dot(axis);
          if (depth > length + radius + 1 || depth < -0.83) continue;
          const along = smooth((depth + 0.83) / 1.36) * smooth((length + radius + 1 - depth) / (radius + 1));
          away.addScaledVector(axis, depth);
          const distance = away.length();
          const need = smooth((radius + 1.32 - distance) / (radius * 0.68 + 1.32));
          if (!need) continue;
          const amount = along * need * (i === 0 ? 1 : 0.57) * (j ? 0.95 : 1.25);
          away.y = Math.max(-0.56, away.y);
          shift.addScaledVector(away, amount / Math.max(0.66, distance));
        }
      }
    }
  }
  // A small phone has less horizontal latitude beside the aiming cue.
  shift.clampLength(0, 1.82 * Math.min(1, 0.48 + 0.6 * aspect));
  offset.lerp(shift, 1 - Math.exp(-dt * (shift.lengthSq() > offset.lengthSq() ? 13 : 8)));
  if (offset.lengthSq() < 0.000001) return 0;
  eye.add(offset);
  return smooth(offset.length() / 1.18);
}

// Between cuts the outgoing body can pull the camera through the next
// runner. Lead the view into an imminent crossing. This does not select
// the next target or change the player's aim.
export function crossing(g, pilot, held) {
  const { p, e, swarm } = g;
  if (!swarm?.alive || !g.next || e.hp || p.free || p.cable || p.lookHold || p.stun || p.ground) return null;
  if (held?.hp) return held;
  let first = 0.45,
    near = null;
  for (const unit of swarm.units) {
    if (!unit.hp) continue;
    shift.subVectors(p.vel, unit.vel);
    if (shift.lengthSq() < 64) continue;
    away.subVectors(pilot, unit.pivot);
    const t = -shift.dot(away) / shift.lengthSq();
    if (t < 0 || t > first) continue;
    away.addScaledVector(shift, t);
    if (away.lengthSq() > (0.19 * unit.h) ** 2) continue;
    first = t;
    near = unit;
  }
  return near;
}
