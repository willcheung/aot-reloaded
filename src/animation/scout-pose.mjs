import { landing, airborne, runningJump, sliding } from "./imported-motion.mjs";
import { bufferWall, skirtWall, slidePoseAtWall, tracePitch } from "./scout-facade.mjs";
import { wallPose, touchWall, plantWall } from "./scout-wall.mjs";
import { parkourPose, wallFeet } from "./scout-parkour.mjs";
import { stepDown, leaveSurface } from "./scout-step.mjs";
import { resetSockets, shoulderGirdle } from "./scout-back.mjs";
import { loadTurn } from "./scout-turn.mjs";
import { lineCorkscrew } from "./corkscrew.mjs";
import { trailSwords } from "./scout-stride.mjs";
import { scoutHands } from "./scout-hands.mjs";
import { motionTrack } from "./tracks.mjs";
import { flight } from "./scout-flight.mjs";
import { readyBlade } from "./airborne.mjs";
import { landingFeet, precisionFeet } from "./scout-landing.mjs";
import { conformFeet, supportBoots } from "./terrain.mjs";
import { Quaternion } from "three";
import { articulateArms, setKnees } from "./anatomy.mjs";
import { raisePounce, ridePounce } from "./scout-pounce.mjs";
import { beltShift, carryShoulder } from "./scout-flow.mjs";
import { spotPose } from "./spotting.mjs";
import { animateHead } from "./scout-detail.mjs";
import { streamers } from "../game/slipstream.mjs";
import { footwork, clearGround } from "./footwork.mjs";
import { balancePose, setAnkle } from "./acrobatics.mjs";
import { joint, armPose, legs, grip, carry } from "./articulation.mjs";
import { choreograph, dive, matchContact } from "./choreography.mjs";
import { V, pi, sat, smooth, lerp, deltaAngle } from "../shared.mjs";
const { sin, cos, max } = Math;
const up = new V(0, 1, 0),
  turn = new Quaternion(),
  offset = new Quaternion();

// A half-turn about the perpendicular through the handle centre puts
// the trigger at the little finger while keeping the hilt in the fist.
// This is a roster pose. A live stroke always uses the combat grip.
const reverseGrip = new Quaternion().setFromAxisAngle(new V(0.832, -0.55, -0.081).normalize(), pi);
function captainGuard(m, t, closeUp, yaw = 0) {
  // Catch the viewer’s eye, then let go before the camera reaches profile.
  const attention = smooth((cos(yaw) - 0.38) / 0.54);
  m.mesh?.material.userData.gaze?.value.set(1.48 * sin(yaw) * attention, 0.19 * attention);
  const [right, left] = m.sides;
  const breath = sin(t * 2.07);
  if (closeUp) armPose(right, 1, 0.59 + 0.015 * breath, 0.33, 1.64, -0.01, -0.46, 0.57, -0.59, 0.42);
  else armPose(right, 1, 0.77 + 0.013 * breath, 0.38, 1.89, -0.2, -0.18, 0.5, -0.4, 0.39);
  right.blade.quaternion.premultiply(reverseGrip);
  armPose(left, 1, -0.32, 0.49, 0.37, 0.12, -0.13, 1.22, -0.31, 0.2);
  m.bones.chest.rotateY(0.14);
  m.bones.head.rotateY(-0.153);
  m.bones.head.rotateX(0.069);
  m.bones.head.rotateZ(-0.057);
}

