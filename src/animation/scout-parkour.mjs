import { Quaternion } from "three";
import { V, clamp, decay, deltaAngle, lerp, pi, smooth, tau } from "../shared.mjs";
import { joint, armPose, legs } from "./articulation.mjs";
import { pinBoot } from "./terrain.mjs";

const { abs, sin, cos, max, hypot } = Math;
const forward = new V(0, 0, 1),
  up = new V(0, 1, 0);
const base = new Quaternion(),
  sole = new Quaternion(),
  point = new V(),
  axis = new V();

function crossing(a, free) {
  const age = a.age;
  const fade = a.stop == null ? 1 : 1 - smooth((age - a.stop) / 0.15);
  return free * fade * lerp(a.weight, 1, smooth(age / 0.089)) * (1 - smooth((age - 0.29) / 0.27));
}
function overRoof(m, a, w) {
  const { hips, spine, chest, neck, head } = m.bones;
  const s = a.side,
    t = a.age;
  const drive = smooth((t - 0.054) / 0.18);
  const open = smooth((t - 0.17) / 0.225);
  const load = 1 - drive;
  joint(hips, w, 0.54 + 0.64 * drive, s * (0.45 - 0.74 * open), s * (0.77 - 0.49 * open));
  joint(spine, w, 0.29 * load - 0.18 * drive, -0.27 * s, -0.23 * s);
  joint(chest, w, 0.13 * load - 0.11 * drive, s * (-0.36 + 0.62 * open), -0.24 * s);
  joint(neck, w, -0.38, 0.16 * s, -0.14 * s);
  joint(head, w, -0.44, 0.08 * s, -0.12 * s);
  for (const b of m.sides) {
    if (b.s === s) {
      legs(b, w, 0.97 - 1.23 * drive, 1.52 - 1.26 * drive, 0.28, 0.66, -0.23);
      armPose(b, w, -0.84 - 0.19 * drive, 0.68 + 0.2 * load, 0.46, 0.16, 0.02, 1.39, 0.07);
    } else {
      legs(b, w, 1.89 - 1.32 * open, 2.17 - 1.06 * open, 0.38 - 0.2 * open, 0.32 + 0.17 * open);
      armPose(b, w, -1.24 + 0.31 * drive, 0.53 + 0.42 * drive, 0.44 + 0.31 * load, 0.29, -0.07, 1.03, 0.1);
    }
  }
}

function wallWeight(a) {
  const release = a.end == null ? 1 : 1 - smooth((a.end - (a.kick ? 0.063 : 0)) / (a.kick ? 0.251 : 0.185));
  return smooth(a.age / 0.135) * release;
}

function runAlong(m, f, a, w) {
  const { hips, spine, chest, neck, head } = m.bones;
  const s = a.side;
  const kick = a.kick ? smooth(a.end / 0.144) : 0;
  const step = cos(pi * a.phase),
    swing = sin(pi * a.phase);
  const pump = cos(tau * a.phase);
  // Keep the trunk clear of the masonry. Turn down the street
  // first, with the free shoulder leading the push back out.
  joint(
    hips,
    w,
    0.43 - 0.11 * pump + 0.47 * kick,
    deltaAngle(a.yaw, f.yaw) + s * (0.23 * step - 0.36 * kick),
    s * (0.92 + 0.08 * pump - 1.02 * kick),
  );
  joint(spine, w, 0.19 - 0.22 * kick, -s * 0.13 * step, -0.24 * s);
  joint(chest, w, 0.03, s * (0.17 - 0.31 * step - 0.41 * kick), -0.11 * s);
  joint(neck, w, -0.24, 0.13 * s * swing, -0.17 * s);
  joint(head, w, -0.28 - 0.16 * kick, s * (-0.14 + 0.28 * step), -0.27 * s);
  for (const b of m.sides) {
    const near = b.s === s;
    const cycle = (near ? 1 : -1) * swing;
    const reach = 0.5 + 0.5 * cycle;
    const knee = 0.5 - 0.5 * (near ? step : -step);
    const fold = lerp(0.22 + 1.41 * (1 - reach), near ? -0.39 : 1.82, kick);
    const bend = lerp(0.53 + 1.28 * knee + 0.36 * reach, near ? 0.31 : 2.19, kick);
    legs(b, w, fold, bend, near ? 0.16 : 0.34, 0.47, near ? -0.21 : -0.12);
    if (near)
      armPose(b, w, -0.94 + 0.09 * swing, 0.27 + 0.51 * kick, 0.41 + 0.21 * reach, 0.2, 0.07, 1.28, 0.13);
    else
      armPose(b, w, -0.78 - 0.43 * cycle, 1.26 - 0.42 * reach, 0.46 + 0.37 * reach, 0.22, -0.11, 1.26, 0.16);
  }
}

function skim(m, a, w) {
  const { hips, spine, chest, neck, head } = m.bones;
  const s = a.skirtSide;
  const { x: lead, y: fold, z: trail } = a.skirt.value;
  // The belt drops toward the ground. Look forward under the open
  // shoulder and stream both edges behind the elbows.
  joint(hips, w * lead, 1.34, -0.32 * s, 0.54 * s);
  joint(spine, w * fold, -0.18, 0.24 * s, -0.13 * s);
  joint(chest, w * fold, -0.19, s * 0.31, -0.17 * s);
  joint(neck, w * fold, -0.39, -0.1 * s, -0.13 * s);
  joint(head, w * fold, -0.36, -0.17 * s, -0.08 * s);
  for (const b of m.sides) {
    if (b.s === s) {
      legs(b, w * fold, 0.9, 1.42, 0.38, 0.48, -0.27);
      armPose(b, w * trail, -0.97, 0.4, 0.48, 0.03, -0.32, 0.73, 0.32, -0.24);
    } else {
      legs(b, w * trail, -0.21, 0.25, 0.18, 0.68);
      armPose(b, w * trail, -1.39, 1.09, 0.27, 0.32, -0.17, 1.34, 0.33, 0.07);
    }
  }
}

