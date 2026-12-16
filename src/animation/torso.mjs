// Two mass-weighted shape matching frames meet at the lumbar joint. The
// rotations below are changes from the actual release pose, not a bind pose.
import { Matrix3, Quaternion } from "three";
import { V, clamp } from "../shared.mjs";
const r = new V(),
  arm = new V(),
  spin = new V(),
  axis = new V(),
  gap = new V(),
  tau = new V();
const undo = new Quaternion(),
  turn = new Quaternion(),
  local = new Quaternion();
function center(frame) {
  const { nodes, mass, com } = frame;
  com.set(0, 0, 0);
  for (const a of nodes) com.addScaledVector(a.p, a.mass);
  return com.multiplyScalar(1 / mass);
}
function frame(nodes, pivot) {
  const f = {
    nodes,
    com: new V(),
    rotation: new Quaternion(),
    omega: new V(),
    reaction: new V(),
    mass: nodes.reduce((s, a) => s + a.mass, 0),
  };
  center(f);
  let xx = 0,
    yy = 0,
    zz = 0,
    xy = 0,
    yz = 0,
    zx = 0;
  for (const a of nodes) {
    // Each particle belongs to a single frame, including its entire mass.
    const off = a.p.clone().sub(f.com);
    const { x, y, z } = off,
      m = a.mass;
    xx += m * (y * y + z * z);
    yy += m * (z * z + x * x);
    zz += m * (x * x + y * y);
    xy -= m * x * y;
    yz -= m * y * z;
    zx -= m * z * x;
    a.offset = off;
  }
  f.pivot = pivot.clone().sub(f.com);
  f.moment = new Matrix3().set(xx, xy, zx, xy, yy, yz, zx, yz, zz).invert();
  return f;
}
export function torso(e, hip, waist, chest, neck, arms, legs) {
  const pelvis = frame([hip, waist, ...legs.map((l) => l.leg)], waist.p);
  const ribs = frame([chest, neck, ...arms.map((l) => l.shoulder)], waist.p);
  const basis = e.model.bones.hips.getWorldQuaternion(new Quaternion());
  return {
    pelvis,
    ribs,
    frames: [pelvis, ribs],
    basis,
    spine: e.model.bones.spine.quaternion.clone(),
    orientation: e.model.root.quaternion.clone(),
    offset: e.model.root.position.clone().sub(pelvis.com),
    flex: new V(),
    targetBend: new V(),
  };
}
export function resetSpine(body) {
  const { e, pelvis, ribs, basis, spine, offset, orientation } = body;
  const { root, bones } = e.model;
  root.position.copy(offset).applyQuaternion(pelvis.rotation).add(pelvis.com);
  root.quaternion.copy(pelvis.rotation).multiply(orientation);
  bones.spine.quaternion
    .copy(basis)
    .invert()
    .multiply(undo.copy(pelvis.rotation).invert())
    .multiply(ribs.rotation)
    .multiply(basis)
    .multiply(spine);
  root.updateMatrixWorld(true);
}
function angularResponse(f, impulse, out) {
  return out
    .copy(impulse)
    .applyQuaternion(undo.copy(f.rotation).invert())
    .applyMatrix3(f.moment)
    .applyQuaternion(f.rotation);
}
function roll(f, v, k) {
  const h = k * 0.5;
  turn.set(v.x * h, v.y * h, v.z * h, 1).normalize();
  f.rotation.premultiply(turn).normalize();
}
function fit(f) {
  center(f);
  undo.copy(f.rotation).invert();
  spin.set(0, 0, 0);
  for (const a of f.nodes) {
    r.subVectors(a.p, f.com).applyQuaternion(undo);
    spin.addScaledVector(arm.crossVectors(a.offset, r), a.mass);
  }
  spin.applyMatrix3(f.moment);
  turn.set(spin.x * 0.5, spin.y * 0.5, spin.z * 0.5, 1).normalize();
  f.rotation.multiply(turn).normalize();
}
function sync(f) {
  for (const a of f.nodes) a.p.copy(a.offset).applyQuaternion(f.rotation).add(f.com);
}
// A thigh may flex towards the chest much farther than it can extend
// behind the back or across the other leg. An elliptical swing cone follows
// the pelvis, even through an inverted landing. Transfer the reaction to
// the whole pelvic frame so a trapped foot can turn the body onto its side.
const thigh = new V(),
  gradient = new V(),
  torque = new V(),
  response = new V();
