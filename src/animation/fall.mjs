import { standUp } from "./recovery.mjs";
import { loadPads } from "./load-pads.mjs";
import { toePivot } from "./anatomy.mjs";
import { crushMarket, dropMarket, spillMarket } from "../game/cargo.mjs";
import { brushTrees, dropTrees, movingTrees } from "../world/grove.mjs";
// World-space particles inherit the animated pose. Mid-segment contacts
// push both endpoints. Independent pelvic and chest frames share a waist.
import { Box3, Quaternion } from "three";
import { torso, resetSpine, fitTorso, limitHips } from "./torso.mjs";
import { reflex, react, followHead } from "./reflex.mjs";
import { V, clamp, sat, smooth } from "../shared.mjs";
import { standingContacts, deflect } from "../world/traffic.mjs";
import { shareCollision, crossing } from "../world/collisions.mjs";
import { readAnchors, titanMass } from "../characters/giant.mjs";
import { nearby } from "../world/ward.mjs";
import { houseContact } from "./contact.mjs";
import { skidMark } from "../world/footfall.mjs";

const { abs, max, min, sqrt } = Math;
const step = 1 / 120,
  gravity = 23;
const delta = new V(),
  tangent = new V(),
  point = new V(),
  normal = new V(),
  up = new V(0, 1, 0);
const relative = new V();
const inverse = new Quaternion(),
  turn = new Quaternion(),
  held = new Quaternion(),
  oldAxis = new V(),
  newAxis = new V();
const crease = new V(),
  actual = new V(),
  cross = new V();

function link(a, b, minLength, maxLength, stiffness = 1) {
  const length = a.p.distanceTo(b.p),
    fraction = a.w / (a.w + b.w);
  return { a, b, min: minLength ?? length, max: maxLength ?? length, stiffness, fraction };
}
function constrain(row) {
  const { a, b, min, max, stiffness, fraction } = row;
  delta.subVectors(b.p, a.p);
  const length = delta.length();
  if (length < 1e-7 || (length >= min && length <= max)) return;
  const k = ((length - clamp(length, min, max)) / length) * stiffness;
  a.p.addScaledVector(delta, k * fraction);
  b.p.addScaledVector(delta, -k * (1 - fraction));
}

// Parallel transport each segment in its moving torso frame. Taking the
// shortest rotation all the way from release picks the opposite roll as
// soon as a limb swings through 180 degrees. Integrate only the increment
// from the last *physics* tick, never the last rendered frame.
function carryFrames(body) {
  for (const joint of body.bones) {
    const { source, target, axis, bind, lower } = joint;
    // The neck is braced against the chest. Keep its roll referenced
    // to the rib cage rather than winding it up over a long tumble.
    if (source === body.neck) continue;
    inverse.copy(lower ? body.pelvis.rotation : body.ribs.rotation).invert();
    newAxis.subVectors(target.p, source.p).normalize().applyQuaternion(inverse);
    if (newAxis.lengthSq() < 0.5) continue;
    if (joint.hinge) {
      // The upper arm and thigh turn toward the bending plane. At
      // extension, preserve the last plane until flexion returns.
      const { end, front, sign } = joint.hinge;
      actual.subVectors(end.p, target.p).normalize().applyQuaternion(inverse).multiplyScalar(sign);
      actual.addScaledVector(newAxis, -actual.dot(newAxis));
      bind.premultiply(turn.setFromUnitVectors(axis, newAxis)).normalize();
      crease.copy(front).applyQuaternion(bind);
      const angle = Math.atan2(cross.crossVectors(crease, actual).dot(newAxis), crease.dot(actual));
      const speed = 0.071 / body.tempo;
      bind.premultiply(
        turn.setFromAxisAngle(newAxis, clamp(angle * 0.43, -speed, speed) * smooth(actual.length() / 0.28)),
      );
      axis.copy(newAxis);
      continue;
    }
    const forearm = joint.rest && !lower && body.e.id !== "rider";
    if (forearm) held.setFromUnitVectors(axis, newAxis).multiply(bind);
    if (joint.parentFrame) {
      // The foot and palm have no independent swivel. Carry the joint
      // with the shin or radius, then allow the toe or palm to meet the
      // surface. This cannot accumulate a twist around the wrist.
      bind.copy(joint.parentFrame.bind).multiply(joint.reference);
      if (joint.rest) {
        // Gradually unwind the last active forearm turn as muscle tone
        // leaves the arm. No change to elbow or palm contacts.
        turn.slerpQuaternions(
          joint.reference,
          joint.rest,
          0.82 * smooth((body.age / body.tempo - 0.15) / 0.96),
        );
        bind.copy(joint.parentFrame.bind).multiply(turn);
      }
      axis.copy(joint.local).applyQuaternion(bind);
    }
    bind.premultiply(turn.setFromUnitVectors(axis, newAxis)).normalize();
    // An elbow can roll over a planted wrist in only a few ticks.
    // Follow the exact bend but limit forearm pronation so the hand
    // cannot spin around a stationary palm.
    if (forearm) bind.copy(held.rotateTowards(bind, 0.076 / body.tempo));
    axis.copy(newAxis);
  }
}

// Only correct the small residual between the visual joint and the
// constraint particles. This pass can run at any display refresh rate.
function pose(body) {
  const { e, bones } = body;
  // Let the pads uncurl after the push-off. The ball of each foot
  // remains the physical contact as the tips relax.
  if (e.low)
    for (const leg of body.legs) {
      if (leg.toes)
        leg.toes.rotation.x = leg.curl * (1 - 0.87 * smooth((body.age / body.tempo - 0.14) / 0.65));
    }
  resetSpine(body);
  followHead(body);
  for (const joint of bones) {
    const { bone, axis, target, bind, lower } = joint;
    const rotation = lower ? body.pelvis.rotation : body.ribs.rotation;
    oldAxis.copy(axis).applyQuaternion(rotation);
    newAxis.setFromMatrixPosition(bone.matrixWorld).sub(target.p).negate().normalize();
    if (newAxis.lengthSq() < 0.5) continue;
    turn.setFromUnitVectors(oldAxis, newAxis).multiply(rotation).multiply(bind);
    bone.parent.getWorldQuaternion(inverse).invert();
    bone.quaternion.copy(inverse).multiply(turn);
    bone.updateMatrixWorld(true);
  }
  readAnchors(e);
}

