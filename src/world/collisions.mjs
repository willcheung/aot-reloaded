import { V, clamp } from "../shared.mjs";
import { receiveBlow } from "../animation/duel-impact.mjs";
import { bruise } from "./bruise.mjs";

const travel = new V(),
  motion = new V(),
  foot = new V();

// Two falling bodies already exchange a mass-weighted impulse in the
// constraint pass. Keep its strongest point once, on both local skins.
export function crossing(g, a, b, pairs, start) {
  if (a.e.id === "rider" || b.e.id === "rider" || a.age < 0.052 || b.age < 0.052) return;
  const previous = a.received?.get(b.e);
  if (previous !== undefined && a.age - previous < 0.52) return;
  let peak = 0.32,
    hit;
  for (let i = start; i < pairs.length; i++) {
    const pair = pairs[i],
      { ca, cb, r } = pair;
    const distance = foot.subVectors(ca.at, cb.at).length();
    if (distance >= r || distance < 0.001) continue;
    travel.lerpVectors(ca.a.v, ca.b.v, ca.t);
    motion.lerpVectors(cb.a.v, cb.b.v, cb.t);
    const speed = motion.sub(travel).dot(foot) / distance;
    if (speed < 5) continue;
    const strength = ((speed - 3) * Math.min(1, Math.sqrt(Math.min(ca.weight, cb.weight) / 0.34))) / 14;
    if (strength <= peak) continue;
    peak = strength;
    hit = pair;
  }
  if (!hit) return;
  (a.received ??= new WeakMap()).set(b.e, a.age);
  const { ca, cb } = hit;
  const n = travel.subVectors(cb.at, ca.at).normalize();
  const site = motion.copy(ca.at).addScaledVector(n, ca.r);
  bruise(a.e, g.time, site, n, Math.min(1, peak), ca.a.name);
  bruise(b.e, g.time, site, n.negate(), Math.min(1, peak), cb.a.name);
}

// Each contact can generate many constraint corrections. Only its
// incoming speed carries momentum. A resting body exerts no new blow.
export function noteCollision(s, pair, point, normal) {
  const { body, c, joint } = pair;
  const { e, mass } = s;
  if (body.e.id === "rider" || body.age < 0.072 || body.settled > 0.72) return;
  const last = body.received?.get(e);
  if (last !== undefined && body.age - last < 0.45) return;
  travel.lerpVectors(c.a.v, c.b.v, c.t);
  const prev = joint?.start.userData.previous;
  if (prev && e.interval) {
    motion.setFromMatrixPosition(prev).sub(joint.at).divideScalar(e.interval).clampLength(0, 14);
    travel.addScaledVector(motion, 0.43).addScaledVector(e.vel, -0.57);
  } else travel.sub(e.vel);
  const speed = -travel.dot(normal);
  if (speed < 3.4) return;
  const leverage = Math.min(1, Math.sqrt(c.weight / 0.52));
  const weight = clamp(Math.sqrt(body.mass / mass), 0.28, 1.65);
  const strength = ((speed - 2.8) * weight * leverage) / 13.4;
  if (strength < 0.23 || strength < s.strongest) return;
  s.strongest = strength;
  s.source = pair;
  (s.normal ??= new V()).copy(normal);
  (s.site ??= new V()).copy(point).addScaledVector(normal, -c.r);
}

function slip(g, e, normal, strength) {
  if (e.pos.y > 0.1 || strength < 0.36) return;
  let best = Infinity,
    support;
  for (const { foot: ankle } of e.model.sides) {
    foot.setFromMatrixPosition(ankle.matrixWorld);
    if (foot.y > (ankle.userData.ref.y + 0.036) * e.model.root.scale.y) continue;
    const load = foot.sub(e.pos).dot(normal) + foot.y * 2;
    if (load < best) {
      best = load;
      support = ankle;
    }
  }
  if (!support) return;
  foot.setFromMatrixPosition(support.matrixWorld).setY(0.037);
  g.emit("scuff", foot, 0.29 + strength * 0.37, e.id, {
    normal: new V(0, 1, 0),
    secondary: true,
    slide: true,
    drift: normal
      .clone()
      .setY(0)
      .multiplyScalar(-8.6 * strength),
    radius: e.h * 0.04,
  });
}

