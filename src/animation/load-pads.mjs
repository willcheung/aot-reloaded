// The skeleton carrying the Titan's weight has a round ball and palm.
// Place the longer parts of the skin against the surface after solving
// the load. A fingertip must not lift a shoulder or buckle a building.
import { Quaternion } from "three";
import { V, clamp, smooth } from "../shared.mjs";
import { ballHeight, ballRatio, toeReach } from "../characters/foot-shape.mjs";
import { frontTips, rearTips } from "../characters/claw-shape.mjs";
import { toePivot } from "./anatomy.mjs";
import { palmProbes, settleFingers } from "./grip.mjs";
import { houseContact } from "./contact.mjs";

const vertical = new V(0, 1, 0),
  normal = new V(),
  target = new V(),
  axis = new V(),
  sample = new V();
const turn = new Quaternion(),
  goal = new Quaternion(),
  zero = new Quaternion();

// Express the surface normal in local joint space. Falling uses the same
// transported bone frame as the solver, rising uses the final IK pose.
function localNormal(part, parent, up = vertical) {
  if (parent) {
    turn.copy(parent).multiply(part.bind).invert();
    normal.copy(up).applyQuaternion(turn);
  } else {
    const a = part.matrixWorld.elements;
    normal.set(a[1], a[5], a[9]).normalize();
  }
}

// The support contour follows bareFoot() through the heel, arch, ball
// and three outer toe pads. All lengths are measured from the ankle.
function sole(height, drop, r, length, side) {
  const pivot = ballRatio * length;
  function depth(up, bend) {
    const { y, z } = up;
    const x = up.x * side * r;
    const heel = (drop - 0.04 * r) * y + 1.105 * r * z + 0.47 * Math.abs(x);
    const arch = (drop - 0.07 * r) * y - 0.24 * length * z + 1.68 * Math.abs(x) - 0.08 * x;
    const pad = (drop - 0.05 * r) * y - 0.45 * length * z + 1.4 * Math.abs(x) - 0.09 * x;
    const joint = (drop - ballHeight * r) * y - 0.69 * length * z + Math.max(1.12 * x, -1.32 * x);
    const c = Math.cos(bend),
      s = Math.sin(bend);
    const top = r * (c * y - s * z),
      forward = length * (s * y + c * z);
    const toe =
      (drop - ballHeight * r) * y -
      pivot * z +
      Math.max(
        1.1 * x - 0.15 * top - 0.32 * forward + 0.29 * r,
        0.3 * x - 0.07 * top - 0.31 * forward + 0.27 * r,
        -1.32 * x + 0.05 * top - 0.126 * forward + 0.185 * r,
      );
    return Math.max(heel, pad, arch, joint, toe) - height;
  }
  if (depth(normal, 0) <= 0) return 0;
  const { x, y, z } = normal;
  const pitch = Math.atan2(-z, y);
  const current = depth(normal, clamp(pitch + 0.12, 0, 1.48));
  target.copy(normal);
  if (current > 0) {
    // When the toes alone cannot clear the floor, roll toward the
    // nearest bearing surface. A kneeling foot tips onto the ball.
    const folded = pitch > 0.515,
      raised = pitch < -0.19;
    if (Math.abs(x) > 0.66 || y < -0.27) sample.set(x * 0.8, y - 0.51, z + 0.46);
    else if (raised) sample.set(0, -0.25, 1);
    else if (folded) sample.set(0, -1.03, -1);
    else sample.set(0, 1, 0);
    axis.crossVectors(normal, sample).normalize();
    let low = 0,
      high = Math.min(raised ? 1.09 : 0.94, sample.angleTo(normal));
    const bearing = folded ? 1.48 : 0;
    const end = depth(target.applyAxisAngle(axis, high), bearing);
    if (end < current) {
      // Find first contact on the feasible arc to within half a degree.
      if (end < 0)
        for (let i = 0; i < 7; i++) {
          const mid = (low + high) * 0.5;
          if (depth(target.copy(normal).applyAxisAngle(axis, mid), bearing) > 0) low = mid;
          else high = mid;
        }
      target.copy(normal).applyAxisAngle(axis, high);
      goal.setFromUnitVectors(target, normal);
    } else target.copy(normal);
  }
  const start = depth(target, 0);
  let low = 0,
    high = clamp(Math.atan2(-target.z, target.y) + 0.09, 0, 1.48);
  if (start <= 0 || depth(target, high) > start) return 0;
  for (let i = 0; i < 7; i++) {
    const mid = (low + high) * 0.5;
    if (depth(target, mid) > 0) low = mid;
    else high = mid;
  }
  return -high;
}