function rigBody(e, impulse) {
  const { model: m, h } = e,
    { root, bones, profile: q } = m;
  const ratio = h / (q.bottom - q.top);
  const nodes = [],
    core = [],
    joints = [],
    links = [],
    contacts = [],
    limits = [];
  const speed = e.vel.clone();
  if (e.loft > 0) speed.y += 4 * (2 * e.loft - 0.78) * min(14, h * 0.68);
  // A hit off the ground transfers more of the motion to the feet. A
  // planted foot has almost no sideways motion at the beginning of a fall.
  const air = sat(e.pos.y / (h * 0.16));
  function node(bone, radius, mass, y = 0, z = 0, trunk = false) {
    const local = new V(0, y * m.scale, z * m.scale);
    const p = local.clone().applyMatrix4(bone.matrixWorld);
    const lift = sat((p.y - e.pos.y) / (h * (e.low ? 0.55 : 0.91)));
    const v = speed.clone().addScaledVector(impulse, (lift * 0.96 + 0.04) * (1 - air * 0.43) + air * 0.43);
    if (e.interval > 1e-5 && bone.userData.previous) {
      const relative = p.clone().sub(local.clone().applyMatrix4(bone.userData.previous));
      relative.sub(m.root.position).add(e.previousOrigin).divideScalar(e.interval);
      // Cap the contribution of rapid IK corrections near the foot plant.
      v.add(relative.clampLength(0, h * 0.54));
    }
    const a = { p, v, local, prev: p.clone(), mass, w: 1 / mass, r: radius * ratio, name: bone.name };
    // The scout wears a belt pack and a wide pair of cable housings.
    if (e.id === "rider" && bone === bones.hips) a.r = 0.203;
    a.tip = false;
    nodes.push(a);
    if (trunk) core.push(a);
    if (radius > 0) sample(a, a, 0, a.r, mass);
    return a;
  }
  function sample(a, b, t, r, weight) {
    const wa = a.w * (1 - t),
      wb = b.w * t,
      effectiveMass = 1 / (wa * (1 - t) + wb * t);
    contacts.push({
      a,
      b,
      t,
      r,
      at: new V(),
      inverseMass: 1 / effectiveMass,
      wa: wa * effectiveMass,
      wb: wb * effectiveMass,
      weight: weight ?? effectiveMass,
      near: [],
    });
  }
  function segment(bone, a, b, r, reference) {
    const axis = b.p.clone().sub(a.p);
    links.push(link(a, b));
    if (r) sample(a, b, 0.5, r * ratio, (a.mass + b.mass) * 0.42);
    joints.push({
      bone,
      axis: axis.clone().normalize(),
      source: a,
      target: b,
      lower: /^(thigh|shin|foot)/.test(bone.name),
      bind: bone.getWorldQuaternion(new Quaternion()),
      parentFrame: reference ? joints.at(-1) : null,
      reference,
      local:
        reference &&
        axis.clone().normalize().applyQuaternion(bone.getWorldQuaternion(new Quaternion()).invert()),
    });
    b.release = axis;
    b.span = axis.length();
    return axis.length();
  }
  function brace(a, b, shortest, stiffness) {
    const row = link(a, b, shortest, Infinity, stiffness);
    const compression = shortest - a.p.distanceTo(b.p);
    // During a grab the elbow may be tight to the ribs. Transfer the
    // compression instead of opening that folded arm in one tick.
    if (compression > 0.008 * h && e.id !== "rider") {
      row.limit = shortest;
      row.compression = compression;
    }
    limits.push(row);
  }
  function hingeFrame(proximal, distal, end, sign) {
    const upper = joints.at(-1);
    upper.hinge = { end, sign, front: new V(0, 0, 1).applyQuaternion(proximal.align) };
    // Express the starting roll with the elbow or knee straightened.
    const direction = end.p.clone().sub(upper.target.p).normalize();
    return turn
      .setFromUnitVectors(direction, upper.axis)
      .premultiply(inverse.copy(upper.bind).invert())
      .multiply(upper.bind)
      .multiply(distal.quaternion)
      .clone();
  }
  const [S, P, R, W, B, N] = q.body;
  const [, A, , L, , Q, , G] = q.arm,
    [, K, , M, , C, , O] = q.leg;
  const hip = node(bones.hips, B * 0.7, 1, 0, 0, true);
  const waist = node(bones.spine, W * 0.72 + (q.belly || 0) * 0.35, 1, 0, 0, true);
  const chest = node(bones.chest, P * 0.73, 1.25, 0, 3, true);
  const neck = node(bones.neck, N, 0.44, 0, 0, true);
  const ape = e.id === "beast",
    upright = !e.low && e.id !== "rider";
  const head = node(
    bones.head,
    q.head * (ape ? 1.23 : upright ? 1.2 : 1.06),
    0.61,
    q.head * 0.57,
    q.head * (ape ? 0.32 : upright ? 0.03 : 0.06),
  );
  head.tip = true;
  segment(bones.neck, neck, head, 0);
  if (upright) {
    // A long skull can strike a second wall above the jaw. Extend the
    // neck axis past the lower head, allowing a little hair compression.
    // A negative fraction puts the contact beyond the first point and
    // lets the head turn under load without adding another joint.
    // Use its effective mass so that the faster-moving crown does
    // not hit with the weight of the entire head.
    const chinToCenter = q.head * 0.94;
    const extension = ((q.joints[0] - q.top) * 0.98 - chinToCenter) * ratio - head.r;
    if (extension > head.r * 0.1) {
      sample(head, neck, -extension / head.span, head.r);
      head.sweep = extension;
    }
  }
  brace(head, chest, head.p.distanceTo(chest.p) * 0.8, 0.76);
  const legs = [],
    arms = [];
  for (const side of m.sides) {
    const a = node(side.arm, A * 0.97, 0.61, 0, 0, true);
    const elbow = node(side.fore, L * 1.1, 0.27);
    const wrist = node(side.hand, G * 1.18, 0.17);
    // The quadruped bears on the broad pad inside its foreclaws. The
    // span from the wrist to the underside of this pad is 110 units.
    const palm = e.low
      ? node(side.hand, 49, 0.12, -61, 22)
      : node(side.hand, q.hand * 0.88, 0.12, -q.hand * 1.44, 0);
    const u = segment(side.arm, a, elbow, A * 0.93);
    const foreRest = hingeFrame(side.humerus, side.fore, wrist, 1);
    const v = segment(side.fore, elbow, wrist, Q * 0.93, foreRest);
    joints.at(-1).rest = side.humerus.align.clone().multiply(side.radius.undo);
    const w = segment(side.hand, wrist, palm, 0, side.radius.align);
    const hand = joints.at(-1);
    brace(a, wrist, (u + v) * 0.34, 0.73);
    // An angular stop expressed as the diagonal across the two links.
    // A fraction of their combined length allowed short hands to fold
    // more than 100 degrees on long forearms.
    brace(elbow, palm, sqrt(v * v + w * w + 2 * v * w * Math.cos(0.71)), 0.95);
    brace(elbow, chest, chest.r + elbow.r, 0.85);
    brace(elbow, waist, waist.r + elbow.r, 0.85);
    brace(wrist, waist, waist.r + wrist.r, 0.76);
    brace(wrist, hip, hip.r + wrist.r, 0.68);
    brace(palm, head, head.r + palm.r, 0.72);
    const leg = node(side.thigh, K * 0.94, 0.79, 0, 0, true);
    const knee = node(side.shin, M * 1.09, 0.57);
    const ankle = node(side.foot, O * 1.33, 0.33);
    const footLength = q.bottom - q.joints[10];
    const toe = side.toes
      ? node(side.foot, toePivot.sole - toePivot.drop, 0.19, -toePivot.drop, toePivot.forward)
      : node(side.foot, O * 1.21, 0.19, -max(footLength - O * 1.18, 0), O * 2.23);
    palm.tip = toe.tip = true;
    const l = segment(side.thigh, leg, knee, K * 0.96);
    const shinRest = hingeFrame(side.femur, side.shin, ankle, -1);
    const k = segment(side.shin, knee, ankle, C, shinRest);
    joints.at(-1).rest = side.femur.align.clone().multiply(side.tibia.undo);
    const f = segment(side.foot, ankle, toe, 0, side.foot.quaternion.clone());
    const foot = joints.at(-1);
    const neutral = Math.atan2(foot.local.z, -foot.local.y);
    const start = knee.p.distanceTo(toe.p);
    const span = (angle) => sqrt(k * k + f * f + 2 * k * f * Math.cos(angle));
    brace(leg, ankle, min(leg.p.distanceTo(ankle.p) * 0.9, (l + k) * 0.67), 0.66);
    // The boot and shin have different proportions on each rig. Limit
    // the *angle* at the ankle using the real shin and toe lever lengths.
    const ankleLimit = link(
      knee,
      toe,
      min(start, span(neutral + 0.6)),
      max(start, span(max(0.3, neutral - 0.69))),
      0.35,
    );
    limits.push(ankleLimit);
    brace(knee, hip, hip.r + knee.r, 0.8);
    brace(knee, elbow, knee.r + elbow.r, 0.78);
    const forward = new V(side.s * 0.22, 0, 1).transformDirection(bones.hips.matrixWorld);
    legs.push({
      leg,
      knee,
      ankle,
      toe,
      foot,
      toes: side.toes,
      curl: side.toes?.rotation.x,
      ankleLimit,
      start,
      flex: span(neutral + 0.6),
      extend: span(max(0.3, neutral - 0.69)),
      direction: new V(0, 0, 1).applyQuaternion(side.tibia.align),
      facing: new V(),
      forward,
      side: side.s,
      lateral: new V(1, 0, -side.s * 0.22).transformDirection(bones.hips.matrixWorld),
      plane: forward.clone(),
      previousAxis: new V().subVectors(ankle.p, leg.p).normalize(),
    });
    // Transport an elbow pole from the exact release. At extension the
    // elbow itself gives no direction, so use the back of the upper arm.
    const along = wrist.p.clone().sub(a.p).normalize();
    const fold = elbow.p.clone().sub(a.p);
    if (fold.addScaledVector(along, -fold.dot(along)).length() < u * 0.06) {
      fold.set(0, 0, -1).applyQuaternion(side.humerus.align).transformDirection(side.arm.matrixWorld);
      fold.addScaledVector(along, -fold.dot(along));
    }
    arms.push({
      shoulder: a,
      elbow,
      wrist,
      palm,
      hand,
      side: side.s,
      plane: fold.normalize(),
      previousAxis: along,
    });
    brace(wrist, chest, (chest.r + wrist.r) * 0.96, 0.74);
    brace(palm, chest, (chest.r + palm.r) * 0.96, 0.74);
    brace(palm, waist, (waist.r + palm.r) * 0.92, 0.69);
    brace(palm, hip, (hip.r + palm.r) * 0.94, 0.72);
    brace(wrist, head, head.r + wrist.r, 0.71);
    brace(elbow, head, head.r + elbow.r, 0.78);
  }
  for (const name of ["knee", "ankle", "toe"]) {
    const a = legs[0][name],
      b = legs[1][name];
    brace(a, b, (a.r + b.r) * 1.04, 0.93);
  }
  for (const name of ["elbow", "wrist", "palm"]) {
    const a = arms[0][name],
      b = arms[1][name];
    brace(a, b, a.r + b.r, 0.86);
  }
  const body = {
    ...torso(e, hip, waist, chest, neck, arms, legs),
    e,
    nodes,
    core,
    contacts,
    links,
    limits,
    bones: joints,
    legs,
    arms,
    neck,
    head,
    hip,
    chest,
    waist,
    mass: titanMass(e),
    box: new Box3(),
    bounds: new Set(),
    hits: new Map(),
    sheared: false,
    slump: 0,
    history: new Map(),
    lastThud: -Infinity,
    nextScrape: 0.09,
    bearing: new Map(),
    supports: new Set(),
    version: -1,
    age: 0,
    solid: 1,
    settled: 0,
    braced: 0,
    sleep: 0,
    still: false,
  };
  reflex(body, impulse);
  return body;
}