// Separate foot and shoulder phases. Even before takeoff the second
// shoulder sits behind the first and the gloves have different heights.
function stride(m, t, p, f) {
  const { hips, spine, chest, neck, head } = m.bones;
  const breath = sin(2.07 * t),
    phase = (f?.gait ?? p.phase ?? t * 11) + pi / 2;
  const c = f?.cadence;
  // The push out of a cut starts before the torso is moving at speed.
  // Carry that lean through the first step while the real pace rises.
  const exit = Math.max(f?.cutback?.drive || 0, 0.81 * (f?.cornerLoad || 0));
  const effortIn = lerp(f?.run ?? 0, 0.967, exit);
  const pace = c ? lerp(effortIn, 0.33 + 0.67 * smooth((c.speed - 0.4) / 6.7), c.weight) : effortIn,
    run = sin(phase) * pace;
  const pivot = f?.footing?.turn;
  // Split the forward drive across the pelvis, waist and ribs.
  // The neck takes most of it back so the runner can see ahead.
  const speed = f?.wind ? Math.hypot(f.wind[0].x, f.wind[0].z) : 0;
  const effort = lerp(pace * smooth((speed - 3.2) / 5.4), 0.948, exit);
  const extension = 0.5 + 0.5 * cos(2 * phase - 1.05);
  const forward = c ? lerp(effort, 0.07 + 0.93 * smooth((c.speed - 0.3) / 6.9), c.weight) : effort;
  const push = forward * (0.757 + 0.095 * extension);
  // Let the hips wait over the planted foot. The gaze and ribs
  // turn into the new direction before the trailing heel leaves.
  const turn = pivot ? (f.yaw - (pivot.angle[0] + pivot.angle[1]) * 0.5) * smooth(pivot.weight) : 0;
  const lean = p.lean ?? 0,
    hit = f?.flinch ?? p.hit ?? 0;
  const drive = (f?.accelerate ?? 0) * (1 - 0.74 * exit),
    shift = f?.shift ?? 0;
  hips.position.copy(hips.userData.rest);
  const sway = sin(0.94 * t) * (1 - pace);
  hips.position.x -= 0.052 * shift + 0.023 * pace * cos(phase - 0.24) + 0.007 * sway;
  const sink = 0.018 + pace * (0.094 + 0.054 * cos(phase * 2 - 4.47));
  if (c) {
    const walk = 0.041 + 0.031 * cos(2 * f.gait - 0.36);
    const jog = 0.086 + 0.037 * cos(2 * f.gait - 1.05);
    const shift = lerp(jog, walk, c.walk) + 0.046 * Math.abs(c.across);
    hips.position.y -= lerp(sink, shift, c.weight * (1 - c.extend));
    hips.position.x += 0.039 * c.weight * c.walk * cos(f.gait - 1.55);
  } else hips.position.y -= sink;
  joint(
    hips,
    1,
    0.253 * pace + 0.65 * push - 0.25 * hit + 0.212 * drive,
    0.57 * turn - 0.162 * run + 0.103 * (1 - pace),
    0.13 * lean - 0.069 * run + shift * 0.189 + 0.014 * sway,
  );
  joint(
    spine,
    1,
    0.032 + 0.21 * push + breath * 0.016 + 0.042 * pace * cos(phase * 2 - 5.38),
    -0.24 * turn - 0.18 * (1 - pace) + 0.208 * pace * sin(phase + 0.12),
    0.031,
  );
  joint(
    chest,
    1,
    -0.043 + 0.14 * push + sin(t * 2.07 - 0.43) * 0.011 + 0.09 * pace,
    -0.27 * turn + 0.192 * pace * sin(phase - 0.16) - 0.064 * (1 - pace) - shift * 0.145,
    -0.026 + shift * 0.105 - 0.021 * sway,
  );
  joint(
    neck,
    1,
    -0.534 * push - 0.112 * pace,
    0.095 * (1 - pace) - 0.12 * turn - lean * 0.17 - 0.122 * run,
    -0.033,
  );
  joint(
    head,
    1,
    -0.07 - 0.489 * push - 0.086 * pace + cos(1.47 * t) * 0.031,
    0.04 -
      0.082 * run -
      0.18 * turn +
      0.076 * sin(t * 0.81) +
      lean * 0.086 -
      shift * 0.196 +
      0.21 * (f?.look || 0),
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
    const ready = f ? 1 : 0;
    const near = ready * (0.5 + 0.5 * b.s);
    armPose(
      b,
      1,
      -0.39 + 0.27 * b.s * turn + 0.13 * b.s + 0.023 * breath + 0.16 * near,
      0.448 + 0.225 * ready,
      0.39 + 0.39 * near,
      0.11,
      -0.22,
      1.45,
      -0.42 + 0.34 * (ready - near),
      0.17,
    );
  }
  if (pace) trailSwords(m, f, c ? lerp(pace, 1, c.weight) : pace, push);
}

