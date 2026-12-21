// Short transitions between the controller's sustained states. The hook
// pulls against the belt, so the chest, rear heel and sword tips arrive
// at different times. All clocks run in the fixed-step simulation.
import { lerp, smooth, tau } from "../shared.mjs";
import { curve, motionTrack } from "./tracks.mjs";
import { armPose, joint, legs } from "./articulation.mjs";
import { kickThrough } from "./scout-jet.mjs";

const catchLoad = curve([
  [0, 0],
  [0.066, 0.61],
  [0.116, 1],
  [0.181, 0.62],
  [0.275, 0],
]);
const cast = motionTrack({
  weight: [
    [0, 0],
    [0.105, 0.52],
    [0.207, 1],
    [0.391, 0.94],
    [0.658, 0.21],
    [0.86, 0],
  ],
  fold: [
    [0, 0],
    [0.176, 1],
    [0.266, 0.92],
    [0.442, 0.11],
    [0.65, 0],
  ],
  sweep: [
    [0, 0],
    [0.117, -0.24],
    [0.312, 0.57],
    [0.476, 1],
    [0.82, 0.5],
  ],
  kick: [
    [0, 0],
    [0.253, 0.16],
    [0.402, 1],
    [0.62, 0.31],
    [0.8, 0],
  ],
});
const transfer = {};

// Save the outgoing impulse once. Releasing a slack line should barely
// move a boot. A pass, wall kick or hit already has its own exit.
export function lineTransfer(f, p, dt) {
  if (f.lastCable && f.reelAge > 0.16 && !p.cable && !p.pass && !p.swing && !p.kick && !p.stun) {
    f.releaseAge = 0;
    f.releaseSide = Math.sign(f.lead) || 1;
    f.releaseHook = f.lastCable === "roof" ? f.releaseSide : 0;
    const speed = p.vel.length();
    const load = 0.62 + 0.38 * smooth(f.tension);
    f.releaseDrive = smooth((speed - 8) / 20) * load * smooth(f.reelAge / 0.23) * smooth(f.weight / 0.72);
    // A taut line carries the blades aft through the next catch. Only
    // tuck if the belt is already unloading as the scout rises.
    const room = 1 - smooth((f.tension - 0.44) / 0.42);
    f.highCast =
      f.lastCable === "roof" && !p.ground && !p.dash
        ? room * smooth((p.vel.y + 1) / 3) * smooth((speed - 24) / 12) * (1 - f.burst)
        : 0;
    f.castStop = null;
  } else if (f.highCast && (p.cable || p.dash || p.pass || p.swing || p.kick || p.stun || p.ground)) {
    f.castStop ??= f.releaseAge;
  }
  f.lastCable = p.cable;
  f.releaseAge += dt;
  const age = f.lineAge || f.reelAge + dt;
  const airborne = smooth((f.age - age) / 0.34);
  const load = catchLoad(age) * f.pull * (0.94 - 0.28 * airborne);
  f.catchLoad = lerp(f.catchLoad, load, 1 - Math.exp(-(age < 0.03 ? 18 : 52) * dt));
}

function launch(m, f, w) {
  const { hips, spine, chest, neck, head } = m.bones;
  const s = f.lead;
  joint(hips, w, -0.17 + 0.22 * f.incline, -0.49 * s, 0.39 * s);
  joint(spine, w, 0.36, 0.37 * s, -0.21 * s);
  joint(chest, w, 0.17, 0.31 * s, -0.28 * s);
  joint(neck, w, -0.13, 0.09 * s);
  joint(head, w, -0.2 - 0.27 * f.incline, 0.08 * s, 0.13 * s);
  for (const b of m.sides) {
    const lead = 0.5 + 0.5 * s * b.s;
    legs(b, w, 0.34 + 1.64 * lead, 1.22 + 0.91 * lead, 0.24 + 0.17 * lead, 0.47, -0.18);
    armPose(
      b,
      w,
      -0.96 + 1.39 * lead,
      1.19 - 0.51 * lead,
      0.54 + 0.99 * lead,
      0.14,
      -0.14 - 0.21 * lead,
      1.21 - 0.34 * lead,
      -0.11 + 0.23 * lead,
      0.16,
    );
  }
}

