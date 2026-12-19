// Reserve enough room for the active arms before control passes to
// the fall solver. Only the shoulder and elbow yield. The wrist keeps
// its grip and neither forearm nor upper arm can stretch.
import { Quaternion } from "three";
import { distanceToBody, neighbours } from "./streets.mjs";
import { redirectRise } from "./landing.mjs";
import { V, clamp, rad, smooth } from "../shared.mjs";
import { hitFacade, disturbProps } from "./strikes.mjs";
import { bankCharge } from "./charge.mjs";
import { nearby } from "./ward.mjs";
import { houseContact } from "../animation/contact.mjs";

const horizon = 0.041;
const surroundings = new Set(),
  walls = [],
  others = [];
const nearest = new V(),
  ahead = new V(),
  velocity = new V(),
  ribs = new V();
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

const sample = (joint, r, offset) => ({ joint, r, offset, lead: new V() });
function armSamples(side, profile, scale) {
  const { fore, hand } = side;
  return [
    sample(fore, profile.arm[3] * 1.1),
    sample(fore, profile.arm[5] * 0.93, hand.position.clone().multiplyScalar(0.5)),
    sample(hand, profile.arm[7] * 1.18),
    sample(hand, profile.hand * 0.88, new V(0, -profile.hand * 1.44 * scale, 0)),
  ];
}
function track(samples) {
  return {
    samples,
    loaded: false,
    u: new V(),
    v: new V(),
    applied: new Quaternion(),
    bend: new Quaternion(),
    base: new Quaternion(),
    lower: new Quaternion(),
  };
}

// A strike can remove part of a wall before the solver runs. Read the
// resulting shape once for this limb, across all the joint iterations.
function readWalls(district) {
  let count = 0;
  for (const house of surroundings) walls[count++] = district.block(house);
  walls.length = count;
}

function anticipate(samples, dt, limit) {
  for (const sample of samples) {
    if (sample.offset) point.copy(sample.offset).applyMatrix4(sample.joint.matrixWorld);
    else point.setFromMatrixPosition(sample.joint.matrixWorld);
    const previous = (sample.last ??= point.clone());
    sample.lead
      .subVectors(point, previous)
      .multiplyScalar(horizon / dt)
      .clampLength(0, limit);
    previous.copy(point);
  }
}

