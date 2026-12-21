// Poses on the loaded wire, before the calibrated blade sweep. The belt
// changes heading first. Heels, ribs and guards each inherit it later.
// The last 70 ms belong entirely to the aiming and edge-contact solvers.
import { Quaternion } from "three";
import { V, smooth, tau } from "../shared.mjs";
import { joint, armPose, legs } from "./articulation.mjs";
import { motionTrack } from "./tracks.mjs";

// prettier-ignore
const flight = motionTrack({
  coil: [[0,0], [0.17,0.93], [0.29,1], [0.52,0.19], [0.72,0]],
  stretch: [[0.13,0], [0.36,0.49], [0.56,1], [0.72,0.74], [0.92,0]],
  catch: [[0.32,0], [0.54,0.19], [0.76,1], [0.96,0.86]],
  roll: [[0.07,0], [0.23,0.08], [0.41,0.39], [0.58,0.8], [0.74,0.98], [0.82,1]],
});
const belt = {},
  ribs = {},
  heel = {};
const axis = new V(),
  spin = new Quaternion();

// Rotate the belt below a spotted head. Most of the counterrotation is
// in the spine, leaving enough neck motion to look into the next tangent.
function wind(m, d, w, pitch, twist, bank, bend, sight) {
  const { hips, spine, chest, neck, head } = m.bones;
  const windup = 0.46 * twist + 0.27 * ribs.coil - 0.23 * ribs.catch;
  joint(hips, w, pitch, d * twist, d * bank);
  joint(spine, w, 0.61 * bend, d * windup, -0.14 * d * bank);
  joint(
    chest,
    w,
    0.39 * bend - 0.09 * ribs.stretch,
    d * (windup * 0.55 + 0.15 * ribs.coil),
    -0.11 * d * bank,
  );
  const spot = Math.min(1.12, twist + windup * 1.55);
  const look = Math.max(-1.04, sight - pitch - bend);
  joint(neck, w, 0.45 * look, -0.49 * d * spot, -0.25 * d * bank);
  joint(head, w, 0.45 * look, -0.41 * d * spot, -0.21 * d * bank);
}

// The hands cross at different depths above the eyes. Fan apart as the
// loaded legs uncoil, then sweep the two edges through opposing diagonals.
function cross(m, d, w, near, far) {
  const { coil, stretch, catch: pull } = belt;
  wind(
    m,
    d,
    w,
    0.17 + 0.97 * stretch,
    0.16 + 0.32 * pull,
    -0.27 - 0.32 * pull,
    0.2 * coil - 0.21 * stretch,
    0.11,
  );
  legs(near, w, 1.21 + 0.83 * coil - 0.22 * stretch, 1.67 + 0.64 * heel.coil, 0.42, 0.39);
  legs(far, w, 0.51 * coil - 0.71 * stretch, 0.24 + 0.92 * heel.coil, 0.25, 0.65);
  const fan = ribs.stretch,
    up = ribs.catch;
  armPose(
    near,
    w,
    1.68 + 0.84 * up,
    0.32 + 1.11 * fan,
    1.55 - 1.09 * fan,
    0.62 - 0.59 * fan,
    -0.28,
    0.04 + 0.93 * fan,
    -0.42 + 0.31 * fan,
    -0.1,
  );
  armPose(
    far,
    w,
    1.37 - 1.43 * fan + 0.49 * up,
    0.33 + 1.16 * fan,
    1.43 - 1.09 * fan,
    0.61 - 0.37 * fan,
    -0.59 + 0.48 * fan,
    -0.04 + 1.16 * fan,
    -0.44 + 0.59 * fan,
    -0.05,
  );
}

// Pull the near elbow and knee in to accelerate the turn. The opposite
// boot opens before the off blade to slow it as the nape comes into view.
function spiral(m, d, w, near, far, turn) {
  const { coil, stretch, catch: pull, roll } = belt;
  wind(
    m,
    d,
    w,
    0.81 + 0.61 * stretch,
    0.56 - 0.34 * stretch,
    0.47 * coil - 0.46 * pull,
    0.28 * coil - 0.21 * pull,
    0.16,
  );
  legs(near, w, 1.38 + 0.61 * coil - 1.13 * pull, 2.24 - 0.74 * heel.catch, 0.29 + 0.16 * pull, 0.49);
  legs(far, w, 0.68 * coil - 0.71 * pull, 0.24 + 1.83 * heel.coil, 0.22 + 0.38 * stretch, 0.67);
  armPose(
    near,
    w,
    0.99 + 1.48 * ribs.catch,
    0.51 + 0.59 * pull,
    1.76 - 1.22 * ribs.catch,
    0.58,
    -0.33,
    0.64,
    -0.21,
  );
  armPose(far, w, -0.84 + 0.51 * coil, 0.63 + 0.91 * ribs.catch, 0.46 + 0.42 * coil, -0.12, 0.26, 1.23, 0.19);
  if (roll > 0 && roll < 1) {
    axis.set(-0.19 * d, 0.13, 1).normalize();
    turn.premultiply(spin.setFromAxisAngle(axis, d * tau * roll));
  }
}