// Find candidate walls once per tick and keep them through the solver passes.
// Include the full radius and a little spare room for constraint adjustments.
function prepare(g, body) {
  const { district } = g;
  const { nodes, contacts, bounds } = body;
  let x0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    z1 = -Infinity;
  for (const a of nodes) {
    const r = a.r + (a.sweep || 0) + 1;
    x0 = min(x0, a.p.x - r);
    x1 = max(x1, a.p.x + r);
    z0 = min(z0, a.p.z - r);
    z1 = max(z1, a.p.z + r);
  }
  if (body.e.id !== "rider" && !district.trunks) {
    crushMarket(g, body);
    brushTrees(g, body, x0, z0, x1, z1);
  }
  nearby(x0, z0, x1, z1, bounds, district);
  for (const c of contacts) {
    c.near.length = 0;
    if (!bounds.size) continue;
    point.lerpVectors(c.a.p, c.b.p, c.t);
    const margin = c.r + 0.72;
    for (const home of bounds) {
      const b = district.block(home);
      if (
        point.y > b.h + b.rise + margin ||
        abs(point.x - b.x) > b.w * 0.5 + margin ||
        abs(point.z - b.z) > b.d * 0.5 + margin
      )
        continue;
      c.near.push(home);
      // A walking pose can already be pressing into a wall. Unwind
      // that depth over several ticks, otherwise the first constraint
      // pass can wrench the shoulder around a stationary wrist.
      if (body.age === step && !b.fixture && body.e.id !== "rider") {
        delta.lerpVectors(c.a.prev, c.b.prev, c.t);
        const depth = houseContact(b, delta, c.r, normal);
        if (depth > 0.062) (c.initial ??= new Map()).set(home, depth);
      }
    }
  }
}

