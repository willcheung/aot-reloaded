// A line catches the belt first. Watch the target over the lead shoulder,
// keep the other blade wide and let the far boot finish the old arc.
// The controller supplies signed, damped load so swapping sides never
// exchanges the arms or feet in one render.
import { aerialCut } from "../game/strike-drive.mjs";
import { aerial } from "./scout-aerial.mjs";
import { splitRoll, shoulderFlip, openDraw } from "./scout-crossing.mjs";
import { corkPose, disarmPose } from "./corkscrew.mjs";
import { motionTrack } from "./tracks.mjs";
import { followTime, turnPhase } from "../game/flight.mjs";
import { Quaternion } from "three";
import { V, lerp, pi, smooth } from "../shared.mjs";
import { armPose, joint, legs, makeSpin } from "./articulation.mjs";

// A quick attack can interrupt this draw at any point. While waiting
// for the timing cue, let the rear wrist settle after the elbow lifts.
const preparation = motionTrack({
  catch: [
    [0, 0],
    [0.22, 1],
    [0.4, 0.64],
    [0.73, 0.19],
    [1.03, 0.41],
  ],
  draw: [
    [0, 0],
    [0.19, 0.34],
    [0.43, 1],
    [0.73, 0.72],
    [1.22, 0.89],
  ],
  cross: [
    [0, 0],
    [0.22, 0.08],
    [0.41, 0.6],
    [0.61, 1],
    [0.66, 0.96],
    [0.875, 0.06],
    [1.2, 0.41],
  ],
  heel: [
    [0, 0],
    [0.26, 0.21],
    [0.48, 1],
    [0.69, 0.74],
    [0.91, 0.06],
    [1.24, 0.58],
  ],
  twist: [
    [0, 0],
    [0.134, -0.94],
    [0.278, 0.9],
    [0.52, -0.37],
    [0.65, -0.81],
    [0.895, 1],
    [1.17, 0],
  ],
});
// Waiting on a moving target still takes work. Shift the belt, let the
// trailing boot catch up, then re-seat the elbow. Stagger the peaks so
// the three points never settle together, even during the slow cue.
const suspension = motionTrack(
  {
    hip: [
      [0, 0.1],
      [0.43, 0.84],
      [0.68, -1],
      [0.95, 0.04],
      [1.27, 0.79],
      [1.59, -0.77],
      [1.74, -0.59],
      [2, 0.1],
    ],
    elbow: [
      [0, -0.49],
      [0.32, 0.51],
      [0.55, -0.74],
      [0.725, 0.91],
      [1.04, -0.41],
      [1.17, 0.91],
      [1.4, -0.54],
      [1.52, -0.71],
      [1.81, 0.37],
      [2, -0.49],
    ],
    ankle: [
      [0, 0.66],
      [0.28, -0.29],
      [0.52, 0.77],
      [0.75, -0.66],
      [1.08, 0.27],
      [1.19, 0.89],
      [1.46, -0.24],
      [1.69, -0.89],
      [2, 0.66],
    ],
  },
  { loop: true },
);
const prep = {},
  sway = {};
