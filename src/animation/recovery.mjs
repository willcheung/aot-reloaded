import { riseChest } from "./imported-motion.mjs";
import { bindUpperBody } from "../world/upper-body.mjs";
import { armRecovery, disabledArm, napeDefense, supportSide } from "../game/vulnerability.mjs";
import { advanceReactions } from "./reaction.mjs";
import { gripAtRest } from "./grip.mjs";
import { toeReach } from "../characters/foot-shape.mjs";
import { liftPads } from "./load-pads.mjs";
import { Quaternion } from "three";
import { V, smooth, lerp, clamp, deltaAngle } from "../shared.mjs";
import { footprint, treeClearance } from "../world/streets.mjs";
import { reserveKneel } from "../world/landing.mjs";
import { follow, reachArc } from "./limbs.mjs";

// Place the feet under the new centre of mass, staying on the same side
// of the nearest obstruction. Never stand a fallen giant inside a building.
function regainFooting(g, body) {
  const { e, hip } = body;
  const origin = e.pos.clone().setY(0);
  const goal = hip.p.clone().setY(0);
  const x = goal.x - origin.x,
    z = goal.z - origin.z;
  const margin = g.forest ? treeClearance(e) : footprint(e);
  const n = Math.ceil(Math.hypot(x, z) / 0.4);
  for (let i = 1; i <= n; i++) {
    const u = origin.x + (x * i) / n,
      v = origin.z + (z * i) / n;
    if (
      Math.hypot(u, v) > 138 ||
      (g.forest ? g.district.treeAt(u, v, margin) : g.district.surface(u, v, margin))
    )
      break;
    e.pos.x = u;
    e.pos.z = v;
  }
  e.pos.y = 0;
  e.path = null;
}

// The camera starts rounding an obstruction before the head comes up.
export const riseTime = (body) =>
  Math.min(
    4.29,
    Math.max(Math.min(3.78, 1.24 + 1.16 * body.tempo), body.landedAt ? body.landedAt + 0.65 : Infinity),
  ) + (body.response?.exposed ? 0.65 : 0);

// Keep shoulder and hip sockets independent of the rotating trunk. Their
// endpoints start at the last world-space contacts of the fallen body.
function supports(m, side) {
  const axes = new Map();
  for (const { s, arm, hand, thigh, foot } of m.sides) {
    for (const [joint, end] of [
      [arm, hand],
      [thigh, foot],
    ]) {
      const origin = end.getWorldPosition(new V());
      // The free hand follows the outside of the body. A straight line
      // through the shoulder would whip a long arm across the street.
      const free = m.id !== "jaw" && s !== side && end === hand;
      if (free) chord.subVectors(origin, joint.getWorldPosition(socket)).normalize();
      axes.set(joint, {
        end,
        s,
        leg: end === foot,
        q: joint.getWorldQuaternion(new Quaternion()),
        free,
        origin,
        firstYaw: free ? Math.atan2(chord.x, chord.z) : 0,
        firstPitch: free ? Math.asin(clamp(chord.y, -1, 1)) : 0,
        goal: new V(),
        correction: new Quaternion(),
        pose: { quaternion: new Quaternion() },
      });
    }
  }
  return axes;
}

// Handoff from the world solver to the normal upright, yaw-only root.
// Re-express the *same* hip frame in its new parent before blending.
export function standUp(g, body) {
  const { e, age, tempo } = body;
  if (!body.temporary || !e.hp || age < riseTime(body)) return false;
  const m = e.model,
    {
      root,
      bones: { hips },
    } = m;
  const pos = hips.getWorldPosition(new V()),
    q = hips.getWorldQuaternion(hips.quaternion.clone());
  regainFooting(g, body);
  reserveKneel(g, e, body.response.buckle);
  root.position.copy(e.pos);
  root.rotation.set(0, e.yaw, 0, "YXZ");
  hips.position.copy(root.worldToLocal(pos));
  hips.quaternion.copy(root.quaternion).invert().multiply(q);
  root.updateMatrixWorld(true);
  // The long supporting forearm sweeps farther than the other rigs.
  // Give the palm time to rotate flat before the shoulder drives up.
  const duration = 1.34 * tempo + (e.low ? 0.02 : e.id === "beast" ? 0.48 : 0.36);
  const side = body.response.buckle;
  const handSide = supportSide(e, side);
  e.pose.rise = {
    age: 0,
    duration,
    side,
    handSide,
    // A hooked Scout is pulling on the nape. Commit to the braced
    // rise before the palm takes weight, even if the line lets go later.
    braced: g.p?.hooked === e,
    grip: gripAtRest(body),
    pads: body.pads,
    contacts: bindUpperBody(body),
    from: m.list.map((b) => ({ name: b.name, q: b.quaternion.clone() })),
    hips: hips.position.clone(),
    axes: supports(m, handSide),
    support: {},
    correctedAt: 0,
  };
  e.pose.groundBodies = null;
  e.stun = duration;
  e.timeout = duration + 0.46;
  e.walk = e.turn = e.hit = e.dead = e.reaction = 0;
  e.vel.set(0, 0, 0);
  e.fall = null;
  e.age += age;
  g.emit("rise", e.heart, 0, e.id);
  return true;
}

