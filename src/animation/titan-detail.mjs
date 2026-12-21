import { forwardGait, freeArms } from "./titan-run.mjs";
import { fitLeg } from "./fit-leg.mjs";
import { flexTitan } from "./titan-muscles.mjs";
import { clamp, smooth, lerp } from "../shared.mjs";
import { foldedDigits, pointsWithIndex } from "./digits.mjs";
import { settlePads } from "./load-pads.mjs";
import { curve, motionTrack } from "./tracks.mjs";
import { releaseTime } from "./titan-specials.mjs";
import { curlFingers, throwingDigits } from "./boulder.mjs";
import { Quaternion } from "three";
import { pawFloor } from "../characters/claw-shape.mjs";
import { ballRatio } from "../characters/foot-shape.mjs";
import { armVolume, shoulderCap } from "./arm-volume.mjs";

const arriving = new Quaternion();
function pose(bone, x, y, z, weight) {
  if (weight < 1) arriving.copy(bone.quaternion);
  bone.rotation.set(x, y, z);
  if (weight < 1) bone.quaternion.slerp(arriving, 1 - weight);
}

// Coordinates are relative to release. On a grab the index finger
// opens first. The little finger closes first and the thumb locks last.
const grab = curve([
  [-1, 0],
  [-0.57, 0.08],
  [-0.21, 0.68],
  [0.15, 0.94],
  [0.35, 1],
  [0.53, 0.04],
  [0.69, 0.012],
  [0.88, 0.24],
  [1, 0],
]);
const emit = curve([
  [-1, 0],
  [-0.42, 0.21],
  [-0.05, 0.09],
  [0.22, 0.85],
  [0.44, 1],
  [0.65, 0.92],
  [0.87, 0.42],
  [1, 0],
]);
const aim = curve([
  [-1, 0],
  [-0.51, 0.32],
  [-0.19, 1],
  [0.02, 0.91],
  [0.32, -0.36],
  [0.59, -0.67],
  [0.89, 0.18],
  [1, 0],
]);
const spring = motionTrack({
  spread: [
    [0, 0],
    [0.21, 0.75],
    [0.39, 1],
    [0.59, 0.41],
    [0.84, 0],
  ],
  curl: [
    [0, 0],
    [0.22, -0.13],
    [0.46, 0.15],
    [0.58, 0.68],
    [0.65, 0.43],
    [0.81, 0],
  ],
});
const tips = {};

function talons(m, side, p, time, weight) {
  const { s, claws } = side;
  const { walk = 0, phase = 0, guardSide = 0, cover = 0, punch = 0 } = p;
  // The load-bearing paw retains its exact contact plane. The recovering
  // paw folds first, then spreads the pads and opens to catch the ground.
  const clear = walk * Math.max(0, -s * Math.cos(phase)) ** 2;
  const tuck = Math.max(0, -s * Math.sin(phase));
  const curl = clear * (0.084 + 0.23 * tuck);
  const guard = s === guardSide ? cover : 0;
  const slash = s === (p.link === 2 ? -1 : 1) ? Math.sin(punch * Math.PI) ** 2 : 0;
  // During a shoulder dip or the first step away from the crouch,
  // the wrist can still be down when the stride clock says swing.
  const ground = p.steps?.[side.hand.name]?.lift || 0;
  const room = smooth((pawFloor(m, side, true) - ground) / (72 * m.scale * m.root.scale.y));
  for (let j = 0; j < claws.length; j++) {
    const k = (j - 2) / 2;
    const leap = spring(time + k * 0.017 - s * 0.015, tips);
    const spread = 0.16 * leap.spread + 0.046 * clear + 0.099 * guard + 0.12 * slash;
    pose(
      claws[j],
      (leap.curl + curl + 0.19 * guard + 0.34 * slash) * (1 - 0.31 * k * k) * room,
      s * k * spread * room,
      s * k * spread * 0.42 * room,
      weight,
    );
  }
}

