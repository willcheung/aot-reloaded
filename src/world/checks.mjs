import { Quaternion } from "three";
import { V, clamp, smooth } from "../shared.mjs";
import { readAnchors } from "../characters/giant.mjs";
import { noteSwipe, shareSwipe } from "./collisions.mjs";

const anticipation = 0.038;

const point = new V(),
  end = new V(),
  gap = new V(),
  normal = new V();
const lever = new V(),
  swing = new V(),
  hinge = new V(),
  axis = new V();
const turn = new Quaternion(),
  parent = new Quaternion(),
  base = new Quaternion();

// Each sphere-swept segment follows the current rig. The point of contact
// carries the lever for its shoulder and elbow, or its hip and knee.
function prepare(e) {
  const { model: m } = e;
  const { profile: p, bones: b } = m;
  const unit = e.h / (p.bottom - p.top);
  const limbs = [],
    hull = [];
  function link(start, end, r, limb = null, distal = false, tip = null) {
    hull.push({ start, end, r: r * unit, limb, distal, tip, at: new V(), line: new V() });
  }
  link(b.hips, b.spine, p.body[4] * 0.78);
  link(b.spine, b.chest, p.body[2] * 0.73);
  link(b.chest, b.neck, p.body[1] * 0.69);
  link(b.neck, b.head, p.body[5]);
  link(
    b.head,
    null,
    p.head * 1.06,
    null,
    false,
    new V(0, p.head * 0.57, p.head * 0.06).multiplyScalar(m.scale),
  );
  for (const side of m.sides) {
    for (const leg of [false, true]) {
      const upper = leg ? side.thigh : side.arm;
      const lower = leg ? side.shin : side.fore;
      const tip = leg ? side.foot : side.hand;
      const joint = leg ? side.femur : side.humerus;
      const limb = {
        s: side.s,
        leg,
        upper,
        lower,
        tip,
        joint,
        child: leg ? side.tibia : side.radius,
        wanted: new V(),
        rotation: new V(),
        velocity: new V(),
        bend: 0,
        spin: 0,
        from: new V(),
        pivot: new V(),
        chord: new V(),
        hinge: new V(),
      };
      limbs.push(limb);
      link(upper, lower, leg ? p.leg[1] * 0.91 : p.arm[1] * 0.91, limb);
      link(lower, tip, leg ? p.leg[5] : p.arm[5], limb, true);
      const offset = leg ? new V(0, -0.063, 0.12) : new V(0, -1.44 * p.hand * m.scale, 0);
      link(tip, null, leg ? p.leg[7] * 1.31 : p.hand * 0.98, limb, true, offset);
    }
  }
  return { limbs, hull };
}

// A falling body collides with exactly these same articulated surfaces.
// Re-read the matrices after a guard or a step has moved a joint.
export function contactHull(e) {
  const frame = (e.pressure ??= prepare(e));
  for (const shape of frame.hull) {
    shape.at.setFromMatrixPosition(shape.start.matrixWorld);
    if (shape.tip) shape.line.copy(shape.tip).applyMatrix4(shape.start.matrixWorld);
    else shape.line.setFromMatrixPosition(shape.end.matrixWorld);
    shape.line.sub(shape.at);
    shape.span = Math.max(1e-8, shape.line.lengthSq());
    shape.reach = shape.r + Math.sqrt(shape.span);
  }
  return frame.hull;
}

