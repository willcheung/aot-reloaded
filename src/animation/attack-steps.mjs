import { smooth } from "../shared.mjs";
import { motionTrack } from "./tracks.mjs";
import { releaseTime } from "./titan-specials.mjs";

// A long throw, a short scoop, a hammer stroke and a steam pulse each
// transfer weight differently. Plant the leading foot before releasing
// the rear heel. Recover that heel before drawing the lead foot back.
const step = motionTrack({
  stride: [
    [-1, 0],
    [-0.39, 0],
    [-0.2, 0.22],
    [0.08, 1],
    [0.663, 1],
    [0.948, 0],
    [1, 0],
  ],
  lift: [
    [-1, 0],
    [-0.44, 0],
    [-0.195, 1],
    [0.091, 0],
    [0.64, 0],
    [0.778, 0.56],
    [0.971, 0],
    [1, 0],
  ],
  roll: [
    [-1, 0],
    [-0.43, 0],
    [-0.25, 0.57],
    [0.007, -0.29],
    [0.11, 0],
    [0.65, 0],
    [0.79, 0.51],
    [0.97, 0],
    [1, 0],
  ],
  drive: [
    [-1, 0],
    [-0.01, 0],
    [0.146, 0.42],
    [0.38, 1],
    [0.54, 0.88],
    [0.764, 0],
    [1, 0],
  ],
});
const plants = {
  attack: { advance: 0.157, width: 0.027, height: 0.125, press: 0.47, turn: 0.54 },
  war: { advance: 0.179, width: 0.041, height: 0.145, press: 0.51, turn: 0.39 },
  beast: { advance: 0.201, width: 0.023, height: 0.234, press: 0.67, turn: 0.68 },
  colossal: { advance: 0.038, width: 0.113, height: 0.096, press: 0.098, turn: 0.075 },
};
const sample = {};

const stamping = (t) => smooth((t - 0.011) / 0.243) * (1 - smooth((t - 0.62) / 0.31));
const twist = (t) => smooth((t - 0.107) / 0.29) * (1 - smooth((t - 0.501) / 0.357));

// In a light kick only one foot can finish the stride. Aim for a point
// just ahead of the hip, then keep that footprint in world space until
// the striking knee folds back under the body.
export function stamp(e, state) {
  const { kick, punch, link } = e.pose;
  if (!kick || !punch || e.low) {
    if (state.stamp) state.stamp = null;
    return;
  }
  const { foot, s } = e.model.sides[link === 2 ? 1 : 0];
  let lock = state.stamp;
  if (!lock || lock.name !== foot.name || punch < lock.phase) {
    const scale = e.model.root.scale.y;
    const x = foot.userData.ref.x * scale;
    const lead = Math.min(0.215, (0.21 * scale) / Math.max(0.01, e.vel.length()));
    const anchor = e.pos.clone().addScaledVector(e.vel, lead);
    anchor.x += x * Math.cos(e.yaw);
    anchor.z -= x * Math.sin(e.yaw);
    lock = state.stamp = { name: foot.name, anchor, angle: e.yaw + s * 0.144 };
  }
  lock.phase = punch;
  lock.weight = stamping(punch);
}

export function attackStep(m, p, s, out) {
  out.x = out.z = out.lift = out.pitch = out.turn = out.stamp = 0;
  const { punch, kick, link, walk = 0, smash = 0 } = p;
  if (punch && link) {
    const strike = link === 2 ? -1 : 1;
    const rotation = twist(punch);
    if (kick) {
      if (s !== strike) {
        out.stamp = stamping(punch);
        out.turn = strike * 0.374 * rotation;
        out.pitch = 0.152 * rotation;
      }
    } else if (s === strike) {
      const power = (link === 3 ? 1 : link === 2 ? 0.65 : 0.47) * (1 - smooth(walk / 0.91));
      out.turn = s * 0.51 * rotation * power;
      out.pitch = 0.48 * rotation * power;
    }
    return;
  }
  if (p.show || !(p.wind || smash)) return;
  if (m.id === "armored" && s > 0) {
    // Stamp the rear foot behind the hip, load it flat, then pivot on
    // the toes. Once airborne the running gait takes over the recovery.
    const t = releaseTime(p);
    const draw = smooth((t + 0.663) / 0.318);
    const spring = smooth((t + 0.228) / 0.267);
    const free = (1 - smooth((t - 0.046) / 0.223)) * (1 - smooth((walk - 0.367) / 0.49));
    out.z = -0.176 * draw * free;
    out.lift = (0.493 * draw * (1 - draw) + 0.112 * smooth((t - 0.046) / 0.131)) * free;
    out.pitch = (0.86 * draw * (1 - draw) + 0.481 * spring) * free;
    out.turn = 0.241 * spring * free;
    return;
  }
  if (m.id === "female" && s < 0) {
    const pivot = smooth(smash / 0.34) * (1 - smooth((smash - 0.48) / 0.42));
    out.turn = 0.91 * pivot;
    return;
  }
  const style = plants[m.id];
  if (!style) return;
  const { stride, lift, roll, drive } = step(releaseTime(p), sample);
  const plant = 1 - smooth((walk - 0.15) / 0.64);
  if (s < 0) {
    out.x = -style.width * stride * plant;
    out.z = style.advance * stride * plant;
    out.pitch = 0.34 * roll * plant;
    out.lift = style.height * lift * plant;
  } else {
    out.turn = style.turn * drive * plant;
    out.pitch = style.press * drive * plant;
  }
}
