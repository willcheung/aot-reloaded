// The controller ends at a capsule radius from the wall. The shoulders,
// bent knee and almost metre-long sword all project beyond that radius.
// Keep the visible silhouette on the street side of the same plane.
import { Quaternion } from "three";
import { tilePlane } from "../world/shingles.mjs";
import { V, decay, lerp, smooth } from "../shared.mjs";
import { armPose, propPoint } from "./articulation.mjs";
const normals = [new V(-1, 0, 0), new V(1, 0, 0), new V(0, 0, -1), new V(0, 0, 1)];
function inside(d, p, n, reach) {
  return d.surface(p.x - reach * n.x, p.z - reach * n.z, 0.015) > p.y + 0.52;
}
export function wallGap(d, p, n, end = 1.92) {
  let gap = 0;
  const steps = end > 1.92 ? 10 : 7;
  for (let i = 0; i < steps; i++) {
    const mid = (gap + end) / 2;
    if (inside(d, p, n, mid)) end = mid;
    else gap = mid;
  }
  return gap;
}

// A descending sweep can eat a blade length in three ticks. Read the
// nearest closing face before the controller reaches its contact radius.
// On a glancing hit the arm on the inside trails the leading shoulder.
function closingFace(district, { pos, vel }) {
  let next;
  for (const n of normals) {
    const speed = -vel.dot(n);
    if (speed < 6) continue;
    const reach = Math.min(8.1, 1.45 + speed * 0.161);
    if (!inside(district, pos, n, reach)) continue;
    const gap = wallGap(district, pos, n, reach);
    // A sloping tile can rise past the collision threshold without
    // presenting a vertical face. Only brace for a real height step.
    const probe = { support: null };
    const x = pos.x - n.x * (gap + 0.018);
    const z = pos.z - n.z * (gap + 0.018);
    const far = district.surface(x, z, 0.015, probe);
    const near = district.surface(x + 0.036 * n.x, z + 0.036 * n.z, 0.015);
    const b = probe.support;
    const pitch =
      far - near < 0.21 && b?.axis && b.rise && !b.rubble && !(b.stage >= 2) ? tilePlane(b) : null;
    const eta = (gap - 0.36) / speed;
    // A late glimpse around a corner leaves too little time to lift
    // the guard. Retain the landing or slide already in progress.
    if (eta < 0.08 || (next && eta >= next.eta)) continue;
    const side = Math.sign(vel.x * n.z - vel.z * n.x) || 1;
    const lead = 1.74 * smooth((speed - 16) / 16);
    next = { n, plane: pos.dot(n) - gap, weight: 0, age: 0, side, eta, pitch, lead };
  }
  return next;
}

export function faceWall(f, p, district, dt) {
  let a = f.facade;
  const { pos, vel } = p;
  const awake = district && !district.trunks && !p.pass && !p.stun && !p.cable;
  const r = f.rebound;
  const wall = f.wall;
  if (awake && wall && wall.end == null && (!a || a.n.dot(wall.n) < 0.9 || a.pitch))
    a = f.facade = { n: wall.n, plane: wall.plane, weight: 0, age: dt };
  if (!a && awake) {
    if (r && !r.cancel) a = f.facade = { n: r.n, plane: r.plane, weight: 0 };
    else if (
      !p.ground &&
      vel.y < -4 &&
      !p.swing &&
      !p.dash &&
      !p.kick &&
      !f.action &&
      !f.rollAngle &&
      f.skid < 0.1
    )
      a = f.facade = closingFace(district, p);
    else if (p.ground && !p.swing && !p.slide && Math.hypot(vel.x, vel.z) < 3) {
      const x = Math.sin(f.yaw),
        z = Math.cos(f.yaw);
      const n = normals[Math.abs(x) > Math.abs(z) ? (x > 0 ? 0 : 1) : z > 0 ? 3 : 2];
      if (district.surface(pos.x - n.x * 0.79, pos.z - n.z * 0.79, 0.01) > pos.y + 1.1)
        a = f.facade = { n, plane: pos.dot(n) - wallGap(district, pos, n), weight: 0 };
    }
  }
  if (!a) return;
  const gap = pos.dot(a.n) - a.plane;
  const early = a.eta !== undefined;
  const valid = awake && gap > 0.02 && gap < (early ? 8.2 : 2.7) && inside(district, pos, a.n, gap + 0.112);
  // The wrist yields a little after the shoulder finds the wall.
  // Bringing the guard up in a single step can turn the tip through
  // the facade when the scout is still rotating out of a landing.
  a.pressure = lerp(a.pressure || 0, valid ? 1 : 0, decay(36, dt));
  a.weight = lerp(a.weight, a.pressure, decay(valid ? 37 : 24, dt));
  const view = a.n.z * Math.cos(f.yaw) - a.n.x * Math.sin(f.yaw);
  a.guard = smooth((view - 0.21) / 0.64);
  a.blend = a.weight * smooth((1.82 - gap) / 0.67);
  if (valid) a.inside = lerp(a.inside || 0, smooth((0.95 - gap) / 0.56), decay(23, dt));
  a.shield = lerp(a.shield || 0, smooth(f.burst / 0.68), decay(17, dt));
  if (early) {
    a.age += dt;
    const t = a.age - a.eta;
    const approach = a.pitch ? 0 : smooth((t + 0.21) / 0.12) * (1 - smooth((t - 0.277) / 0.233));
    a.approach = Math.min(a.weight, smooth(a.age / 0.17)) * approach;
    a.guard = lerp(a.guard, smooth((view + 0.8) / 0.84), approach);
    // A fast downhill slide can cover a metre in three ticks. Let
    // the shoulder start turning while the boots are still in the air.
    const lead = a.lead;
    a.blend = lerp(a.blend, a.weight * smooth((3.46 + lead - gap) / (1.48 + lead)), approach);
    a.inside = lerp(a.inside || 0, smooth((2.36 - gap) / 1.9), approach);
    if (t >= 0.51) delete a.eta;
  }
  if (!valid && a.weight < 0.001 && !a.plant) f.facade = null;
}

