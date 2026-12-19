import { Quaternion } from "three";
import { V } from "../shared.mjs";
import { pawFloor } from "../characters/claw-shape.mjs";
import { reach } from "./reach.mjs";
import { setElbow, setKnees } from "./anatomy.mjs";

const pole = new V(),
  shoulder = new V(),
  target = new V(),
  palm = new V(),
  turn = new Quaternion(),
  wrist = new Quaternion(),
  parent = new Quaternion();

// A cross-body rake or a canceled leap can carry the knuckles below
// the street between two legal poses. Re-solve only the offending
// chain in its own bend plane, preserving the heading of the pad.
function plant(m, side, front) {
  const floor = pawFloor(m, side, front);
  if (floor >= -1e-6) return false;
  const upper = front ? side.arm : side.thigh;
  const lower = front ? side.fore : side.shin;
  const end = front ? side.hand : side.foot;
  upper.getWorldPosition(shoulder);
  lower.getWorldPosition(pole).sub(shoulder);
  end.getWorldQuaternion(wrist);
  end.getWorldPosition(target);
  // A deeply folded elbow eases into a soft stop. Use its remaining
  // clearance for a second pass instead of forcing the joint farther.
  let gap = floor;
  for (let i = 0; i < 3 && gap < -1e-6; ++i) {
    target.y -= gap;
    reach(upper, lower, end, target, 1, pole);
    lower.getWorldQuaternion(parent);
    end.quaternion.copy(parent.invert()).multiply(wrist);
    if (front) {
      const axis = side.radius.axis;
      palm.set(0, -1, 0).applyQuaternion(end.quaternion);
      const extra = palm.angleTo(axis) - (67 * Math.PI) / 180;
      if (extra > 0) {
        turn.setFromAxisAngle(palm.cross(axis).normalize(), extra);
        end.quaternion.premultiply(turn);
        end.getWorldQuaternion(wrist);
      }
    }
    gap = pawFloor(m, side, front);
  }
  return true;
}

export function supportJaw(m) {
  let legs = false;
  for (const side of m.sides) {
    if (plant(m, side, true)) setElbow(side);
    if (plant(m, side, false)) legs = true;
  }
  if (legs) setKnees(m);
}

// An arm deflected around a wall can also be deflected down into the
// street. Recheck that arm before battle reads its wrist position.
export function settlePaws(m) {
  for (const side of m.sides) {
    if (!side.clearance || !plant(m, side, true)) continue;
    setElbow(side);
    side.arm.updateMatrixWorld(true);
  }
}
