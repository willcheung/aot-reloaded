import { somersault } from "./scout-transfers.mjs";
import { Quaternion } from "three";
import { V, lerp, smooth, tau } from "../shared.mjs";
import { curve, motionTrack } from "./tracks.mjs";
import { armPose, joint, legs } from "./articulation.mjs";

// An off-axis turn about the gear, with the inside heel arriving before
// the outside one. The loaded shoulder closes first. Angular speed peaks
// with both knees in, then the trailing boot and blades brake the turn.
const rotation = curve([
  [0, 0],
  [0.13, 0.024],
  [0.28, 0.146],
  [0.41, 0.343],
  [0.54, 0.639],
  [0.72, 0.9],
  [0.86, 0.979],
  [1, 1],
]);
const shape = motionTrack({
  load: [
    [0, 0],
    [0.17, 1],
    [0.46, 0],
  ],
  fold: [
    [0.07, 0],
    [0.29, 0.81],
    [0.37, 1],
    [0.54, 0.57],
    [0.76, 0],
  ],
  trail: [
    [0.2, 0],
    [0.39, 0.22],
    [0.57, 1],
    [0.67, 0.81],
    [0.89, 0],
  ],
  scissor: [
    [0.2, 0],
    [0.45, 1],
    [0.67, 0.53],
    [0.8, 0],
  ],
  open: [
    [0.49, 0],
    [0.745, 1],
    [0.99, 0.42],
  ],
  spot: [
    [0.39, 0],
    [0.635, 1],
    [0.94, 0.25],
  ],
});
const sample = {};
const axis = new V();
const arc = new Quaternion();

export function clearArc(p, district, seconds, margin) {
  if (!district) return false;
  const { pos, vel } = p;
  for (let i = 0; i <= 9; i++) {
    const t = (seconds * i) / 9;
    const x = pos.x + t * vel.x,
      z = pos.z + t * vel.z;
    const feet = pos.y + t * (vel.y - 11.5 * t);
    if (feet < district.surface(x, z, 1.2) + margin || district.treeAt?.(x, z, 1.2)) return false;
  }
  return true;
}

// A live catch on the opposite hip can carry the old swing over the
// new line. The outgoing knee is slow to unload, even with a brief gap
// between hooks. Two taut cables, a slack cast or a low turn just bank.
function exchange(f, p) {
  if (!f.reels || p.cable !== "roof" || p.pin || p.braking || p.lineBrake || p.vel.y < -3) return 0;
  const [left, right] = p.roof;
  if (!!left === !!right) return 0;
  const line = (left || right).line;
  const side = left ? -1 : 1;
  const old = left ? f.reels.right : f.reels.left;
  if (!line || line.age > 0.19 || line.catch < 0.48 || line.load < 0.19) return 0;
  const recent =
    f.assisted &&
    f.releaseHook === side &&
    f.releaseDrive > 0.63 &&
    f.releaseAge > line.age &&
    f.releaseAge - line.age < 0.32;
  return (old.knee > 0.31 || recent) && f.sidePull * side < -0.24 && p.vel.lengthSq() > 27 ** 2 ? side : 0;
}

