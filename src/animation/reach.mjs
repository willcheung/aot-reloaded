import { stanceDepth } from "./clash-motion.mjs";
import { attackStep } from "./attack-steps.mjs";
import { cuttingStep, forwardGait, freeArms, overlapAngle, strideCadence } from "./titan-run.mjs";
import { footLane, runningFoot, walkingFoot } from "./titan-gait.mjs";
import { roundhouseLeg } from "./roundhouse.mjs";
import { releaseTime } from "./titan-specials.mjs";
import { heelLift } from "./reaction.mjs";
import { follow, reachArc } from "./limbs.mjs";
import { Quaternion } from "three";
import { turnPalm, meetStone } from "./boulder.mjs";
import { shortThrow } from "./pitch.mjs";
import { padHeight, guardArm, toePivot } from "./anatomy.mjs";
import { catchPounce, gatherHind, postPalm } from "./jaw-landing.mjs";
import { stepArc, plantedHeading } from "./stride.mjs";
import { rubbleFooting } from "./rubble-footing.mjs";
import { ballDistance, raisedHeel } from "../characters/foot-shape.mjs";
import { V, clamp, smooth, sat, pi } from "../shared.mjs";
const posA = new V(),
  posB = new V(),
  posC = new V(),
  end = new V(),
  axis = new V(),
  bend = new V(),
  middle = new V();
const u = new V(),
  v = new V(),
  q = new Quaternion(),
  parent = new Quaternion(),
  rotation = new Quaternion();
const oldA = new Quaternion(),
  oldB = new Quaternion();
function turn(bone, origin, oldPoint, desired) {
  u.subVectors(oldPoint, origin).normalize();
  v.subVectors(desired, origin).normalize();
  q.setFromUnitVectors(u, v);
  bone.getWorldQuaternion(rotation);
  bone.parent.getWorldQuaternion(parent);
  bone.quaternion.copy(parent.invert()).multiply(q).multiply(rotation).normalize();
}
// Reserve the same clearance at full extension for the planted hip
// and the two-bone solver. Use world units to match their targets.
const extensionMargin = 0.005;

// Solve the bending plane and elbow position from the actual rest lengths.
// Unreachable goals stop at full extension without stretching the mesh.
export function reach(a, b, c, target, weight, pole, soft = 0) {
  if (weight < 0.00001) return;
  // Ease into the *bend plane*, too. Changing a pole vector abruptly
  // can flip an elbow even if the wrist moves just a millimetre.
  if (weight < 1) {
    oldA.copy(a.quaternion);
    oldB.copy(b.quaternion);
  }
  a.getWorldPosition(posA);
  b.getWorldPosition(posB);
  c.getWorldPosition(posC);
  let first = posA.distanceTo(posB),
    last = posB.distanceTo(posC);
  end.copy(posC).lerp(target, sat(weight));
  axis.subVectors(end, posA);
  let d = clamp(axis.length(), Math.abs(first - last) + 0.002, first + last - extensionMargin);
  if (soft) {
    const tail = (first + last) * soft;
    const start = first + last - tail;
    if (d > start)
      d = Math.min(first + last - 0.003, start + tail * (1 - Math.exp(-(axis.length() - start) / tail)));
  }
  if (c.name.startsWith("hand")) {
    // At close range the upper arm and forearm meet before the wrist
    // can reach the shoulder. Ease into that stop rather than folding
    // through the biceps when a target crosses the elbow.
    const floor = Math.sqrt(first * first + last * last + 2 * first * last * Math.cos((146 * pi) / 180));
    const blend = 0.065 * (first + last);
    if (d < floor + blend) d = floor + blend * Math.exp((d - floor - blend) / blend);
  }
  if (axis.lengthSq() < 1e-7) return;
  axis.normalize();
  end.copy(posA).addScaledVector(axis, d);
  let along = (first * first - last * last + d * d) / (2 * d);
  let height = Math.sqrt(Math.max(0, first * first - along * along));
  bend.copy(pole).addScaledVector(axis, -pole.dot(axis));
  if (bend.lengthSq() < 0.00001) bend.set(1, 0, 0);
  bend.normalize();
  middle.copy(posA).addScaledVector(axis, along).addScaledVector(bend, height);
  turn(a, posA, posB, middle);
  b.getWorldPosition(posB);
  c.getWorldPosition(posC);
  turn(b, posB, posC, end);
  if (weight < 1) {
    const retain = 1 - smooth(weight / 0.44);
    a.quaternion.slerp(oldA, retain);
    b.quaternion.slerp(oldB, retain);
  }
}
// Interpolate rotations for an arm crossing the plane of the shoulder.
// A straight line between the two wrist positions can pass directly
// through the shoulder and put the elbow on the opposite side in one tick.
const originA = new Quaternion(),
  originB = new Quaternion();
function unfold(a, b, c, target, w, pole, soft = 0.12) {
  if (w <= 0) return;
  originA.copy(a.quaternion);
  originB.copy(b.quaternion);
  reach(a, b, c, target, 1, pole, soft);
  a.quaternion.slerp(originA, 1 - w);
  b.quaternion.slerp(originB, 1 - w);
}
const handTarget = new V(),
  pole = new V(),
  a = new V(),
  b = new V(),
  goal = new V();