// Turn the support until this sample clears the ground. Project in
// joint space so a sideways thumb can roll the palm about the wrist.
function press(x, y, z, height) {
  sample.set(x, y, z);
  const current = sample.dot(target);
  if (current >= -height) return;
  const length = sample.length();
  const arc = Math.acos(clamp(current / length, -1, 1)) - Math.acos(clamp(-height / length, -1, 1));
  axis.crossVectors(target, sample);
  if (axis.lengthSq() > 1e-6) target.applyAxisAngle(axis.normalize(), arc);
}

function claw(height, side, front) {
  const tips = front ? frontTips : rearTips;
  for (const i of [2, 0, 4]) {
    const [x, z] = tips[i];
    press(side * x, front ? -110 : -toePivot.sole, front ? z : z + toePivot.forward, height);
  }
  press(0, front ? -72 : -toePivot.drop, 24, height - 21);
}

function support(limit) {
  goal.setFromUnitVectors(target, normal);
  goal.rotateTowards(zero, Math.max(0, goal.angleTo(zero) - limit));
}

// A wrist can settle on the road while the fingers run into masonry.
// Project the palm clear of the wall, restore ground clearance, then
// check the thumb against the wall again after that roll.
const wall = new V(),
  bearing = new V(),
  twist = new Quaternion();
function corner(model, arm, bounds, district, size, side) {
  let range = size * 3,
    depth = Infinity;
  for (const home of bounds) {
    if (home.fixture || home.rubble) continue;
    const hit = houseContact(district.block(home), arm.palm.p, range, sample);
    if (!hit || sample.y > 0.08) continue;
    const gap = range - hit + sample.dot(arm.wrist.p) - sample.dot(arm.palm.p);
    if (gap <= 0 || gap >= size * 5.5) continue;
    range -= hit;
    depth = gap;
    wall.copy(sample).applyQuaternion(turn);
  }
  if (depth === Infinity) return;
  for (let i = 0; i < 3; i++) {
    const floor = i === 1;
    bearing.copy(floor ? normal : wall).applyQuaternion(twist.copy(goal).invert());
    target.copy(bearing);
    palmProbes(model, (floor ? arm.wrist.p.y : depth) / size, side, target.z, press);
    goal.multiply(twist.setFromUnitVectors(target, bearing));
    goal.rotateTowards(zero, Math.max(0, goal.angleTo(zero) - 1.08));
  }
}

// Sample at the edge of the palm or ball of the foot. The wrist or
// ankle may be hanging over the eave, beyond the end of the pitch.
const solePlane = { up: new V(), offset: 0 };
function bearingHeight(plane, at, joint, bounds, district, size, minY = 0) {
  // The ground wins where it is closer than a neighbouring wall.
  const search = Math.min(4.6 * size, at.y);
  let distance = search;
  let height = joint.y;
  plane.up.copy(vertical);
  plane.offset = 0;
  for (const home of bounds) {
    if (distance <= 0) break;
    if (home.fixture || home.rubble) continue;
    const hit = houseContact(district.block(home), at, distance, sample);
    if (!hit || sample.y < minY) continue;
    const offset = sample.dot(at) - (distance - hit);
    const projected = sample.dot(joint) - offset;
    if (projected >= height || projected < 0) continue;
    distance -= hit;
    height = projected;
    plane.up.copy(sample);
    plane.offset = offset;
  }
  // Roll the weight from the wall onto the ground as the heel of the
  // hand reaches it. Switching normals at a corner snaps the knuckles.
  if (height < joint.y) {
    const press = smooth(Math.min(search - distance, joint.y - height) / (1.18 * size));
    if (press < 1) {
      plane.up.lerp(vertical, 1 - press).normalize();
      height = joint.y + (height - joint.y) * press;
      plane.offset = plane.up.dot(joint) - height;
    }
  }
  return height;
}

