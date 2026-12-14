import { V, clamp, smooth } from "../shared.mjs";
import { titanMass } from "../characters/giant.mjs";
import { footprint, torsoRadius, torsoCapsule } from "./streets.mjs";

// A walking Titan has a supported stance. Its motion is free along the
// street, but a fall can only make it give ground, not drive its feet
// underground. The capsule follows the actual stoop of the upper body.
const at = new V(),
  gap = new V(),
  axis = new V(),
  travel = new V();
const { abs, min, max, sqrt } = Math;
function offset(p, s, joint) {
  if (joint) return gap.subVectors(p, s.e.pos).sub(joint);
  gap.subVectors(p, s.e.pos).sub(s.base);
  const t = clamp(gap.dot(s.line) * s.inv, 0, 1);
  return gap.addScaledVector(s.line, -t);
}
function points(e) {
  const proxy = (bone, r) => ({ bone, r: r * e.h, at: new V() });
  const list = [proxy(e.model.bones.chest, 0.098), proxy(e.model.bones.head, 0.062)];
  for (const side of e.model.sides) {
    list.push(proxy(side.shin, 0.049), proxy(side.foot, 0.044));
    if (e.low) list.push(proxy(side.hand, 0.052));
  }
  return list;
}
function collect(g, e, actors) {
  if (!e?.hp || e.fall || e.pose.rise) return;
  const s = (e.stance ??= {
    e,
    base: new V(),
    line: new V(),
    pairs: [],
    points: points(e),
    radius: torsoRadius(e),
    mass: titanMass(e),
  });
  let sampled = false;
  s.pairs.length = 0;
  s.used = 0;
  torsoCapsule(e, s);
  for (const body of g.falls) {
    if (body.solid < 0.24) continue;
    const reach = max(e.h * (e.low ? 0.49 : 0.24), s.radius + max(abs(s.line.x), abs(s.line.z))) + 0.5;
    const { min: lo, max: hi } = body.box;
    if (
      e.pos.x < lo.x - reach ||
      e.pos.x > hi.x + reach ||
      e.pos.z < lo.z - reach ||
      e.pos.z > hi.z + reach ||
      hi.y < e.pos.y ||
      lo.y > e.pos.y + e.h
    )
      continue;
    if (!sampled) {
      for (const p of s.points) p.at.setFromMatrixPosition(p.bone.matrixWorld).sub(e.pos);
      sampled = true;
    }
    // A moving foot can still touch its opponent when the finishing
    // hit transfers control to the fall solver. Limit separation from
    // existing contact per tick, never across individual solver passes.
    const transfer = g.you && body.age < 0.19;
    const touch = (c, r, allowance, joint) => {
      const d2 = offset(c.at, s, joint).lengthSq();
      if (d2 > (r + allowance) ** 2) return;
      if (transfer) r = min(r, sqrt(d2) + body.e.h * 0.006);
      s.pairs.push({ body, c, r, joint });
    };
    for (const c of body.contacts) {
      const r = (s.radius + c.r) * min(1, body.solid * 1.45);
      touch(c, r, 0.45);
      // A tumbling limb can also glance off a bent knee or a planted paw.
      // Once it comes to rest, foot placement takes over from these contacts.
      if (body.still || body.settled >= 1) continue;
      for (const p of s.points) {
        const reach = (p.r + c.r) * (1 - body.settled);
        touch(c, reach, 0.37, p.at);
      }
    }
  }
  if (s.pairs.length) actors.push(s);
}
export function standingContacts(g) {
  const actors = (g.standing ??= []);
  actors.length = 0;
  if (g.swarm) {
    for (const e of g.swarm.units) collect(g, e, actors);
  } else {
    collect(g, g.e, actors);
    collect(g, g.you, actors);
  }
  return actors;
}

// The free mass of the link and the supported mass of the walker share
// the correction. A trapped walker transfers its share back to the link.
export function deflect(stance, district, dt) {
  const { e, pairs, mass } = stance;
  const radius = footprint(e);
  for (const { body, c, r, joint } of pairs) {
    at.lerpVectors(c.a.p, c.b.p, c.t);
    offset(at, stance, joint);
    const d2 = gap.lengthSq();
    if (d2 >= r * r) continue;
    const d = sqrt(d2);
    if (d < 1e-6) gap.set(1, 0, 0);
    else gap.divideScalar(d);
    const inv = body.still ? 0 : c.inverseMass / body.mass;
    const horizontal = 1 - gap.y * gap.y;
    const depth = min(0.076, r - d);
    const share = 1 / (mass * inv + horizontal + 0.0001);
    const push = min(depth * share, max(0, dt * 11 - stance.used));
    let x = -gap.x * push,
      z = -gap.z * push;
    const { pos } = e;
    if (!district.arena && district.surface(pos.x + x, pos.z + z, radius)) {
      if (district.surface(pos.x + x, pos.z, radius)) x = 0;
      if (district.surface(pos.x + x, pos.z + z, radius)) z = 0;
    }
    pos.x += x;
    pos.z += z;
    stance.used += sqrt(x * x + z * z);
    if (!inv) continue;
    // A body balanced against someone who is still moving cannot sleep.
    body.sleep = 0;
    if (gap.y > 0.18) body.touching = true;
    const force = max(0, depth + x * gap.x + z * gap.z);
    c.a.p.addScaledVector(gap, force * c.wa);
    if (c.wb) c.b.p.addScaledVector(gap, force * c.wb);
    if (travel.lerpVectors(c.a.v, c.b.v, c.t).dot(gap) < -3.4 && body.mass > mass * 0.18) {
      e.hit = max(e.hit, min(0.69, (0.41 * body.mass) / mass));
    }
  }
}

// Turn a blocked advance into a sidestep before the legs hit the obstacle.
// Ignore loose extremities that the actor can simply step over.
export function skirtFalls(g, e) {
  e.pose.groundBodies = g.falls;
  if (!g.falls.length || e.vel.lengthSq() < 0.04) return;
  const { vel, pos, h } = e;
  const margin = torsoRadius(e);
  for (const body of g.falls) {
    if (body.solid < 0.24) continue;
    const reach = margin + 3;
    const { min: lo, max: hi } = body.box;
    if (pos.x < lo.x - reach || pos.x > hi.x + reach || pos.z < lo.z - reach || pos.z > hi.z + reach)
      continue;
    const speed = Math.hypot(vel.x, vel.z);
    let worst = 0;
    for (const { at, r } of body.contacts) {
      const dy = at.y - pos.y;
      if (dy + r < h * 0.081 || dy - r > h * (e.low ? 0.48 : 0.81)) continue;
      const dx = pos.x - at.x,
        dz = pos.z - at.z;
      const d = Math.hypot(dx, dz);
      const space = d - (r + margin) * Math.min(1, body.solid * 1.45);
      if (space > 2.3 || d < 0.001) continue;
      const approach = -(vel.x * dx + vel.z * dz) / d;
      const brake = approach * smooth((2.3 - space) / 2.08);
      if (brake > worst) {
        worst = brake;
        axis.set(dx / d, 0, dz / d);
      }
    }
    if (worst <= 0) continue;
    const bias = vel.x * axis.z - vel.z * axis.x;
    const side = abs(bias) > 0.34 ? Math.sign(bias) : e.order % 2 ? -1 : 1;
    vel.addScaledVector(axis, worst);
    vel.x += side * axis.z * worst * 0.77;
    vel.z -= side * axis.x * worst * 0.77;
    vel.clampLength(0, speed);
  }
}