function sample(e, other, dt) {
  contactHull(e);
  const frame = e.pressure;
  if (!other) {
    const step = e.age - (frame.last ?? -1);
    frame.last = e.age;
    const lead = step > 0 && step < 0.05 ? anticipation / step : 0;
    for (const sh of frame.hull) {
      if (!sh.previous) {
        sh.previous = new V();
        sh.lead = new V();
      }
      sh.lead
        .subVectors(sh.at, sh.previous)
        .multiplyScalar(lead)
        .clampLength(0, e.h * 0.109);
      sh.previous.copy(sh.at);
      sh.reach += sh.lead.length();
    }
  }
  for (const l of frame.limbs) {
    const { upper, lower, tip, joint } = l;
    l.from.setFromMatrixPosition(upper.matrixWorld);
    l.pivot.setFromMatrixPosition(lower.matrixWorld);
    l.chord.setFromMatrixPosition(tip.matrixWorld).sub(l.from).normalize();
    l.hinge.set(1, 0, 0).applyQuaternion(joint.align).transformDirection(upper.matrixWorld);
    l.depth = 0;
    l.wanted.set(0, 0, 0);
    l.flex = 0;
    const firing = (e.link === 2 ? -1 : 1) === l.s && l.leg === !!e.pose.kick;
    const kick = (l.leg && firing && e.light) || (l.leg && e.id === "female" && l.s === 1 && e.smash) || 0;
    // Fold outside the head of a shorter rival on the way to the
    // body. Swivel about the hip-to-ankle line so the toe keeps its aim.
    const shortKick = l.leg && firing && e.light && other && !other.low;
    l.open = shortKick
      ? -l.s *
        0.71 *
        smooth((e.light - 0.125) / 0.207) *
        smooth((0.795 - e.light) / 0.184) *
        smooth((0.43 - e.pos.distanceTo(other.pos) / e.h) / 0.156)
      : 0;
    l.stroke = shortKick ? smooth((e.light - 0.18) / 0.179) * smooth((0.755 - e.light) / 0.144) : 0;
    if (l.stroke) {
      // Temper the extension by the length of the boot. Strike height
      // is authored at the ankle. The first surface to touch is the toe.
      const n = (l.toward ??= new V()).subVectors(e.pos, other.pos).setY(0).normalize();
      const toe = point.set(0, -0.057, 0.164).applyMatrix4(tip.matrixWorld);
      const overshoot = gap.subVectors(e.pose.contact, toe).dot(n);
      l.back = clamp(overshoot / e.h, 0, 0.094) * l.stroke;
    }
    l.free = l.leg ? smooth((kick - 0.08) / 0.2) * smooth((0.86 - kick) / 0.23) : 1;
    // A quadruped's front pads support its weight. An opponent's shin
    // also holds its line while the quadruped is still closing to bite.
    const fixed =
      e.low ||
      e.pose.rise ||
      e.pose.opening ||
      (l.leg && other?.low && other.light > 0 && other.light < 0.43) ||
      (e.id === "war" && !l.leg && l.s === 1) ||
      (e.id === "beast" && l.s === 1 && e.attackTime);
    const striking = firing && e.light > 0.08 && e.light < 0.45;
    l.cushion = striking ? 0.019 * e.h : 0;
    l.yield = fixed ? 0 : striking ? 0.82 : e.pose.block > 0.56 ? 0.51 : 1;
    if (e.pose.release?.age <= dt) {
      l.rotation.set(0, 0, 0);
      l.velocity.set(0, 0, 0);
      l.bend = l.spin = 0;
    }
  }
  return frame;
}

function press(shape, at, n, depth, fraction) {
  const l = shape.limb;
  if (!l?.yield) return;
  depth -= l.cushion;
  if (depth <= l.depth) return;
  swing.crossVectors(lever.subVectors(at, l.from), n);
  if (l.free < 1) {
    const pivot = swing.dot(l.chord);
    swing.multiplyScalar(l.free).addScaledVector(l.chord, (1 - l.free) * pivot);
  }
  const flex = shape.distal ? hinge.subVectors(at, l.pivot).cross(n).dot(l.hinge) * l.free : 0;
  const d = (depth * fraction) / (swing.lengthSq() + flex * flex + shape.r * shape.r * 0.62);
  l.wanted
    .copy(swing)
    .multiplyScalar(d)
    .clampLength(0, l.leg ? 0.26 : 0.37);
  l.flex = clamp(d * flex, -0.36, 0.36);
  l.depth = depth;
}

