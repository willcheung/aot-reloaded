import { gripCenter, ivoryTurn, crestZ } from "../animation/ivory.mjs";
import { frontTips } from "../characters/claw-shape.mjs";
import { contactHull } from "../world/checks.mjs";
import { V, clamp } from "../shared.mjs";

// Both skeletons still describe the same instant just before hit stop.
// The first segment follows a knuckle, paw, foot or rigid haft. Compare
// it to the actual segments of the other fighter, including a raised
// forearm. Report one point on the receiving surface for recoil and FX.
const a0 = new V(),
  a1 = new V(),
  line = new V(),
  bone = new V(),
  along = new V(),
  delta = new V(),
  onStrike = new V(),
  onBody = new V(),
  result = new V();

export function strikeSegment(a, base, tip) {
  const m = a.model;
  return extremity(m, m.sides[a.link === 2 ? 0 : 1], a.pose.kick, base, tip);
}

function extremity(m, side, kick, base, tip) {
  const unit = m.profile.hand * m.scale;
  if (kick) {
    base.setFromMatrixPosition(side.foot.matrixWorld);
    tip.set(0, -0.057, 0.164).applyMatrix4(side.foot.matrixWorld);
    return 0.097 * m.root.scale.y;
  }
  if (m.id === "war" && side.s > 0) {
    gripCenter(m, delta);
    base.set(0, 0, -0.988).applyQuaternion(ivoryTurn).add(delta).applyMatrix4(side.hand.matrixWorld);
    tip.set(0, 0, crestZ).applyQuaternion(ivoryTurn).add(delta).applyMatrix4(side.hand.matrixWorld);
    return 0.018 * m.root.scale.y;
  }
  base.setFromMatrixPosition(side.hand.matrixWorld);
  tip
    .set(0, m.id === "jaw" ? -2.57 : -1.58, 0.08)
    .multiplyScalar(unit)
    .applyMatrix4(side.hand.matrixWorld);
  return 1.13 * unit * m.root.scale.y;
}

// Solve the bounded closest pair. When the closest point of one line
// lies past an endpoint, project that endpoint onto the other segment.
function separation() {
  delta.subVectors(a0, bone);
  const u = line.lengthSq(),
    v = along.lengthSq(),
    b = line.dot(along);
  const c = line.dot(delta),
    d = along.dot(delta);
  const det = u * v - b * b;
  let s = det > 1e-9 ? clamp((b * d - c * v) / det, 0, 1) : 0;
  const t = v > 1e-9 ? clamp((b * s + d) / v, 0, 1) : 0;
  s = u > 1e-9 ? clamp((b * t - c) / u, 0, 1) : 0;
  onStrike.copy(a0).addScaledVector(line, s);
  onBody.copy(bone).addScaledVector(along, t);
  return onStrike.distanceTo(onBody);
}

function surfacePoint(a, b, distance, radius) {
  delta.subVectors(onStrike, onBody);
  if (distance < 1e-5) delta.subVectors(a.pos, b.pos);
  return onBody.addScaledVector(delta.normalize(), radius);
}

export function strikeContact(a, b) {
  const { bones, profile: q, root, scale, sides } = b.model;
  const skin = scale * root.scale.y;
  const radius = strikeSegment(a, a0, a1);
  line.subVectors(a1, a0);
  // A small margin covers the last fraction of the 120 Hz tick between
  // the last full pose and the crossing of the 43% strike marker.
  const allowance = radius + 0.037 * Math.min(a.h, b.h);
  let score = Infinity;
  const probe = (start, end, width) => {
    const surface = width * skin;
    bone.setFromMatrixPosition(start.matrixWorld);
    along.setFromMatrixPosition(end.matrixWorld).sub(bone);
    const distance = separation();
    if (distance > surface + allowance) return;
    surfacePoint(a, b, distance, surface);
    const cost = onBody.distanceToSquared(a.pose.contact);
    if (cost >= score) return;
    score = cost;
    result.copy(onBody);
  };
  probe(bones.hips, bones.spine, q.body[4]);
  probe(bones.spine, bones.chest, q.body[2]);
  probe(bones.chest, bones.neck, 0.51 * (q.body[0] + q.body[1]));
  probe(bones.neck, bones.head, q.body[5]);
  probe(bones.head, bones.head, q.head * 1.18);
  for (const side of sides) {
    probe(side.thigh, side.shin, q.leg[1]);
    probe(side.shin, side.foot, q.leg[5]);
    probe(side.arm, side.fore, q.arm[1]);
    probe(side.fore, side.hand, q.arm[5]);
    probe(side.hand, side.hand, q.hand * 1.67);
  }
  return Number.isFinite(score) ? result.clone() : null;
}

// Resolve after both rigs have taken their step and the guard has yielded.
// Use the same capsules as body contact, with the kicking toes, claws and
// muzzle extending past the joints used for passive collision.
export function specialContact(a, b) {
  const m = a.model;
  const unit = m.scale * m.root.scale.y;
  const target = contactHull(b);
  const margin = 0.012 * Math.min(a.h, b.h);
  let score = Infinity;
  function trace(radius) {
    line.subVectors(a1, a0);
    for (const part of target) {
      bone.copy(part.at);
      along.copy(part.line);
      const distance = separation();
      const gap = distance - part.r - radius;
      if (gap > margin) continue;
      // Prefer the touching surfaces over a limb deep inside a guard.
      const site = surfacePoint(a, b, distance, part.r);
      const cost = Math.abs(gap) + 0.033 * site.distanceTo(a.pose.contact);
      if (cost >= score) continue;
      score = cost;
      result.copy(site);
    }
  }
  const side = m.sides[1];
  const { arm } = m.profile;
  if (a.id === "attack" || a.id === "armored") {
    if (a.id === "armored") {
      a0.setFromMatrixPosition(side.arm.matrixWorld);
      a1.setFromMatrixPosition(side.fore.matrixWorld);
      trace(arm[1] * unit);
    }
    a0.setFromMatrixPosition(side.fore.matrixWorld);
    a1.setFromMatrixPosition(side.hand.matrixWorld);
    trace(arm[5] * unit);
    trace(extremity(m, side, false, a0, a1));
  } else if (a.id === "female") {
    // The instep turns sideways with the knee. Use the same shin
    // and foot as the body solver so the hit stays on the visible arc.
    for (const part of contactHull(a)) {
      if (!part.distal || !part.limb.leg || part.limb.s !== side.s) continue;
      a0.copy(part.at);
      a1.addVectors(part.at, part.line);
      trace(part.r);
    }
  } else if (a.low) {
    // The lower fangs pivot about (0, 201, 14) in the source atlas.
    // Match the pad at wrist + 79 and the individual curved claw tips.
    const jaw = m.bones.mandible.matrixWorld;
    a0.setFromMatrixPosition(jaw);
    a1.set(0, -6, 61).multiplyScalar(m.scale).applyMatrix4(jaw);
    trace(39 * unit);
    for (const paw of m.sides) {
      const wrist = paw.hand.matrixWorld;
      a0.setFromMatrixPosition(wrist);
      a1.set(0, -79, 28).multiplyScalar(m.scale).applyMatrix4(wrist);
      trace(42 * unit);
      a0.copy(a1);
      for (const [x, z] of frontTips) {
        a1.set(x * paw.s, -110, z)
          .multiplyScalar(m.scale)
          .applyMatrix4(wrist);
        trace(12 * unit);
      }
    }
  }
  return Number.isFinite(score) ? result.clone() : null;
}
