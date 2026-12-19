// A diagonal gas kick can carry too little angular momentum for a roll.
// The loose limb pair then counterbalances the loaded shoulder. Heel
// recovery and the blade guards trail the change of direction at the belt.
import { clamp, smooth } from "../shared.mjs";
import { motionTrack } from "./tracks.mjs";
import { armPose, joint, legs } from "./articulation.mjs";

const line = motionTrack({
  drive: [
    [0, 0],
    [0.112, 0.74],
    [0.193, 1],
    [0.561, 0.963],
    [0.687, 0.6],
    [0.836, 0],
  ],
  pitch: [
    [0, 0.19],
    [0.124, 0.46],
    [0.296, 1.46],
    [0.428, 1.26],
    [0.595, 0.22],
    [0.749, 1.07],
  ],
  twist: [
    [0, -0.31],
    [0.227, -0.65],
    [0.477, 0.36],
    [0.634, 0.69],
    [0.81, 0.07],
  ],
  roll: [
    [0, 0.83],
    [0.182, 1.24],
    [0.359, 0.39],
    [0.497, -0.78],
    [0.67, 0.54],
    [0.821, 0],
  ],
  arch: [
    [0, 0.29],
    [0.127, 0.5],
    [0.336, -0.24],
    [0.523, 0.31],
    [0.685, -0.17],
  ],
});
const joints = motionTrack({
  near: [
    [0, 1.25],
    [0.138, 1.98],
    [0.228, 1.54],
    [0.431, -0.14],
    [0.641, 0.65],
    [0.8, 0.39],
  ],
  far: [
    [0, 0.61],
    [0.201, -0.23],
    [0.361, 0.17],
    [0.554, 1.72],
    [0.698, 0.51],
    [0.84, 0.47],
  ],
  across: [
    [0, 1.03],
    [0.18, -0.58],
    [0.302, -0.86],
    [0.477, 0.25],
    [0.641, 2.31],
    [0.818, 0.28],
  ],
  reach: [
    [0, 0.38],
    [0.194, 1.94],
    [0.32, 2.26],
    [0.527, -0.42],
    [0.647, -0.88],
    [0.829, 0.16],
  ],
});
const body = {},
  limb = {},
  delay = {};
export function kickThrough(m, f, air) {
  const t = f.evadeAge;
  if (t >= 0.836) return;
  const { drive, pitch, twist, roll, arch } = line(t, body);
  const w = air * drive * (1 - smooth(f.pull)) * (0.67 + 0.33 * f.clearance);
  if (w < 0.001) return;
  const { hips, spine, chest, neck, head } = m.bones;
  const side = f.evadeSide;
  const tilt = side * roll * (0.47 + 0.61 * f.lateral);
  const coil = side * twist;
  const bend = pitch + 0.26 * (1 - f.lateral);
  joint(hips, w, bend, coil, tilt);
  joint(spine, w, 0.62 * arch, -0.49 * coil, -0.21 * tilt);
  joint(chest, w, 0.38 * arch, -0.53 * coil + 0.17 * side * arch, -0.17 * tilt);
  joint(neck, w, -0.26 * bend + 0.09 * arch, -0.13 * side, -0.19 * tilt);
  joint(head, w, -0.23 * bend - 0.23 * arch, 0.23 * f.look - 0.12 * side, -0.27 * tilt);
  joints(t, limb);
  joints(t - 0.066, delay);
  for (const b of m.sides) {
    const near = b.s === side;
    const lift = near ? limb.near : limb.far;
    const heel = near ? delay.near : delay.far;
    const high = smooth((lift + 0.19) / 1.78);
    const curl = smooth((heel + 0.22) / 1.95);
    legs(
      b,
      w,
      lift,
      0.23 + 2.04 * curl,
      0.145 + 0.23 * high + 0.098 * Math.abs(tilt),
      0.71 - 0.51 * curl,
      -0.12 - 0.14 * high,
    );
    // One elbow is leading, the other behind the hip. Use the
    // difference between them to load the wrist before it turns over.
    const raised = near ? limb.across : limb.reach;
    const follows = near ? delay.across : delay.reach;
    const overhead = smooth((raised - 0.31) / 1.68);
    const speed = clamp(raised - follows, -1, 1);
    const sweep = 1 - smooth(Math.abs(raised - 0.34) / 1.37);
    const brace = 1 - smooth(Math.abs(t - (near ? 0.207 : 0.555)) / (near ? 0.176 : 0.195));
    armPose(
      b,
      w,
      raised + 1.28 * brace,
      0.73 + 0.49 * sweep - 0.14 * overhead - 0.24 * brace,
      0.31 + 0.53 * sweep + 0.28 * speed + 0.19 * (near ? high : 1 - high) + 1.26 * brace,
      0.18 - 0.17 * speed - 0.04 * brace,
      0.11 - 0.46 * overhead - 0.35 * brace,
      1.38 - 0.69 * overhead + 0.18 * speed - 0.35 * brace,
      0.12 + 0.14 * overhead - 0.23 * speed,
      0.15 - 0.2 * overhead + 0.12 * speed,
    );
  }
}
