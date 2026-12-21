import { aerialCut } from "../game/strike-drive.mjs";
import { motionTrack } from "./tracks.mjs";
import { flyingCut } from "./scout-sabre.mjs";
import { drawStrike } from "./scout-crossing.mjs";
import { divingStrike } from "./scout-dive.mjs";
import { committedPose } from "./scout-commit.mjs";
import { followThrough } from "./airborne.mjs";
import { V, lerp, smooth } from "../shared.mjs";
import { armPose, joint, legs, makeSpin, propPoint } from "./articulation.mjs";
import { freeCut } from "./scout-fencing.mjs";
import { bladeDrop } from "../game/blade.mjs";
import { firstContact, strokeTime, strokeWeight } from "../game/flight.mjs";

import { Quaternion } from "three";
const { sin, PI: pi } = Math;
const axis = new V(),
  pitchAxis = new V(1, 0, 0),
  diveTurn = new Quaternion();
const ramp = (time, from, to) => smooth((time - from) / (to - from));
const pulse = (time, on, up, off, end) => ramp(time, on, up) * (1 - ramp(time, off, end));

// Reach, compress, invert, spot the exit, then let the trailing foot drop.
// Offset the two knees and elbows so the fold propagates through the body.
function vaultShape(m, t, d, w) {
  const { hips, spine, chest, neck, head } = m.bones;
  const scoop = pulse(t, 0, 0.19, 0.22, 0.36);
  const fold = pulse(t, 0.1, 0.385, 0.515, 0.83);
  const round = pulse(t, 0.12, 0.39, 0.5, 0.77);
  const land = ramp(t, 0.63, 0.98);
  const spot = ramp(t, 0.48, 0.78);
  const unfold = pulse(t, 0.55, 0.76, 0.88, 1.07);
  joint(
    hips,
    w,
    0.41 - 0.42 * scoop - 0.32 * fold - 0.5 * unfold,
    d * (-0.38 + 0.51 * fold - 0.52 * land),
    d * (-0.18 + 0.43 * round + 0.48 * land),
  );
  joint(
    spine,
    w,
    0.09 + 0.42 * fold - 0.28 * scoop - 0.24 * unfold,
    d * (0.29 - 0.55 * round + 0.15 * spot),
    d * (0.12 - 0.19 * fold - 0.14 * land),
  );
  joint(
    chest,
    w,
    0.085 + 0.24 * round - 0.15 * unfold,
    d * (0.16 - 0.26 * fold + 0.16 * land),
    d * (-0.09 + 0.12 * scoop),
  );
  joint(neck, w, -0.12 + 0.33 * round - 0.26 * unfold, d * (0.035 + 0.25 * spot), -0.12 * d * land);
  joint(
    head,
    w,
    -0.17 + 0.44 * pulse(t, 0.13, 0.31, 0.44, 0.69) - 0.27 * unfold + 0.23 * land,
    d * (-0.12 + 0.43 * spot),
    d * (0.18 * round - 0.08 * spot),
  );
  for (const limb of m.sides) {
    const lead = limb.s === d;
    const k = t + (lead ? 0.038 : -0.039);
    const knee = pulse(k, 0.15, 0.41, 0.535, 0.82);
    const heel = pulse(k, 0.22, 0.455, 0.56, 0.87);
    const flare = pulse(k, 0.53, 0.775, 0.82, 1.08);
    const draw = pulse(k, 0.14, 0.38, 0.51, 0.8);
    const kneeExit = lead ? 0.18 : 1.24;
    legs(
      limb,
      w,
      lerp(lead ? 0.24 : 0.74, kneeExit, land) + (lead ? 1.93 : 1.22) * knee - (lead ? 0.9 : 0.48) * flare,
      lerp(lead ? 0.59 : 0.91, lead ? 0.49 : 1.49, land) + (lead ? 1.84 : 1.44) * heel - 0.29 * flare,
      0.16 + 0.15 * knee + (lead ? 0.26 : 0.04) * flare,
      0.34 + 0.42 * heel + 0.22 * flare,
      -0.14 - 0.1 * knee,
    );
    if (lead)
      armPose(
        limb,
        w,
        1.35 + 0.81 * scoop - 0.64 * draw - 1.38 * flare,
        0.72 + 0.42 * scoop + 0.91 * flare + 0.17 * draw,
        0.45 + 0.68 * draw + 0.18 * land,
        0.1,
        -0.24 * draw,
        0.66 + 0.32 * draw,
        0.16 + 0.18 * draw,
        0.1,
      );
    else
      armPose(
        limb,
        w,
        -0.79 + 1.83 * draw - 0.55 * flare + 0.36 * land,
        0.88 + 0.06 * draw + 0.58 * flare,
        0.31 + 0.98 * draw + 0.21 * land,
        0.12,
        -0.19 * draw,
        0.91 - 0.38 * draw,
        -0.085 + 0.41 * draw,
        0.055,
      );
  }
}
export const vault = makeSpin(
  vaultShape,
  1,
  (t, d) => axis.set(1, 0.17 * d, -d * (0.12 + 0.15 * sin(pi * t))).normalize(),
  0.91,
);

