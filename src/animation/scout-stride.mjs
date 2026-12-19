// Pick up and brake with a change of support. Distance is integrated on
// the game clock, so a skipped render still gets the same toe placement.
import { smooth, lerp, decay, pi } from "../shared.mjs";
import { motionTrack } from "./tracks.mjs";
import { armPose, joint } from "./articulation.mjs";
import { setAnkle } from "./acrobatics.mjs";
import { groundHeight } from "./terrain.mjs";
import { rollOverToe } from "./scout-sole.mjs";

const push = motionTrack({
  sink: [
    [0, 0],
    [0.116, 0.864],
    [0.17, 0.474],
    [0.234, 0],
  ],
  twist: [
    [0, 0],
    [0.105, 0.94],
    [0.16, 0.51],
    [0.245, 0],
  ],
  arm: [
    [0, 0],
    [0.111, 0.569],
    [0.136, 0.656],
    [0.178, 0.305],
    [0.244, 0],
  ],
  foot: [
    [0, 0],
    [0.032, 1],
    [0.081, 1],
    [0.151, 0],
  ],
});
const check = motionTrack({
  sink: [
    [0, 0],
    [0.095, 0.76],
    [0.164, 1],
    [0.257, 0.51],
    [0.36, 0.27],
    [0.465, 0],
  ],
  twist: [
    [0, 0],
    [0.085, 0.64],
    [0.192, 1],
    [0.295, -0.27],
    [0.414, -0.43],
    [0.51, 0],
  ],
  arm: [
    [0, 0],
    [0.139, 1],
    [0.25, 0.79],
    [0.37, 0.38],
    [0.518, 0],
  ],
  foot: [
    [0, 0],
    [0.087, 0.92],
    [0.117, 1],
    [0.309, 1],
    [0.466, 0],
  ],
});
const pose = {};
export function paceChange(f, p, dt) {
  const speed = Math.hypot(p.vel.x, p.vel.z);
  const stride =
    !f.cutback &&
    p.ground &&
    !p.pass &&
    !p.stun &&
    !p.skate &&
    !p.land &&
    !p.swing &&
    !p.kick &&
    f.weight < 0.26 &&
    !f.action;
  let cue = f.paceChange;
  if (!cue && stride) {
    const start = !f.cadence && f.strideSpeed < 0.23 && f.run < 0.041 && speed > 0.52;
    // A fast cut across the street also loses forward speed.
    // Plant for a stop only if the heading held through the loss.
    const path = f.wind[0];
    const cross = Math.abs(path.x * p.vel.z - path.z * p.vel.x);
    const stop =
      !f.cadence &&
      f.strideSpeed > 7.33 &&
      f.run > 0.8 &&
      speed < f.strideSpeed - 0.43 &&
      cross < 0.018 * speed * Math.hypot(path.x, path.z);
    if (start || stop) {
      if (start) {
        // Start on the leg that opens into the new lane. Both boots
        // were already on the floor so this won't swap a moving foot.
        f.gait = Math.round(f.gait / pi) * pi;
        if (f.setoff && Math.cos(f.gait) * f.setoff.side < 0) f.gait += pi;
      }
      const front = start ? Math.cos(f.gait) : -Math.cos(f.gait - 1.32);
      cue = f.paceChange = { age: 0, side: front > 0 ? 1 : -1, start, travel: 0, weight: 1 };
      if (start) {
        // Put the first toe farther uphill when the rising roof would
        // leave the heel out of reach. Commit before the foot takes load.
        const step = 0.344 / speed;
        const rise = groundHeight(f.footing, p.vel.x * step, p.vel.z * step);
        cue.plant = 0.344 + 0.099 * smooth(rise / 0.2);
        cue.opening = !!f.setoff;
      }
    }
  }
  if (!cue) return;
  cue.age += dt;
  if (cue.age > (cue.start ? 0.25 : 0.52)) {
    f.paceChange = null;
    return;
  }
  const active = stride && (cue.start ? speed >= 0.52 : speed < f.strideSpeed + 0.023);
  // A cut or jump can interrupt a backswing in mid-stride.
  // Ease off with zero initial slope to preserve the blade velocity.
  if ((!active || (cue.opening && f.setoff?.cancel && f.lane == null)) && cue.cancel == null)
    cue.cancel = cue.age;
  if (cue.cancel != null) cue.weight = 1 - smooth((cue.age - cue.cancel) / 0.123);
  // The first tick of a jet can move the root three times farther
  // than a running step. Let the releasing knee complete its old arc.
  cue.travel += Math.min(speed, 10.3) * dt;
  // Keep the pelvis over the loaded leg until the free one has landed.
  const sample =
    cue.opening && cue.cancel ? cue.cancel + 0.021 * (1 - Math.exp((cue.cancel - cue.age) / 0.021)) : cue.age;
  const { sink, twist, arm, foot } = (cue.start ? push : check)(sample, pose);
  cue.edge = lerp(cue.edge || 0, f.edgeLoad, decay(24, dt));
  const w = cue.weight * (1 - 0.91 * cue.edge);
  cue.sink = sink * w;
  cue.twist = twist * w;
  cue.arm = arm * w;
  cue.foot = foot * w;
}