function posedPoint(root, x, y, z, out) {
  return root.localToWorld(out.set(x * 1.8, y * 1.8, z * 1.8));
}
const upAxis = new V(0, 1, 0),
  pivot = new Quaternion(),
  local = new Quaternion();
const guardPlane = new V(),
  guardGoal = new V(),
  guardPalm = new Quaternion();
// Cover is posed after the normal hand/foot solves so Jaw keeps three
// points of support and Beast never swaps his throwing arm. Locate the
// wrist relative to the articulated neck, in the rig's unscaled units.
export function coverNape(m, p) {
  const { cover: w, guardSide: s, swat = 0 } = p;
  if (!w) return;
  const { neck } = m.bones,
    side = m.sides[s > 0 ? 1 : 0],
    { arm, fore, hand } = side;
  if (p.followThrough) {
    const [upper, lower, palm] = p.followThrough;
    if (m.id === "female") upper.mid ??= new Quaternion().setFromAxisAngle(side.humerus.axis, 1.06 * s);
    follow(arm, upper, w);
    follow(fore, lower, w);
    follow(hand, palm, w);
    // On all fours the hip is directly between the guard and the
    // planted paw. Sweep the elbow outside it on the way down.
    if (m.id === "jaw") {
      arm.parent.getWorldQuaternion(local).invert();
      a.copy(upAxis).applyQuaternion(local);
      arm.quaternion.premultiply(pivot.setFromAxisAngle(a, -s * 0.43 * Math.sin(pi * w) ** 2));
    }
    return;
  }
  const thick = m.profile.body[5] * m.scale,
    palm = m.profile.hand * m.scale;
  const slide = 1 - smooth((w - 0.12) / 0.78);
  neck.localToWorld(
    guardGoal.set(
      s *
        ((m.id === "jaw" ? 0.98 : 1.61) * palm +
          slide * (m.id === "beast" ? 0.34 : m.id === "jaw" ? 0.15 : 0.245)),
      -0.041 + slide * 0.028,
      -thick * 1.23 - 0.81 * palm - slide * 0.16,
    ),
  );
  if (m.id === "jaw") {
    guardPlane.set(s * 0.92, 0.85 - 0.55 * slide, -0.42).applyQuaternion(m.root.quaternion);
  } else {
    // As the hand comes up, keep the elbow out from the ear. The chest
    // can turn more than a quarter turn relative to the stance.
    m.bones.chest.getWorldQuaternion(guardPalm);
    guardPlane.set(s * 1.27, 0.87 - 0.52 * slide, 0.17 - 0.69 * slide).applyQuaternion(guardPalm);
  }
  const frame = (p.wrist ??= {});
  (frame.upper ??= { q: new Quaternion(), moving: true }).q.copy(arm.quaternion);
  (frame.lower ??= { q: new Quaternion(), moving: true }).q.copy(fore.quaternion);
  (frame.palm ??= { q: new Quaternion(), moving: true }).q.copy(hand.quaternion);
  if (m.id === "jaw") {
    // Start the solve from a bent elbow. The planted paw can point
    // directly away from its goal on the neck, where the turn flips.
    fore.rotation.set(-1.88, 0, -0.1 * s, "YXZ");
  }
  reach(arm, fore, hand, guardGoal, 1, guardPlane, 0.12);
  if (swat && p.reachBack) {
    const back = a.set(0, 0, -1).applyQuaternion(m.root.quaternion);
    goal.subVectors(p.reachBack, guardGoal);
    const behind = goal.dot(back);
    // Never swing through the head to chase someone already in front.
    if (behind < 0) goal.addScaledVector(back, -behind);
    const size = m.root.scale.y;
    // A backhand follows a rear arc even if its target leaves the arc.
    // Let it miss rather than bending the elbow back through the shoulder.
    if (behind < goal.length() * 0.53) {
      goal.addScaledVector(back, goal.length() * 0.53 - Math.max(0, behind));
    }
    goal.clampLength(0, size * 0.58);
    guardGoal.addScaledVector(goal, swat);
    // Transport the original bend plane along the swing. A fixed
    // pole becomes ambiguous as the arm passes through it.
    arm.getWorldPosition(a);
    fore.getWorldPosition(guardPlane).sub(a);
    hand.getWorldPosition(b).sub(a).normalize();
    goal.subVectors(guardGoal, a).normalize();
    guardPlane.addScaledVector(b, -b.dot(guardPlane)).applyQuaternion(pivot.setFromUnitVectors(b, goal));
    reach(arm, fore, hand, guardGoal, 1, guardPlane, 0.12);
  }
  // Fingers lie across the neck, thumb toward the hairline. Unroll
  // the palm on the sweep rather than twisting the wrist into the back.
  const across = goal.set(-s, -0.06, -swat * 0.75).normalize();
  neck.getWorldQuaternion(guardPalm);
  guardArm(side, swat, across.applyQuaternion(guardPalm));
  // From the boxing guard, carry the elbow outside the ribs on both
  // sides. Taking whichever arc is shorter can wind the whole arm
  // through a full turn between the guard and its backhand release.
  if (m.id === "female") frame.upper.mid ??= new Quaternion().setFromAxisAngle(side.humerus.axis, 1.89 * s);
  follow(arm, frame.upper, 1 - w);
  follow(fore, frame.lower, 1 - w);
  follow(hand, frame.palm, 1 - w);
}
export function flatten(root, bone, angle, blend) {
  root.getWorldQuaternion(pivot);
  pivot.multiply(local.setFromAxisAngle(upAxis, angle));
  bone.parent.getWorldQuaternion(local);
  bone.quaternion.slerp(local.invert().multiply(pivot), blend);
}
// Raise the ankle just enough to clear rubble or a fallen limb. Evaluate in
// world space before bending the knee, so the leg keeps its bind lengths.
// The shoulder and hip steering handle obstacles taller than a step.
function stepOnto(root, p, bone, target, ankle, yaw = 0, span = 0) {
  const bodies = p.groundBodies;
  const lock = p.steps?.[bone.name];
  if (!bodies?.length && !lock?.previousLift && !p.steps?.terrain && !lock?.stone) return 0;
  const h = root.scale.y * 1.8;
  // On all fours the target sits at the wrist. Probe the whole palm
  // and knuckles, not just an ankle-sized spot under the joint.
  const paw = bone.name.startsWith("hand");
  const toe = h * (paw ? 0.072 : 0.045);
  const margin = toe * 2.47;
  const length = paw ? 0 : h * 0.068;
  const heading = root.rotation.y + yaw;
  const fx = Math.sin(heading),
    fz = Math.cos(heading);
  let height = 0;
  for (const b of bodies || []) {
    const { min: lo, max: hi } = b.box;
    if (
      target.x < lo.x - margin - length ||
      target.x > hi.x + margin + length ||
      target.z < lo.z - margin - length ||
      target.z > hi.z + margin + length ||
      lo.y > h * 0.3
    )
      continue;
    for (const { at, r } of b.contacts) {
      const dx = target.x - at.x,
        dz = target.z - at.z;
      const footprint = r + margin;
      // The front of a long foot reaches the obstruction before the
      // ankle. Sweep the whole sole over the support.
      const acrossSole = clamp(-dx * fx - dz * fz, 0, length);
      const d2 = (dx + fx * acrossSole) ** 2 + (dz + fz * acrossSole) ** 2;
      if (d2 >= footprint * footprint || at.y - r > h * 0.22) continue;
      const d = Math.sqrt(d2);
      const across = clamp(d - toe * 0.72, 0, r * 0.72);
      const top = at.y + Math.sqrt(Math.max(0, r * r - across * across));
      // Begin lifting a little before the toe reaches the limb. Keep
      // clearance as the support crosses from one sphere to the next.
      const weight = smooth((footprint - d) / (toe * 2.04)) * b.solid * b.settled;
      // The support is in the world, not under the airborne root.
      // A falling crawler must not lift the ground along with it.
      const step = smooth((0.22 - (at.y - r) / h) / 0.08);
      const lift = Math.min(h * 0.225, top) * step * weight;
      height = Math.max(height, lift);
    }
  }
  let tilt = 0;
  if (lock) {
    // Withdraw gradually instead of dropping a planted wrist through
    // a gap in the surface. The pre-solve for shoulder lean and the
    // final solve both start with the same last-tick height.
    height = Math.max(height, lock.previousLift - h * p.steps.dt * 0.77);
    lock.lift = height;
    const stone = rubbleFooting(p.steps, lock, target, h, fx, fz, span);
    if (stone) {
      // Ease out of the slope when the support transfers to a fallen limb.
      stone.pivot = stone.slope * (1 - smooth((height - stone.height) / (h * 0.02)));
      tilt = -Math.asin(stone.pivot);
      height = Math.max(height, stone.height) + ankle * (Math.cos(tilt) - 1);
      // Rotate around the contact pad, not the ankle joint.
      target.x -= fx * ankle * stone.pivot;
      target.z -= fz * ankle * stone.pivot;
    }
  }
  // Keep the swing above the obstacle instead of scraping a flat arc
  // across it. Raise the leading paw more when it needs clearance.
  const swing = Math.max(0, target.y - ankle);
  const clearance = paw ? smooth(height / (h * 0.089)) * swing : 0;
  target.y = ankle + height + swing + clearance;
  return tilt;
}
// Keep the sole level through the loaded half of each step. The support
// foot travels backwards in model space at the same rate as the root moves
// forwards. Swing the other foot over the surface, including during strafes.
const running = {};
const passing = {};
const support = {};
const step = {};
// A foot planted at walking speed can end up farther behind the hips
// than the new running stride expects. Rock onto the ball before the
// leg locks. Use the actual ankle target, including the old footprint.
function rollThrough(m, side, target, yaw, pitch, weight) {
  const { thigh, shin, foot } = side;
  const { root } = m;
  const scale = root.scale.y;
  const length = shin.position.length() + foot.position.length();
  thigh.getWorldPosition(b);
  const excess = b.distanceTo(target) / scale - length * 0.978;
  if (excess <= 0) return 0;
  // Round the transition into full extension before the knee locks.
  const edge = length * 0.028;
  const rise = excess < edge ? (excess * excess) / (2 * edge) : excess - edge * 0.5;
  const { forward, rise: start, pivot } = raisedHeel(m, pitch, support);
  const roll = weight * Math.min(0.425, rise / pivot);
  raisedHeel(m, pitch + roll, support);
  const advance = (support.forward - forward) * scale;
  target.x += advance * Math.sin(yaw);
  target.z += advance * Math.cos(yaw);
  target.y += (support.rise - start) * scale;
  return roll;
}

