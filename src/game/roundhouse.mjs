import { Line3 } from "three";
import { V, smooth } from "../shared.mjs";
import { highKickSwing } from "../animation/roundhouse.mjs";
import { disabledArm } from "./vulnerability.mjs";

const shin = new Line3(),
  hand = new Line3();
const toe = new V(),
  center = new V(),
  nearest = new V();

// The striking part of the arc is about 30 degrees either side of the
// committed mark. Give the inside of the swing room for a bent leg.
// Expand only the warning by the distance a grapple could carry back in.
export function roundhouseThreat(e, p, remaining = 0) {
  const { model } = e;
  const limb = model.sides[1];
  shin.start.setFromMatrixPosition(limb.shin.matrixWorld);
  shin.end.setFromMatrixPosition(limb.foot.matrixWorld);
  toe.set(0, -0.057, 0.164).applyMatrix4(limb.foot.matrixWorld);
  const margin = 0.125 * e.h;
  const top = Math.max(e.target.y, shin.end.y, toe.y) + margin;
  const dx = p.pos.x - e.pos.x,
    dz = p.pos.z - e.pos.z;
  let forward = dx * e.dir.x + dz * e.dir.z;
  const side = dx * e.dir.z - dz * e.dir.x;
  let across = Math.abs(side);
  if (remaining > 0) {
    // Only motion back into the arc extends the cue. A fast exit on
    // either side should not re-arm it. Allow for the cable curving.
    const x = (p.vel.x - e.vel.x) * remaining,
      z = (p.vel.z - e.vel.z) * remaining;
    forward += Math.max(0, x * e.dir.x + z * e.dir.z);
    across += Math.min(0, Math.sign(side) * (x * e.dir.z - z * e.dir.x));
  }
  const padding = 0.91 + 15 * remaining ** 2;
  const inArc = forward >= -padding && across <= margin + padding + 0.6 * Math.max(0, forward);
  if (remaining > 0) {
    // Keep the dodge cue until even a descending grapple will clear the
    // knee. Do not assume the pilot will continue accelerating upward.
    const low = p.pos.y + Math.min(0, p.vel.y * remaining) - 11.5 * remaining ** 2;
    if (low > Math.max(top, shin.start.y + margin)) return false;
    if (inArc) return true;
  } else {
    // A long reach can lift the boot above a low mark. Include the
    // intended height and the last visible pose before impact.
    const bottom = Math.min(e.target.y, shin.end.y, toe.y) - margin;
    if (inArc && p.pos.y <= top && p.pos.y + 1.78 >= bottom) return true;
  }

  // The real bent knee can still clip a close pass outside the ankle arc.
  center.copy(p.pos);
  center.y += 0.91;
  shin.closestPointToPoint(center, true, nearest);
  const radius = model.profile.leg[5] * model.scale * model.root.scale.y + padding;
  if (nearest.distanceToSquared(center) <= radius * radius) return true;

  // On a high kick the counterbalancing hand can brush a close pass
  // at the nape. Use its actual pad, with no extra reach at contact.
  const back = highKickSwing(model, e.pose);
  if (!back || disabledArm(e, 1)) return false;
  const unit = model.profile.hand * model.scale;
  const wrist = limb.hand.matrixWorld;
  hand.start.setFromMatrixPosition(wrist);
  hand.end.set(0, -1.44 * unit, 0).applyMatrix4(wrist);
  hand.closestPointToPoint(center, true, nearest);
  const sweep = 0.34 * e.h * back * smooth(remaining / 0.26);
  const reach = 0.98 * unit * model.root.scale.y + padding + sweep;
  return nearest.distanceToSquared(center) <= reach * reach;
}