function armLoad(seconds) {
  // Leave the hand to the initial two-arm recoil before the pursuit
  // starts. Two simultaneous IK targets can accelerate the same wrist.
  return smooth((armRecovery - seconds - 1.5) / 0.48) * smooth(seconds / 0.61);
}

export function advanceInjury(e, dt) {
  const { pose } = e;
  advanceReactions(pose, dt);
  if (e.hunt) {
    const guard = napeDefense(e);
    // The shoulder rises before the elbows close. A clinch on the last
    // bar is deeper and lasts until a knee gives way.
    const seal = guard === "stance" ? 1 : 0;
    const tuck = seal || (guard === "speed" || guard === "attack" ? 0.57 : 0);
    pose.hunch = lerp(pose.hunch || 0, tuck, 1 - Math.exp(-13 * dt));
    const hands = seal && !e.attackTime && !e.stun && !disabledArm(e, 1) && !disabledArm(e, -1) ? 1 : 0;
    pose.enclose = lerp(pose.enclose || 0, hands, 1 - Math.exp(-8 * dt));
    if (e.refractory) {
      pose.protectLeft = armLoad(e.refractory[3]);
      pose.protectRight = armLoad(e.refractory[4]);
    }
  }
  if (pose.rise && (pose.rise.age += dt) >= pose.rise.duration) pose.rise = null;
  if (e.openTime) e.openTime = Math.max(0, e.openTime - dt);
  if (e.refractory)
    for (let i = 1; i < e.refractory.length; i++) e.refractory[i] = Math.max(0, e.refractory[i] - dt);
}

const target = new V(),
  pole = new V();
const brace = new Quaternion(),
  elbowAxis = new V(1, 0, 0),
  rollAxis = new V(0, 0, 1);
// During a roll a hand or a shin can be the lowest support. Lifting the
// pelvis along that support leaves the joint angles intact. Rotating a
// straight ankle to the nearest point on a sphere flips it at the pole.
function groundLimbs(m, u) {
  if (u > 0.86) return;
  const pad = m.root.scale.y * smooth(u / 0.064) * (1 - smooth((u - 0.68) / 0.18));
  const { hips, head } = m.bones;
  m.root.updateMatrixWorld(true);
  let gap = 0.069 * pad - head.matrixWorld.elements[13];
  for (const { fore, hand, shin, foot, toes } of m.sides) {
    if (toes) {
      // Jaw rests on its claws. The toe pivot is below the ankle bone.
      const toe = target.set(0, -23 * m.scale, 0).applyMatrix4(toes.matrixWorld).y;
      const wrist = target.set(0, -110 * m.scale, 0).applyMatrix4(hand.matrixWorld).y;
      gap = Math.max(gap, -toe * smooth(u / 0.045), -wrist * smooth(u / 0.045));
    }
    gap = Math.max(
      gap,
      0.056 * pad - shin.matrixWorld.elements[13],
      0.052 * pad - foot.matrixWorld.elements[13],
      0.051 * pad - fore.matrixWorld.elements[13],
      0.051 * pad - hand.matrixWorld.elements[13],
    );
  }
  if (gap > 0) hips.position.y += gap / m.root.scale.y;
  return gap > 0;
}

function footing(m, rise, limb, u, weight) {
  const { root } = m;
  const { s, foot } = limb;
  const loaded = s !== rise.side;
  const frames = rise.support;
  // The rounded tips turn up. Bear on the pad behind them.
  const { top, bottom, leg } = m.profile;
  const toe = (toeReach(bottom - top, leg[7], m.id === "beast") - 0.48 * leg[7]) * m.scale;
  const y = foot.userData.ref.y;
  // The heel stays high until the trailing leg swings through. Each
  // step releases one support while the other is still carrying mass.
  const step = loaded ? smooth((u - 0.756) / 0.189) : smooth((u - 0.565) / 0.222);
  const heel = loaded ? 0 : 1.06 * (1 - step);
  root.localToWorld(
    target.set(
      foot.userData.ref.x * (m.profile.stance ?? 1) + s * (loaded ? 0.057 : -0.018) * (1 - step),
      y * Math.cos(heel) + toe * Math.sin(heel) + 0.055 * Math.sin(Math.PI * step),
      lerp(loaded ? 0.28 : -0.371, s * 0.032, step),
    ),
  );
  pole.set(s * (loaded ? 0.48 : -0.18), loaded ? 0.06 : -0.21, 1).applyQuaternion(root.quaternion);
  reachArc(root, limb, target, pole, weight, frames, {
    leg: true,
    support: true,
    minimumDrop: 0.015,
    tilt: heel,
    soft: 0.046,
  });
}