// A shoulder can land far from the hand which tried to catch the fall.
// Keep those two patches of street separate while sharing their thud.
const coreImpact = Symbol("trunk on street");
function record(body, c, b, n, depth) {
  if (body.e.id === "rider") return;
  if (!b?.fixture && body.age < 0.034) return;
  // Only the approach along the normal loads the surface. A scrape along
  // a wall at high speed should not blow the roof off.
  const speed = -delta.lerpVectors(c.a.v, c.b.v, c.t).dot(n);
  // A chimney can't take even a stationary Titan's weight. It shears off
  // before it can catch the body. Glancing blows elsewhere can still sound.
  if (speed < 1.65 && !b?.fixture) return;
  const energy = Math.max(b?.fixture ? 3 : 0, 0.5 * body.mass * c.weight * max(0, speed) ** 2);
  // A soft recovery step before the torso lands still supports the
  // ankle. Reserve the impact shake for a hard stomp or the body strike.
  if (!b && !body.landedAt && energy < 6 && speed < 4 && c.a.name.startsWith("foot")) return;
  const key = !b && n.y > 0.9 && c.a.offset ? coreImpact : b;
  if (energy < 2.5 || energy <= (body.hits.get(key)?.energy || 0)) return;
  const at = point.clone().addScaledVector(n, depth - c.r);
  // Only the normal component breaks a support. Preserve the
  // remaining momentum to carry the detached material along the slide.
  const drift = delta.clone().addScaledVector(n, speed).clampLength(0, 12);
  body.hits.set(key, { normal: n.clone(), point: at, energy, speed, drift, radius: c.r });
}

function resolve(body, c, b, n, depth) {
  if (depth <= 0) return;
  body.touching = true;
  if (!body.landedAt && c.a.offset && body.age > 0.12) body.landedAt = body.age;
  if (b) body.supports.add(b);
  record(body, c, b, n, depth);
  // Project the supported load onto the vertical. Ignore glancing wall
  // contacts. Keep the largest contact once per house per physics tick,
  // independent of the number of constraint iterations.
  const weight = body.mass * c.weight * n.y;
  if (
    weight > (b?.tower ? 5.2 : 3.7) &&
    b &&
    !b.pier &&
    !b.outer &&
    !b.platform &&
    !b.rubble &&
    !b.fixture &&
    !b.trunk
  ) {
    let support = body.bearing.get(b);
    if (!support) {
      support = { load: 0, strain: 0, at: new V(), normal: new V() };
      body.bearing.set(b, support);
    }
    if (weight > support.load) {
      support.load = weight;
      support.at.copy(point).addScaledVector(n, depth - c.r);
      support.normal.copy(n);
    }
  }
  const loaded = c.t > 0.36 ? c.b : c.a;
  loaded.lastTouch = body.age;
  if (n.y > 0.44) loaded.supportAt = body.age;
  loaded.stamp = Math.min(loaded.stamp, body.age);
  const speed = -delta.lerpVectors(c.a.v, c.b.v, c.t).dot(n);
  if (speed > loaded.impact) {
    loaded.impact = speed;
    loaded.normal.copy(n);
    loaded.peak = max(loaded.peak, speed);
  }
  // Resolve the slide separately from the blow. Only the normal impulse
  // can fracture a roof. A skid displaces loose debris once per patch,
  // regardless of the number of contact probes or solver iterations.
  if (
    loaded.traction &&
    !body.correcting &&
    n.y > 0.5 &&
    depth > 0.001 &&
    speed >= 0 &&
    body.age >= body.nextScrape &&
    body.e.id !== "rider"
  ) {
    const slip = delta.addScaledVector(n, speed).length();
    if (slip > (body.scrape?.speed ?? 4.6)) {
      const s = (body.scrape ??= { at: new V(), normal: new V(), drift: new V() });
      s.speed = slip;
      s.pad = loaded;
      s.home = b;
      s.radius = c.r;
      s.at.copy(point).addScaledVector(n, depth - c.r);
      s.normal.copy(n);
      s.drift.copy(delta).clampLength(0, 12);
    }
  }
  // Coulomb friction in displacement space. Never reverse a sliding
  // contact. Let the high downhill component overcome friction on a slope.
  tangent.lerpVectors(c.a.prev, c.b.prev, c.t).sub(point);
  tangent.addScaledVector(n, -tangent.dot(n));
  const skid = body.e.id === "rider" ? 1 - 0.24 * smooth((tangent.length() / step - 3) / 14) : 1;
  // Sliding fragments can't pin a collapsing body in a push-up. Small
  // rounded contacts lose purchase first. Maintain full normal support.
  const slide = 1 - body.slump * (loaded.tip ? 0.9 : 0.84);
  const friction = body.correcting
    ? 0
    : slide * depth * (b ? (n.y > 0.1 ? 0.72 : 0.59) : 0.92) * skid * (loaded.traction ?? 1);
  tangent.clampLength(0, friction);
  tangent.addScaledVector(n, depth);
  c.a.p.addScaledVector(tangent, c.wa);
  if (c.wb) c.b.p.addScaledVector(tangent, c.wb);
  point.add(tangent);
}
function collide(body, district) {
  for (const c of body.contacts) {
    point.lerpVectors(c.a.p, c.b.p, c.t);
    if (point.y < c.r) resolve(body, c, null, up, c.r - point.y);
    if (point.y < 49 + c.r && point.x * point.x + point.z * point.z > (175 - c.r) ** 2) {
      const depth = Math.hypot(point.x, point.z) + c.r - 175;
      normal.set(-point.x, 0, -point.z).normalize();
      resolve(body, c, null, normal, depth);
    }
    for (const home of c.near) {
      const depth = houseContact(district.block(home), point, c.r, normal) - compression(body, c, home);
      if (depth <= 0) continue;
      if (home.fixture && body.e.id !== "rider") record(body, c, home, normal, depth);
      else resolve(body, c, home, normal, depth);
    }
  }
}