export function slidePoseAtWall(m, f, free) {
  const a = f?.facade;
  if (!a?.approach) return;
  const w = free * a.approach;
  const t = a.age - a.eta;
  const draw = smooth((t + 0.043) / 0.155);
  const land = smooth((t - 0.09) / 0.16);
  const exit = smooth((t - 0.193) / 0.165);
  for (const b of m.sides) {
    if (a.side === b.s)
      armPose(
        b,
        w,
        -0.97 - 0.08 * draw + 0.29 * land,
        0.38 - 0.13 * draw + 0.21 * exit,
        0.66 - 0.17 * draw + 0.54 * land,
        0.15,
        -0.16,
        0.74 + 0.43 * exit,
        -0.27 + 0.19 * land,
        0.18,
      );
    else
      armPose(
        b,
        w,
        0.9 - 0.45 * draw - 0.34 * land,
        1.12 - 0.28 * draw + 0.32 * land,
        1.31 - 0.54 * draw + 0.23 * land,
        0.12,
        -0.23,
        0.85 + 0.21 * draw,
        -0.17,
        0.18,
      );
  }
}

const point = new V(),
  inverse = new Quaternion();
export function bufferWall(m, f, free) {
  const a = f?.facade;
  if (!a || a.pitch || a.blend * free < 0.001) return;
  if (f.wall) free *= 1 - smooth(f.wall.age / 0.111) * (1 - smooth((f.wall.end || 0) / 0.16));
  const { n, plane } = a;
  let offset = 0;
  // Ease the weight off the front edge while travelling the last
  // metre. Waiting for the capsule to stop would move the entire
  // torso by the final physics step in a single render.
  const reserve = a.approach
    ? smooth(a.approach / 0.41) *
      Math.max(0, Math.min(1.98, m.root.getWorldPosition(point).dot(n) - plane - 0.33))
    : 0;
  const keep = (b, pad) => {
    b.getWorldPosition(point);
    offset = Math.max(offset, pad + reserve - (point.dot(n) - plane));
  };
  keep(m.bones.head, 0.16);
  keep(m.bones.chest, 0.164);
  for (const b of m.sides) {
    keep(b.shin, 0.074);
    keep(b.foot, 0.119);
    keep(b.hand, 0.086);
  }
  if (a.plant) {
    const weight = smooth(a.plant) * (1 - smooth((a.lift || 0) / 0.106));
    offset = lerp(offset, 0.226, weight);
  }
  if (offset > 0 || a.shield) {
    const delta =
      lerp(
        Math.min(0.415 + 0.105 * (a.approach || 0), offset),
        0.351 * a.shield,
        Math.max(a.shield, smooth(f.burst / 0.245)),
      ) *
      a.blend *
      (a.inside || 0) *
      free;
    point.copy(n).applyQuaternion(inverse.copy(m.root.quaternion).invert());
    m.bones.hips.position.addScaledVector(point, delta / m.root.scale.y);
  }
}
const from = new V(),
  to = new V(),
  move = new Quaternion(),
  edge = new V(),
  idle = new Quaternion();

