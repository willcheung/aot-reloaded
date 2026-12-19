import { joint, armPose, legs } from "./articulation.mjs";
import { motionTrack } from "./tracks.mjs";

// A high nape cut has room for a side aerial. As the blades run
// downhill, kick one heel up, lengthen the body through inversion,
// then look through the exit before bringing the free knee under.
// Phase 0 is the release, phase 1 one complete turn over the belt.
const flight = motionTrack({
  open: [
    [0, 0],
    [0.19, 0.09],
    [0.41, 0.84],
    [0.55, 1],
    [0.76, 0.35],
    [1, 0],
  ],
  lift: [
    [0, 0],
    [0.12, 0.31],
    [0.27, 1],
    [0.38, 0.72],
    [0.63, 0],
  ],
  snap: [
    [0, 0],
    [0.14, 0.22],
    [0.33, 1],
    [0.46, 0.73],
    [0.65, 0],
  ],
  front: [
    [0, 0],
    [0.19, 0.29],
    [0.36, 0.08],
    [0.51, 0.26],
    [0.62, 0.71],
    [0.75, 1],
    [1.08, 0],
  ],
  back: [
    [0, 0],
    [0.27, 0.92],
    [0.4, 1],
    [0.57, 0.45],
    [0.78, 0.1],
    [0.97, 0],
  ],
  arch: [
    [0, 0],
    [0.26, 0.15],
    [0.46, 0.87],
    [0.54, 1],
    [0.84, 0.47],
    [1.07, 0],
  ],
  spot: [
    [0, 0],
    [0.24, 0.06],
    [0.46, 0.57],
    [0.71, 1],
    [1.05, 0.83],
  ],
  sweep: [
    [0, 0],
    [0.21, 0.18],
    [0.38, 0.35],
    [0.63, 0.89],
    [0.78, 1],
    [1.07, 0.5],
  ],
  recover: [
    [0.5, 0],
    [0.76, 0.54],
    [0.92, 1],
  ],
});
const pose = {};

export function aerial(m, t, d, w) {
  const { hips, spine, chest, neck, head } = m.bones;
  const { open, lift, snap, front, back, arch, spot, sweep, recover } = flight(t, pose);
  joint(
    hips,
    w,
    0.88 - 0.95 * open + 0.21 * lift + 0.32 * recover,
    d * (-0.34 - 0.26 * lift + 0.47 * spot),
    d * (0.52 - 0.38 * lift - 0.37 * arch - 0.39 * recover),
  );
  joint(spine, w, 0.17 - 0.23 * open - 0.09 * recover, d * (-0.21 + 0.29 * spot), -0.21 * d);
  joint(chest, w, 0.12 - 0.26 * arch, d * (-0.22 + 0.51 * spot), d * (0.14 - 0.37 * sweep));
  joint(neck, w, -0.27 + 0.35 * open - 0.09 * recover, d * (0.25 - 0.46 * spot), d * (-0.09 + 0.28 * open));
  joint(head, w, -0.23 + 0.31 * open - 0.24 * recover, d * (0.34 - 0.57 * spot), d * (-0.14 + 0.48 * open));
  for (const limb of m.sides) {
    if (limb.s === d) {
      legs(
        limb,
        w,
        -0.26 + 1.71 * front - 0.19 * back,
        0.23 + 0.29 * lift + 1.01 * front - 0.15 * open,
        0.28 + 0.18 * front - 0.16 * open,
        0.63 + 0.11 * open,
        -0.09,
      );
      armPose(
        limb,
        w,
        0.69 + 1.75 * arch - 1.29 * recover,
        0.61 + 0.45 * lift - 0.82 * arch + 0.93 * sweep,
        0.27 + 0.32 * lift + 0.1 * spot,
        0.03 + 0.21 * lift,
        0.02 - 0.16 * arch,
        0.72 + 0.57 * sweep - 0.51 * arch,
        0.24 - 0.42 * sweep,
        -0.07,
      );
    } else {
      legs(
        limb,
        w,
        0.67 + 0.72 * lift - 0.84 * open - 0.61 * recover,
        0.93 + 0.99 * snap - 0.72 * open + 0.22 * recover,
        0.32 + 0.18 * lift - 0.19 * open,
        0.38 + 0.34 * open,
        -0.09,
      );
      armPose(
        limb,
        w,
        -0.78 + 0.41 * lift - 0.39 * open + 0.47 * recover,
        1.12 - 0.31 * arch + 0.37 * lift + 0.32 * recover,
        0.48 - 0.17 * open + 0.38 * lift,
        0.21 + 0.18 * spot,
        -0.14,
        1.11 + 0.27 * arch,
        0.21 - 0.15 * spot,
      );
    }
  }
}