// Project the worst contact onto the angular degrees of freedom. This
// also works when the contact is in the middle of a long forearm, or
// when two different building faces meet at a corner.
function correct(side, samples, first, size, bodies, slack, rising, chest, leg = false) {
  const arm = leg ? side.thigh : side.arm,
    fore = leg ? side.shin : side.fore;
  const humerus = leg ? side.femur : side.humerus,
    radius = leg ? side.tibia : side.radius;
  let depth = 0.0001;
  let wall = 0;
  for (const { joint, r, offset, lead, last } of samples) {
    if (offset) point.copy(offset).applyMatrix4(joint.matrixWorld);
    else point.setFromMatrixPosition(joint.matrixWorld);
    const pad = size * r + slack;
    ahead.copy(point).add(lead);
    // A cross-body sweep bends around the ribcage. Start clearing
    // before the elbow passes through the chest to the other side.
    if (chest) {
      const reach = pad + chest;
      surfaceNormal.subVectors(point, ribs);
      const time = clamp(-surfaceNormal.dot(lead) / Math.max(1e-9, lead.lengthSq()), 0, 1);
      const push = reach - velocity.copy(surfaceNormal).addScaledVector(lead, time).length();
      if (push > depth) {
        depth = push;
        contact.copy(point);
        normal.copy(surfaceNormal).normalize();
      }
    }
    if (rising) {
      const floor = size * r * 0.79 - Math.min(point.y, ahead.y);
      if (floor > depth) {
        depth = floor;
        contact.copy(point);
        normal.set(0, 1, 0);
      }
    }
    const x0 = Math.min(point.x, ahead.x) - pad,
      x1 = Math.max(point.x, ahead.x) + pad;
    const z0 = Math.min(point.z, ahead.z) - pad,
      z1 = Math.max(point.z, ahead.z) + pad;
    const floor = Math.min(point.y, ahead.y) - pad;
    for (const block of walls) {
      if (
        floor > block.h + block.rise ||
        x0 > block.x + block.w * 0.5 ||
        x1 < block.x - block.w * 0.5 ||
        z0 > block.z + block.d * 0.5 ||
        z1 < block.z - block.d * 0.5
      )
        continue;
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
        if (!leg && !rising && !block.trunk && normal.y >= 0 && point.y > block.h * 0.48) {
          // The arc clears a high edge by sliding up, rather than
          // pressing deeper into the façade as the wrist rises.
          const up = Math.max(last.y - point.y, lead.y);
          const lift = smooth(up / (slack * 3)) * smooth((point.y / block.h - 0.48) * 3);
          normal.y += lift * 1.16;
          normal.normalize();
        }
        wall = push;
      }
    }
    if (leg) continue;
    // The free arm can yield before it passes through a neighbour's
    // rib cage. Exclude the active duellist so an attack can connect.
    for (const other of others) {
      const push = pad - distanceToBody(other, point, nearest);
      if (push > depth) {
        depth = push;
        contact.copy(point);
        normal.copy(nearest).normalize();
      }
    }
    if (!bodies) continue;
    for (const body of bodies) {
      if (body.solid < 0.24 || body.box.distanceToPoint(point) > pad + lead.length() + 0.81) continue;
      for (const sample of body.contacts) {
        const reach = pad + sample.r * Math.min(1, body.solid * 1.45);
        surfaceNormal.subVectors(point, sample.at);
        // A falling shoulder may be moving toward the sweeping palm.
        // Predict both ends of the gap, stopping before the wrist crosses.
        velocity.lerpVectors(sample.a.v, sample.b.v, sample.t).multiplyScalar(-horizon).add(lead);
        const near = clamp(-surfaceNormal.dot(velocity) / Math.max(1e-7, velocity.lengthSq()), 0, 1);
        const gap = velocity.multiplyScalar(near).add(surfaceNormal).lengthSq();
        if (gap < reach * reach && reach - Math.sqrt(gap) > depth) {
          depth = reach - Math.sqrt(gap);
          contact.copy(point);
          normal.copy(surfaceNormal).normalize();
        }
      }
    }
  }
  if (depth <= 0.0001) return false;
  if (first) {
    arm.parent.getWorldQuaternion(parent).invert();
    elbowLocal.set(1, 0, 0).applyQuaternion(humerus.align);
  }
  elbow.setFromMatrixPosition(fore.matrixWorld);
  shoulderAxis.crossVectors(lever.subVectors(contact, root), normal);
  elbowAxis.copy(elbowLocal).transformDirection(arm.matrixWorld);
  const reach = lever.subVectors(contact, elbow).cross(normal).dot(elbowAxis);
  const d = depth / (shoulderAxis.lengthSq() + reach * reach + slack * slack);
  const bend = rest.copy(humerus.undo).multiply(fore.quaternion).multiply(radius.align);
  const angle = Math.atan2(bend.w * bend.x + bend.y * bend.z, 0.5 - bend.x ** 2 - bend.z ** 2);
  const flex = leg
    ? clamp(d * reach, Math.max(-0.16, 0.035 - angle), Math.min(0.16, 136 * rad - angle))
    : clamp(d * reach, Math.max(-0.16, -145 * rad - angle), Math.min(0.16, -0.045 - angle));
  const swing = Math.min(0.16, shoulderAxis.length() * d);
  shoulderAxis.normalize().applyQuaternion(parent);
  arm.quaternion.premultiply(move.setFromAxisAngle(shoulderAxis, swing));
  fore.quaternion.premultiply(move.setFromAxisAngle(elbowLocal, flex));
  arm.updateMatrixWorld(true);
  return wall || -1;
}