function release(m, side, w, { fold, sweep, kick }) {
  const { hips, spine, chest, neck, head } = m.bones;
  joint(
    hips,
    w,
    0.78 - 0.86 * fold + 0.46 * kick,
    side * (-0.59 + 0.38 * sweep),
    side * (1.34 - 0.68 * sweep),
  );
  joint(spine, w, 0.37 * fold - 0.09 * kick, side * (0.41 - 0.26 * sweep), -0.22 * side);
  joint(chest, w, 0.14 * fold - 0.11 * kick, side * (0.31 - 0.57 * sweep), -0.15 * side);
  joint(neck, w, -0.23 - 0.13 * kick, 0.23 * side, -0.21 * side);
  joint(head, w, -0.11 - 0.21 * kick, side * (-0.13 + 0.29 * sweep), -0.17 * side);
  for (const b of m.sides) {
    if (b.s === side) {
      legs(b, w, 0.46 + 1.53 * fold + 0.61 * kick, 0.71 + 1.58 * fold + 0.53 * kick, 0.39, 0.34, -0.28);
      armPose(
        b,
        w,
        1.73 - 2.13 * sweep,
        0.66 + 0.69 * sweep,
        0.93 + 0.28 * fold - 0.54 * sweep,
        0.21,
        -0.37 + 0.44 * sweep,
        0.73 + 0.55 * sweep,
        0.32 - 0.41 * sweep,
      );
    } else {
      legs(
        b,
        w,
        0.34 + 0.92 * fold - 0.58 * kick,
        0.57 + 1.43 * fold - 0.24 * kick,
        0.25 + 0.26 * fold,
        0.61,
        -0.16,
      );
      armPose(
        b,
        w,
        -0.5 + 1.85 * sweep,
        1.52 - 0.57 * sweep,
        0.34 + 0.39 * fold,
        0.14,
        -0.12 - 0.38 * sweep,
        1.24 - 0.22 * sweep,
        -0.09 + 0.24 * sweep,
      );
    }
  }
}

// A rising line leaves room to fold over the belt, flash the outside
// blade high, then lengthen diagonally into the next catch.
export function highCast(m, f, air) {
  const { releaseAge: age, releaseSide: side } = f;
  if (!f.highCast || age >= 0.67) return;
  const beat = smooth(age / 0.23) * (1 - smooth((age - 0.36) / 0.31));
  // Ease out of an interrupted lift without stopping the wrist in one tick.
  const carry = f.castStop == null ? 1 : 1 - smooth((age - f.castStop) / 0.14);
  const w = air * beat * f.highCast * carry * f.clearance * Math.sqrt(f.releaseDrive);
  if (w < 0.001) return;
  const open = smooth((age - 0.19) / 0.29);
  const lift = smooth((age - 0.08) / 0.19) * (1 - smooth((age - 0.32) / 0.23));
  const { hips, spine, chest, neck } = m.bones;
  joint(hips, w, 0.12 + 0.98 * open, -side * (0.75 - 0.63 * open), side * (0.76 - 0.55 * open));
  joint(spine, w, 0.44 - 0.53 * open, 0.39 * side, -0.19 * side);
  joint(chest, w, 0.18 - 0.26 * open, side * (0.41 - 0.65 * open), 0.24 * side * lift);
  joint(neck, w, -0.37, -0.17 * side, -0.26 * side);
  for (const limb of m.sides) {
    if (limb.s === side) {
      legs(limb, w, 2.01 - 1.25 * open, 2.31 - 1.26 * open, 0.39, 0.44, -0.23);
      armPose(limb, w, 0.4 - 1.1 * open, 0.88, 0.49, 0.12, 0.04, 1.15, -0.15);
    } else {
      legs(limb, w, 0.94 - 1.48 * open, 1.76 - 1.49 * open, 0.21, 0.55);
      armPose(limb, w, 0.54 + 1.37 * lift, 1.27 - 0.68 * lift, 0.47, 0.3, -0.33, 1.14, 0.2);
    }
  }
}

// Roll only in free space. An eave or a trunk in the predicted
// trajectory calls for the shallow bank instead.
function canRoll(f, p, district) {
  const vel = p.thrust?.exit ?? p.vel;
  if (
    !district ||
    (f.lateral < 0.94 && !f.pike && !f.wireDodge) ||
    f.rebound?.angle ||
    f.bankRest > 0.26 ||
    f.weight < 0.84 ||
    vel.y < 1 ||
    (p.cable && !f.wireDodge) ||
    p.swing ||
    p.kick ||
    p.pass ||
    p.land ||
    p.pos.y - p.floor < 2.8 ||
    f.action?.exit?.roll
  )
    return false;
  const { pos } = p;
  for (let i = 1; i <= 8; i++) {
    const time = (f.pike ? 0.091 : 0.07) * i;
    const x = pos.x + vel.x * time,
      z = pos.z + vel.z * time;
    const feet = pos.y + time * (vel.y - 11.5 * time);
    if (feet < district.surface(x, z, 1.2) + 1.45 || district.treeAt?.(x, z, 1.2)) return false;
  }
  return true;
}

