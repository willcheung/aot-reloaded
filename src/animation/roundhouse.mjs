import { Quaternion } from "three";
import { V, clamp, lerp, pi, smooth } from "../shared.mjs";
import { curve, motionTrack } from "./tracks.mjs";
import { turnLeg } from "./limbs.mjs";

// In Hunt the hand on the kicking side sweeps back for balance on a
// high kick. Its path depends on the original mark, even after a miss.
export function highKickSwing(m, p) {
  if (p.link !== undefined || !p.contact) return 0;
  const height = (p.contact.y - m.root.position.y) / (1.8 * m.root.scale.y);
  return smooth((height - 0.77) / 0.15);
}

// Negative time is the readable load. The strike crosses the mark at
// .38 of release. The ankle keeps travelling after the shin has hit.
const footwork = motionTrack({
  transfer: [
    [-0.24, 1],
    [0.07, 1],
    [0.44, 0.8],
    [0.69, 0.96],
    [0.84, 0.55],
    [1, 0],
  ],
  depth: [
    [-0.54, -0.042],
    [-0.26, -0.023],
    [0.07, 0.016],
    [0.36, 0.094],
    [0.52, 0.091],
    [0.77, 0.036],
    [1, 0],
  ],
  rise: [
    [-0.58, -0.066],
    [-0.29, -0.039],
    [0.11, -0.006],
    [0.36, 0.002],
    [0.59, -0.013],
    [0.82, -0.066],
    [1, 0],
  ],
  pelvis: [
    [-0.47, 0.34],
    [-0.21, 0.207],
    [0.02, -0.079],
    [0.27, -0.978],
    [0.424, -1.288],
    [0.512, -1.361],
    [0.705, -0.91],
    [0.92, 0.069],
    [1, 0],
  ],
  ribs: [
    [-0.38, 0.246],
    [-0.037, 0.078],
    [0.2, -0.237],
    [0.377, -0.681],
    [0.54, -0.975],
    [0.668, -0.879],
    [0.9, 0.041],
    [1, 0],
  ],
  lean: [
    [-1, 0],
    [-0.38, 0.18],
    [0, 0.4],
    [0.249, 0.934],
    [0.395, 1],
    [0.54, 0.81],
    [0.742, 0.33],
    [0.92, 0],
    [1, 0],
  ],
  load: [
    [-0.511, 1],
    [-0.243, 0.58],
    [0.14, 0],
    [0.62, 0.28],
    [0.811, 0.93],
    [1, 0],
  ],
});
const frame = {};
export const supportingTurn = curve([
  [-1, 0],
  [-0.46, 0],
  [-0.176, 0.18],
  [0.026, 0.58],
  [0.22, 1.56],
  [0.37, 1.994],
  [0.55, 2.052],
  [0.724, 1.4],
  [0.96, 0],
  [1, 0],
]);

// Turn the belt and the loaded foot towards an off-centre mark.
// The signed fraction stays continuous when a target crosses the
// belly or circles behind the fighter. A low sweep stays square.
export function kickTurn(m, contact, t) {
  if (!contact) return 0;
  const { position, rotation, scale } = m.root;
  const x = contact.x - position.x;
  const z = contact.z - position.z;
  const height = (contact.y - position.y) / (1.8 * scale.y);
  const side =
    (x * Math.cos(rotation.y) - z * Math.sin(rotation.y)) / Math.max(0.22 * scale.y, Math.hypot(x, z));
  const pivot = smooth((t + 0.22) / 0.55) * (1 - smooth((t - 0.49) / 0.34));
  return side * (0.91 - 0.162 * side) * smooth((height - 0.12) / 0.295) * pivot;
}