function digitPose(digit, s, j, open, close, weight) {
  const { tight, thumb, knuckle, tip } = digit;
  if (thumb) {
    pose(
      knuckle,
      -(tight ? 1.19 : 0.264) * open,
      s * (tight ? 0.18 : -0.165) * open,
      s * (tight ? 0.1 : 0.24) * open,
      weight,
    );
    return;
  }
  const fan = (j - 1.5) * 0.137 * Math.max(0, open);
  const [base, bend, last] = digit.extend;
  if (open >= 0) {
    pose(knuckle, fan, 0, s * base * open, weight);
    pose(tip, 0, 0, s * bend * open * (1 - 0.036 * j), weight);
    pose(digit.pad, 0, 0, s * last * open * (1 - 0.051 * j), weight);
  } else {
    const [target, middle, pad] = foldedDigits[j].extend;
    const closeBy = s * Math.min(1, -open * (0.91 + 0.61 * close));
    pose(knuckle, 0, 0, (base - target) * closeBy, weight);
    pose(tip, 0, 0, (bend - middle) * closeBy, weight);
    pose(digit.pad, 0, 0, (last - pad) * closeBy, weight);
  }
}

function gesture(m, side, t, p, time, weight) {
  const { s, fingers } = side;
  // The stone and hammer both have custom mirrored pad constraints.
  if (!fingers.length || fingers[0].links || fingers[0].release) return;
  const { walk = 0, phase = 0, run = 0, cover = 0, swat = 0, punch = 0, block = 0, hit = 0 } = p;
  const guard = p.guardSide === s ? cover : 0;
  const attack = m.id === "attack";
  const female = m.id === "female";
  const giant = m.id === "colossal";
  const swing = s * Math.sin(phase - 0.83);
  const normal = m.profile.normal;
  const point = pointsWithIndex(m.profile, s);
  const tight = fingers[0].tight;
  const relax = tight ? forwardGait(m.id, p) * freeArms(p) * (1 - guard) : 0;
  const fist = (p.link === 2 ? -1 : 1) === s;
  const close = fist && !p.kick ? smooth(punch / 0.22) * (1 - smooth((punch - 0.65) / 0.33)) : 0;
  for (let j = 0; j < fingers.length; j++) {
    const { thumb } = fingers[j];
    const order = thumb ? -1.5 : j - 1;
    const rest = Math.sin(2.28 * t + 0.55 * s - 0.43 * j);
    // Cue the thumb ahead on opening. Release the tips a few frames
    // later than their knuckles. The delay reverses as the hand closes.
    const beat = time - order * 0.019 * (1 - 2 * smooth((time - 0.19) / 0.19));
    let open = 0;
    if (giant) open = 0.47 + 0.084 * rest + 0.126 * walk * swing;
    else if (point) {
      // Only point on the upbeat of the skip. A loose hand takes
      // the weight of the backward swing, then spreads to balance
      // the other arm's grab. Keep the thumb across the bent fingers.
      const flick = walk * (0.5 + 0.5 * s * Math.sin(phase - 0.52 - 0.11 * j));
      const hook = 0.074 * rest + 0.37 * flick;
      open = j === 0 ? hook - 0.42 : thumb ? hook - 0.77 : 0.498 - hook - 0.069 * j;
      if (s < 0) {
        const counter = Math.min(1, 0.84 * clench(time) + 0.81 * emit(beat));
        open = lerp(open, j === 0 ? -0.151 : 0.791 - 0.076 * j, counter);
      }
    } else if (normal) open = (tight ? 0.064 : 0) + 0.093 * rest + 0.23 * swing * walk;
    else if (female) open = 0.043 * (1 + rest) + 0.049 * swing * walk;
    else if (tight) open = (0.064 + 0.045 * rest + 0.096 * swing * walk) * (1 - run);
    else open = 0.091 * rest + 0.24 * swing * walk;
    if (((attack || normal) && s > 0) || (p.highSnatch && s < 0 && (p.wind || p.smash))) {
      const lead = s < 0 ? 0.09 : 0;
      const take = grab(beat + lead);
      const hold = smooth((time + lead - 0.29) / 0.26) * (1 - smooth((time + lead - 0.69) / 0.28));
      open = lerp(open, 1, take) * (1 - hold) - (tight ? 0 : 0.69) * hold;
    } else if (giant) open = lerp(open, 1, emit(beat));
    else if (m.id === "war" || m.id === "beast") open += aim(beat) * 0.87;
    else if (female && s > 0) open += 0.59 * emit(beat);
    else if (m.id === "armored" && s < 0) open += 0.38 * emit(beat);
    // Loose hook at a walk. Curl as the elbow drives, before the
    // punching hand tenses or the supporting hand takes the guard.
    open += relax * (0.32 - 0.195 * run + 0.057 * swing - 0.024 * order);
    open = lerp(open, tight ? 0 : -0.67, close);
    open = lerp(open, female ? 0.42 : 0.08, block);
    open = lerp(open, 0.43, hit);
    if (p.brace && p.guardSide !== s) {
      const spread = female ? 0.57 - 0.23 * p.brace.turn : giant ? 0.73 : 0.025;
      open = lerp(open, spread, cover);
    }
    open = lerp(open, 0.71 + 0.21 * swat, guard);
    if (p.intercept?.side === s) {
      const a = p.intercept;
      const spread = female ? 0.91 : giant ? 0.97 : m.id === "beast" ? 0.75 : 0;
      open = lerp(open, spread, Math.max(a.load, a.drive, a.follow));
    }
    open = clamp(open, tight ? 0 : -0.78, 1);
    if (point && thumb) {
      const curl = Math.max(0, -open);
      pose(fingers[j].knuckle, 0.84 * curl - 0.129 * open, 0.12 * s * curl, -0.24 * s * curl, weight);
    } else digitPose(fingers[j], s, j, open, close, weight);
  }
}