// The first roll is compact. In the second the back leg draws a longer
// arc, the shoulders lead the belt and the scout opens into the exit.
function rollShape(m, t, d, w) {
  const { hips, spine, chest, neck, head } = m.bones;
  const wind = pulse(t, 0, 0.12, 0.14, 0.29);
  const wrap = pulse(t, 0.055, 0.249, 0.293, 0.478);
  const open = pulse(t, 0.29, 0.47, 0.51, 0.67);
  const coil = pulse(t, 0.5, 0.66, 0.7, 0.86);
  const load = ramp(t, 0.7, 0.91);
  const twist = 0.26 * wind - 0.57 * wrap + 0.42 * open - 0.41 * coil + 0.28 * load;
  joint(
    hips,
    w,
    1.14 + 0.18 * open - 0.26 * wind + 0.12 * coil - 0.49 * load,
    d * (twist - 0.17),
    -d * (0.09 + 0.28 * wrap - 0.24 * open),
  );
  joint(
    spine,
    w,
    -0.17 + 0.51 * wrap + 0.33 * coil - 0.11 * open,
    d * (0.22 - 0.67 * twist),
    d * (-0.09 - 0.29 * wind + 0.3 * wrap - 0.15 * load),
  );
  joint(
    chest,
    w,
    -0.04 + 0.267 * wrap - 0.13 * open,
    d * (0.2 * wind - 0.44 * twist + 0.12 * load),
    d * (0.19 * coil - 0.1 * open),
  );
  joint(neck, w, -0.32 + 0.43 * wrap + 0.13 * coil, d * (0.22 * open - 0.3 * load), 0.09 * d);
  joint(
    head,
    w,
    -0.46 + 0.48 * wrap + 0.15 * coil + 0.18 * load,
    d * (-0.18 + 0.41 * wrap - 0.3 * load),
    d * (0.33 * wind - 0.31 * open + 0.17 * coil),
  );
  for (const side of m.sides) {
    const lead = side.s === d;
    const k = t + (lead ? 0.027 : -0.04);
    const draw = pulse(k, 0.06, 0.28, 0.31, 0.47);
    const flare = pulse(k, 0.31, 0.465, 0.52, 0.68);
    const twist = pulse(k, 0.51, 0.66, 0.68, 0.84);
    // One heel leads the fold. Keep the boots close to the belt
    // through inversion and let the far boot mark the second circle.
    const fold = pulse(k, 0.045, 0.23, 0.286, 0.485);
    const heel = pulse(k, 0.072, 0.268, 0.312, 0.5);
    legs(
      side,
      w,
      0.21 +
        (lead ? 1.76 : 1.54) * fold +
        (lead ? -0.52 : 0.92) * flare +
        (lead ? -0.3 : 1.28) * twist +
        (lead ? 0.76 : -0.38) * load,
      0.39 +
        (lead ? 1.89 : 1.78) * heel +
        (lead ? -0.18 : 0.94) * flare +
        (lead ? 0.02 : 1.53) * twist +
        (lead ? 0.8 : 0.13) * load,
      0.124 + 0.072 * fold + (lead ? 0.163 : 0.34) * flare + 0.09 * load,
      0.64 - 0.14 * heel - 0.18 * twist,
    );
    if (lead)
      armPose(
        side,
        w,
        0.28 + 0.6 * draw - 0.7 * flare + 0.17 * twist + 1.61 * load,
        0.94 - 0.22 * draw + 0.64 * flare - 0.31 * twist,
        0.6 + 0.83 * draw - 0.35 * flare + 0.39 * twist,
        -0.06,
        -0.56 * draw + 0.13 * flare,
        0.49 + 0.67 * draw,
        0.16 - 0.32 * load,
        0.1,
      );
    else
      armPose(
        side,
        w,
        -0.54 - 0.2 * draw + 0.91 * flare + 0.97 * twist,
        0.81 - 0.22 * draw + 0.46 * flare - 0.54 * twist,
        0.36 + 0.05 * draw + 0.91 * twist,
        0.04,
        -0.46 * twist,
        0.94 - 0.33 * flare,
        0.12 + 0.19 * twist,
        0.09,
      );
  }
}
export const cyclone = makeSpin(
  rollShape,
  2,
  (t, d) => axis.set(d * (0.145 - 0.28 * t), 0.18 - 0.48 * t, 1).normalize(),
  0.94,
);