// Resolve height against both footprints before either leg is bent.
// A long outside step on a turn can be just beyond full extension.
// Let the pelvis yield into it, with a little flex still in the knee.
const goals = [{ point: new V() }, { point: new V() }];
function settleOverFoot(root, side, goal, pivot) {
  side.thigh.getWorldPosition(b);
  const scale = root.scale.y;
  const margin = pivot ? extensionMargin : 0.0037 * scale;
  const span = (side.shin.position.length() + side.foot.position.length()) * scale - margin;
  const radius = Math.hypot(b.x - goal.x, b.z - goal.z);
  const drop = b.y - goal.y - Math.sqrt(Math.max(0, span * span - radius * radius));
  const ease = (pivot ? 0.019 : 0.012) * scale;
  return drop > -ease ? (drop + ease * Math.exp(-1 - drop / ease)) / scale : 0;
}
function plant(m, p) {
  let lower = 0;
  const { root } = m,
    { phase = 0, walk = 0, stepX = 0, stepZ = 1, arc = 0 } = p;
  const open = forwardGait(m.id, p);
  const lane = footLane(m, p, open);
  const cut = cuttingStep(m.id, p);
  const narrow = Math.max(lane, 0.44 * cut);
  const overlap = Math.sin(overlapAngle * (p.balance?.overlap || 0));
  // A runner drops into a lower defensive stance when changing lanes
  // or retreating, keeping some knee flexion over the outside foot.
  m.bones.hips.position.y -= cut * 0.026;
  // The body unfolds from the crouch over two loaded feet. Blending
  // the ankle lock here lets the steep shin drive the toes underground.
  for (const side of m.sides) {
    const { s, thigh, foot } = side;
    const rest = foot.userData.ref;
    const phaseStep = phase + (s === 1 ? 0 : pi);
    const swing = Math.max(0, (Math.cos(phaseStep) - overlap) / (1 - overlap));
    const travel = stepArc(Math.sin(phaseStep), swing) * (1.8 / (m.profile?.cadence ?? strideCadence)) * walk;
    walkingFoot(m, p, phaseStep, passing, open, travel);
    const stance = rest.x * (m.profile?.stance ?? 1) * passing.width;
    const hip = thigh.userData.ref.x;
    const track = hip * (m.id === "armored" || m.id === "colossal" ? 1.21 : 1.04);
    const x = stance + (track - stance) * narrow + travel * stepX * 0.608;
    const z = s * stanceDepth(m, p) * (1 - walk) * (1 - open) + travel * (stepZ - (arc * rest.x) / 1.8);
    // The rear heel lifts first, the ankle swings past the knee, then
    // the heel leads down. Keep both ends of the motion tangent to the
    // street. Once loaded, the entire sole stays locked in world space.
    const sweep = Math.sin(phaseStep);
    const free = walk * swing * swing;
    const recoil = heelLift(p, s);
    runningFoot(p, phaseStep, running, m.id, lane, travel, open);
    // Let the inside ankle pass close to the floor on a lateral cut.
    // A full rear tuck here would lift the knee into the guard.
    running.lift *= 1 - 0.54 * cut;
    running.pitch *= 1 - 0.39 * cut;
    running.pullBack *= 1 - 0.68 * cut;
    const walking = free * (1 - (p.run || 0)) * (1 - (p.pursuit || 0)) * (1 - open);
    attackStep(m, p, s, step);
    const mobile = 1 - step.stamp;
    const push = (running.roll + passing.push) * mobile;
    const heel = passing.heel * mobile;
    let pitch =
      0.35 * recoil +
      mobile * (walking * (0.186 - 0.5 * sweep) * clamp(stepZ, -1, 1) + running.pitch + passing.pitch) +
      step.pitch +
      heel +
      push;
    const lift =
      0.128 * recoil +
      mobile * (walking * (m.profile?.lift ?? 0.142) * (1 - 0.31 * sweep) + running.lift + passing.lift) +
      step.lift;
    // Reserve clearance at the toes when the foot is pointed down and
    // at the heel when the toes curl up. Long Beast feet need more room.
    const back = 1.14 * m.profile.leg[7] * m.scale;
    const clear =
      pitch > 0
        ? raisedHeel(m, pitch, support).rise
        : heel
          ? Math.max(0, -back * Math.sin(pitch) - rest.y * (1 - Math.cos(pitch)))
          : 0.078 * Math.abs(Math.sin(pitch));
    const elevation = Math.max(lift, clear) + mobile * passing.air;
    const round =
      mobile * lane * (p.run || 0) * (Math.hypot(lift, Math.max(0, clear)) - Math.max(lift, clear));
    const arcOut = free * s * (0.025 + 0.019 * Math.abs(stepX) - 0.014 * lane);
    // A punch posts on the current footprint. A kick gathers back to
    // stance first. Avoid pulling a planted punch towards both anchors.
    const gather = p.steps?.brace ? 0 : step.stamp;
    a.set(
      (1 - gather) * (x + arcOut) + gather * rest.x + step.x,
      rest.y + 0.001 + elevation + round,
      (1 - gather) * (z - 0.043 * walking * (1 - sweep) * stepZ - running.pullBack - passing.pullBack) -
        0.091 * recoil +
        step.z,
    );
    root.localToWorld(a);
    const lock = p.steps?.[foot.name];
    if (lock?.stone) {
      // The stride captured the ankle on touchdown. Remove the previous
      // incline offset once so the next solve anchors the same sole.
      const stone = lock.stone;
      if (lock.planted && !stone.posted) {
        const offset = rest.y * root.scale.y * stone.pivot;
        lock.anchor.x += offset * Math.sin(lock.angle);
        lock.anchor.z += offset * Math.cos(lock.angle);
      }
      stone.posted = lock.planted;
    }
    // A planted forefoot should not turn with the next stride. During
    // a shoulder drive the root can deflect sideways on contact.
    const steering = stepX * walk * 0.221 - s * 0.102 * lane;
    let yaw = plantedHeading(root, p, foot, a, s * 0.144 + mobile * steering);
    // Roll from heel strike onto the sole, then leave on the ball.
    // These offsets follow the lock so the rolling pivot stays fixed.
    const rock = heel ? (rest.y * Math.sin(heel) - back * (1 - Math.cos(heel))) * root.scale.y : 0;
    if (lock) {
      lock.rock = rock;
      // The heel is grounded before the forefoot takes the load.
      // Keep a single anchor through the transfer onto the whole sole.
      lock.planted = lock.grounded && Math.abs(heel) < 0.0001;
    }
    if (rock) {
      a.x += rock * Math.sin(yaw + root.rotation.y);
      a.z += rock * Math.cos(yaw + root.rotation.y);
    }
    if (step.turn || push) {
      // Pivot only the loaded part of the pitch. The free foot can
      // already be swinging again as the turn eases out.
      raisedHeel(m, step.pitch + push, support);
      const pivot = step.turn;
      const arm = support.pivot * root.scale.y;
      const rolled = arm - support.forward * root.scale.y;
      const angle = yaw + root.rotation.y;
      a.x += arm * Math.sin(angle) - rolled * Math.sin(angle - pivot);
      a.z += arm * Math.cos(angle) - rolled * Math.cos(angle - pivot);
      yaw -= pivot;
    }
    // The forward pad extends a quarter of the ball lever past the pivot.
    const span = 1.25 * ballDistance(m) * root.scale.y;
    const tilt = stepOnto(root, p, foot, a, rest.y * root.scale.y, yaw, span);
    if (open && sweep < 0 && lock?.weight && !step.turn && !step.stamp) {
      const drive = smooth((p.run || 0) / 0.45) * smooth(lock.weight / 0.36);
      pitch += rollThrough(m, side, a, yaw + root.rotation.y, pitch, open * drive);
    }
    const next = goals[s > 0 ? 1 : 0];
    next.point.copy(a);
    next.yaw = yaw;
    next.pitch = pitch + tilt;
    next.roll = -s * 0.074 * free * mobile;
    next.pivot = m.id === "female" && s < 0 && step.turn && !p.punch;
    if (next.pivot) lower = settleOverFoot(root, side, a, true);
    else if (open && lock?.weight && !step.turn && !step.stamp) {
      const amount = smooth(open / 0.61) * smooth(lock.weight / 0.35);
      lower = Math.max(lower, amount * Math.min(0.044, settleOverFoot(root, side, a, false)));
    }
  }
  m.bones.hips.position.y -= lower;
  for (const { s, thigh, shin, foot } of m.sides) {
    const { point, yaw, pitch, roll, pivot: pivoting } = goals[s > 0 ? 1 : 0];
    // On the passing step the patella leads the ankle, with very
    // little lateral flare. The atlas turnout is for standing at rest.
    if (pivoting) {
      const bearing = yaw - 0.137;
      pole.set(Math.sin(bearing), 0.08, Math.cos(bearing));
    } else pole.set(s * (0.288 - 0.265 * lane), 0.08, 1);
    pole.applyQuaternion(root.quaternion);
    reach(thigh, shin, foot, point, 1, pole);
    flatten(root, foot, yaw, 1);
    foot.rotateX(pitch);
    foot.rotateZ(roll);
  }
}

