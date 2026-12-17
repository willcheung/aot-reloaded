// A line catches the belt first. Watch the target over the lead shoulder,
// keep the other blade wide and let the far boot finish the old arc.
// The controller supplies signed, damped load so swapping sides never
// exchanges the arms or feet in one render.
import { followTime } from "../game/flight.mjs";
import { Quaternion } from "three";
import { V, lerp, pi, smooth } from "../shared.mjs";
import { armPose, joint, legs, makeSpin } from "./articulation.mjs";

export function readyBlade(m, f, air) {
  const pull = f.prep || 0;
  const w = air * Math.abs(pull) * 0.82;
  if (w < 0.001) return;
  const { hips, spine, chest, neck, head } = m.bones;
  const s = Math.sign(pull);
  const bend = f.brace;
  const hang = f.hangingKnee;
  const bank = f.torque;
  joint(hips, w, 0.76 - 0.39 * bend - 0.28 * hang, 0.48 * s - 0.21 * bank, -0.61 * s + 0.26 * bank);
  joint(spine, w, -0.06, 0.27 * s, 0.22 * s);
  joint(chest, w, -0.13, 0.22 * s, 0.12 * s);
  joint(neck, w, -0.14, -0.36 * s, 0.11 * s);
  joint(head, w, -0.07, -0.47 * s, 0.15 * s);
  for (const limb of m.sides) {
    if (limb.s === s) {
      legs(limb, w, 1.19 + 0.38 * bend, 1.39 + 0.33 * bend, 0.32, 0.36, -0.25);
      armPose(
        limb,
        w,
        1.41 + 0.65 * bend,
        0.94 + 0.08 * f.recoil,
        1.17 - 0.34 * bend,
        0.54,
        -0.51,
        0.71,
        -0.34,
        0.06,
      );
    } else {
      legs(limb, w, -0.32 + 0.31 * hang, 0.42 + 0.29 * hang, 0.25, 0.64, -0.13);
      armPose(limb, w, 0.12 + 0.43 * bend, 1.02 - 0.24 * bend, 0.61 + 0.55 * bend, -0.16, -0.52, 1.06, 0.19);
    }
  }
}

const window = (t, a, b, c, d) => smooth((t - a) / (b - a)) * (1 - smooth((t - c) / (d - c)));

// Use the belt as a pivot. Pull the knees up in sequence, then extend
// the leading boot to slow rotation and catch the new flight direction.
function shape(m, t, d, w) {
  const { hips, spine, chest, neck, head } = m.bones;
  const fold = window(t, 0.08, 0.43, 0.51, 0.89);
  const spot = smooth((t - 0.42) / 0.41);
  const fan = window(t, 0.34, 0.75, 0.82, 1.08);
  joint(
    hips,
    w,
    0.74 - 0.33 * fold + 0.36 * fan,
    d * (-0.44 + 0.68 * fold - 0.28 * spot),
    d * (0.54 - 0.42 * fold - 0.33 * spot),
  );
  joint(spine, w, 0.28 * fold - 0.13 * fan, d * (-0.31 + 0.37 * spot), -0.13 * d);
  joint(chest, w, 0.17 * fold - 0.12 * spot, d * (-0.18 + 0.26 * spot), d * (0.1 - 0.24 * fan));
  joint(neck, w, -0.17 + 0.22 * fold - 0.14 * spot, d * (0.29 - 0.42 * spot), -0.08 * d);
  joint(head, w, -0.14 + 0.18 * fold - 0.27 * spot, d * (0.39 - 0.54 * spot), -d * 0.15 * fan);
  for (const limb of m.sides) {
    const lead = limb.s === d;
    const kick = lead ? window(t, 0.19, 0.47, 0.54, 0.82) : window(t, 0.05, 0.35, 0.51, 1.03);
    const heel = lead ? window(t, 0.24, 0.53, 0.6, 0.91) : window(t, 0.13, 0.45, 0.57, 1.06);
    legs(
      limb,
      w,
      lead ? -0.24 + 1.44 * kick - 0.08 * fan : 0.65 + 0.8 * kick - 0.13 * fan,
      lead ? 0.34 + 1.29 * heel : 1.06 + 0.63 * heel,
      0.21 + 0.18 * fan + 0.12 * kick,
      lead ? 0.68 : 0.31,
      -0.17,
    );
    if (lead)
      armPose(
        limb,
        w,
        0.43 - 0.82 * fold - 0.81 * spot,
        0.59 + 0.57 * fan,
        0.32 + 0.46 * fold,
        -0.29 + 0.4 * spot,
        0.02 - 0.27 * fan,
        0.57 + 0.79 * spot,
        0.34 - 0.41 * spot,
      );
    else
      armPose(
        limb,
        w,
        -0.82 + 0.51 * fold + 0.27 * spot,
        1.31 - 0.69 * fold + 0.11 * fan,
        0.49 + 0.58 * fold,
        0.22 + 0.13 * spot,
        -0.18,
        1.11 + 0.27 * fold,
        0.17,
      );
  }
}

const z = new V(0, 0, 1),
  y = new V(0, 1, 0);
const roll = makeSpin(shape, 1, () => z, 1);
const axis = new V(),
  q = new Quaternion();

export function followThrough(m, f, a) {
  if (!a?.exit) return 0;
  const seconds = a.age - a.duration;
  const t = (seconds - followTime.delay) / followTime.turn;
  if (t <= 0 || t >= followTime.settle) return 0;
  const w = window(t, 0, 0.245, 0.68, followTime.settle) * f.weight;
  const d = a.exit.side;
  const spin = a.exit.roll;
  const recover = a.cancel == null ? 1 : 1 - smooth((a.age - a.cancel) / 0.135);
  shape(m, spin ? t : 0.71 * t + 0.16, d, w * recover * (spin ? 1 : 0.81));
  // Keep the axis in the outgoing world direction while the head and
  // pelvis turn independently. Never rotate the camera with the body.
  const phase = spin ? roll.phase(t) : -1.04 * window(t, 0, 0.35, 0.42, 1.02);
  const complete =
    spin && a.cancel != null && roll.phase((a.cancel - a.duration - followTime.delay) / followTime.turn) > pi;
  const angle = lerp(phase, complete ? 2 * pi : 0, 1 - recover);
  axis.copy(a.exit.axis);
  axis.y *= 0.11;
  axis.normalize().applyAxisAngle(y, f.yaw - pi);
  m.bones.hips.quaternion.premultiply(q.setFromAxisAngle(axis, d * angle));
  return w * recover;
}
