import { footfall } from "../world/footfall.mjs";
import { clearArms } from "../world/clearance.mjs";
import { advanceInjury } from "../animation/recovery.mjs";
import { strideContacts, advanceStride } from "../animation/stride.mjs";
import { roster } from "./blueprints.mjs";
import { dropGuard } from "../game/nape.mjs";
import { rig } from "../animation/rig.mjs";
import { equip } from "../game/forge.mjs";
import { titanPose } from "../animation/motion.mjs";
import { trackScout } from "../animation/titan-specials.mjs";
import { settlePaws } from "../animation/paw-support.mjs";
import { V, clamp, decay, deltaAngle, smooth } from "../shared.mjs";

export function giant(index, x, z, yaw = 0) {
  return buildGiant(roster[index], index, x, z, yaw);
}
export function buildGiant(spec, index, x, z, yaw = 0, scale = 1) {
  const id = spec.id,
    model = rig(id, spec.slot),
    blue = model.profile;
  model.root.add(model.bones.hips);
  model.root.scale.setScalar((blue.height * scale) / 1.8);
  const ent = {
    ...spec,
    index,
    model,
    maxHp: spec.hp,
    h: blue.height * scale,
    low: id === "jaw",
    pos: new V(x, 0, z),
    vel: new V(),
    yaw,
    phase: 0,
    walk: 0,
    aim: 0,
    turn: 0,
    hit: 0,
    guard: null,
    covered: false,
    dead: 0,
    wind: 0,
    smash: 0,
    timeout: 1.2,
    stun: 0,
    age: 0,
    fall: null,
    attackTime: 0,
    attackLength: 0,
    resolved: false,
    sequence: 0,
    ward: 0,
    loft: 0,
    launchHeight: 0,
    target: new V(),
    dir: new V(),
    face: new V(),
    nape: new V(),
    pivot: new V(),
    heart: new V(),
    palm: new V(),
    handL: new V(),
    collar: [new V(), new V()],
    pins: [new V(), new V()],
    pose: {},
  };
  if (id === "war") equip(ent, 0);
  poseGiant(ent, 0);
  return ent;
}
// The same rig is evaluated before collision detection and by the live renderer.
// Anchors follow the neck even while the torso twists or the animal crouches.
export function poseGiant(e, t, world) {
  const { model: m, pose } = e;
  Object.assign(pose, {
    loft: e.loft,
    walk: e.walk,
    phase: e.phase,
    wind: e.wind,
    smash: e.smash,
    hit: e.reaction ?? e.hit * smooth((1 - e.hit) / 0.21),
    turn: e.turn,
    aim: e.aim,
    normal: !!e.normal,
  });
  m.root.rotation.set(0, e.yaw, 0, "YXZ");
  m.root.position.copy(e.pos);
  // The rig only needs the live district during the foot solve.
  if (pose.steps && world?.district?.changed?.size) {
    pose.steps.terrain = world.district;
    pose.steps.sampleTime = t;
  }
  titanPose(m, t, pose);
  if (pose.steps) pose.steps.terrain = null;
  m.root.updateMatrixWorld(true);
  if (e.low && pose.steps) {
    // The clearance solver below pushes the palm away from obstacles.
    // Capture the uncorrected pad for the next stride. Re-anchoring a
    // deflected palm would apply the same push twice at touchdown.
    for (const { hand } of m.sides) {
      const step = pose.steps[hand.name];
      (step.pad ??= hand.matrixWorld.clone()).copy(hand.matrixWorld);
    }
  }
  if (world) {
    clearArms(e, world);
    if (e.low && !pose.rise) settlePaws(m);
  }
  readAnchors(e);
}
export function readAnchors(e) {
  const m = e.model;
  let { head, chest, neck, hand1 } = m.bones;
  e.face.setFromMatrixPosition(head.matrixWorld);
  e.heart.setFromMatrixPosition(chest.matrixWorld);
  e.palm.setFromMatrixPosition(hand1.matrixWorld);
  e.handL.setFromMatrixPosition(m.sides[0].hand.matrixWorld);
  e.pivot.setFromMatrixPosition(neck.matrixWorld);
  const thick = m.profile.body[5] * m.scale;
  // The crouching Jaw has a thick mane above the skull. Keep the
  // contact on the back of the neck so the scout clears the ridge.
  e.nape.set(0, -0.039, -thick * (e.low ? 1.63 : 1.23)).applyMatrix4(neck.matrixWorld);
  for (let i = 0; i < 2; i++) {
    const sign = i === 0 ? 1 : -1;
    e.collar[i].set(0, 0.021, 0.044).applyMatrix4(m.sides[1 - i].arm.matrixWorld);
    e.pins[i].set(sign * thick * 0.79, -0.067, -thick * 0.84).applyMatrix4(neck.matrixWorld);
  }
}

