// A charge can meet a wall with the outside shoulder or the leading
// knee before the attacking arm arrives. Let the hips follow the wall.
// Only the part of the velocity into it should disappear.
import { Quaternion } from "three";
import { V, smooth } from "../shared.mjs";
import { nearby } from "./ward.mjs";
import { houseContact } from "../animation/contact.mjs";
import { strike } from "./strikes.mjs";

const point = new V(),
  previous = new V(),
  velocity = new V(),
  normal = new V(),
  shift = new V(),
  flat = new V();
const axis = new V(),
  socket = new V(),
  twist = new V(),
  frame = new Quaternion(),
  rotation = new Quaternion();
const homes = new Set(),
  contacts = [];
export function bankCharge(g, e, size) {
  if (e.id !== "armored" || !e.smash || e.pose.rise || !g.emit || g.district.arena) return;
  const { model, pos, interval: dt } = e;
  const { profile: p, bones } = model;
  const span = e.h * 0.68;
  nearby(pos.x - span, pos.z - span, pos.x + span, pos.z + span, homes, g.district);
  if (!homes.size) return;
  const touches = (e.obstructions ??= { sequence: e.sequence, homes: new Set(), bend: new V() });
  if (touches.sequence !== e.sequence) {
    touches.sequence = e.sequence;
    touches.homes.clear();
    touches.bend.set(0, 0, 0);
  }
  shift.set(0, 0, 0);
  twist.set(0, 0, 0);
  let count = 0;
  socket.setFromMatrixPosition(bones.spine.matrixWorld);
  let strongest = 0,
    hit;
  function probe(joint, r, mass, upper = true) {
    point.setFromMatrixPosition(joint.matrixWorld);
    if (!joint.userData.previous) return;
    velocity
      .subVectors(point, previous.setFromMatrixPosition(joint.userData.previous))
      .divideScalar(dt)
      .clampLength(0, e.h * 2.2);
    for (const home of homes) {
      if (home.fixture || home.rubble) continue;
      const depth = houseContact(g.district.block(home), point, r, normal);
      if (depth <= 0) continue;
      const speed = -normal.dot(velocity);
      const power = mass * speed ** 2;
      if (speed > 6 && depth <= r && power > strongest && !touches.homes.has(home)) {
        strongest = power;
        hit = {
          home,
          point: point.clone().addScaledVector(normal, depth - r),
          normal: normal.clone(),
          velocity: velocity.clone(),
          mass,
        };
      }
      const c = (contacts[count++] ??= { axis: new V(), normal: new V() });
      c.normal.copy(normal);
      c.depth = depth - 0.005 * e.h;
      if (upper) c.axis.crossVectors(previous.subVectors(point, socket), normal);
      else c.axis.set(0, 0, 0);
    }
  }
  for (const side of model.sides) {
    probe(side.arm, p.arm[1] * size, 0.32);
    probe(side.shin, p.leg[3] * size, 0.19, false);
  }
  probe(bones.head, p.head * size, 0.25);
  probe(bones.chest, p.body[1] * 0.73 * size, 0.42);
  if (hit) {
    const { home, point, normal, velocity, mass } = hit;
    touches.homes.add(home);
    strike(g, e.id, home, point, normal, velocity, mass);
    e.hit = Math.max(e.hit, Math.min(0.48, 0.0016 * strongest));
  }
  // Share the load between sliding the hips and turning the upper body.
  // A shoulder can be on the wall while the head meets the sloped eave.
  const torque = 0.092;
  for (let pass = 0; pass < 7; pass++)
    for (let j = 0; j < count; j++) {
      const { axis, normal, depth } = contacts[j];
      const residual = depth - shift.dot(normal) - twist.dot(axis);
      if (residual <= 0) continue;
      flat.copy(normal).setY(0);
      const ratio = residual / (0.003 + flat.lengthSq() + torque * axis.lengthSq());
      shift.addScaledVector(flat, ratio).clampLength(0, dt * 35);
      twist.addScaledVector(axis, ratio * torque).clampLength(0, 0.29);
    }
  twist.multiplyScalar(smooth((1 - e.smash) / 0.17));
  const { bend } = touches;
  bend.add(
    twist
      .sub(bend)
      .multiplyScalar(1 - Math.exp(-dt * 94))
      .clampLength(0, dt * 7.8),
  );
  if (bend.lengthSq() > 1e-8) {
    bones.spine.parent.getWorldQuaternion(frame).invert();
    axis.copy(bend).normalize().applyQuaternion(frame);
    bones.spine.quaternion.premultiply(rotation.setFromAxisAngle(axis, bend.length()));
    bones.spine.updateMatrixWorld(true);
  }
  if (shift.lengthSq() < 1e-9) return;
  pos.add(shift);
  shift.normalize();
  e.vel.addScaledVector(shift, -Math.min(0, e.vel.dot(shift)));
  model.root.position.copy(pos);
  model.root.updateMatrixWorld(true);
}