// Build torque first. The tightest shape has the greatest angular speed,
// then the outer boot and arm extend to stop the turn. The camera stays
// level. An interrupted roll unwinds on the same side of the halfway mark.
const barrel = curve([
  [0, 0],
  [0.082, 0.047],
  [0.157, 0.204],
  [0.249, 0.509],
  [0.341, 0.779],
  [0.446, 0.943],
  [0.568, 1],
]);
export function avoidTurn(f, p, district) {
  const age = f.evadeAge * (f.pike ? 0.78 : 1);
  if (age === 0) {
    f.catchRoll = null;
    f.jetMove = p.thrust?.move;
    f.jetStop = null;
    f.wireDodge = f.assisted && p.cable && p.dist > 5.6 && !p.ready ? p.cable : null;
    // A kick along a fast exit carries the hips over the shoulders. A
    // side kick rolls around the flight tangent instead.
    f.pike =
      f.lateral < 0.45 &&
      f.releaseAge < 0.34 &&
      f.releaseDrive > 0.71 &&
      (p.thrust?.exit ?? p.vel).length() > 31;
    f.barrel = !f.jetMove && !f.cork && canRoll(f, p, district);
    f.pike &&= f.barrel;
    if (f.pike) f.evadeSide = f.releaseSide;
    // Reserve the full kick for a free pilot. A boost from a wall
    // or with a line still attached has its own support and recoil.
    f.kickThrough =
      !f.jetMove &&
      !f.barrel &&
      !p.kick &&
      !p.stun &&
      !p.cable &&
      !p.pass &&
      !p.swing &&
      !f.action &&
      f.age > 0.115 &&
      f.clearance > 0.06;
    f.stopTurn = null;
  }
  f.rollAngle = 0;
  if (f.jetMove) {
    if (p.pass || p.swing || p.land || p.stun || p.kick || p.plunge || f.cork) f.jetStop ??= age;
    if (age >= 0.52 || (f.jetStop != null && age - f.jetStop >= 0.11)) f.jetMove = null;
  }
  // An opposite roof hook can pick up a rolling pilot mid-turn.
  // The shoulder yields to the pull without starting a second trick.
  const catchRoll = f.catchRoll;
  if (catchRoll) {
    if (!p.cable || p.pass || p.kick || p.plunge || p.stun || p.ground || p.braking) catchRoll.end ??= age;
    if (age - catchRoll.at >= 0.436 || (catchRoll.end != null && age - catchRoll.end >= 0.126))
      f.catchRoll = null;
  }
  if (!f.barrel || age >= 0.568) return;
  const interrupt =
    p.pass ||
    p.stun ||
    p.land ||
    p.kick ||
    (p.cable && p.cable !== f.wireDodge) ||
    (p.vel.y < 0 && p.pos.y - p.floor < 1.75 - 0.26 * p.vel.y);
  if (interrupt && f.stopTurn == null) {
    if (f.assisted && !f.pike && !p.stun && !p.pass && !p.kick && p.cable === "roof")
      f.catchRoll = { at: age, side: p.roof[0] ? 1 : -1 };
    f.stopTurn = age;
    // A catch during the tuck carries the belt around. On the far
    // side of the inversion the long leg checks the remaining spin.
    const carry = smooth((age - 0.1) / 0.056) * (1 - smooth((age - 0.18) / 0.022));
    const unwind = 0.154 + 0.083 * (1 - smooth((age - 0.11) / 0.11)) + 0.185 * carry;
    f.settleTurn = Math.min(0.568 - age, p.pass ? 0.138 : f.catchRoll ? unwind : 0.198);
    f.turnFinish = barrel(age) > (f.catchRoll ? 0.08 : 0.36) ? 1 : 0;
    f.angularRate = (barrel(age + 0.001) - barrel(age - 0.001)) / 0.002;
  }
  let phase = barrel(age);
  if (f.stopTurn != null) {
    // Continue from the actual angular velocity. A free slash can
    // rotate through the roll. A committed pass needs a level blade.
    const u = Math.min(1, (age - f.stopTurn) / f.settleTurn);
    const start = barrel(f.stopTurn);
    phase = lerp(start, f.turnFinish, smooth(u)) + f.angularRate * f.settleTurn * u * (1 - u) ** 2;
  }
  f.rollAngle = tau * phase * f.evadeSide;
}

