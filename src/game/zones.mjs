import { carryFromNeck } from "../world/upper-body.mjs";
import { braced, disabledArm, sealedForMove } from "./vulnerability.mjs";
import { V, clamp, decay, lerp, smooth } from "../shared.mjs";

// Anatomical left is +X on a rig facing +Z. Keep it independent of the
// camera and orbit direction, including when the player crosses behind.
export const parts = ["Nape", "Left leg", "Right leg", "Left arm", "Right arm", "Face"];
export const sideOf = (zone) => (zone & 1 ? 1 : -1);
export const regionOf = (zone) => (zone === 5 ? "face" : zone >= 3 ? "arm" : zone ? "leg" : "nape");
export const blocksWith = (e, zone) => (zone === 3 || zone === 4) && e.guard?.side === sideOf(zone);
export const downed = (e) => !!e?.hp && !!(e.fall || e.pose.rise);
export const guidedPoint = (p, e) => (p.zone ? p.zonePoint : e.nape);
export function strength(e, zone) {
  if (!zone) return e.maxHp;
  if (e.normal || zone === 5 || blocksWith(e, zone)) return 1;
  // Without the arm on this side the Titan cannot save the step.
  if (zone <= 2 && (braced(e) || disabledArm(e, sideOf(zone)))) return 1;
  const heavy = e.id === "armored" || e.id === "colossal";
  return zone <= 2 ? (heavy ? 3 : 2) : heavy ? 2 : 1;
}
export function integrity(e, zone) {
  if (!zone) return e.hp;
  return Math.max(1, strength(e, zone) - (e.wounds?.[zone] || 0));
}

export function priorityPart(e) {
  if (e.guard && !e.guard.done) return e.guard.side > 0 ? 3 : 4;
  // Come out of a disarm already lined up to take the same side out.
  return disabledArm(e, -1) && !disabledArm(e, 1) ? 2 : 1;
}

export function selectPart(g, input) {
  const { p, e } = g;
  if (p.pass || !e?.hp || g.next || g.down || g.you || g.trial || g.swarm?.shift) return;
  const n = parts.length;
  const reset =
    input.nape || (input.skill && !sealedForMove(e, input.skill)) || downed(e) || (p.queue && !input.part);
  if (!reset && !input.part) return;
  // From the nape, make the covering hand the first forward choice.
  // Swap its slot with the leg instead of skipping a target in the cycle.
  const first = priorityPart(e);
  const slot = (i) => (i === 1 ? first : i === first ? 1 : i);
  const zone = reset ? 0 : slot((slot(p.zone) + Math.sign(input.part) + n) % n);
  if (p.zone === zone) return;
  p.zone = zone;
  p.ready = p.precision = false;
  p.focus = p.contact = p.intent = 0;
  if (g.swarm) g.swarm.manualUntil = g.time + 3;
  if (!input.skill) g.emit("zone", null, zone, parts[zone]);
}

const tmp = new V();
// A four-metre lock can straddle a narrow roof corner or a trunk.
// Use the same solid heights as movement before advertising a strike.
export function clearLane(district, from, to, radius = 0.08) {
  const n = Math.ceil(from.distanceTo(to) / 0.24);
  for (let i = 1; i < n; i++) {
    tmp.lerpVectors(from, to, i / n);
    if (district.surface(tmp.x, tmp.z, radius) > tmp.y) return false;
  }
  return true;
}

// A clear ray to a knee can still park the Scout on a roof above it.
// Try the open side of the same shin, without moving the contact point
// or letting the reel turn past the silhouette of the target.
export function kneeOpening(p, district) {
  const { zoneAxis: axis, zonePoint: point } = p;
  const angle = Math.atan2(axis.x, axis.z);
  // Near an eave, a few centimetres of knee travel can block a
  // shallow turn. Try the next tangent before crossing the leg.
  for (const turn of [0, 0.45, -0.45, 0.87, -0.87, 0.96, -0.96, 1.2, -1.2]) {
    const x = Math.sin(angle + turn),
      z = Math.cos(angle + turn);
    if (
      district.surface(point.x + 1.1 * x, point.z + 1.1 * z, 0.55) >= point.y - 1.32 ||
      district.surface(point.x + 2.1 * x, point.z + 2.1 * z, 0.63) >= point.y - 0.82
    )
      continue;
    if (!turn) return true;
    if ((p.pos.x - point.x) * x + (p.pos.z - point.z) * z <= 0.04) continue;
    axis.set(x, 0, z);
    return true;
  }
  return false;
}

