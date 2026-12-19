import { Line3 } from "three";
import { V } from "../shared.mjs";

const shin = new Line3();
const toe = new V(),
  center = new V(),
  nearest = new V();

// The spinning kick covers the full circle at the height chosen in the
// wind-up. A reach limit can lift the boot above a low mark, so include
// both the intended sweep and the last visible pose before impact.
export function roundhouseThreat(e, p, remaining = 0) {
  const { model } = e;
  const leg = model.sides[1];
  shin.start.setFromMatrixPosition(leg.shin.matrixWorld);
  shin.end.setFromMatrixPosition(leg.foot.matrixWorld);
  toe.set(0, -0.057, 0.164).applyMatrix4(leg.foot.matrixWorld);
  const margin = 0.125 * e.h;
  const top = Math.max(e.target.y, shin.end.y, toe.y) + margin;
  if (remaining > 0) {
    // Keep the dodge cue until even a descending grapple will clear the
    // knee. Do not assume the pilot will continue accelerating upward.
    const low = p.pos.y + Math.min(0, p.vel.y * remaining) - 11.5 * remaining ** 2;
    return low <= Math.max(top, shin.start.y + margin);
  }
  const bottom = Math.min(e.target.y, shin.end.y, toe.y) - margin;
  if (p.pos.y <= top && p.pos.y + 1.78 >= bottom) return true;

  // The bent knee can still clip a close pass above or below the boot.
  // Only the moving shin gets that extra reach, never the entire circle.
  center.copy(p.pos);
  center.y += 0.91;
  shin.closestPointToPoint(center, true, nearest);
  const radius = model.profile.leg[5] * model.scale * model.root.scale.y + 0.91;
  return nearest.distanceToSquared(center) <= radius * radius;
}