// The inside knee gives under load. Keep the opposite arm wide to
// brake the roll, then send the free leg back into the new tangent.
export function rollCatch(m, f, air) {
  const a = f.catchRoll;
  if (!a) return;
  const t = f.evadeAge - a.at;
  const brake = a.end == null ? 1 : 1 - smooth((f.evadeAge - a.end) / 0.126);
  const stretch = smooth((t - 0.156) / 0.197);
  const early = 1 - smooth((a.at - 0.064) / 0.091);
  const tuck = early * (1 - smooth((a.at - 0.025) / 0.062));
  const w =
    air *
    brake *
    smooth((t - 0.061 * (1 - early)) / (0.166 - 0.065 * early)) *
    (1 - smooth((t - 0.218) / 0.218));
  const s = a.side;
  const { hips, spine, chest, neck, head } = m.bones;
  const swing = 0.83 - 0.63 * stretch;
  joint(hips, w, 0.81 + 0.44 * stretch, -0.49 * s, swing * s);
  joint(spine, w, 0.18 - 0.32 * stretch, s * 0.31, -0.19 * s);
  joint(chest, w, -0.06, s * (0.48 - 0.36 * stretch), -0.12 * s);
  joint(neck, w, -0.36, -0.18 * s, -0.22 * s);
  joint(head, w, -0.32, -0.14 * s, -0.21 * s);
  for (const b of m.sides) {
    if (b.s === s) {
      legs(
        b,
        w,
        1.86 - 1.19 * stretch - 0.35 * early + 0.12 * tuck,
        2.19 - 0.95 * stretch,
        0.27 - 0.12 * early - 0.16 * tuck,
        0.51,
        -0.26,
      );
      armPose(b, w, -0.61 - 0.31 * stretch, 0.71, 0.95 - 0.63 * stretch, 0.16, -0.28, 1.26, 0.07);
    } else {
      legs(b, w, 0.38 - 0.74 * stretch, 1.11 - 0.76 * stretch, 0.32, 0.64);
      armPose(b, w, -0.53 - 0.54 * stretch, 1.43 - 0.49 * stretch, 0.39, 0.13, 0.1, 1.06, -0.08);
    }
  }
}

// On an oblique forward flip fold the head away from the swords. The
// reinforcing leg and the two wrists arrive after the leading knee.
export function somersault(m, side, w, t) {
  const { hips, spine, chest, neck, head } = m.bones;
  const lift = smooth((t - 0.055) / 0.149);
  const open = smooth((t - 0.239) / 0.214);
  const twist = smooth((t - 0.181) / 0.207);
  const h = lift - 0.91 * open;
  joint(hips, w, 0.4 - 0.35 * h + 0.9 * open, side * (-0.54 + 0.54 * twist), side * (0.14 - 0.31 * open));
  joint(spine, w, 0.16 + 0.32 * h - 0.19 * open, side * (0.21 - 0.31 * twist), -0.13 * side);
  joint(chest, w, 0.25 * h - 0.07 * open, side * (0.45 - 0.67 * twist), side * (0.18 - 0.24 * open));
  joint(neck, w, 0.11 * h - 0.36 * open, -0.16 * side * h);
  joint(head, w, 0.21 * h - 0.39 * open, side * (0.19 * h - 0.22 * open), -0.11 * side);
  for (const b of m.sides) {
    const near = b.s === side;
    const fold = smooth((t - (near ? 0.028 : 0.078)) / 0.148);
    const kick = smooth((t - (near ? 0.28 : 0.224)) / 0.144);
    const heel = smooth((t - (near ? 0.324 : 0.275)) / 0.165);
    const release = smooth((t - (near ? 0.236 : 0.312)) / 0.121);
    const foot = fold - 0.92 * kick;
    legs(
      b,
      w,
      (near ? 0.51 : 0.19) + (near ? 1.57 : 1.76) * foot - 0.36 * kick,
      (near ? 0.92 : 0.55) + (near ? 1.38 : 1.56) * (fold - 0.91 * heel) - 0.24 * heel,
      0.23 + 0.21 * foot,
      0.51 - 0.26 * fold + 0.39 * heel,
      -0.16 - 0.09 * foot,
    );
    if (near)
      armPose(
        b,
        w,
        -0.23 + 0.67 * fold + 1.63 * release,
        0.89 - 0.28 * fold + 0.11 * release,
        1.04 + 0.18 * fold - 0.87 * release,
        0.15,
        -0.29,
        0.76 + 0.34 * fold - 0.57 * release,
        -0.18 + 0.42 * release,
      );
    else
      armPose(
        b,
        w,
        -0.87 + 0.84 * fold - 0.94 * release,
        1.22 - 0.5 * fold + 0.09 * release,
        0.36 + 0.58 * fold - 0.62 * release,
        0.12,
        0.07,
        1.23 - 0.41 * fold + 0.62 * release,
        0.17 - 0.21 * release,
      );
  }
}