function update(model, poses, dt, body, district) {
  const p = model.profile;
  const unit = model.scale * model.root.scale.y;
  const r = p.leg[7] * unit;
  const drop = (p.bottom - p.joints[10]) * unit;
  const length = toeReach(p.bottom - p.top, p.leg[7], model.id === "beast") * unit;
  const jaw = model.id === "jaw";
  for (let i = 0; i < 2; i++) {
    const side = model.sides[i],
      leg = body?.legs[i],
      arm = body?.arms[i];
    const pose = (poses[i] ??= {
      turn: new Quaternion(),
      curl: 0,
      hand: new Quaternion(),
      prior: new V(),
      plane: { up: new V(), offset: 0 },
    });
    let ankle = leg ? leg.ankle.p.y : side.foot.matrixWorld.elements[13];
    const elevated = leg && ankle > drop + length + r;
    if (elevated) ankle = bearingHeight(solePlane, leg.toe.p, leg.ankle.p, body.bounds, district, r, 0.4);
    goal.identity();
    let curl = 0;
    if (ankle < drop + length + r) {
      localNormal(leg?.foot ?? side.foot, body?.pelvis.rotation, elevated ? solePlane.up : vertical);
      if (jaw) {
        target.copy(normal);
        claw(ankle / unit, side.s, false);
        support(0.82);
      } else curl = sole(ankle, drop, r, length, side.s);
    }
    pose.turn.rotateTowards(goal, dt * 5);
    pose.curl += clamp(curl - pose.curl, -dt * 7, dt * 7);
    goal.identity();
    const height = arm
      ? bearingHeight(pose.plane, arm.palm.p, arm.wrist.p, body.bounds, district, p.hand * unit)
      : side.hand.matrixWorld.elements[13];
    const wrist = height / unit;
    localNormal(arm?.hand ?? side.hand, body?.ribs.rotation, pose.plane.up);
    if (wrist < 6 * p.hand) {
      target.copy(normal);
      if (jaw) claw(wrist, side.s, true);
      else palmProbes(model, wrist / p.hand, side.s, normal.z, press);
      support(jaw ? 0.82 : model.id === "beast" ? 0.72 : 0.56);
      if (arm && !jaw && height === arm.wrist.p.y && body.bounds.size)
        corner(model, arm, body.bounds, district, p.hand * unit, side.s);
    }
    // Avoid adding wrist speed to an already fast deflection.
    const speed = normal.distanceTo(pose.prior);
    pose.prior.copy(normal);
    pose.hand.rotateTowards(goal, dt * (body ? 4 : 6) * (1 - smooth((speed - 0.046) / 0.062)));
  }
}

export function loadPads(body, dt, district) {
  if (body.e.id !== "rider") update(body.e.model, (body.pads ??= []), dt / body.tempo, body, district);
}

export function liftPads(m, rise) {
  if (!rise.pads || rise.age >= 0.94 * rise.duration) return;
  const dt = rise.age - (rise.lastPadTime ?? 0);
  if (dt <= 0) return;
  rise.lastPadTime = rise.age;
  for (const side of m.sides) {
    side.foot.updateWorldMatrix(true, false);
    side.hand.updateWorldMatrix(true, false);
  }
  update(m, rise.pads, dt);
}

// Keep the joint within its own envelope. Any wider pre-existing bend
// belongs to the supporting pose and cannot be increased by this pass.
function bend(joint, neutral, correction, weight, range) {
  if (Math.abs(correction.w) > 0.999999) return;
  const angle = Math.max(range, neutral.angleTo(joint.quaternion));
  joint.quaternion.multiply(turn.identity().slerp(correction, weight));
  const actual = neutral.angleTo(joint.quaternion);
  if (actual > angle) joint.quaternion.slerp(neutral, 1 - angle / actual);
}

export function settlePads(m, fall, rise) {
  const weight = fall ? 1 : 1 - smooth((rise.age / rise.duration - 0.78) / 0.145);
  const pads = (fall ?? rise).pads;
  if (!weight || !pads) return;
  for (const [i, side] of m.sides.entries()) {
    const { foot, ball, hand, radius, tibia } = side;
    const pad = pads[i];
    bend(foot, tibia.align, pad.turn, weight, 1.1);
    if (ball) ball.rotation.x = weight * pad.curl;
    bend(hand, radius.align, pad.hand, weight, 1.23);
    // The foreclaws can touch down well before the torso has landed.
    const bearing = !fall ? 1 : side.claws ? smooth((fall.age / fall.tempo - 0.06) / 0.24) : fall.settled;
    if (side.fingers.length || side.claws) settleFingers(m, side, weight * bearing, fall ? pad.plane : null);
  }
}
