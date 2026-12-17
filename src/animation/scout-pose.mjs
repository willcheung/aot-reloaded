import { readyBlade } from "./airborne.mjs";
import { conformFeet } from "./terrain.mjs";
import { Quaternion } from "three";
import { articulateArms, setKnees } from "./anatomy.mjs";
import { animateHead } from "./scout-detail.mjs";
import { streamers } from "../game/slipstream.mjs";
import { footwork, clearGround } from "./footwork.mjs";
import { balancePose, setAnkle } from "./acrobatics.mjs";
import { joint, armPose, legs, grip, carry } from "./articulation.mjs";
import { choreograph, dive, matchContact } from "./choreography.mjs";
import { V, pi, sat, smooth, lerp, deltaAngle } from "../shared.mjs";
const { sin, cos, max } = Math;
const up = new V(0, 1, 0),
  offset = new Quaternion();

// Separate foot and shoulder phases. Even before takeoff the second
// shoulder sits behind the first and the gloves have different heights.
function stride(m, t, p, f) {
  const { hips, spine, chest, neck, head } = m.bones;
  const breath = sin(2.07 * t),
    phase = (f?.gait ?? p.phase ?? t * 11) + pi / 2;
  const pace = f?.run ?? 0,
    run = sin(phase) * pace;
  const pivot = f?.footing?.turn;
  // Let the hips wait over the planted foot. The gaze and ribs
  // turn into the new direction before the trailing heel leaves.
  const turn = pivot ? (f.yaw - (pivot.angle[0] + pivot.angle[1]) * 0.5) * smooth(pivot.weight) : 0;
  const lean = p.lean ?? 0,
    hit = f?.flinch ?? p.hit ?? 0;
  const drive = f?.accelerate ?? 0,
    shift = f?.shift ?? 0;
  hips.position.copy(hips.userData.rest);
  const sway = sin(0.94 * t) * (1 - pace);
  hips.position.x -= 0.038 * shift + 0.019 * pace * cos(phase - 0.24) + 0.007 * sway;
  hips.position.y += -0.018 - pace * (0.096 + 0.047 * cos(phase * 2 - 4.61));
  joint(
    hips,
    1,
    0.21 * pace - 0.25 * hit + 0.135 * drive,
    0.57 * turn - 0.11 * run + 0.103 * (1 - pace),
    0.13 * lean - 0.045 * run + shift * 0.112 + 0.014 * sway,
  );
  joint(
    spine,
    1,
    0.032 + breath * 0.016,
    -0.24 * turn - 0.18 * (1 - pace) + 0.164 * pace * sin(phase - 0.21),
    0.031,
  );
  joint(
    chest,
    1,
    -0.043 + sin(t * 2.07 - 0.43) * 0.011 + 0.09 * pace,
    -0.27 * turn + 0.153 * pace * sin(phase - 0.41) - 0.064 * (1 - pace) - shift * 0.145,
    -0.026 + shift * 0.105 - 0.021 * sway,
  );
  joint(neck, 1, -0.086 * pace, 0.095 - 0.12 * turn - lean * 0.17, -0.033);
  joint(
    head,
    1,
    -0.07 - 0.086 * pace + cos(1.47 * t) * 0.031,
    0.04 - 0.18 * turn + 0.076 * sin(t * 0.81) + lean * 0.086 - shift * 0.196 + 0.21 * (f?.look || 0),
    -lean * 0.1 - shift * 0.107,
  );
  for (const b of m.sides) {
    const cycle = phase + (b.s < 0 ? pi : 0),
      step = sin(cycle) * pace;
    const heel = max(0, -cos(cycle - 0.12));
    legs(
      b,
      1,
      0.076 + 0.75 * step + 0.14 * pace,
      0.116 + pace * heel * 1.16,
      0.025 + 0.045 * pace,
      0.13 + step * 0.11 + pace * heel * 0.3,
      -0.095,
    );
    armPose(
      b,
      1,
      -0.39 + 0.27 * b.s * turn - 0.63 * sin(cycle - 0.34) * pace + 0.13 * b.s + 0.023 * breath,
      0.29 + 0.06 * pace,
      0.39 + pace * (0.51 - 0.17 * sin(cycle - 0.52)),
      0.11,
      -0.22,
      1.45,
      -0.42,
      0.17,
    );
  }
}

