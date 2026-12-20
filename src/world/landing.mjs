import { Quaternion } from "three";
import { V, clamp, smooth } from "../shared.mjs";
import { footprint, neighbours, distanceToBody } from "./streets.mjs";
import { nearby } from "./ward.mjs";
import { houseContact } from "../animation/contact.mjs";
import { reachArc } from "../animation/limbs.mjs";

const surroundings = new Set();
const nearest = new V(),
  point = new V(),
  contact = new V(),
  normal = new V();
const velocity = new V(),
  ahead = new V(),
  predicted = new V(),
  surfaceNormal = new V();
const root = new V(),
  lever = new V(),
  parent = new Quaternion(),
  move = new Quaternion();

// The standing footprint fits closer to a facade than a kneeling one.
// Choose a ground pocket once, before the hips have been transferred
// into the upright root. Moving it later would slide the loaded heel.
export function reserveKneel(world, e, side) {
  const { district, swarm } = world;
  if (e.low || district.arena || world.forest) return;
  const { model: m, pos, h, yaw } = e;
  const { head, hips } = m.bones;
  const { profile, scale } = m;
  const reach = (head.userData.ref.y - hips.userData.ref.y) * 0.9;
  const heel = m.sides.find((l) => l.s !== side).foot;
  const palm = m.sides.find((l) => l.s === side).arm;
  const probes = [];
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  function probe(x, y, z, radius, weight) {
    const offset = new V(x * c + z * s, y, z * c - x * s).multiplyScalar(m.root.scale.y);
    probes.push({ offset, radius: radius * m.root.scale.y, weight });
  }
  const skull = profile.head * scale * 1.24;
  probe(side * 0.17, 0.47, reach, skull, 4);
  probe(side * 0.09, 0.62, reach + 0.027, skull, 4);
  const lead = heel.userData.ref.x * (profile.stance ?? 1) - side * 0.057;
  probe(lead, 0.05, 0.35, profile.leg[7] * scale * 1.67, 2);
  // Check the trailing toe where it lands, as well as its folded position.
  probe(-lead * 0.82, 0.055, 0.098 + side * 0.032, profile.leg[7] * scale * 1.65, 2);
  probe(-lead * 0.7, 0.15, -0.36, profile.leg[7] * scale * 1.6, 1);
  probe(palm.userData.ref.x + side * 0.14, 0.051, 0.396, profile.hand * scale, 1);
  const span = h * 0.67;
  nearby(pos.x - span, pos.z - span, pos.x + span, pos.z + span, surroundings, district);
  const others = [];
  neighbours(e, swarm?.units, others);
  const walls = Array.from(surroundings, (b) => district.block(b));
  function cost(x, z) {
    let value = 0;
    for (const { offset, radius, weight } of probes) {
      point.set(x, 0, z).add(offset);
      let depth = 0;
      for (const wall of walls) depth = Math.max(depth, houseContact(wall, point, radius, normal));
      for (const other of others) depth = Math.max(depth, radius - distanceToBody(other, point, nearest));
      value += weight * depth * depth;
    }
    return value;
  }
  let best = cost(pos.x, pos.z);
  if (best === 0) return;
  const margin = footprint(e);
  const goal = pos.clone();
  for (let ring = 1; ring <= 5; ring++) {
    const d = h * 0.029 * ring;
    const work = d * d * 0.041;
    if (work >= best) break;
    for (let i = 0; i < 12; i++) {
      const x = pos.x + d * Math.sin((i * Math.PI) / 6),
        z = pos.z + d * Math.cos((i * Math.PI) / 6);
      if (Math.hypot(x, z) > 138 || district.surface(x, z, margin)) continue;
      const score = work + cost(x, z);
      if (score < best) {
        best = score;
        goal.set(x, 0, z);
      }
    }
  }
  pos.copy(goal);
}