// A blended kick can sweep the heel under the floor even when both
// endpoints are clear. Lift the ankle along its current bend plane and
// keep the foot's approach angle. This also covers retreating kicks.
export function clearKick(m, side) {
  const { thigh, shin, foot } = side;
  const scale = m.root.scale.y;
  const radius = m.profile.leg[7] * m.scale;
  foot.getWorldPosition(a);
  const world = foot.matrixWorld.elements;
  const heel = foot.userData.ref.y * world[5] + Math.max(0, 1.21 * radius * world[9]);
  const ball = foot.userData.ref.y * world[5] - ballDistance(m) * world[9];
  const clear = Math.max(heel, ball) + 1.63 * radius * Math.abs(world[1]) + 0.002 * scale;
  if (a.y >= clear) return;
  thigh.getWorldPosition(b);
  shin.getWorldPosition(pole).sub(b);
  goal.subVectors(a, b).normalize();
  pole.addScaledVector(goal, -pole.dot(goal));
  if (pole.lengthSq() < 1e-8) return;
  pole.normalize();
  foot.getWorldQuaternion(pivot);
  a.y = clear;
  reach(thigh, shin, foot, a, 1, pole);
  shin.getWorldQuaternion(local);
  foot.quaternion.copy(local.invert()).multiply(pivot);
}