// Once the belt clears the inversion the outside sword finds the new
// direction first. The inside heel drops behind the leg and the opposite
// knee catches the rotation before the spine rises into descent.
function barrelExit(m, side, w, t) {
  const { hips, spine, chest, neck, head } = m.bones;
  const cast = smooth((t - 0.223) / 0.209);
  const open = smooth((t - 0.294) / 0.232);
  const catchKnee = smooth((t - 0.413) / 0.203);
  const turn = side * (0.07 - 0.54 * cast + 0.86 * catchKnee);
  const pitch = 0.58 + 0.86 * cast - 0.79 * catchKnee;
  const arch = 0.39 - 0.61 * cast + 0.49 * catchKnee;
  joint(hips, w, pitch, side * (-0.32 + 0.85 * open - 0.64 * catchKnee), turn);
  joint(spine, w, arch, side * (0.24 - 0.49 * open + 0.43 * catchKnee), side * 0.17 - 0.32 * turn);
  joint(
    chest,
    w,
    0.07 - 0.16 * open + 0.12 * catchKnee,
    side * (0.29 - 0.46 * cast + 0.35 * catchKnee),
    -0.06 * side - 0.23 * turn,
  );
  joint(neck, w, -0.21 - 0.12 * cast + 0.19 * catchKnee, side * (0.13 - 0.24 * open), -0.12 * turn);
  joint(
    head,
    w,
    -0.25 - 0.21 * open + 0.29 * catchKnee,
    side * (0.31 - 0.54 * cast),
    0.14 * side - 0.42 * turn,
  );
  for (const b of m.sides) {
    if (b.s === side) {
      const drive = smooth((t - 0.229) / 0.185);
      const heel = smooth((t - 0.29) / 0.215);
      legs(
        b,
        w,
        1.86 - 2.06 * drive + 0.32 * catchKnee,
        2.28 - 1.97 * heel + 0.26 * catchKnee,
        0.33 - 0.14 * drive,
        0.44 + 0.28 * heel,
        -0.28 + 0.15 * drive,
      );
      armPose(
        b,
        w,
        0.58 - 1.31 * cast + 1.21 * catchKnee,
        0.91 + 0.26 * cast - 0.46 * catchKnee,
        1.25 - 0.82 * open + 1.09 * catchKnee,
        0.11 - 0.14 * open,
        -0.18 + 0.27 * cast - 0.32 * catchKnee,
        1.21 + 0.11 * open - 0.49 * catchKnee,
        0.16 - 0.38 * cast + 0.31 * catchKnee,
      );
    } else {
      const sweep = smooth((t - 0.267) / 0.218);
      const heel = smooth((t - 0.345) / 0.181);
      const stop = smooth((t - 0.491) / 0.168);
      legs(
        b,
        w,
        1.17 - 0.94 * open + 1.46 * catchKnee,
        1.88 - 1.27 * heel + 1.18 * stop,
        0.23 + 0.18 * catchKnee,
        0.57 - 0.31 * stop,
        -0.22,
      );
      armPose(
        b,
        w,
        -0.59 + 2.66 * sweep - 0.64 * stop,
        0.79 + 0.46 * cast - 0.61 * open,
        0.43 + 0.84 * cast - 1.03 * open + 0.44 * stop,
        0.28 - 0.15 * sweep,
        -0.14 - 0.23 * open,
        0.81 + 0.47 * cast - 0.71 * open,
        0.14 + 0.17 * open,
      );
    }
  }
}