// Distinct entries and exits share the calibrated contact pose. The
// tendon sweep starts beside the belt and carves upward on the way out.
// The parry drives the opposite shoulder through the line of the cut.
// Heel recoil follows the hands, with more flight at a high approach speed.
const attack = motionTrack({
  load: [
    [-0.21, 1],
    [-0.123, 0.94],
    [-0.022, 0],
  ],
  shoulder: [
    [0.026, 0],
    [0.137, 1],
    [0.187, 0.93],
    [0.34, 0.39],
  ],
  boot: [
    [0.019, 0],
    [0.147, 1],
    [0.214, 0.86],
    [0.32, 0.23],
  ],
});
const phases = {};

// Local time zero is the hit that already exists in the simulation.
// Give each joint its own anticipation, acceleration and settling time.
// The off hand and rear boot provide counter-motion during the sweep.
function cut(m, a, dt, d, w, backhand) {
  dt -= 0.004;
  const { hips, spine, chest, neck, head } = m.bones;
  const hip = ramp(dt, -0.138, 0.046);
  const ribs = ramp(dt, -0.108, 0.078);
  const shoulder = ramp(dt, -0.092, 0.092);
  const arm = ramp(dt, -0.081, 0.12);
  const wrist = ramp(dt, -0.054, 0.089);
  const extend = pulse(dt, -0.127, 0.014, 0.041, 0.22);
  const carry = ramp(dt, 0.044, 0.215);
  const pitch = pulse(dt, -0.1, 0.087, 0.117, 0.28);
  const recoil = ramp(dt, 0.02, 0.164);
  const dip = a.low ? 0.87 * pulse(dt, -0.128, -0.001, 0.028, 0.193) : 0;
  const accent = backhand ? 1 : 0;
  const reach = pulse(dt, -0.095, 0, 0.02, 0.132);
  const { load, shoulder: through, boot } = attack(dt, phases);
  const sweep = a.zone === 1 || a.zone === 2 ? 1 : 0;
  const parry = a.zone === 3 || a.zone === 4 ? 1 : 0;
  const planted = a.ground ? 1 : 0;
  // In a sharp turn the back heel folds under the belt until the
  // shoulders line up with the cut. Then it opens into the exit.
  const turn = (a.corner || 0) * (1 - ramp(dt, -0.077, 0.012));
  const high = (1 - sweep - parry) * (a.clearance || 0);
  const speed = smooth((a.speed - 4) / 20);
  const sweepIn = sweep * load,
    sweepOut = sweep * through;
  const guard = parry * load,
    whip = parry * through;
  const drive = (0.53 * speed + 0.47 * high) * through;
  // A high crossing cut compresses one leg against the belt while
  // the far leg reaches back. Release the heel after the knee to
  // carry the twist into the aerial instead of hanging from the arms.
  const pass = !a.zone && !a.low && a.locked && a.move === "strike";
  const tuck = pass ? pulse(dt, -0.128, -0.038, 0.023, 0.143) : 0;
  // A horizontal back fills the space under the belt. Fold both
  // heels away, roll the chest and reach down with the near shoulder.
  const overBack = a.prone && a.low ? pulse(dt, -0.09, -0.014, 0.026, 0.138) : 0;
  const fold = pass ? pulse(dt, -0.101, -0.011, 0.048, 0.165) : 0;
  joint(
    hips,
    w,
    0.34 +
      0.37 * pitch +
      0.18 * carry +
      dip * 0.73 -
      overBack * 0.12 -
      0.33 * sweepIn +
      0.18 * guard +
      0.24 * drive -
      0.18 * planted * through,
    d *
      (0.54 -
        0.99 * hip +
        0.26 * carry +
        0.22 * sweepIn -
        0.34 * sweepOut -
        0.31 * guard -
        0.2 * whip -
        0.23 * planted * through),
    d *
      (-0.54 +
        0.95 * hip +
        0.08 * carry +
        0.68 * sweepIn -
        0.71 * sweepOut +
        0.36 * guard +
        0.21 * whip +
        0.19 * accent * through),
  );
  joint(
    spine,
    w,
    -0.085 + 0.29 * pitch - 0.24 * carry + dip * 0.27 - overBack * 0.12 + 0.24 * sweepIn - 0.13 * drive,
    d * (0.37 - 0.71 * ribs + 0.14 * overBack + 0.24 * carry - 0.17 * planted * through - 0.11 * whip),
    d * (0.28 - 0.36 * ribs - 0.21 * carry),
  );
  joint(
    chest,
    w,
    -0.09 + 0.17 * extend,
    d * (0.28 - 0.42 * overBack - 0.54 * shoulder + 0.18 * planted * load - 0.22 * through),
    d * (0.18 + 0.32 * overBack - 0.26 * shoulder + accent * 0.14 * (1 - extend)),
  );
  joint(
    neck,
    w,
    -0.12 - 0.36 * overBack - 0.19 * pitch + 0.14 * carry - 0.14 * drive,
    d * (-0.41 + 0.62 * ramp(dt, -0.145, 0.085)),
    d * (0.14 - 0.23 * hip),
  );
  joint(
    head,
    w,
    0.19 - 0.47 * extend + 0.08 * carry + 0.17 * sweepIn - 0.12 * drive,
    d * (-0.5 + 0.81 * ramp(dt, -0.139, 0.073)),
    d * (0.28 - 0.45 * ribs),
  );
  for (const limb of m.sides) {
    const lead = limb.s === d;
    const kick = ramp(dt, -0.04, 0.145);
    const heel = ramp(dt, 0.001, 0.198);
    const gather = pulse(dt, -0.065, 0.045, 0.066, 0.22);
    const snap = boot * (0.48 * high + 0.29 * speed + 0.39 * sweep + 0.24 * accent);
    legs(
      limb,
      lead ? w : w + turn * w * (1 - w),
      lead
        ? 1.26 -
            1.57 * kick +
            0.23 * carry -
            0.91 * guard +
            0.94 * sweepOut +
            0.16 * whip +
            0.52 * tuck -
            1.17 * overBack
        : -0.21 +
            0.53 * kick +
            0.5 * carry +
            0.92 * guard +
            0.41 * sweepIn +
            snap +
            1.33 * turn -
            0.22 * tuck -
            0.21 * overBack,
      lead
        ? 1.48 - 1.27 * heel + 0.35 * carry - 0.73 * guard + 0.57 * sweepOut + 0.58 * fold + 0.18 * overBack
        : 0.34 + 1.01 * heel + 0.84 * guard + 0.45 * sweepIn + 0.72 * snap + 1.91 * turn + 0.57 * overBack,
      0.19 +
        (lead ? 0.34 : 0.15) * gather +
        0.09 * tuck +
        (lead ? -0.385 : 0.21) * overBack +
        0.18 * recoil +
        0.22 * whip,
      0.51 + (lead ? 0.17 : -0.26) * heel,
      -0.17 + 0.14 * extend,
    );
    if (lead) {
      armPose(
        limb,
        w,
        2.13 -
          1.24 * arm +
          0.18 * accent * (1 - extend) -
          0.48 * carry -
          (a.low ? 0.06 : 0.123) * reach -
          1.43 * sweepIn -
          0.36 * guard +
          0.71 * sweepOut +
          0.33 * planted * through,
        0.87 -
          0.81 * extend +
          0.61 * carry +
          0.36 * sweepIn +
          0.13 * guard -
          0.095 * sweepOut -
          0.24 * planted * through,
        0.97 - 0.7 * extend - 0.14 * recoil - (a.low ? 0.15 : 0) * reach + 0.33 * whip,
        0.52 -
          1.07 * arm +
          0.42 * carry +
          (a.low ? -0.09 : 0.328) * extend -
          0.41 * sweepOut -
          0.27 * planted * through,
        -0.46 + 0.49 * arm,
        0.8 - 0.88 * extend + 0.21 * recoil - 0.37 * sweepOut + 0.14 * whip,
        -0.44 + 0.84 * ramp(dt, -0.088, 0.008) + 0.1 * wrist - 0.45 * recoil - 0.18 * sweepOut + 0.19 * drive,
        0.11 - 0.16 * wrist,
      );
    } else {
      // Draw the spare blade back as the cutting shoulder crosses a
      // fallen neck. Keep both hands forward for a paired stroke.
      const trail = a.drive && !a.paired ? overBack : 0;
      armPose(
        limb,
        w,
        0.75 -
          1.69 * shoulder -
          0.41 * trail +
          0.28 * carry -
          0.61 * guard +
          0.54 * sweepIn +
          0.52 * planted * through +
          0.34 * whip,
        0.69 + 0.62 * shoulder - 0.47 * carry + 0.48 * guard + 0.31 * drive - 0.41 * sweepOut,
        1.31 - 0.73 * extend - 0.48 * carry,
        -0.12 + 0.24 * hip,
        -0.48 + 0.59 * ribs,
        1.18 - 0.41 * ribs,
        0.04 + 0.27 * hip,
        0.06,
      );
      if (a.paired) {
        const wide = sweep + parry;
        const fold = pulse(dt, -0.11 - 0.033 * wide, -0.008 - 0.01 * wide, 0.022, 0.186);
        const slash = ramp(dt, -0.083, 0.105);
        const spread = ramp(dt, 0.01, 0.1);
        armPose(
          limb,
          w * fold,
          2.17 - 1.37 * slash - 0.94 * (1 - ramp(dt, -0.103 - 0.025 * wide, -0.024 - 0.004 * wide)),
          0.82 - 0.73 * extend + 0.47 * spread,
          1.12 - 0.57 * extend,
          -0.2 - 1.05 * slash + 0.48 * spread,
          -0.56 + 0.4 * slash,
          0.83 - 0.67 * extend,
          -0.4 + 0.72 * ramp(dt, -0.074 - 0.015 * wide, 0.018 + 0.003 * wide),
          0.12,
        );
      }
    }
  }
}
function play(m, a, turn, air) {
  if (!a) return 0;
  const t = a.age / a.duration,
    d = a.dir;
  const weight = strokeWeight(a);
  // Footwork owns a grounded lunge. Applying the aerial swing too
  // would reverse the shoulder on the first running step. Give the
  // stroke back to flight as the boots leave a roof mid-cut.
  const w = freeCut(a) ? weight * smooth(air) : weight;
  if (!w) return weight;
  if (a.flying) flyingCut(m, a, w);
  else if (a.move === "vault") vault(m, t, d, w, turn);
  else if (a.move === "cyclone") {
    cyclone(m, t, d, w, turn);
    const time = a.age - a.duration;
    if (time > -0.171) cut(m, a, time, d, w * ramp(time, -0.171, -0.043), false);
  } else {
    const interval = firstContact(a);
    const dt = a.age - interval;
    const reverse = a.double ? ramp(dt, 0.104, interval * 2 - 0.116) : 0;
    // Get the ribs around before the hand. Leave the blade clock
    // and the moment of contact unchanged.
    const lead = aerialCut(a) ? dt * (1 - 0.27 * pulse(dt, -0.133, -0.068, 0.016, 0.134)) : dt;
    const stroke = a.drive ? w * ramp(dt, -0.231, -0.119) : w;
    if (reverse < 1 && stroke) cut(m, a, lead, d, stroke, false);
    if (a.form && stroke) drawStrike(m, a, dt, d, stroke);
    if (reverse > 0) cut(m, a, dt - interval * 2, -d, w * reverse, true);
  }
  return weight;
}
// Gather on the descent into a cut. Clear the far cable with
// the short blade, lead with the hip and uncoil into the existing IK
// contact. The departing foot trails the blade through recovery.
function divingSlash(m, f) {
  const a = f.action;
  const timed = a?.diving || a?.form === "dive";
  const weight = timed ? strokeWeight(a) : 0;
  const time = timed ? a.age - a.duration : 0;
  const lift = a?.drive?.overhead ? 0.18 : 0;
  const draw = timed ? (1 - ramp(time, -0.131, -0.019)) * ramp(a.age, lift, lift + 0.073) : 0;
  const gather = Math.max(draw, (f.raisedBlade || 0) * (timed ? 1 - ramp(time, -0.131, -0.019) : 1));
  const exit = a?.drive?.overhead ? 0 : weight * pulse(time, 0.022, 0.123, 0.154, 0.326);
  const w = Math.max(gather, exit);
  if (w < 0.001) return;
  const side = timed ? a.dir : f.raisedSide;
  const { hips, spine, chest, neck } = m.bones;
  joint(hips, w * 0.77, 1.04 + 0.25 * exit, side * (0.46 - 1.07 * exit), side * (-0.44 + 0.86 * exit));
  joint(spine, w * 0.64, -0.22 + 0.42 * exit, side * (0.38 - 0.6 * exit));
  joint(chest, w * 0.83, -0.16, side * (0.41 - 0.86 * exit), -side * 0.18);
  joint(neck, w * 0.74, -0.46, -side * (0.58 - 1.03 * exit));
  for (const limb of m.sides) {
    if (limb.s === side) {
      armPose(
        limb,
        w * 0.88,
        2.58 - 2.68 * exit,
        0.55 + 0.32 * exit,
        1.03 - 0.74 * exit,
        -0.37 + 0.94 * exit,
        0.21,
        -0.38,
        -0.15,
        0.22,
      );
      legs(limb, w * 0.8, -0.29 + 1.13 * exit, 0.47 + 0.92 * exit, 0.24, 0.55);
    } else {
      armPose(limb, w * 0.81, -0.48 + 1.34 * exit, 1.12, 0.4, -0.36, 0.09, 0.33, 0.09, -0.14);
      legs(limb, w * 0.9, 1.14 - 1.4 * exit, 1.89 - 1.58 * exit, 0.42, 0.27);
    }
  }
}

