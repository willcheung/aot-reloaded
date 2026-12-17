import { heelLift } from "./reaction.mjs";
import { follow, reachArc } from "./limbs.mjs";
import { Quaternion } from "three";
import { turnPalm } from "./boulder.mjs";
import { padHeight, guardArm, toePivot } from "./anatomy.mjs";
import { stepArc, plantedHeading } from "./stride.mjs";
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
  let d = clamp(axis.length(), Math.abs(first - last) + 0.002, first + last - 0.005);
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
      s * (0.98 * palm + slide * (m.id === "beast" ? 0.34 : m.id === "jaw" ? 0.15 : 0.245)),
      -0.041 + slide * 0.028,
      -thick * 1.23 - 0.81 * palm - slide * 0.16,
    ),
  );
  guardPlane
    .set(s * 0.92, 0.85 - 0.55 * slide, m.id === "beast" ? 0.22 : -0.42)
    .applyQuaternion(m.root.quaternion);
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
// Raise the ankle just enough to clear a fallen limb. Evaluate this in
// world space before bending the knee, so the leg keeps its bind lengths.
// The shoulder and hip steering handle obstacles taller than a step.
function stepOnto(root, p, bone, target, ankle) {
  const bodies = p.groundBodies;
  const lock = p.steps?.[bone.name];
  if (!bodies?.length && !lock?.previousLift) return;
  const h = root.scale.y * 1.8;
  // On all fours the target sits at the wrist. Probe the whole palm
  // and knuckles, not just an ankle-sized spot under the joint.
  const paw = bone.name.startsWith("hand");
  const toe = h * (paw ? 0.072 : 0.045);
  const margin = toe * 2.47;
  let height = 0;
  for (const b of bodies || []) {
    const { min: lo, max: hi } = b.box;
    if (
      target.x < lo.x - margin ||
      target.x > hi.x + margin ||
      target.z < lo.z - margin ||
      target.z > hi.z + margin ||
      lo.y > h * 0.3
    )
      continue;
    for (const { at, r } of b.contacts) {
      const dx = target.x - at.x,
        dz = target.z - at.z;
      const footprint = r + margin;
      const d2 = dx * dx + dz * dz;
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
  if (lock) {
    // Withdraw gradually instead of dropping a planted wrist through
    // a gap in the surface. The pre-solve for shoulder lean and the
    // final solve both start with the same last-tick height.
    height = Math.max(height, lock.previousLift - h * p.steps.dt * 0.77);
    lock.lift = height;
  }
  // Keep the swing above the obstacle instead of scraping a flat arc
  // across it. Raise the leading paw more when it needs clearance.
  const swing = Math.max(0, target.y - ankle);
  const clearance = paw ? smooth(height / (h * 0.089)) * swing : 0;
  target.y = ankle + height + swing + clearance;
}
// Keep the sole level through the loaded half of each step. The support
// foot travels backwards in model space at the same rate as the root moves
// forwards. Swing the other foot over the surface, including during strafes.
function plant(m, p) {
  const { root } = m,
    { phase = 0, walk = 0, stepX = 0, stepZ = 1, arc = 0, emerge = 0 } = p;
  for (const { s, thigh, shin, foot } of m.sides) {
    const weight = 1 - emerge;
    if (weight < 0.001) continue;
    const rest = foot.userData.ref;
    const phaseStep = phase + (s === 1 ? 0 : pi);
    const swing = Math.max(0, Math.cos(phaseStep));
    const travel = stepArc(Math.sin(phaseStep), swing) * (1.8 / (m.profile?.cadence ?? 10.1)) * walk;
    const x = rest.x * (m.profile?.stance ?? 1) + travel * stepX * 0.608;
    const z = s * 0.032 * (1 - walk) + travel * (stepZ - (arc * rest.x) / 1.8);
    // The rear heel lifts first, the ankle swings past the knee, then
    // the heel leads down. Keep both ends of the motion tangent to the
    // street. Once loaded, the entire sole stays locked in world space.
    const sweep = Math.sin(phaseStep);
    const free = walk * swing * swing;
    const recoil = heelLift(p, s);
    const pitch = 0.35 * recoil + free * (0.186 - 0.5 * sweep) * clamp(stepZ, -1, 1);
    const lift = 0.128 * recoil + free * (m.profile?.lift ?? 0.142) * (1 - 0.31 * sweep);
    // Reserve clearance at the toes when the foot is pointed down and
    // at the heel when the toes curl up. Long Beast feet need more room.
    const radius = pitch > 0 ? (m.id === "beast" ? 0.277 : 0.243) : 0.078;
    const clear = radius * Math.abs(Math.sin(pitch));
    const arcOut = free * s * (0.025 + 0.019 * Math.abs(stepX));
    a.set(
      x + arcOut,
      rest.y + 0.001 + Math.max(lift, clear),
      z - 0.091 * recoil - 0.043 * free * (1 - sweep) * stepZ,
    );
    root.localToWorld(a);
    const yaw = plantedHeading(root, p, foot, a, s * 0.144 + stepX * walk * 0.221);
    stepOnto(root, p, foot, a, rest.y * root.scale.y);
    pole.set(s * 0.288, 0.08, 1).applyQuaternion(root.quaternion);
    reach(thigh, shin, foot, a, weight, pole);
    flatten(root, foot, yaw, weight);
    foot.rotateX(pitch * weight);
    foot.rotateZ(-s * 0.074 * free * weight);
  }
}
function frontPad(m, p, s, hand, load) {
  const { root } = m,
    { walk = 0, phase = 0, stepX = 0, stepZ = 1, arc = 0 } = p;
  const up = Math.cos(phase) * s * walk,
    handStep = (stepArc(-Math.sin(phase) * s, -Math.cos(phase) * s) * walk) / 16.5,
    palm = m.scale * 110;
  posedPoint(
    root,
    s * (0.182 + 0.038 * load) + (stepX + arc * 0.217) * handStep,
    palm / 1.8 + 0.06 * Math.max(0, -up) ** 2,
    0.217 + handStep * (stepZ - arc * s * 0.182) + 0.035 * load,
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
function leanToPads(m, p, load, weight) {
  if (!p.steps || weight <= 0) return;
  const { root } = m;
  shift.set(0, 0, 0);
  let climb = 0,
    bank = 0;
  for (const { s, arm, fore, hand } of m.sides) {
    frontPad(m, p, s, hand, load);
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
  leanToPads(m, p, load, 1 - leap);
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
    stepOnto(root, p, toes, a, root.scale.y * heel);
    // Keep the folded knee outside the elbow when the rear foot
    // overtakes the front paw on the same side.
    pole.set(s * (0.81 + 0.18 * walk), 0.094, 0.74 - 0.35 * walk).applyQuaternion(root.quaternion);
    unfold(thigh, shin, foot, a, 1 - leap, pole, leap * 0.12);
    flatten(root, foot, yaw, 1 - leap);
    foot.rotateX(pitch * (1 - leap));
    toes.rotation.set(-pitch * (1 - leap), 0, 0);
    const heading = frontPad(m, p, s, hand, load);
    posedPoint(root, s * 0.226, 0.53 + s * 0.06, 0.505, b);
    handTarget.copy(a).lerp(b, leap);
    pole.set(s * 0.78, 0.19, -0.82).applyQuaternion(root.quaternion);
    unfold(arm, fore, hand, handTarget, 1, pole, 0.058 + leap * 0.062);
    flatten(root, hand, heading, 1 - leap);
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
  if (id === "female") {
    // Offset the fists to frame the face and leave the opposite palm out
    // for balance as the hips carry the roundhouse through.
    for (let { s, arm, fore, hand } of m.sides) {
      const raised = s === -1;
      const weight = 1;
      posedPoint(
        root,
        s * (raised ? 0.119 : 0.158),
        0.754 + (raised ? 0.042 : 0),
        raised ? 0.108 : 0.153,
        handTarget,
      );
      posedPoint(root, s * (raised ? 0.134 : 0.349), raised ? 0.878 : 0.764, raised ? 0.181 : 0.106, b);
      handTarget.lerp(b, Math.max(hit, 0.57 * windup));
      pole.set(s * 0.37, -0.92, -0.51).applyQuaternion(root.quaternion);
      reach(arm, fore, hand, handTarget, weight, pole, 0.17);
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
    const weight = smooth(wind / 0.32) * (1 - smooth((smash - 0.51) / 0.49));
    posedPoint(
      root,
      0.35 + 0.09 * arc - 0.405 * drive,
      0.313 + lift * 0.679 - 0.336 * drive + 0.168 * Math.sin(drive * pi),
      0.03 + 0.231 * arc - 0.133 * lift + 0.612 * drive,
      handTarget,
    );
    pole.set(0.85, -0.43 + 0.94 * drive, -0.61).applyQuaternion(root.quaternion);
    if (weight < 1) {
      // Blend from the unposed elbow plane so a nearly slack reach
      // does not rotate the elbow abruptly on the first or last tick.
      limb.arm.getWorldPosition(a);
      limb.hand.getWorldPosition(b).sub(a).normalize();
      limb.fore.getWorldPosition(goal).sub(a);
      goal.addScaledVector(b, -goal.dot(b)).normalize();
      pole.lerp(goal, 1 - weight);
    }
    reach(limb.arm, limb.fore, limb.hand, handTarget, weight, pole);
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
    const chamber = smooth(wind) * (1 - smooth(smash * 2.6));
    posedPoint(root, 0.223, 0.38, 0.036, a);
    if (contact) b.copy(contact);
    else posedPoint(root, 0.22, 0.872, 0.44, b);
    handTarget.copy(a).lerp(b, hit);
    posedPoint(root, 0.378, 0.731, 0.23, goal);
    handTarget.lerp(goal, Math.sin(pi * hit) * 0.58);
    pole.set(1, 0.45, -0.22).applyQuaternion(root.quaternion);
    reachArc(root, limb, handTarget, pole, Math.max(chamber, hit), (p.swingFrames ??= {}), {
      leg: true,
      clearance: 0.09,
      tilt: 0.14 + 0.2 * hit,
      soft: 0.12,
    });
  } else if ((id === "attack" || p.normal) && contact && hit) {
    pole.set(1, -0.5, -0.16).applyQuaternion(root.quaternion);
    reachArc(root, limb, contact, pole, hit, (p.swingFrames ??= {}), { roll: 0.29, soft: 0.14 });
  }
}