function frontPad(m, p, s, hand) {
  const { root } = m,
    { walk = 0, phase = 0, stepX = 0, stepZ = 1, arc = 0 } = p;
  const up = Math.cos(phase) * s * walk,
    handStep = (stepArc(-Math.sin(phase) * s, -Math.cos(phase) * s) * walk) / 16.5,
    palm = m.scale * 110;
  // Widen the base one paw at a time. The second paw reaches further
  // as the chest sinks, then holds that spot until both pads lift.
  const place = smooth(((p.wind || 0) - (s > 0 ? 0.092 : 0.437)) / 0.314);
  const spring = 1 - smooth((p.smash || 0) / 0.39);
  const spread = place * spring;
  const lift = (s > 0 ? 0.309 : 0.397) * spread * (1 - place) * (1 - 0.55 * walk);
  posedPoint(
    root,
    s * (0.182 + 0.046 * spread) + (stepX + arc * 0.217) * handStep,
    palm / 1.8 + 0.06 * Math.max(0, -up) ** 2 + lift,
    0.217 + handStep * (stepZ - arc * s * 0.182) + (s > 0 ? 0.021 : 0.064) * spread,
    a,
  );
  const heading = plantedHeading(root, p, hand, a, s * 0.165);
  stepOnto(root, p, hand, a, root.scale.y * palm);
  return heading;
}