export function choreograph(m, p, turn) {
  const f = p.flightState;
  if (!f) return 0;
  const out = Math.max(play(m, f.outgoing, turn, f.weight), followThrough(m, f, f.outgoing, turn));
  const action = Math.max(play(m, f.action, turn, f.weight), followThrough(m, f, f.action, turn));
  if (f.raisedBlade > 0.001 || f.action?.diving || f.action?.form === "dive") divingSlash(m, f);
  if (f.action?.drive?.overhead) divingStrike(m, f, turn, action);
  else committedPose(m, f.action, turn, action);
  return out * (1 - action) + action;
}

export function dive(m, a, w) {
  if (a?.slope && w) {
    // On a steep collar, pitch from the belt early enough to
    // leave the wrist free for the downward stroke.
    const drive = aerialCut(a);
    const over = pulse(strokeTime(a), drive ? -0.158 : -0.128, drive ? -0.07 : -0.026, 0.071, 0.281);
    const loaded = drive ? w * (2 - w) : w;
    m.bones.hips.quaternion.premultiply(diveTurn.setFromAxisAngle(pitchAxis, 0.94 * a.slope * over * loaded));
  }
  if (!w || !a?.low) return 0;
  const above = a.move === "crosscut";
  const time = strokeTime(a);
  const dip = w * pulse(time, -0.198, -0.009, 0.048, 0.231);
  m.bones.hips.quaternion.premultiply(diveTurn.setFromAxisAngle(pitchAxis, (above ? 0.36 : 0.02) * dip));
  // A crouching target can sink beneath the first pass before the
  // returning cut. Follow the level with a short delay outside the
  // contact window but register the cut at the exact nape height.
  const level = lerp(a.height, a.level ?? a.height, smooth((Math.abs(time) - 0.035) / 0.065));
  if (above) return dip * (0.59 + 0.235 * smooth((-level - 0.74) / 0.71));
  if (a.prone) return 0.26 * dip;
  const drop = 0.13 + 0.125 * smooth((-a.height - 0.51) / 0.22);
  return dip * (drop + (a.pawDrop || 0));
}