// Closest points on the two bounded segments, including nearly parallel
// guards. Both sides see the same pose before any joint is corrected.
function compare(a, b, first, second) {
  if (!a.limb?.yield && !b.limb?.yield) return;
  const r = a.r + b.r;
  gap.subVectors(a.at, b.at);
  if (gap.lengthSq() > (a.reach + b.reach) ** 2) return;
  const u = a.span,
    v = b.span,
    w = a.line.dot(b.line);
  const c = a.line.dot(gap),
    d = b.line.dot(gap);
  const det = u * v - w * w;
  let s = det > 1e-7 ? clamp((w * d - c * v) / det, 0, 1) : 0;
  const t = clamp((w * s + d) / v, 0, 1);
  s = clamp((w * t - c) / u, 0, 1);
  point.copy(a.at).addScaledVector(a.line, s);
  end.copy(b.at).addScaledVector(b.line, t);
  normal.subVectors(point, end);
  let dist = normal.lengthSq();
  // Anticipation can turn an elbow away in time. Only a real overlap
  // can deliver an impulse, measured before either pose is corrected.
  if (first && dist < r * r && dist > 1e-8) {
    const length = Math.sqrt(dist);
    if (first.smash && (a.distal || (a.limb && first.id === "armored")))
      noteSwipe(first, second, a, b, end, normal, length, anticipation);
    if (second.smash && (b.distal || (b.limb && second.id === "armored")))
      noteSwipe(second, first, b, a, point, normal, -length, anticipation);
  }
  if (a.lead && b.lead && dist > 1e-8) {
    const travel = lever.subVectors(a.lead, b.lead);
    const time = clamp(-normal.dot(travel) / Math.max(1e-9, travel.lengthSq()), 0, 1);
    if (time > 0) {
      const predicted = travel.multiplyScalar(time).add(normal).lengthSq();
      if (predicted < r * r) dist = Math.max(0.0001, predicted);
    }
  }
  if (dist >= r * r || dist < 1e-8) return;
  const length = Math.sqrt(dist);
  normal.normalize();
  const depth = r - length;
  const wa = a.limb?.yield || 0,
    wb = b.limb?.yield || 0;
  const share = wa / (wa + wb);
  press(a, point, normal, depth, share);
  press(b, end, normal.negate(), depth, 1 - share);
}