export function limitHips({ pelvis: p, basis, legs, e, age }) {
  if (e.low) return;
  // A knee can be tucked and the other leg extended with both joints
  // inside their separate limits. A soft shared limit keeps a trapped
  // foot from forcing the legs into a split. Apply equal and opposite
  // impulses at each knee/hip pair, tangent to the femur.
  const [a, b] = legs;
  const va = axis.subVectors(a.knee.p, a.leg.p);
  const vb = gap.subVectors(b.knee.p, b.leg.p);
  const la = va.length(),
    lb = vb.length();
  const cosine = clamp(va.normalize().dot(vb.normalize()), -1, 1);
  const maxAngle = e.id === "rider" ? 1.75 : 1.94;
  if (cosine < Math.cos(maxAngle)) {
    const k = Math.min(0.027, (Math.acos(cosine) - maxAngle) * 0.115) * Math.min(1, age * 8);
    const turnA = gradient
      .copy(vb)
      .addScaledVector(va, -cosine)
      .normalize()
      .multiplyScalar((k * la) / (a.knee.w + a.leg.w));
    const turnB = torque
      .copy(va)
      .addScaledVector(vb, -cosine)
      .normalize()
      .multiplyScalar((k * lb) / (b.knee.w + b.leg.w));
    a.knee.p.addScaledVector(turnA, a.knee.w);
    a.leg.p.addScaledVector(turnA, -a.leg.w);
    b.knee.p.addScaledVector(turnB, b.knee.w);
    b.leg.p.addScaledVector(turnB, -b.leg.w);
  }
  local.copy(p.rotation).multiply(basis);
  undo.copy(local).invert();
  for (const { leg, knee, side } of legs) {
    thigh.subVectors(knee.p, leg.p).applyQuaternion(undo);
    const radial = Math.hypot(thigh.x, thigh.z);
    if (radial < 1e-7) continue;
    const angle = Math.atan2(radial, -thigh.y);
    if (angle < 0.46) continue;
    const lateral = thigh.x / radial,
      forward = thigh.z / radial;
    const wx = 1 / (lateral * side > 0 ? 0.96 : 0.5) ** 2,
      wz = 1 / (forward > 0 ? 2.24 : 0.6) ** 2;
    const slope = Math.sqrt(lateral * lateral * wx + forward * forward * wz);
    if (angle * slope <= 1) continue;
    const lever = thigh.length();
    // Use the normal of the ellipse. A radial correction by itself can
    // push both legs against the chest in a seated pose and store energy.
    const azimuth = (((angle * lever) / radial) * lateral * forward * (wz - wx)) / slope;
    gradient.set(-thigh.y * lateral, radial, -thigh.y * forward).multiplyScalar(slope / lever);
    gradient.x -= azimuth * forward;
    gradient.z += azimuth * lateral;
    const length = gradient.length();
    gradient.multiplyScalar(1 / length).applyQuaternion(local);
    torque.crossVectors(arm.subVectors(knee.p, p.com), gradient);
    const w = knee.w + 1 / p.mass + torque.dot(angularResponse(p, torque, response));
    const lambda =
      (Math.min(e.id === "rider" ? 0.086 : 0.012, ((angle * slope - 1) / length) * 0.34) *
        Math.min(1, age * 11) *
        lever) /
      w;
    knee.p.addScaledVector(gradient, -knee.w * lambda);
    for (const a of p.nodes) {
      arm.subVectors(a.p, p.com);
      a.p
        .addScaledVector(gradient, lambda / p.mass)
        .addScaledVector(spin.crossVectors(response, arm), lambda);
    }
    undo.copy(local).invert();
  }
}
function angle(body) {
  const { pelvis: p, ribs: u, basis, flex } = body;
  local.copy(p.rotation).multiply(basis);
  const q = undo.copy(local).invert().multiply(u.rotation).multiply(basis);
  const s =
    Math.abs(q.w) > 0.9999 ? 2 : (2 * Math.acos(Math.min(1, Math.abs(q.w)))) / Math.sqrt(1 - q.w * q.w);
  flex.set(q.x, q.y, q.z).multiplyScalar(q.w < 0 ? -s : s);
}
// The hinge transmits an impulse at the waist, including its lever arm on
// both segments. An upper arm striking the eave can spin the hips past it.
const upper = new V(),
  lower = new V(),
  du = new V(),
  dp = new V();