function compression(body, c, home) {
  if (!c.initial || body.age > 0.059) return 0;
  return (c.initial.get(home) || 0) * (1 - smooth(body.age / 0.059));
}

function impacts(g, body) {
  for (const [surface, hit] of body.hits) {
    const home = surface === coreImpact ? null : surface;
    const last = body.history.get(surface);
    const { energy, normal, point, drift, radius } = hit;
    const same = last && body.age - last.at < 0.31;
    // One impulse, even if the same chest lands on several contact samples.
    // A follow-through from a heavier segment can still break the support.
    if (same && energy <= last.energy + 5) continue;
    const load = same ? energy - last.energy : energy;
    const stage = home ? g.district.hit(home, point, normal, load, hit.speed, hit.drift) : 0;
    if (stage >= 2) body.sheared = true;
    if (home?.fixture && !stage) continue;
    body.history.set(surface, { energy, at: body.age });
    if (same && !stage) continue;
    const sameThud = !home && body.age - body.lastThud < 0.31;
    if (!home && !sameThud) body.lastThud = body.age;
    // The initial spray already carries this contact's drift. Wait for
    // the hand to slide clear before emitting a separate trail.
    if (body.scrape?.home === home) {
      body.scrape = null;
      body.nextScrape = body.age + 0.09;
    }
    g.emit(sameThud ? "scuff" : "impact", point, min(1.6, max(0.32, sqrt(energy / 88))), body.e.id, {
      home,
      normal,
      stage,
      drift,
      radius,
    });
  }
  body.hits.clear();
  if (body.scrape) skidMark(g, body);
  // A heavy torso can settle gently on the next roof after its first
  // impact. Sustained overload fatigues that support. An ordinary limb,
  // or a hand brushing the wall for an instant, leaves it standing.
  for (const [home, s] of body.bearing) {
    const d = g.district.block(home);
    const load = s.load;
    s.load = 0;
    if (d.floors === 0 || (!load && s.strain <= step * 2)) {
      body.bearing.delete(home);
      continue;
    }
    if (!load) {
      s.strain -= step * 2;
      continue;
    }
    if (d.crush) continue;
    s.strain += step * Math.min(2.7, load / 4.2);
    body.sleep = 0;
    if (s.strain < 0.213) continue;
    s.strain = 0;
    const stage = g.district.hit(home, s.at, s.normal, Math.min(680, load * 57), Math.min(8, load));
    if (stage >= 2) body.sheared = true;
    if (stage)
      g.emit("impact", s.at.clone(), Math.min(1.4, load / 6), body.e.id, {
        home,
        normal: s.normal.clone(),
        stage,
      });
  }
}

// Candidate contacts for simultaneous falls. Each sample belongs either
// to a single joint or a point on a link. Split the normal impulse by
// inverse mass at that point. Both bodies receive the same impulse.
function preparePairs(g) {
  const pairs = g.fallPairs || (g.fallPairs = []);
  pairs.length = 0;
  const bodies = g.falls;
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    for (let j = 0; j < i; j++) {
      const b = bodies[j];
      if ((a.still && b.still) || !a.box.intersectsBox(b.box)) continue;
      const start = pairs.length;
      for (const ca of a.contacts) {
        for (const cb of b.contacts) {
          const r = ca.r + cb.r;
          if (ca.at.distanceToSquared(cb.at) > (r + 0.36) ** 2) continue;
          pairs.push({ a, b, ca, cb, r });
        }
      }
      if (pairs.length > start) crossing(g, a, b, pairs, start);
    }
  }
  return pairs;
}
function separate({ a, b, ca, cb, r }, settling = false) {
  point.lerpVectors(ca.a.p, ca.b.p, ca.t);
  delta.lerpVectors(cb.a.p, cb.b.p, cb.t);
  normal.subVectors(point, delta);
  const dd = normal.lengthSq();
  if (dd >= r * r || (settling && dd >= (r - 0.012) ** 2)) return false;
  const d = sqrt(dd);
  if (d < 1e-7) normal.set(1, 0, 0);
  else normal.divideScalar(d);
  const wa = a.still ? 0 : ca.inverseMass / a.mass;
  const wb = b.still ? 0 : cb.inverseMass / b.mass;
  if (!wa && !wb) return false;
  const penetration = min(r - d, 0.079);
  if (normal.y > 0.22) {
    a.touching = true;
    a.supports.add(b);
  }
  if (normal.y < -0.22) {
    b.touching = true;
    b.supports.add(a);
  }
  tangent.lerpVectors(ca.a.prev, ca.b.prev, ca.t).sub(point);
  relative.lerpVectors(cb.a.prev, cb.b.prev, cb.t).sub(delta);
  tangent.sub(relative);
  tangent.addScaledVector(normal, -tangent.dot(normal)).clampLength(0, settling ? 0 : 0.51 * penetration);
  tangent.addScaledVector(normal, penetration);
  const shareA = wa / (wa + wb),
    shareB = wb / (wa + wb);
  ca.a.p.addScaledVector(tangent, ca.wa * shareA);
  if (ca.wb) ca.b.p.addScaledVector(tangent, ca.wb * shareA);
  cb.a.p.addScaledVector(tangent, -cb.wa * shareB);
  if (cb.wb) cb.b.p.addScaledVector(tangent, -cb.wb * shareB);
  return true;
}
function contacts(body) {
  const { box } = body;
  box.makeEmpty();
  let radius = 0;
  for (const c of body.contacts) {
    c.at.lerpVectors(c.a.p, c.b.p, c.t);
    box.expandByPoint(c.at);
    radius = max(radius, c.r);
  }
  box.expandByScalar(radius + 0.41);
}
// Bias each knee toward the front of the pelvis. A little lateral play
// lets the thigh turn outwards, but the joint cannot fold sideways into
// the other leg. The three corrections have zero net displacement by mass.
const axis = new V(),
  pole = new V(),
  sideAxis = new V();