function dive(m, d, w, near, far) {
  const { coil, stretch, catch: pull } = belt;
  wind(
    m,
    d,
    w,
    0.78 + 1.17 * stretch - 0.28 * pull,
    0.24 + 0.39 * pull,
    -0.42 - 0.38 * stretch,
    0.36 * coil - 0.11 * stretch,
    0.67,
  );
  legs(near, w, 1.41 * coil - 0.57 * stretch, 0.35 + 1.67 * heel.coil, 0.28, 0.61);
  legs(far, w, 1.23 + 0.62 * coil - 0.82 * stretch, 2.16 - 0.97 * heel.stretch, 0.41, 0.44);
  armPose(near, w, 2.46 + 0.39 * ribs.stretch, 0.69, 1.36 - 0.96 * ribs.stretch, 0.25, -0.09, 0.46, -0.21);
  armPose(far, w, -0.49 - 0.52 * ribs.stretch, 1.42 - 0.58 * stretch, 0.37, 0.22, 0.16, 1.08, 0.14);
}

// Lead with one guard below the face. The bent knees pass above the
// belt together and extend as the lead elbow reaches out of the fold.
function head(m, d, w, near, far) {
  const { coil, stretch, catch: pull } = belt;
  wind(
    m,
    d,
    w,
    0.79 + 1.8 * stretch,
    0.17 + 0.32 * pull,
    -0.31 - 0.12 * stretch,
    0.4 * coil - 0.16 * stretch,
    0.71,
  );
  legs(near, w, 1.66 * coil - 0.42 * stretch, 0.41 + 1.86 * heel.coil, 0.26, 0.65);
  legs(far, w, 1.54 * coil - 0.18 * stretch, 0.49 + 1.68 * heel.coil, 0.29, 0.68);
  armPose(near, w, 1.81 + 1.02 * ribs.stretch, 0.91, 1.1 - 0.82 * stretch, 0.11, -0.26, 0.78, -0.23);
  armPose(far, w, 0.19 - 0.68 * ribs.stretch, 1.31, 0.48 + 0.6 * coil, 0.08, 0.24, 0.93, 0.09);
}

function rise(m, d, w, near, far) {
  const { coil, stretch, catch: pull } = belt;
  wind(
    m,
    d,
    w,
    0.49 * coil - 0.53 * stretch + 0.34 * pull,
    0.33 + 0.34 * stretch,
    1.07 * coil - 0.47 * pull,
    -0.21 * stretch,
    -0.44,
  );
  legs(near, w, -0.47 + 1.52 * pull, 0.34 + 1.21 * heel.catch, 0.28, 0.68);
  legs(far, w, 1.71 * coil - 0.48 * stretch, 0.54 + 1.59 * heel.coil, 0.36, 0.57);
  armPose(
    near,
    w,
    -0.76 + 0.45 * pull,
    1.04 + 0.44 * ribs.stretch,
    0.29 + 0.42 * coil,
    -0.31,
    0.14,
    1.16,
    0.09,
  );
  armPose(far, w, 1.63 + 0.98 * ribs.stretch, 0.64, 1.15 - 0.82 * stretch, 0.21, -0.08, 0.59, -0.23);
}

// Scissor the arms around the incoming forearm. Lead with the low
// wrist, then close the high blade across it one hand-width above.
function shear(m, d, w, near, far) {
  const { coil, stretch, catch: pull } = belt;
  wind(m, d, w, 0.27 + 0.71 * stretch, 0.61 - 0.44 * pull, 0.76 - 0.55 * coil, -0.18 * stretch, -0.19);
  legs(near, w, 0.68 * coil - 0.61 * stretch, 0.29 + 1.24 * heel.coil, 0.51, 0.6);
  legs(far, w, 1.28 + 0.55 * coil - 0.71 * stretch, 2.18 - 0.85 * heel.stretch, 0.43, 0.41);
  armPose(
    near,
    w,
    -0.67 + 0.88 * ribs.catch,
    1.26 + 0.38 * stretch,
    0.42 + 0.54 * coil,
    0.1,
    0.16,
    1.07,
    0.16,
  );
  armPose(
    far,
    w,
    1.29 + 1.37 * ribs.stretch,
    1.21 - 0.52 * stretch,
    1.16 - 0.74 * stretch,
    0.37,
    -0.29,
    0.57,
    -0.29,
  );
}