// The outside shoulder follows the supporting paw as the hips turn.
// Move the trunk before solving all four contacts, so a fully extended
// elbow never has to stretch to keep its fingertips on the ground.
const shift = new V(),
  socket = new V(),
  loadDelta = new V();
function leanToPads(m, p, weight) {
  if (!p.steps || weight <= 0) return;
  const { root } = m;
  shift.set(0, 0, 0);
  let climb = 0,
    bank = 0;
  for (const { s, arm, fore, hand } of m.sides) {
    frontPad(m, p, s, hand);
    // As a paw climbs higher than its normal swing, bring the chest
    // up with it. Roll the higher shoulder away from the palm while
    // leaving the opposite shoulder within reach of the ground.
    const high = Math.max(0, (a.y - root.position.y) / root.scale.y - 110 * m.scale - 0.11);
    const rise = high * weight * smooth(high / 0.08);
    climb += rise;
    bank += s * rise;
    arm.getWorldPosition(socket);
    loadDelta.copy(a).sub(socket).divideScalar(root.scale.y);
    const d = loadDelta.length();
    const safe = 0.916 * (fore.position.length() + hand.position.length());
    if (d > safe) {
      const extra = d - safe;
      const travel = 0.1 * Math.tanh(extra / 0.1) * smooth(extra / 0.024);
      shift.addScaledVector(loadDelta, travel / d);
    }
  }
  shift.applyQuaternion(pivot.copy(root.quaternion).invert());
  const { hips, spine, neck } = m.bones;
  hips.position.addScaledVector(shift, weight);
  if (climb > 0) {
    const lift = 0.36 * Math.tanh(1.66 * climb);
    const roll = 0.48 * Math.tanh(4.25 * bank);
    hips.position.y += lift * 0.3;
    hips.rotation.x -= lift * 1.36;
    spine.rotateY(roll);
    neck.rotateY(-roll * 0.78);
    neck.rotation.x += lift * 1.04;
  }
}

