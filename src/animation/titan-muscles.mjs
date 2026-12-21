import { Quaternion } from "three";
import { V, smooth } from "../shared.mjs";
import { flightAngle } from "./titan-gait.mjs";

const axis = new V(),
  roll = new Quaternion(),
  lift = new Quaternion();

// Swing and axial rotation have different ranges. A thigh can turn
// through half a revolution on a high kick. Halving its quaternion
// would reverse the entire hip halfway through that turn.
function rotateHip({ s, thigh, femur, hipFold }, radius, highKick) {
  const from = femur.axis;
  const q = thigh.quaternion;
  axis.copy(from).applyQuaternion(q);
  const raised = smooth((axis.y - from.y) / 1.87);
  // As the thigh closes on the abdomen, the fold slides towards
  // the advancing leg. Keep the back of the hip on the pelvis.
  hipFold.position.copy(hipFold.userData.rest);
  hipFold.position.x += radius * 0.29 * s * Math.max(0, s * (axis.x - from.x));
  hipFold.position.z += radius * 0.38 * Math.max(0, axis.z - from.z);
  // A high roundhouse closes the hip far beyond a running stride.
  // Slide the crease along the thigh and lift it perpendicular to
  // the femur (axis * cos - from). The inner seam stays on the
  // pelvis and the muscle bellies keep their existing scale.
  const cosine = from.dot(axis);
  const fold = highKick ? smooth((0.91 - cosine) / 0.84) * smooth((cosine + 0.86) / 0.37) : 0;
  if (fold) {
    const travel = radius * fold;
    const slide = 1.06 + 0.46 * Math.max(0, -cosine);
    hipFold.position.addScaledVector(from, -1.49 * travel);
    hipFold.position.addScaledVector(axis, (slide + 1.49 * cosine) * travel);
    lift.setFromUnitVectors(from, axis);
  }
  axis.lerp(from, 0.54);
  axis.x += s * 0.165 * raised;
  axis.z += 0.126 * raised;
  hipFold.quaternion.setFromUnitVectors(from, axis.normalize());
  if (fold) hipFold.quaternion.slerp(lift, 0.52 * fold);
  const twist = q.x * from.x + q.y * from.y + q.z * from.z;
  const spin = (q.w * twist) / (0.19 + 0.85 * q.w * q.w + 0.318 * twist * twist);
  hipFold.quaternion.multiply(roll.setFromAxisAngle(from, spin));
}

// Time the response from the same simulation phase as hands and feet.
// A hard stop blends out the exact previous effort instead of flashing
// both forearms off on the frame the player interrupts a strike.
function effort(out, id, p, weight = 1) {
  const { wind = 0, smash = 0, punch = 0, block = 0, cover = 0, swat = 0 } = p;
  const strike = smooth(punch / 0.26) * (1 - smooth((punch - 0.56) / 0.4));
  const brace = smooth((wind - 0.3) / 0.55) * (1 - smooth((smash - 0.53) / 0.39));
  const attack = id === "attack",
    female = id === "female";
  const heat =
    id === "colossal" ? smooth((wind - 0.54) / 0.69 + smash * 1.24) * (1 - smooth((smash - 0.49) / 0.48)) : 0;
  const shin = female ? Math.max(brace, p.kick && p.link !== 2 ? strike : 0) : 0;
  const power = Math.max(shin, heat);
  const action = Math.max(strike, brace, cover, block);
  const exertion = Math.max(action, (p.run || 0) * 0.71);
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    const guard = p.guardSide === side ? Math.max(cover, swat) : 0;
    const fist = !p.kick && (p.link === 2 ? -1 : 1) === side ? strike : 0;
    const a = p.intercept;
    const cross = a?.side === side ? Math.max(a.load, a.drive, a.follow) : 0;
    const amount = Math.max(fist, guard, block, cross, attack && i ? brace : 0);
    out.setComponent(i, out.getComponent(i) * (1 - weight) + amount * weight);
  }
  out.z += (power - out.z) * weight;
  out.w += (exertion - out.w) * weight;
  return Math.max(action, p.intercept?.load || 0, p.intercept?.drive || 0);
}

// Knee extensor moment peaks early in stance (~14% of a stride after
// touchdown). The knee folds furthest in swing, when the foot is unloaded.
function thighLoad(m, p, side, action) {
  const { phase = 0, walk = 0, run = 0, steps, balance } = p;
  const contact = (side.s * Math.PI) / 2 + flightAngle(p);
  const support = smooth((Math.cos(phase - contact - 0.84) - 0.29) / 0.71);
  const stride = walk * (0.42 + 0.58 * run) * support;
  const catchLoad = (balance?.load || 0) * (1 - walk + walk * support);
  let load = Math.max(stride, catchLoad);
  if (action) {
    // The hips shift across a punch. A turning heel can still support
    // a kick, but the raised foot cannot. Read the solved ball of the foot.
    const { foot, ball, thigh } = side;
    const ground = steps?.[foot.name]?.stone?.height || 0;
    const pad = axis.copy(ball.position).applyMatrix4(foot.matrixWorld).y;
    const gap = (pad - ground) / m.root.scale.y - ball.userData.ref.y;
    const pressure = smooth(0.5 + (0.5 * m.bones.hips.position.x) / thigh.position.x);
    const planted = 1 - smooth((gap - 0.01) / 0.063);
    load = load * (1 - action) + action * planted * (0.26 + 0.74 * pressure);
  }
  return Math.min(1, load);
}

