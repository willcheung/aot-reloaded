// Reserve enough room for the active arms before control passes to
// the fall solver. Only the shoulder and elbow yield. The wrist keeps
// its grip and neither forearm nor upper arm can stretch.
import { Quaternion } from "three";
import { torsoRadius, torsoCapsule } from "./streets.mjs";
import { V, clamp, rad } from "../shared.mjs";
import { nearby } from "./ward.mjs";
import { houseContact } from "../animation/contact.mjs";

const surroundings = new Set(),
  others = [];
const nearest = new V(),
  ahead = new V(),
  velocity = new V();
const surfaceNormal = new V(),
  normal = new V(),
  root = new V(),
  elbow = new V();
const shoulderAxis = new V(),
  elbowAxis = new V(),
  lever = new V();
const point = new V(),
  contact = new V(),
  elbowLocal = new V();
const parent = new Quaternion(),
  move = new Quaternion(),
  rest = new Quaternion();

function armSamples(side, profile, scale) {
  const { fore, hand } = side;
  const sample = (joint, r, offset) => ({ joint, r, offset, lead: new V() });
  return [
    sample(fore, profile.arm[3] * 1.1),
    sample(fore, profile.arm[5] * 0.93, hand.position.clone().multiplyScalar(0.5)),
    sample(hand, profile.arm[7] * 1.18),
    sample(hand, profile.hand * 0.88, new V(0, -profile.hand * 1.44 * scale, 0)),
  ];
}

// Project the worst contact onto the angular degrees of freedom. This
// also works when the contact is in the middle of a long forearm, or
// when two different building faces meet at a corner.
function correct(side, samples, district, size, bodies, slack) {
  const { arm, fore, humerus, radius } = side;
  let depth = 0.0001;
  for (const { joint, r, offset, lead } of samples) {
    if (offset) point.copy(offset).applyMatrix4(joint.matrixWorld);
    else point.setFromMatrixPosition(joint.matrixWorld);
    const pad = size * r + slack;
    ahead.copy(point).add(lead);
    for (const house of surroundings) {
      const block = district.block(house);
      const future = houseContact(block, ahead, pad, velocity);
      let push = houseContact(block, point, pad, surfaceNormal);
      if (future > push) {
        push = future;
        surfaceNormal.copy(velocity);
      }
      if (push > depth) {
        depth = push;
        contact.copy(point);
        normal.copy(surfaceNormal);
      }
    }
    // The free arm can yield before it passes through a neighbour's
    // rib cage. Exclude the active duellist so an attack can connect.
    for (const { start, line, inv, radius } of others) {
      const t = clamp(nearest.subVectors(point, start).dot(line) * inv, 0, 1);
      surfaceNormal.copy(nearest).addScaledVector(line, -t);
      const gap = surfaceNormal.lengthSq();
      const reach = pad + radius;
      if (gap < reach * reach && reach - Math.sqrt(gap) > depth) {
        depth = reach - Math.sqrt(gap);
        contact.copy(point);
        normal.copy(surfaceNormal).normalize();
      }
    }
    if (!bodies) continue;
    for (const body of bodies) {
      if (body.solid < 0.24 || body.box.distanceToPoint(point) > pad) continue;
      for (const sample of body.contacts) {
        const reach = pad + sample.r * Math.min(1, body.solid * 1.45);
        const gap = surfaceNormal.subVectors(point, sample.at).lengthSq();
        if (gap < reach * reach && reach - Math.sqrt(gap) > depth) {
          depth = reach - Math.sqrt(gap);
          contact.copy(point);
          normal.copy(surfaceNormal).normalize();
        }
      }
    }
  }
  if (depth <= 0.0001) return false;
  elbow.setFromMatrixPosition(fore.matrixWorld);
  shoulderAxis.crossVectors(lever.subVectors(contact, root), normal);
  elbowAxis.copy(elbowLocal).transformDirection(arm.matrixWorld);
  const reach = lever.subVectors(contact, elbow).cross(normal).dot(elbowAxis);
  const d = depth / (shoulderAxis.lengthSq() + reach * reach + slack * slack);
  const bend = rest.copy(humerus.undo).multiply(fore.quaternion).multiply(radius.align);
  const angle = Math.atan2(bend.w * bend.x + bend.y * bend.z, 0.5 - bend.x ** 2 - bend.z ** 2);
  const flex = clamp(d * reach, Math.max(-0.16, -145 * rad - angle), Math.min(0.16, -0.045 - angle));
  const swing = Math.min(0.16, shoulderAxis.length() * d);
  shoulderAxis.normalize().applyQuaternion(parent);
  arm.quaternion.premultiply(move.setFromAxisAngle(shoulderAxis, swing));
  fore.quaternion.premultiply(move.setFromAxisAngle(elbowLocal, flex));
  arm.updateMatrixWorld(true);
  return true;
}