function turn(joint) {
  joint.parent.getWorldQuaternion(inverse);
  move.multiply(inverse).premultiply(inverse.invert());
  joint.quaternion.premultiply(move);
}
// If the hilt itself passes close to the wall, carry the remaining
// distance at the shoulder so the wrist can keep its natural bend.
function guideWall(b, f, pad, weight, strike) {
  const { n, plane } = f.facade;
  propPoint(b, from);
  const d = from.dot(n) - plane - 0.06 - pad;
  const band = 0.24;
  if (d >= band) return;
  const lift = Math.max(-d, 0) + Math.max(0, band - Math.abs(d)) ** 2 / (4 * band);
  b.arm.getWorldPosition(point);
  from.sub(point);
  const along = from.dot(n);
  const next = Math.min(from.length() * 0.96, along + lift * weight);
  const span = Math.sqrt(Math.max(0.002, from.lengthSq() - next * next));
  to.copy(from).addScaledVector(n, -along);
  // Looking straight into the wall, the projected arm can shrink to
  // a point. Route the attacking edge up and across the wall, with
  // the other hand passing beneath it, before that projection reverses.
  const pressure = 0.83 * smooth(lift / 1.63) * strike;
  if (f.action?.dir === b.s) {
    to.addScaledVector(edge, -pressure);
    to.y += 0.68 * pressure;
  } else to.y -= pressure;
  to.setLength(span).addScaledVector(n, next);
  move.setFromUnitVectors(from.normalize(), to.normalize());
  turn(b.arm);
}
export function skirtWall(m, f, free) {
  const a = f?.facade;
  if (!a || a.pitch || a.blend < 0.001) return;
  const approach = f.action?.locked ? 0 : a.approach || 0;
  const guard = a.age && !f.action?.locked ? smooth(a.blend / 0.62) : 0;
  if (!guard && free < 0.001) return;
  const { n, plane } = a;
  // At full speed the tip can cover the whole cushion in one tick.
  // Check where it would reach at wall contact, then carry it along
  // the plane while the near boot and shoulder take the weight.
  const closing = m.root.getWorldPosition(point).dot(n) - plane - 0.42;
  const distance = Math.min(1.46, Math.max(0, closing));
  const reserve = (a.approach || 0) * distance;
  // On a slope allow for the lift at the wrist as the edge clears
  // the rising roof tiles in clearGround.
  const slope = f.footing;
  const pad =
    guard && slope
      ? 0.41 * (f.bladeGuard || 0) * smooth(Math.max(slope.pitchX, slope.pitchZ) / 0.44) * slope.support
      : 0;
  // Widen the approach and release together. A fast flyby can use
  // the entire wrist cushion in a single tick at full speed.
  const cushion = 0.19 + approach * (0.66 + 0.72 * distance);
  const release = 0.104 + approach * (0.55 + 0.47 * distance);
  // On landing, a trailing sword tracing the wall can meet the floor
  // at the same time. Fold the elbow before the turn so the point goes
  // up past the ear, then release toward the street as the step opens.
  const brace =
    0.88 * free * approach * (2 - approach) * smooth(1 - (f.weight ?? 1) / 0.9) * smooth(a.blend / 0.32);
  for (const b of m.sides) {
    if (brace > 0.001 && b.s !== a.side) armPose(b, brace, 1.2, 0.33, 2.24, 0, 0, 0.81, -0.17, 0.16);
    propPoint(b, from);
    const d = from.dot(n) - plane - 0.052 - reserve;
    edge.set(-n.z * b.s, 0, n.x * b.s);
    if (d >= cushion) {
      if (pad) guideWall(b, f, pad, guard, 1 - free);
      continue;
    }
    const shift = Math.max(0, -d) + Math.max(0, cushion - Math.abs(d)) ** 2 / (4 * cushion);
    b.hand.getWorldPosition(point);
    from.sub(point);
    const along = from.dot(n);
    const y = Math.min(0.84, along + shift);
    const spread = Math.sqrt(Math.max(0.002, from.lengthSq() - y * y));
    to.copy(from).addScaledVector(n, -along);
    // As the sword approaches the wall head on, guide the edge
    // outward using the side of the guard. Even a tiny lateral
    // component would otherwise decide a half-turn of the wrist.
    const outward = edge.dot(to);
    const across = Math.sqrt(outward * outward + 0.082);
    const side = 0.113 + 0.5 * (across - outward) + 0.265 * smooth((shift - 0.025) / 0.34);
    to.addScaledVector(edge, side);
    to.setLength(spread).addScaledVector(n, y);
    move.setFromUnitVectors(from.normalize(), to.normalize());
    // On a pitched roof a blade can already lie along the facade,
    // pointing back across the body. Twisting the wrist to the other
    // tangent flips the point as it passes horizontal. Let the shoulder
    // carry this part of the correction while the elbow opens.
    const alongWall = smooth((0.18 - outward) / 0.96) * smooth(pad / 0.24);
    const weight = a.blend * a.guard * free * smooth(shift / release) * (1 - alongWall);
    move.slerp(idle, 1 - weight);
    turn(b.hand);
    if (guard) guideWall(b, f, pad, guard, 1 - free);
  }
}