export const facing = (angle) => new V(Math.sin(angle), 0, Math.cos(angle));
export function titanMass(e) {
  const build = e.id === "armored" ? 1.27 : e.model.profile.belly > 40 ? 1.21 : 1;
  return (e.h / 17) ** 2.45 * build;
}
export const horizontal = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export function cancel(e, seconds = 0.65) {
  // Gameplay can interrupt a move on any tick. Keep that exact articulated
  // pose while the muscles unload, even if the target is still airborne.
  // A topple already handed the pose and momentum to the fall solver.
  // Capturing the pounce again would replay it when the actor stands up.
  if (e.hp && !e.fall && (e.attackTime || e.pose.cover || e.pose.intercept || e.pose.punch)) {
    // High-detail fingers and hair are not on the simulation rig.
    // Preserve the signals needed to reconstruct their last pose,
    // even if the renderer skipped the frame before contact.
    const { wind, smash, walk, phase, run, block, punch, kick, link, hit, guardSide, cover, swat, balance } =
      e.pose;
    e.pose.release = {
      gesture: {
        wind,
        smash,
        highSnatch: e.pose.highSnatch,
        intercept: e.pose.intercept,
        walk,
        phase,
        run,
        block,
        punch,
        kick,
        link,
        hit,
        guardSide,
        cover,
        swat,
        balance: { lean: balance?.lean, bank: balance?.bank },
      },
      from: e.model.list.map((b) => ({ name: b.name, q: b.quaternion.clone() })),
      hips: e.model.bones.hips.position.clone(),
      age: 0,
      duration: e.id === "beast" ? 0.39 : e.low ? 0.23 : 0.264,
    };
    if (cover && guardSide && !e.normal && e.id !== "jaw" && e.id !== "war") {
      // Return over the same shoulder if a hit interrupts the guard.
      // The short arc from behind the neck can go through the head.
      const limb = e.model.sides[guardSide > 0 ? 1 : 0];
      const frame = e.pose.release.from.find((b) => b.name === limb.arm.name);
      frame.mid = frame.q.clone().setFromAxisAngle(limb.humerus.axis, 1.42 * guardSide * cover);
    }
    if (e.low && e.pos.y > 0 && !e.loft) {
      const prev = e.previousOrigin?.y ?? e.pos.y;
      e.dropSpeed = clamp((e.pos.y - prev) / Math.max(0.001, e.interval || 1 / 120), -41, 16);
    }
  }
  dropGuard(e);
  e.wind = e.smash = e.attackTime = 0;
  e.stun = Math.max(seconds, e.pose.rise ? e.pose.rise.duration - e.pose.rise.age : 0);
  e.timeout = e.stun + 0.32;
  e.resolved = false;
}
export function turnTo(e, yaw, rate, dt) {
  let delta = deltaAngle(e.yaw, yaw);
  e.yaw += clamp(delta, -rate * dt, rate * dt);
  e.turn += (clamp(delta, -1, 1) - e.turn) * decay(6, dt);
}
export function advanceGiant(e, t, dt, world) {
  // Keep a single previous pose for release velocities. These are world
  // transforms, so a running arm carries its swing through the first tick.
  for (const bone of e.model.list) {
    if (!bone.userData.previous) bone.userData.previous = bone.matrixWorld.clone();
    else bone.userData.previous.copy(bone.matrixWorld);
  }
  e.interval = dt;
  // If a line is already taut, brace against it through the release.
  // Choose during the first step, before the shoulders begin to turn.
  if (e.wind <= 0.32 && (e.id === "attack" || e.id === "beast" || e.id === "armored"))
    e.pose.bracedPull = !!e.wind && world?.p?.hooked === e;
  // A fading windup can outlast the swipe clock. Don't wind up again
  // when smash resets during recovery.
  if (e.normal || e.id === "attack") {
    if (!e.wind) e.pose.rakeReleased = false;
    else if (e.smash >= 0.23) e.pose.rakeReleased = true;
  }
  (e.previousOrigin ??= new V()).copy(e.model.root.position);
  if (e.pose.release) {
    e.pose.release.age += dt;
    if (e.pose.release.age >= e.pose.release.duration) e.pose.release = null;
  }
  if (e.dropSpeed != null && !e.attackTime && !e.loft) {
    e.dropSpeed -= dt * 72;
    e.pos.y = Math.max(0, e.pos.y + dt * e.dropSpeed);
    if (!e.pos.y) e.dropSpeed = null;
  }
  advanceInjury(e, dt);
  e.age += dt;
  e.ward = Math.max(0, e.ward - dt);
  if (e.loft > 0) {
    e.loft = Math.max(0, e.loft - dt);
    e.pos.y = 4 * e.loft * (0.78 - e.loft) * Math.min(14, e.h * 0.68);
    // Carry the height of an airborne target into the spire arc. Ease it
    // out with zero added velocity at both launch and ground contact.
    e.pos.y += e.launchHeight * smooth(e.loft / 0.78);
    if (!e.loft) e.launchHeight = 0;
  }
  // A second impact can arrive while the first recoil is still unwinding.
  // Drive the continuous reaction from the impulse envelope. Never reset
  // the pose to zero on a new impact or snap a blocking arm into recoil.
  const recoil = e.reaction ?? 0;
  e.reaction = recoil + (e.hit - recoil) * decay(e.hit > recoil ? 23 : 34, dt);
  e.hit = Math.max(0, e.hit - dt * 2.5);
  e.stun = Math.max(0, e.stun - dt);
  e.timeout = Math.max(0, e.timeout - dt);
  advanceStride(e, dt, world?.p, world?.e === e, world?.district);
  strideContacts(e, dt);
  if (e.low && e.pose.link === undefined && world?.p?.pos) trackScout(e, world.p.pos, dt);
  poseGiant(e, t, world);
  footfall(world, e);
}
