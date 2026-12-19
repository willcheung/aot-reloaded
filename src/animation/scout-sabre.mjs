// A moving cut between catches. Time zero is the existing strike marker.
// Start from the guard behind the belt. Clear the wire with the elbow,
// turn the guard over the shoulder and finish outside the opposite knee.
import { Quaternion, Vector3 } from "three";
import { armPose, directArm, joint, legs } from "./articulation.mjs";
import { motionTrack } from "./tracks.mjs";
import { lerp, smooth } from "../shared.mjs";

const x = new Vector3(1, 0, 0),
  y = new Vector3(0, 1, 0);
const aim = new Quaternion(),
  q = new Quaternion();
const line = motionTrack({
  elevation: [
    [-0.16, 0.13],
    [-0.115, 0.48],
    [-0.083, 0.47],
    [-0.05, 0.35, -5.8],
    [0, 0.03, -10.5],
    [0.078, -0.86],
    [0.159, -1.09],
    [0.31, -1.26],
  ],
  heading: [
    [-0.16, 1.97],
    [-0.09, 1.35],
    [-0.06, 1.046],
    [0, -0.092, -19],
    [0.066, -0.98],
    [0.13, -0.49],
    [0.226, 0.92],
    [0.32, 1.29],
  ],
  elbow: [
    [-0.159, 0.36],
    [-0.097, 0.65],
    [-0.055, 0.51],
    [0.017, 0.19],
    [0.116, 0.82],
    [0.254, 0.33],
  ],
  plane: [
    [-0.159, -1.43],
    [-0.098, -1.19],
    [-0.06, -0.82],
    [0, -0.4],
    [0.096, 0.37],
    [0.203, -0.67],
    [0.29, -1.11],
  ],
  roll: [
    [-0.16, 1],
    [-0.094, 0.49],
    [0, 0.08],
    [0.105, 1.18],
    [0.25, 1.24],
  ],
  wrist: [
    [-0.16, 0.33],
    [-0.077, 0.12],
    [0, 0.44],
    [0.064, 0.46],
    [0.172, 0.2],
    [0.26, 0.19],
  ],
});
const key = {};
const phase = (t, a, b) => smooth((t - a) / (b - a));

export function flyingCut(m, a, w) {
  const t = a.age - a.duration;
  const d = a.dir;
  const { hips, spine, chest, neck, head } = m.bones;
  const fast = smooth((a.speed - 14) / 29);
  const shallow = 1 - a.clearance;
  const high = a.lift;
  const set = 1 - phase(t, -0.139, -0.011);
  const drive = phase(t, -0.071, 0.066);
  const settle = phase(t, 0.09, 0.292);
  const reach = phase(t, -0.097, 0.018) * (1 - phase(t, 0.051, 0.27));
  const hinge = phase(t, -0.108, 0.161);
  const tilt = 0.69 + 0.23 * fast - 0.33 * set - 0.27 * reach - 0.12 * high;
  const bank = d * (-0.42 + 0.87 * hinge - 0.25 * settle);
  const belt = d * (0.27 - 0.61 * phase(t, -0.127, 0.031) + 0.23 * settle);
  const waist = d * (0.31 - 0.57 * phase(t, -0.089, 0.056) + 0.28 * settle);
  const shoulder = d * (0.25 - 0.52 * drive + 0.18 * settle);
  joint(hips, w, tilt, belt, bank);
  joint(spine, w, 0.17 * drive - 0.06, waist, -0.2 * bank);
  joint(chest, w, -0.08 + 0.12 * reach, shoulder, -0.14 * bank);
  joint(neck, w, -0.33 * tilt, -0.39 * (belt + waist + shoulder), -0.21 * bank);
  joint(head, w, -0.49 * tilt - 0.12 * hinge, -0.44 * (belt + waist + shoulder), -0.32 * bank);
  const { elevation, heading, elbow, plane, roll, wrist } = line(t, key);
  for (const b of m.sides) {
    const lead = b.s === d;
    const kick = phase(t, -0.054, 0.144);
    const heel = phase(t, -0.01, 0.194);
    const release = 0.6 + 0.55 * fast;
    // Draw the front knee while the blade is behind the hip. Unfold
    // it as the far boot gathers, so the edge has room to pass.
    const knee = lead ? 1.45 - 1.48 * kick : 0.08 + release * kick;
    const bend = lead ? 1.68 - 1.43 * heel : 0.36 + 1.21 * heel;
    legs(
      b,
      w,
      knee + shallow * 0.22,
      bend + shallow * 0.14,
      0.13 + 0.12 * reach,
      lead ? 0.4 + 0.27 * kick : 0.62 - 0.19 * kick,
      -0.09,
    );
    if (lead) {
      // Trace one diagonal in the flight frame even as the ribcage
      // turns through the cut. Roll about the reach axis to bring the
      // elbow round, then share its bend across the two links.
      aim
        .copy(hips.quaternion)
        .multiply(spine.quaternion)
        .multiply(chest.quaternion)
        .invert()
        .multiply(q.setFromAxisAngle(y, d * heading))
        .multiply(q.setFromAxisAngle(x, -Math.PI / 2 - elevation - 0.3 * reach * high))
        .multiply(q.setFromAxisAngle(y, d * plane))
        .multiply(q.setFromAxisAngle(x, elbow * 0.51));
      const draw = w + w * (1 - w) * (0.52 * w - 0.062);
      directArm(b, draw, aim, elbow, roll, wrist, -0.077);
    } else
      armPose(
        b,
        w,
        lerp(-0.81, -0.39, drive),
        0.59 + 0.41 * reach,
        0.31 + 0.35 * hinge,
        0.22,
        0.14,
        1.32,
        0.23,
        -0.19,
      );
  }
}