// The facing sign is fixed on release. Reversing the stick can bend the
// trajectory but cannot mirror the pose halfway through a turn.
export function advanceCorkscrew(f, p, dt, district, steer) {
  // A bank can wind into a turn around a taut harness. Wait for a
  // deliberate lean, and require the stick to centre before another.
  const request = f.bankRequest;
  if (request) {
    request.remaining -= dt;
    if (
      request.remaining <= 0 ||
      steer * request.side < -0.4 ||
      p.stun ||
      p.pass ||
      p.dash ||
      p.swing ||
      p.plunge ||
      p.ready ||
      p.queue ||
      p.land ||
      p.grip ||
      p.assist
    )
      f.bankRequest = null;
  }
  const side = f.bankRequest?.side;
  const bank = f.assisted && p.cable && Math.abs(steer) >= 0.42;
  f.bankAge = bank ? (f.bankAge || 0) + dt : 0;
  f.bankRest = Math.max(0, (f.bankRest || 0) - dt);
  if (Math.abs(steer || 0) < 0.2 || p.ground) f.bankTaken = false;
  if (!f.cork) {
    const transfer = !side && !f.bankRest && exchange(f, p);
    // A rising, fully loaded release leaves time to turn over the
    // belt before descent. Leave the first quarter second available
    // for a cable exchange, dodge or attack instead.
    const crest =
      f.assisted &&
      !side &&
      !p.cable &&
      !p.jet &&
      !p.order &&
      !p.braking &&
      !p.ready &&
      !p.assist &&
      !p.queue &&
      !p.grip &&
      !p.pin &&
      !f.bankRest &&
      f.releaseHook &&
      f.releaseDrive > 0.81 &&
      f.releaseAge >= 0.25 &&
      f.releaseAge < 0.29 &&
      Math.abs(steer || 0) < 0.25 &&
      p.vel.y > 2.7 &&
      p.vel.lengthSq() > 35 ** 2 &&
      p.pos.y - p.floor > 7.2;
    const held =
      ((side && p.cable) || (bank && f.bankAge >= 0.085 && !f.bankTaken)) &&
      !f.bankRest &&
      (f.bankRequest?.gate || p.dist > (side ? 8 : 9)) &&
      !p.ready &&
      !p.queue &&
      !p.assist &&
      !p.grip;
    const free =
      !p.cable &&
      (side ||
        (f.releaseAge <= (f.assisted ? 0.22 : 0.12) &&
          Math.abs(steer) >= (f.assisted ? 0.42 : 0.76) &&
          f.releaseDrive >= (f.assisted ? 0.36 : 0.5)));
    if (
      (!free && !held && !transfer && !crest) ||
      (!side && (f.bankRest || f.evadeAge < 0.79)) ||
      (transfer && (p.queue || p.assist || p.grip || p.ready)) ||
      f.weight < (side ? 0.68 : 0.88) ||
      f.action ||
      (f.wall && (f.wall.end == null || f.wall.end < 0.14)) ||
      (f.vault && f.vault.age < 0.22) ||
      p.pass ||
      p.swing ||
      p.dash ||
      p.kick ||
      p.plunge ||
      f.rollAngle ||
      f.rebound?.angle ||
      p.stun ||
      p.ground ||
      p.land ||
      p.vel.y < (side ? -9 : held ? -6 : -3) ||
      p.vel.lengthSq() < (side ? 12 : f.assisted ? 18.5 : 23) ** 2 ||
      p.pos.y - p.floor < 2.85
    )
      return;
    const duration = crest
      ? 0.77 - 0.105 * smooth((p.vel.length() - 35) / 16)
      : transfer
        ? 0.73 - 0.11 * smooth((p.vel.length() - 27) / 22)
        : side
          ? 0.62 - 0.08 * smooth((p.vel.length() - 16) / 26)
          : held
            ? 0.71 - 0.1 * smooth((p.vel.length() - 18) / 24)
            : 0.84 - 0.12 * smooth((p.vel.length() - 23) / 28);
    if (!clearArc(p, district, duration, 1.6)) return;
    f.cork = {
      side: side || transfer || (crest ? f.releaseHook : Math.sign(steer)),
      crest: !!crest,
      transfer: !!transfer,
      duration,
      age: 0,
      line: held || transfer ? p.cable : null,
      gate: !!f.bankRequest?.gate,
    };
    f.bankRequest = null;
    f.bankTaken = true;
    f.bankRest = crest ? 2.35 : transfer ? 1.48 : 1.04;
  }
  const c = f.cork;
  c.age += dt;
  if (c.age >= c.duration || (c.stop != null && c.age >= c.stop + c.brake)) {
    if (c.stop == null && !c.transfer && !c.crest) f.turns = (f.turns || 0) + 1;
    f.cork = null;
    return;
  }
  const near = p.vel.y < 0 && p.pos.y - p.floor < 1.9 - 0.22 * p.vel.y;
  if (
    c.stop == null &&
    (p.pass ||
      p.swing ||
      p.kick ||
      p.plunge ||
      p.stun ||
      p.dash ||
      (p.cable && p.cable !== c.line) ||
      p.land ||
      near ||
      (c.line && !c.gate && !c.transfer && p.dist < 5.8))
  ) {
    c.stop = c.age;
    c.brake = Math.min(c.duration - c.age, p.pass ? 0.14 : p.land || near ? 0.2 : 0.26);
  }
}

// End at the nearer upright pose, preserving angular velocity as a new
// line takes the load. Never slerp a complete turn to an idle quaternion.
function turnPhase(path, t, stop, brake) {
  if (stop == null) return path(t);
  const u = Math.min(1, (t - stop) / brake);
  const start = path(stop);
  const rate = (path(stop + 0.001) - path(stop - 0.001)) / 0.002;
  return lerp(start, start > 0.37 ? 1 : 0, smooth(u)) + rate * brake * u * (1 - u) ** 2;
}