function gearFits(body, px, py, pz, room) {
  for (const { at, r } of body.contacts) {
    const y = clamp(at.y, py + 0.29, py + 1.51) - at.y;
    if ((px - at.x) ** 2 + (pz - at.z) ** 2 + y * y < (r + room) ** 2) return false;
  }
  return true;
}

// Test the scout's capsule on a short arc around a prone neck. A raised
// shoulder, the back of the skull, or the ground can close this lane.
// Select a clear approach before offering the blue prompt.
export function proneOpening(p, e, district, travel) {
  const body = e.fall;
  if (!body) {
    // The neck can travel several stories as a large grounded body
    // rolls onto its supporting hand. Keep reeling, but wait for the
    // shoulder to come over the base before promising a blade hit.
    const rise = e.pose.rise;
    if (!p.driveWindow || !rise || rise.age >= 0.35 * rise.duration) return true;
    return Math.hypot(e.nape.x - e.pos.x, e.nape.z - e.pos.z) < 8;
  }
  if (body.age < 0.45 || e.nape.y < 0.19) return false;
  // A tumbling head can roll right through a valid line before the
  // follow-up arrives. Reserve two belt widths for lateral travel over
  // the shortest return. A vertical drop alone leaves the lane open.
  if (p.driveWindow && !p.ready && Math.hypot(body.neck.v.x, body.neck.v.z) * 0.28 > 2.02) return false;
  tmp.set(0, 0, -1).transformDirection(e.model.bones.neck.matrixWorld);
  // A side-on nape can roll back behind the shoulder during one swing.
  // Wait for it to slow to within the gear clearance. From overhead,
  // the blade can follow the fall. Recheck actual contact in either case.
  const clearance = 0.394;
  // Once aligned the belt fits through a narrower opening. Keep one
  // shoulder of extra room during a fast dive, when the head can
  // turn across the path before the blade reaches it.
  const room = (p.ready ? clearance : 0.55) + 0.28 * smooth((body.neck.v.length() - 10) / 7);
  const sideOn = tmp.y < 0.54;
  if (tmp.y < -0.52 || (sideOn && travel > clearance)) return false;
  const x = p.pos.x - e.nape.x,
    z = p.pos.z - e.nape.z;
  const start = x * x + z * z < 0.16 ? Math.atan2(p.zoneAxis.x, p.zoneAxis.z) : Math.atan2(x, z);
  for (const offset of [0, 0.32, -0.32, 0.63, -0.63, 1.04, -1.04, 1.39, -1.39, 1.89, -1.89]) {
    const a = start + offset;
    const dx = Math.sin(a),
      dz = Math.cos(a);
    if (sideOn && dx * tmp.x + dz * tmp.z < 0.02) continue;
    const px = e.nape.x + 1.04 * dx,
      pz = e.nape.z + 1.04 * dz,
      py = e.nape.y + 0.51;
    if (district.surface(px, pz, 0.34) > py - 0.45) continue;
    if (gearFits(body, px, py, pz, room)) {
      p.zoneAxis.set(dx, 0, dz);
      return true;
    }
  }
  return false;
}