export function clearArms(e, world) {
  const { district, swarm } = world;
  const { model, pose, interval: dt } = e;
  if (pose.opening) {
    for (const side of model.sides) {
      side.clearance = null;
      side.boot = null;
    }
    return;
  }
  if (!dt) return;
  neighbours(e, swarm?.units, others);
  const profile = model.profile;
  const size = e.h / (profile.bottom - profile.top);
  bankCharge(world, e, size);
  if (pose.rise) redirectRise(e, district, size, others);
  const slack = e.h * 0.011;
  const bodies = pose.groundBodies;
  for (const side of model.sides) {
    const { arm, fore, hand } = side;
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
    if (pose.release?.age <= dt || pose.rise?.age <= dt) side.clearance = null;
    const state = (side.clearance ??= track(armSamples(side, profile, model.scale)));
    // A backhand's follow-through starts from the last visible guard.
    // That snapshot already includes any deflection at a wall.
    if (pose.guardSide === side.s && pose.followThrough && pose.followThrough !== state.follow) {
      state.applied.identity();
      state.bend.identity();
      state.u.set(0, 0, 0);
      state.v.set(0, 0, 0);
      state.wall = false;
      state.loaded = false;
    }
    state.follow = pose.followThrough;
    // Anticipate a fast swing from the uncorrected joint path. Using
    // the deflected palm as input would feed a bounce back into itself.
    anticipate(state.samples, dt, e.h * (e.id === "beast" ? 0.16 : 0.09));
    if (!pose.rise) hitFacade(world, e, state, size, surroundings, horizon, side);
    readWalls(district);
    state.base.copy(arm.quaternion);
    state.lower.copy(fore.quaternion);
    if (pose.rise || state.wall) {
      // Start from the previous contact so an arm slides along an eave
      // instead of picking a different face halfway through the roll.
      const ease = 1 - Math.exp(-dt * (pose.rise ? 12 : 8));
      arm.quaternion.premultiply(state.applied).slerp(state.base, ease);
      fore.quaternion.premultiply(state.bend).slerp(state.lower, ease);
      arm.updateMatrixWorld(true);
    }
    const chest = e.normal && side.s === 1 && e.wind ? profile.body[1] * size * 0.67 : 0;
    if (chest) ribs.setFromMatrixPosition(model.bones.chest.matrixWorld);
    let contact = false,
      wall = 0;
    for (let i = 0; i < 6; i++) {
      const hit = correct(side, state.samples, i === 0, size, bodies, slack, pose.rise, chest);
      if (!hit) break;
      wall = Math.max(wall, hit);
      contact = true;
    }
    // Keep a glancing impact or an elbow clearing a chimney from
    // erasing the original swing, even when the hard contact ends.
    // Warm-start only during contact. Once clear, let the spring
    // target the original swing without feeding its own output back.
    state.wall = wall > 0;
    if (contact || state.loaded) {
      state.loaded = true;
      const urgency = pose.rise || e.low ? 0 : smooth(wall / (slack * 4));
      const k = pose.rise ? 58 : contact ? 35 + 75 * urgency : 18;
      stepOffset(arm, state.base, state.applied, state.u, k, dt, 6 + urgency * 4);
      stepOffset(fore, state.lower, state.bend, state.v, k, dt, 6 + urgency * 4);
      arm.updateMatrixWorld(true);
    }
    if (!district.arena && !pose.rise && !e.low && !pose.release)
      clearKick(side, e, district, size, slack, dt);
    else side.boot = null;
  }
  disturbProps(world, e, size);
}
function stepOffset(joint, base, offset, spin, k, dt, limit = 6) {
  move.copy(joint.quaternion).multiply(rest.copy(base).invert()).multiply(rest.copy(offset).invert());
  // Critically damp the offset from the authored shoulder swing. Clamp
  // only this secondary motion, so a fast action retains its timing.
  lever.set(move.x, move.y, move.z).multiplyScalar(move.w < 0 ? -2 : 2);
  spin
    .addScaledVector(lever, dt * k * k)
    .multiplyScalar(1 / (1 + k * dt) ** 2)
    .clampLength(0, limit);
  if (spin.lengthSq() > 1e-12)
    offset.premultiply(move.setFromAxisAngle(lever.copy(spin).normalize(), dt * spin.length())).normalize();
  joint.quaternion.copy(offset).multiply(base);
}

function clearKick(side, e, district, size, slack, dt) {
  const { thigh, shin, foot } = side;
  point.setFromMatrixPosition(foot.matrixWorld);
  // Rising rubble must not turn a planted foot into a swinging leg.
  // Fade to the profile's actual ankle height as the pad takes weight.
  const support = e.pose.steps?.[foot.name]?.stone?.height;
  let height = point.y - e.pos.y;
  if (support) {
    const rest = foot.userData.ref.y * e.model.root.scale.y;
    height -= support + Math.max(0, rest - 0.083 * e.h) * smooth(support / (0.008 * e.h));
  }
  const lift = smooth((height / e.h - 0.083) / 0.072);
  if (!lift) {
    side.boot = null;
    return;
  }
  root.setFromMatrixPosition(thigh.matrixWorld);
  elbow.setFromMatrixPosition(shin.matrixWorld);
  const span = e.h * 0.21;
  nearby(
    Math.min(elbow.x, point.x) - span,
    Math.min(elbow.z, point.z) - span,
    Math.max(elbow.x, point.x) + span,
    Math.max(elbow.z, point.z) + span,
    surroundings,
    district,
  );
  if (!surroundings.size && !side.boot) return;
  const { leg } = e.model.profile;
  const state = (side.boot ??= track([
    sample(shin, leg[3]),
    sample(foot, leg[7] * 1.27),
    sample(foot, leg[7] * 1.08, new V(0, -0.056, 0.158)),
  ]));
  anticipate(state.samples, dt, e.h * 0.129);
  state.base.copy(thigh.quaternion);
  state.lower.copy(shin.quaternion);
  if (state.wall) {
    const ease = 1 - Math.exp(-dt * 8);
    thigh.quaternion.premultiply(state.applied).slerp(state.base, ease);
    shin.quaternion.premultiply(state.bend).slerp(state.lower, ease);
    thigh.updateMatrixWorld(true);
  }
  readWalls(district);
  let hit = false;
  for (let i = 0; i < 6; i++) {
    if (!correct(side, state.samples, i === 0, size, null, slack, false, 0, true)) break;
    hit = true;
  }
  state.wall = hit;
  const k = hit ? 94 : 32;
  stepOffset(thigh, state.base, state.applied, state.u, k, dt, 9);
  stepOffset(shin, state.lower, state.bend, state.v, k, dt, 9);
  if (lift < 1) {
    thigh.quaternion.slerp(state.base, 1 - lift);
    shin.quaternion.slerp(state.lower, 1 - lift);
  }
  thigh.updateMatrixWorld(true);
}
