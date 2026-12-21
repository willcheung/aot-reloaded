// The harness pulls the pelvis first. The near knee folds into the
// turn, the far boot crosses under it, then the shoulder carries the
// second blade back out into open air. Time here is in seconds.
import { lineTransfer, transferPose, avoidTurn, highCast, rollCatch } from "./scout-transfers.mjs";
import { strideStep, pushOff } from "./scout-step.mjs";
import { swingPose } from "./scout-flow.mjs";
import { advanceRigging } from "./scout-rigging.mjs";
import { Quaternion } from "three";
import { V, clamp, lerp, smooth } from "../shared.mjs";
import { motionTrack } from "./tracks.mjs";
import { armPose, joint, legs } from "./articulation.mjs";

const { sin, abs } = Math;
const forward = new V(0, 0, 1);
const tilt = new Quaternion();
const oblique = new V();
const jump = motionTrack({
  drive: [
    [0, 0],
    [0.17, 1],
    [0.32, 0.91],
    [0.61, -0.64],
    [0.86, -0.23],
    [1.15, 0],
  ],
  lift: [
    [0, 0],
    [0.19, 0.32],
    [0.41, 1],
    [0.54, 0.91],
    [0.8, 0.12],
    [1.06, 0],
  ],
  reach: [
    [0, 0],
    [0.16, 1],
    [0.3, 0.95],
    [0.56, -0.42],
    [0.87, 0],
  ],
});
const reel = motionTrack({
  // The blade clears the body before the second knee folds in.
  stretch: [
    [0, 0],
    [0.3, 1],
    [0.42, 0.88],
    [0.78, 0],
    [1.29, 0.68],
    [1.72, 0.18],
  ],
  gather: [
    [0, 0],
    [0.39, 0],
    [0.77, 1],
    [0.94, 0.88],
    [1.37, 0],
    [1.83, 0.43],
  ],
  swing: [
    [0, 0],
    [0.31, -0.48],
    [0.79, 1],
    [1.02, 0.78],
    [1.53, -0.46],
    [1.85, -0.14],
  ],
  sweep: [
    [0, 0],
    [0.32, 0.48],
    [0.56, 1],
    [0.93, -0.43],
    [1.21, -0.16],
    [1.59, 0.29],
    [1.87, 0],
  ],
});
// When travelling on a long roof line the silhouette keeps changing
// after the first catch. Lower the free boot, then lengthen the arc
// into the next corner without repeating the initial launch.
const coast = motionTrack(
  {
    stretch: [
      [0, 0.18],
      [0.61, 0.54],
      [1.34, 0.06],
      [1.79, 0.18],
    ],
    gather: [
      [0, 0.43],
      [0.76, 0.07],
      [1.41, 0.61],
      [1.79, 0.43],
    ],
    swing: [
      [0, -0.14],
      [0.47, 0.27],
      [0.93, 0.48],
      [1.55, -0.25],
      [1.79, -0.14],
    ],
    sweep: [
      [0, 0],
      [0.33, -0.23],
      [0.95, 0.43],
      [1.79, 0],
    ],
  },
  { loop: true },
);
const dodge = motionTrack({
  tip: [
    [0, 0],
    [0.065, 0.12],
    [0.2, 1],
    [0.256, 0.94],
    [0.515, -0.07],
    [0.64, 0],
  ],
  fold: [
    [0, 0],
    [0.138, 1],
    [0.214, 0.92],
    [0.39, 0.14],
    [0.5, 0],
  ],
  extend: [
    [0, 0],
    [0.175, 0],
    [0.316, 1],
    [0.548, 0],
  ],
});
const leap = {},
  line = {},
  avoid = {};

