// Retraction and protection happen after the fast reflex has already
// moved the struck joint. Targets live on the moving head, ribs and arm.
// All sockets in this pass are on the same rig used by combat.
import { V, smooth } from "../shared.mjs";
import { reachArc } from "./limbs.mjs";

const aim = new V(),
  pole = new V(),
  other = new V();

export function protectiveSide(m, a) {
  // A weapon or a rock can occupy the left hand.
  return a.kind === "face" && (m.id === "war" || m.id === "beast") ? -1 : a.side;
}
function anchor(joint, x, y, z) {
  joint.updateWorldMatrix(true, false);
  aim.set(x, y, z).applyMatrix4(joint.matrixWorld);
}

function shield(m, limb, near, weight, arcs) {
  const { s } = limb,
    { root, bones, profile, scale } = m;
  const r = profile.head * scale,
    beast = m.id === "beast";
  if (near) {
    // Bring the heel of the palm up under the brow. Leave room for
    // fingers, facial relief, and the muzzle in front of the Beast.
    anchor(bones.head, s * 0.91 * r, 0.22 * r, r * (beast ? 2.49 : 1.75));
    pole.set(0.62 * s, -1, 0.43).applyQuaternion(root.quaternion);
    reachArc(root, limb, aim, pole, weight, arcs, { tilt: -0.24, roll: 0.77, clearance: 0.09 });
  } else {
    // The other fist starts lower and leaves the sightline first.
    anchor(bones.chest, s * 0.14, 0.034, profile.body[1] * scale + 0.158);
    pole.set(0.88 * s, -1, 0.19).applyQuaternion(root.quaternion);
    reachArc(root, limb, aim, pole, weight * 0.89, arcs, { tilt: -0.107, roll: 0.34 });
  }
}

function cradle(m, limb, near, weight, arcs) {
  const { s } = limb,
    { root, bones, profile, scale } = m;
  const beast = m.id === "beast";
  // The heaviest build recoils less, but still closes on the arm.
  if (m.id === "colossal") weight = smooth(weight);
  if (near) {
    anchor(
      bones.chest,
      (beast ? 0.13 : 0.066) * s,
      beast ? 0.18 : 0.074,
      profile.body[2] * scale + (beast ? 0.21 : 0.152),
    );
    pole.set(0.91 * s, -1.27, -0.25).applyQuaternion(root.quaternion);
    reachArc(root, limb, aim, pole, weight, arcs, { tilt: 0.24, roll: 0.35, clearance: 0.12 });
  } else {
    const hurt = m.sides[s > 0 ? 0 : 1];
    if (m.id === "war" && hurt.s > 0) {
      // The prop owns the wrist. The opposite palm protects the ribs.
      anchor(bones.chest, -0.101 * s, 0.033, profile.body[1] * scale + 0.078);
      pole.set(0.91 * s, -2.15, -2.02).applyQuaternion(root.quaternion);
      reachArc(root, limb, aim, pole, weight, arcs, { tilt: -0.64, roll: -0.25, clearance: 0.175 });
      return;
    }
    // Seat the injured wrist across the soft palm, thumb above the radius.
    // A longer reach across a narrow chest brings the elbow farther back.
    const unit = profile.hand * scale;
    const reach = limb.fore.position.length() + limb.hand.position.length() - profile.body[2] * scale;
    const slender = profile.normal ? smooth((reach - 0.31) / 0.08) : 0;
    const broad = profile.normal ? smooth((0.26 - reach) / 0.09) : 0;
    hurt.fore.getWorldPosition(aim);
    hurt.hand.getWorldPosition(other);
    aim.lerp(other, beast ? 0.81 : 0.72 + 0.11 * slender);
    const offset = beast ? 2.02 : 2.49 - 1.65 * slender - 0.16 * broad;
    const drop = beast ? 0.68 : 0.62 + 0.71 * slender + 0.34 * broad;
    const depth = beast ? -0.04 : 0.11 - 0.75 * slender;
    other.set(s * offset, -drop, depth).applyQuaternion(root.quaternion);
    aim.addScaledVector(other, unit * root.scale.y);
    // The injured arm is still crossing the body as the other elbow
    // starts to fold. Gather outside the ribs before closing the grip.
    if (weight < 1) {
      other.copy(aim);
      anchor(bones.chest, s * (profile.body[2] * scale + 0.082), -0.125, profile.body[2] * scale + 0.136);
      aim.lerp(other, smooth(weight));
    }
    pole
      .set(
        s * (beast ? 1.08 : 0.92 - 0.31 * slender),
        beast ? -1.57 : -0.37 - 0.54 * slender,
        beast ? -0.04 : -0.48 + 0.16 * slender,
      )
      .applyQuaternion(root.quaternion);
    reachArc(root, limb, aim, pole, weight, arcs, {
      tilt: beast ? -0.24 : -0.74 * slender,
      roll: beast ? 1.34 : 1.39 - 0.23 * slender,
      clearance: 0.175,
    });
  }
}