export function readyBlade(m, f, air) {
  const pull = f.prep;
  const w = air * Math.abs(pull) * 0.92;
  if (w < 0.001) return;
  const { hips, spine, chest, neck, head } = m.bones;
  const s = Math.sign(pull);
  const { brace: bend, hangingKnee: hang, torque: bank, low, flank, rush, clearance } = f;
  const { catch: catchLine, draw, heel } = preparation(f.drawAge, prep);
  // Lift the free elbow before the sword comes forward. As a low
  // target passes under the harness, narrow the guard for the draw.
  const thread = 1 - smooth((f.drawAge - 0.159) / 0.109);
  const protect = Math.max(0, 1 - low - flank) * (1 - draw) * (1 - smooth((f.drawAge - 0.24) / 0.21));
  // Opening the guard shifts the hips over the other boot. Once the
  // full draw is held, follow the changing tangent and keep sight of
  // the mark instead of repeating the overhead catch every orbit.
  const hold = smooth((f.drawAge - 0.975) / 0.39);
  suspension(f.drawAge, sway);
  const settle = smooth((f.drawAge - 0.31) / 0.2) * bend;
  // A tightening line tugs the pelvis forward before the upper body
  // catches up. Recoil reverses when the target drops away again.
  const load = settle * (0.58 * (f.tension - 0.13) - 0.92 * f.recoil);
  const shift = settle * sway.hip - 0.7 * load;
  const press = settle * sway.elbow + 0.43 * load;
  const trail = settle * sway.ankle - 0.57 * load;
  // When the reel has nearly stopped, a second pull draws the heel
  // towards the belt before the elbow re-seats. The sight line is
  // steady but the free blade and boot keep crossing under the guard.
  const suspended = settle * (1 - 0.47 * smooth(rush / 0.66)) * Math.max(0, 1 - low - flank);
  const regrip = suspended * (1 - smooth(Math.abs(f.drawAge - 1.276) / 0.245));
  const heelLift = suspended * (1 - smooth(Math.abs(f.drawAge - 1.348) / 0.261));
  const reset = suspended * (1 - smooth(Math.abs(f.drawAge - 1.463) / 0.201));
  const twist = prep.twist + hold * (0.63 * shift + 0.31 * f.sidePull);
  const counter = twist * (1 - 0.5 * flank);
  // Approach the tendon with a side-on crouch. Clear an arm with
  // a high guard and a trailing knee. On a nape run pull both blades
  // above the shoulder line, with the rear elbow still coiled.
  joint(
    hips,
    w,
    0.64 -
      0.37 * bend -
      0.28 * hang +
      0.39 * rush -
      0.42 * low +
      0.36 * flank -
      0.27 * catchLine +
      0.19 * twist -
      0.21 * load,
    s * (0.46 + 0.31 * low + 0.13 * catchLine - 0.39 * flank + 0.14 * twist) - 0.21 * bank,
    s * (-0.49 - 0.19 * clearance + 0.78 * low + 0.33 * flank + 0.26 * draw - 0.28 * twist) +
      0.26 * bank -
      0.14 * shift * s,
  );
  joint(
    spine,
    w,
    0.14 * catchLine - 0.16 * draw + 0.37 * low - 0.11 * twist,
    (0.28 - 0.11 * twist) * s,
    (0.17 - 0.21 * low + 0.15 * twist) * s,
  );
  joint(
    chest,
    w,
    -0.16 + 0.16 * catchLine + 0.11 * load,
    (0.29 - 0.14 * flank + 0.13 * press) * s,
    (0.1 - 0.13 * draw + 0.07 * shift) * s,
  );
  joint(neck, w, -0.12 + 0.09 * low - 0.15 * flank, (-0.35 - 0.11 * press) * s, 0.12 * s);
  joint(
    head,
    w,
    -0.08 + 0.21 * low - 0.16 * flank,
    (-0.48 + 0.29 * flank - 0.16 * low) * s,
    (0.17 - 0.22 * low - 0.14 * draw) * s,
  );
  // Let a high knee clear the reel before a near target swings from
  // one side of the body to the other. Keep the heel folded under.
  const under = (f.travel?.close || 0) * (1 - 0.79 * flank) * (1 - 0.58 * low);
  const armed = (f.highGuard || 0) * smooth(Math.abs(pull) / 0.53);
  const crossed =
    air *
    Math.max(armed, smooth(Math.abs(pull) / 0.93) * prep.cross) *
    Math.max(0, 1 - low - flank) *
    (1 - 0.72 * regrip - 0.37 * reset);
  if (crossed > 0.001) {
    joint(
      hips,
      crossed,
      0.08 + 0.31 * rush - 0.18 * load,
      (0.16 + 0.13 * shift) * s,
      (-0.18 - 0.14 * shift) * s,
    );
    joint(spine, crossed, -0.06 + 0.06 * shift, (0.06 - 0.14 * shift) * s, (0.09 + 0.09 * shift) * s);
    joint(chest, crossed, -0.1 + 0.08 * press, (0.05 + 0.14 * press) * s);
    joint(neck, crossed, -0.09, (-0.11 - 0.11 * press) * s);
    joint(head, crossed, -0.05, -0.12 * s);
  }
  for (const b of m.sides) {
    if (b.s === s) {
      const knee = 1.26 + 0.46 * bend + 0.33 * catchLine - 1.36 * flank - 0.39 * counter - 0.27 * trail;
      const reach =
        1.56 +
        0.54 * bend +
        0.18 * draw -
        1.79 * low -
        0.43 * flank +
        0.42 * (low + flank) * twist +
        0.32 * press;
      const open =
        0.98 + 0.09 * f.recoil - 0.33 * draw + 0.46 * low + 0.35 * flank - 0.24 * twist + 0.19 * trail;
      legs(
        b,
        w,
        knee - 0.74 * heelLift - 0.55 * under,
        1.41 +
          0.46 * bend +
          0.38 * heel -
          1.11 * flank -
          0.26 * counter +
          0.14 * shift -
          0.39 * reset -
          0.24 * under,
        0.193 + 0.18 * low + 0.12 * shift,
        0.41 + 0.15 * trail,
        -0.24,
      );
      armPose(
        b,
        w,
        reach - 1.15 * regrip + 0.28 * reset,
        open + 0.38 * regrip,
        1.36 - 0.57 * bend + 0.28 * draw - 0.36 * low + 0.23 * twist - 0.22 * press + 0.31 * reset,
        0.43 - 0.31 * low - 0.36 * flank,
        -0.49 + 0.31 * low,
        0.72 + 0.37 * draw + 0.18 * low,
        -0.34 + 0.29 * catchLine - 0.22 * flank + 0.13 * trail,
        0.06,
      );
    } else {
      const knee =
        -0.32 + 0.31 * hang + 0.38 * catchLine + 1.28 * flank + 0.72 * low + 0.61 * twist + 0.22 * trail;
      const ankle = 0.42 + 0.29 * hang + 0.48 * heel + 0.88 * flank + 0.69 * low + 0.37 * twist - 0.2 * shift;
      const reach =
        0.72 + 0.47 * bend - 0.42 * catchLine + 0.6 * low - 1.41 * flank + 0.52 * twist - 0.27 * press;
      const open = 0.97 - 0.52 * draw + 0.67 * flank - 0.21 * twist - 0.16 * trail;
      const fold = 0.51 + 0.59 * draw - 0.37 * flank + 0.22 * twist + 0.17 * press;
      legs(
        b,
        w,
        knee + 0.56 * reset,
        ankle + 0.87 * heelLift,
        0.25 + 0.16 * draw - 0.09 * shift,
        0.59 - 0.12 * trail,
        -0.13,
      );
      armPose(
        b,
        w,
        reach + 0.43 * regrip - 0.91 * reset + 0.24 * (1 - flank) * (1 - draw) + 0.32 * protect,
        open +
          0.46 * heelLift +
          0.41 * reset +
          (0.43 + low * (0.59 * thread - 0.48)) * (1 - flank) * (1 - 0.79 * draw) +
          0.68 * protect,
        fold + 0.39 * reset - 0.53 * regrip + 0.38 * (1 - draw) * (1 - flank) + 0.54 * protect,
        -0.06 + 0.34 * flank + (0.25 + 0.12 * low) * (1 - draw) * (1 - flank) - 0.31 * low * (1 - thread),
        -0.33 + 0.34 * flank,
        0.77 + 0.36 * flank,
        0.07 + 0.21 * draw - 0.13 * trail,
      );
    }
    // Cross over the crown. The second edge is a palm's width
    // farther forward so the steels pass without intersecting.
    if (crossed > 0.001) {
      if (b.s === s)
        armPose(
          b,
          crossed,
          1.51 + 0.31 * press,
          0.34 + 0.1 * trail,
          1.61 - 0.19 * press,
          0.62,
          -0.28,
          0.05,
          -0.4 + 0.11 * trail,
          -0.1,
        );
      else
        armPose(
          b,
          crossed,
          1.48 - 0.24 * press,
          0.36 - 0.12 * trail,
          1.34 + 0.16 * press,
          0.6,
          -0.6,
          -0.04,
          -0.41 - 0.08 * trail,
          -0.05,
        );
    }
  }
  // Chase a falling target head first. An arm parry still needs the
  // high shoulder, even when its target is below the horizon.
  const dive = w * (f.travel?.dive || 0) * (1 - 0.93 * flank);
  if (dive > 0.001) {
    joint(hips, dive, 1.24 + 0.27 * rush, 0.27 * s, -0.35 * s);
    joint(spine, dive, 0.23, 0.15 * s, 0.22 * s);
    joint(chest, dive, 0.14, 0.21 * s, -0.06 * s);
    joint(neck, dive, -0.32, -0.23 * s);
    joint(head, dive, -0.22, -0.17 * s);
    for (const b of m.sides) {
      if (b.s === s) {
        legs(b, dive, 0.76 - 0.32 * draw, 1.25 - 0.43 * heel, 0.11, 0.53);
        armPose(b, dive, 1.27 + 0.35 * twist, 1.1, 1.03, 0.44, -0.29, 0.86, -0.32, -0.04);
      } else {
        legs(b, dive, -0.19 + 0.18 * heel, 0.29 + 0.31 * heel, 0.12, 0.68);
        armPose(b, dive, -0.58 + 0.33 * draw, 1.41, 0.61, 0.16, 0.1, 0.97, 0.17);
      }
    }
  }
  // Fold over the hip reels in focus, loading the inside knee first.
  // The leading arm stays free for the blade solver as the cable releases.
  const loadKnee = w * (f.focusLoad || 0) * (1 - flank) * (1 - low);
  if (loadKnee > 0.001) {
    const inside = m.sides[s > 0 ? 1 : 0];
    const outside = m.sides[s > 0 ? 0 : 1];
    joint(hips, 0.34 * loadKnee, 0.87 + 0.26 * low, 0.52 * s, -0.72 * s);
    joint(spine, 0.41 * loadKnee, 0.24, 0.13 * s, -0.19 * s);
    joint(head, 0.42 * loadKnee, -0.49, -0.39 * s, 0.29 * s);
    legs(inside, (0.47 + 0.43 * armed) * loadKnee, 1.56, 2.12, 0.41, 0.48);
    legs(outside, (0.48 + 0.43 * armed) * loadKnee, -0.52 + 0.72 * low, 0.46 + low, 0.22, 0.55);
  }
  // A short reel stays coiled on the striking side. A longer line
  // gives the trailing edge time to clear the hips and fan out.
  const open =
    w *
    (f.openGuard || 0) *
    smooth((f.drawAge - (f.assisted ? 0.27 : 0.87)) / 0.2) *
    Math.max(0, 1 - low - flank - dive);
  if (open > 0.001) openDraw(m, s, open, shift, trail);
  // As the hindquarters rise under the wire, open the free elbow and
  // tuck the trailing heel. The striking hand stays loaded.
  const guard = f.travel?.haunch?.value.y || 0;
  if (guard > 0.001) {
    const free = m.sides[s > 0 ? 0 : 1];
    legs(free, w * guard, 0.45, 1.88, 0.28, 0.34, -0.12);
    armPose(free, w * guard, 1.94, 1.73, 1.02, 1.31, 0.14, 0.92, -0.2, -0.04);
  }
}