// Keep the deepest projected contact from the current and anticipated
// positions. A horizontal adjustment cannot resolve a vertical contact.
function project(district, others, radius, depth, maxSlope = 2) {
  for (const home of surroundings) {
    const block = district.block(home);
    const future = houseContact(block, ahead, radius, predicted);
    const push = houseContact(block, point, radius, surfaceNormal);
    if (push > depth && surfaceNormal.y < maxSlope) {
      depth = push;
      normal.copy(surfaceNormal);
      contact.copy(point);
    }
    if (future > depth && predicted.y < maxSlope) {
      depth = future;
      normal.copy(predicted);
      contact.copy(point);
    }
  }
  for (const other of others) {
    const push = radius - distanceToBody(other, point, nearest);
    if (push > depth) {
      depth = push;
      normal.copy(nearest).normalize();
      contact.copy(point);
    }
  }
  return depth;
}

// When the torso rolls off a damaged roof, keep it on the deck until
// the head and shoulders have cleared the edge. Unload the correction
// as the opposite heel plants. Never drag the feet during the kneel.
const shift = new V();
function slideOff(e, district, size, others) {
  const {
    model: m,
    pose: { rise },
    interval: dt,
  } = e;
  const u = rise.age / rise.duration;
  if (u > 0.74) return;
  const { hips, chest, head, spine } = m.bones;
  const p = m.profile;
  const state = (rise.slide ??= {
    offset: new V(),
    anchor: new V(),
    frames: {},
    samples: [
      { joint: chest, radius: p.body[1] * 0.78 },
      ...m.sides.map(({ arm }) => ({ joint: arm, radius: p.arm[1] })),
      {
        joint: head,
        radius: p.head * 1.12,
        tip: new V(0, p.head * 0.57, p.head * 0.06).multiplyScalar(m.scale),
      },
    ],
  });
  shift.copy(state.offset).multiplyScalar(Math.exp(-dt * 14));
  for (const sample of state.samples) {
    const { joint, radius, tip } = sample;
    if (tip) point.copy(tip).applyMatrix4(joint.matrixWorld);
    else point.setFromMatrixPosition(joint.matrixWorld);
    const last = (sample.last ??= point.clone());
    velocity
      .subVectors(point, last)
      .multiplyScalar(0.021 / dt)
      .clampLength(0, e.h * 0.044);
    last.copy(point);
    point.add(shift);
    ahead.copy(point).add(velocity);
    const pad = size * radius;
    const span = pad + e.h * 0.045;
    nearby(point.x - span, point.z - span, point.x + span, point.z + span, surroundings, district);
    const depth = project(district, others, pad, 0);
    if (depth > 0) shift.addScaledVector(normal, depth);
  }
  shift.y = Math.max(0, shift.y);
  shift.clampLength(0, 0.14 * e.h);
  shift
    .sub(state.offset)
    .multiplyScalar(1 - Math.exp(-dt * 53))
    .clampLength(0, dt * e.h * 0.81);
  state.offset.add(shift);
  if (state.offset.lengthSq() < 1e-12) return;
  const planted = smooth((u - 0.246) / 0.12);
  const gain = smooth(u / 0.06) * (1 - planted);
  const straighten = smooth((0.74 - u) / 0.11);
  const supporting = m.sides[rise.handSide === 1 ? 1 : 0];
  const { anchor } = state;
  anchor.setFromMatrixPosition(supporting.hand.matrixWorld);
  let adjust = 0;
  if (planted && state.offset.lengthSq() > 0.000001) {
    root.setFromMatrixPosition(spine.matrixWorld);
    contact.setFromMatrixPosition(head.matrixWorld).sub(root);
    lever.crossVectors(contact, state.offset);
    const angle = Math.min(0.24, (lever.length() * 1.45) / contact.lengthSq());
    spine.parent.getWorldQuaternion(parent).invert();
    lever.normalize().applyQuaternion(parent);
    adjust = planted * angle * straighten;
    spine.quaternion.premultiply(move.setFromAxisAngle(lever, adjust));
  }
  shift.copy(state.offset).applyQuaternion(parent.copy(m.root.quaternion).invert());
  hips.position.addScaledVector(shift, gain / m.root.scale.y);
  hips.updateMatrixWorld(true);
  // Raising a shoulder against the roof must leave the wrist planted.
  const replant = smooth((u - 0.28) / 0.08) * smooth((0.58 - u) / 0.12) * smooth(adjust / 0.083);
  if (replant && rise.handSide) {
    lever.set(rise.handSide * 0.68, 0.12, -1).applyQuaternion(m.root.quaternion);
    reachArc(m.root, supporting, anchor, lever, replant, state.frames, { support: true, soft: 0.035 });
    supporting.arm.updateMatrixWorld(true);
  }
}

