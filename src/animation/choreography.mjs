import { followThrough } from "./airborne.mjs";
import { V, lerp, smooth } from "../shared.mjs";
import { armPose, joint, legs, makeSpin, propPoint } from "./articulation.mjs";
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
  const wrap = pulse(t, 0.07, 0.27, 0.32, 0.49);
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
    -0.17 + 0.39 * wrap + 0.25 * coil - 0.11 * open,
    d * (0.22 - 0.67 * twist),
    d * (-0.09 - 0.29 * wind + 0.3 * wrap - 0.15 * load),
  );
  joint(
    chest,
    w,
    -0.04 + 0.15 * wrap - 0.13 * open,
    d * (0.2 * wind - 0.44 * twist + 0.12 * load),
    d * (0.19 * coil - 0.1 * open),
  );
  joint(neck, w, -0.32 + 0.29 * wrap + 0.13 * coil, d * (0.22 * open - 0.3 * load), 0.09 * d);
  joint(
    head,
    w,
    -0.46 + 0.39 * wrap + 0.15 * coil + 0.18 * load,
    d * (-0.18 + 0.41 * wrap - 0.3 * load),
    d * (0.33 * wind - 0.31 * open + 0.17 * coil),
  );
  for (const side of m.sides) {
    const lead = side.s === d;
    const k = t + (lead ? 0.027 : -0.04);
    const draw = pulse(k, 0.06, 0.28, 0.31, 0.47);
    const flare = pulse(k, 0.31, 0.465, 0.52, 0.68);
    const twist = pulse(k, 0.51, 0.66, 0.68, 0.84);
    const lift = lead ? draw : twist;
    const trail = lead ? twist : draw;
    legs(
      side,
      w,
      0.21 + 1.06 * lift - 0.36 * trail + (lead ? -0.5 : 0.74) * flare + (lead ? 0.76 : -0.38) * load,
      0.39 + 1.18 * lift - 0.16 * trail + (lead ? -0.23 : 0.6) * flare + (lead ? 0.8 : 0.13) * load,
      0.14 + (lead ? 0.17 : 0.49) * flare + 0.09 * load,
      0.58 + 0.1 * trail - 0.21 * lift,
    );
    if (lead)
      armPose(
        side,
        w,
        0.28 + 0.6 * draw - 0.7 * flare + 0.17 * twist + 1.61 * load,
        0.94 - 0.66 * draw + 0.64 * flare - 0.31 * twist,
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
        0.81 - 0.48 * draw + 0.46 * flare - 0.54 * twist,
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
  joint(
    hips,
    w,
    0.34 + 0.37 * pitch + 0.18 * carry + dip * 0.73,
    d * (0.54 - 0.99 * hip + 0.26 * carry),
    d * (-0.54 + 0.95 * hip + 0.08 * carry),
  );
  joint(
    spine,
    w,
    -0.085 + 0.29 * pitch - 0.24 * carry + dip * 0.27,
    d * (0.37 - 0.71 * ribs + 0.24 * carry),
    d * (0.28 - 0.36 * ribs - 0.21 * carry),
  );
  joint(
    chest,
    w,
    -0.09 + 0.17 * extend,
    d * (0.28 - 0.54 * shoulder),
    d * (0.18 - 0.26 * shoulder + accent * 0.14 * (1 - extend)),
  );
  joint(
    neck,
    w,
    -0.12 - 0.19 * pitch + 0.14 * carry,
    d * (-0.41 + 0.62 * ramp(dt, -0.145, 0.085)),
    d * (0.14 - 0.23 * hip),
  );
  joint(
    head,
    w,
    0.19 - 0.47 * extend + 0.08 * carry,
    d * (-0.5 + 0.81 * ramp(dt, -0.139, 0.073)),
    d * (0.28 - 0.45 * ribs),
  );
  for (const limb of m.sides) {
    const lead = limb.s === d;
    const kick = ramp(dt, -0.04, 0.145);
    const heel = ramp(dt, 0.001, 0.198);
    const gather = pulse(dt, -0.065, 0.045, 0.066, 0.22);
    legs(
      limb,
      w,
      lead ? 1.26 - 1.57 * kick + 0.23 * carry : -0.21 + 0.53 * kick + 0.5 * carry,
      lead ? 1.48 - 1.27 * heel + 0.35 * carry : 0.34 + 1.01 * heel,
      0.19 + (lead ? 0.34 : 0.15) * gather + 0.18 * recoil,
      0.51 + (lead ? 0.17 : -0.26) * heel,
      -0.17 + 0.14 * extend,
    );
    if (lead) {
      armPose(
        limb,
        w,
        2.13 - 1.24 * arm + 0.18 * accent * (1 - extend) - 0.48 * carry - (a.low ? 0.06 : 0.123) * reach,
        0.87 - 0.81 * extend + 0.61 * carry,
        0.97 - 0.7 * extend - 0.14 * recoil - (a.low ? 0.15 : 0) * reach,
        0.52 - 1.07 * arm + 0.42 * carry + (a.low ? -0.09 : 0.328) * extend,
        -0.46 + 0.49 * arm,
        0.8 - 0.88 * extend + 0.21 * recoil,
        -0.44 + 0.84 * ramp(dt, -0.088, 0.008) + 0.1 * wrist - 0.45 * recoil,
        0.11 - 0.16 * wrist,
      );
    } else {
      armPose(
        limb,
        w,
        0.75 - 1.69 * shoulder + 0.28 * carry,
        0.69 + 0.62 * shoulder - 0.47 * carry,
        1.31 - 0.73 * extend - 0.48 * carry,
        -0.12 + 0.24 * hip,
        -0.48 + 0.59 * ribs,
        1.18 - 0.41 * ribs,
        0.04 + 0.27 * hip,
        0.06,
      );
      if (a.paired) {
        const fold = pulse(dt, -0.11, -0.008, 0.016, 0.158);
        const slash = ramp(dt, -0.083, 0.105);
        const spread = ramp(dt, 0.01, 0.1);
        armPose(
          limb,
          w * fold,
          2.17 - 1.37 * slash - 0.94 * (1 - ramp(dt, -0.103, -0.024)),
          0.82 - 0.73 * extend + 0.47 * spread,
          1.12 - 0.57 * extend,
          -0.2 - 1.05 * slash + 0.48 * spread,
          -0.56 + 0.4 * slash,
          0.83 - 0.67 * extend,
          -0.4 + 0.72 * ramp(dt, -0.074, 0.018),
          0.12,
        );
      }
    }
  }
}
function play(m, a) {
  if (!a) return 0;
  const t = a.age / a.duration,
    d = a.dir;
  const w = strokeWeight(a);
  if (!w) return 0;
  if (a.move === "vault") vault(m, t, d, w);
  else if (a.move === "cyclone") {
    cyclone(m, t, d, w);
    const time = a.age - a.duration;
    if (time > -0.171) cut(m, a, time, d, w * ramp(time, -0.171, -0.043), false);
  } else {
    const interval = firstContact(a);
    const dt = a.age - interval;
    const reverse = a.double ? ramp(dt, 0.104, interval * 2 - 0.116) : 0;
    if (reverse < 1) cut(m, a, dt, d, w, false);
    if (reverse > 0) cut(m, a, dt - interval * 2, -d, w * reverse, true);
  }
  return w;
}
export function choreograph(m, p) {
  const f = p.flightState;
  if (!f) return 0;
  const out = Math.max(play(m, f.outgoing), followThrough(m, f, f.outgoing));
  const action = Math.max(play(m, f.action), followThrough(m, f, f.action));
  return out * (1 - action) + action;
}

export function dive(m, a, w) {
  if (!w || !a?.low) return 0;
  const above = a.move === "crosscut";
  const dip = w * pulse(strokeTime(a), -0.198, -0.009, 0.048, 0.231);
  m.bones.hips.quaternion.premultiply(diveTurn.setFromAxisAngle(pitchAxis, (above ? 0.36 : 0.02) * dip));
  // A crouching target can sink beneath the first pass before the
  // returning cut. Let the hips follow that change of level.
  const drop = above
    ? 0.59 + 0.235 * smooth((-a.height - 0.74) / 0.71)
    : 0.13 + 0.125 * smooth((-a.height - 0.51) / 0.22);
  return drop * dip;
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
  const dt = strokeTime(a) - 0.004;
  const w = pulse(dt, -0.079, -0.008, 0.01, 0.085);
  if (!w) return;
  const back = a.double && a.age > a.duration * 0.5;
  const d = a.dir * (back ? -1 : 1);
  traceBlade(m, p, a, d, dt, w, false);
  if (a.paired) traceBlade(m, p, a, -d, dt, w, true);
}
function traceBlade(m, p, a, d, dt, w, trailing) {
  const side = m.sides[d === 1 ? 1 : 0],
    { arm } = side;
  const crawler = a.low && a.move === "crosscut";
  const advance = sin(dt * 19);
  const depth = crawler ? 0.51 : a.move === "crosscut" ? 0.97 : 1.04 + a.reach;
  goal
    .set(-d * advance * 0.88, a.height - advance * (a.low ? 0.4 : 0.93), depth - 0.53 * advance * advance)
    .applyAxisAngle(up, pi - a.heading)
    .add(p.pos);
  // Run the off blade below the first so its edge misses the leading wrist.
  if (trailing) goal.y -= 0.166;
  arm.getWorldPosition(shoulder);
  propPoint(side, marker, crawler ? 0.85 : a.low ? 0.81 : (trailing ? 0.475 : 0.455) + a.reach);
  direction.subVectors(marker, shoulder).normalize();
  arc.setFromUnitVectors(direction, goal.sub(shoulder).normalize());
  // No singular flip if an obstacle has forced the pass off its course.
  const angle = 2 * Math.acos(Math.min(1, Math.abs(arc.w)));
  arm.parent.getWorldQuaternion(parent);
  inverse.copy(parent).invert().multiply(arc).multiply(parent).multiply(arm.quaternion);
  arm.quaternion.slerp(inverse, w * Math.min(1, 0.56 / Math.max(1e-5, angle)));
}