// An interrupted strike can still be unloading as the hit lands. Layer
// the startle over that blend so its first frames don't get swallowed.
function recoilHands({ s, fingers }, p, { kind, side, shock, cover }) {
  const first = fingers[0];
  if (!first || first.release) return;
  const free =
    (1 - (p.guardSide === s ? p.cover || 0 : 0)) * (1 - Math.max(p.wind || 0, p.smash || 0, p.block || 0));
  if (free <= 0) return;
  const near = s === side;
  const face = kind === "face";
  const arm = kind === "arm";
  const knee = kind === "leg" && near;
  const spill = kind === "leg" ? (near ? 0.66 : 1) : near ? 1 : 0.48;
  const flinch = free * spill * shock;
  const hold = free * cover * (face ? (near ? 1 : 0.22) : arm || knee ? 1 : 0);
  if (first.links) {
    // An empty throwing hand can cup the opposite forearm. The
    // boulder's own link rotations take priority as soon as it loads.
    if (p.show || p.wind || p.smash || p.punch || !arm || !hold) return;
    for (let j = 0; j < fingers.length; ++j) {
      const { links, thumb } = fingers[j];
      const { joints } = throwingDigits[j];
      const curl = (near ? 0.19 : 0.38) + (thumb ? -0.063 : 0.027 * j);
      for (let i = 0; i < links.length; ++i) links[i].quaternion.slerp(joints[i].fist, curl * hold);
    }
    return;
  }
  for (let j = 0; j < fingers.length; ++j) {
    const digit = fingers[j];
    const lag = digit.thumb ? 0.13 : 0.082 * j;
    if (flinch > 0) digitPose(digit, s, j, 1, 0, smooth((flinch - lag) / (1 - lag)));
    if (hold <= 0) continue;
    const amount = smooth((hold - lag) / (1 - lag));
    if (arm && !digit.thumb) {
      // Even a pointing or tightly clenched hand should slacken here.
      // Curl the sound hand from the little finger around the forearm.
      const [base, bend, last] = digit.extend;
      const palm = near ? 0.16 + 0.042 * j : 0.238 + 0.045 * j;
      const middle = near ? 0.53 + 0.068 * j : 0.91 + 0.069 * j;
      const tip = near ? 0.28 + 0.043 * j : 0.52 + 0.072 * j;
      pose(digit.knuckle, (j - 1.5) * (near ? 0.049 : 0.016), 0, s * (base - palm), amount);
      pose(digit.tip, 0, 0, s * (bend - middle), amount);
      pose(digit.pad, 0, 0, s * (last - tip), amount);
      continue;
    }
    // Palm over eyes. Leave a small gap between index and middle
    // fingers. The little finger curls back first at the cheek.
    const shield = digit.thumb ? 0.84 : 1 - 0.028 * j * j;
    const thumb = near ? (first.tight ? 0.74 : 0.34) : 0.92;
    const open = face ? shield : knee ? shield * 0.91 : thumb;
    digitPose(digit, s, j, open, 0, amount);
  }
}