export function corkPose(m, turn, side, t, w, stop, brake, cutting = false) {
  const phase = turnPhase(rotation, t, stop, brake);
  if (stop != null) w *= 1 - smooth((t - stop) / brake);
  const { load, fold, trail, open, spot, scissor } = shape(t, sample);
  const { hips, spine, chest, neck, head } = m.bones;
  const waist = -0.31 * load + 0.26 * trail + 0.17 * open;
  joint(
    hips,
    w,
    0.34 - 0.43 * fold - 0.22 * scissor + 0.27 * open,
    side * waist,
    side * (0.22 * load - 0.19 * open),
  );
  joint(spine, w, 0.13 + 0.28 * fold - 0.21 * open, -0.69 * side * waist, -0.16 * side * trail);
  joint(chest, w, 0.14 + 0.17 * trail - 0.18 * open, side * (0.41 * load - 0.45 * spot), -0.18 * side * load);
  joint(neck, w, -0.22 + 0.43 * fold - 0.21 * spot, side * (0.14 * load - 0.35 * spot));
  joint(head, w, -0.17 + 0.24 * fold - 0.14 * open, -0.28 * side * spot, side * (0.17 * spot - 0.13 * load));
  for (const limb of m.sides) {
    if (limb.s === side) {
      legs(
        limb,
        w,
        0.53 + 1.6 * fold - 1.07 * open,
        0.84 + 1.58 * fold - 0.6 * open,
        0.27 + 0.4 * scissor,
        0.48,
        -0.22,
      );
      armPose(
        limb,
        w,
        0.58 + 0.6 * load - 1.42 * trail - 1.01 * open,
        1.02 - 0.52 * fold + 0.32 * open,
        0.36 + 0.65 * fold,
        0.2,
        -0.24,
        1.39,
        -0.29,
      );
    } else {
      legs(
        limb,
        w,
        -0.68 + 2.31 * trail + 1.09 * open,
        0.32 + 1.68 * trail + 0.61 * open,
        0.26 + 0.38 * scissor,
        0.56,
      );
      armPose(
        limb,
        w,
        -1.06 + 0.84 * fold + 1.93 * spot,
        1.28 - 0.64 * trail + 0.18 * open,
        0.34 + 0.37 * trail,
        0.09,
        0.15,
        1.25,
        0.14,
      );
    }
  }
  // The leg cut throws the Scout upwards, so that exit tips forward
  // more than the flatter, lateral turn between two anchors.
  axis.set(cutting ? 0.85 : 0.54, 0.13 * side, (cutting ? 0.51 : 0.83) * side).normalize();
  turn.premultiply(arc.setFromAxisAngle(axis, tau * phase));
}

// The wrist cut exits high. Carry the cut across the shoulder, draw one
// boot to the belt and turn on a tilted vertical axis. The eyes spot the
// next line before the hips arrive. Opening both blades brakes the spin.
const sweepPhase = curve([
  [0, 0],
  [0.16, 0.052],
  [0.38, 0.285],
  [0.58, 0.672],
  [0.82, 0.96],
  [1, 1],
]);
const sweepShape = motionTrack({
  wrap: [
    [0, 0],
    [0.17, 0.7],
    [0.34, 1],
    [0.61, 0],
  ],
  gather: [
    [0, 0],
    [0.28, 0.4],
    [0.47, 1],
    [0.61, 0.85],
    [0.85, 0],
  ],
  lead: [
    [0.16, 0],
    [0.4, 1],
    [0.72, 0.1],
    [0.93, 0],
  ],
  reach: [
    [0.41, 0],
    [0.7, 1],
    [0.86, 0.75],
    [1, 0],
  ],
});
export function disarmPose(m, turn, side, t, w, stop, brake) {
  const { wrap, gather, lead, reach } = sweepShape(t, sample);
  const { hips, spine, chest, neck, head } = m.bones;
  const direction = side * (0.32 * wrap - 0.42 * reach);
  joint(hips, w, 0.47 - 0.22 * gather + 0.49 * reach, -0.52 * direction, side * (0.27 - 0.49 * lead));
  joint(spine, w, 0.08 + 0.17 * gather - 0.19 * reach, direction, -0.12 * side * wrap);
  joint(chest, w, -0.07 + 0.16 * wrap, 0.86 * direction, side * (0.18 * wrap - 0.15 * reach));
  joint(neck, w, -0.21 - 0.22 * reach, side * (0.39 * lead + 0.27 * reach));
  joint(head, w, -0.14 + 0.16 * gather - 0.14 * reach, side * (0.37 * lead + 0.3 * reach), -0.13 * side);
  for (const limb of m.sides) {
    if (limb.s === side) {
      legs(limb, w, 0.96 + 0.91 * gather - 0.51 * reach, 1.21 + 1.04 * gather, 0.51 - 0.24 * gather, 0.4);
      armPose(
        limb,
        w,
        0.89 + 0.32 * wrap - 0.53 * reach,
        1.42 - 1.21 * wrap - 0.36 * gather,
        0.26 + 1.12 * wrap,
        -0.22 * wrap,
        -0.18,
        1.32,
        -0.17,
      );
    } else {
      legs(
        limb,
        w,
        -0.74 + 0.96 * gather + 1.04 * reach,
        0.43 + 1.53 * gather + 0.53 * reach,
        0.31 + 0.25 * reach,
        0.51,
      );
      armPose(
        limb,
        w,
        -0.58 - 0.44 * lead + 0.74 * reach,
        1.33 - 0.62 * gather + 0.12 * reach,
        0.26 + 0.74 * gather,
        0.2,
        0.11,
        1.34,
        0.07,
      );
    }
  }
  axis.set(0.21, side * 0.92, -side * 0.32).normalize();
  turn.premultiply(arc.setFromAxisAngle(axis, tau * turnPhase(sweepPhase, t, stop, brake)));
}

