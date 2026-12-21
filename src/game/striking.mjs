// Shared by the gameplay hit, the attacker's IK and the recoil event.
// All inputs are from the last simultaneous pose. Scratch vectors never
// escape a sample, so both opponents see the same set of body anchors.
import { V, clamp, lerp, smooth, decay } from "../shared.mjs";
const { min, max } = Math;
const offset = new V(),
  anchor = new V(),
  axis = new V(),
  leg = new V(),
  other = new V(),
  from = new V();

export const reach = (a, b) => Math.max(7.3, minSpace(a, b) + a.h * (a.low ? 0.219 : 0.161));
// Make room for the leading boot and raised guard. An upright fighter
// needs a step of separation, limited by the shorter fighter's reach.
// Jaw already has a forelimb clearance test in duel().
export const minSpace = (a, b) => {
  const stance = a.low || b.low ? 0 : Math.min(1.92, Math.min(a.h, b.h) * 0.09);
  // Long forearms need space to fold in front of the chest.
  const longArm = a.id === "beast" || b.id === "beast" ? (a.low || b.low ? 0.72 : 1.8) : 0;
  return max(5.6, (a.h + b.h) * 0.154 + stance + longArm);
};

function legSurface(a, b, y, index) {
  const { model: m } = b;
  const limb = m.sides[index];
  const knee = limb.shin.matrixWorld.elements;
  const above = y >= knee[13];
  const end = (above ? limb.thigh : limb.foot).matrixWorld.elements;
  // Intersect the height of the incoming blow with the live, flexed
  // leg. The radius of a calf is much smaller than the torso radius.
  const t = Math.min(1, Math.abs(y - knee[13]) / Math.max(0.08 * b.h, Math.abs(end[13] - knee[13])));
  leg.set(lerp(knee[12], end[12], t), y, lerp(knee[14], end[14], t));
  const widths = m.profile.leg;
  const radius = lerp(widths[3], widths[above ? 1 : 5], t) * m.scale * m.root.scale.y;
  axis.subVectors(a.pos, leg).setY(0).normalize();
  return leg.addScaledVector(axis, radius);
}

function legTarget(a, b, y) {
  const near = a.link === 2 ? 1 : 0;
  if (!a.low || !a.light) return legSurface(a, b, y, near);
  if (a.pose.targetFoot === undefined) {
    // Jaw's claws meet a moving shin. Prefer the same side unless that
    // boot is trailing far behind. Commit before paw lift.
    from.setFromMatrixPosition(a.model.sides[1 - near].arm.matrixWorld);
    other.copy(legSurface(a, b, y, 1 - near));
    const primary = legSurface(a, b, y, near);
    a.pose.targetFoot = primary.distanceTo(from) > other.distanceTo(from) + 0.11 * a.h ? 1 - near : near;
  }
  return legSurface(a, b, y, a.pose.targetFoot);
}

// A paw cannot follow a fast ankle indefinitely. As the elbow opens,
// finish the stroke with the committed aim instead of chasing the boot
// through the opponent's next step. Translation follows the attacker.
function commitAim(a, goal, dt) {
  const pose = a.pose;
  const aim = (pose.aimPoint ??= new V());
  if (a.light < 0.12) {
    aim.subVectors(goal, a.pos);
    return;
  }
  axis.subVectors(goal, a.pos).sub(aim);
  const live = 1 - smooth((a.light - 0.35) / 0.086);
  const rate = a.low ? 37 : 99;
  const travel = a.h * dt * (a.low ? 1.15 : 2.8);
  aim.addScaledVector(axis, live * Math.min(decay(rate, dt), travel / Math.max(1e-7, axis.length())));
  goal.copy(a.pos).add(aim);
}

export function contact(a, b, dt) {
  // Read both opponents before either rig moves. The eyes can stay
  // with the face while a fist or a raised knee aims at the ribs.
  (a.pose.focus ??= new V()).copy(b.face);
  // A duck lowers the gaze target but leaves a long opponent's reach
  // intact. Carry the standing shoulder line separately for the haft.
  if (a.id === "war") a.pose.guardHeight = b.low ? 0 : 0.84 * b.h;
  offset.subVectors(a.pos, b.pos).setY(0).normalize();
  let lowPoint = b.pos.y + b.h * (b.low ? 0.348 : 0.685);
  let y = clamp(a.heart.y, Math.min(lowPoint, b.h * 0.157, a.h * 0.31), lowPoint);
  if (!a.light) a.pose.targetFoot = undefined;
  // Commit to one limb throughout a swing, even if the rival jumps.
  if (!a.light) a.pose.kick = !a.low && a.h * 0.48 > lowPoint;
  if (a.pose.kick) y = Math.min(lowPoint, a.h * 0.299);
  const depth = b.h * (b.low ? 0.132 : 0.104);
  if (a.id === "female") {
    if (a.attackTime) y = Math.min(b.face.y, a.h * 0.87);
    // Allow the shin to meet the near surface with the ankle travelling
    // at most as far as the opponent’s centre line.
    a.pose.contactDepth = depth;
  }
  if (a.low && a.attackTime) y = Math.min(lowPoint, a.heart.y + 0.72);
  if ((a.id === "war" || a.id === "colossal") && a.attackTime) y = lowPoint;
  const goal = a.pose.contact;
  goal.copy(b.low ? b.heart : b.pos).addScaledVector(offset, depth);
  // Transfer the target from shin to ribs continuously as the shoulder rises.
  // Sample the relative height before adjusting for the upper-body arc.
  const upper = smooth(((y - b.pos.y) / b.h - 0.383) / 0.114);
  if (a.light && !a.pose.kick && !b.low && upper > 0) {
    // A jab meets the near ribs, the cross reaches the sternum and
    // the hook comes across the jaw if it is within shoulder reach.
    const hook = a.link === 3;
    const jaw = hook ? smooth((0.88 * a.h - y) / (0.18 * a.h)) : 0;
    anchor.copy(b.heart).lerp(b.face, jaw);
    goal.x += (anchor.x - b.pos.x) * 0.79 * upper;
    goal.z += (anchor.z - b.pos.z) * 0.79 * upper;
    const width = (hook ? -0.064 : a.link === 2 ? 0.035 : -0.043) * min(a.h, b.h) * upper;
    goal.x += width * Math.cos(b.yaw);
    goal.z -= width * Math.sin(b.yaw);
    y = lerp(
      y,
      clamp(anchor.y - (hook ? 0.024 : 0.033) * b.h, b.pos.y + b.h * 0.45, a.pos.y + a.h * 0.83),
      0.9 * upper,
    );
  }
  goal.y = y;
  if (a.light && !a.pose.kick && !b.low && b.pose.block) {
    const hand = a.link === 2 ? b.palm : b.handL;
    goal.lerp(hand, b.pose.block * 0.82 * upper);
  }
  if (!b.low && upper < 1) goal.lerp(legTarget(a, b, y), 1 - upper);
  if (a.light) commitAim(a, goal, dt);
}
