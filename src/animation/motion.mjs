import { follow } from "./limbs.mjs";
import { articulateArms, setElbow, setKnees } from "./anatomy.mjs";
import { clashPose } from "./clash-motion.mjs";
import { recoil, releaseArm, recover } from "./recovery.mjs";
import { carryIvory } from "./ivory.mjs";
import { stances, releaseOpening } from "./stances.mjs";
import { solvePose, strikePose, coverNape } from "./reach.mjs";
import { curlFingers, recoverPalm } from "./boulder.mjs";
export { scoutPose } from "./scout-pose.mjs";
import { streetPosture, streetArms, postureWeight } from "./swarm-motion.mjs";
import { smooth, pi } from "../shared.mjs";
const { sin, cos } = Math;
function set(b, x, y = 0, z = 0) {
  b.rotation.set(x, y, z, "YXZ");
}
export function titanPose(m, t, p = {}) {
  const { hips, spine, chest, neck, head } = m.bones;
  const { walk = 0, phase = t * 2.6, wind = 0, smash = 0, hit = 0, aim = 0, turn = 0, show = 0 } = p;
  if (show && stances[m.id]) {
    stances[m.id](m, t, aim);
    articulateArms(m);
    setKnees(m);
    return;
  }
  const id = m.id,
    beast = id === "beast",
    tall = id === "colossal",
    crawl = id === "jaw",
    armored = id === "armored",
    female = id === "female";
  let punch = p.punch ? sin(pi * smooth(p.punch)) ** 1.27 : 0,
    guard = p.block || 0,
    alternate = p.link === 2 ? -1 : 1;
  let emerge = (p.emerge || 0) * (crawl ? 0.22 : 1);
  let step = sin(phase),
    breath = sin(t * (tall ? 1 : 1.82) + 0.3),
    f = step * walk;
  let load = smooth(wind) * (1 - smooth(smash * 2)),
    attack = sin(pi * smooth(smash));
  let crouch = beast ? 0.18 : armored ? 0.11 : 0.052;
  let bend = 0.037 + 0.88 * emerge + breath * 0.022 + load * 0.07 + 0.25 * attack - 0.26 * hit;
  let twist = 0.43 * load - 0.913 * attack;
  let force = armored || id === "jaw";
  twist -= punch * alternate * 0.91;
  bend += punch * 0.36 + 0.183 * guard;
  let heel = female ? smooth(smash / 0.37) * (1 - smooth((smash - 0.48) / 0.43)) : 0;
  if (crawl) {
    let howl = show * (0.23 + 0.21 * sin(t * 1.64)) + 0.32 * load + 0.63 * attack + 0.19 * punch;
    set(m.bones.mandible, 0.009 + 0.024 * (breath + 1) + Math.min(0.78, howl));
  }
  if (female) {
    bend -= 0.64 * heel;
    twist += 0.93 * heel;
  }
  if (force) {
    bend += load * 0.39;
    twist *= 0.29;
  }
  const busy = p.normal ? postureWeight(load, smash, hit) : 0;
  if (tall) {
    bend -= load * 0.24;
    twist = 0;
  }
  const tuck = p.tuck || 0,
    swat = p.swat || 0,
    shoulder = p.guardSide || 1;
  bend += tuck * (crawl ? 0.09 : 0.21) - swat * 0.135;
  twist += shoulder * (tuck * 0.263 - swat * 0.51);
  hips.position.copy(hips.userData.rest);
  hips.position.y +=
    -0.017 -
    0.056 * walk * (Math.sqrt(0.0144 + step * step) - 0.0072) -
    0.022 * walk -
    0.05 * load -
    0.24 * emerge;
  if (!crawl) hips.position.x -= 0.034 * walk * cos(phase);
  // Sit into each long reach so the elbows remain bent as the front
  // claws take weight. Pushing up here would take both paws off the ground.
  if (crawl) hips.position.y = 0.487 - f * f * 0.081 + 0.012 * breath - 0.112 * load + 0.168 * attack;
  if (female) hips.position.x -= heel * 0.13;
  hips.position.x -= shoulder * tuck * (crawl ? 0.058 : 0.028);
  hips.position.y -= tuck * (crawl ? 0.035 : 0.053);
  set(
    hips,
    crawl ? 1.34 + 0.092 * step * walk + 0.06 * load - 0.26 * attack : 0.014,
    -0.085 * f + twist * 0.26,
    turn * 0.055,
  );
  set(
    spine,
    crawl ? 0.064 + bend * 0.34 : crouch + bend * 0.48,
    0.033 * f + twist * 0.36,
    0.01 * breath + hit * 0.12 + 0.278 * heel,
  );
  set(
    chest,
    crawl ? 0.061 : 0.024 + bend * 0.5,
    0.105 * f + twist * 0.37 + turn * 0.22,
    -0.032 * f + 0.23 * heel,
  );
  set(
    neck,
    (crawl ? -0.96 : aim * 0.43 - 0.076 + breath * 0.029) + 0.136 * tuck,
    turn * 0.22 + shoulder * 0.18 * tuck,
  );
  set(
    head,
    (crawl ? -0.6 : aim * 0.57 - crouch * 0.42) -
      0.031 +
      (0.035 * breath - 0.21 * hit) -
      0.13 * load +
      0.39 * emerge,
    -twist * 0.65 + turn * 0.48 + 0.056 * sin(1.07 * t),
    0.03 * cos(t * 0.9) - shoulder * 0.14 * tuck,
  );
  if (p.normal) streetPosture(m, t, p, busy);
  for (let { s, arm, fore, hand, thigh, shin, foot } of m.sides) {
    let right = s === 1,
      delta = phase + (right ? 0 : pi);
    let stride = sin(delta) * walk,
      fold = Math.max(0, -cos(delta)) * walk;
    let handSwing = 0.31 * stride + 0.048 * breath;
    let leg = 0.41 * stride;
    if (crawl) {
      set(thigh, -2.42 - 0.53 * stride + 0.23 * load, s * 0.08, s * 0.128);
      set(shin, 1.65 + fold * 0.52);
      set(foot, 0.17 - 0.17 * stride);
      set(arm, -1.49 + 0.58 * stride - 0.84 * attack + 0.43 * load - punch * 0.68, 0.1 * s, -0.12 * s);
      set(fore, -0.24 - 0.63 * Math.max(0, cos(delta)) * walk);
      set(hand, 0.23 + 0.34 * stride);
      continue;
    }
    let kick = female && right ? attack : 0;
    set(thigh, -0.102 - leg - 0.15 * load - 0.79 * emerge - kick * 1.81, -0.09 * s, s * (0.026 + load * 0.1));
    set(shin, 0.145 + fold * 0.64 + 0.29 * load + 1.33 * emerge);
    set(foot, leg * 0.1);
    let raise = 0.18 + handSwing,
      flare = beast ? 0.09 : -0.086,
      flex = -0.32;
    if (tall) {
      flare += load * 1.03 + attack * 0.79;
      raise -= 0.75 * attack;
      flex -= 0.41 * load;
    } else if (right) {
      if (!beast) {
        raise += load - attack * 1.57;
        flare += load * 0.93 + attack * 0.52;
        flex -= 0.68 * load;
      }
    } else {
      raise -= 0.84 * load - 0.37 * attack;
      flare += 0.24 * load;
      flex -= 0.4 * load;
    }
    if (female) {
      raise -= 0.26 + show * 0.3;
      flex -= 0.64 + show * 0.4;
      flare += 0.062;
    }
    if (armored) {
      flare += 0.035;
      raise += attack * 0.56;
    }
    let fist = alternate === s && !p.contact && !p.kick ? punch : 0;
    set(
      arm,
      raise + hit * 0.76 - emerge * 0.96 - 1.54 * fist - guard * 0.74,
      s * attack * 0.71,
      s * (flare + 0.022 * breath + 0.1 * walk + 0.42 * hit),
    );
    set(fore, flex - 0.083 * breath + 0.23 * hit - guard * 1.78 + fist * 0.19, 0.02 * s, -0.1 * s);
    const open = beast ? (1 - guard) * (1 - punch) * (1 - Math.max(load, attack)) : 0;
    set(hand, 0.08, -s * (0.07 + 0.58 * open), 0.06 * s * open);
  }
  recoil(m, p);
  solvePose(m, p);
  if (id === "war") carryIvory(m, p, t);
  if (p.flinch?.kind === "arm") releaseArm(m, p.flinch);
  if (p.opening) releaseOpening(m, p, t);
  // Saved releases already contain the anatomical rotation. Resolve the
  // fresh targets before blending, otherwise an interrupted action gets
  // another shoulder roll on its first frame.
  articulateArms(m);
  if (p.normal) streetArms(m, t, p, busy);
  if (beast && smash) recoverPalm(m.sides[1], smash);
  setKnees(m);
  if (wind || smash || p.swingFrames) strikePose(m, p);
  if (p.block || p.punch || p.blockFrames || p.strikeFrames) clashPose(m, p);
  coverNape(m, p);
  if (p.cover) setElbow(m.sides[p.guardSide > 0 ? 1 : 0]);
  if (p.release) {
    const { from, hips: origin, age, duration } = p.release;
    const k = 1 - smooth(age / duration);
    hips.position.lerp(origin, k);
    for (const b of from) follow(m.bones[b.name], b, k);
  }
  if (p.rise) recover(m, p.rise);
  if (beast) curlFingers(m.sides[1], wind, smash, show);
}