// Carry the bend plane through the step. Projecting a fixed forward
// vector onto the thigh loses its sign when the leg tucks up to the hip.
// Parallel transport keeps the old plane even at that singularity.
function transport({ plane, previousAxis }, origin, end) {
  axis.subVectors(end.p, origin.p).normalize();
  plane.applyQuaternion(turn.setFromUnitVectors(previousAxis, axis)).normalize();
  previousAxis.copy(axis);
}
function guideKnee(leg, rotation) {
  transport(leg, leg.leg, leg.ankle);
  const { plane, lateral } = leg;
  sideAxis.copy(lateral).applyQuaternion(rotation);
  pole.crossVectors(axis, sideAxis);
  if (pole.lengthSq() < 0.04) return;
  pole.normalize();
  const ang = Math.atan2(delta.crossVectors(plane, pole).dot(axis), plane.dot(pole));
  const amount = clamp(ang * 0.13, -0.032, 0.032);
  plane.applyAxisAngle(axis, amount);
}
function guideElbow(arm) {
  const { shoulder, elbow, wrist, plane } = arm;
  transport(arm, shoulder, wrist);
  pole.subVectors(elbow.p, shoulder.p);
  pole.addScaledVector(axis, -axis.dot(pole));
  // Shoulder rotation can follow a loading hand, but cannot reverse
  // the hinge when the elbow straightens against a roof edge.
  if (pole.lengthSq() < elbow.r * elbow.r * 0.09) return;
  const angle = Math.atan2(delta.crossVectors(plane, pole).dot(axis), plane.dot(pole));
  plane.applyAxisAngle(axis, clamp(angle * 0.18, -0.061, 0.061));
}
// Carry the shin's forward direction across a floor or edge impact.
// Use the last solved frame, even if the knee is almost straight.
function guideAnkle(leg, rotation, relax) {
  const { ankleLimit, start, flex, extend, foot, direction, facing } = leg;
  ankleLimit.min = flex + min(start - flex, 0) * (1 - relax);
  ankleLimit.max = extend + max(start - extend, 0) * (1 - relax);
  const shin = foot.parentFrame;
  facing.copy(direction).applyQuaternion(shin.bind).applyQuaternion(rotation);
}
function ankleHinge({ ankle, knee, toe, facing }, rate) {
  axis.subVectors(ankle.p, knee.p).normalize();
  sideAxis.crossVectors(facing, axis);
  if (sideAxis.lengthSq() < 0.04) return;
  sideAxis.normalize();
  pole.crossVectors(axis, sideAxis);
  delta.subVectors(toe.p, ankle.p);
  const x = delta.dot(sideAxis),
    z = delta.dot(pole);
  const theta = Math.atan2(x, z);
  if (Math.abs(theta) <= 0.42) return;
  const r = Math.hypot(x, z);
  const wish = theta + clamp(0.12 * (clamp(theta, -0.42, 0.42) - theta), -rate, rate);
  delta
    .copy(sideAxis)
    .multiplyScalar(r * Math.sin(wish) - x)
    .addScaledVector(pole, r * Math.cos(wish) - z);
  const inv = 1 / (toe.w + ankle.w);
  toe.p.addScaledVector(delta, inv * toe.w);
  ankle.p.addScaledVector(delta, -inv * ankle.w);
}
// Stop the short palm lever from whipping around on impact. Carry
// the last palm direction by the change in forearm direction, leaving
// ordinary flexion free. A hard hit can move the wrist and palm together.
const priorPalm = new V();
function wristInertia({ elbow, wrist, palm }, supported = false) {
  oldAxis.subVectors(wrist.prev, elbow.prev).normalize();
  newAxis.subVectors(wrist.p, elbow.p).normalize();
  priorPalm.subVectors(palm.prev, wrist.prev).applyQuaternion(turn.setFromUnitVectors(oldAxis, newAxis));
  delta.subVectors(palm.p, wrist.p);
  // Restrict angular travel only. The rigid link handles extension.
  const r = delta.length();
  if (!r) return;
  priorPalm.setLength(r);
  delta.sub(priorPalm);
  const soft = r * (supported ? 0.202 : 0.128);
  const speed = delta.lengthSq();
  if (speed <= soft * soft) return;
  // Once a palm bears against paving the wrist must yield instead of
  // trying to roll the hand through the ground on the final iteration.
  const free = supported && palm.impact >= wrist.impact ? 0.067 * palm.w : palm.w;
  delta.multiplyScalar((0.56 * (1 - soft / Math.sqrt(speed))) / (free + wrist.w));
  wrist.p.addScaledVector(delta, wrist.w);
  palm.p.addScaledVector(delta, -free);
  return true;
}

function hinge(base, mid, end, plane, arm = false) {
  const d = axis.subVectors(end.p, base.p).length();
  if (d < 1e-6) return;
  axis.divideScalar(d);
  pole.copy(plane);
  sideAxis.crossVectors(axis, pole);
  if (sideAxis.lengthSq() < 0.02) return;
  sideAxis.normalize();
  pole.crossVectors(sideAxis, axis);
  delta.subVectors(mid.p, base.p);
  const t = clamp(delta.dot(axis) / d, 0.1, 0.9);
  const bend = delta.dot(pole);
  const lat = delta.dot(sideAxis);
  const allowance = Math.max(0, bend) * (arm ? 0.41 : 0.63) + mid.r * (arm ? 0.15 : 0.28);
  const sideways = lat - clamp(lat, -allowance, allowance);
  const reversed = Math.min(0, bend + mid.r * 0.05);
  if (!sideways && !reversed) return;
  const w = mid.w + base.w * (1 - t) ** 2 + end.w * t * t;
  delta
    .copy(sideAxis)
    .multiplyScalar(sideways)
    .addScaledVector(pole, reversed)
    .multiplyScalar(0.1 / w)
    .clampLength(0, 0.009 / w);
  mid.p.addScaledVector(delta, -mid.w);
  base.p.addScaledVector(delta, base.w * (1 - t));
  end.p.addScaledVector(delta, end.w * t);
}