// Shape the body from the line load, the direction of the climb, steering
// and how much air is rushing past. A change of hook changes the lead side.
function flight(m, t, f, w) {
  const { hips, spine, chest, neck, head } = m.bones;
  const { pull, foot, reach, lift, rush, burst, brace, look } = f;
  const bank = f.bank + 0.26 * (f.bankLoad || 0);
  // Follow the actual swing. The nearer knee rises as the line takes
  // weight. The free leg and hand continue through the old plane of travel.
  const turn = f.bank - f.counter;
  const drag = f.shoulderLoad - f.bankLoad;
  const wave = 0.46 * sin(4.5 * t) + 0.22 * sin(7.32 * t);
  const { gather: set, lineLoad: load, lineBrake: brake } = f;
  const { hang, hangingKnee, incline, sidePull, follow, tension, recoil } = f;
  const lag = sidePull - follow;
  const { coil, trail: carryThrough, torque, unwind } = f;
  const glide = f.stretch * (1 - f.descent);
  const swingOut = torque - unwind;
  const pitch =
    -0.71 * coil +
    0.21 * carryThrough +
    0.22 * glide -
    0.46 * hang -
    0.16 * tension +
    0.27 * recoil +
    0.36 +
    0.74 * rush -
    0.32 * lift +
    0.19 * burst -
    0.21 * brace -
    0.14 * load;
  const side = reach * pull;
  const windup = f.prep || 0;
  const gather = Math.abs(windup);
  joint(
    hips,
    w,
    pitch + gather * (0.37 - pitch) * 0.47,
    (-0.31 * torque - 0.45 * side - 0.17 * bank + 0.095 * wave + 0.25 * load * side) * (1 - gather * 0.74) +
      0.31 * windup,
    (0.51 * torque +
      0.33 * swingOut +
      0.5 * bank +
      0.14 * side -
      0.19 * burst +
      0.32 * sidePull +
      0.18 * lag) *
      (1 - gather * 0.72) -
      0.31 * windup,
  );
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
      0.1 * lift,
    0.24 * torque + 0.23 * side + 0.19 * bank + 0.09 * look + 0.048 * windup,
    -0.19 * bank - 0.12 * side + 0.39 * windup - 0.16 * sidePull,
  );
  joint(
    chest,
    w,
    -0.1 + 0.09 * lift - 0.07 * burst,
    0.31 * torque +
      0.16 * swingOut +
      0.23 * side +
      0.15 * sidePull +
      0.18 * lag +
      0.21 * bank +
      0.08 * look +
      0.22 * turn -
      0.12 * drag,
    -0.19 * unwind - 0.11 * bank - 0.15 * follow - 0.05 * wave - 0.15 * turn,
  );
  joint(
    neck,
    w,
    -0.34 * pitch - 0.18 * lift - 0.14 * incline,
    0.14 * look + 0.19 * bank - 0.06 * side,
    -0.14 * bank,
  );
  joint(
    head,
    w,
    -0.4 * pitch - 0.16 * incline + 0.051 * sin(4.5 * t - 0.54) - 0.17 * lift + 0.18 * brace,
    0.53 * look + 0.27 * swingOut + 0.15 * sidePull + 0.34 * bank - 0.052 * reach - 0.17 * turn,
    -0.21 * bank - 0.21 * torque,
  );
  for (const limb of m.sides) {
    const s = limb.s;
    const draw = 0.5 + 0.5 * s * foot;
    const heel = 0.5 + 0.5 * s * f.trailingFoot;
    const lead = 0.5 + 0.5 * s * reach;
    const trail = 0.52 * sin(t * 4.7 + s * 0.81) + s * 0.54 * f.shoulderLoad;
    const counter = s * (0.23 * turn + 0.18 * drag);
    const unload = f.sleeve - pull,
      wrist = f.glove - f.sleeve;
    const hook = pull * lead;
    const flare = pull * (1 - lead);
    // One knee clears the arc first. The other swings under the belt
    // as the scout passes below the anchor and levels out.
    const scoop = 0.65 * coil + 0.24 * carryThrough + 0.22 * s * torque;
    const tuck =
      scoop -
      0.44 * draw * glide +
      draw * (0.41 * hangingKnee + 0.21 * tension) +
      (1 - draw) * (0.38 * hangingKnee - 0.19 * tension);
    legs(
      limb,
      w,
      -0.195 -
        0.11 * burst +
        draw * (1.09 + 0.43 * brace + 0.17 * wave + 0.34 * set + 0.13 * load + 0.22 * brake) -
        (1 - draw) * (0.23 * load + 0.13 * brake) +
        0.2 * lift +
        tuck +
        0.16 * recoil +
        0.093 * trail,
      0.33 +
        heel * (1.01 + 0.32 * brace + 0.16 * load + 0.11 * sin(t * 4.49 - 0.64)) +
        0.47 * carryThrough -
        0.51 * heel * glide +
        0.22 * set +
        0.26 * hangingKnee +
        0.14 * tension +
        0.16 * trail -
        0.09 * burst,
      0.165 +
        0.14 * carryThrough +
        0.09 * glide +
        0.12 * s * follow +
        0.15 * draw +
        0.088 * s * f.counter +
        0.076 * set,
      0.47 + 0.22 * rush - 0.21 * heel - 0.11 * trail + 0.09 * wrist,
      -0.093 - 0.18 * draw,
    );
    armPose(
      limb,
      w,
      -0.64 -
        0.17 * rush +
        0.46 * hook * coil -
        0.25 * glide +
        hook *
          (2.36 +
            0.56 * incline -
            0.26 * tension +
            0.27 * recoil -
            0.83 * brace -
            0.25 * load +
            0.44 * brake) +
        0.095 * trail -
        0.31 * burst +
        counter * (1 - lead) -
        0.23 * flare * load,
      0.72 +
        0.26 * coil +
        0.35 * glide * (1 - lead) +
        0.12 * s * sidePull +
        0.24 * flare * tension +
        0.18 * s * bank -
        0.39 * hook +
        0.3 * flare -
        0.26 * burst +
        0.19 * set -
        0.15 * unload,
      0.46 +
        0.19 * set +
        0.24 * carryThrough +
        hook * (0.22 - 0.17 * incline + 0.27 * tension + 0.76 * brace + 0.25 * load - 0.22 * brake) +
        0.12 * wave +
        0.18 * burst +
        0.42 * unload * lead +
        0.22 * (1 - lead) * brake,
      (-0.29 + 0.55 * load) * hook + 0.26 * s * sidePull * hook + 0.24 * flare + 0.12 * bank * s,
      -0.49 * hook + 0.21 * flare,
      0.81 + 0.37 * hook + 0.11 * trail + 0.26 * brake + 0.3 * wrist,
      -0.21 + 0.68 * lead * f.glove + 0.09 * burst + 0.13 * counter,
      0.12,
    );
  }
}
// Drive into the descent, then unroll from the hips so the feet reach
// forward just before contact. The regular fall pose supplies the brace.
function bankAndClimb(m, t, p, free) {
  const { hips, spine, chest, neck, head } = m.bones;
  const side = p.bankSide ?? p.springSide ?? 1;
  const kick = p.kick ? sin((pi * p.kick) / 0.47) : 0;
  const lift = max(kick, p.flightState?.climb ?? p.climbing ?? 0) * free;
  const drop = (p.flightState?.dive ?? p.diving ?? 0) * free;
  if (lift > 0.001) {
    const bank = (0.13 + 0.36 * kick) * side;
    joint(hips, lift, 0.22 - 0.37 * kick, -0.36 * side, bank);
    joint(spine, lift, -0.13, 0.23 * side, -0.38 * bank);
    joint(chest, lift, -0.08, 0.28 * side, -0.28 * bank);
    joint(neck, lift, -0.17, 0.04 * side);
    joint(head, lift, -0.21, 0.09 * side, -0.07 * side);
    for (const b of m.sides) {
      const lead = (1 + b.s * side) / 2;
      const beat = sin(6 * t + b.s);
      legs(
        b,
        lift,
        lerp(-0.29, 1.06 + 0.53 * kick, lead),
        lerp(0.48 + kick * 0.42, 1.32 + beat * 0.2, lead),
        0.24,
        0.51,
      );
      armPose(
        b,
        lift,
        lerp(1.21 + 0.35 * kick, -0.81 + 0.18 * beat, lead),
        lerp(0.43, 1.06, lead),
        lerp(0.94, 0.36, lead),
        0.16,
        -0.27,
        1.31,
        0.06,
      );
    }
  }
  if (drop > 0.001) {
    joint(hips, drop, 1.76, -0.22 * side, 0.17 * side);
    joint(spine, drop, 0.19, 0.2 * side);
    joint(chest, drop, -0.07, 0.18 * side, -0.13 * side);
    joint(neck, drop, -0.37, 0, 0);
    joint(head, drop, -0.26, -0.14 * side);
    for (const b of m.sides) {
      const lead = (1 + b.s * side) / 2;
      legs(b, drop, lerp(-0.1, 0.68, lead), lerp(0.24, 0.91, lead), 0.23, 0.55);
      armPose(b, drop, lerp(-0.28, -0.67, lead), lerp(1.12, 0.65, lead), 0.29, 0.29, -0.18, 1.52, 0.1);
    }
  }
}
function slidePose(m, p, weight, yaw) {
  const { hips, spine, chest, neck, head } = m.bones;
  const side = p.springSide;
  hips.position.y += (0.419 - hips.position.y) * weight;
  joint(hips, weight, -0.28, yaw - side * 0.43, 0.23 * side);
  joint(spine, weight, 0.32, side * 0.35, 0.07 * side);
  joint(chest, weight, 0.23, side * 0.41, -0.13 * side);
  joint(neck, weight, -0.14, -0.13 * side);
  joint(head, weight, -0.16, -0.16 * side, -0.13 * side);
  for (const limb of m.sides) {
    const forward = limb.s === side;
    setAnkle(
      m,
      limb,
      weight,
      forward ? 0.195 : 0.282,
      forward ? 0.134 : 0.177,
      forward ? 0.741 : -0.21,
      forward ? 0.18 : 0.94,
      yaw,
      forward ? -0.41 : 0.72,
    );
    armPose(
      limb,
      weight,
      forward ? -0.58 : 0.64,
      forward ? 0.98 : 0.65,
      forward ? 0.37 : 0.84,
      0.22,
      -0.19,
      1.41,
      -0.28,
    );
  }
}
export function scoutPose(m, t, p = {}) {
  const f = p.flightState;
  const air = f?.weight ?? 0,
    speed = p.speed ?? 0,
    lean = p.lean ?? 0;
  stride(m, t, p, f);
  if (air > 0.0001) flight(m, t, f, air);
  if (f) readyBlade(m, f, air);
  const action = choreograph(m, p);
  const dip = dive(m, f?.action, action);
  const yaw = f ? deltaAngle(f.yaw, p.yaw) : 0;
  // Stay braced through the first footfall even if the player was
  // finishing a strike. The landing takes the weight from that pose.
  const approach = f?.approach;
  const hold = approach ? f.unplant * (1 - smooth((f.landing - 0.108) / 0.1)) : 0;
  const prepare = hold ? p.prepare + (approach.prepare - p.prepare) * hold : p.prepare;
  const descent = f?.descent ?? p.drop ?? 0;
  const fall = hold ? descent + (approach.drop - descent) * hold : descent;
  const drop = fall * (1 - action * (1 - smooth(prepare || 0)));
  const age = f?.descentAge ?? p.dropAge;
  const dropAge = hold ? age + (approach.age - age) * hold : age;
  balancePose(
    m,
    t,
    hold || drop !== p.drop || dropAge !== p.dropAge ? { ...p, drop, prepare, dropAge, hold } : p,
  );
  bankAndClimb(m, t, p, 1 - action);
  m.bones.hips.quaternion.premultiply(offset.setFromAxisAngle(up, yaw));
  footwork(m, p, yaw);
  if (p.slide > 0.001) slidePose(m, p, p.slide * (1 - action), yaw);
  conformFeet(m, p, action);
  for (const b of m.sides) grip(b);
  const plant = f ? smooth(f.unplant) * smooth(f.landing / 0.058) : 0;
  const free = air * (1 - smooth(drop)) * (1 - plant);
  carry(m, max(free, action * air) * (1 - (p.slide || 0)), 1.006 - 0.06 * action - dip, 0.023);
  articulateArms(m);
  setKnees(m);
  matchContact(m, p);
  clearGround(m, p);
  animateHead(m, t, f, p.land);
  m.scarf?.(
    t,
    max(air * 0.4, sat(speed / 35)),
    lean,
    air * (0.36 + 0.38 * (f?.rush || 0)),
    !!p.menu,
    streamers(m, f, t),
  );
}