function sweep(m, d, w, near, far) {
  const { coil, stretch, catch: pull } = belt;
  wind(m, d, w, 0.29 + 0.27 * stretch, 0.51 + 0.26 * coil, -0.54 - 0.92 * stretch, 0.12 * coil, -0.07);
  legs(near, w, 1.42 + 0.48 * coil, 2.29 - 0.56 * heel.catch, 0.44, 0.36);
  legs(far, w, 0.88 * coil - 0.65 * stretch, 0.26 + 1.35 * heel.coil, 0.51, 0.68);
  armPose(
    near,
    w,
    1.57 - 0.64 * ribs.stretch,
    0.65 + 0.92 * stretch,
    1.51 - 1.23 * stretch,
    0.36,
    -0.22,
    0.84,
    0.19,
  );
  armPose(far, w, -0.51 - 0.43 * stretch, 1.49 - 0.38 * pull, 0.35, 0.21, 0.13, 1.29, 0.13);
}

// Tuck around the loaded side on a low lateral approach. Complete the
// roll while the cable is taut, then open into the knee sweep. Never
// interpolate a full turn back to zero at the blade handoff.
function roll(m, d, w, near, far, turn) {
  sweep(m, d, w, near, far);
  const tuck = belt.coil * (1 - belt.stretch);
  wind(
    m,
    d,
    w,
    0.43 + 0.37 * tuck,
    0.19 + 0.45 * belt.stretch,
    -0.33 - 0.9 * belt.stretch,
    0.31 * tuck,
    0.09,
  );
  legs(near, w, 0.85 + 1.12 * tuck, 1.16 + 1.13 * heel.coil, 0.31, 0.42);
  legs(far, w, 1.67 * tuck - 0.56 * belt.stretch, 0.37 + 1.64 * heel.coil, 0.45, 0.62);
  armPose(
    near,
    w,
    1.19 + 0.72 * ribs.stretch,
    0.7 + 0.76 * ribs.stretch,
    1.62 - 1.37 * ribs.stretch,
    0.44,
    -0.34,
    0.51,
    0.12,
  );
  if (belt.roll > 0 && belt.roll < 1) {
    axis.set(0.86, 0.12 * d, -0.48 * d).normalize();
    turn.premultiply(spin.setFromAxisAngle(axis, tau * belt.roll));
  }
}

function wheel(m, d, w, near, far) {
  const { coil, stretch, catch: pull } = belt;
  wind(m, d, w, 0.42 + 0.29 * coil, 0.21 + 0.31 * pull, -0.31 - 1.12 * stretch, -0.19 * stretch, 0.14);
  legs(near, w, 1.65 * coil - 0.57 * pull, 1.89 - 1.52 * heel.stretch, 0.31 + 0.65 * stretch, 0.53);
  legs(far, w, -0.31 + 1.65 * stretch, 0.33 + 0.79 * heel.catch, 0.47 + 0.51 * stretch, 0.61);
  armPose(
    near,
    w,
    2.61 - 0.23 * ribs.stretch,
    0.33 + 0.66 * pull,
    0.94 - 0.64 * stretch,
    0.46,
    -0.29,
    0.55,
    -0.24,
  );
  armPose(far, w, -0.62 - 0.45 * coil, 1.21, 0.33, -0.12, 0.23, 1.15, 0.23);
}

function finish(m, d, w, near, far) {
  const { coil, stretch, catch: pull } = belt;
  wind(m, d, w, 0.34 + 1.42 * stretch, 0.17 + 0.33 * pull, -0.22 - 0.42 * pull, 0.33 * coil, 0.72);
  legs(near, w, 1.92 * coil - 0.34 * stretch, 0.47 + 1.87 * heel.coil, 0.41, 0.54);
  legs(far, w, 1.68 * coil - 0.72 * stretch, 0.32 + 1.91 * heel.coil, 0.36, 0.64);
  armPose(near, w, 2.48 + 0.38 * ribs.stretch, 0.63, 1.32 - 0.71 * stretch, 0.32, -0.29, 0.45, -0.26);
  armPose(
    far,
    w,
    2.18 - 1.31 * ribs.catch,
    0.75 + 0.44 * pull,
    1.33 - 0.95 * ribs.stretch,
    0.18,
    -0.23,
    0.84,
    -0.19,
  );
}

const poses = { cross, spiral, dive, head, rise, shear, sweep, wrap: sweep, roll, wheel, finish };
export function committedPose(m, a, turn, weight) {
  if (!a?.drive || !weight) return;
  const remaining = a.duration - a.age;
  const w = weight * smooth((remaining - 0.07) / 0.145);
  if (!w) return;
  const t = a.age / a.duration;
  flight(t, belt);
  flight(t - 0.054, ribs);
  flight(t - 0.087, heel);
  const side = a.dir === 1 ? 1 : 0;
  poses[a.drive.style || a.drive.name](m, a.dir, w, m.sides[side], m.sides[1 - side], turn);
}
