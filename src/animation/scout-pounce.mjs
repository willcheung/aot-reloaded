import { armPose, legs, joint } from "./articulation.mjs";
import { V, smooth } from "../shared.mjs";

const at = new V();
// Measure the obstructing hip once at release. A high or wide approach
// can go straight to the nape without climbing over the pelvis.
export function stagePounce(a, p) {
  if (a.leap != null) return;
  const e = p.hooked;
  at.setFromMatrixPosition(e.model.bones.hips.matrixWorld).sub(p.pass.start);
  const sn = Math.sin(e.yaw),
    cs = Math.cos(e.yaw);
  const z = at.x * sn + at.z * cs;
  const x = Math.abs(at.x * cs - at.z * sn);
  a.leap =
    smooth((at.y + 0.07) / 0.9) *
    smooth((3.24 - z) / 1.4) *
    smooth((z + 0.18) / 0.72) *
    (1 - smooth((x - 0.84) / 1.56));
}

// Carry the outside guard into the jump, fold the leading knee first,
// then clear both heels before the ordinary strike takes over.
export function raisePounce(m, a) {
  if (a.age >= a.duration) return;
  const t = a.age / a.duration;
  const w = a.leap * smooth((t - 0.04) / 0.28) * (1 - smooth((t - 0.44) / 0.4));
  const d = a.dir;
  const { hips, spine, chest, neck } = m.bones;
  joint(hips, w, 0.86, 0.53 * d, -0.39 * d);
  joint(spine, w, 0.13, 0.17 * d, 0.16 * d);
  joint(chest, w, -0.02, 0.24 * d, 0.09 * d);
  joint(neck, w, -0.15, -0.29 * d, 0.17 * d);
  for (const b of m.sides) {
    if (b.s === d) {
      legs(b, a.leap * smooth((t - 0.04) / 0.32) * (1 - smooth((t - 0.59) / 0.36)), 1.26, 2.19, 0.18, 0.29);
      armPose(b, w, 0.41, 1.53, 0.48, -0.24, -0.11, 0.81, -0.13);
    } else {
      legs(b, a.leap * smooth((t - 0.07) / 0.34) * (1 - smooth((t - 0.5) / 0.35)), 0.31, 1.31, 0.3, 0.32);
      armPose(
        b,
        a.leap * smooth(t / 0.18) * (1 - smooth((t - 0.28) / 0.43)),
        1.94,
        1.73,
        1.02,
        1.31,
        0.14,
        0.92,
        -0.2,
        -0.04,
      );
      armPose(
        b,
        a.leap * smooth((t - 0.045) / 0.39) * (1 - smooth((t - 0.635) / 0.365)),
        0.26,
        0.78,
        0.24,
        1.39,
        0.45,
        1.46,
        -0.21,
        0.19,
      );
    }
  }
}

// Delay forward extension until the belt has passed above the haunches.
// Settle back onto the authored cut before its contact sample.
export function ridePounce(m, p, a) {
  if (a.age >= a.duration) return;
  const t = a.age / a.duration;
  const lift = 1.1 * smooth(t / 0.418) * (1 - smooth((t - 0.418) / 0.437));
  const seat = 0.91 * smooth(t / 0.335) * (1 - smooth((t - 0.335) / 0.45));
  const h = m.bones.hips.position;
  const yaw = p.yaw - a.heading;
  h.x -= Math.sin(yaw) * seat * a.leap;
  h.y += lift * a.leap;
  h.z -= Math.cos(yaw) * seat * a.leap;
}