// Keep the pelvis over the support leg while the kicking hip comes
// forward. The upper back follows later. The chin stays on the mark.
export function roundhouseBody(m, t, height, distance, draw, contact) {
  const { hips, spine, chest, neck, head } = m.bones;
  // The shoulders remain turned toward the last mark through the
  // tell. Settle on the standing leg before the pelvis opens.
  // Stay tall over the chamber for head-height targets. Opening too
  // early drags the upper back sideways while the foot is still rising.
  const highMark = smooth((height - 0.82) / 0.141);
  const delay = 0.106 * highMark;
  const open = smooth((t + 0.195 - delay) / 0.288);
  if (open < 1) {
    const sit = smooth((t + 0.92) / 0.71) * (1 - open);
    const coil = smooth(t + 1) * (1 - open);
    const turn = draw * (1 - open);
    hips.position.x -= 0.076 * sit;
    hips.position.y -= 0.05 * coil + 0.044 * sit + 0.029 * turn;
    hips.rotation.y += 0.112 * coil + 0.16 * turn;
    // A steep high kick needs room between the ribs and the raised
    // thigh. Unfold out of the forward lean near the top of the
    // chamber. Keep reaching forward for a more distant target.
    const slope = (height - 0.57) / Math.max(0.1, distance);
    const lift = highMark * smooth((slope - 0.72) / 0.13) * smooth((t + 0.24) / 0.2);
    spine.rotation.x += 0.034 * coil + 0.136 * turn * (1 - lift);
    spine.rotation.y += 0.155 * coil;
    spine.rotation.z += 0.132 * sit;
    chest.rotation.x += 0.035 * coil;
    chest.rotation.y += 0.159 * coil + 0.17 * turn;
    neck.rotation.y -= 0.183 * turn;
    neck.rotation.z -= 0.115 * sit;
    head.rotation.x -= 0.103 * turn;
    head.rotation.y -= 0.28 * coil;
  }
  const { transfer, depth, rise, pelvis, ribs, lean, load } = footwork(t, frame);
  const high = smooth((height - 0.28) / 0.53);
  const sideBend = (0.22 + 0.24 * high) * lean;
  // When crowded, create room by sitting back over the pivot
  // before lifting. This keeps the bent knee out of the opposite hip.
  const range = Math.hypot(distance * 1.8 - 0.13, height * 1.8 - 1.03);
  const short = smooth((0.883 - range) / 0.425) * lean;
  hips.position.x -= open * (0.148 * transfer + 0.058 * short);
  hips.position.y += open * (rise - 0.029 * (1 - high) * lean);
  hips.position.z += open * (depth - 0.238 * short);
  hips.rotation.y += open * pelvis;
  hips.rotation.x += open * (0.091 * load + 0.095 * lean);
  hips.rotation.z += open * ((0.039 + 0.201 * high) * lean);
  spine.rotation.x += open * (0.099 * load + 0.068 * lean);
  spine.rotation.y += open * ((ribs - pelvis) * 0.49);
  spine.rotation.z += open * (0.58 * sideBend);
  chest.rotation.x += open * (0.113 * load - 0.092 * lean);
  chest.rotation.y += open * ((ribs - pelvis) * 0.51);
  chest.rotation.z += open * (0.42 * sideBend);
  neck.rotation.x -= open * (0.102 * load);
  neck.rotation.y -= open * (0.403 * ribs);
  neck.rotation.z -= open * (0.54 * sideBend);
  head.rotation.x += open * (0.18 * lean - 0.132 * load);
  head.rotation.y -= open * (0.52 * ribs);
  head.rotation.z -= open * (0.37 * sideBend);
  const yaw = kickTurn(m, contact, t);
  const reach = contact ? smooth((distance - 0.34) / 0.09) * (1 - smooth((Math.abs(yaw) - 0.14) / 0.2)) : 0;
  liftHip(m, t, height, distance, yaw, reach);
}

// Lift the striking hip around the supporting side. The shin solver
// still aims in root space, so this shares a high kick with the pelvis
// instead of folding the thigh into the ribs. Turn the plane of the
// tilt as the knee rolls out of the forward chamber.
const cant = new Quaternion(),
  tiltAxis = new V(),
  pivotHip = new V(),
  standingHip = new V();

