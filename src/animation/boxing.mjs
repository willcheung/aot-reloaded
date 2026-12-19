import { smooth } from "../shared.mjs";
import { motionTrack } from "./tracks.mjs";

// Two shifts of weight, a shorter check and a longer feint. The knees
// soften before the shoulder dips. The glove moves last so it reads as
// a probe from a fighter in balance, rather than a punch on its own.
const shift = motionTrack(
  {
    lean: [
      [0, 0],
      [0.17, 0.93],
      [0.36, -0.58],
      [0.54, 0.24],
      [0.78, -1],
      [1, 0],
    ],
    dip: [
      [0, 0.27],
      [0.102, 0.91],
      [0.245, -0.25],
      [0.394, 0.54],
      [0.59, -0.37],
      [0.72, 1],
      [0.86, -0.41],
      [1, 0.27],
    ],
    check: [
      [0, -0.18],
      [0.195, -0.83],
      [0.306, 0.59],
      [0.47, -0.81],
      [0.66, -0.28],
      [0.828, 1],
      [1, -0.18],
    ],
  },
  { loop: true },
);

const rhythm = {
  attack: { cycle: 1.66, start: 0.23, weave: 1, shorten: 0.276, lift: 0.148 },
  female: { cycle: 1.92, start: 0.59, weave: 0.83, shorten: 0.194, lift: 0.093 },
  armored: { cycle: 2.39, start: 0.77, weave: 0.69, shorten: 0.103, lift: 0.22 },
};
const sample = {};

// Depth is measured to the rival's face in local space. Draw the lead
// forearm toward the cheek when closing to hook range. At full extension
// the strike owns the pose. The block also has its own elbow targets.
export function boxingGuard(m, p, t, depth, ready) {
  const style = rhythm[m.id];
  if (!style || !ready) return;
  const { block = 0, walk = 0 } = p;
  const inside = smooth((0.965 - depth) / 0.398) * ready;
  const weight = ready * (1 - 0.81 * walk) * (1 - 0.78 * block);
  const { lean, dip, check } = shift(t / style.cycle + style.start, sample);
  const slip = lean * weight * style.weave;
  const load = dip * weight * style.weave;
  const feint = check * weight;
  const { hips, spine, chest, neck } = m.bones;
  hips.position.x += 0.061 * slip;
  hips.position.y -= 0.046 * load;
  hips.position.z += 0.044 * feint - 0.051 * inside;
  hips.rotation.y += 0.098 * slip;
  spine.rotation.z -= 0.094 * slip;
  spine.rotation.x += 0.096 * load - 0.032 * inside;
  chest.rotation.y += 0.163 * feint - 0.11 * slip;
  chest.rotation.z -= 0.045 * feint;
  neck.rotation.x -= 0.074 * load;
  sample.retract = style.shorten * inside - (0.106 - 0.044 * inside) * feint;
  sample.raise = style.lift * (0.42 * inside - 0.66 * feint + 0.49 * load);
  sample.rear = 0.077 * inside + 0.082 * feint;
  // Her narrow stance puts the rear forearm under the bob. Clear the
  // moving hair as she turns the cheek into the inside of the fist.
  sample.outside = m.id === "female" ? 0.137 * ready : 0;
  sample.splay = 0.067 * slip + 0.064 * feint;
  sample.rotate = 0.217 * feint - 0.117 * slip;
  return sample;
}