// A raised guard takes the load on the near arm or shin. The striking
// wrist rebounds too, especially when meeting a planted guard.
export function checkBlow(a, b, site, heavy, blocked) {
  if (heavy && ["war", "beast", "colossal"].includes(a.id)) return;
  const toward = new V().subVectors(b.pos, a.pos).setY(0).normalize();
  const leg = heavy ? a.id === "female" : !!a.pose.kick;
  function load(e, s, lower, force, defender) {
    if (e.low || !e.hp || (!lower && e.id === "war" && s > 0)) return;
    const frame = (e.pressure ??= prepare(e));
    const l = frame.limbs.find((l) => l.s === s && l.leg === lower);
    if (!l) return;
    point.setFromMatrixPosition(l.upper.matrixWorld);
    const push = new V()
      .subVectors(site, point)
      .cross(toward)
      .normalize()
      .multiplyScalar((defender ? 1 : -1) * force * 0.22);
    l.load = { age: 0, push, force };
    frame.active = true;
  }
  const side = a.link === 2 && !heavy ? -1 : 1;
  load(a, side, leg, blocked ? 1 : heavy ? 0.68 : 0.44, false);
  if (a.pressure && !a.low && !heavy && !(a.id === "war" && side === 1)) {
    a.pressure.rebound = { side, age: 0, leg, force: blocked ? 1 : 0.41 };
  }
  const off = gap.subVectors(site, b.pos).dot(axis.set(Math.cos(b.yaw), 0, -Math.sin(b.yaw)));
  const low = site.y - b.pos.y < b.h * 0.44;
  if (blocked || low)
    load(b, Math.abs(off) < 0.011 * b.h ? -side : Math.sign(off), low, blocked ? 0.91 : 0.56, true);
}
// Accumulate the local strike and external contact before damping
// either one, so a limb cannot be corrected twice on the same tick.
function advance(l, dt) {
  if (l.stroke && l.back > 0) {
    swing.copy(l.chord).cross(l.toward).normalize();
    l.wanted.addScaledVector(swing, l.back * 1.05);
    l.flex += l.back * 3.28;
    l.depth += l.stroke;
  }
  if (l.load) {
    const f = l.load;
    f.age += dt;
    const w = smooth((0.212 - f.age) / 0.17);
    l.wanted.addScaledVector(f.push, w);
    if (l.leg && l.free < 1) l.wanted.addScaledVector(l.chord, 0.29 * f.force * l.s * w);
    l.flex += (l.leg ? 0.29 : -0.34) * w * f.force;
    l.depth += w;
    if (!w) l.load = null;
  }
  if (
    !l.open &&
    !l.depth &&
    l.rotation.lengthSq() + l.velocity.lengthSq() + l.spin * l.spin + l.bend * l.bend < 1e-9
  )
    return false;
  const { velocity, rotation } = l;
  const rate = l.depth ? 55 : 26;
  const k = dt * rate * rate,
    inv = 1 / (1 + dt * rate) ** 2;
  velocity.addScaledVector(lever.subVectors(l.wanted, rotation), k).multiplyScalar(inv).clampLength(0, 5.2);
  rotation.addScaledVector(velocity, dt);
  l.spin = clamp((l.spin + (l.flex - l.bend) * k) * inv, -5.2, 5.2);
  l.bend += l.spin * dt;
  return true;
}

function articulate(l) {
  const { upper, lower, tip, rotation, free } = l;
  if (l.leg) {
    // A blocking knee can splay around the loaded ankle. Keep the
    // sole fixed in space unless this is the leg delivering the kick.
    tip.getWorldQuaternion(base);
    axis
      .copy(rotation)
      .multiplyScalar(free)
      .addScaledVector(l.chord, (1 - free) * rotation.dot(l.chord));
  } else axis.copy(rotation);
  upper.parent.getWorldQuaternion(parent).invert();
  const amount = axis.length();
  axis.normalize().applyQuaternion(parent);
  upper.quaternion.premultiply(turn.setFromAxisAngle(axis, amount));
  const bend = turn.copy(l.joint.undo).multiply(lower.quaternion).multiply(l.child.align);
  const current = Math.atan2(bend.w * bend.x + bend.y * bend.z, 0.5 - bend.x * bend.x - bend.z * bend.z);
  const angle = clamp(
    l.bend * free,
    Math.min(0, (l.leg ? 0.03 : -2.5) - current),
    Math.max(0, (l.leg ? 2.4 : -0.04) - current),
  );
  axis.set(1, 0, 0).applyQuaternion(l.joint.align);
  lower.quaternion.premultiply(turn.setFromAxisAngle(axis, angle));
  upper.updateMatrixWorld(true);
  if (l.open) {
    tip.getWorldQuaternion(base);
    axis.setFromMatrixPosition(tip.matrixWorld).sub(l.from).normalize().applyQuaternion(parent);
    upper.quaternion.premultiply(turn.setFromAxisAngle(axis, l.open));
    upper.updateMatrixWorld(true);
  }
  if (l.leg && (free < 1 || l.open)) {
    lower.getWorldQuaternion(parent).invert().multiply(base);
    tip.quaternion.slerp(parent, l.open ? 1 : 1 - free);
    tip.updateMatrixWorld(true);
  }
}