// A forward burst drives one shoulder along the line of travel. A
// sideways dodge instead banks across it and fans the legs apart.
function burst(m, side, w) {
  const { hips, spine, chest, neck, head } = m.bones;
  joint(hips, w, 1.43, -0.43 * side, 0.25 * side);
  joint(spine, w, 0.11, 0.31 * side, -0.07 * side);
  joint(chest, w, -0.14, 0.46 * side, -0.17 * side);
  joint(neck, w, -0.37, -0.12 * side);
  joint(head, w, -0.46, -0.21 * side);
  for (const b of m.sides) {
    if (b.s === side) {
      legs(b, w, 1.54, 2.09, 0.39, 0.35, -0.25);
      armPose(b, w, -0.53, 0.77, 0.51, 0.27, -0.13, 1.34, 0.12);
    } else {
      legs(b, w, -0.14, 0.32, 0.17, 0.67);
      armPose(b, w, 2.21, 0.47, 0.58, 0.18, -0.34, 0.62, 0.24);
    }
  }
}

// Flare under the hip line. The legs swing ahead of the belt a little
// later than the shoulders, then one boot drops to meet the next line.
function flare(m, side, w, t) {
  const { hips, spine, chest, neck, head } = m.bones;
  const catchUp = smooth((t - 0.055) / 0.145);
  const recover = smooth((t - 0.205) / 0.235);
  joint(hips, w, -0.49 + 0.92 * recover, -0.36 * side, 0.19 * side);
  joint(spine, w, 0.18, 0.13 * side);
  joint(chest, w, 0.26, 0.31 * side, -0.21 * side);
  joint(neck, w, 0.13 - 0.26 * recover, -0.12 * side);
  joint(head, w, -0.12 - 0.17 * recover);
  for (const b of m.sides) {
    const lead = b.s === side;
    const lift = catchUp * (1 - (lead ? 0.35 : 1) * recover);
    legs(
      b,
      w,
      0.34 + lift * (lead ? 1.23 : 0.63),
      lead ? 1.83 - 0.62 * lift : 0.54 + 0.23 * lift,
      lead ? 0.32 : 0.19,
      0.19 + 0.32 * recover,
    );
    armPose(
      b,
      w,
      lead ? -0.59 + 0.41 * recover : 0.16 + 0.85 * lift,
      lead ? 1.14 : 0.84,
      lead ? 0.34 : 0.92,
      -0.25 + 0.58 * recover,
      0.11,
      0.63,
      -0.18,
      0.17,
    );
  }
}

export function transferPose(m, f, air, evade) {
  const catchWeight = air * f.catchLoad * (1 - f.burst);
  if (catchWeight > 0.001) launch(m, f, catchWeight);
  if (f.releaseAge < 0.86) {
    cast(f.releaseAge, transfer);
    // Preserve the loaded gesture under the start of a new push.
    // A fading gas pulse must not replay that same cast on the exit.
    const continueCast =
      (f.kickThrough || f.barrel || f.jetMove) && f.releaseAge >= f.evadeAge
        ? 1 - smooth(f.evadeAge / (f.barrel ? 0.166 : 0.238))
        : 1 - f.burst;
    const push = transfer.weight * f.releaseDrive * (1 - f.pull) * continueCast * (0.48 + 0.52 * f.clearance);
    if (push > 0.001) release(m, f.releaseSide, push * air, transfer);
  }
  if (f.jetMove) {
    const t = f.evadeAge;
    const end = f.jetStop == null ? 1 : 1 - smooth((t - f.jetStop) / 0.11);
    const w = air * smooth(t / 0.14) * (1 - smooth((t - 0.205) / 0.315)) * end;
    if (f.jetMove === "back") return flare(m, f.evadeSide, w, t);
    return burst(m, f.evadeSide, w);
  }
  if (f.kickThrough) return kickThrough(m, f, air);
  if (f.barrel) {
    const t = f.evadeAge * (f.pike ? 0.78 : 1);
    // Just before the last degree of rotation, a hook may settle the
    // heading in one tick. The limbs are still opening and need their
    // own time to load the line; otherwise the heel teleports to it.
    const brake = f.stopTurn == null ? 1 : 1 - smooth((t - f.stopTurn) / Math.max(0.168, f.settleTurn));
    if (f.pike) {
      const push = smooth((t - 0.013) / 0.13) * (1 - smooth((t - 0.347) / 0.198));
      if (push > 0) somersault(m, f.evadeSide, push * brake * air, t);
      return;
    }
    const exit = smooth((t - 0.047) / 0.15) * (1 - smooth((t - 0.463) / 0.287));
    const tuck = exit * brake * air * (1 - smooth(f.pull) * smooth((t - 0.414) / 0.152));
    if (tuck > 0.001) barrelExit(m, f.evadeSide, tuck, t);
  }
  const jet = air * (1 - f.lateral) * evade * (1 - 0.78 * f.pull);
  if (jet > 0.001) burst(m, f.evadeSide, jet);
}