// On a rolling shoulder the short swing can slip half a step sideways.
// The longer approach can round the shoulder by a full step. Keep the
// same turn rate and cutting radius, and reject lanes behind the neck.
const bothSides = (...angles) => angles.flatMap((angle) => [angle, -angle]);
const closeOffsets = bothSides(0.12, 0.24, 0.36, 0.48);
const lineOffsets = [...closeOffsets, ...bothSides(0.6, 0.72, 0.84, 0.96)];
// A receding shoulder can roll a quarter turn before contact.
// Search farther only on that bank, with the same angular speed.
const rollOffsets = [...lineOffsets, ...bothSides(1.08, 1.2, 1.32, 1.44, 1.56, 1.68)];
export function followNape(e, pass, district, dt, nape = e.nape) {
  const { fall } = e;
  const y = nape.y + (pass.level ?? 0.51);
  const x = nape.x + 1.04 * pass.axis.x,
    z = nape.z + 1.04 * pass.axis.z;
  if (district.surface(x, z, 0.45) <= y - 0.64 && gearFits(fall, x, y, z, 0.33)) return;
  const start = (pass.approach ??= pass.heading);
  tmp.set(0, 0, -1).transformDirection(e.model.bones.neck.matrixWorld);
  const offsets = pass.drive?.rollLead ? rollOffsets : pass.drive ? lineOffsets : closeOffsets;
  for (const offset of offsets) {
    const a = start + offset;
    const dx = -Math.sin(a),
      dz = Math.cos(a);
    if (tmp.y < 0.54 && dx * tmp.x + dz * tmp.z < 0.02) continue;
    const px = nape.x + 1.04 * dx,
      pz = nape.z + 1.04 * dz;
    if (district.surface(px, pz, 0.45) > y - 0.64 || !gearFits(fall, px, y, pz, 0.33)) continue;
    pass.heading += clamp(a - pass.heading, -7 * dt, 7 * dt);
    pass.axis.set(-Math.sin(pass.heading), 0, Math.cos(pass.heading));
    return;
  }
}

export function locatePart(p, e) {
  const { zone, zonePoint: target, zoneAxis: axis } = p;
  const m = e.model,
    q = m.profile;
  const radius = e.h / (q.bottom - q.top);
  if (!zone) {
    if (downed(e)) {
      // Follow the actual neck instead of the yaw of the last standing pose.
      axis.set(0, 0, -1).transformDirection(m.bones.neck.matrixWorld);
      if (Math.hypot(axis.x, axis.z) < 0.25) {
        axis.copy(p.pos).sub(e.nape);
        if (Math.hypot(axis.x, axis.z) < 0.05) axis.set(-Math.sin(e.yaw), 0, -Math.cos(e.yaw));
      }
      axis.setY(0).normalize();
    }
    return;
  }
  if (zone === 5) {
    axis.set(0, 0, 1).transformDirection(m.bones.head.matrixWorld).setY(0).normalize();
    // Aim across the eye line, clear of the projecting bridge and jaw.
    // The Beast's whole mask sits half a head radius ahead of its skull.
    const brow = (q.joints[0] - q.top) * 0.49 - q.head * 0.37;
    const forward = e.id === "beast" ? 1.64 : 1.12;
    target.set(0, brow * m.scale, q.head * m.scale * forward).applyMatrix4(m.bones.head.matrixWorld);
    return;
  }
  const sign = sideOf(zone),
    limb = m.sides[sign > 0 ? 1 : 0];
  const leg = zone <= 2;
  const guard = blocksWith(e, zone) ? e.pose.cover || 0 : 0;
  const a = leg ? limb.shin : limb.fore,
    b = leg ? limb.foot : limb.hand;
  target.setFromMatrixPosition(a.matrixWorld);
  // The exposed side of a forearm changes as the hand moves to the neck.
  // Keep a lateral component so the normal never flips through the body.
  const yaw = e.yaw + sign * (leg ? 0.62 : 0.97 + guard * 1.68);
  axis.set(Math.sin(yaw), 0, Math.cos(yaw));
  // A tucked shin can point almost straight back from the attacker.
  // Move towards the exposed kneecap as the ankle disappears behind it.
  tmp.setFromMatrixPosition(b.matrixWorld).sub(target);
  if (!leg && e.normal) {
    // A flung-out arm can line up with the approach. Come in alongside
    // the forearm instead of trying to cut lengthwise through the hand.
    const lateral =
      (sign * (tmp.x * Math.cos(e.yaw) - tmp.z * Math.sin(e.yaw))) / Math.max(0.01, tmp.length());
    const approach = e.yaw + sign * lerp(1.24, 0, smooth((lateral - 0.33) / 0.31));
    axis.set(Math.sin(approach), 0, Math.cos(approach));
  }
  const tucked = leg ? smooth((-axis.dot(tmp) / Math.max(0.01, tmp.length()) - 0.39) / 0.48) : 0;
  target.addScaledVector(tmp, leg ? 0.235 - 0.176 * tucked : 0.27 + 0.55 * guard);
  const calf = q.leg[3] + Math.min(q.leg[3] * 0.05, (q.leg[5] - q.leg[3]) * 0.55) * (1 - tucked);
  target.addScaledVector(axis, radius * (leg ? calf : q.arm[3]));
  if (!leg && guard < 1) {
    // On the forearm the fullest muscle lies outside the straight
    // elbow-wrist line. Use the same section as the posed figure. Blend
    // back to the wrist when it folds behind a guarded neck.
    const projection = e.normal ? axis.dot(tmp) / Math.max(0.01, tmp.length()) : 0;
    // The raised plate is thicker on the outside of the forearm.
    // Project onto its cross section even when the arm swings up.
    const plate =
      e.id === "armored"
        ? axis
            .clone()
            .addScaledVector(tmp, -axis.dot(tmp) / Math.max(0.01, tmp.lengthSq()))
            .normalize()
        : null;
    const center = tmp
      .set(sign * (q.arm[4] - q.arm[2]) * 0.83, (q.joints[7] - q.joints[8]) * 0.27, 1.4)
      .multiplyScalar(m.scale)
      .applyMatrix4(a.matrixWorld);
    center.addScaledVector(axis, q.arm[5] * radius * (1 + 0.46 * projection ** 2) - 0.045);
    if (plate) center.addScaledVector(plate, 0.16 * q.arm[5] * radius);
    target.lerp(center, 1 - smooth(guard));
  }
}

