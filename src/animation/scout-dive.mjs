// A forward somersault around the belt. The turn and its changing
// inertia use the same rig. Only the hip socket travels with the reel.
import { Quaternion } from "three";
import { V, smooth, tau, deltaAngle } from "../shared.mjs";
import { armPose, joint, legs, makeSpin } from "./articulation.mjs";
import { motionTrack, curve } from "./tracks.mjs";

// prettier-ignore
const body = motionTrack({
  lift: [[0,0], [0.11,1], [0.26,0]],
  tuck: [[0.09,0], [0.27,0.92], [0.36,1], [0.435,0.85], [0.59,0]],
  open: [[0.39,0], [0.51,0.75], [0.59,1], [0.7,0.88], [0.87,0]],
  pitch: [[0,0.45], [0.12,-0.21], [0.32,0.23], [0.47,0.56], [0.59,1.74], [0.74,2.45], [0.81,2.54], [0.94,2.57], [1,2.35]],
  coil: [[0,-0.29], [0.18,0.12], [0.36,-0.11], [0.55,-0.61], [0.71,-0.26], [0.88,0.4], [1,-0.18]],
  reach: [[0.6,0], [0.77,0.6], [0.85,1], [1,0.8]],
});
const near = {},
  far = {},
  core = {};
const axis = new V();
function plane(t, d) {
  return axis.set(1, -0.11 * d, 0.24 * d).normalize();
}

function shape(m, t, d, w) {
  const { hips, spine, chest, neck, head } = m.bones;
  const { lift, tuck, open, pitch, coil, reach } = body(t, core);
  joint(hips, w, pitch, d * coil, d * (-0.24 * lift + 0.17 * tuck + 0.21 * open - 0.31 * reach));
  joint(spine, w, 0.37 * tuck - 0.19 * lift - 0.14 * open, d * (0.26 * lift + 0.42 * open + 0.1 * reach));
  joint(
    chest,
    w,
    0.33 * tuck - 0.16 * lift - 0.09 * reach,
    d * (0.24 - 0.23 * tuck - 0.31 * reach),
    -d * 0.17 * open,
  );
  joint(neck, w, 0.29 * tuck - 0.21 * open - 0.44 * reach, -0.25 * d * (lift + reach));
  joint(head, w, 0.27 * tuck - 0.36 * open - 0.41 * reach, -0.2 * d * (1 - tuck));
  // One knee breaks the fold before the other. The free heel stays
  // behind the pelvis as the opposite shoulder reaches over the target.
  const front = m.sides[d > 0 ? 1 : 0],
    back = m.sides[d > 0 ? 0 : 1];
  body(t + 0.026, near);
  body(t - 0.033, far);
  legs(
    front,
    w,
    0.38 + 0.88 * near.lift + 1.59 * near.tuck - 0.91 * open - 0.52 * reach,
    0.52 + 1.17 * lift + 1.82 * tuck - 0.28 * open,
    0.22 + 0.38 * open + 0.13 * reach,
    0.46 + 0.27 * open,
  );
  legs(
    back,
    w,
    0.1 - 0.36 * lift + 1.98 * far.tuck + 0.84 * open + 0.52 * reach,
    0.41 + 1.87 * far.tuck + 0.98 * far.open + 0.35 * reach,
    0.19 + 0.52 * open + 0.29 * reach,
    0.65,
  );
  armPose(
    front,
    w,
    1.76 + 0.62 * lift - 1.18 * tuck - 1.62 * open + 0.88 * reach,
    0.81 + 0.61 * open - 0.21 * reach,
    0.53 + 0.79 * tuck - 0.26 * open + 0.46 * reach,
    0.24,
    -0.32,
    0.74 - 0.95 * reach,
    -0.17,
    0.08,
  );
  armPose(
    back,
    w,
    -0.86 + 1.56 * far.tuck + 0.65 * open + 0.22 * reach,
    0.73 + 0.86 * far.open + 0.39 * reach,
    0.31 + 1.72 * tuck,
    -0.14,
    0.21,
    1.11 - 0.79 * tuck,
    0.14,
    -0.06,
  );
}
const pitchOver = makeSpin(shape, 1, plane, 0.61);

// From a longer line the feet travel together. Unfold early, fly with
// both guards out, then draw the elbows back in for the shared stroke.
// Rebuild the angular-speed curve for this more extended silhouette.
function longDive(m, t, d, w) {
  shape(m, t, d, w);
  const fold = smooth((t - 0.04) / 0.17) * smooth((0.43 - t) / 0.15);
  const fly = smooth((t - 0.29) / 0.2) * smooth((0.84 - t) / 0.15);
  const draw = smooth((t - 0.62) / 0.17);
  const { hips, spine, chest } = m.bones;
  joint(
    hips,
    w,
    0.39 + 0.29 * fold + 1.96 * fly + 1.79 * draw * (1 - fly),
    d * (0.16 - 0.54 * fly),
    -0.18 * d,
  );
  joint(spine, w, 0.48 * fold - 0.15 * fly, d * 0.3 * fly);
  joint(chest, w, 0.32 * fold - 0.14 * fly, -d * 0.14 * draw);
  for (const limb of m.sides) {
    const lead = limb.s === d;
    legs(
      limb,
      w,
      0.46 + 1.65 * fold - (lead ? 0.92 : 0.58) * fly + 0.32 * draw,
      0.62 + 1.74 * fold - 0.39 * fly + (lead ? 0.1 : 0.54) * draw,
      0.19 + 0.13 * fly,
      0.53 + 0.29 * fly,
    );
    armPose(
      limb,
      w,
      0.72 + 0.57 * fold - 0.89 * fly + (lead ? 1.8 : -1.04) * draw,
      0.59 + 0.99 * fly,
      1.08 + 0.8 * fold - 0.83 * fly,
      0.13,
      -0.11,
      0.41 + 0.61 * fly,
      -0.06,
    );
  }
}
const pitchLong = makeSpin(longDive, 1, plane, 0.53);