// Trail both points clear of the cases. The arms rise off the
// shoulder as the torso folds forward. Let each elbow yield a little
// on touchdown, then follow the opposite knee on the way out.
export function trailSwords(m, f, pace, push) {
  // Bring the points closer to the line of travel at speed. On the
  // braking step let the wrists drift out as the chest comes back up.
  const tuck = smooth(push / 0.73) * (1 - (f.facade?.blend || 0));
  const fan = tuck * (1 - (f.narrow || 0));
  const walking = f.cadence ? f.cadence.weight * f.cadence.walk : 0;
  const step = 2 * f.gait - 0.24;
  const lift = Math.sin(step);
  const settle = Math.cos(step);
  const drive = Math.cos(f.gait - 0.29);
  const lag = Math.cos(f.gait - 0.69);
  for (const b of m.sides) {
    const travel = b.s * drive;
    const swing = b.s * lag;
    // Stagger the two grips slightly. Let the wrists absorb the
    // vertical bounce as the elbows follow the opposite knees.
    const raise =
      -0.987 + 0.621 * push + (0.077 - 0.029 * tuck) * travel + 0.014 * lift - (0.028 + 0.036 * b.s) * tuck;
    const open = 0.597 - (0.103 - 0.015 * b.s) * tuck + 0.023 * fan + (0.033 - 0.019 * tuck) * swing;
    const bend = 0.291 - 0.019 * tuck - (0.12 - 0.054 * tuck) * swing + 0.026 * lift;
    // Keep both points visible outside the hoses head-on, with the
    // hands behind the belt and the long edge nearly level in profile.
    const wrist =
      0.247 -
      0.08 * travel +
      tuck * (0.358 - 0.042 * travel) -
      fan * (0.215 + 0.04 * travel - 0.017 * settle);
    const cant = 0.114 + 0.045 * fan + tuck * (-0.19 - 0.045 * travel - 0.048 * b.s + 0.033 * settle);
    armPose(
      b,
      pace,
      raise + walking * (0.26 + 0.214 * travel),
      open,
      bend + 0.125 * walking,
      0.075,
      -0.189,
      1.26 + 0.155 * tuck,
      wrist + 0.15 * walking * travel,
      cant + 0.13 * walking * swing,
    );
  }
}