export function fitTorso(body) {
  const { pelvis: p, ribs: u, flex } = body;
  fit(p);
  fit(u);
  lower.copy(p.pivot).applyQuaternion(p.rotation);
  upper.copy(u.pivot).applyQuaternion(u.rotation);
  gap.subVectors(u.com, p.com).add(upper).sub(lower);
  const length = gap.length();
  if (length > 1e-7) {
    axis.copy(gap).divideScalar(length);
    tau.crossVectors(lower, axis);
    let w = 1 / p.mass + 1 / u.mass + tau.dot(angularResponse(p, tau, dp));
    tau.crossVectors(upper, axis);
    w += tau.dot(angularResponse(u, tau, du));
    const dx = length / w;
    roll(p, dp, dx);
    roll(u, du, -dx);
  }
  angle(body);
  // A flexed spine has more forward than backward travel. Bound the whole
  // joint, so simultaneous bending and twisting cannot exceed the diagonal.
  const k = Math.hypot(flex.x / (flex.x < 0 ? 0.34 : 0.62), flex.y / 0.57, flex.z / 0.425);
  if (k > 1) {
    axis
      .copy(flex)
      .multiplyScalar(1 - 1 / k)
      .applyQuaternion(local);
    roll(p, axis, 0.55);
    roll(u, axis, -0.45);
  }
  // Close the residual gap exactly, preserving the system centre of mass.
  gap
    .subVectors(u.com, p.com)
    .add(upper.copy(u.pivot).applyQuaternion(u.rotation))
    .sub(lower.copy(p.pivot).applyQuaternion(p.rotation));
  p.com.addScaledVector(gap, u.mass / (u.mass + p.mass));
  u.com.addScaledVector(gap, -p.mass / (u.mass + p.mass));
  sync(p);
  sync(u);
}
export function measureSpin(body) {
  for (const f of body.frames) {
    f.reaction.set(0, 0, 0);
    spin.set(0, 0, 0);
    for (const a of f.nodes) {
      arm.copy(a.offset).applyQuaternion(f.rotation);
      spin.addScaledVector(r.crossVectors(arm, a.v), a.mass);
    }
    angularResponse(f, spin, f.omega);
  }
  angle(body);
}
// Internal torques return the opposite angular impulse to the parent.
// Use the inverse inertia *along* the current bend, rather than the same
// muscle strength for a small runner and a forty-six metre Colossal.
export function braceSpine(body, dt, tone) {
  const { pelvis: p, ribs: u, flex, targetBend } = body;
  const frequency = (5.9 + 6.3 * tone) / body.tempo;
  axis
    .subVectors(targetBend, flex)
    .applyQuaternion(local)
    .multiplyScalar(frequency * frequency * dt * dt)
    .addScaledVector(gap.subVectors(u.omega, p.omega), -1.35 * frequency * dt);
  const size = axis.length();
  if (size > 1e-9) {
    axis.divideScalar(size);
    const w = axis.dot(angularResponse(u, axis, du)) + axis.dot(angularResponse(p, axis, dp));
    const force = Math.min(size, 0.009) / w;
    u.reaction.addScaledVector(axis, force);
    p.reaction.addScaledVector(axis, -force);
  }
  for (const f of body.frames) {
    angularResponse(f, f.reaction, spin);
    for (const a of f.nodes) {
      arm.copy(a.offset).applyQuaternion(f.rotation);
      a.p.add(r.crossVectors(spin, arm));
    }
  }
}