// A hand caught between a roof lip and the chest may need a few extra
// passes. Let it slide tangent to the surface instead of stretching it.
// These only repair the rigid links, without another motor or friction kick.
function repair(body, district) {
  for (let pass = 0; pass < 16; pass++) {
    let strained = false;
    for (const arm of body.arms) {
      // Contact can outlast the downward velocity by a tick. On that
      // first rebound the palm is still loaded while the forearm falls.
      const loaded = arm.palm.lastTouch === body.age || arm.palm.impact || arm.wrist.impact;
      if (loaded && wristInertia(arm, true)) strained = true;
    }
    for (const l of body.links) {
      const ratio = l.a.p.distanceToSquared(l.b.p) / (l.max * l.max);
      if (ratio < 0.957 || ratio > 1.043) {
        strained = true;
        break;
      }
    }
    // Restoring the chest shape can push a heavy shoulder or the neck
    // back into the ground even when all the link lengths are correct.
    if (!strained) {
      for (const c of body.contacts) {
        if (!c.a.offset) continue;
        point.lerpVectors(c.a.p, c.b.p, c.t);
        const tolerance = Math.min(0.016, c.r * 0.04);
        if (
          point.y < c.r - tolerance ||
          c.near.some(
            (home) =>
              !home.fixture &&
              houseContact(district.block(home), point, c.r, normal) > tolerance + compression(body, c, home),
          )
        ) {
          strained = true;
          break;
        }
      }
    }
    if (!strained) break;
    body.correcting = true;
    for (let j = body.links.length - 1; j >= 0; j--) constrain(body.links[j]);
    for (const row of body.links) constrain(row);
    collide(body, district);
    fitTorso(body);
  }
  body.correcting = false;
}
function solve(g) {
  let count = 8;
  for (const body of g.falls) {
    body.age += step;
    // A planted hind paw can start outside the unweighted ankle cone.
    // Let the foot unload before drawing its toes back into line.
    const unload = body.e.low ? smooth(body.age / (0.095 * body.tempo)) : 1;
    body.turnRate = (0.015 * unload) / body.tempo;
    body.e.dead = body.temporary ? 0 : body.age - (body.finishedAt || 0);
    body.solid = 1 - smooth((body.e.dead - fadeAt) / (clearAt - fadeAt));
    body.settled = body.still ? 1 : body.landedAt ? smooth((body.age - body.landedAt - 0.14) / 0.37) : 0;
    // Once a load-bearing section has given way, release the bracing
    // response as the hips go over the chest. A seated, leaning body or
    // a Titan still holding itself upright keeps its footing.
    const over = (body.hip.p.y - body.chest.p.y + body.e.h * 0.05) / (0.09 * body.e.h);
    body.slump = body.sheared ? smooth(over) * body.settled : 0;
    if (body.age < 0.026) count = 16;
    if (body.still) {
      for (const b of body.supports) if (b.e && (!b.e.fall || !b.still)) body.still = false;
    }
    predict(g, body);
    if (!body.still) contacts(body);
  }
  const people = standingContacts(g);
  const pairs = g.falls.length > 1 ? preparePairs(g) : null;
  for (let i = 0; i < count; i++) {
    if (pairs) for (const pair of pairs) separate(pair);
    for (const person of people) deflect(person, g.district, step);
    for (const body of g.falls) {
      if (body.still) continue;
      limitHips(body);
      for (const l of body.legs) {
        if (!body.e.low) hinge(l.leg, l.knee, l.ankle, l.plane);
        ankleHinge(l, body.turnRate);
      }
      for (const a of body.arms) {
        hinge(a.shoulder, a.elbow, a.wrist, a.plane, true);
        wristInertia(a);
      }
      for (const row of body.limits) constrain(row);
      for (const row of body.links) constrain(row);
      collide(body, g.district);
      fitTorso(body);
    }
  }
  for (const s of people) {
    if (s.strongest) shareCollision(g, s);
    s.pairs.length = 0;
  }
  people.length = 0;
  // A rigid shoulder or an ankle under load can press back into a
  // neighbour on the last pass. Clear residual overlap without adding
  // another friction impulse or firing the joint motors a second time.
  if (pairs?.length) {
    for (let pass = 0; pass < 12; pass++) {
      let overlap = false;
      for (const pair of pairs) if (separate(pair, true)) overlap = true;
      if (!overlap) break;
      for (const body of g.falls) {
        if (body.still) continue;
        body.correcting = true;
        for (const row of body.links) constrain(row);
        collide(body, g.district);
        fitTorso(body);
        body.correcting = false;
      }
    }
  }
  for (const body of g.falls)
    if (!body.still) {
      repair(body, g.district);
      impacts(g, body);
      finish(body);
      carryFrames(body);
      loadPads(body, step, g.district);
      contacts(body);
    }
}