export function loadStride(m, f) {
  const cue = f?.paceChange;
  if (!cue) return;
  const { hips, spine, chest, neck, head } = m.bones;
  const { age: t, start, sink, twist, side: s, arm: w } = cue;
  const straighten = smooth((t - 0.119) / 0.15);
  hips.position.x += s * sink * (start ? -0.046 : 0.067);
  hips.position.y -= sink * (start ? 0.062 : 0.172);
  hips.position.z += sink * (start ? 0.049 : 0.038 - 0.1 * straighten);
  joint(hips, sink, start ? 0.789 : 0.24 - 0.31 * straighten, -0.27 * s * twist, -0.083 * s * twist);
  joint(spine, sink, start ? 0.214 : 0.22 - 0.14 * straighten, 0.26 * s * twist, 0.096 * s * twist);
  joint(chest, sink, start ? 0.155 : 0.141 - 0.16 * straighten, 0.27 * s * twist, -0.04 * s * twist);
  joint(neck, sink, start ? -0.53 : -0.19 + 0.14 * straighten, -0.123 * s * twist);
  joint(head, sink, start ? -0.463 : -0.18 + 0.11 * straighten, -0.101 * s * twist);
  for (const b of m.sides) {
    if (start) {
      const near = b.s * s;
      armPose(
        b,
        w,
        -0.515 - 0.07 * near,
        0.51 + 0.08 * near,
        0.26 - 0.08 * near,
        0.096,
        -0.11,
        1.27,
        0.24,
        0.09,
      );
      // Fold the inside elbow during a standing turn. Keep the point
      // below the glove until the shoulder has passed the belt.
      const turn = f.setoff;
      if (turn && b.s * turn.arc < 0) {
        const a = turn.poseTime;
        const w = turn.fade * smooth(Math.abs(turn.arc) / 1.96);
        if (b.s > 0) {
          const tuck = w * smooth(a / 0.056) * (1 - smooth((a - 0.071) / 0.095));
          armPose(b, tuck, -0.54, 0.25, 1.25, 0.11, 0.11, 1.49, 0.01, 0.21);
        } else {
          const tuck = w * smooth(a / 0.074) * (1 - smooth((a - 0.086) / 0.108));
          armPose(b, tuck, -0.68, 0.92, 1.25, 0.31, -0.16, 1.52, 0.56, -0.06);
        }
      }
    } else {
      // The arrest is asymmetric, but whichever foot was planted,
      // let the same hand settle into the standing guard. A mirrored
      // guard here would put a thrust on every other stop.
      const front = b.s === s;
      const drop = smooth((t - 0.115 - (front ? 0.021 : 0)) / 0.24);
      if (front) armPose(b, w * (1 - drop), -0.85, 0.92, 0.57, 0.21, -0.19, 1.42, 0.12);
      else armPose(b, w * (1 - drop), -0.87, 0.64, 0.28, 0.12, -0.18, 1.22, 0.27);
    }
  }
}

const boot = {};
export function finishStride(m, b, f, stance, yaw) {
  const cue = f.paceChange;
  if (!cue || cue.foot < 0.001 || cue.opening) return;
  const { start, age: t, side, travel } = cue;
  const front = b.s === side;
  const w = stance * cue.foot;

  let curl = 0;
  if (front && start) {
    const raised = smooth(t / 0.036) * (1 - smooth((t - 0.033) / 0.049));
    const press = smooth((travel - 0.47) / 0.28);
    boot.z = (cue.plant * smooth(t / 0.071) - Math.min(0.915, travel)) / m.root.scale.y;
    boot.y = 0.129 + 0.084 * raised + 0.081 * press;
    boot.pitch = -0.09 * raised + 0.51 * press;
    curl = 0.31 * press;
    rollOverToe(boot, curl, 1);
  } else if (front) {
    const recover = smooth((t - 0.248) / 0.152);
    boot.z = lerp(Math.max(0.15, Math.min(0.434, 0.903 - travel)), 0.013, recover) / m.root.scale.y;
    boot.y = 0.129 + 0.07 * (1 - smooth(t / 0.105)) + 0.085 * 4 * recover * (1 - recover);
    boot.pitch = -0.23 * (1 - smooth((t - 0.082) / 0.07)) + 0.14 * 4 * recover * (1 - recover);
  } else {
    const swing = start ? smooth((t - 0.077) / 0.067) : smooth((t - 0.122) / 0.134);
    curl = 0.32 * smooth((t - 0.026) / 0.06) * (1 - swing);
    boot.z = lerp(-Math.min(travel, 0.587) / m.root.scale.y, start ? -0.34 : -0.04, swing);
    boot.y = 0.129 + (start ? 0.36 * swing : 0.105 * 4 * swing * (1 - swing));
    boot.pitch = 1.63 * curl + (start ? 1.08 * swing : 0.42 * 4 * swing * (1 - swing));
    rollOverToe(boot, curl, 1 - swing);
  }
  b.toeFlex = lerp(b.toeFlex, curl, w);
  if (b.forefoot) b.forefoot.rotation.x = -b.toeFlex;
  setAnkle(m, b, w, front ? 0.18 : 0.137, boot.y, boot.z, 0.21, yaw, boot.pitch, 0.114);
}
