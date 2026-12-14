import { Quaternion } from "three";
import { V, clamp, pi, smooth } from "../shared.mjs";

const local = new Quaternion(),
  drag = new V();
// The upper lid closes quickly. The lower lid relaxes more slowly.
// Keep both on the pose clock so a paused replay stays completely still.
export function blinkAt(t) {
  const tick = t % 8.37;
  const age = tick - (tick < 5 ? 2.39 : 6.97);
  return smooth(age / 0.068) * (1 - smooth((age - 0.083) / 0.104));
}

// Use velocity history sampled on simulation ticks. Rotating the inspection
// camera, skipping a frame or scrubbing a replay must not move the hair.
export function animateHead(m, t, f, land = 0, fallen = 0) {
  const { head, bobLeft, bobRight, fringe, napeLocks } = m.bones;
  if (!fringe) return;
  const lid = m.mesh?.material.userData.eyelid;
  if (lid) lid.value = fallen ? smooth(fallen / 0.16) : blinkAt(t);
  const active = 1 - smooth(fallen / 0.36);
  head.getWorldQuaternion(local).invert();
  drag.set(0, 0, 0);
  if (f) drag.copy(f.wind[2]).lerp(f.wind[1], 0.28);
  drag.multiplyScalar(active / 36).applyQuaternion(local);
  const sweep = clamp(drag.z, -0.32, 1);
  const roll = clamp(-drag.x * 0.105 + active * (f?.shoulderLoad || 0) * 0.065, -0.14, 0.14);
  const step = f ? f.run * Math.sin(2 * f.gait - 1.3) : 0;
  const bounce =
    active * (0.018 * step + 0.009 * Math.sin(t * 2.4) + 0.052 * Math.sin(2 * pi * smooth(land / 0.32)));
  const lift = 0.17 * sweep + 0.05 * clamp(-drag.y, -0.6, 1);
  const turn = active * 0.006 * (f?.turn || 0);
  bobLeft.rotation.set(lift + bounce + turn, -turn * 0.4, roll - bounce);
  bobRight.rotation.set(lift + bounce - turn, -turn * 0.4, roll + bounce);
  napeLocks.rotation.set(1.21 * lift + 0.73 * bounce, -turn, roll * 0.74);
  // The fringe rests on the forehead. Allow it to lift but never drive it in.
  fringe.rotation.set(-Math.max(0, 0.47 * lift - bounce), turn * 0.46, roll * 0.43);
}