function liftHip(m, t, height, distance, yaw, reach) {
  const chamber = smooth((t + 0.47) / 0.3) * (1 - smooth((t + 0.09) / 0.29));
  const extend = smooth((t + 0.11) / 0.43) * (1 - smooth((t - 0.49) / 0.35));
  const hold = smooth((t + 0.4) / 0.36) * (1 - smooth((t - 0.52) / 0.34));
  const top = smooth((height - 0.29) / 0.46);
  const close = smooth((0.53 - distance) / 0.29);
  const tilt = 0.185 * chamber + (0.328 + 0.347 * close) * top * extend + 0.166 * hold;
  if (!tilt) return;
  const { hips, spine, neck } = m.bones;
  const turn = smooth((t + 0.23) / 0.42) * (1 - smooth((t - 0.55) / 0.3));
  const angle = 0.625 - 0.277 * turn;
  tiltAxis.set(-Math.sin(angle), 0, Math.cos(angle));
  cant.setFromAxisAngle(tiltAxis, tilt);
  const support = m.sides[0].thigh.position;
  // Keep the upper body over the chamber for a long reach. On a
  // short or crossing kick, transfer the pivot to the standing hip as the heel
  // turns. That makes room for the bent knee beside the rib cage.
  const pivot = turn * (1 - reach);
  pivotHip
    .copy(support)
    .multiplyScalar(0.9 * pivot)
    .addScaledVector(spine.position, 1 - pivot);
  standingHip.copy(pivotHip).applyQuaternion(cant).sub(pivotHip).applyQuaternion(hips.quaternion);
  hips.position.sub(standingHip);
  hips.quaternion.multiply(cant);
  spine.quaternion.premultiply(cant.setFromAxisAngle(tiltAxis, -(1 - 0.22 * pivot) * tilt));
  neck.quaternion.premultiply(cant.setFromAxisAngle(tiltAxis, -0.09 * pivot * tilt));
  hips.position.z -= 0.093 * smooth((0.34 - distance) / 0.16) * top * extend;
  if (yaw) {
    // Circle around the braced hip. Create space to pass the shin
    // across the centreline without rolling the kneecap inwards.
    standingHip.copy(support).applyQuaternion(hips.quaternion);
    hips.quaternion.premultiply(cant.setFromAxisAngle(y, yaw));
    hips.position.add(standingHip);
    hips.position.sub(standingHip.copy(support).applyQuaternion(hips.quaternion));
    hips.position.z -= 0.145 * Math.min(0, yaw) ** 2;
    // Let the pelvis lead, leaving the guard on the original line.
    tiltAxis.copy(y).applyQuaternion(cant.copy(hips.quaternion).invert());
    spine.quaternion.premultiply(cant.setFromAxisAngle(tiltAxis, -0.61 * yaw));
  }
}

// Describe the femur and its hinge plane, rather than pulling an ankle
// through a straight line. At the chamber the heel folds behind the knee.
// Roll turns the patella towards the sweep. The shin opens last.
const sweep = motionTrack({
  take: [
    [-1, 0],
    [-0.555, 0],
    [-0.29, 0.806],
    [-0.086, 1],
    [0.658, 1],
    [0.718, 0.88],
    [0.805, 0.317],
    [0.914, 0],
    [1, 0],
  ],
  yaw: [
    [-1, 0.15],
    [-0.5, 0.19],
    [-0.31, 0.45],
    [-0.085, 0.682],
    [0.109, 0.791],
    [0.226, 0.598],
    [0.314, 0.274],
    [0.38, 0],
    [0.494, -0.456],
    [0.574, -0.528],
    [0.757, -0.067],
    [0.91, 0.185],
    [1, 0.15],
  ],
  lift: [
    [-1, -1.07],
    [-0.507, -0.78],
    [-0.279, -0.244],
    [-0.056, 0.066],
    [0.15, 0.14],
    [0.38, 0],
    [0.556, -0.04],
    [0.687, -0.08],
    [0.812, -0.327],
    [1, -1.2],
  ],
  roll: [
    [-1, 0],
    [-0.43, 0.085],
    [-0.146, 0.28],
    [0.086, 0.61],
    [0.282, 1.23],
    [0.38, 1.388],
    [0.534, 1.407],
    [0.699, 0.939],
    [0.817, 0.263],
    [1, 0],
  ],
  fold: [
    [-1, 0.81],
    [-0.45, 1.37],
    [-0.18, 1.921],
    [0.041, 2.014],
    [0.126, 1.932],
    [0.23, 1.712],
    [0.312, 0.935],
    [0.38, 0.245],
    [0.42, 0.23],
    [0.56, 1.104],
    [0.683, 1.846],
    [0.874, 1.214],
    [1, 0.75],
  ],
  aim: [
    [-1, 0],
    [-0.26, 0],
    [0.071, 0.28],
    [0.217, 0.679],
    [0.363, 1],
    [0.473, 1],
    [0.693, 0.216],
    [0.819, 0],
    [1, 0],
  ],
  reach: [
    [-1, 0],
    [0.063, 0],
    [0.191, 0.165],
    [0.292, 0.617],
    [0.38, 1],
    [0.438, 1],
    [0.672, 0],
    [1, 0],
  ],
  toes: [
    [-1, 0.09],
    [-0.38, 0.29],
    [-0.041, 0.558],
    [0.298, 0.855],
    [0.455, 0.904],
    [0.641, 0.604],
    [0.819, 0.284],
    [1, 0.043],
  ],
});
const strike = {};
const x = new V(1, 0, 0),
  y = new V(0, 1, 0),
  hip = new V(),
  line = new V();