function prowl(m, p, load, leap) {
  catchPounce(m, p);
  leanToPads(m, p, 1 - leap);
  const { root } = m,
    { walk = 0, phase = 0, stepX = 0, stepZ = 1, arc = 0 } = p;
  for (let { s, arm, fore, hand, thigh, shin, foot, toes } of m.sides) {
    const sine = Math.sin(phase) * s,
      cosine = Math.cos(phase) * s;
    const stride = sine * walk,
      up = cosine * walk;
    const step = (stepArc(sine, cosine) * walk) / 14;
    // The shoulders move over the wrists while the hind legs fold out to the side.
    // Opposite paws leave the floor together and extend on the initial leap.
    const lift = Math.max(0, up),
      pitch = 0.553 - 0.13 * stride + 0.105 * load + 0.103 * lift,
      heel = padHeight(m, pitch);
    posedPoint(
      root,
      s * 0.17 + (stepX - arc * 0.106) * step,
      heel / 1.8 + 0.066 * lift * lift,
      -0.106 + step * (stepZ - arc * s * 0.17),
      a,
    );
    const toeOffset = m.scale * (toePivot.forward * Math.cos(pitch) - toePivot.drop * Math.sin(pitch));
    const yaw = plantedHeading(root, p, toes, a, s * 0.635, toeOffset);
    // The raised rear ankle sits behind the loaded claw pad.
    const toe = p.steps?.terrain ? b.copy(a) : a;
    if (toe !== a) {
      toe.x += Math.sin(root.rotation.y + yaw) * toeOffset * root.scale.y;
      toe.z += Math.cos(root.rotation.y + yaw) * toeOffset * root.scale.y;
    }
    stepOnto(root, p, toes, toe, root.scale.y * heel);
    a.y = toe.y;
    // Keep the folded knee outside the elbow when the rear foot
    // overtakes the front paw on the same side.
    const rake = smooth(((p.smash || 0) - 0.41) / 0.34);
    const hind = gatherHind(root, a, p.smash, s, leap);
    if (hind) {
      // Extend the trailing leg while drawing the other knee forward.
      // Recover the heels under the rump before planting again.
      posedPoint(
        root,
        s * (0.22 - 0.043 * rake),
        0.204 + 0.037 * s + 0.059 * rake,
        -0.241 + 0.086 * s + 0.122 * rake,
        b,
      );
      a.lerp(b, hind);
    }
    pole
      .set(
        s * (0.81 + 0.18 * walk + 0.54 * load),
        0.094 - 0.31 * hind - 0.031 * load,
        0.74 - 0.35 * walk - 0.652 * load,
      )
      .applyQuaternion(root.quaternion);
    unfold(thigh, shin, foot, a, 1, pole, hind * 0.12);
    flatten(root, foot, yaw - 0.31 * s * hind, 1);
    foot.rotateX(pitch * (1 - hind) + hind * (1.48 - 0.28 * rake));
    toes.rotation.set(-pitch * (1 - hind), 0, 0);
    const heading = frontPad(m, p, s, hand);
    const air = postPalm(root, a, p, s, leap);
    // The lead claw rakes through while the other elbow stays wide.
    // Drop the wrists below the eyes so the bite reads during flight.
    posedPoint(
      root,
      s * (0.353 - 0.163 * rake),
      0.359 - s * 0.048 - 0.136 * rake,
      0.414 - s * 0.089 + 0.097 * rake,
      b,
    );
    if (leap && p.link !== undefined && p.contact) {
      // Catch a standing opponent with the lead claw just before the
      // bite lands. The far paw stays wide to catch the return step.
      const reach = smooth((p.smash - 0.28) / 0.245) * (1 - smooth((p.smash - 0.59) / 0.24));
      const height = clamp(p.contact.y - root.position.y, 0.56 * root.scale.y, 0.86 * root.scale.y);
      posedPoint(root, s * 0.161, 0, 0.403, goal);
      goal.y = root.position.y + height;
      b.lerp(goal, reach * (s > 0 ? 1 : 0.41));
    }
    handTarget.copy(a).lerp(b, air);
    pole.set(s * 0.78, 0.19 + 0.37 * air + 0.069 * load, -0.82).applyQuaternion(root.quaternion);
    unfold(arm, fore, hand, handTarget, 1, pole, 0.058 + air * 0.062);
    hand.rotateX(0.74 * air);
    flatten(root, hand, heading, 1 - air);
  }
}
export function solvePose(m, p) {
  const { id, root } = m,
    { wind = 0, smash = 0, death = 0 } = p;
  if (death > 0) return;
  let hit = smooth(smash / 0.37) * (1 - smooth((smash - 0.48) / 0.45));
  let windup = smooth(wind) * (1 - smooth(smash * 2.6));
  let low = id === "jaw";
  if (low) prowl(m, p, windup, smooth(smash / 0.39) * (1 - smooth((smash - 0.54) / 0.4)));
  else plant(m, p);
  if (id === "female" && p.link === undefined) {
    // Offset the fists to frame the face and leave the opposite palm out
    // for balance as the hips carry the roundhouse through.
    for (let { s, arm, fore, hand } of m.sides) {
      const raised = s === -1;
      const weight = 1 - forwardGait(id, p) * freeArms(p);
      posedPoint(
        root,
        s * (raised ? 0.119 : 0.158),
        0.754 + (raised ? 0.042 : 0),
        raised ? 0.108 : 0.153,
        handTarget,
      );
      if (p.pursuit && p.walk) {
        // Tuck one fist by the jaw. The leading hand tests the
        // distance before the next foot accepts her weight.
        const probe = 0.5 - 0.5 * Math.sin((p.phase || 0) - 0.331);
        const lead = raised ? 0 : probe;
        const reset = raised ? probe : 1 - probe;
        m.bones.head.getWorldPosition(a);
        goal
          .set(s * (0.169 - 0.038 * lead), -0.082 - 0.053 * reset, 0.163 + 0.216 * lead)
          .applyQuaternion(root.quaternion);
        const pressure = p.pursuit * smooth(p.walk / 0.74) * (1 - Math.max(hit, windup));
        handTarget.lerp(a.addScaledVector(goal, root.scale.y), pressure);
      }
      if (p.run) {
        // Let the guard move with the stride, knuckles crossing inward on
        // the drive. Both hands return before the kicking knee rises.
        const drive = s * Math.sin((p.phase || 0) - 0.14);
        const pump = p.run * (p.walk || 0) * (1 - Math.max(hit, windup));
        goal
          .set(-s * 0.039 * Math.max(0, -drive), -0.078 - 0.061 * drive, 0.063 - 0.158 * drive)
          .applyQuaternion(root.quaternion);
        handTarget.addScaledVector(goal, root.scale.y * pump);
      }
      posedPoint(root, s * (raised ? 0.134 : 0.349), raised ? 0.878 : 0.764, raised ? 0.181 : 0.106, b);
      if (raised) {
        m.bones.head.getWorldPosition(a);
        goal.set(-0.113, -0.042, 0.199).applyQuaternion(root.quaternion);
        b.lerp(a.addScaledVector(goal, root.scale.y), 0.77 * hit);
      } else {
        goal.set(0.047, -0.178, -0.214).applyQuaternion(root.quaternion);
        b.addScaledVector(goal, root.scale.y * hit);
      }
      handTarget.lerp(b, Math.max(hit, 0.57 * windup));
      pole.set(s * 0.37, -0.92, -0.51).applyQuaternion(root.quaternion);
      unfold(arm, fore, hand, handTarget, weight, pole, 0.17);
      hand.rotation.y -= s * 0.36 * weight;
    }
  }
  if (!(wind || smash)) return;
  const limb = m.sides[1];
  if (id === "beast") {
    if (p.show) {
      posedPoint(root, 0.327, 0.814, 0.167, a);
      pole.set(0.85, -0.51, -0.68).applyQuaternion(root.quaternion);
      reach(limb.arm, limb.fore, limb.hand, a, 1, pole);
      turnPalm(m, wind, smash, true, 1);
      return;
    }
    // Sweep outside the shoulder, then accelerate through release. Keep
    // the elbow on one side of the arc even when the wrist is overhead.
    const lift = smooth(wind),
      arc = Math.sin(lift * pi),
      drive = smooth(smash / 0.515);
    const tight = p.stoneSource?.tucked || p.stoneSource?.cross;
    const weight = smooth(wind / (tight ? 0.23 : 0.249)) * (1 - smooth((smash - 0.445) / 0.555));
    const scoop = 1 - smooth((wind - 0.273) / 0.309);
    const compact = shortThrow(root, p) * smooth((wind - 0.42) / 0.58) * (1 - smooth(smash / 0.38));
    posedPoint(
      root,
      0.35 + 0.09 * arc - 0.405 * drive,
      0.313 + lift * 0.679 - 0.336 * drive + 0.168 * Math.sin(drive * pi) - 0.086 * compact,
      0.03 + 0.231 * arc - 0.133 * lift + 0.612 * drive + 0.217 * compact,
      handTarget,
    );
    if (scoop) {
      // Clear the eaves before descending in a tight alley. In the open,
      // sweep wide and close the thumb at ground level.
      const outside = tight
        ? -0.18 * (1 - smooth((wind - 0.149) / 0.071))
        : 0.155 * (1 - smooth((wind - 0.173) / 0.084));
      const lower = (tight ? 0.44 : 0.334) * (1 - smooth((wind - 0.097) / 0.135));
      posedPoint(root, 0.274 + outside, 0.1 + lower, 0.109, a);
      handTarget.lerp(a, scoop);
      meetStone(root, p.stoneSource, handTarget, scoop);
    }
    pole.set(0.85, -0.43 + 0.94 * drive, -0.61).applyQuaternion(root.quaternion);
    if (scoop && p.stoneSource?.tucked) {
      // Keep the elbow high and behind the hip until the wrist
      // clears the eaves, away from the shoulder's line of reach.
      pole.y += 0.52 * 4 * scoop * (1 - scoop);
      limb.arm.getWorldPosition(a);
      pole.applyAxisAngle(b.subVectors(handTarget, a).normalize(), -1.55 * scoop);
    }
    if (weight < 1) {
      // Blend from the unposed elbow plane so a nearly slack reach
      // does not rotate the elbow abruptly on the first or last tick.
      limb.arm.getWorldPosition(a);
      limb.hand.getWorldPosition(b).sub(a).normalize();
      limb.fore.getWorldPosition(goal).sub(a);
      goal.addScaledVector(b, -goal.dot(b)).normalize();
      pole.lerp(goal, 1 - weight);
    }
    reach(limb.arm, limb.fore, limb.hand, handTarget, weight, pole, 0.124 * scoop);
    turnPalm(m, wind, smash, false, weight);
  }
}