// A release, a second grapple or a jet tap can arrive on any tick. Let
// the old motion run out instead of jumping to the next track's first key.
export function aerialBeats(f, p, dt, district) {
  if (p.ignition > (f.ignition || 0)) {
    f.jumpSide = f.age > 2 * dt ? -f.jumpSide : Math.cos(f.gait + 0.86) > 0 ? 1 : -1;
    f.jumpAge = 0;
  }
  f.ignition = p.ignition;
  if (p.dash && !f.dashing) {
    const launch = p.thrust?.exit ?? p.vel;
    const across = launch.x * Math.cos(f.yaw) + launch.z * Math.sin(f.yaw);
    f.evadeSide = abs(across) > 4 ? Math.sign(across) : Math.sign(f.bank) || p.dir;
    f.lateral = smooth(abs(across) / 23);
    f.rollPitch = f.assisted ? -0.28 * smooth(launch.y / 9) : 0;
    f.evadeAge = 0;
  }
  strideStep(f, p, dt, district);
  avoidTurn(f, p, district);
  f.dashing = !!p.dash;
  f.jumpAge += dt;
  f.evadeAge += dt;
  jump(f.jumpAge, leap);
  lineTransfer(f, p, dt);
  advanceRigging(f, p, dt);
  f.reelAge = f.lineAge || f.reelAge + dt;
  if (f.reelAge > 1.87) coast(f.reelAge - 1.87, line);
  else reel(f.reelAge, line);
  const follow = 1 - Math.exp(-dt * 27);
  const s = f.jumpSide;
  f.drive = lerp(f.drive, leap.drive * s, follow);
  f.arc = lerp(f.arc, leap.lift, follow);
  f.punch = lerp(f.punch, leap.reach * s, follow);
  f.reelStretch = lerp(f.reelStretch, line.stretch, follow);
  f.reelGather = lerp(f.reelGather, line.gather, follow);
  f.reelSwing = lerp(f.reelSwing, line.swing, follow);
  f.reelSweep = lerp(f.reelSweep, line.sweep, follow);
}