// Sweep an obstructed leg around its hip. A turn about world up preserves
// knee flexion and sole height. Bring the angular offset to zero before
// the foot takes the load, even if the other foot is still trailing.
const ankle = new V(),
  toe = new V();
function turnHeel(e, side, district, size, others) {
  const {
    model: m,
    pose: { rise },
    interval: dt,
  } = e;
  const u = rise.age / rise.duration;
  const plant = side.s === rise.side ? 0.8 : 0.37;
  if (u >= plant) return;
  const { thigh, foot } = side;
  const p = m.profile;
  const state = (rise.axes.get(thigh).path ??= {
    yaw: 0,
    spin: 0,
    toe: new V(0, -Math.max(0, p.bottom - p.joints[10] - p.leg[7] * 1.18), p.leg[7] * 2.23).multiplyScalar(
      m.scale,
    ),
  });
  const radius = size * p.leg[7] * 1.38;
  root.setFromMatrixPosition(thigh.matrixWorld);
  ankle.setFromMatrixPosition(foot.matrixWorld);
  toe.copy(state.toe).applyMatrix4(foot.matrixWorld);
  const last = (state.last ??= toe.clone());
  velocity
    .subVectors(toe, last)
    .multiplyScalar(0.039 / dt)
    .clampLength(0, e.h * 0.083);
  last.copy(toe);
  const span = radius + e.h * 0.26;
  nearby(toe.x - span, toe.z - span, toe.x + span, toe.z + span, surroundings, district);
  let twist = state.yaw * Math.exp(-dt * 12);
  for (let i = 0; i < 4; i++) {
    const c = Math.cos(twist),
      s = Math.sin(twist);
    let depth = 0;
    for (const base of [ankle, toe]) {
      lever.subVectors(base, root);
      point.set(root.x + c * lever.x + s * lever.z, base.y, root.z + c * lever.z - s * lever.x);
      ahead.copy(point).add(velocity);
      depth = project(district, others, radius, depth, 0.6);
    }
    if (depth <= 0.0001) break;
    const d = lever.subVectors(contact, root).cross(normal).y;
    twist = clamp(twist + clamp((depth * d) / (d * d + radius * radius), -0.13, 0.13), -0.74, 0.74);
  }
  const rate = 57;
  state.spin = clamp((state.spin + dt * rate ** 2 * (twist - state.yaw)) / (1 + dt * rate) ** 2, -5.2, 5.2);
  state.yaw += dt * state.spin;
  if (Math.abs(state.yaw) < 1e-9) return;
  const weight = smooth(u / 0.061) * smooth((plant - u) / 0.096);
  thigh.parent.getWorldQuaternion(parent).invert();
  lever.set(0, 1, 0).applyQuaternion(parent);
  thigh.quaternion.premultiply(move.setFromAxisAngle(lever, state.yaw * weight));
  thigh.updateMatrixWorld(true);
}

export function redirectRise(e, district, size, others) {
  slideOff(e, district, size, others);
  if (!e.low) for (const side of e.model.sides) turnHeel(e, side, district, size, others);
}
