import { Matrix4, Quaternion } from "three";
import { V, smooth } from "../shared.mjs";

// The throwing hand hangs along -Y in bind space. Its palm faces -X and
// its thumb is on +Z. All grip dimensions are multiples of the hand size.
export const releasePhase = 0.38;
const center = new V(-2.55, -1.18, 0.09);
const radii = new V(2, 2.04, 2.03);
const down = new V(0, -1, 0);
const axis = new V(0.74, 0.48, -0.38).normalize();
const spin = new Quaternion();

export function stonePose(m, out, amount = 1) {
  const hand = m.sides[1].hand;
  hand.updateWorldMatrix(true, false);
  const unit = m.profile.hand * m.scale;
  out.position.copy(center).multiplyScalar(unit).applyMatrix4(hand.matrixWorld);
  out.quaternion.setFromRotationMatrix(basis.extractRotation(hand.matrixWorld));
  out.scale.copy(radii).multiplyScalar(unit * m.root.scale.y * amount);
  return out;
}
export function stoneFlight(launch, out, age) {
  out.quaternion.copy(launch.quaternion).multiply(spin.setFromAxisAngle(axis, age * 6.7));
  out.scale.copy(launch.scale);
}
export const stoneFrame = () => ({ position: new V(), quaternion: new Quaternion(), scale: new V() });

// Bind straight tubes, then fit the three phalanges to the stone. The
// intermediate joints sit farther from the center than the flattened pads.
// The thumb crosses the other side instead of curling with the fingers.
function finger(j) {
  const thumb = j === 4;
  const width = [0.324, 0.337, 0.316, 0.285, 0.39][j];
  const lateral = (1.5 - j) * 0.604;
  const pad = (angle, reach, spread) => {
    const z = lateral * spread;
    const r = Math.sqrt(reach * reach - z * z);
    return new V(r * Math.cos(angle), -r * Math.sin(angle), z).add(center);
  };
  const path = thumb
    ? [
        new V(-0.32, -0.48, 0.62),
        new V(-0.87, -0.42, 1.58),
        new V(-1.97, -0.32, 2.17),
        new V(-3.01, -0.42, 1.94),
      ]
    : [
        new V(-0.11 - 0.124 * lateral ** 2, -1.44 + 0.086 * lateral ** 2, 0.09 + lateral),
        pad([0.81, 0.854, 0.82, 0.74][j], 2.33, 1.17),
        pad([1.43, 1.49, 1.39, 1.28][j], 2.244, 1.27),
        pad([1.93, 2.085, 1.95, 1.69][j], 2.066, 1.14),
      ];
  const base = path[0];
  let length = 0;
  const joints = [];
  const parent = new Quaternion();
  for (let i = 0; i < 3; i++) {
    const delta = path[i + 1].clone().sub(path[i]);
    const size = delta.length();
    const world = new Quaternion().setFromUnitVectors(down, delta.normalize());
    const closed = parent.clone().invert().multiply(world);
    const rest = thumb
      ? [new V(-0.37, -0.67, 0.74), new V(-0.07, -1, 0), new V(-0.15, -1, 0)][i]
      : new V(-0.05 * (i + 1), -1, i === 0 ? lateral * 0.13 : 0);
    joints.push({
      offset: length,
      closed,
      open: new Quaternion().setFromUnitVectors(down, rest.normalize()),
    });
    parent.copy(world);
    length += size;
  }
  return { base, width, joints, length, thumb };
}
export const throwingDigits = Array.from({ length: 5 }, (_, j) => finger(j));

export function curlFingers(side, wind, smash, show) {
  for (const [j, digit] of side.fingers.entries()) {
    const { joints, thumb } = throwingDigits[j];
    const lag = thumb ? 0 : (3 - j) * 0.009;
    for (const [i, bone] of digit.links.entries()) {
      const grip = show
        ? 1
        : smooth((wind - lag - i * 0.02) / 0.17) *
          (1 - smooth((smash - releasePhase + 0.043 - lag + i * 0.014) / 0.093));
      bone.quaternion.copy(joints[i].open).slerp(joints[i].closed, grip);
    }
  }
}

const basis = new Matrix4();
function wristPose(normal, forward) {
  const y = new V(...forward).normalize().negate();
  const z = new V(...normal).negate().cross(y).normalize();
  const x = new V().crossVectors(y, z);
  return new Quaternion().setFromRotationMatrix(basis.makeBasis(x, y, z));
}
const cradle = wristPose([-0.88, 0.62, 0], [-0.16, 0.05, 1]).multiply(
  new Quaternion().setFromAxisAngle(down, 0.43),
);
const lift = wristPose([-0.94, 0.25, 0.24], [0.08, -0.92, 0.43]);
const carry = wristPose([-0.88, 0.49, 0.14], [0.03, 0.23, 1]);
const loaded = wristPose([-0.41, 0.12, 1], [-0.39, 0.87, -0.29]);
const flick = wristPose([0, -0.25, 1], [-0.84, -0.24, 0.55]);
const palm = new Quaternion(),
  armFrame = new Quaternion(),
  turn = new Quaternion();
const along = new V(),
  toward = new V();

// Roll the forearm around its long axis while keeping the elbow and wrist
// in place. The wrist only bends through the remaining part of the turn.
export function turnPalm(m, wind, smash, show, weight) {
  const { arm, fore, hand } = m.sides[1];
  if (show) palm.copy(cradle);
  else if (wind < 0.5) palm.copy(lift).slerp(carry, smooth(wind * 2));
  else
    palm
      .copy(carry)
      .slerp(loaded, smooth(wind * 2 - 1))
      .slerp(flick, smooth(smash / releasePhase))
      .slerp(lift, smooth((smash - 0.5) / 0.34));
  m.root.getWorldQuaternion(armFrame);
  palm.premultiply(armFrame);
  fore.getWorldQuaternion(armFrame);
  along.copy(hand.position).normalize().applyQuaternion(armFrame);
  toward.copy(hand.position).normalize().applyQuaternion(palm);
  turn.setFromUnitVectors(toward, along).multiply(palm);
  const roll = show ? 1 : smooth(wind / 0.23) * (1 - smooth((smash - 0.84) / 0.16));
  armFrame.slerp(turn, roll);
  arm.getWorldQuaternion(turn);
  fore.quaternion.copy(turn.invert()).multiply(armFrame);
  hand.quaternion.slerp(armFrame.invert().multiply(palm), weight * (show ? 0.87 : 0.74));
}

// Once the stone has gone, the palm follows the elbow back to the
// hanging position. Interpolating two world-facing palms through this
// part of the arc used to turn the radius through a full revolution.
export function recoverPalm({ fore, hand, humerus, radius }, smash) {
  const ease = smooth((smash - releasePhase) / 0.13) * (1 - smooth((smash - 0.83) / 0.14));
  if (!ease) return;
  const roll = -1.13 + 1.49 * smooth((smash - 0.6) / 0.36);
  armFrame.copy(humerus.undo).multiply(fore.quaternion).multiply(radius.align);
  const angle = 2 * Math.atan2(armFrame.y, armFrame.w);
  turn.setFromAxisAngle(radius.axis, angle - roll);
  fore.quaternion.slerp(armFrame.copy(fore.quaternion).multiply(turn), ease);
  hand.quaternion.slerp(radius.align, 0.67 * ease);
}
