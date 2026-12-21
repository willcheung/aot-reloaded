import { Quaternion } from "three";
import { V, smooth } from "../shared.mjs";

const axis = new V(),
  roll = new Quaternion();

// Swing and axial rotation have different ranges. A thigh can turn
// through half a revolution on a high kick. Halving its quaternion
// would reverse the entire hip halfway through that turn.
function rotateHip({ s, thigh, femur, hipFold }, radius) {
  const from = femur.axis;
  const q = thigh.quaternion;
  axis.copy(from).applyQuaternion(q);
  const raised = smooth((axis.y - from.y) / 1.87);
  // As the thigh closes on the abdomen, the fold slides towards
  // the advancing leg. Keep the back of the hip on the pelvis.
  hipFold.position.copy(hipFold.userData.rest);
  hipFold.position.x += radius * 0.29 * s * Math.max(0, s * (axis.x - from.x));
  hipFold.position.z += radius * 0.38 * Math.max(0, axis.z - from.z);
  axis.lerp(from, 0.54);
  axis.x += s * 0.165 * raised;
  axis.z += 0.126 * raised;
  hipFold.quaternion.setFromUnitVectors(from, axis.normalize());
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
  const exertion = Math.max(strike, brace, cover, block, (p.run || 0) * 0.71);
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
  if (m.skinLoad) {
    const load = m.skinLoad.value;
    effort(load, id, p);
    if (p.release?.gesture)
      effort(load, id, p.release.gesture, 1 - smooth(p.release.age / p.release.duration));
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
    rotateHip(side, profile.leg[1] * scale);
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
    const amount = flex * mobility;
    quad.position.copy(quad.userData.rest);
    quad.position.y += profile.leg[1] * scale * 0.12 * amount;
    quad.position.z += profile.leg[1] * scale * 0.09 * amount;
    if (!plated) quad.scale.set(1 + 0.071 * amount, 1 - 0.057 * amount, 1 + 0.052 * amount);
  }
}
