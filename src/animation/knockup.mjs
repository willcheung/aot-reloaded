import { Euler, Quaternion } from "three";
import { V, smooth } from "../shared.mjs";
import { reachArc } from "./limbs.mjs";
import { motionTrack } from "./tracks.mjs";

// A spire lifts the pelvis first. The feet trail on takeoff, draw
// apart on the way up and extend ahead of the ground contact.
// Key time runs from launch to touchdown, regardless of body scale.
const recoil = motionTrack({
  arch: [
    [0, 0],
    [0.19, -0.51],
    [0.43, -0.36],
    [0.71, 0.33],
    [0.92, 0.21],
    [1, 0],
  ],
  lift: [
    [0, 0],
    [0.15, 0.32],
    [0.36, 1],
    [0.68, 0.78],
    [0.91, 0.14],
    [1, 0],
  ],
  reach: [
    [0, 0],
    [0.14, 0.41],
    [0.41, 1],
    [0.68, 0.71],
    [0.86, 0.51],
    [1, 0],
  ],
  open: [
    [0, 0],
    [0.17, 0.4],
    [0.45, 1],
    [0.75, 0.79],
    [1, 0],
  ],
});
const q = new Quaternion(),
  turn = new Quaternion(),
  angles = new Euler(0, 0, 0, "YXZ"),
  goal = new V(),
  plane = new V(),
  relative = new V(),
  X = new V(1, 0, 0);

export function liftChest(m, p) {
  const { hips, spine, neck, chest } = m.bones;
  const { arch, lift, open } = recoil(1 - p.loft / 0.78, (p.aloft ??= {}));
  const k = m.id === "colossal" ? 0.7 : 1;
  const side = p.launchSide || 1;
  spine.rotation.x += arch * k;
  hips.rotation.z += side * 0.23 * lift * k;
  hips.rotation.y += side * 0.24 * open * k;
  chest.rotation.y -= side * 0.31 * open * k;
  neck.rotation.x -= arch * 0.59 * k;
  neck.rotation.z -= side * 0.147 * open * k;
}

function throwArm(m, limb, p, t, free, leading) {
  const { s, arm, fore, hand } = limb;
  const { open, reach } = p.aloft;
  const catchUp = smooth((t - 0.34) / 0.37);
  const span = (hand.position.length() + fore.position.length()) * m.root.scale.y;
  // The shoulder comes up ahead of the fingers. A wide opposite arm
  // checks the rotation as the leading palm reaches for the landing.
  const x = leading ? 0.35 + 0.27 * open : 0.79;
  const y = leading ? -0.45 + 0.97 * reach - 0.76 * catchUp : -0.42 + 0.59 * open - 0.38 * catchUp;
  const z = leading ? 0.38 + 0.42 * catchUp : 0.27 + 0.13 * catchUp;
  relative.set(s * x, y, z).applyQuaternion(m.root.quaternion);
  arm.getWorldPosition(goal);
  goal.addScaledVector(relative, span);
  plane.set(s * 0.64, -1, -0.34).applyQuaternion(m.root.quaternion);
  reachArc(m.root, limb, goal, plane, free, (p.aloft.arcs ??= {}), { soft: 0.21, tilt: -0.21, roll: 0.22 });
}

export function liftLimbs(m, p, bend) {
  const { lift, reach, open } = p.aloft;
  const side = p.launchSide || 1;
  const quadruped = m.id === "jaw";
  const t = 1 - p.loft / 0.78;
  const free = smooth(t / 0.235) * (1 - smooth((t - 0.717) / 0.269));
  for (const limb of m.sides) {
    const { s, thigh, shin, foot, femur, tibia } = limb;
    const leading = s === side;
    if (quadruped) {
      bend(limb, (leading ? 0.58 : -0.51) * reach, -s * 0.153 * reach, 0.36 * open, -0.67 * open);
      continue;
    }
    if (m.id !== "war" || s < 0) throwArm(m, limb, p, t, free, leading);
    // Solve in the anatomical axes of this actual rig, with no scale
    // applied to a limb. Return to the gait solution before touchdown.
    const pitch = leading ? 0.24 - 1.58 * lift : 0.35 - 0.39 * lift;
    const flex = leading ? 0.39 + 1.11 * lift : 0.35 + 0.36 * reach;
    turn.setFromEuler(angles.set(pitch, s * 0.24, s * (leading ? 0.12 : 0.261)));
    q.copy(m.bones.hips.quaternion).invert().multiply(turn).multiply(femur.undo);
    thigh.quaternion.slerp(q, free);
    q.copy(femur.align).multiply(turn.setFromAxisAngle(X, flex)).multiply(tibia.undo);
    shin.quaternion.slerp(q, free);
    q.copy(tibia.align).multiply(turn.setFromAxisAngle(X, leading ? 0.32 : -0.18));
    foot.quaternion.slerp(q, free);
  }
}