// Reel into the outside of the selected limb. If the cable is currently
// across the torso, travel around it first. The usual scenery sweep still
// decides where the scout can fly, including the last few metres.
const radial = new V(),
  wish = new V();
// A fallen neck or a standing limb can be right against a wall.
// Find a tangent at street level. A limb needs a front-facing pass.
function openSide(district, target, normal, scout, radius, frontOnly = false) {
  const angle = Math.atan2(normal.x, normal.z);
  const nearX = scout.x - target.x,
    nearZ = scout.z - target.z;
  const length = Math.max(0.1, Math.hypot(nearX, nearZ));
  let cost = Infinity;
  for (const offset of [
    0,
    0.4,
    -0.4,
    0.8,
    -0.8,
    1.19,
    -1.19,
    1.56,
    -1.56,
    1.93,
    -1.93,
    2.33,
    -2.33,
    2.74,
    -2.74,
    Math.PI,
  ]) {
    if (frontOnly && Math.abs(offset) > 1.5) break;
    const dx = Math.sin(angle + offset),
      dz = Math.cos(angle + offset);
    const x = target.x + radius * dx,
      z = target.z + radius * dz;
    if (
      district.surface(x, z, 0.54) > target.y + 0.18 ||
      district.surface(target.x + dx, target.z + dz, 0.41) > target.y + 0.18
    )
      continue;
    const facing = (nearX * dx + nearZ * dz) / length;
    const score = Math.abs(offset) - 0.9 * facing;
    if (score < cost) {
      wish.set(x - scout.x, 0, z - scout.z);
      cost = score;
    }
    if (!offset) break;
  }
}
export function reelPart(g, p, e, input, dt) {
  const { pos, vel, zoneAxis: normal } = p;
  const target = guidedPoint(p, e),
    prone = downed(e);
  const dir = p.zone && p.zone !== 5 ? sideOf(p.zone) : p.dir;
  const center = prone ? e.pivot : e.pos;
  radial.copy(pos).sub(center).setY(0);
  const r = Math.max(0.01, radial.length());
  radial.divideScalar(r);
  const behind = smooth((0.12 - radial.dot(normal)) / 0.95) * smooth((r - 1.7) / 2.1);
  const speed = (p.boost ? 49 : 33) * (1 + input.z * 0.17);
  const outside = 1.83 + (prone ? 0.25 : 0);
  wish.copy(target).addScaledVector(normal, outside).sub(pos).setY(0);
  if (prone) openSide(g.district, target, normal, pos, outside);
  else if (
    g.assisted &&
    !g.forest &&
    p.hookTime > 0.35 &&
    !p.ready &&
    pos.y > target.y + 1 &&
    wish.lengthSq() < 16 &&
    g.district.surface(pos.x + wish.x, pos.z + wish.z, 0.54) > target.y - 0.79
  ) {
    // A pull toward a face under an eave can pin the Scout above
    // the roof. Take the last metres from the open side instead.
    openSide(g.district, target, normal, pos, outside, true);
  }
  const distance = wish.length();
  const clearance = (e.low ? e.h * 0.3 : e.h * 0.16) + 2.3;
  if (behind && !prone) {
    const d = clearance - r;
    const around = radial.z * normal.x - radial.x * normal.z;
    const orbit = Math.abs(around) > 0.1 ? Math.sign(around) : dir;
    tmp.set(radial.z * orbit * clearance + d * radial.x, 0, -radial.x * orbit * clearance + d * radial.z);
    wish.lerp(tmp, behind);
  }
  // Once she has the opening, the reel takes up slack only outside
  // a narrow band. Chasing one exact point made the pilot oscillate
  // with every neck correction when a heavy body rolled on the roof.
  // Keep reeling normally if the neck turns away or the line stretches.
  const settle = e.fall && p.ready ? 1 - smooth((p.dist - 2.66) / 1.27) : 0;
  const slack = 0.76 * settle;
  const draw = Math.max(0, distance - slack) / Math.max(1e-6, distance);
  wish.multiplyScalar((5.2 + 1.5 * settle) * draw).clampLength(0, speed);
  if (settle) wish.addScaledVector(e.fall.neck.v, 0.24 * settle);
  if (!prone) wish.addScaledVector(e.vel, 0.78);
  const carry = e.pose.rise && carryFromNeck(p, e);
  if (carry) wish.addScaledVector(carry, 0.87).clampLength(0, speed * 1.25);
  const k = decay(p.dist < 9 ? 14 + 7 * settle : 8.4, dt);
  vel.x = lerp(vel.x, wish.x, k);
  vel.z = lerp(vel.z, wish.z, k);
  let height = target.y - 0.79 + (prone ? 0.98 : 0);
  // From above and behind, the elbow rises through the incoming line
  // before the wrist settles. Carry the Scout over it, then feed the
  // cable back down to the wrist. Keep frontal and low attacks direct.
  if (g.assisted && e.id === "armored" && blocksWith(e, p.zone)) {
    const rear = smooth((-Math.cos(p.angle) - 0.05) / 0.55);
    const above = smooth((pos.y + 0.92 - e.heart.y) / 2.2);
    height += 0.2 * e.h * rear * above * smooth((0.78 - (e.pose.cover || 0)) / 0.38);
  }
  if (g.forest) g.district.skirt(pos, vel, dir);
  else {
    // Don't reserve altitude for a roof beyond a close, stationary goal.
    const horizon = prone ? Math.min(0.38, distance / Math.max(0.01, Math.hypot(vel.x, vel.z))) : 0.38;
    for (let i = 1; i <= 5; i++) {
      const t = (i * horizon) / 5;
      const roof = g.district.surface(pos.x + vel.x * t, pos.z + vel.z * t, 0.44);
      if (roof > 0) height = Math.max(height, roof + 1.25);
    }
  }
  const dy = height - pos.y;
  const trim = dy - clamp(dy, -slack, slack);
  // Keep feeding the vertical speed of a falling anchor into the
  // reel as it pulls away. Losing that term at the edge of focus
  // made the belt hang in place until the strike prompt vanished.
  // A roof on the way down must still take priority.
  const sink =
    e.fall && height < target.y + 0.4 ? Math.min(0, e.fall.neck.v.y) * smooth((-dy - 0.35) / 1.5) : 0;
  // A rising shoulder can lift the Scout directly through contact.
  // Limit the extra climb fed into the reel so a neck snapping upright
  // does not launch the belt past the point it is trying to follow.
  const rise = carry ? Math.min(24, carry.y) : 0;
  const vertical = (settle ? 0.24 * settle * e.fall.neck.v.y : rise) + 0.24 * sink;
  vel.y = lerp(vel.y, clamp(trim * (5.23 + 1.47 * settle) + vertical, -27, 37), decay(11 + 10 * settle, dt));
  p.lean = lerp(p.lean, dir * clamp((p.dist - 2) / 11, 0, 0.86), decay(8, dt));
}

