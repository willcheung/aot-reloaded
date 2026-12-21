import { V, smooth } from "../shared.mjs";
import { curve, motionTrack } from "./tracks.mjs";
import { releaseTime } from "./titan-specials.mjs";
import { reachArc } from "./limbs.mjs";
import { highKickSwing } from "./roundhouse.mjs";

// The free arm has its own timing. A throw uses it to aim, a kick to
// counter the swinging leg, a charge to protect the leading shoulder.
// Wrist keys are [phase, outward, up, forward], measured from the
// moving shoulder in multiples of the actual arm length.
function lane(...keys) {
  const axis = (i) => keys.map((row) => [row[0], row[i]]);
  return motionTrack({ out: axis(1), up: axis(2), reach: axis(3) });
}
// At roof height the off hand opens wide, closes around the escape
// side just before the right palm sweeps in, and peels away first.
const snatch = [
  lane(
    [-0.87, 0.12, -0.29, 0.53],
    [-0.49, 0.81, 0.45, 0.21],
    [-0.14, 0.45, 0.86, 0.22],
    [0.12, 0.16, 0.92, 0.45],
    [0.32, -0.12, 0.68, 0.75],
    [0.47, -0.17, 0.56, 0.78],
    [0.66, 0.42, 0.36, 0.65],
    [0.9, 0.23, -0.38, 0.47],
  ),
];
const arms = {
  attack: [
    lane(
      [-0.78, -0.09, 0.16, 0.56],
      [-0.31, 0.026, 0.22, 0.78],
      [0.02, 0.13, 0.14, 0.81],
      [0.36, 0.05, 0.22, 0.59],
      [0.556, -0.012, 0.093, 0.401],
      [0.83, -0.03, 0.18, 0.63],
    ),
  ],
  female: [
    lane(
      [-0.76, -0.05, 0.14, 0.54],
      [-0.13, -0.06, 0.22, 0.48],
      [0.143, -0.026, 0.21, 0.48],
      [0.35, -0.145, 0.292, 0.447],
      [0.532, -0.065, 0.234, 0.476],
      [0.74, -0.012, 0.191, 0.501],
      [0.84, -0.04, 0.15, 0.559],
    ),
    lane(
      [-0.76, -0.08, 0.23, 0.57],
      [-0.13, 0.14, 0.14, 0.57],
      [0.119, 0.522, 0.078, 0.42],
      [0.316, 0.766, -0.309, -0.197],
      [0.43, 0.699, -0.459, -0.456],
      [0.573, 0.708, -0.449, -0.231],
      [0.738, 0.425, -0.217, 0.297],
      [0.91, -0.08, 0.13, 0.58],
    ),
  ],
  armored: [
    lane(
      [-0.71, -0.11, 0.01, 0.67],
      [-0.54, 0.357, 0.037, 0.633],
      [-0.355, 0.672, 0.053, 0.297],
      [-0.223, 0.677, -0.041, 0.352],
      [-0.072, 0.578, -0.23, 0.406],
      [0.101, 0.55, -0.42, 0.02],
      [0.433, 0.45, -0.27, -0.66],
      [0.64, 0.35, -0.47, -0.24],
      [0.855, 0.18, -0.22, 0.54],
    ),
    lane(
      [-0.74, -0.09, 0.081, 0.58],
      [-0.403, 0.257, -0.312, 0.387],
      [-0.194, -0.061, 0.057, 0.591],
      [0.031, -0.195, 0.076, 0.48],
      [0.462, -0.31, -0.05, 0.336],
      [0.701, -0.071, 0.08, 0.59],
    ),
  ],
  beast: [
    lane(
      [-0.79, 0.115, -0.68, 0.46],
      [-0.32, 0.17, -0.032, 0.88],
      [-0.029, 0.12, 0.067, 0.97],
      [0.216, 0.087, -0.23, 0.57],
      [0.424, -0.12, -0.366, 0.32],
      [0.697, 0.15, -0.69, 0.34],
    ),
  ],
  war: [
    lane(
      [-0.74, 0.16, -0.16, 0.57],
      [-0.22, 0.17, 0.067, 0.88],
      [0.015, 0.19, 0.17, 0.75],
      [0.28, 0.57, -0.22, 0.15],
      [0.431, 0.51, -0.04, -0.41],
      [0.612, 0.63, -0.31, -0.08],
      [0.83, -0.052, -0.14, 0.51],
    ),
  ],
};
// Gather near the low ribs, then let the wrists trail the chest.
// The elbows stay bent as the pressure spills out to either side.
const steam = lane(
  [-0.77, 0.11, -0.64, 0.31],
  [-0.42, 0.06, -0.45, 0.52],
  [-0.24, -0.026, -0.24, 0.59],
  [-0.07, 0.36, -0.48, 0.4],
  [0.11, 0.733, -0.521, -0.013],
  [0.23, 0.816, -0.419, -0.159],
  [0.296, 0.917, -0.273, -0.223],
  [0.421, 0.848, -0.395, -0.236],
  [0.566, 0.731, -0.639, -0.104],
  [0.757, 0.377, -0.872, 0.137],
  [0.89, 0.18, -0.78, 0.26],
);
arms.colossal = [steam, steam];
const cock = curve([
  [-0.736, 0],
  [-0.572, 0.39],
  [-0.337, 1],
  [-0.156, 0.62],
  [0.104, 0],
]);
const influence = curve([
  [-1, 0],
  [-0.88, 0],
  [-0.51, 0.97],
  [0.62, 0.97],
  [0.93, 0],
  [1, 0],
]);
const pole = new V(),
  goal = new V(),
  offset = new V(),
  sample = {};