// Let the knee draw under the belt as the jet accelerates. The free
// shoulder opens first, then the opposite blade and boot lead the climb.
const ascent = motionTrack({
  lift: [
    [0, 0],
    [0.21, 1],
    [0.57, 0.16],
    [0.86, 0.69],
    [1.4, 0.21],
  ],
  switch: [
    [0, 0],
    [0.28, 0.07],
    [0.63, 0.9],
    [0.88, 0.94],
    [1.31, 0.33],
  ],
});
const diveTrack = motionTrack({
  headFirst: [
    [0, 0],
    [0.122, 0.28],
    [0.326, 1],
    [0.73, 0.95],
    [1.7, 0.66],
  ],
  scoop: [
    [0, 0],
    [0.143, 1],
    [0.229, 0.91],
    [0.455, 0],
  ],
  reach: [
    [0, 0],
    [0.19, 0.28],
    [0.409, 1],
    [0.86, 0.54],
    [1.3, 0.83],
  ],
});
// During a longer slide the leading boot holds the line. A low shoulder
// absorbs the first load, the trailing arm sweeps up for balance, then
// the chest rises ahead of the step out.
const skid = motionTrack({
  carve: [
    [0, 0],
    [0.245, 0],
    [0.445, -0.37],
    [0.53, -0.32],
    [0.775, 1],
    [1.14, -0.69],
    [1.34, -0.42],
    [1.63, 0.66],
    [1.91, 0.1],
  ],
  brake: [
    [0, 0],
    [0.145, 1],
    [0.34, 0.83],
    [0.58, 0.32],
    [0.93, 0.14],
    [1.56, 0],
  ],
  lean: [
    [0, 0],
    [0.2, 0.08],
    [0.43, 1],
    [0.72, 0.86],
    [1.27, 0.19],
    [1.69, 0.39],
  ],
  guard: [
    [0, 0],
    [0.21, 0],
    [0.51, 0.94],
    [0.77, 1],
    [1.13, 0.21],
    [1.65, 0.42],
  ],
});
const coast = {};
const upstroke = {},
  downstroke = {};

