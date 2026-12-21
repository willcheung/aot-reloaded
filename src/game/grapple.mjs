import { Ray } from "three";
import { V, clamp } from "../shared.mjs";
import { castLine, clearShot, nearestAnchor } from "../world/anchors.mjs";

export const titanReach = 42;
// Preview a visible limb about half a fast reel before a hook can catch.
export const targetRange = 60;
const ray = new Ray(),
  gear = new V(),
  a = new V(),
  b = new V(),
  closest = new V();
const direction = new V(),
  delta = new V();

// Test the actual moving silhouette, including a crouched Jaw or a fallen
// street Titan. The narrow margin forgives a near miss at the edge of a limb.
function titanAt(g, origin, dir) {
  const { p, e, district } = g;
  let best = null,
    score = Infinity;
  ray.set(origin, dir);
  function segment(unit, from, to, radius) {
    const gap = Math.sqrt(ray.distanceSqToSegment(from, to, null, closest));
    const distance = delta.subVectors(closest, gear).length();
    if (distance - radius > titanReach || delta.dot(dir) <= 0) return;
    const margin = Math.min(2.8, 0.48 + distance * 0.056);
    if (gap > radius + margin) return;
    // Actual contacts beat near misses. In a crowd the front body wins.
    const rank = distance - radius + (gap > radius ? titanReach + (gap - radius) * 18 : 0);
    if (
      rank >= score ||
      !clearShot(district, gear, closest) ||
      (origin !== gear && !clearShot(district, origin, closest))
    )
      return;
    best = unit;
    score = rank;
  }
  function body(unit) {
    if (!unit?.hp || gear.distanceToSquared(unit.heart) > (titanReach + unit.h) ** 2) return;
    bodySegments(unit, segment);
  }
  if (g.swarm && p.free && !p.zone && g.time >= g.swarm.manualUntil)
    for (const unit of g.swarm.units) body(unit);
  else body(e);
  return best;
}

// Preview and launch use the same resolver. Rebuild the ray for a mouse
// flick that arrives with the trigger, before fixed substeps split the turn.
export function aimHook(g, dx = 0, dy = 0, assisted = g.p.grappleAssist) {
  const { p, e, district } = g;
  gear.copy(p.pos);
  gear.y += 1.05;
  const lens = (p.free || !assisted) && p.aimRay;
  const origin = lens ? lens.origin : gear;
  if (assisted && !p.free && e?.hp) {
    const high = e.pivot.y - gear.y > 0.68 * titanReach;
    const center = high ? a.copy(e.pos).lerp(e.heart, 0.51) : e.pivot;
    direction.subVectors(p.zone ? p.zonePoint : center, gear).normalize();
  } else if (lens && !dx && !dy) {
    direction.copy(lens.direction);
  } else {
    // The lens sits over one shoulder. Keep that same vantage point when
    // the mouse moves on the trigger frame, including at the edge of a roof.
    const yaw = (lens ? Math.atan2(lens.direction.x, -lens.direction.z) : p.view) + dx;
    const tilt = clamp(p.pitch + dy, -1.14, 1.15) - p.pitch;
    const pitch = clamp((lens ? Math.asin(clamp(lens.direction.y, -1, 1)) : p.pitch) + tilt, -1.5, 1.5);
    direction.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  }
  // Precision always follows the crosshair, even with camera tracking on.
  // A miss cannot borrow a nearby roof or snap to a Titan.
  if (!assisted) {
    const anchor = lens && !dx && !dy ? p.sight : castLine(district, origin, direction, p.pos);
    return anchor ? { anchor } : null;
  }
  const titan = titanAt(g, origin, direction);
  if (titan) return { titan };
  const direct = lens && (dx || dy ? castLine(district, origin, direction, p.pos) : p.sight);
  const anchor = direct || nearestAnchor(district, p.pos, gear, direction);
  return anchor ? { anchor } : null;
}

// Hover and hook collision use the same posed segments. A torso hit leaves the
// choice to the approach, while a hit on an extremity is an explicit choice.
export function bodySegments(unit, segment) {
  const { h, model } = unit;
  segment(unit, unit.heart, unit.pivot, h * 0.113);
  if (unit.normal) {
    // The head bone sits at the jaw hinge. Street Titans have different
    // head heights and can tip all the way back during a run. Track the
    // crown and cheeks in bone space so a bob cannot hide the skull.
    const { profile, scale } = model;
    const width = profile.head;
    const height = profile.joints[0];
    const bone = model.bones.head.matrixWorld;
    const jaw = height - width * 0.37;
    a.set(0, (jaw - height * 0.36) * scale, -0.1 * width * scale).applyMatrix4(bone);
    b.set(0, (jaw - height * 0.64) * scale, 0.1 * width * scale).applyMatrix4(bone);
    segment(unit, a, b, width * scale * bone.getMaxScaleOnAxis(), 5);
  } else segment(unit, unit.pivot, unit.face, h * 0.096, 5);
  a.setFromMatrixPosition(model.bones.hips.matrixWorld);
  segment(unit, a, unit.heart, h * 0.104);
  for (const side of model.sides) {
    const leg = side.s > 0 ? 1 : 2;
    a.setFromMatrixPosition(side.thigh.matrixWorld);
    b.setFromMatrixPosition(side.shin.matrixWorld);
    segment(unit, a, b, h * 0.064, leg);
    a.setFromMatrixPosition(side.foot.matrixWorld);
    segment(unit, a, b, h * 0.046, leg);
    a.setFromMatrixPosition(side.arm.matrixWorld);
    b.setFromMatrixPosition(side.fore.matrixWorld);
    segment(unit, a, b, h * 0.056, leg + 2);
    a.setFromMatrixPosition(side.hand.matrixWorld);
    segment(unit, a, b, h * 0.045, leg + 2);
  }
}
