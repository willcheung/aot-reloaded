// Manual hooks can overlap. Track each trigger separately so adding a line
// or reversing with no free frame still has its own catch and follow-through.
import { curve } from "./tracks.mjs";
import { decay, deltaAngle, lerp, smooth } from "../shared.mjs";

const catchPulse = curve([
  [0, 0],
  [0.075, 0.35],
  [0.16, 1],
  [0.29, 0.21],
  [0.4, 0],
]);
const motor = () => ({ held: false, age: 0, trigger: 0, clutch: 0, load: 0, pulse: 0, knee: 0, strain: 0 });

function reel(r, point, p, release, dt) {
  const active = !!point;
  // Pin and gate anchors can substitute for a roof anchor in one tick.
  const line = point?.line;
  r.age = active ? (line?.age ?? (p.hookTime || (r.held ? r.age + dt : dt))) : 0;
  const time = r.age - (line?.flight ?? 0.07);
  r.held = active;
  r.trigger = lerp(r.trigger, +active, decay(38, dt));
  // The trigger closes before the clutch can put weight on a hip.
  // This is most visible when adding a second wire to a taut first one.
  const transfer = p.cable === "roof" && r.trigger < r.clutch;
  if (transfer) r.clutch = lerp(r.clutch, r.trigger, decay(52, dt));
  else r.clutch = Math.min(r.trigger, lerp(r.clutch, r.trigger, decay(31, dt)));
  r.load = lerp(r.load, r.clutch, decay(active ? 27 : release, dt));
  const tug = active ? catchPulse(time + 0.07) * (0.45 + 0.55 * (line?.catch ?? 1)) : 0;
  r.pulse = lerp(r.pulse, tug, decay(32, dt));
  r.strain = lerp(r.strain, line?.load ?? 0, decay(18, dt));
  r.knee = lerp(r.knee, r.load, decay(11, dt));
}
export function advanceRigging(f, p, dt) {
  const roof = p.cable === "roof";
  if (!roof && !f.reels) return;
  const pair = (f.reels ??= { left: motor(), right: motor(), pin: 0, manual: 0 });
  // Trial posts are stationary sockets. Keep the leading shoulder
  // through a pair and let the other arm take the next gate.
  if (roof && p.roof[0] && p.roof[1] && !p.roof[0].line && pair.left.age > p.hookTime + 0.05)
    pair.gate = -Math.sign(pair.gate || f.reach || 1);
  pair.lead = lerp(pair.lead ?? 0, pair.gate || f.reach, decay(14, dt));
  // Another taut line takes the weight immediately. In free flight
  // the trailing arm and heel finish their arc before changing sides.
  const release = roof ? 23 : lerp(7, 18, smooth((f.releaseAge - 0.079) / 0.128));
  reel(pair.left, roof && p.roof[0], p, release, dt);
  reel(pair.right, roof && p.roof[1], p, release, dt);
  pair.manual = lerp(pair.manual, +roof, decay(29, dt));
  pair.pin = lerp(pair.pin, p.pin ? 1 : 0, decay(15, dt));
  if (!roof && pair.left.knee + pair.right.knee < 0.001) f.reels = null;
}

// Spot a reversing shot while the belt is still travelling on the old
// tangent. Waiting until velocity changes sign makes the fighter look
// away from the shot for almost the whole catch.
export function swingBearing(f, p, face) {
  if (p.cable !== "roof" || p.pass || p.swing || p.dash || p.ground) {
    f.reversal = null;
    return face;
  }
  const [left, right] = p.roof;
  if (!!left === !!right) return face;
  const anchor = left || right;
  const age = anchor.line?.age ?? p.hookTime ?? 0;
  if (age > 0.55) return face;
  // Capture the original tangent once. If we measure the angle from the
  // *current* tangent we start unwinding the instant the hips catch up.
  if (!f.reversal || f.reversal.anchor !== anchor) {
    const point = anchor.line?.guide ?? anchor;
    const x = point.x - p.pos.x,
      z = point.z - p.pos.z;
    const aim = Math.atan2(x, -z);
    const angle = deltaAngle(f.yaw, aim);
    const arc = Math.abs(angle) > 2.88 ? Math.abs(angle) * (right ? 1 : -1) : angle;
    const weight = smooth((Math.hypot(x, z) - 2) / 7) * smooth((Math.abs(angle) - 0.65) / 1.4);
    // When the other wire lets go, the surviving hook may already be
    // almost half a second old. Start spotting that line from *now*.
    const held = left ? f.reels?.left.held : f.reels?.right.held;
    f.reversal = { base: f.yaw, arc, weight, anchor, start: held ? age : 0 };
  }
  const { base, arc, weight, start } = f.reversal;
  const target = base + arc * 0.847 * smooth((age - 0.012) / 0.449);
  const enter = start ? smooth((age - start) / 0.11) : 1;
  return face + deltaAngle(face, target) * enter * weight * (1 - smooth((age - 0.37) / 0.18));
}