// On a cross-body catch the new hip takes the pull first. Gather the
// heels in sequence, then send the free boot out along the new tangent.
// Keep the rotation on its own axis so the camera and hooks stay level.
function underLine(m, turn, side, t, w, stop, brake) {
  const phase = turnPhase(rotation, t, stop, brake);
  if (stop != null) w *= 1 - smooth((t - stop) / brake);
  const { load, fold, trail, open, spot, scissor } = shape(t, sample);
  const { hips, spine, chest, neck, head } = m.bones;
  const sweep = side * (0.53 * load - 0.41 * trail + 0.32 * open);
  joint(
    hips,
    w,
    0.72 - 0.74 * fold - 0.21 * scissor + 0.48 * open,
    sweep,
    side * (0.49 * load - 0.32 * open),
  );
  joint(spine, w, 0.36 * fold + 0.11 * scissor - 0.19 * open, -0.63 * sweep, -0.24 * side * load);
  joint(chest, w, 0.18 * trail - 0.1 * open, -0.38 * sweep + 0.31 * side * spot, -0.21 * side * scissor);
  joint(neck, w, -0.24 + 0.4 * fold - 0.16 * spot, -0.25 * side * spot, -0.19 * side * open);
  joint(head, w, -0.32 + 0.47 * fold - 0.19 * open, -0.23 * side * spot, -0.18 * side * open);
  for (const b of m.sides) {
    if (b.s === -side) {
      legs(
        b,
        w,
        0.74 + 1.32 * fold - 0.34 * trail,
        1.06 + 1.22 * fold + 0.35 * trail,
        0.24 + 0.15 * scissor,
        0.47,
      );
      armPose(
        b,
        w,
        -1.05 - 0.41 * load + 0.24 * trail,
        0.57 - 0.37 * load,
        0.36 + 0.74 * fold + 0.31 * load,
        0.08 + 0.46 * load,
        -0.09,
        1.15,
        0.14,
      );
    } else {
      legs(
        b,
        w,
        -0.22 + 0.49 * fold + 1.47 * trail - 0.49 * open,
        0.57 + 1.59 * trail + 0.31 * scissor - 0.3 * open,
        0.21 + 0.19 * load,
        0.6,
      );
      armPose(
        b,
        w,
        -0.83 + 0.49 * scissor,
        0.66 + 0.67 * load + 0.65 * open,
        0.32 + 0.26 * trail,
        0.35,
        0.11,
        1.35,
        -0.15,
      );
    }
  }
  axis.set(-0.42, 0, side).normalize();
  turn.premultiply(arc.setFromAxisAngle(axis, tau * phase));
}

export function lineCorkscrew(m, f, turn) {
  const { side, age, duration, stop, brake } = f.cork;
  const t = age / duration;
  const w = smooth(t / 0.21) * (1 - smooth((t - 0.73) / 0.27));
  if (f.cork.crest) {
    const spin = turnPhase(rotation, t, stop == null ? null : stop / duration, brake / duration);
    const ease = stop == null ? 1 : 1 - smooth((age - stop) / brake);
    somersault(m, side, w * ease, t * 0.55);
    axis.set(1, 0.09 * side, -0.17 * side).normalize();
    turn.premultiply(arc.setFromAxisAngle(axis, tau * spin));
    return;
  }
  const pose = f.cork.transfer ? underLine : corkPose;
  pose(m, turn, side, t, w, stop == null ? null : stop / duration, stop == null ? 0 : brake / duration);
}
