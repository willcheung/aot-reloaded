// After a crossing cut the second blade goes down, then the belt pulls
// back across the first line. Draw the legs toward the axis as the body
// turns, lengthen into the flight and send one knee ahead for touchdown.
import { smooth } from "../shared.mjs";
import { armPose, joint, legs } from "./articulation.mjs";
import { motionTrack } from "./tracks.mjs";

const path = motionTrack({
  draw: [
    [0, 0],
    [0.122, 0.36],
    [0.226, 1],
    [0.265, 0.78],
    [0.409, 0],
  ],
  tuck: [
    [0, 0],
    [0.129, 0.16],
    [0.25, 1],
    [0.29, 0.86],
    [0.471, 0],
  ],
  check: [
    [0, 0],
    [0.17, 0.28],
    [0.292, 1],
    [0.357, 0.81],
    [0.564, 0],
  ],
  reach: [
    [0, 0],
    [0.221, 0.03],
    [0.354, 0.75],
    [0.419, 1],
    [0.651, 0.13],
  ],
  knee: [
    [0, 0],
    [0.277, 0],
    [0.41, 0.51],
    [0.533, 1],
    [0.691, 0.21],
  ],
  fan: [
    [0, 0.27],
    [0.094, 0.52],
    [0.18, 0.08],
    [0.349, 1],
    [0.478, 0.34],
    [0.635, 0.15],
  ],
});
const phase = {};

export function stepRebound(travel, p, dt) {
  const cast = travel.rebound;
  if (p.pass?.releasing) {
    if (!cast || cast.age > 0) travel.rebound = { age: 0, side: p.pass.dir };
    return;
  }
  if (!cast) return;
  cast.age += dt;
  if (p.cable || p.dash || p.stun || p.swing || p.ground || p.jet || p.plunge) cast.interrupt ??= cast.age;
  if (cast.age > 0.657 || (cast.interrupt != null && cast.age - cast.interrupt > 0.159))
    travel.rebound = null;
}

export function rebound(m, f, w) {
  const cast = f.travel.rebound;
  if (!cast || !cast.age) return;
  const { age: t, side: d } = cast;
  const cancel = cast.interrupt == null ? 1 : 1 - smooth((t - cast.interrupt) / 0.159);
  const blend = w * cancel * smooth(t / 0.208) * (1 - smooth((t - 0.434) / 0.223));
  if (!blend) return;
  const { hips, spine, chest, neck, head } = m.bones;
  const { draw, tuck, check, reach, knee, fan } = path(t, phase);
  const bank = d * (0.85 * draw + 0.49 * check - 0.32 * reach);
  joint(hips, blend, 0.53 - 0.31 * draw + 0.71 * reach, d * (0.56 * draw - 0.47 * reach), bank);
  joint(spine, blend, 0.33 * draw - 0.09 * reach, d * (0.31 * check - 0.24 * draw), -0.19 * bank);
  joint(chest, blend, 0.19 * draw - 0.057 * reach, d * (0.29 * reach - 0.31 * check), -0.25 * bank);
  joint(neck, blend, -0.17 - 0.23 * reach, -0.26 * d * draw, -0.25 * bank);
  joint(head, blend, -0.115 + 0.18 * draw - 0.388 * reach, -0.22 * d * draw, -0.25 * bank);
  for (const b of m.sides) {
    const near = b.s === d;
    if (near) {
      legs(
        b,
        blend,
        0.29 + 1.45 * draw + 0.92 * knee,
        0.58 + 1.56 * tuck + 0.53 * knee,
        0.15 + 0.19 * check,
        0.63 - 0.26 * knee,
        -0.12,
      );
      armPose(
        b,
        blend,
        -0.64 + 0.43 * draw,
        0.75 - 0.31 * draw + 0.49 * fan,
        0.38 + 0.76 * tuck,
        0.24,
        0.06,
        1.29 - 0.29 * draw,
        0.13,
        0.07,
      );
    } else {
      legs(
        b,
        blend,
        0.36 + 1.34 * tuck - 0.73 * reach,
        0.56 + 1.45 * tuck - 0.37 * reach,
        0.12 + 0.19 * fan,
        0.61,
        -0.15,
      );
      armPose(
        b,
        blend,
        -0.35 - 0.19 * reach,
        0.43 + 0.53 * check + 0.29 * fan,
        0.27 + 0.52 * draw,
        0.17,
        -0.16,
        1.23,
        0.06,
        -0.07,
      );
    }
  }
}