// A shoulder catch turns the ribs. A low hit folds the near knee and
// sends the opposite arm out for balance. Combat HP and clocks stay intact.
export function shareCollision(g, s) {
  const { e, site, normal } = s;
  const { body, c, joint } = s.source;
  s.source = null;
  if (g.you && body.age < 0.19) return;
  (body.received ??= new WeakMap()).set(e, body.age);
  const strength = Math.min(1, s.strongest);
  const raised = joint?.limb && !joint.limb.leg && !e.low;
  const source = { pos: e.pos.clone().addScaledVector(normal, e.h), h: body.e.h };
  receiveBlow(e, source, site, strength > 0.62, !!raised);
  const cue = e.pose.blows.at(-1);
  cue.force *= 0.31 + 1.01 * strength;
  e.hit = Math.max(e.hit, 0.41 * strength);
  bruise(e, g.time, site, normal, strength, joint?.start.name);
  bruise(body.e, g.time, site, normal.clone().negate(), 0.91 * strength, c.a.name);
  slip(g, e, normal, strength);
}

// A committed street swipe can clip the next Titan in the crowd.
// Reject the balance arm, a sleeve moving away and a stalled hand
// that another body has walked into. Keep one point per attack.
export function noteSwipe(a, b, arm, other, center, normal, distance, horizon) {
  const phase = a.smash;
  const kick = a.id === "female";
  if (
    !(a.normal || kick || a.id === "attack" || a.id === "armored") ||
    phase < 0.19 ||
    phase > 0.62 ||
    arm.limb.s < 0 ||
    arm.limb.leg !== kick ||
    a.pose.release ||
    b.pose.release ||
    b.pose.rise ||
    b.pose.opening ||
    a.pressure.swiped === a.sequence ||
    b.age < (b.pressure.recoverAt ?? 0)
  )
    return;
  // The shortest vector on a pair is shared and always points toward
  // its first shape. A signed distance turns it toward the attacking limb.
  const rate = 1 / (distance * horizon);
  const speed = -arm.lead.dot(normal) * rate;
  const approach = speed + other.lead.dot(normal) * rate;
  const closing = Math.min(speed, approach);
  if (closing < 8.5) return;
  const swipe = (a.pressure.swipe ??= { n: new V(), site: new V() });
  if (swipe.target && swipe.speed >= closing) return;
  swipe.target = b;
  swipe.speed = closing;
  swipe.n.copy(normal).divideScalar(distance);
  swipe.site.copy(center).addScaledVector(swipe.n, other.r);
  swipe.arm = arm;
  swipe.other = other;
}

function compress(shape, site, normal, force) {
  const l = shape.limb;
  if (!l?.yield) return;
  const push = new V()
    .subVectors(site, l.from)
    .cross(normal)
    .normalize()
    .multiplyScalar(0.19 * force);
  l.load = { age: 0, push, force };
}

export function shareSwipe(g, a) {
  const contact = a.pressure.swipe;
  const { target: b, n, site, other, arm, speed } = contact;
  contact.target = contact.arm = contact.other = null;
  a.pressure.swiped = a.sequence;
  if (b.age < (b.pressure.recoverAt ?? 0)) return;
  b.pressure.recoverAt = b.age + 0.32;
  const strength = clamp((speed - 6) / 29, 0.25, 1);
  const guarded = !!other.limb && !other.limb.leg;
  const force = strength * clamp(a.h / b.h, 0.68, 1.22);
  const from = { pos: b.pos.clone().addScaledVector(n, b.h), h: a.h };
  receiveBlow(b, from, site, strength > 0.58, guarded);
  b.pose.blows.at(-1).force *= 0.27 + 0.69 * force;
  b.hit = Math.max(b.hit, 0.32 * force);
  compress(arm, site, n, 0.48 * strength);
  slip(g, b, n, force * (guarded ? 0.61 : 1));
  bruise(b, g.time, site, n, force * 0.88, other.start.name);
  compress(other, site, n.negate(), force);
  bruise(a, g.time, site, n, strength * 0.55, arm.start.name);
}