// Keep a disabled hand on the ribs between impacts. Give the arm back
// to the contact solvers while the Titan pushes up or carries a weapon.
export function shelter(m, p) {
  if (m.id === "jaw" || (!p.protectLeft && !p.protectRight)) return;
  const rise = p.rise ? smooth((p.rise.age / p.rise.duration - 0.68) / 0.27) : 1;
  const free = rise * (1 - Math.max(p.wind || 0, p.smash || 0, p.cover || 0));
  if (free <= 0) return;
  for (const limb of m.sides) {
    if (limb.s === 1 && m.id === "war") continue;
    const k = limb.s === 1 ? p.protectLeft : p.protectRight;
    if (k > 0) cradle(m, limb, true, 0.68 * free * k, (p.shelterArcs ??= {}));
  }
}

function steadyKnee(m, limb, weight, arcs) {
  const { s, thigh, shin } = limb;
  thigh.getWorldPosition(aim);
  shin.getWorldPosition(other);
  aim.lerp(other, 0.42);
  other.set(s * 0.084, 0.14, 0.11).applyQuaternion(m.root.quaternion);
  aim.addScaledVector(other, m.root.scale.y);
  pole.set(s * 0.92, -0.16, -1).applyQuaternion(m.root.quaternion);
  reachArc(m.root, limb, aim, pole, weight, arcs, { tilt: 0.127, roll: 0.087, clearance: 0.115 });
}

export function protect(m, p, a, k, t, end) {
  const { kind } = a;
  if (kind === "nape" || m.id === "jaw") return;
  const face = kind === "face",
    leg = kind === "leg";
  const side = protectiveSide(m, a);
  const amount = Math.min(1, k * (a.broken ? 1.23 : leg ? 1.16 : 0.84));
  // Solve the injured arm first. The second hand depends on its actual
  // pose, including a release from a cancelled attack or standing guard.
  for (const near of [true, false]) {
    if (!near && (leg || !a.broken)) continue;
    const s = near ? side : -side;
    if (s === 1 && m.id === "war") continue;
    const lag = near ? 0 : face ? 0.078 : 0.133;
    const free =
      (1 - (p.cover && p.guardSide === s ? p.cover : 0)) * (1 - Math.max(p.wind || 0, p.smash || 0));
    const occupied = m.id === "beast" && s > 0 ? smooth(Math.max(p.wind || 0, p.smash || 0) / 0.09) : 0;
    const start = face ? 0.116 : leg ? 0.149 : 0.191;
    const reach = smooth((t - start - lag) / (a.broken ? 0.329 : 0.239));
    const early = near ? 0 : 0.096;
    const release = leg ? 1 - smooth((t - 0.473) / 0.422) : 1 - smooth((t + early - end * 0.6) / (end * 0.4));
    const weight = amount * free * reach * release * (1 - occupied);
    if (weight <= 0) continue;
    const limb = m.sides[s > 0 ? 1 : 0],
      arcs = (a.arcs ??= {});
    if (face) shield(m, limb, near, weight, arcs);
    else if (leg) steadyKnee(m, limb, weight, arcs);
    else cradle(m, limb, near, weight, arcs);
  }
}