const window = (t, a, b, c, d) => smooth((t - a) / (b - a)) * (1 - smooth((t - c) / (d - c)));

// Use the belt as a pivot. Pull the knees up in sequence, then extend
// the leading boot to slow rotation and catch the new flight direction.
function shape(m, t, d, w, action) {
  const { hips, spine, chest, neck, head } = m.bones;
  const fold = window(t, 0.08, 0.43, 0.51, 0.89);
  const spot = smooth((t - 0.42) / 0.41);
  const fan = window(t, 0.34, 0.75, 0.82, 1.08);
  const limbCut = action?.zone > 0 && action.zone <= 4;
  const low = limbCut && action.zone <= 2 ? 1 : 0;
  const high = limbCut && !low ? 1 : 0;
  const whip = window(t, 0.11, 0.39, 0.49, 0.82);
  const spread = window(t, 0.54, 0.81, 0.93, 1.12);
  joint(
    hips,
    w,
    0.74 - 0.51 * fold + 0.36 * fan + 0.15 * high * whip,
    d * (-0.44 + 0.86 * fold - 0.28 * spot - 0.28 * low * fan),
    d * (0.54 - 0.42 * fold - 0.33 * spot),
  );
  joint(spine, w, 0.43 * fold - 0.13 * fan, d * (-0.31 + 0.37 * spot - 0.15 * whip), -0.13 * d);
  joint(chest, w, 0.17 * fold - 0.12 * spot, d * (-0.18 + 0.26 * spot), d * (0.1 - 0.24 * fan));
  joint(neck, w, -0.17 + 0.22 * fold - 0.14 * spot, d * (0.29 - 0.42 * spot), -0.08 * d);
  joint(head, w, -0.14 + 0.18 * fold - 0.27 * spot, d * (0.39 - 0.54 * spot), -d * 0.15 * fan);
  for (const limb of m.sides) {
    const lead = limb.s === d;
    const kick = lead ? window(t, 0.106, 0.485, 0.54, 0.86) : window(t, 0.05, 0.35, 0.51, 1.03);
    const heel = lead ? window(t, 0.143, 0.512, 0.585, 0.94) : window(t, 0.13, 0.45, 0.57, 1.06);
    legs(
      limb,
      w,
      lead
        ? -0.24 + 1.97 * kick - 0.08 * fan + 0.6 * low * spread
        : 0.65 + 1.25 * kick - 0.13 * fan + 0.32 * high * fan,
      lead ? 0.34 + 1.79 * heel + 0.35 * low * fan : 1.06 + 1.14 * heel - 0.35 * low * spread,
      0.21 + 0.24 * fan + 0.14 * kick,
      lead ? 0.68 : 0.31,
      -0.17,
    );
    if (lead)
      armPose(
        limb,
        w,
        0.43 + 0.31 * fold - 0.81 * spot + 0.33 * high * whip,
        0.59 + 0.86 * fan - 0.32 * low * spread + 0.22 * low * whip,
        0.32 + 0.88 * fold,
        -0.29 + 0.4 * spot + 0.34 * whip,
        0.02 - 0.27 * fan,
        0.57 + 0.79 * spot,
        0.34 - 0.41 * spot - 0.26 * whip,
      );
    else
      armPose(
        limb,
        w,
        -0.82 + 0.51 * fold + 0.27 * spot + 0.94 * spread,
        1.31 - 0.69 * fold + 0.49 * fan,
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
const wheel = makeSpin(aerial, 1, () => z, 1);
const split = makeSpin(splitRoll, 1, () => z, 1);
const pitch = new V(1, 0, 0);
const flip = makeSpin(shoulderFlip, 1, () => pitch, 1);
const axis = new V(),
  q = new Quaternion();

export function followThrough(m, f, a, turn) {
  if (!a?.exit) return 0;
  const t = turnPhase(a);
  if (t <= 0 || t >= followTime.settle) return 0;
  // Let a new line load the hip as soon as the edge clears the
  // target. Keep any committed rotation on its original world axis.
  const wait = a.exit.roll ? 0.34 : 0.115;
  const carry =
    a.redirect == null ? 1 : 1 - smooth((a.age - Math.max(a.redirect, a.duration + wait)) / 0.284);
  const w = window(t, 0, aerialCut(a) ? 0.35 : 0.245, 0.68, followTime.settle) * f.weight * carry;
  const d = a.exit.side;
  const spin = a.exit.roll;
  const full = spin && !a.zone && a.move === "strike" && a.clearance >= 0.73;
  const braking = (full || a.exit.cork || a.exit.sweep) && a === f.action ? 0.198 : 0.135;
  const recover = a.cancel == null ? 1 : 1 - smooth((a.age - a.cancel) / braking);
  if (a.exit.cork || a.exit.sweep) {
    const stop = a.cancel == null ? null : turnPhase(a, a.cancel);
    const pivot = turn || m.bones.hips.quaternion;
    if (a.exit.sweep) disarmPose(m, pivot, d, t, w * recover, stop, braking / followTime.turn);
    else corkPose(m, pivot, d, t, w, stop, braking / followTime.turn, true);
    return w * recover;
  }
  const somersault = full && a.launch === "flip";
  const curve = !full ? roll : somersault ? flip : a.wide ? split : wheel;
  if (somersault) shoulderFlip(m, t, d, w * recover);
  else if (full) (a.wide ? splitRoll : aerial)(m, t, d, w * recover);
  else shape(m, spin ? t : 0.71 * t + 0.16, d, w * recover * (spin ? 1 : 0.87), a);
  // Keep the axis in the outgoing world direction while the head and
  // pelvis turn independently. Never rotate the camera with the body.
  const phase = spin ? curve.phase(t) : -1.04 * carry * window(t, 0, 0.35, 0.42, 1.02);
  const complete = spin && a.cancel != null && curve.phase(turnPhase(a, a.cancel)) > pi;
  const angle = lerp(phase, complete ? 2 * pi : 0, 1 - recover);
  axis.copy(a.exit.axis);
  // Tip across the release tangent for a front flip. Keep part of the
  // blade-side bank so the trailing knee clears the near shoulder.
  if (somersault) axis.applyAxisAngle(y, 1.13 * d);
  axis.y *= 0.11;
  axis.normalize().applyAxisAngle(y, f.yaw - pi);
  const pivot = spin && turn ? turn : m.bones.hips.quaternion;
  pivot.premultiply(q.setFromAxisAngle(axis, d * angle));
  return w * recover;
}