export function parkourPose(m, f, free) {
  if (f?.travel?.skirtSide) skim(m, f.travel, free * f.weight);
  if (f?.wall) runAlong(m, f, f.wall, free * wallWeight(f.wall));
  if (f?.ledge) overRoof(m, f.ledge, free * f.ledge.weight);
  if (f?.vault) overRoof(m, f.vault, crossing(f.vault, free));
}

// Keep the boot in world space through peak load. Peeling away
// from the surface is independent of planting the next step.
export function wallFeet(m, p, free) {
  const f = p.flightState;
  if (f?.travel?.skirtSide)
    m.bones.hips.position.y -= (0.33 * f.travel.skirt.value.x * free * f.weight) / m.root.scale.y;
  const lip = f?.vault || f?.ledge;
  if (lip && free && lip.weight > 0.001) {
    // Sweep the foot from a short reach ahead to a toe-off behind.
    // At speed the full stance lasts only a few simulation steps.
    const leg = m.sides[lip.side > 0 ? 1 : 0];
    const t = lip.foot ? lip.age : -lip.eta;
    const w = free * lip.weight * smooth((t + 0.109) / 0.087) * (1 - smooth((t - 0.012) / 0.084));
    const v = p.vel,
      speed = max(1, hypot(v.x, v.z));
    const reach = 0.241 * Math.tanh((-t * speed) / 0.94);
    const side = -0.131 * lip.side;
    const squat = 0.134 * (1 - smooth(abs(t - 0.012) / 0.084));
    m.bones.hips.position.y -= (w * squat) / m.root.scale.y;
    point.copy(p.pos);
    point.x += (v.x * reach - v.z * side) / speed;
    point.z += (v.z * reach + v.x * side) / speed;
    sole.setFromAxisAngle(up, pi - Math.atan2(v.x, -v.z));
    if (lip.pitch) {
      const tile = lip.pitch;
      const cross = tile.swap ? point.x - tile.x : point.z - tile.z;
      const slope = tile.slope * clamp(cross / 0.38, -1, 1);
      const top = tile.top - abs(cross) * tile.slope;
      let rise = top - point.y;
      if (t < 0) {
        // Fold before the boot reaches the lip. At the instant of
        // impact the capsule reverses vertically in one step.
        const drift = tile.swap ? v.x : v.z;
        const catchHeight = tile.top - abs(cross - drift * t) * tile.slope;
        const lift = catchHeight - (point.y - v.y * t - 11.5 * t * t);
        rise = lerp(max(0, rise), max(lift, rise), smooth((t + 0.093) / 0.092));
      }
      // Ease toward the actual tile normal while the free knee is
      // folding. Stay on the slope until the thrust clears the roof.
      axis.set(tile.swap ? slope : 0, 1, tile.swap ? 0 : slope).normalize();
      sole.premultiply(base.setFromUnitVectors(up, axis));
      point.y += max(0, rise) + max(0, 0.26 - abs(rise)) ** 2 / 1.04;
    }
    point.y += 0.129 * m.root.scale.y * (lip.pitch ? 1 / axis.y : 1);
    pinBoot(leg, point, sole, w, 0.052, 0.66);
  }
  const a = p.flightState?.wall;
  const brace = p.flightState?.braceWall;
  if (brace && free) {
    axis.copy(brace.n).applyQuaternion(base.copy(m.root.quaternion).invert());
    m.bones.hips.position.addScaledVector(axis, (0.315 * brace.weight * free) / m.root.scale.y);
  }
  if (!a || !free) return;
  const w = wallWeight(a) * free;
  if (w < 0.001 && !a.brace) return;
  const scale = m.root.scale.y;
  const n = a.n;
  axis.copy(n).applyQuaternion(base.copy(m.root.quaternion).invert());
  const shift = 0.32 + 0.066 * (1 - cos(tau * a.phase));
  const lean = a.brace * 0.315 * (1 - smooth(a.age / 0.132)) * (1 - smooth((a.end || 0) / 0.13));
  m.bones.hips.position.addScaledVector(axis, (free * lean + w * shift) / scale);
  if (a.index < 0) return;
  const s = a.index % 2 === 0 ? a.side : -a.side;
  const leg = m.sides[s > 0 ? 1 : 0];
  const gap =
    a.gap != null
      ? a.gap + a.slide * decay(1 / 0.023, a.end)
      : a.alongX
        ? a.plant.x - p.pos.x
        : a.plant.z - p.pos.z;
  const peel = 1 - smooth((a.end || 0) / 0.104);
  const weight = w * peel * (1 - smooth((abs(gap) - 0.12) / 1.86));
  if (!weight) return;
  point.copy(a.plant).addScaledVector(n, 0.127 * scale);
  if (a.kick) {
    // The kick starts with the loaded sole already against the wall.
    // Carry it with the thrust while the far knee unfolds.
    point.addScaledVector(n, a.push * a.end * 0.8);
    point.y += a.lift * a.end * 0.89;
  }
  const distance = 0.43 * Math.tanh((0.76 * gap) / 0.43);
  if (a.alongX) point.x = p.pos.x + distance;
  else point.z = p.pos.z + distance;
  sole.setFromAxisAngle(up, pi - a.yaw).multiply(base.setFromAxisAngle(forward, (a.side * pi) / 2));
  pinBoot(leg, point, sole, weight, 0.087, 0.78);
}