// The ends follow the head, shoulders and changing wind. Driven from
// pose signals rather than history, so seeking or freezing is repeatable.
const whip = curve([
  [-1, 0],
  [-0.7, -0.11],
  [-0.35, 0.18],
  [0.01, -0.51],
  [0.29, 1],
  [0.47, 0.61],
  [0.69, -0.42],
  [0.83, 0.21],
  [1, 0],
]);

// The short ruff trails the opening jaw and swings back as the
// teeth close. The longer cheek locks are attached to the skull.
const jawFlick = curve([
  [-1, 0],
  [-0.45, -0.12],
  [0.08, 0.11],
  [0.41, -0.27],
  [0.665, 0.253],
  [0.84, -0.091],
  [1, 0],
]);

const exhale = curve([
  [-1, 0],
  [-0.49, 0.24],
  [-0.18, 0.054],
  [0.07, 0.18],
  [0.34, 0.96],
  [0.49, 1],
  [0.75, 0.37],
  [1, 0],
]);
const clench = curve([
  [-1, 0],
  [-0.5, 0.35],
  [-0.12, 1],
  [0.21, 0.91],
  [0.56, 0.43],
  [1, 0],
]);

// The loose crowd faces keep their individual resting expressions. Brow
// lift leads the reach, the cheek then sets as the mandible drops. Bank's
// tongue follows the lower jaw with a delayed sideways swing.
function expression(m, t, p, time, fall, weight) {
  const { browLeft, browRight, tongue } = m.bones;
  if (!browLeft) return;
  const { phase = 0, walk = 0 } = p;
  const { face, gait } = m.profile;
  const breath = Math.sin(t * 2.62 + 1.31 * face);
  const settle = fall
    ? 1 - smooth(fall.age / (0.51 * fall.tempo))
    : p.rise
      ? smooth(p.rise.age / p.rise.duration)
      : 1;
  const raise = (gait === "Trudge" || gait === "Pout" ? -1 : 1) * (0.052 * breath + 0.21 * clench(time));
  const pull = 0.111 * exhale(time) - raise - 0.062 * walk * Math.cos(phase * 2 - 0.417);
  const tilt = 0.052 * Math.cos(phase - 0.83) * walk + 0.059 * Math.sin(1.92 * t + face);
  pose(browLeft, 0, 0, (-pull + tilt) * settle, weight);
  pose(browRight, 0, 0, (pull + tilt) * settle, weight);
  if (tongue) {
    const arc = 0.106 * walk * Math.cos(phase * 2 - 1.63) - 0.19 * whip(time) + 0.042 * breath;
    const swing = 0.191 * walk * Math.sin(phase - 0.813) + 0.194 * whip(time);
    pose(tongue, arc * settle, swing * settle, -0.53 * swing * settle, weight);
  }
}
// A shout for the grab, a restrained breath for the kick and rush.
// War Hammer's shell stays fixed. Jaw's bite uses a gameplay anchor.
const opening = { attack: 0.26, beast: 0.17, colossal: 0.265, female: 0.065, armored: 0.044 };
function effort(m, t, p, time, fall, weight) {
  if (m.profile.normal) return expression(m, t, p, time, fall, weight);
  const { jawFlex, browLeft, browRight, beard } = m.bones;
  if (!jawFlex) return;
  const { phase = 0, walk = 0, run = 0, hit = 0, punch = 0, cover = 0, block = 0 } = p;
  const giant = m.id === "colossal";
  const air = 0.5 + 0.5 * Math.sin(t * (giant ? 1 : 1.82) + 0.3);
  const impact = Math.sin(punch * Math.PI) ** 2;
  const force = Math.max(giant ? emit(time) : exhale(time), p.intercept?.follow || 0);
  const breath = air * (0.044 + 0.106 * run);
  const rest = fall
    ? smooth(fall.age / (0.56 * fall.tempo))
    : p.rise
      ? 1 - smooth(p.rise.age / p.rise.duration)
      : 0;
  const exertion = Math.max(force, 0.63 * impact, 0.68 * hit) + breath * (1 - force);
  const tension = Math.max(0.86 * impact, hit, clench(time), 0.67 * cover, 0.58 * block);
  const strain = (0.15 * air + 0.85 * tension) * (1 - rest);
  const angle = opening[m.id] * lerp(exertion, 0.33, rest);
  pose(jawFlex, angle, 0, 0, weight);
  pose(browLeft, 0, 0, -0.154 * strain, weight);
  pose(browRight, 0, 0, 0.178 * strain, weight);
  if (beard) {
    const lag =
      0.088 * walk * Math.cos(2 * phase - 0.61) + 0.042 * Math.cos(2 * t) + 0.22 * whip(time) + 0.29 * impact;
    const side = 0.108 * walk * Math.sin(phase - 0.79) + 0.17 * whip(time) + 0.19 * hit;
    pose(
      beard,
      (-1.38 * angle - 0.72 * lag) * (1 - rest),
      0.51 * side * (1 - rest),
      side * (1 - rest),
      weight,
    );
    // The thick outer coat follows the shoulder a beat late. At
    // release, one side fans back as the other wraps forward.
    const drift = 0.169 * whip(time - 0.142 * (1 - time * time));
    const arm = p.link === 2 ? -1 : 1;
    const stride = 0.129 * walk * Math.sin(phase - 0.82);
    const lift = 0.094 * walk * Math.cos(2 * phase - 0.773) + 0.027 * air;
    const check = p.intercept;
    const toss =
      drift + 0.154 * impact * arm + (check ? check.side * (0.14 * check.load - 0.19 * check.follow) : 0);
    for (const s of [-1, 1]) {
      pose(
        m.bones["mantle" + s],
        (0.58 * s * toss + 0.071 * hit) * (1 - rest),
        (toss + stride - 0.181 * hit) * (1 - rest),
        (lift + 0.118 * hit + Math.abs(toss) * (s === arm ? 0.95 : 0.46)) * s * (1 - rest),
        weight,
      );
    }
  }
}

