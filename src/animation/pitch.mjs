import { Quaternion } from "three";
import { V, clamp, rad, smooth } from "../shared.mjs";
import { stoneVelocity } from "../world/strikes.mjs";
import { recoverPalm, releasePhase, stonePose, stoneFrame } from "./boulder.mjs";

export const stoneDuration = (from, end) => clamp(from.distanceTo(end) / 43, 0.48, 1.71);

export function shortThrow(root, p) {
  if (!p.rockTarget) return 0;
  const delta = offset.subVectors(p.rockTarget, root.position);
  return 1 - smooth((Math.hypot(delta.x, delta.z) / (1.8 * root.scale.y) - 0.7) / 0.61);
}

const cast = { from: new V(), to: new V(), duration: 0 };
const goal = new V(),
  speed = new V(),
  offset = new V(),
  arc = new V(),
  hinge = new V(),
  turn = new Quaternion(),
  hold = stoneFrame();

// Guide the center of the gripped stone. In the elbow's hinge plane
// its center describes a circle offset by the palm width.
// Bend in this plane, then turn the shoulder to finish the reach.
function guide(m, point) {
  const { arm, fore, hand, humerus } = m.sides[1];
  const length = fore.position.length();
  arm.worldToLocal(point).applyQuaternion(humerus.undo);
  arc.copy(hold.position);
  arm.worldToLocal(arc).applyQuaternion(humerus.undo);
  arc.y += length;
  const radius = Math.hypot(arc.y, arc.z);
  const cos = (point.lengthSq() - length * length - arc.lengthSq()) / (2 * length * radius);
  const change = Math.acos(clamp(cos, -1, 1)) - Math.atan2(arc.z, -arc.y);
  hinge.copy(hand.position).applyQuaternion(fore.quaternion).applyQuaternion(humerus.undo);
  const bend = Math.atan2(hinge.z, -hinge.y);
  const angle = bend - clamp(bend + change, 0.07, 146 * rad);
  hinge.set(1, 0, 0);
  arc.applyAxisAngle(hinge, angle);
  arc.y -= length;
  fore.quaternion.premultiply(turn.setFromAxisAngle(hinge.applyQuaternion(humerus.align), angle));
  turn.setFromUnitVectors(arc.normalize(), point.normalize());
  arm.quaternion.multiply(humerus.align).multiply(turn).multiply(humerus.undo);
}

export function deliverStone(m, p) {
  const { smash } = p;
  recoverPalm(m.sides[1], smash);
  const influence = smooth(smash / 0.163) * (1 - smooth((smash - 0.413) / 0.23));
  if (!influence || p.show) return;
  const { root } = m;
  const height = 1.8 * root.scale.y;
  root.localToWorld(cast.from.set(0.045, 0.821, 0.54).multiplyScalar(1.8));
  if (p.rockTarget) cast.to.copy(p.rockTarget);
  else root.localToWorld(cast.to.set(0, 0.55, 1.44).multiplyScalar(1.8));
  cast.duration = stoneDuration(cast.from, cast.to);
  stoneVelocity(cast, 0, speed);
  const elapsed = (smash - releasePhase) * 0.77;
  const compact = shortThrow(root, p);
  // Finish the draw two ticks early so both held samples at separation
  // lie on the opening tangent of the ballistic arc.
  const u = Math.min(1, smash / (releasePhase - 0.022));
  const follow = u * u * u * (10 + u * (-15 + 6 * u));
  root.localToWorld(goal.set(0.307, 1.027 - compact * 0.086, -0.028 + compact * 0.217).multiplyScalar(1.8));
  goal.lerp(cast.from, follow);
  // Sweep across the torso on long throws. For a slower push at close
  // range, fold back at the elbow so the wrist clears the ball early.
  // When the target crosses under the release point, the stone can
  // drop straight down. Take the hand to the side before folding back.
  const forward = offset.set(0, 0, 1).applyQuaternion(root.quaternion).dot(speed);
  const side = compact * smooth(0.5 - forward / 5);
  const peel = smooth(elapsed / (0.157 - 0.044 * compact + 0.013 * side));
  const travel = elapsed <= 0 ? elapsed * follow : 0.04 * (1 - Math.exp(-elapsed / 0.04));
  const high = (4 * u * (1 - u)) ** 3;
  offset
    .set(
      (0.17 * compact - 0.148 - 0.22 * side * (1 - peel) ** 2) * peel,
      (0.058 - compact * 0.035 + 0.087 * smooth((speed.y + 5) / 22)) * high - 0.172 * peel,
      -(0.049 + 0.181 * compact) * peel,
    )
    .applyQuaternion(root.quaternion);
  goal.addScaledVector(speed, travel).addScaledVector(offset, height);
  stonePose(m, hold);
  goal.lerp(hold.position, 1 - influence);
  guide(m, goal);
}
