// Only sample on the tick that a start is interrupted. A small,
// unskinned copy of the live skeleton gives the same support points
// at 30 and 120 fps, even when the previous tick was never drawn.
import { rig } from "./rig.mjs";
import { scoutPose } from "./scout-pose.mjs";
import { pilotMotion } from "./acrobatics.mjs";
import { soleLength, solePoint } from "./scout-sole.mjs";
import { V, pi } from "../shared.mjs";

let sample;
const ray = new V();
const ball = [0, -0.129, soleLength];
export function bootMarks(p, time) {
  if (!sample) {
    sample = rig("rider");
    sample.root.add(sample.bones.hips);
    sample.root.scale.setScalar(sample.profile.height / 1.8);
  }
  const { root, sides } = sample;
  root.rotation.set(0, pi - p.yaw, 0);
  root.position.copy(p.pos);
  scoutPose(sample, time, pilotMotion(p));
  return sides.map(({ foot, toeFlex = 0 }) => {
    const toe = foot.localToWorld(solePoint(new V(), ball, toeFlex));
    foot.getWorldDirection(ray);
    return {
      x: toe.x,
      z: toe.z,
      lift: Math.max(0, toe.y - p.pos.y),
      heading: Math.atan2(ray.x, -ray.z),
      pitch: -Math.asin(Math.max(-1, Math.min(1, ray.y))),
      flex: toeFlex,
    };
  });
}
