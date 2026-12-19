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
const fistArcs = [
  [0.956, 2.964, 4.669],
  [1.249, 2.818, 4.557],
  [1.224, 2.954, 4.584],
  [1.251, 2.981, 4.611],
];

// Shape the palm around the same ellipsoid that follows it in flight.
// Coordinates are in hand units, with +Y toward the forearm.
export function palmAgainstStone(x, y, z) {
  const dy = (y - center.y) / radii.y;
  const dz = (z - center.z) / radii.z;
  const surface = center.x + radii.x * Math.sqrt(Math.max(0, 1 - dy * dy - dz * dz));
  return 0.5 * (x + surface + Math.hypot(x - surface, 0.061));
}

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
  const curl = new Quaternion();
  for (let i = 0; i < 3; i++) {
    const delta = path[i + 1].clone().sub(path[i]);
    const size = delta.length();
    const world = new Quaternion().setFromUnitVectors(down, delta.normalize());
    const closed = parent.clone().invert().multiply(world);
    const rest = thumb
      ? [new V(-0.37, -0.67, 0.74), new V(-0.07, -1, 0), new V(-0.15, -1, 0)][i]
      : new V(-0.05 * (i + 1), -1, i === 0 ? lateral * 0.13 : 0);
    // Without a stone the fingertips can fold all the way into the
    // palm. Bring the thumb around the outside of the index finger.
    const direction = thumb
      ? new V(
          ...[
            [-0.534, 0.312, 0.755],
            [-1.555, -0.426, 0.068],
            [-0.525, -0.58, -0.739],
          ][i],
        ).normalize()
      : down.clone().applyAxisAngle(new V(0, 0, 1), -fistArcs[j][i]);
    const end = new Quaternion().setFromUnitVectors(down, direction);
    const fist = curl.clone().invert().multiply(end);
    curl.copy(end);
    joints.push({
      offset: length,
      closed,
      fist,
      open: new Quaternion().setFromUnitVectors(down, rest.normalize()),
    });
    parent.copy(world);
    length += size;
  }
  return { base, width, joints, length, thumb };
}
export const throwingDigits = Array.from({ length: 5 }, (_, j) => finger(j));

const padRotation = new Quaternion(),
  loosen = new Quaternion();
const slack = [0.863, 1.16, 0.92];
export function curlFingers(side, wind = 0, smash = 0, show = 0, weight = 1, punch = 0, relax = 0) {
  for (const [j, digit] of side.fingers.entries()) {
    const { joints, thumb } = throwingDigits[j];
    const lag = thumb ? 0 : (3 - j) * 0.009;
    const delay = thumb ? 0.087 : lag;
    const empty = smooth((punch - delay) / 0.226) * (1 - smooth((punch - 0.63 + delay) / 0.32));
    // A hanging hand curves in an arc from the index to the little
    // finger. Take this curl out before the pads touch the rock.
    const loose = relax * (thumb ? 0.301 : 0.175 + 0.062 * j);
    for (const [i, bone] of digit.links.entries()) {
      const grip = show
        ? 1
        : smooth((wind - 0.157 - lag * 0.52 - i * 0.01) / 0.069) *
          (1 - smooth((smash - releasePhase + 0.047 - lag + i * 0.014) / 0.093));
      padRotation.copy(joints[i].open).slerp(joints[i].closed, grip);
      // Open the web of the thumb before the wrist turns over.
      if (thumb && !i && !show && smash > 0.3 && smash < 0.51) {
        const release = smooth((smash - 0.3) / 0.06) * (1 - smooth((smash - 0.415) / 0.095));
        padRotation.premultiply(loosen.setFromAxisAngle(down, -0.27 * release));
      }
      const flex = empty + (1 - empty) * loose * (thumb ? 1 : slack[i]);
      if (flex) padRotation.slerp(joints[i].fist, flex * (1 - grip));
      bone.quaternion.slerp(padRotation, weight);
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
const bed = new V(0.191, 0, 0.142);
const beside = new V(0.272, 0, 0.015);
const behind = new V(0.075, 0, -0.169);
const across = new V(-0.057, 0, 0.212);
const beds = [bed, beside, behind, across, new V(-0.012, 0, -0.113), new V()];
const floor = new V();

// A selected stone stays on the paving as the pitcher turns or brakes.
// Leave room for both the rock and the closing palm. Searching around the
// planted foot avoids sliding the pickup straight through the shin.
export function findStone(m, district) {
  const { root } = m;
  const position = new V();
  const height = 1.8 * root.scale.y;
  const step = 0.02 * height;
  let chosen;
  for (const site of beds) {
    root.localToWorld(floor.copy(site).multiplyScalar(1.8));
    const ground = district?.surface?.(floor.x, floor.z, height * 0.07) ?? 0;
    if (ground > step) continue;
    root.localToWorld(position.set(site.x + 0.083, 0, site.z - 0.033).multiplyScalar(1.8));
    const wall = district?.surface?.(position.x, position.z, height * 0.087) ?? 0;
    // A palm can fit between two buildings while the wider forearm arc
    // still catches an eave. Check that arc before committing to a site.
    let outside = 0;
    if (site === bed || site === beside) {
      root.localToWorld(position.set(site.x + 0.164, 0, site.z - 0.077).multiplyScalar(1.8));
      outside = district?.surface?.(position.x, position.z, height * 0.068) ?? 0;
    }
    if (Math.max(wall, outside) > step) {
      chosen ??= site;
      continue;
    }
    chosen = site;
    break;
  }
  chosen ??= beds.at(-1);
  root.localToWorld(position.copy(chosen).multiplyScalar(1.8));
  position.y = district?.surface?.(position.x, position.z, 0) ?? 0;
  return {
    position,
    quaternion: root.quaternion.clone().multiply(lift),
    tucked: chosen.z < 0,
    cross: chosen === across,
    wide: chosen === beside,
  };
}

export function meetStone(root, source, target, weight) {
  if (!source || !weight) return;
  root.localToWorld(floor.copy(bed).multiplyScalar(1.8));
  target.addScaledVector(floor.sub(source.position), -weight);
  // A straight lift from behind the heel would take the stone through
  // the thigh. Round the hip from behind, or pass in front of the knee
  // when the other foot is closer to the stone.
  if (source.tucked || source.cross || source.wide) {
    const arc = 4 * weight * (1 - weight);
    if (source.tucked) floor.set(0.047, 0.102, -0.202);
    else if (source.wide) floor.set(0.047, 0.025, -0.084);
    else floor.set(0, 0, 0.052);
    target.addScaledVector(floor.applyQuaternion(root.quaternion), 1.8 * root.scale.y * arc);
  }
}

export function pickupStone(m, out, wind, source) {
  stonePose(m, out);
  if (wind >= 0.279) return out;
  const resting = source ?? findStone(m);
  floor.copy(resting.position);
  floor.y += out.scale.y * 0.89;
  out.position.lerp(floor, 1 - smooth((wind - 0.206) / 0.048));
  out.quaternion.slerp(resting.quaternion, 1 - smooth((wind - 0.211) / 0.063));
  return out;
}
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
  else if (wind < 0.5) palm.copy(lift).slerp(carry, smooth((wind - 0.265) / 0.235));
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