const plane = new Quaternion(),
  turn = new Quaternion();

export function roundhouseLeg(m, p, t) {
  const side = m.sides[1];
  const a = sweep(t, strike);
  if (!a.take) return;
  const { root } = m;
  side.thigh.getWorldPosition(hip);
  root.worldToLocal(hip);
  if (p.contact) root.worldToLocal(line.copy(p.contact));
  else line.set(0.058, 1.514, 0.95);
  line.sub(hip);
  const azimuth = clamp(Math.atan2(line.x, Math.max(0.162, line.z)), -1.02, 1.09);
  const height = clamp(Math.atan2(line.y, Math.max(0.132, Math.hypot(line.x, line.z))), -1.32, 1.21);
  const upper = side.shin.position.length(),
    lower = side.foot.position.length();
  // Let a close mark shorten the radius of the swing and a distant
  // one open the knee almost fully. Keep the leg shy of either limit.
  const span = upper + lower;
  const gap = clamp(line.length() / span, 0.395, 0.994);
  // The mark is on the shin at inside range. Shorten the lever to
  // that point, leaving the full ankle and instep free to travel past.
  // On a low sweep the toe must clear the ground, so aim with the foot.
  const depth = (p.contactDepth || 0) / root.scale.y;
  const pad = smooth((height + 0.08) / 0.44) * Math.min(depth, 0.551 * lower, 0.94 * span * (1 - gap));
  const lever = lower - pad;
  const cos = ((gap * span) ** 2 - upper * upper - lever * lever) / (2 * upper * lever);
  const flex = Math.max(0.217, Math.acos(clamp(cos, -1, 1)));
  const correction = Math.atan2(lever * Math.sin(flex), upper + lever * Math.cos(flex));
  const compact = smooth((0.972 - (gap * span) / (upper + lever)) / 0.326);
  const low = smooth(-height / 0.42);
  // An ankle-height cut takes a tighter path under the raised knee.
  const cut = low * smooth((t - 0.058) / 0.172) * (1 - smooth((t - 0.23) / 0.15));
  // The lower target needs an earlier shin extension so the instep
  // passes under the knee before the sweep crosses the mark.
  const bend =
    a.fold +
    (flex - 0.245) * a.reach -
    0.26 * low * smooth((t - 0.125) / 0.132) * (1 - smooth((t - 0.285) / 0.095));
  const yaw = a.yaw + azimuth * a.aim + 0.204 * compact * a.reach * (1 - a.reach) - 0.353 * cut;
  const dip = smooth((t - 0.186) / 0.194) * (1 - smooth((t - 0.434) / 0.295));
  const lift = a.lift + height * lerp(a.aim, dip, low);
  const roll = a.roll - a.reach * compact * (0.97 + 0.21 * low);
  plane
    .setFromAxisAngle(y, yaw)
    .multiply(turn.setFromAxisAngle(x, -pi * 0.5 - lift))
    .multiply(turn.setFromAxisAngle(y, -roll))
    .multiply(turn.setFromAxisAngle(x, -correction * a.reach));
  turnLeg(root, side, plane, bend, a.toes, a.take, (p.swingFrames ??= {}));
}