// The jaw drops on impact, then sets as the arm comes up. Pinch the
// brow on the struck side harder without displacing either iris.
function grimace({ id, bones }, { kind, side, shock, cover }) {
  const { jawFlex, browLeft, browRight, beard, hairLeft, hairRight, hairBack } = bones;
  const struck = kind === "face";
  const gain = struck ? 1 : kind === "nape" ? 0.91 : kind === "arm" ? 0.78 : 0.68;
  const impulse = gain * shock;
  const brace = (struck ? 0.96 : 0.68) * cover;
  if (jawFlex) {
    const gasp = Math.max(0.124, opening[id] + 0.043);
    pose(jawFlex, gasp, side * 0.017, -side * 0.025, impulse);
    pose(jawFlex, gasp * 0.18, 0, side * 0.018, brace);
    if (beard) pose(beard, -0.39, side * 0.22, side * 0.31, impulse);
  }
  if (browLeft) {
    const pinch = Math.max(impulse, brace);
    pose(browLeft, 0, 0, side < 0 ? -0.335 : -0.185, pinch);
    pose(browRight, 0, 0, side > 0 ? 0.335 : 0.185, pinch);
  }
  if (hairBack) {
    const snap = (struck ? -0.21 : 0.19) * side;
    pose(hairLeft, 0.16, -0.66 * snap, snap - 0.21, impulse);
    pose(hairRight, 0.22, -0.66 * snap, snap + 0.18, impulse);
    pose(hairBack, struck ? -0.29 : 0.33, -0.66 * snap, snap, impulse);
  }
}