// A raised shoulder can be closer to the scout than the exposed
// forearm. Enter around its outside edge. Keep the original plane
// if the wrist is already swinging towards us.
export function strikeAxis(p, e) {
  const axis = p.zoneAxis.clone();
  if (p.driveWindow && e.id === "armored" && blocksWith(e, p.zone)) {
    // The raised forearm folds flat across the shoulder before contact.
    // Cut the exposed back of the plate instead of following the initial
    // wrist normal into the upper arm.
    const rear = tmp.set(-Math.sin(e.yaw), 0, -Math.cos(e.yaw));
    return axis.lerp(rear, smooth(((e.pose.cover || 0) - 0.22) / 0.32)).normalize();
  }
  if (!e.normal || (p.zone !== 3 && p.zone !== 4)) return axis;
  const side = sideOf(p.zone);
  const { arm, hand } = e.model.sides[side > 0 ? 1 : 0];
  const shoulder = tmp.setFromMatrixPosition(arm.matrixWorld).sub(p.zonePoint).dot(axis);
  const wrist = tmp.setFromMatrixPosition(hand.matrixWorld).sub(p.zonePoint).dot(axis);
  const overlap = smooth((shoulder - 0.15) / 0.76) * smooth((shoulder - wrist) / 0.56);
  return axis.applyAxisAngle(tmp.set(0, 1, 0), side * 0.5 * overlap);
}