// Use solved bones, including interrupted attacks and landing poses. Only
// the detailed mesh has these extra joints. No history is needed for seeks.
export function flexTitan(m, t, p, fall) {
  const { id, scale, profile } = m;
  const size = scale * profile.body[1];
  const plated = id === "armored";
  const giant = id === "colossal";
  const alive = fall
    ? 1 - smooth(fall.age / (0.55 * fall.tempo))
    : p.rise
      ? smooth(p.rise.age / p.rise.duration)
      : 1;
  let action = 0;
  if (m.skinLoad) {
    const load = m.skinLoad.value;
    action = effort(load, id, p);
    if (p.release?.gesture) {
      const weight = 1 - smooth(p.release.age / p.release.duration);
      action += (effort(load, id, p.release.gesture, weight) - action) * weight;
    }
    load.multiplyScalar(alive);
  }
  const speed = giant ? 1 : id === "beast" ? 1.31 : 1.82;
  const breath = Math.sin(t * speed + 0.3) * (0.32 + 0.29 * (p.run || 0));
  const wind = p.wind || 0,
    smash = p.smash || 0;
  const intake = smooth((wind - 0.42) / 0.58) * (1 - smooth((smash - 0.1) / 0.29));
  const collapse = smooth((smash - 0.24) / 0.2) * (1 - smooth((smash - 0.54) / 0.42));
  const expand = alive * (breath + (giant ? 1.86 : 0.71) * intake - 0.49 * collapse);
  const mobility = plated ? 0.64 : 1;
  for (const side of m.sides) {
    const { s, humerus, arm, scapula, pectoral, femur, tibia, shin, quad } = side;
    axis.copy(humerus.axis).applyQuaternion(arm.quaternion);
    const reach = axis.z - humerus.axis.z;
    const lift = smooth((axis.y - humerus.axis.y) / 1.65);
    // The blade wraps laterally around the ribs on protraction. Its
    // medial border stands out as the elbow comes back in the windup.
    scapula.position.copy(scapula.userData.rest);
    scapula.position.x += s * size * mobility * (0.119 * reach + 0.034 * lift);
    scapula.position.y += size * (0.144 * lift + 0.029 * expand);
    scapula.position.z += size * mobility * (0.069 * reach - 0.038 * expand);
    scapula.rotation.set(-0.106 * lift, -s * 0.173 * reach, s * 0.191 * lift);
    pectoral.position.copy(pectoral.userData.rest);
    pectoral.position.x += s * size * (0.024 * expand - 0.04 * reach);
    pectoral.position.y += size * (0.108 * lift + 0.042 * expand);
    pectoral.position.z += size * (0.068 * reach + 0.049 * expand);
    pectoral.rotation.set(-0.056 * lift, -s * 0.082 * reach, s * 0.08 * lift);
    // Rigid plates glide with the thigh without squashing into the joint.
    rotateHip(side, profile.leg[1] * scale, id === "female");
    axis.copy(tibia.axis).applyQuaternion(shin.quaternion);
    const flex = smooth((1 - axis.dot(femur.axis)) / 1.46);
    // A kneecap riding on the bisector preserves the front of a
    // folded knee without inheriting the lower leg's axial twist.
    axis.add(tibia.axis).normalize();
    side.patella.quaternion.setFromUnitVectors(tibia.axis, axis);
    if (side.hamstring) {
      // Knee flexion shortens the hamstrings. A forward thigh pulls
      // them long again as the shin unfolds ahead of touchdown.
      axis.copy(femur.axis).applyQuaternion(side.thigh.quaternion);
      const forward = axis.z - femur.axis.z;
      const shortening = (flex - 0.73 * forward) * mobility * alive;
      const width = 1 + 0.047 * shortening;
      const muscle = side.hamstring;
      muscle.position.copy(muscle.userData.rest);
      muscle.position.z -= profile.leg[1] * scale * 0.038 * shortening;
      if (!plated) muscle.scale.set(width, 1 / (width * width), width);
    }
    // The vasti lie against the femur. Keep their center fixed and trade
    // length for girth at constant volume. A folded knee lengthens them.
    if (!plated) {
      const width = 1 + alive * (0.014 * thighLoad(m, p, side, action) - 0.012 * flex);
      quad.scale.set(width, 1 / (width * width), width);
    }
  }
}
