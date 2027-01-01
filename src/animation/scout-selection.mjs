// The roster uses the same joint limits, jacket, grip and hoses as play.
// These are absolute poses, so rotating a preview or switching Scouts
// never depends on which frame the previous Scout left behind.
import { Quaternion } from "three";
import { V, pi, smooth } from "../shared.mjs";
import { armPose, joint, legs } from "./articulation.mjs";

// Turn the handle about its centre, keeping the trigger inside the glove.
const reverseGrip = new Quaternion().setFromAxisAngle(new V(0.832, -0.55, -0.081).normalize(), pi);

function captain({ bones, sides }, breath, portrait) {
  const { hips, spine, chest, neck, head } = bones;
  const [right, left] = sides;
  joint(hips, 1, 0.016, -0.29, -0.015);
  joint(spine, 1, 0.035 + 0.01 * breath, 0.2, 0.036);
  joint(chest, 1, 0.067, 0.22, 0.014);
  joint(neck, 1, 0.019, -0.11, -0.025);
  joint(head, 1, (portrait ? -0.017 : 0.032) - 0.007 * breath, -0.044, -0.024);
  if (portrait) {
    // Let both guards fall below the chin so the player can inspect the face in profile.
    armPose(right, 1, 0.52 + 0.015 * breath, 0.33, 1.54, -0.01, -0.46, 0.57, -0.59, 0.42);
    armPose(left, 1, -0.32, 0.49, 0.37, 0.12, -0.13, 1.22, -0.31, 0.2);
  } else {
    armPose(right, 1, 0.67 + 0.012 * breath, 0.45, 1.75, -0.33, -0.13, -0.02, -0.36, 0.6);
    armPose(left, 1, 1.53 - 0.007 * breath, 0.4, 1.84, 0.034, -0.26, -0.45, -0.37, -0.56);
  }
  right.blade.quaternion.premultiply(reverseGrip);
}

function guard({ bones, sides }, breath, portrait) {
  // Cross the forearms at different depths. The blades open outwards.
  const { hips, spine, chest, neck, head } = bones;
  joint(hips, 1, 0, 0.57, -0.01);
  joint(spine, 1, 0.015 + 0.011 * breath, -0.18, -0.06);
  joint(chest, 1, 0.042, -0.29, 0.022);
  joint(neck, 1, -0.024, -0.069, 0.018);
  joint(head, 1, 0.055 - 0.007 * breath, -0.16, -0.01);
  if (portrait) return;
  armPose(sides[0], 1, 0.49 + 0.008 * breath, 0.51, 1.29, -0.81, -0.37, 0.58, -0.68, -0.49);
  armPose(sides[1], 1, 0.95, 0.38, 1.48, -1.03, -0.7, 0.38, -0.07, 0.04);
}

function salute({ bones, sides }, breath, portrait) {
  const { hips, spine, chest, neck, head } = bones;
  joint(hips, 1, -0.018, -0.54, 0.1);
  joint(spine, 1, -0.04 + 0.012 * breath, 0.08, -0.13);
  joint(chest, 1, 0.085, 0.21, -0.07);
  joint(neck, 1, 0.037, 0.105, 0.013);
  joint(head, 1, 0.04 - 0.01 * breath, 0.12, -0.083);
  if (!portrait) armPose(sides[0], 1, 0.58 + 0.02 * breath, 0.14, 2.09, -0.08, 0.18, -0.12, -0.67, 0.29);
  armPose(sides[1], 1, -0.65, 0.996, 1.34, -0.16, -0.26, 1.27, 0.39, 0.57);
}

function dive({ bones, sides }, breath, portrait) {
  // Drive the near knee under the ribs and trail the opposite foot.
  const { hips, spine, chest, neck, head } = bones;
  if (portrait) {
    joint(hips, 1, 0.069, -0.46, 0.093);
    joint(spine, 1, 0.023 + 0.011 * breath, 0.12, 0.018);
    joint(chest, 1, 0.05, 0.059, -0.04);
    joint(neck, 1, -0.041, 0.12, -0.01);
    joint(head, 1, -0.013 - 0.009 * breath, 0.086, -0.015);
    return;
  }
  joint(hips, 1, 0.35, -0.64, 0.2);
  joint(spine, 1, 0.22 + 0.013 * breath, 0.21, 0.07);
  joint(chest, 1, 0.18, 0.12, -0.105);
  joint(neck, 1, -0.28, 0.056, -0.02);
  joint(head, 1, -0.29 - 0.012 * breath, 0.027, -0.052);
  armPose(sides[0], 1, 1.04, 1.496, 0.14, 0.87, 0.486, 0.8, 0.374, -0.447);
  armPose(sides[1], 1, -0.3, 1.24, 0.98, -0.17, -0.08, 0.34, -0.68, -0.33);
  legs(sides[0], 1, 1.48, 1.94, 0.32, 0.31, -0.2);
  legs(sides[1], 1, 0.46, 1.19, 0.4, 0.44, 0.17);
}

export function selectionPose(m, t, mode, yaw = 0) {
  const breath = Math.sin(t * 2.07);
  const portrait = mode === "face";
  // Catch the eye on the approach, then release before profile.
  const attention = smooth((Math.cos(yaw) - 0.38) / 0.54);
  const gaze = m.mesh?.material.userData.gaze?.value;
  const look = 1.48 * Math.sin(yaw);
  switch (m.scout) {
    case "Levi":
      captain(m, breath, portrait);
      gaze?.set(look * attention, (portrait ? 0.23 : 0.45) * attention);
      return portrait ? 0.58 : 0.75;
    case "Armin":
      guard(m, breath, portrait);
      gaze?.set((look + 0.18) * attention, 0.19 * attention);
      return 0.32;
    case "Hange":
      salute(m, breath, portrait);
      gaze?.set(look * attention, 0.22 * attention);
      return 0.14;
    case "Mikasa":
      dive(m, breath, portrait);
      gaze?.set((look + (portrait ? 0.12 : 0.36)) * attention, 0.31 * attention);
      return 0.54;
  }
  return 0;
}