function hair(m, t, p, time, fall, weight) {
  const { hairLeft, hairRight, hairBack, hairFront, ruff, crest } = m.bones;
  if (!hairBack) return;
  const { phase = 0, walk = 0, run = 0, hit = 0, punch = 0, balance } = p;
  const rise = p.rise;
  const moving = fall
    ? 1 - smooth(fall.age / (0.62 * fall.tempo))
    : rise
      ? smooth(rise.age / rise.duration)
      : 1;
  const lift =
    Math.sin(phase * 2 - 1.41) * 0.084 * walk + (walk * 0.091 + run * 0.209) + 0.104 * (balance?.lean || 0);
  const cut = Math.sin(punch * Math.PI * 2) * Math.sin(punch * Math.PI) * (p.link === 2 ? -1 : 1);
  const intercept = p.intercept;
  const hook = intercept
    ? intercept.side * (0.12 * intercept.load - 0.241 * intercept.follow + 0.117 * intercept.drive)
    : 0;
  const flick = 0.35 * whip(time) + 0.22 * cut + hook;
  const side = 0.065 * Math.cos(phase - 0.51) * walk + (balance?.bank || 0) * 0.152;
  const air = moving * (lift + flick * 0.61 - hit * 0.25 + 0.024 * Math.sin(2.5 * t));
  const sweep = moving * (side + flick * 0.77 + 0.024 * Math.sin(1.72 * t));
  const fan = moving * (0.56 * Math.abs(flick) + 0.073 * walk);
  pose(hairBack, air + 0.046 * moving * walk * Math.sin(phase * 2 - 0.83), -sweep * 0.65, sweep, weight);
  pose(hairLeft, air * 0.72, -sweep * 0.72, 0.89 * sweep - fan, weight);
  pose(hairRight, air * 0.79, -sweep * 0.67, 0.94 * sweep + fan, weight);
  if (hairFront) pose(hairFront, air * 0.19, -sweep * 0.31, sweep * 0.57, weight);
  if (m.bones.endsLeft) {
    // Take up the turn at the roots, then let the ends overtake them
    // as the head brakes. The delay vanishes at either end of the clip.
    const delayed = whip(time - 0.109 * (1 - time * time));
    const drag = delayed - whip(time);
    const recoil = moving * (0.493 * drag + 0.144 * delayed + 0.166 * cut - 0.193 * hit);
    const curl = moving * (0.084 * Math.sin(t * 2.1) + walk * 0.189 * Math.sin(phase * 2 - 2.3));
    const flare = moving * (m.id === "female" ? 0.221 : 0.132) * Math.abs(delayed);
    const stroke = recoil + 1.24 * side * moving;
    const { endsLeft, endsRight, endsBack, endsFront } = m.bones;
    pose(endsLeft, 0.47 * recoil + curl, -0.48 * stroke, 0.78 * stroke - flare, weight);
    pose(endsRight, -0.36 * recoil + curl, -0.57 * stroke, 0.83 * stroke + flare, weight);
    pose(endsBack, 0.65 * recoil + curl, -0.72 * stroke, stroke, weight);
    pose(endsFront, 0.039 * recoil - 0.18 * curl, -0.12 * stroke, 0.22 * stroke, weight);
  }
  if (crest) {
    // The crown folds back during takeoff, then clears the shoulders
    // with a smaller rebound than the long locks beside the jaw.
    const lag = whip(time - 0.104 * (1 - time * time));
    const pitch = moving * (0.238 * lag - 0.094 * whip(time) + 0.065 * walk * Math.sin(2 * phase - 1.8));
    pose(crest, pitch + air * 0.26, -0.6 * sweep, 0.47 * sweep, weight);
  }
  if (ruff) pose(ruff, air * 0.58 - fan + moving * jawFlick(time), sweep * 0.43, -sweep * 0.67, weight);
}