function neighbours(e, units) {
  others.length = 0;
  if (!units) return;
  for (const other of units) {
    if (
      other === e ||
      !other.hp ||
      other.fall ||
      other.pos.distanceToSquared(e.pos) > (e.h * 0.65 + other.h * 0.48) ** 2
    )
      continue;
    const shape = (other.torsoShape ??= {
      start: new V(),
      base: new V(),
      line: new V(),
      radius: torsoRadius(other),
    });
    torsoCapsule(other, shape);
    shape.start.addVectors(other.pos, shape.base);
    others.push(shape);
  }
}

export function clearArms(e, world) {
  const { district, swarm } = world;
  const { model, pose, interval: dt } = e;
  if (pose.rise || pose.opening) {
    for (const side of model.sides) side.clearance = null;
    return;
  }
  if (!dt) return;
  neighbours(e, swarm?.units);
  const profile = model.profile;
  const size = e.h / (profile.bottom - profile.top);
  const slack = e.h * 0.011;
  const bodies = pose.groundBodies;
  for (const side of model.sides) {
    const { arm, fore, hand, humerus } = side;
    root.setFromMatrixPosition(arm.matrixWorld);
    elbow.setFromMatrixPosition(fore.matrixWorld);
    point.setFromMatrixPosition(hand.matrixWorld);
    const span = slack + size * profile.hand * 2.46 + e.h * 0.09;
    nearby(
      Math.min(root.x, elbow.x, point.x) - span,
      Math.min(root.z, elbow.z, point.z) - span,
      Math.max(root.x, elbow.x, point.x) + span,
      Math.max(root.z, elbow.z, point.z) + span,
      surroundings,
      district,
    );
    if (pose.release?.age <= dt) side.clearance = null;
    const state = (side.clearance ??= {
      samples: armSamples(side, profile, model.scale),
      u: new V(),
      v: new V(),
      applied: new Quaternion(),
      bend: new Quaternion(),
      base: new Quaternion(),
      lower: new Quaternion(),
    });
    // Anticipate a fast swing from the uncorrected joint path. Using
    // the deflected palm as input would feed a bounce back into itself.
    for (const sample of state.samples) {
      if (sample.offset) point.copy(sample.offset).applyMatrix4(sample.joint.matrixWorld);
      else point.setFromMatrixPosition(sample.joint.matrixWorld);
      const previous = (sample.last ??= point.clone());
      sample.lead
        .subVectors(point, previous)
        .multiplyScalar(0.041 / dt)
        .clampLength(0, e.h * 0.09);
      previous.copy(point);
    }
    state.base.copy(arm.quaternion);
    state.lower.copy(fore.quaternion);
    arm.parent.getWorldQuaternion(parent).invert();
    elbowLocal.set(1, 0, 0).applyQuaternion(humerus.align);
    let contact = false;
    for (let i = 0; i < 6; i++) {
      if (!correct(side, state.samples, district, size, bodies, slack)) break;
      contact = true;
    }
    // Keep a glancing impact or an elbow clearing a chimney from
    // erasing the original swing, even when the hard contact ends.
    const k = contact ? 35 : 18;
    stepOffset(arm, state.base, state.applied, state.u, k, dt);
    stepOffset(fore, state.lower, state.bend, state.v, k, dt);
    arm.updateMatrixWorld(true);
  }
}
function stepOffset(joint, base, offset, spin, k, dt) {
  move.copy(joint.quaternion).multiply(rest.copy(base).invert()).multiply(rest.copy(offset).invert());
  // Critically damp the offset from the authored shoulder swing. Clamp
  // only this secondary motion, so a fast action retains its timing.
  lever.set(move.x, move.y, move.z).multiplyScalar(move.w < 0 ? -2 : 2);
  spin
    .addScaledVector(lever, dt * k * k)
    .multiplyScalar(1 / (1 + k * dt) ** 2)
    .clampLength(0, 6);
  if (spin.lengthSq() > 1e-12)
    offset.premultiply(move.setFromAxisAngle(lever.copy(spin).normalize(), dt * spin.length())).normalize();
  joint.quaternion.copy(offset).multiply(base);
}