// At shin height the usual high-speed nape exit can run straight into
// the next house. Find a clear tangent for the release, with room for
// the camera behind it. This sets momentum only, never a new position.
export function partExit(g, pass, pos, vel) {
  // Rise out of a rolling nape like a shin cut. A level release
  // drags the trailing boot across the shoulder as it turns over.
  const rolling = pass.drive && pass.low && !pass.zone && g.e.fall?.temporary;
  const height = rolling || (pass.zone && pass.zone <= 2) ? 12.2 : 10.3;
  const speed = pass.zone ? 17.9 : 19.4;
  let best = -1,
    heading = -pass.heading;
  // A flailing hand can fold back across the exit. Keep the selected
  // side and trade some sideways travel for a wider berth around it.
  const arm = pass.zone === 3 || pass.zone === 4;
  // Turn a little farther out around a free armored wrist. A braced
  // forearm needs the full sweep to clear the shoulder behind it.
  let turn = pass.drive && arm && g.e.id === "armored" && !blocksWith(g.e, pass.zone) ? 0.86 : 1;
  if (g.e.normal && arm) {
    const hand = pass.zone === 3 ? g.e.palm : g.e.handL;
    const { x, z } = pass.axis;
    for (const joint of [hand, g.e.face]) {
      tmp.subVectors(joint, pos);
      const side = (z * tmp.x - x * tmp.z) * pass.dir;
      const near = smooth((4.8 - tmp.length()) / 1.65);
      turn -= 0.85 * near * smooth((tmp.dot(pass.axis) + 1.85) / 0.99) * smooth(side / 1.04);
    }
    turn = Math.max(0.15, turn);
  }
  // Keep an open exit on the same side. A newly visible distant alley
  // should not reverse the belt in the middle of an arm cut.
  const preferred = pass.exit || (blocksWith(g.e, pass.zone) && pass.entry);
  const keeping = pass.drive && preferred;
  const side = keeping && pass.dir * (pass.axis.z * preferred.x - pass.axis.x * preferred.z) < 0 ? -1 : 1;
  // A broken guard falls across the next reel. Take the shallower
  // tangent out of the knee so the boots clear the falling shoulder.
  const around = pass.drive?.elbow;
  const sweep = around ? 0.54 : 1.11;
  const bank = around ? 1.11 : 0.64;
  for (const offset of [sweep * side, -sweep * side, bank * side, -bank * side, 0.13]) {
    const angle = -pass.heading + offset * pass.dir * (offset > 0 ? turn : 1);
    const dx = Math.sin(angle),
      dz = Math.cos(angle);
    let span = 0;
    for (let i = 1; i <= 14; i++) {
      const distance = i * 1.35,
        t = distance / speed;
      const floor = g.district.surface(pos.x + dx * distance, pos.z + dz * distance, 0.53);
      if (floor > 0 && floor > pos.y + t * (height - 11.5 * t) - 0.35) break;
      span++;
    }
    if (span > best) {
      best = span;
      heading = angle;
    }
    if (span === 14 || (keeping && span >= 8)) break;
  }
  const rate = Math.min(speed, Math.max(7.6, best * 2.14));
  return vel.set(Math.sin(heading) * rate, height, Math.cos(heading) * rate);
}
