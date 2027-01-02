// Roster poses run after the controller resets the skeleton and both grips.
// As in play, the elbow, wrist and knee solvers run after these joint targets.
import { Quaternion } from "three";
import { V, pi, smooth } from "../shared.mjs";
import { armPose, joint, legs } from "./articulation.mjs";

// Turn the handles about their centres, keeping the triggers inside the gloves.
const [reverseRight, reverseLeft] = [-1, 1].map((s) =>
  new Quaternion().setFromAxisAngle(new V(0.832, s * 0.55, -0.081).normalize(), pi),
);

// Drive both hands across the lead knee. Fold the trailing boot behind the belt.
function crosscut({ bones, sides: [right, left] }, breath) {
  const { hips, spine, chest, neck, head } = bones;
  joint(hips, 1, 0.31, -1.03, -0.178);
  joint(spine, 1, 0.332 + 0.009 * breath, 0.105, -0.103);
  joint(chest, 1, 0.297, 0.056, -0.06);
  joint(neck, 1, -0.358, 0.23, -0.121);
  joint(head, 1, -0.34 - 0.007 * breath, 0.239, -0.069);
  armPose(right, 1, 0.645 + 0.008 * breath, 0.361, 1.837, 0.508, 0.432, -1.6, -0.244, -0.6);
  armPose(left, 1, 2.136 - 0.006 * breath, -0.171, 0.989, 0.899, -1.334, 0.02, -0.684, -0.127);
  left.blade.quaternion.premultiply(reverseLeft);
  legs(right, 1, 1.3, 0.782, 0.347, 0.731, 0.053);
  legs(left, 1, 0.465, 2.095, 0.332, 0.398, 0.183);
}

// Stagger the forearms in depth. The high blade clears the back of the shoulder.
function guard({ bones, sides: [right, left] }, breath) {
  const { hips, spine, chest, neck, head } = bones;
  joint(hips, 1, 0.137, -0.85, 0.062);
  joint(spine, 1, 0.124 + 0.009 * breath, 0.201, -0.021);
  joint(chest, 1, 0.071, 0.239, -0.082);
  joint(neck, 1, -0.062, 0.098, -0.033);
  joint(head, 1, -0.048 - 0.007 * breath, 0.065, 0.052);
  armPose(right, 1, 0.705 + 0.008 * breath, 0.169, 1.127, -0.731, -0.632, 0.355, -0.684, -0.6);
  armPose(left, 1, 1.293 - 0.006 * breath, 0.02, 1.324, -0.929, -0.59, 1.363, -0.684, 0.396);
  left.blade.quaternion.premultiply(reverseLeft);
  legs(right, 1, 0.592, 0.74, 0.327, -0.043, 0.257);
  legs(left, 1, 0.277, 0.437, 0.339, 0.025, 0.142);
}

// Spread the blades on either side of the dive. The rear leg carries the line of the torso.
function dive({ bones, sides: [right, left] }, breath) {
  const { hips, spine, chest, neck, head } = bones;
  joint(hips, 1, 0.54, -0.755, 0.18);
  joint(spine, 1, 0.273 + 0.009 * breath, 0.241, -0.013);
  joint(chest, 1, 0.29, 0.334, -0.242);
  joint(neck, 1, -0.306, -0.128, -0.01);
  joint(head, 1, -0.302 - 0.007 * breath, -0.096, 0.051);
  armPose(right, 1, 0.216 + 0.008 * breath, 1.221, 0.135, 1.239, -0.143, -0.12, -0.139, 0.594);
  armPose(left, 1, 0.764 - 0.006 * breath, 0.787, 0.454, 0.2, 0.12, 0.824, -0.684, -0.16);
  left.blade.quaternion.premultiply(reverseLeft);
  legs(right, 1, 1.893, 2.18, 0.304, -0.064, 0.128);
  legs(left, 1, 0.676, 0.723, 0.303, 0.201, 0.335);
}