// Drive into the descent, then unroll from the hips so the feet reach
// forward just before contact. The regular fall pose supplies the brace.
function bankAndClimb(m, t, p, free) {
  const { hips, spine, chest, neck, head } = m.bones;
  const side = p.flightState?.jetSide ?? p.bankSide ?? p.springSide ?? 1;
  // A square wall plant has its own wind-up. Let it lift the arms once,
  // without the generic climbing kick pushing the same wrist upward.
  const rebound = p.flightState?.rebound;
  const plant = rebound ? rebound.weight * (1 - smooth((rebound.age - 0.201) / 0.124)) : 0;
  const kick = p.kick ? sin((pi * p.kick) / 0.47) * (1 - plant) : 0;
  const lift = max(kick, p.flightState?.climb ?? p.climbing ?? 0) * free;
  // A slash already brakes a power dive in the controller. Preserve
  // the incoming shoulder velocity as that brake first engages.
  const action = p.flightState?.action;
  const inverted = action?.inverted || 0;
  const unrollWeight = lerp(free, smooth(free), inverted);
  const tilt = p.flightState?.dive ?? p.diving ?? 0;
  const inertia = inverted ? 0.32 * (1 - smooth((action.age - 0.043) / 0.084)) : 0;
  const drop = lerp(tilt, max(tilt, inverted), inertia) * unrollWeight;
  if (lift > 0.001) {
    ascent(p.flightState?.climbAge || 0, upstroke);
    const rise = upstroke.lift * (1 - kick);
    const change = upstroke.switch * (1 - kick);
    const turn = side * (1 - 1.52 * change);
    const bank = (0.13 + 0.36 * kick + 0.36 * rise - 0.63 * change) * side;
    joint(hips, lift, 0.22 - 0.37 * kick - 0.32 * rise, -0.36 * turn, bank);
    joint(spine, lift, -0.13 + 0.21 * rise, 0.23 * turn, -0.38 * bank);
    joint(chest, lift, -0.08, 0.28 * turn, -0.28 * bank);
    joint(neck, lift, -0.17, 0.04 * side);
    joint(head, lift, -0.21 - 0.16 * rise, 0.09 * turn, -0.07 * turn);
    for (const b of m.sides) {
      const lead = (1 + b.s * side * (1 - 2 * change)) / 2;
      const beat = sin(6 * t + b.s);
      legs(
        b,
        lift,
        lerp(-0.29 + 0.21 * rise, 1.06 + 0.53 * kick + 0.74 * rise, lead),
        lerp(0.48 + kick * 0.42, 1.32 + beat * 0.2 + 0.57 * rise, lead),
        0.24,
        0.51,
      );
      armPose(
        b,
        lift,
        lerp(1.21 + 0.35 * kick + 0.87 * rise, -0.81 + 0.18 * beat, lead),
        lerp(0.43, 1.06 + 0.36 * rise, lead),
        lerp(0.94 + 0.28 * rise, 0.36, lead),
        0.16,
        -0.27,
        1.31,
        0.06,
      );
    }
  }
  if (drop > 0.001) {
    const { headFirst, scoop, reach } = diveTrack(p.flightState?.diveAge || 0, downstroke);
    const unroll = p.flightState?.unroll || 0;
    joint(
      hips,
      drop,
      1.59 + 0.86 * headFirst - 0.23 * scoop - 1.43 * unroll,
      -side * (0.22 + 0.22 * scoop),
      side * (0.21 + 0.47 * scoop - 0.31 * headFirst),
    );
    joint(spine, drop, 0.14 + 0.25 * scoop, 0.2 * side);
    joint(chest, drop, -0.07, 0.18 * side, -0.13 * side);
    joint(neck, drop, -0.37 + 0.16 * headFirst, 0, 0);
    joint(head, drop, -0.26 + 0.15 * headFirst, -0.14 * side);
    for (const b of m.sides) {
      const lead = (1 + b.s * side) / 2;
      legs(
        b,
        drop,
        lerp(-0.1 + 0.29 * scoop, 0.42 + 1.22 * scoop, lead),
        lerp(0.24 + 0.46 * scoop, 0.66 + 1.14 * scoop, lead),
        0.21 + 0.19 * scoop,
        0.55 + 0.08 * headFirst,
      );
      armPose(
        b,
        drop,
        lerp(0.21 + 2.09 * reach, -0.67 + 0.29 * scoop, lead),
        lerp(1.31 - 0.87 * reach, 0.53 + 0.83 * scoop, lead),
        0.32 + 0.43 * scoop,
        0.16,
        -0.24,
        1.19 - 0.63 * reach,
        -0.07,
      );
    }
  }
}
function slidePose(m, p, weight, yaw) {
  const { hips, spine, chest, neck, head } = m.bones;
  const side = p.flightState?.slideSide ?? p.springSide;
  // With residual thrust the hips can outrun the hand. Open the lead
  // elbow on entry so the edge arcs around the boot before the tip
  // reaches the roof, instead of snapping through the vertical.
  const swing = 4 * weight * (1 - weight) * (p.flightState?.burst || 0);
  const { brake, lean, guard, carve } = skid(p.flightState?.slideAge || 0, coast);
  const turn = p.flightState?.bank || 0;
  hips.position.y += (0.468 - 0.083 * brake + 0.065 * lean - 0.092 * carve - hips.position.y) * weight;
  joint(
    hips,
    weight,
    -0.23 - 0.25 * brake + 0.22 * lean - 0.13 * carve,
    yaw - side * (0.43 + 0.215 * carve),
    (0.23 - 0.17 * lean) * side + 0.21 * turn,
  );
  joint(
    spine,
    weight,
    0.31 + 0.17 * brake + 0.22 * lean,
    side * (0.35 + 0.19 * lean + 0.37 * carve),
    (0.07 + 0.14 * lean) * side,
  );
  joint(
    chest,
    weight,
    0.23 + 0.34 * carve,
    side * (0.41 - 0.38 * guard + 0.33 * carve),
    (-0.13 + 0.31 * lean) * side,
  );
  joint(neck, weight, -0.14 - 0.17 * lean, -0.13 * side, -0.14 * lean * side);
  joint(
    head,
    weight,
    -0.16 - 0.22 * lean,
    (-0.16 + 0.21 * guard - 0.44 * carve) * side,
    (-0.13 - 0.1 * lean) * side,
  );
  for (const limb of m.sides) {
    const forward = limb.s === side;
    setAnkle(
      m,
      limb,
      weight,
      forward ? 0.195 : 0.282,
      forward ? 0.134 : 0.177,
      forward ? 0.741 - 0.098 * carve : -0.21 - 0.163 * carve,
      forward ? 0.18 : 0.94,
      yaw,
      forward ? -0.41 + 0.28 * carve : 0.72 + 0.32 * carve,
    );
    armPose(
      limb,
      weight,
      forward
        ? -0.58 - 0.36 * brake - 0.26 * guard - 0.64 * carve + 0.9 * swing
        : 0.64 + 0.51 * brake + 0.61 * guard + 0.58 * carve,
      forward
        ? 0.98 + 0.34 * brake + 0.47 * guard - 0.89 * carve + 0.55 * swing
        : 0.65 + 0.21 * turn + 0.31 * lean - 0.39 * carve,
      forward ? 0.37 + 0.31 * carve + 0.75 * swing : 0.84 + 0.46 * guard - 0.51 * carve,
      0.22 + (forward ? -0.46 : 0.17) * carve,
      -0.19 + (forward ? 0.29 : -0.37) * carve,
      1.41 - 0.19 * guard + (forward ? 0.34 : -0.51) * carve,
      -0.28 + 0.45 * lean + (forward ? 0.39 : -0.44) * carve,
    );
  }
}
export function scoutPose(m, t, p = {}) {
  resetSockets(m);
  const f = p.flightState;
  const air = f?.weight ?? 0,
    speed = p.speed ?? 0,
    lean = p.lean ?? 0;
  stride(m, t, p, f);
  stepDown(m, f);
  loadTurn(m, f?.cutback);
  turn.identity();
  if (air > 0.0001) flight(m, t, f, air, turn);
  if (f) readyBlade(m, f, air);
  const action = choreograph(m, p, turn);
  const dip = dive(m, f?.action, action);
  if (f?.action?.leap) raisePounce(m, f.action);
  const yaw = f ? deltaAngle(f.yaw, p.yaw) : 0;
  // Stay braced through the first footfall even if the player was
  // finishing a strike. The landing takes the weight from that pose.
  const approach = f?.approach;
  const runOut = approach?.stop?.run || 0;
  const hold = approach
    ? f.unplant * (1 - smooth((f.landing - 0.108 + 0.098 * runOut) / (0.1 - 0.031 * runOut)))
    : 0;
  const ready = f?.preparation ?? p.prepare;
  const prepare = hold ? lerp(ready, approach.prepare, hold) : ready;
  const descent = f?.descent ?? p.drop ?? 0;
  const fall = hold ? descent + (approach.drop - descent) * hold : descent;
  // A fast exit is still following its tangent. Break the streamline only
  // to get the feet underneath for contact, or as speed runs out.
  const brace = (f?.facade?.approach || 0) * 0.57;
  const transit = (f?.travel?.weight || 0) * (1 - brace) * (1 - Math.min(1, (prepare || 0) / 0.87));
  const drop = fall * (1 - transit) * (1 - action * (1 - smooth(prepare || 0)));
  const age = f?.descentAge ?? p.dropAge;
  const dropAge = hold ? age + (approach.age - age) * hold : age;
  balancePose(
    m,
    t,
    hold || drop !== p.drop || dropAge !== p.dropAge || prepare !== p.prepare
      ? { ...p, drop, prepare, dropAge, hold }
      : p,
  );
  bankAndClimb(m, t, p, 1 - action);
  airborne(m, p, action);
  slidePoseAtWall(m, f, 1 - action);
  wallPose(m, f, turn, 1 - action);
  parkourPose(m, f, 1 - action);
  if (f?.cork) lineCorkscrew(m, f, turn);
  m.bones.hips.quaternion.premultiply(offset.setFromAxisAngle(up, yaw));
  footwork(m, p, yaw);
  const skidWeight = f?.skid ?? p.slide ?? 0;
  const slide = max(f?.brake || 0, skidWeight + (f?.skimStep || 0) * (1 - skidWeight));
  if (slide > 0.001) slidePose(m, p, slide * (1 - action), yaw);
  sliding(m, p, action);
  conformFeet(m, p, action);
  // A full rotation belongs to the whole body. Blending it like a
  // second stance would reverse its direction halfway through the
  // arc when interrupted by a jet tap, skid or drop.
  if (turn.w !== 1) {
    turn.premultiply(offset).multiply(offset.invert());
    m.bones.hips.quaternion.premultiply(turn);
  }
  for (const b of m.sides) grip(b);
  const plant = f ? smooth(f.unplant) * smooth(f.landing / 0.058) : 0;
  const free = air * (1 - smooth(drop)) * (1 - plant);
  spotPose(m.bones, f, m.mesh?.material.userData.gaze?.value);
  carry(m, max(free, action * air) * (1 - slide), 1.006 - 0.06 * action - dip, 0.023);
  beltShift(m.bones.hips, f, yaw, free * (1 - slide) * (1 - action));
  if (f?.action?.leap) ridePounce(m, p, f.action);
  if (f?.travel?.ridge) carryShoulder(m, p, f.travel.ridge);
  leaveSurface(m.bones.hips, f, (1 - action) * (1 - slide) * (1 - plant));
  touchWall(m, f, yaw, (1 - action) * (1 - slide) * (1 - plant));
  bufferWall(m, f, 1 - action);
  plantWall(m, f, yaw, (1 - action) * (1 - slide));
  wallFeet(m, p, (1 - action) * (1 - slide));
  landingFeet(m, p, action);
  landing(m, p, action);
  runningJump(m, p, action);
  precisionFeet(m, p, action);
  supportBoots(m, p);
  if (p.reverseGrip) captainGuard(m, t, p.reverseGrip === "face", p.viewYaw);
  scoutHands(m, f);
  articulateArms(m);
  shoulderGirdle(m, f);
  setKnees(m);
  matchContact(m, p);
  skirtWall(m, f, 1 - action);
  clearGround(m, p);
  tracePitch(m, f, 1 - action);
  animateHead(m, t, f, p.land);
  m.gear?.(t, f, p.ground || !f ? 0.022 : -1.26, p);
  m.scarf?.(
    t,
    max(air * 0.4, sat(speed / 35)),
    lean,
    air * (0.36 + 0.38 * (f?.rush || 0)),
    !!p.menu,
    streamers(m, f, t),
  );
}
