import { combo, grabAndGuard, runnerIdle, running, startCharge, throwing } from "./imported-motion.mjs";
import { coilIntercept, reachIntercept } from "./intercept.mjs";
import { signature, steerPounce, watchScout } from "./titan-specials.mjs";
import { braceGuard, braceArm } from "./nape-cover.mjs";
import { counterArms } from "./attack-arms.mjs";
import { titanDetail } from "./titan-detail.mjs";
import { supportJaw } from "./paw-support.mjs";
import { runBody } from "./titan-run.mjs";
import { flightAngle, travelPose } from "./titan-gait.mjs";
import { transferWeight } from "./drive.mjs";
import { follow } from "./limbs.mjs";
import { articulateArms, setElbow, setKnees } from "./anatomy.mjs";
import { clashBody, clashPose } from "./clash-motion.mjs";
import { watchRival } from "./clash-look.mjs";
import { stagger } from "./duel-stagger.mjs";
import { absorb, counterbalance } from "./reaction.mjs";
import { recover } from "./recovery.mjs";
import { carryIvory } from "./ivory.mjs";
import { stances, releaseOpening } from "./stances.mjs";
import { solvePose, strikePose, coverNape, clearKick } from "./reach.mjs";
import { deliverStone } from "./pitch.mjs";
export { scoutPose } from "./scout-pose.mjs";
import { streetPosture, streetArms, postureWeight } from "./swarm-motion.mjs";
import { smooth, pi } from "../shared.mjs";
const { sin, cos } = Math;
function set(b, x, y = 0, z = 0) {
  b.rotation.set(x, y, z, "YXZ");
}
export function titanPose(m, t, p = {}) {
  const { hips, spine, chest, neck, head } = m.bones;
  // Standalone actors receive elapsed time without a simulation clock.
  // Supply the same phase to the limbs, foot solver and skin each frame.
  const { walk = 0, phase = t * 2.6, wind = 0, smash = 0, hit = 0, aim = 0, turn = 0, show = 0 } = p;
  if (walk && p.phase === undefined) p = { ...p, phase };
  if (show && stances[m.id]) {
    stances[m.id](m, t, aim);
    articulateArms(m);
    setKnees(m);
    titanDetail(m, t, p);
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
  // The roundhouse supplies its own axial turn and lean.
  let bend = 0.037 + 0.88 * emerge + breath * 0.022 - 0.26 * hit;
  if (!female) bend += load * 0.07 + 0.25 * attack;
  let twist = female ? 0 : 0.43 * load - 0.913 * attack;
  let force = armored || id === "jaw";
  if (p.link === undefined) {
    twist -= punch * alternate * 0.91;
    bend += punch * 0.36 + 0.183 * guard;
  }
  if (crawl) {
    let howl = show * (0.23 + 0.21 * sin(t * 1.64)) + 0.32 * load + 0.63 * attack + 0.19 * punch;
    set(m.bones.mandible, 0.009 + 0.024 * (breath + 1) + Math.min(0.78, howl));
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
    (female ? 0 : 0.05 * load) -
    0.24 * emerge;
  if (!crawl) hips.position.x -= 0.034 * walk * cos(phase);
  // Sit into each long reach so the elbows remain bent as the front
  // claws take weight. Pushing up here would take both paws off the ground.
  if (crawl) hips.position.y = 0.487 - f * f * 0.081 + 0.012 * breath - 0.112 * load + 0.168 * attack;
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
    0.01 * breath + hit * 0.12,
  );
  set(chest, crawl ? 0.061 : 0.024 + bend * 0.5, 0.105 * f + twist * 0.37 + turn * 0.22, -0.032 * f);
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
  // Transfer weight over the supporting leg. Pelvis, rib cage and gaze
  // do not all peak together. The shorter gaits recover more quickly.
  const balance = p.balance;
  const free = (1 - Math.max(load, attack, guard, punch, tuck)) * (1 - emerge);
  const gait = walk * free * (crawl ? 0.39 : p.normal ? 0.63 : 1);
  const lag = beast ? 0.36 : tall ? 0.41 : armored ? 0.32 : female ? 0.19 : 0.25;
  const weight = -cos(phase - 0.09) * gait;
  const shoulderShift = -cos(phase - lag) * gait;
  const catchStep = (0.5 - 0.5 * cos(phase * 2 - 0.58)) ** 3 * gait;
  const acceleration = (balance?.lean || 0) * free;
  const bank = (balance?.bank || 0) * free;
  const braking = (balance?.load || 0) * free;
  const turning = (balance?.turn || 0) * free;
  if (!crawl) {
    hips.position.x += weight * 0.027 + bank * 0.036;
    hips.position.y -= catchStep * 0.022 + braking * 0.082;
    hips.position.z += acceleration * 0.028;
    hips.rotation.y -= 0.049 * step * gait;
    hips.rotation.z += 0.054 * weight - 0.026 * bank;
    hips.rotation.x += 0.056 * acceleration;
    spine.rotation.z -= 0.102 * weight + 0.067 * bank;
    spine.rotation.x += 0.119 * acceleration + 0.029 * catchStep + 0.113 * braking;
    chest.rotation.z += 0.025 * shoulderShift - 0.063 * bank;
    chest.rotation.y += 0.093 * gait * sin(phase - lag) - 0.081 * turning;
    chest.rotation.x += 0.018 * gait * cos(phase * 2 - 1.19) + braking * 0.067;
    neck.rotation.x -= 0.055 * acceleration + 0.057 * braking;
    head.rotation.x -= 0.091 * acceleration + 0.019 * gait * sin(phase * 2 - 0.7) + 0.059 * braking;
    head.rotation.z += 0.027 * shoulderShift + 0.083 * bank;
    head.rotation.y += 0.157 * turning - 0.083 * gait * sin(phase - lag - 0.14);
  } else {
    hips.position.y -= 0.044 * braking;
    chest.rotation.z -= 0.094 * bank;
    chest.rotation.x += 0.058 * acceleration + 0.083 * braking;
    head.rotation.y += 0.14 * turning;
  }
  if (p.normal) streetPosture(m, t, p, busy);
  for (let { s, arm, fore, hand, thigh, shin, foot } of m.sides) {
    let right = s === 1,
      delta = phase + (right ? 0 : pi);
    let stride = sin(delta) * walk,
      fold = Math.max(0, -cos(delta)) * walk;
    const armWave = sin(delta - lag);
    const drag = sin(delta - lag * 1.85);
    const carry = (id === "war" && right ? 0 : 1) * gait;
    let handSwing =
      0.31 * stride + 0.048 * breath + carry * (0.425 * armWave - 0.31 * sin(delta)) - 0.082 * acceleration;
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
    set(thigh, -0.102 - leg - 0.15 * load - 0.79 * emerge, -0.09 * s, s * (0.026 + load * 0.1));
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
      // The Beast has very long forearms. The balancing arm stays
      // closer to the body during the change of direction.
      raise -= beast ? 0.52 * load - 0.21 * attack : 0.84 * load - 0.37 * attack;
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
    // Elbow flexion increases on the forward swing. The forearm and
    // palm trail the upper arm as it changes direction.
    flex += carry * (0.138 * drag - 0.096) - 0.093 * braking;
    flare += 0.052 * s * bank + 0.107 * braking;
    let fist = alternate === s && !p.contact && !p.kick ? punch : 0;
    set(
      arm,
      raise + hit * 0.76 - emerge * 0.96 - 1.54 * fist - guard * 0.74,
      s * attack * 0.71,
      s * (flare + 0.022 * breath + 0.1 * walk + 0.42 * hit),
    );
    set(fore, flex - 0.083 * breath + 0.23 * hit - guard * 1.78 + fist * 0.19, 0.02 * s, -0.1 * s);
    const open = beast ? (1 - guard) * (1 - punch) * (1 - Math.max(load, attack)) : 0;
    set(
      hand,
      0.08 - 0.112 * carry * cos(delta - lag),
      -s * (0.07 + 0.58 * open + 0.11 * carry * drag),
      0.06 * s * open - 0.052 * carry * armWave,
    );
  }
  travelPose(m, p, free);
  const pressure = clashBody(m, p, t);
  runBody(m, p, pi * 0.5 + flightAngle(p), free);
  combo(m, p);
  throwing(m, p);
  grabAndGuard(m, p);
  if (p.normal) runnerIdle(m, p, t);
  transferWeight(m, p);
  signature(m, p);
  if (armored) startCharge(m, p);
  if (p.intercept) coilIntercept(m, p.intercept);
  absorb(m, p);
  braceGuard(m, p);
  solvePose(m, p);
  if (crawl && p.link === undefined) watchScout(m, p);
  if (id === "war") carryIvory(m, p, t);
  if (p.opening) releaseOpening(m, p, t);
  // Saved releases already contain the anatomical rotation. Resolve the
  // fresh targets before blending, otherwise an interrupted action gets
  // another shoulder roll on its first frame.
  articulateArms(m);
  if (p.normal) streetArms(m, t, p, busy);
  running(m, p, busy);
  if (beast && smash) deliverStone(m, p);
  setKnees(m);
  if (wind || smash || p.swingFrames) strikePose(m, p);
  if (wind || smash || p.counterFrames) counterArms(m, p);
  if (p.link !== undefined || p.block || p.punch || p.blockFrames || p.strikeFrames)
    clashPose(m, p, pressure);
  if (p.punch && p.kick) clearKick(m, m.sides[p.link === 2 ? 0 : 1]);
  if (crawl && p.link !== undefined) steerPounce(m, p);
  if (p.link !== undefined) watchRival(m, p);
  coverNape(m, p);
  if (p.intercept) reachIntercept(m, p.intercept);
  braceArm(m, p);
  if (p.cover) setElbow(m.sides[p.guardSide > 0 ? 1 : 0]);
  if (p.release) {
    const { from, hips: origin, age, duration } = p.release;
    const k = 1 - smooth(age / duration);
    hips.position.lerp(origin, k);
    for (const b of from) follow(m.bones[b.name], b, k);
  }
  counterbalance(m, p);
  if (p.blows) stagger(m, p);
  if (p.rise) recover(m, p.rise);
  else if (crawl) supportJaw(m);
  titanDetail(m, t, p);
}