function predict(g, body) {
  const { nodes } = body;
  const { district } = g;
  if (body.still && body.version === district.version && !district.collapsing.size) return;
  body.version = district.version;
  if (body.still) body.sleep = 0;
  body.still = false;
  body.touching = false;
  body.supports.clear();
  for (const a of nodes) {
    a.prev.copy(a.p);
    a.v.y -= gravity * step;
    a.p.addScaledVector(a.v, step);
  }
  prepare(g, body);
  if (body.age < 0.17) {
    for (const row of body.limits)
      if (row.compression)
        row.min = row.limit - row.compression * (1 - smooth(body.age / (0.089 * body.tempo)));
  }
  for (const leg of body.legs) {
    guideKnee(leg, body.pelvis.rotation);
    guideAnkle(leg, body.pelvis.rotation, smooth(body.age / (body.tempo * 0.3)));
  }
  for (const arm of body.arms) guideElbow(arm);
  react(g, body, step);
  for (const a of nodes) a.impact = 0;
}
function finish(body) {
  const { nodes, age } = body;
  let movement = 0;
  // When a brace slides off a broken wall, planted toes can still
  // support the lower leg. The free trunk must keep falling under gravity.
  let release = body.slump * 0.9;
  if (body.sheared && body.settled && body.touching && !body.supports.size) {
    let support = max(body.head.lastTouch, body.landedAt);
    for (const n of body.core) support = max(support, n.lastTouch);
    for (const a of body.arms) support = max(support, a.elbow.lastTouch, a.wrist.lastTouch, a.palm.lastTouch);
    release = max(
      release,
      0.98 *
        smooth((age - support - 0.21) / 0.14) *
        smooth((body.chest.p.y - body.hip.p.y) / (0.11 * body.e.h)) *
        body.settled,
    );
  }
  const k = body.landedAt && body.touching ? smooth((age - body.landedAt - 0.09) / 0.57) : 0;
  for (const a of nodes) {
    // Unwind any initial overlap from an animated strike without turning
    // that correction into a launch velocity.
    delta.subVectors(a.p, a.prev).multiplyScalar(1 / step);
    if (age < 0.045 && (body.e.id !== "rider" || !a.impact)) delta.sub(a.v).clampLength(0, 1.6).add(a.v);
    // Ease out the correction while the leg leaves a pinned shoulder.
    // Opening it in one tick gave the whole arm the boot's exit speed.
    else if (body.pinned && age < 0.12 && !a.impact && delta.lengthSq() > a.v.lengthSq()) {
      const release = smooth((age - 0.045) / 0.075);
      delta
        .sub(a.v)
        .clampLength(0, 1.6 / (1 - release))
        .add(a.v);
    }
    // A passing hand can catch a falling arm on several adjacent
    // capsules. Project all of them, but bound the acceleration from
    // that one catch until the elbow has cleared the hand.
    if (a.caught && age - a.caught < 3 * step && !a.impact && delta.lengthSq() > a.v.lengthSq())
      delta
        .sub(a.v)
        .clampLength(0, 1.1 * body.tempo)
        .add(a.v);
    // A partial rebound on hard contact. Only the approaching joint
    // bounces. A planted foot must not slow the other foot in midair.
    if (a.impact > 4.8 && age > 0.055) {
      const bounce = max(0, min(1.78, (a.impact - 3.6) * (a.offset ? 0.071 : 0.139)) - delta.dot(a.normal));
      delta.addScaledVector(a.normal, bounce);
    }
    // Soil and rubble can slow the contacting arm without arresting
    // the legs above it. Fade out that damping as each joint breaks free.
    const support = 1 - release * smooth((age - a.lastTouch - 0.01) / 0.08);
    const damping = 0.99965 - 0.046 * k * support;
    const grip = k * support * smooth(1 - delta.length() / (2 * body.tempo));
    a.v
      .copy(delta)
      .multiplyScalar(damping - 0.11 * grip)
      .clampLength(0, 54);
    movement += a.mass * a.v.lengthSq();
  }
  // A forward fall can finish on the forehead, forearm and a folded
  // knee without either shoulder ever reaching the paving. Wait for
  // sustained upward support and a slow trunk, not a glancing head hit.
  if (!body.landedAt && age > 0.12) {
    const since = age - 0.035;
    const braced =
      body.head.supportAt > since &&
      body.legs.some((leg) => leg.knee.supportAt > since) &&
      body.arms.some(
        (arm) => arm.palm.supportAt > since || arm.elbow.supportAt > since || arm.wrist.supportAt > since,
      ) &&
      Math.max(body.chest.v.lengthSq(), body.hip.v.lengthSq()) < (3.1 * body.tempo) ** 2;
    body.braced = braced ? body.braced + step : 0;
    if (body.braced > 0.1) body.landedAt = age;
  }
  const supported =
    body.supports.size > 0 ||
    body.core.some((a) => body.age - a.lastTouch < 0.08) ||
    body.head.lastTouch >= body.age - 0.08;
  body.sleep =
    body.touching && body.landedAt && supported && movement < 1.75 * body.tempo ** 2 ? body.sleep + step : 0;
  if (body.sleep > 0.23) {
    body.still = true;
    for (const a of nodes) a.v.set(0, 0, 0);
  }
}

export function startFall(g, e, impulse) {
  if (e.fall) {
    // A finish on a fallen Titan must not build a second body or erase
    // its existing contacts, momentum or support from a damaged roof.
    if (!e.hp && e.fall.temporary) {
      e.fall.temporary = false;
      e.fall.finishedAt = e.fall.age;
    }
    return e.fall;
  }
  const body = rigBody(e, impulse);
  // The joints hand their current motion to the body above. Standing
  // up later must not replay a punch or a loaded elbow from this pose.
  e.pressure = null;
  e.pose.blows = null;
  e.pose.impacts = null;
  if (e.id === "beast") body.grasp = { wind: e.wind, smash: e.smash, show: e.pose.show };
  e.fall = body;
  e.wind = e.smash = e.hit = 0;
  contacts(body);
  g.falls.push(body);
  return body;
}
// Only the results screen or a supply stop can interrupt a falling body.
// Chain attacks and target changes carry on without waiting for it.
export function pendingLanding(g) {
  return g.falls.some(
    (b) =>
      !b.still &&
      // The timeout is for a body that never finds support. A late
      // contact still needs the full weight transfer before results.
      (b.landedAt ? b.age - b.landedAt < 0.38 : b.age < Math.min(4.63, 3.26 * Math.sqrt(b.e.h / 18))),
  );
}
export const fadeAt = 5.15,
  clearAt = 6.45;
export function advanceFalls(g, dt, keep = false) {
  if (!g.falls.length && !movingTrees(g.district) && !g.district.loose.length && !g.district.collapsing.size)
    return;
  // Fixed ticks are shared across bodies. Neither display refresh nor
  // the length of the hit-stop changes the elasticity of a joint.
  g.fallTime = (g.fallTime || 0) + dt;
  if (g.fallTime < step - 1e-10) return;
  while (g.fallTime >= step - 1e-10) {
    g.fallTime -= step;
    if (g.district.collapsing.size) g.district.settle(step, g, spillMarket);
    if (g.falls.length) solve(g);
    if (movingTrees(g.district)) dropTrees(g.district, step, g);
    if (g.district.loose.length) dropMarket(g.district, step, g);
  }
  for (let i = g.falls.length - 1; i >= 0; i--) {
    const body = g.falls[i];
    if (body.temporary) pose(body);
    if ((body.temporary && standUp(g, body)) || (!keep && body.e.dead >= clearAt)) {
      g.falls.splice(i, 1);
      body.e.fall = null;
      if (g.fallPairs) g.fallPairs.length = 0;
    } else if (!body.temporary) pose(body);
  }
}