export function counterArms(m, p) {
  const lanes = p.highSnatch ? snatch : arms[m.id];
  if (!lanes || p.show) return;
  const time = releaseTime(p);
  const weight = influence(time);
  if (!weight) {
    p.counterFrames = null;
    return;
  }
  const frames = (p.counterFrames ??= {});
  const root = m.root;
  for (let i = 0; i < lanes.length; i++) {
    const limb = m.sides[i];
    const { s, arm, fore, hand } = limb;
    const delay = m.id === "colossal" ? s * 0.057 : 0;
    const { out, up, reach } = lanes[i](time + delay, sample);
    const length = (fore.position.length() + hand.position.length()) * root.scale.y;
    arm.getWorldPosition(goal);
    offset.set(s * out, up, reach);
    // A head-high kick carries the trailing hand back past the ribs.
    // Set the sweep from the committed height. Never chase a passing
    // target with the wrist after the weight is on the standing foot.
    let back = 0;
    if (m.id === "female" && s > 0) {
      back = highKickSwing(m, p) * smooth((time - 0.042) / 0.355) * (1 - smooth((time - 0.386) / 0.252));
      offset.x -= 0.287 * back;
      offset.y += 0.205 * back;
      offset.z -= 0.412 * back;
    }
    offset.applyQuaternion(root.quaternion);
    goal.addScaledVector(offset, length);
    // A trailing arm sweeps outside then behind the shoulder. Set the
    // elbow plane low, clear of that arc on both the pull and the return.
    const behind = m.id === "war" || (m.id === "armored" && s < 0) || (m.id === "female" && s > 0);
    if (behind) pole.set(0.58 * back, -1 + 0.16 * back, -0.18 + 0.17 * back);
    else if (m.id === "beast" || m.id === "colossal") pole.set(s * 0.91, -1, -0.74);
    else pole.set(s * 0.61, -1, -0.17);
    pole.applyQuaternion(root.quaternion);
    if (m.id === "armored" && s < 0) {
      // Cock the elbow above the fist. Turning its bend plane around
      // the aiming line keeps the pole clear of the wrist throughout.
      pole.applyAxisAngle(offset.normalize(), -2.574 * cock(time));
    }
    reachArc(root, limb, goal, pole, weight, frames, {
      clearance: -0.69 - 0.22 * back,
      soft: 0.12,
      roll: 0.22,
      tilt: -0.08,
    });
  }
}