// The folded rear leg can put the ankle almost level with the hip.
// Preserve the length of the shin and let the heel lift over the toes.
function kneel(m, rise, u, press, load) {
  const { root } = m;
  const { handSide, support: frames } = rise;
  const palm = 1 - smooth((u - 0.46) / 0.34);
  const weight = 1 - smooth((u - 0.83) / 0.16);
  for (const limb of m.sides) {
    const { s, arm, fore } = limb;
    footing(m, rise, limb, u, weight);
    if (s === handSide) {
      // The long fingers need a flat palm, the others can press
      // into the ground with the knuckles of a loose fist.
      const flat = m.id === "beast";
      const contact = (flat ? 1.02 : 1.82) * m.scale * m.profile.hand;
      // Plant outside the leading foot on a one-sided push.
      const width = handSide === rise.side ? 0.14 : 0.24;
      root.localToWorld(target.set(arm.userData.ref.x + s * width, contact + 0.57 * press, 0.355));
      pole.set(s * 0.68, 0.12, -1).applyQuaternion(root.quaternion);
      reachArc(root, limb, target, pole, palm, frames, {
        support: true,
        soft: 0.035,
        roll: flat ? -1.28 : 0,
      });
    } else {
      const hurt = !handSide || s === rise.side;
      arm.quaternion.multiply(brace.setFromAxisAngle(rollAxis, s * (hurt ? 0.17 : 0.51) * load));
      fore.quaternion.multiply(brace.setFromAxisAngle(elbowAxis, -(hurt ? 0.93 : 0.37) * load));
    }
  }
}
const socket = new V(),
  chord = new V(),
  parent = new Quaternion();

// A straight interpolation in local joint space can drive the ankle
// through the floor as the pelvis rolls over. Swing the whole chain
// toward the evolving contact, preserving the bend of the elbow/knee.
function guide(m, bone, axis, angle, side) {
  const { t, origin, goal, end, s, leg, correction } = axis;
  if (t < 1) {
    bone.getWorldPosition(socket);
    end.getWorldPosition(chord).sub(socket);
    if (axis.free) {
      const yaw = lerp(axis.firstYaw, axis.lastYaw, t);
      const lift = m.id === "beast" ? 0.36 + 0.74 * axis.sweep : 0.19;
      const arc = Math.sin(Math.PI * t ** (1 - 0.38 * axis.sweep));
      const pitch = Math.min(Math.PI / 2, lerp(axis.firstPitch, axis.lastPitch, t) + lift * arc);
      target.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    } else {
      const length = chord.length();
      target.lerpVectors(origin, goal, t);
      if (!leg && m.id === "beast") {
        // Lift the long fingers over the paving as the forearm rolls
        // from the back of the hand onto the heel of the palm.
        const handoff = smooth((t - 0.16) / 0.44) * (1 - smooth((t - 0.982) / 0.018));
        target.y += m.root.scale.y * 0.231 * handoff;
      }
      if (leg && s !== side) {
        // The sound foot sweeps outside the body on its way forward.
        pole.set(s, 0, 0).applyQuaternion(m.root.quaternion);
        target.addScaledVector(pole, Math.sin(Math.PI * t) * m.root.scale.y * 0.347);
      }
      target.sub(socket);
      const y = clamp(target.y, -length * 0.996, length * 0.996);
      target
        .setY(0)
        .setLength(Math.sqrt(length * length - y * y))
        .setY(y)
        .normalize();
    }
    brace.setFromUnitVectors(chord.normalize(), target);
  } else brace.identity();
  correction.rotateTowards(brace, angle);
  bone.getWorldQuaternion(brace);
  bone.parent.getWorldQuaternion(parent);
  bone.quaternion.copy(parent.invert()).multiply(correction).multiply(brace);
}