// The shoulder can be on the low side of a ridge while the trailing
// tip is a metre higher on the other pitch. Use the full roof normal
// here. The shorter plane used to fit the soles clips the elevation.
const surfaceNormal = new V();
function clearTiles(b, ledge, weight, margin) {
  propPoint(b, from);
  const x = from.x - ledge.x,
    z = from.z - ledge.z;
  const across = ledge.swap ? x : z,
    along = ledge.swap ? z : x;
  const outside = Math.max(Math.abs(across) - ledge.half, Math.abs(along) - ledge.end);
  if (outside > 1.5) return;
  const slope = ledge.slope * Math.sign(across);
  const height = ledge.top - Math.abs(across) * ledge.slope;
  const gap = from.y - height - 0.084 - margin;
  const band = 0.34;
  if (gap >= band) return;
  // Turning the shoulder draws the point inwards. Keep it lifted
  // until the whole blade has cleared the overhang.
  const release = 1 - smooth((outside - 0.3) / 1.2);
  const lift = Math.max(-gap, 0) + Math.max(0, band - Math.abs(gap)) ** 2 / (4 * band);
  surfaceNormal.set(ledge.swap ? slope : 0, 1, ledge.swap ? 0 : slope).normalize();
  b.arm.getWorldPosition(point);
  from.sub(point);
  const len = from.length();
  const before = from.dot(surfaceNormal);
  const after = Math.min(len * 0.96, before + Math.min(1.08, lift) * surfaceNormal.y * weight * release);
  if (after <= before) return;
  to.copy(from).addScaledVector(surfaceNormal, -before);
  to.setLength(Math.sqrt(len * len - after * after)).addScaledVector(surfaceNormal, after);
  move.setFromUnitVectors(from.normalize(), to.normalize());
  turn(b.arm);
}

// Keep the high shoulder on the downhill side of the grade. A
// trailing point can still be above the tiles after both boots leave.
export function tracePitch(m, f, free) {
  const a = f?.facade;
  const edge = f?.vault || f?.ledge;
  if (edge?.pitch && free) {
    const load = edge.weight * (1 - smooth((edge.age - 0.05) / 0.094));
    for (const b of m.sides) clearTiles(b, edge.pitch, free * load, 0.016);
  }
  if (!a?.pitch || !free) return;
  // The same line of sight can pass through the eave during a
  // street dive. Release the grade before the tiles are overhead.
  const above = m.root.getWorldPosition(point).y - a.pitch.eave;
  const weight =
    smooth((above + 0.11) / 0.62) * smooth((2.57 - a.gap) / 0.91) * smooth(a.weight / 0.025) * free;
  if (!weight) return;
  // Roll the shoulder over the high side as the blade returns
  // from an uphill cut. Running alone never lifts the guard.
  const cut = f.action;
  const arc =
    cut?.ground && cut.move === "strike"
      ? smooth((cut.age - 0.04) / 0.125) * (1 - smooth((cut.age - 0.242) / 0.155))
      : 0;
  const margin = 0.7 * smooth(a.blend / 0.66) * (f.bladeGuard || 0) * arc;
  for (const b of m.sides) {
    clearTiles(b, a.pitch, weight, margin);
  }
}