// Register the middle of the visible sweep with the same target plane
// as the controller. Guide the shoulder through a moving point, never
// stretch an arm or freeze a hand on a moving creature.
const marker = new V(),
  goal = new V(),
  shoulder = new V(),
  direction = new V();
const inverse = new Quaternion(),
  arc = new Quaternion(),
  parent = new Quaternion(),
  up = new V(0, 1, 0);
export function matchContact(m, p) {
  const a = p.flightState?.action;
  if (!a?.locked || a.move === "vault" || a.cancel != null) return;
  // In a double pass the belt itself crosses the cut at speed.
  // Let the edge trail the hips a little longer and carry less
  // independent arm speed in the same direction at the hit.
  const single = a.prone || (a.collar && !a.paired);
  const leadTime = a.double ? 0.01 : single ? 0 : 0.004;
  const dt = strokeTime(a) - leadTime;
  // Pass over the shoulder with the belt held back. The point reaches
  // down first. Bring the hips through as the edges meet the nape.
  if (aerialCut(a) || (a.drive && !a.zone && !a.low)) {
    const t = strokeTime(a);
    const hover = pulse(t, -0.158, -0.081, -0.06, 0.051) * (a.crowd || a.wide ? 1 : 0.46);
    const tuck = a.drive ? pulse(t, -0.155, -0.073, -0.032, 0) : 0;
    const rise = smooth(((a.slope || 0) - 0.2) / 0.4) * pulse(t, 0, 0.06, 0.11, 0.22);
    goal
      .set(0, 0.136 * hover + 0.08 * rise + 0.067 * tuck, -0.215 * hover - 0.195 * tuck)
      .applyAxisAngle(up, p.yaw - a.heading);
    m.bones.hips.position.addScaledVector(goal, 1 / m.root.scale.y);
  }
  // Give the return wrist another frame to meet the incoming shoulder
  // on a high double cut. Both peak times stay on the strike clock.
  const w = pulse(dt, a.double && !a.low ? -0.09 : -0.079, -0.008, 0.01, 0.085);
  if (!w) return;
  const back = a.double && a.age > a.duration * 0.5;
  const d = a.dir * (back ? -1 : 1);
  traceBlade(m, p, a, d, dt, w, false, leadTime);
  if (a.paired) traceBlade(m, p, a, -d, dt, w, true, leadTime);
}
function traceBlade(m, p, a, d, dt, w, trailing, leadTime) {
  const side = m.sides[d === 1 ? 1 : 0],
    { arm } = side;
  const crawler = a.low && a.move === "crosscut";
  const rate = a.double ? 12 : 19;
  const advance = sin(dt * rate);
  // The hand target leads the blade by four milliseconds. Pivot the new
  // tangent about the calibrated contact, keeping the trailing wrist below it.
  const drop = bladeDrop(a.form, a.low);
  const lead = a.form ? sin(leadTime * rate) : 0;
  const descent = drop * (advance + lead) - lead * (a.low ? 0.4 : 0.93);
  const depth = crawler ? 0.51 : a.move === "crosscut" ? 0.97 : (1.04 + a.reach) * Math.cos(a.slope || 0);
  goal
    .set(-d * advance * 0.88, a.height - descent, depth - 0.53 * advance * advance)
    .applyAxisAngle(up, pi - a.heading)
    .add(p.pos);
  if (a.collar) goal.addScaledVector(a.collar, a.paired ? 0.65 : 1);
  // Run the off blade below the first so its edge misses the leading wrist.
  if (trailing) goal.y -= 0.166;
  arm.getWorldPosition(shoulder);
  propPoint(
    side,
    marker,
    crawler ? 0.85 : a.low ? (a.prone ? 0.87 : 0.81) : (trailing ? 0.475 : 0.455) + a.reach,
  );
  direction.subVectors(marker, shoulder).normalize();
  arc.setFromUnitVectors(direction, goal.sub(shoulder).normalize());
  // No singular flip if an obstacle has forced the pass off its course.
  const angle = 2 * Math.acos(Math.min(1, Math.abs(arc.w)));
  arm.parent.getWorldQuaternion(parent);
  inverse.copy(parent).invert().multiply(arc).multiply(parent).multiply(arm.quaternion);
  // Decelerate into the limit rather than stopping the correction
  // on a single frame as the blade crosses the contact plane.
  // Reaching across an inverted shoulder needs a little more rotation
  // when the collar ducks under the wrist. Keep the arm length fixed.
  // The lower blade also has to reach across a closing guard, even
  // when the forearm turns edge-on during a short return.
  const range = a.drive?.overhead || (trailing && a.drive?.guardArc != null) ? 0.49 : 0.27;
  const correction = angle > 0.29 ? 0.29 + range * Math.tanh((angle - 0.29) / range) : angle;
  arm.quaternion.slerp(inverse, (w * correction) / Math.max(1e-5, angle));
}