function rollIn(m, rise, u, roll) {
  const { axes } = rise;
  for (const [bone, axis] of axes) {
    axis.end.getWorldPosition(axis.goal);
    bone.getWorldQuaternion(axis.pose.quaternion);
    if (axis.free) {
      chord.subVectors(axis.goal, bone.getWorldPosition(socket)).normalize();
      const yaw = axis.lastYaw ?? axis.firstYaw;
      axis.lastYaw = yaw + deltaAngle(yaw, Math.atan2(chord.x, chord.z));
      axis.lastPitch = Math.asin(clamp(chord.y, -1, 1));
      // Beast's arm spans more than half his height. If the wrist has
      // nearly half a turn to travel, raise it early over the eave and
      // leave more time for its descent. Keep shorter swings close in.
      axis.sweep ??= m.id === "beast" ? smooth((Math.abs(axis.lastYaw - axis.firstYaw) - 1.57) / 1.26) : 0;
      const duration = m.id === "beast" ? 0.434 : 0.39;
      axis.t = smooth((u - 0.01) / (duration + 0.064 * axis.sweep));
    } else axis.t = axis.leg ? smooth((u - 0.005) / 0.36) : smooth((u - 0.01) / 0.316);
    follow(axis.pose, axis, 1 - axis.t);
  }
  m.bones.hips.position.lerp(rise.hips, 1 - smooth((u - 0.006) / 0.282));
  for (const frame of rise.from) {
    const bone = m.bones[frame.name];
    const axis = axes.get(bone);
    if (axis) {
      bone.parent.getWorldQuaternion(parent);
      bone.quaternion.copy(parent.invert()).multiply(axis.pose.quaternion);
    } else {
      const leg = /^(foot|shin|toes)/.test(frame.name);
      follow(bone, frame, 1 - (leg ? smooth((u - 0.045) / 0.315) : roll));
    }
  }
  // The long-armed Beast needs less turn for the same hand travel.
  const angle = (m.id === "beast" ? 5.76 : 8.64) * Math.max(0, rise.age - rise.correctedAt);
  rise.correctedAt = rise.age;
  for (const [bone, axis] of axes) guide(m, bone, axis, angle, rise.side);
}

// Roll the ribs over the hand, bring the trailing knee underneath,
// then load the opposite foot before picking the hand up. Blending to
// idle too soon lifts every contact at once, as if pulled up by a string.
export function recover(m, rise) {
  const {
    bones: { hips, spine, chest, neck, head },
  } = m;
  const u = rise.age / rise.duration,
    side = rise.side;
  const roll = smooth((u - 0.012) / 0.337),
    press = smooth((u - 0.42) / 0.26),
    stand = smooth((u - 0.542) / 0.409),
    regain = smooth((u - 0.69) / 0.304);
  if (m.id === "jaw") {
    // The live quadruped solve already puts four pads on the terrain.
    // Uncurl the neck after the elbows extend without displacing the feet.
    const lift = 1 - smooth((u - 0.275) / 0.512);
    head.rotation.x += 0.26 * lift;
    neck.rotation.x += 0.24 * lift;
    neck.rotation.z -= side * 0.23 * lift;
    if (u < 0.57) rollIn(m, rise, u, roll);
    groundLimbs(m, u);
    liftPads(m, rise);
    return;
  }
  const load = 1 - stand,
    shift = smooth((u - 0.37) / 0.27) * (1 - regain);
  const femur = m.sides[0].shin.position.length();
  const height = 0.06 + femur * 0.94;
  hips.position.y = lerp(height, hips.position.y, stand);
  hips.position.x += side * (0.058 * load - 0.126 * shift);
  hips.position.z += -0.067 * load + 0.104 * shift;
  const bend = (0.55 + (1.07 + Math.max(0, femur - 0.37) * 2.5) * (1 - press)) * (1 - regain);
  hips.rotation.x += 0.59 * bend;
  spine.rotation.x += 0.25 * bend;
  chest.rotation.x += 0.16 * bend;
  chest.rotation.z -= rise.handSide * (0.37 - 0.25 * press) * (1 - regain);
  chest.rotation.y += side * 0.16 * shift;
  neck.rotation.x -= 0.21 * bend;
  head.rotation.x -= 0.08 * bend;
  if (!rise.braced) riseChest(m, u, rise.handSide);
  kneel(m, rise, u, press, load);
  if (u < 0.57) rollIn(m, rise, u, roll);
  // A knee or elbow can raise the pelvis. Re-seat the supporting heel
  // after that last correction so the intact leg does not float with it.
  if (groundLimbs(m, u) && u > 0.31 && u < 0.75) {
    const pressFoot = smooth((u - 0.31) / 0.057) * (1 - smooth((u - 0.69) / 0.06));
    footing(m, rise, m.sides[side === 1 ? 0 : 1], u, pressFoot);
  }
  liftPads(m, rise);
}