// Leave the regular walk intact underneath these actions. The hanging
// foot must follow its shin through a kick, not keep facing the street.
export function strikePose(m, p) {
  const { root, id } = m;
  const { wind = 0, smash = 0, contact } = p;
  if (!(wind || smash)) {
    p.swingFrames = null;
    return;
  }
  const hit = smooth(smash / 0.37) * (1 - smooth((smash - 0.48) / 0.45));
  const limb = m.sides[1];
  if (id === "female") {
    roundhouseLeg(m, p, releaseTime(p));
    clearKick(m, limb);
  } else if ((id === "attack" || p.normal) && hit) {
    if (contact) goal.copy(contact);
    else posedPoint(root, -0.03, 0.652, 0.46, goal);
    const sweep = smooth(smash / 0.38) - 1 + smooth((smash - 0.44) / 0.32);
    const overhand = p.normal ? 0 : 0.18 * smooth(smash / 0.19) * (1 - smooth((smash - 0.204) / 0.176));
    a.set(-0.44 * sweep, -0.17 * sweep + overhand, -0.087 * sweep * sweep).applyQuaternion(root.quaternion);
    goal.addScaledVector(a, root.scale.y);
    if (p.normal) goal.y = Math.max(root.position.y + 0.155 * root.scale.y, goal.y);
    pole.set(1, -0.41, -0.26).applyQuaternion(root.quaternion);
    const low = smooth((0.91 - (goal.y - root.position.y) / root.scale.y) / 0.46);
    reachArc(root, limb, goal, pole, hit, (p.swingFrames ??= {}), {
      sweepTime: contact ? smash : undefined,
      roll: 0.29 + 0.34 * sweep,
      soft: 0.14,
      clearance: 0.24 - 0.49 * low,
    });
  }
}