// Carry the raised hip past the shoulder. The pivot is the line
// from the Scout's centre of mass through the striking edge.
const bank = curve([
  [-0.33, 2.04],
  [-0.16, 2.51],
  [-0.08, 2.38],
  [0, 2.39],
  [0.108, 3.17],
  [0.279, 4.93],
  [0.435, tau],
]);
const roll = new Quaternion();
// The upright slash would scoop upwards once inverted. Open the elbow
// above the blade and turn the wrist across the collar before folding.
// prettier-ignore
const slash = motionTrack({
  raise: [[-0.165,1.06],[-0.052,1.11],[0.062,1.49],[0.20,0.91]],
  fan: [[-0.165,0.47],[-0.052,-0.10],[0,0.19],[0.073,1.25],[0.20,0.94]],
  elbow: [[-0.165,0.34],[-0.052,0.32],[0,0.41],[0.064,0.57],[0.20,0.22]],
  sweep: [[-0.165,0.34],[-0.052,0],[0,0.28],[0.073,1.01],[0.20,0.46]],
  twist: [[-0.165,-0.37],[-0.055,-0.41],[0,-0.22],[0.07,0.38],[0.20,0.31]],
  grip: [[-0.165,0.45],[0.021,0.12],[0.20,0.47]],
  flex: [[-0.165,0.44],[-0.052,0.50],[0,0.41],[0.076,0.12],[0.20,0.27]],
  cant: [[-0.165,-0.06],[-0.058,-0.17],[0,0],[0.074,0.43],[0.20,0.32]],
});
const hand = {};
export function divingStrike(m, f, turn, weight) {
  const a = f.action;
  const t = a.age - a.duration;
  // A screened pass has only the normal strike recovery to unwind.
  const time = t > 0 && !a.exit ? t * (0.435 / 0.34) : t;
  if (time > -0.316 && time < 0.435) sweepDive(m, f, a, turn, time);
  const w = weight * smooth((-t - 0.06) / 0.256);
  const spin = a.drive.style === "long" ? pitchLong : pitchOver;
  if (w) spin(m, a.age / a.duration, a.dir, w, turn);
}

function sweepDive(m, f, a, turn, t) {
  const d = a.dir;
  const align = (1 - smooth(t / 0.124)) * smooth((t + 0.23) / 0.2);
  const yaw = deltaAngle(a.heading, f.yaw) * align + d * smooth(-t / 0.14);
  const rise = ((a.height + (a.collar?.y || 0) - 0.946) * align) / (1.04 + a.reach);
  axis.set(Math.sin(yaw), rise, Math.cos(yaw)).normalize();
  const release = a.cancel == null ? 1 : 1 - smooth((a.age - a.cancel) / 0.135);
  if (!release) return;
  const angle = bank(t);
  const finish = a.cancel != null && bank(a.cancel - a.duration) > Math.PI;
  const front = m.sides[d > 0 ? 1 : 0],
    back = m.sides[d > 0 ? 0 : 1];
  const w = smooth((t + 0.255) / 0.16) * smooth((0.405 - t) / 0.157) * release;
  const blade = smooth((t + 0.26) / 0.14) * smooth((0.265 - t) / 0.119) * release;
  if (blade) {
    const { raise, fan, elbow, sweep, twist, grip, flex, cant } = slash(t, hand);
    armPose(front, blade, raise, fan, elbow, sweep, twist, grip, flex, cant);
  }
  const point = smooth((t + 0.094) / 0.236) - 0.57 * smooth((t - 0.18) / 0.219);
  const close = smooth((t - 0.043) / 0.118) * smooth((0.402 - t) / 0.182) * release;
  if (close) {
    joint(m.bones.hips, close, 0.21, -0.29 * d, 0.18 * d);
    joint(m.bones.spine, close, 0.23, -0.28 * d);
    joint(m.bones.chest, close, 0.12, -0.2 * d);
    joint(m.bones.head, close, 0.24, 0.12 * d);
  }
  const sweep = d * (release * angle + (finish ? tau * (1 - release) : 0));
  // Move the roll out of the joint blend before pitching to a sloped collar.
  const around = smooth((t + 0.133) / 0.08);
  if (around < 1) m.bones.hips.quaternion.premultiply(roll.setFromAxisAngle(axis, sweep * (1 - around)));
  if (around > 0) turn.premultiply(roll.setFromAxisAngle(axis, sweep * around));
  legs(front, w, -0.32 + 1.25 * point, 0.34 + 1.18 * point, 0.42, 0.58);
  legs(
    back,
    w,
    1.23 - 1.56 * point + 1.26 * close,
    1.68 - 1.35 * point + 1.53 * close,
    0.58 - 0.32 * close,
    0.48,
  );
}
