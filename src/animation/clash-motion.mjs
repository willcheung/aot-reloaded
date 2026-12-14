import { V, smooth } from "../shared.mjs";
import { reachArc } from "./limbs.mjs";
const goal = new V(),
  pole = new V();

// Raise a guard and throw a strike as two independent actions. Defense
// is effective on the input tick even as elbows travel into place.
export function clashPose(m, p) {
  const { root } = m,
    { block = 0, punch = 0, contact, kick, link } = p;
  if (block && !m.profile.normal && m.id !== "jaw") {
    const frames = (p.blockFrames ??= {});
    for (const side of m.sides) {
      if (m.id === "war" && side.s === 1) continue;
      goal.set(side.s * 0.128, 1.45, 0.35);
      root.localToWorld(goal);
      pole.set(side.s * 0.46, -1, -0.34);
      reachArc(root, side, goal, pole.applyQuaternion(root.quaternion), block, frames, {
        roll: 0.33,
        tilt: 0.02,
      });
    }
  } else p.blockFrames = null;
  const w = smooth(punch / 0.367) * (1 - smooth((punch - 0.47) / 0.504));
  const side = m.sides[link === 2 ? 0 : 1];
  if (!w || !contact || (!kick && m.id === "war" && side.s === 1)) {
    p.strikeFrames = null;
    return;
  }
  goal.copy(contact);
  if (m.id === "jaw") goal.y -= 0.42;
  pole.set(side.s * 0.65, kick ? 0.96 : -0.93, kick ? 0.14 : -0.51);
  reachArc(root, side, goal, pole.applyQuaternion(root.quaternion), w, (p.strikeFrames ??= {}), {
    leg: kick,
    roll: kick ? 0 : 0.19,
    tilt: kick ? 0.22 : 0.02,
    soft: m.id === "jaw" ? 0.22 : 0.12,
  });
}