function articulate(m, t, p, fall, weight) {
  const time = releaseTime(p);
  hair(m, t, p, time, fall, weight);
  effort(m, t, p, time, fall, weight);
  if (!fall && !p.rise && m.id === "beast") {
    const { phase = 0, walk = 0, block = 0, hit = 0, punch = 0 } = p;
    const other = p.link === 2 || p.kick;
    const swing = walk * (0.61 + 0.304 * Math.sin(phase - 0.69) + 0.074 * Math.sin(2 * phase - 1.19));
    const guard = other ? 0.89 * Math.sin(punch * Math.PI) ** 2 : 0;
    const release = 1 - smooth((p.wind || 0) / 0.19) * (1 - smooth(((p.smash || 0) - 0.63) / 0.36));
    const free = p.guardSide === 1 ? 1 - (p.cover || 0) : 1;
    const spread = p.intercept?.side === 1 ? Math.max(p.intercept.load, p.intercept.drive) : 0;
    const relax = Math.max(spread, swing, guard, block, hit * 0.73) * release * free;
    curlFingers(m.sides[1], p.wind, p.smash, p.show, weight, other ? 0 : punch, relax);
  }
  for (const side of m.sides) {
    if (side.claws) {
      if (fall || p.rise) for (const claw of side.claws) claw.quaternion.identity();
      else talons(m, side, p, time, weight);
    } else if (!fall && !p.rise) gesture(m, side, t, p, time, weight);
    else {
      for (const digit of side.fingers) {
        if (digit.pad) digit.pad.rotation.z = digit.tip.rotation.z * 0.65;
      }
      // A hand already open at release carries its gesture into the fall.
      const live = fall
        ? 1 - smooth(fall.age / (fall.tempo * 0.18))
        : smooth((p.rise.age / p.rise.duration - 0.81) / 0.19);
      if (live) gesture(m, side, t, p, time, live);
    }
  }
}

// Read the final ankle, including the cancellation blend and any knee
// correction. The toe pads stay flat under load, then relax in the air.
function rollToes(m, side, free) {
  const { foot, ball } = side;
  ball.rotation.x = 0;
  if (free) return;
  foot.updateWorldMatrix(true, false);
  const matrix = foot.matrixWorld.elements;
  const scale = m.root.scale.y;
  const pitch = Math.asin(clamp(-matrix[9] / scale, 0, 1));
  if (!pitch) return;
  const { y, z } = ball.position;
  const gap = matrix[13] / scale + y * Math.cos(pitch) - z * Math.sin(pitch) - ball.userData.ref.y;
  const length = z * (1 / ballRatio - 1);
  ball.rotation.x = -Math.min(0.94, pitch * (1 - smooth((gap - 0.004) / (length * 1.23))));
}

export function titanDetail(m, t, p, fall) {
  if (!m.sides[0].fingers.length && !m.sides[0].claws) return;
  for (const side of m.sides) {
    if (m.profile.legAtlas) fitLeg(side, (m.profile.joints[10] - m.profile.legAtlas[1]) * m.scale);
    if (side.ball) rollToes(m, side, fall || p.rise);
    if (side.olecranon) armVolume(side, m.scale, m.profile);
    if (side.deltoid) {
      const release = p.release;
      const guard = release?.gesture || p;
      const cover = guard.guardSide === side.s ? guard.cover || 0 : 0;
      const settle = release ? 1 - smooth(release.age / release.duration) : 1;
      shoulderCap(side, m.scale, m.profile, cover * settle);
    }
  }
  if (m.sides[0].scapula) flexTitan(m, t, p, fall);
  articulate(m, t, p, fall, 1);
  if (fall || p.rise) settlePads(m, fall, p.rise);
  const blend = p.release;
  if (!fall && !p.rise && blend?.gesture) {
    articulate(m, t - blend.age, blend.gesture, null, 1 - smooth(blend.age / blend.duration));
  }
  const cue = !fall && !p.rise && p.flinch;
  const lids = m.streetLids;
  if (lids) {
    const blink = cue ? smooth(1.46 * cue.shock) : 0;
    const squint = cue?.kind === "face" ? cue.cover : 0;
    lids.value.x = Math.max(blink, squint * (cue?.side < 0 ? 0.96 : 0.64));
    lids.value.y = Math.max(blink, squint * (cue?.side > 0 ? 0.96 : 0.64));
  }
  if (cue) {
    grimace(m, cue);
    for (const side of m.sides) recoilHands(side, p, cue);
  }
  if (m.bones.beard && !fall && !p.rise) {
    // As the chin tucks, the ends slide over the sloping chest.
    const { neck, head, beard } = m.bones;
    const nod = clamp(neck.rotation.x + head.rotation.x, 0, 0.48);
    beard.rotation.x -= nod * 1.12;
  }
}