export function flight(m, t, f, w, turnBody) {
  const transit = f.travel?.weight || 0;
  // Both airborne shapes share the same base. Leave a single share
  // of the planted stance when skimming a roof with the lines out.
  if (transit < 1) freeFlight(m, t, f, (w * (1 - transit)) / (1 - w * transit));
  if (transit) swingPose(m, f, w * transit);
  highCast(m, f, w);
  rollCatch(m, f, w);
  if (f.rollAngle) {
    const axis = f.pike
      ? oblique.set(0.989 * f.evadeSide, 0.04, 0.143).normalize()
      : f.rollPitch
        ? oblique.set(0, f.rollPitch, 1).normalize()
        : forward;
    turnBody.setFromAxisAngle(axis, f.rollAngle);
  }
}
function freeFlight(m, t, f, w) {
  const { hips, spine, chest, neck, head } = m.bones;
  const { pull, foot, reach, lift, rush, burst, brace, look } = f;
  const bank = f.bank + 0.26 * f.bankLoad;
  const turn = f.bank - f.counter;
  const drag = f.shoulderLoad - f.bankLoad;
  const wave = 0.46 * sin(4.5 * t) + 0.22 * sin(7.32 * t);
  const { gather: set, lineLoad: load, lineBrake: brake } = f;
  const { hang, hangingKnee, incline, sidePull, follow, tension, recoil } = f;
  const lag = sidePull - follow;
  const { coil, trail, torque, unwind } = f;
  const glide = f.stretch * (1 - f.descent);
  const swingOut = torque - unwind;
  const side = reach * pull;
  const windup = f.prep,
    gather = abs(windup);
  const airborne = (1 - pull) * (1 - burst);
  const drive = airborne * f.drive;
  const arc = airborne * f.arc;
  const punch = airborne * f.punch;
  const swing = f.reelSwing * side;
  const tuck = f.reelGather * pull;
  const stretch = f.reelStretch * pull;
  const sweep = f.reelSweep * pull;
  dodge(f.evadeAge, avoid);
  const roll = avoid.tip * f.evadeSide;
  const fold = avoid.fold;
  const fan = avoid.extend;
  // Keep the initial arm drive on a running jump. Only fold back
  // along the slipstream as the horizontal speed builds. The hand
  // already reaching for a cable, roll or dive keeps that trajectory.
  const wind = f.wind?.[1];
  const speed = wind ? Math.hypot(wind.x, wind.z) : 0;
  const narrow = wind
    ? smooth((speed - 8) / 9) * (1 - smooth(Math.max(f.sleeve, pull, burst, gather, fold, fan, f.dive)))
    : 0;
  const stream = narrow * smooth((speed - 13) / 8);
  const run = narrow - stream;
  const pitch = clamp(
    0.36 +
      0.74 * rush -
      0.32 * lift +
      0.19 * burst -
      0.71 * coil +
      0.21 * trail +
      0.22 * glide -
      0.46 * hang -
      0.16 * tension +
      0.27 * recoil -
      0.21 * brace -
      0.14 * load +
      0.22 * stretch -
      0.88 * tuck -
      0.13 * arc -
      0.28 * fold,
    -0.67,
    1.52,
  );
  const lean =
    (0.51 * torque +
      0.33 * swingOut +
      0.5 * bank +
      0.14 * side +
      0.32 * sidePull +
      0.18 * lag -
      0.24 * drive) *
      (1 - gather * 0.72) -
    0.31 * windup;
  joint(
    hips,
    w,
    pitch + gather * (0.37 - pitch) * 0.47,
    (-0.31 * torque -
      0.45 * side -
      0.17 * bank +
      0.095 * wave +
      0.25 * load * side -
      0.41 * drive -
      0.21 * swing +
      0.29 * roll) *
      (1 - gather * 0.74) +
      0.31 * windup,
    lean - 0.3 * swing,
  );
  // Banking about the line of travel keeps a horizontal rider from
  // merely yawing in place. Release a dodge early if a cable takes over.
  const angle =
    0.66 * swing * (1 - gather) + roll * (f.barrel ? 0.14 : 0.41 + 1.29 * f.lateral) * (1 - 0.44 * pull);
  hips.quaternion.premultiply(tilt.setFromAxisAngle(forward, angle * w));
  joint(
    spine,
    w,
    -0.115 +
      0.24 * coil -
      0.07 * glide +
      0.17 * hang +
      0.13 * tension -
      0.12 * recoil +
      0.18 * set +
      0.16 * brace -
      0.1 * lift +
      0.36 * tuck +
      0.18 * arc +
      0.25 * fold,
    0.24 * torque +
      0.23 * side +
      0.19 * bank +
      0.09 * look +
      0.048 * windup +
      0.31 * drive +
      0.13 * swing -
      0.21 * roll,
    -0.19 * bank - 0.12 * side + 0.39 * windup - 0.16 * sidePull + 0.16 * punch,
  );
  joint(
    chest,
    w,
    -0.1 + 0.09 * lift - 0.07 * burst + 0.16 * tuck - 0.11 * stretch + 0.09 * fold,
    0.31 * torque +
      0.16 * swingOut +
      0.23 * side +
      0.15 * sidePull +
      0.18 * lag +
      0.21 * bank +
      0.08 * look +
      0.22 * turn -
      0.12 * drag +
      0.36 * punch +
      0.2 * sweep * reach -
      0.26 * roll,
    -0.19 * unwind - 0.11 * bank - 0.15 * follow - 0.05 * wave - 0.15 * turn + 0.16 * swing,
  );
  joint(
    neck,
    w,
    -0.34 * pitch - 0.18 * lift - 0.14 * incline - 0.18 * tuck - 0.12 * arc,
    0.14 * look + 0.19 * bank - 0.06 * side - 0.16 * punch,
    -0.14 * bank - 0.17 * swing,
  );
  joint(
    head,
    w,
    -0.4 * pitch -
      0.16 * incline +
      0.051 * sin(4.5 * t - 0.54) -
      0.17 * lift +
      0.18 * brace -
      0.21 * tuck +
      0.08 * fold,
    0.53 * look +
      0.27 * swingOut +
      0.15 * sidePull +
      0.34 * bank -
      0.052 * reach -
      0.17 * turn -
      0.15 * punch +
      0.17 * roll,
    -0.21 * bank - 0.21 * torque - 0.24 * swing - 0.31 * roll,
  );

  for (const b of m.sides) {
    const s = b.s;
    const draw = 0.5 + 0.5 * s * foot;
    const heel = 0.5 + 0.5 * s * f.trailingFoot;
    const lead = 0.5 + 0.5 * s * reach;
    const inside = s === f.evadeSide;
    const flutter = 0.52 * sin(t * 4.7 + s * 0.81) + s * 0.54 * f.shoulderLoad;
    const counter = s * (0.23 * turn + 0.18 * drag);
    const unload = f.sleeve - pull,
      wrist = f.glove - f.sleeve;
    const hook = pull * lead,
      flare = pull * (1 - lead);
    // The ankle finishes the previous arc after the knee switches sides.
    const scoop =
      0.65 * coil +
      0.24 * trail +
      0.22 * s * torque +
      draw * (0.41 * hangingKnee + 0.21 * tension) +
      (1 - draw) * (0.38 * hangingKnee - 0.19 * tension);
    const scissor = 0.44 * abs(drive) + 0.78 * s * drive;
    const knee = lerp(
      0.17 + 0.36 * s * f.reach + scissor + 0.77 * arc,
      -0.2 + draw * (1.29 + 0.47 * brace + 0.27 * brake),
      pull,
    );
    const boot = lerp(
      0.56 + 0.36 * s * f.trailingFoot + 0.43 * abs(drive) + 0.5 * arc - 0.32 * s * drive,
      0.33 + heel * (1.12 + 0.33 * brace + 0.16 * load),
      pull,
    );
    const flex =
      knee +
      scoop +
      0.15 * wave * draw +
      0.32 * draw * set -
      0.12 * (1 - draw) * load +
      0.13 * lift +
      0.16 * recoil +
      0.093 * flutter +
      (1.31 - 0.61 * draw) * tuck +
      (0.47 * draw - 0.24) * stretch -
      0.24 * glide +
      (inside ? 1.33 : 0.52) * fold +
      (inside ? -0.29 : 0.99) * fan;
    const bend =
      boot +
      0.47 * trail +
      0.22 * set +
      0.26 * hangingKnee +
      0.14 * tension +
      0.16 * flutter +
      (1.15 - 0.85 * heel) * tuck -
      0.19 * (1 - heel) * stretch +
      (inside ? 0.95 : 0.51) * fold +
      (inside ? -0.43 : 0.76) * fan;
    legs(
      b,
      w,
      clamp(flex, -0.5, 2.11),
      clamp(bend, 0.19, 2.39),
      0.115 +
        0.14 * trail +
        0.1 * glide +
        0.12 * s * follow +
        0.19 * draw +
        0.088 * s * f.counter +
        0.076 * set +
        0.16 * tuck +
        0.12 * arc +
        0.21 * fan,
      0.47 + 0.22 * rush - 0.21 * heel - 0.11 * flutter + 0.09 * wrist - 0.14 * tuck,
      -0.093 - 0.18 * draw - 0.13 * tuck,
    );
    const thrust = 0.5 * abs(punch) - 0.5 * s * punch;
    const far = 1 - lead;
    // Unfold the sword arm as a target enters reach. From here the
    // overhead draw must travel in front of the shoulder, never back
    // around the socket when a dodge overlaps a strike.
    const armTuck = tuck * (1 - gather);
    const ready = Math.max(0, s * windup);
    const raise =
      -0.64 -
      0.17 * rush +
      0.46 * hook * coil -
      0.25 * glide +
      hook *
        (2.36 + 0.56 * incline - 0.26 * tension + 0.27 * recoil - 0.83 * brace - 0.25 * load + 0.44 * brake) +
      0.095 * flutter -
      0.31 * burst +
      counter * far -
      0.23 * flare * load +
      (0.55 * stretch - 1.28 * armTuck) * lead +
      (1.05 * tuck - 0.31 * stretch) * far +
      1.82 * thrust +
      0.46 * arc +
      (inside ? -0.19 : 1.33) * fold +
      (inside ? 1.11 : -0.12) * fan;
    // Open the blades into the airstream for the catch, outside the
    // cable lanes. The near guard lifts, the other sword trails the wrist.
    const flareOut = stretch * (1 - gather) * (1 - fold);
    const fanArm = flareOut * (0.92 - 0.21 * lead);
    const blade = (normal, back, front) => lerp(normal, lerp(back, front, lead), fanArm);
    armPose(
      b,
      w,
      blade(clamp(raise, -1.09 + 1.23 * ready, 2.29), 0.44, 2.13 + 0.46 * incline),
      blade(
        clamp(
          0.72 +
            0.26 * coil +
            0.35 * glide * far +
            0.12 * s * sidePull +
            0.24 * flare * tension +
            0.18 * s * bank -
            0.39 * hook +
            0.3 * flare +
            burst * (0.119 - 0.123 * fold) +
            0.19 * set -
            0.15 * unload +
            (0.62 * far + 0.16 * lead) * sweep +
            0.22 * tuck -
            0.41 * thrust +
            0.54 * arc -
            (0.32 * arc + 0.14 * glide) * run -
            0.31 * fold +
            0.35 * fan,
          0.21,
          1.93,
        ),
        1.83,
        0.88,
      ),
      blade(
        0.46 +
          0.19 * set +
          0.24 * trail +
          hook * (0.22 - 0.17 * incline + 0.27 * tension + 0.76 * brace + 0.25 * load - 0.22 * brake) +
          0.12 * wave +
          0.18 * burst +
          0.42 * unload * lead +
          0.22 * far * brake +
          0.61 * thrust +
          0.42 * fold +
          0.51 * tuck,
        0.22,
        0.19,
      ),
      blade(
        (-0.29 + 0.55 * load) * hook +
          0.26 * s * sidePull * hook +
          0.24 * flare +
          0.12 * bank * s +
          0.24 * sweep -
          0.14 * thrust,
        0.32,
        0.49,
      ),
      blade(-0.49 * hook + 0.21 * flare - 0.33 * thrust - 0.26 * fold, 0.29, -0.61),
      blade(0.81 + 0.37 * hook + 0.11 * flutter + 0.26 * brake + 0.3 * wrist + 0.21 * arc, 1.48, 0.19),
      blade(
        -0.21 +
          0.68 * lead * f.glove +
          0.09 * burst +
          0.13 * counter +
          0.27 * thrust +
          0.21 * sweep -
          0.24 * tuck,
        0.07,
        0.48,
      ),
      blade(0.12 - 0.12 * run, 0.38, -0.08),
    );
    if (stream > 0.001) {
      // The elbow opposite the rising knee draws up beside the ribs.
      // The far edge streams behind the hip, outside the canister.
      const leadArm = s * (0.21 * drive + 0.53 * punch + 0.15 * bank + 0.18);
      const drawBack = smooth(-leadArm / 0.62);
      armPose(
        b,
        0.95 * w * stream,
        -0.94 - 0.21 * leadArm - 0.05 * arc + 0.41 * drawBack,
        0.48 - 0.09 * leadArm + 0.23 * drawBack,
        0.36 - 0.21 * leadArm + 0.07 * arc + 0.16 * drawBack,
        0.19 - 0.1 * leadArm,
        0.13,
        0.92 + 0.18 * leadArm + 0.44 * drawBack,
        0.21 - 0.08 * leadArm - 0.26 * drawBack,
        -0.44 + 0.13 * drawBack,
      );
    }
  }
  pushOff(m, f);
  transferPose(m, f, w, avoid.tip);
}