// Let the front knee lead the low cut, with the second blade held over the head.
function lunge({ bones, sides: [right, left] }, breath) {
  const { hips, spine, chest, neck, head } = bones;
  joint(hips, 1, 0.539, 0.827, 0.103);
  joint(spine, 1, 0.195 + 0.009 * breath, -0.164, -0.073);
  joint(chest, 1, 0.137, -0.05, -0.052);
  joint(neck, 1, -0.284, -0.162, 0.094);
  joint(head, 1, -0.317 - 0.007 * breath, -0.191, 0.104);
  armPose(right, 1, 1.854 + 0.008 * breath, 1.371, 1.023, 0.549, 0.989, 1.6, -0.515, -0.194);
  armPose(left, 1, 1.602 - 0.006 * breath, 0.156, 0.658, -0.175, 0.09, -0.5, -0.453, 0.096);
  right.blade.quaternion.premultiply(reverseRight);
  left.blade.quaternion.premultiply(reverseLeft);
  legs(right, 1, 0.071, 1.29, 0.271, 0.517, 0.17);
  legs(left, 1, 1.57, 1.312, 0.292, 0.282, -0.035);
}

// The portrait has its own neutral balance. Keep both blades below the
// face so a player can inspect the profile from either side.
function inspect({ scout, bones, sides: [right, left] }, breath) {
  const { hips, spine, chest, neck, head } = bones;
  switch (scout) {
    case "Levi":
      joint(hips, 1, 0.016, -0.29, -0.015);
      joint(spine, 1, 0.035 + 0.01 * breath, 0.2, 0.036);
      joint(chest, 1, 0.067, 0.22, 0.014);
      joint(neck, 1, 0.019, -0.11, -0.025);
      joint(head, 1, -0.017 - 0.007 * breath, -0.044, -0.024);
      armPose(right, 1, 0.52 + 0.015 * breath, 0.33, 1.54, -0.01, -0.46, 0.57, -0.59, 0.42);
      armPose(left, 1, -0.32, 0.49, 0.37, 0.12, -0.13, 1.22, -0.31, 0.2);
      right.blade.quaternion.premultiply(reverseRight);
      break;
    case "Armin":
      joint(hips, 1, 0, 0.57, -0.01);
      joint(spine, 1, 0.015 + 0.011 * breath, -0.18, -0.06);
      joint(chest, 1, 0.042, -0.29, 0.022);
      joint(neck, 1, -0.024, -0.069, 0.018);
      joint(head, 1, 0.055 - 0.007 * breath, -0.16, -0.01);
      break;
    case "Mikasa":
      joint(hips, 1, 0.069, -0.46, 0.093);
      joint(spine, 1, 0.023 + 0.011 * breath, 0.12, 0.018);
      joint(chest, 1, 0.05, 0.059, -0.04);
      joint(neck, 1, -0.041, 0.12, -0.01);
      joint(head, 1, -0.013 - 0.009 * breath, 0.086, -0.015);
      break;
    case "Hange":
      joint(hips, 1, -0.018, -0.54, 0.1);
      joint(spine, 1, -0.04 + 0.012 * breath, 0.08, -0.13);
      joint(chest, 1, 0.085, 0.21, -0.07);
      joint(neck, 1, 0.037, 0.105, 0.013);
      joint(head, 1, 0.04 - 0.01 * breath, 0.12, -0.083);
      armPose(left, 1, -0.65, 0.996, 1.34, -0.16, -0.26, 1.27, 0.39, 0.57);
      break;
  }
}

const poses = {
  Levi: { pose: crosscut, body: [0.142, 0.46, 0.73], face: [0, 0.23, 0.58] },
  Armin: { pose: guard, body: [-0.145, 0.126, 0.67], face: [0.18, 0.19, 0.32] },
  Mikasa: { pose: dive, body: [0.2, 0.55, 0.73], face: [0.12, 0.31, 0.54] },
  Hange: { pose: lunge, body: [-0.21, 0.49, 0.69], face: [0, 0.22, 0.14] },
};

export function selectionPose(m, t, mode, yaw = 0) {
  const entry = poses[m.scout];
  if (!entry) return 0;
  const portrait = mode === "face";
  if (portrait) inspect(m, Math.sin(t * 2.07));
  else entry.pose(m, Math.sin((t - 1.1) * 2.07));
  // Look back at the viewer, releasing eye contact before profile.
  const [x, y, resolve] = portrait ? entry.face : entry.body;
  const attention = smooth((Math.cos(yaw) - 0.38) / 0.54);
  const gaze = m.mesh?.material.userData.gaze?.value;
  gaze?.set((1.48 * Math.sin(yaw) + x) * attention, y * attention);
  return resolve;
}