// The shoulder comes back from contact first, followed by the ribs.
// The defender uses the existing directional hit and guard response.
function apply(e, dt) {
  let changed = false;
  for (const l of e.pressure.limbs) {
    if (!advance(l, dt)) continue;
    articulate(l);
    changed = true;
  }
  // Interrupted poses already contain the last shoulder rotation.
  if (e.pose.release?.age <= dt) e.pressure.rebound = null;
  const rebound = e.pressure.rebound;
  if (rebound) {
    const { force, leg, side } = rebound;
    const t = (rebound.age += dt);
    const drive = force * smooth(t / 0.086) * smooth((0.29 - t) / 0.182);
    const roll = force * smooth(t / 0.117) * smooth((0.272 - t) / 0.144);
    if (t > 0.29) e.pressure.rebound = null;
    else {
      const { spine, chest, neck } = e.model.bones;
      spine.rotateX(-(leg ? 0.15 : 0.211) * drive);
      spine.rotateY(side * 0.147 * roll);
      chest.rotateY(side * 0.217 * drive);
      chest.rotateZ(side * 0.128 * roll);
      neck.rotateY(-side * 0.21 * roll);
      neck.rotateX(0.137 * roll);
      spine.updateMatrixWorld(true);
      changed = true;
    }
  }
  e.pressure.active = changed;
  if (changed) readAnchors(e);
}

export function checkFighters(a, b, dt) {
  if (!a.hp || !b.hp || a.pos.distanceToSquared(b.pos) > (0.81 * (a.h + b.h)) ** 2) {
    // Finish unloading the surviving fighter through a knockout.
    for (const e of [a, b])
      if (e.hp && e.pressure?.active) {
        sample(e, e === a ? b : a, dt);
        apply(e, dt);
      }
    return;
  }
  const first = sample(a, b, dt),
    second = sample(b, a, dt);
  for (const left of first.hull) for (const right of second.hull) compare(left, right);
  apply(a, dt);
  apply(b, dt);
}

// Resolve a crowd simultaneously. A kneeling Titan has an occupied
// palm and heel, so only its neighbours can give at the joints.
const blocker = { line: new V(), span: 1e-8, lead: new V() };
export function checkCrowd(g, dt) {
  const { units } = g.swarm;
  function ready(e) {
    if (!e.pressure?.sampled) {
      sample(e, null, dt);
      e.pressure.sampled = true;
    }
    return e.pressure.hull;
  }
  for (let i = 0; i < units.length; i++) {
    const a = units[i];
    if (!a.hp || a.fall) continue;
    if (!a.pose.rise)
      for (const body of a.pose.groundBodies || []) {
        if (body.solid < 0.24 || body.box.distanceToPoint(a.pos) > 0.65 * a.h) continue;
        const hull = ready(a);
        for (const c of body.contacts) {
          blocker.at = c.at;
          blocker.r = c.r * body.solid;
          blocker.lead.lerpVectors(c.a.v, c.b.v, c.t).multiplyScalar(anticipation);
          blocker.reach = blocker.r + blocker.lead.length();
          for (const sh of hull) if (sh.limb && !sh.limb.leg) compare(sh, blocker);
        }
      }
    for (let j = 0; j < i; j++) {
      const b = units[j];
      if (!b.hp || b.fall || a.pos.distanceToSquared(b.pos) > (0.464 * (a.h + b.h)) ** 2) continue;
      const first = ready(a),
        second = ready(b);
      for (const left of first)
        for (const right of second) {
          if (!left.limb && !right.limb) continue;
          compare(left, right, a, b);
        }
    }
  }
  for (const e of units) if (e.pressure?.swipe?.target) shareSwipe(g, e);
  for (const e of units) {
    if (!e.pressure) continue;
    const f = e.pressure;
    if (e.hp && !e.fall && !e.pose.rise && !e.pose.opening) {
      if (!f.sampled && f.active) sample(e, null, dt);
      if (f.sampled || f.active) apply(e, dt);
    } else if (f.active) {
      f.active = false;
      for (const l of f.limbs) {
        l.rotation.set(0, 0, 0);
        l.velocity.set(0, 0, 0);
        l.bend = l.spin = 0;
      }
    }
    f.sampled = false;
  }
}
