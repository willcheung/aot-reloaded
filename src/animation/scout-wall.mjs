// A square plant springs the belt out from the wall. The shoulders
// open, knees whip over the head, then a single boot spots the wall
// on the return. Oblique kicks can still turn with the running line.
import { V, deltaAngle, clamp, decay, lerp, smooth, tau } from "../shared.mjs";
import { curve, motionTrack } from "./tracks.mjs";
import { armPose, joint, legs } from "./articulation.mjs";
import { faceWall, wallGap } from "./scout-facade.mjs";
import { setAnkle } from "./acrobatics.mjs";

const arc = curve([
  [0, 0],
  [0.066, 0.005],
  [0.163, 0.083],
  [0.292, 0.394],
  [0.404, 0.704],
  [0.521, 0.916],
  [0.618, 0.99],
  [0.685, 1],
]);
const poseTrack = motionTrack({
  strength: [
    [0, 0],
    [0.22, 1],
    [0.474, 1],
    [0.68, 0.78],
    [0.986, 0],
  ],
  aim: [
    [0, 0],
    [0.133, -0.11],
    [0.256, 0.44],
    [0.37, 0.33],
    [0.51, -0.13],
    [0.661, 0.59],
    [0.936, 0.37],
  ],
  bank: [
    [0, 0.21],
    [0.14, -0.24],
    [0.31, 0.34],
    [0.509, 0.09],
    [0.687, -0.51],
    [0.913, 0.28],
  ],
  turn: [
    [0, 0],
    [0.129, 0.41],
    [0.322, -0.28],
    [0.53, -0.11],
    [0.642, 0.26],
    [0.913, -0.14],
  ],
  arch: [
    [0, 0.01],
    [0.125, -0.28],
    [0.257, 0.6],
    [0.406, 0.44],
    [0.559, -0.34],
    [0.737, 0.24],
    [0.925, 0.04],
  ],
  knee: [
    [0, 0.44],
    [0.097, 1.13],
    [0.235, 2.07],
    [0.37, 2.03],
    [0.469, 1.38],
    [0.564, 0.16],
    [0.732, 1.68],
    [0.925, 0.81],
  ],
  heel: [
    [0, 0.24],
    [0.123, 0.57],
    [0.265, 2.12],
    [0.409, 2.25],
    [0.6, 0.64],
    [0.769, 1.26],
    [0.954, 1.52],
  ],
  kick: [
    [0, 0.47],
    [0.069, 0.055],
    [0.21, 1.47],
    [0.317, 2.035],
    [0.41, 1.83],
    [0.56, 0.38],
    [0.754, 0.16],
    [0.991, 0.7],
  ],
  drag: [
    [0, 0.49],
    [0.108, 0.34],
    [0.199, 1.17],
    [0.33, 2.19],
    [0.421, 2.21],
    [0.536, 1.6],
    [0.774, 0.85],
    [0.975, 1.13],
  ],
  long: [
    [0, 0.34],
    [0.114, 2.29],
    [0.206, 1.89],
    [0.31, 0.4],
    [0.389, 0.19],
    [0.61, 1.86],
    [0.818, 0.17],
    [0.977, -0.16],
  ],
  short: [
    [0, -0.4],
    [0.152, 1.27],
    [0.262, -0.18],
    [0.37, -0.64],
    [0.513, -0.92],
    [0.657, 0.48],
    [0.846, -0.76],
    [0.942, -0.38],
  ],
});
const pose = {},
  axis = new V();
function spring(f, p, district) {
  const n = p.kickNormal;
  if (
    !n ||
    !district ||
    f.age > 0.13 ||
    p.pass ||
    p.swing ||
    p.stun ||
    p.vel.y < 13 ||
    f.dive > 0.23 ||
    f.action ||
    f.rollAngle
  )
    return;
  const face = Math.atan2(-n.x, n.z);
  if (Math.abs(deltaAngle(f.yaw, face)) > 0.58 || Math.abs(p.vel.x * n.z - p.vel.z * n.x) > 5.6) return;
  const { pos, vel } = p;
  for (let i = 1; i <= 6; i++) {
    const t = 0.091 * i;
    const x = pos.x + t * vel.x,
      z = pos.z + t * vel.z;
    if (district.surface(x, z, 0.35) > pos.y + t * (vel.y - 11.5 * t) - 0.33 || district.treeAt?.(x, z, 0.55))
      return;
  }
  const gap = wallGap(district, pos, n);
  if (gap > 1.71) return;
  f.rebound = {
    n,
    face,
    age: 0,
    weight: 1,
    plane: pos.dot(n) - gap,
    side: f.facade?.plant > 0.04 ? f.facade.stepSide : p.springSide || 1,
    brace: 0,
    impact: 0,
  };
}

// The move stick can keep leaning into a wall after the controller
// has stopped. Only that pressure lifts the first foot onto the tiles.
function loadStep(f, p, input, dt) {
  const a = f.facade;
  if (!a) return;
  const { n } = a;
  const gap = p.pos.dot(n) - a.plane;
  const r = f.rebound;
  a.gap = gap;
  if (a.pitch) return;
  if (r && r.age < 0.18 && a.plant > 0) {
    a.lift = r.age + dt;
    a.rise = p.pos.y - a.y;
    return;
  }
  let load = 0;
  if (a.lift) a.press = a.plant = a.lift = 0;
  if (
    input &&
    p.ground &&
    !p.swing &&
    !p.slide &&
    !p.stun &&
    !f.action &&
    gap > 0.1 &&
    gap < 0.7 &&
    a.pressure > 0.67
  ) {
    const x = Math.sin(p.view),
      z = Math.cos(p.view);
    const into = (n.z * z - n.x * x) * (input.z || 0) - (n.x * z + n.z * x) * (input.x || 0);
    const facing = n.z * Math.cos(f.yaw) - n.x * Math.sin(f.yaw);
    load = smooth((into - 0.23) / 0.65) * smooth((facing - 0.63) / 0.31) * smooth((0.7 - gap) / 0.21);
    if (load && !a.plant) a.stepSide = n.x * Math.cos(p.yaw) + n.z * Math.sin(p.yaw) < 0 ? 1 : -1;
    if (load) {
      a.y = p.pos.y;
      a.base = gap;
    }
  }
  a.press = lerp(a.press || 0, load, decay(17, dt));
  a.plant = lerp(a.plant || 0, a.press, decay(18, dt));
  if (!load && a.plant < 0.001) a.plant = a.press = 0;
}

export function wallBearing(f, p, district, dt, target, input) {
  if (p.kick && !f.kicking) spring(f, p, district);
  f.kicking = !!p.kick;
  faceWall(f, p, district, dt);
  loadStep(f, p, input, dt);
  const a = f.rebound;
  if (!a) return target;
  const t = (a.age += dt);
  const { face, n } = a;
  if (
    (p.kick > 0.44 && t > 0.46) ||
    p.cable ||
    p.pass ||
    p.dash ||
    p.stun ||
    (p.land && !p.kick) ||
    p.swing ||
    p.plunge ||
    p.ground ||
    !district
  ) {
    if (!a.cancel) a.cancel = t;
    if (!a.stop && t < 0.685) {
      a.stop = t;
      a.duration = Math.min(0.685 - t, p.pass ? 0.162 : 0.263);
      a.velocity = (arc(t + 0.001) - arc(t - 0.001)) / 0.002;
    }
  }
  let phase = arc(t);
  if (a.stop) {
    const u = clamp((t - a.stop) / a.duration, 0, 1),
      from = arc(a.stop);
    phase = lerp(from, from > 0.34 ? 1 : 0, smooth(u)) + a.velocity * a.duration * u * (1 - u) ** 2;
  }
  a.angle = phase > 0 && phase < 1 ? -tau * phase : 0;
  a.weight = (a.cancel ? 1 - smooth((t - a.cancel) / 0.19) : 1) * (1 - smooth((t - 1.449) / 0.268));
  a.gap = p.pos.dot(n) - a.plane;
  const close =
    t > 0.52 &&
    a.gap < 1.66 &&
    a.gap > 0.06 &&
    !a.cancel &&
    district.surface(p.pos.x - (a.gap + 0.16) * n.x, p.pos.z - (a.gap + 0.16) * n.z, 0.02) > p.pos.y + 0.51;
  if (close && a.gap < 0.46 && p.vel.dot(n) > -1.5 && !a.impact) a.impact = t;
  const settling = a.impact ? 1 - smooth((t - a.impact - 0.229) / 0.364) : 1;
  const against = close ? smooth((1.66 - a.gap) / 1.08) * settling : 0;
  a.brace = lerp(a.brace, against, decay(against > a.brace ? 38 : 14, dt));
  if (t > 1.73 || (a.cancel && t > a.cancel + 0.27)) {
    f.rebound = null;
    return target;
  }
  const glance = 0.13 * a.side * Math.sin(t * 8.75);
  const hold = (1 - smooth((t - 0.48) / 0.21)) * a.weight;
  return target + deltaAngle(target, face + glance) * hold;
}

function backTuck(m, a, w) {
  const { hips, spine, chest, neck, head } = m.bones;
  const t = a.age,
    s = a.side;
  const { aim, bank, turn, arch, knee, heel, kick, drag, long, short, strength } = poseTrack(t, pose);
  w *= strength;
  if (w < 0.001) return;
  const curl = smooth((t - 0.154) / 0.131) * (1 - smooth((t - 0.33) / 0.173));
  const stretch = smooth((t - 0.405) / 0.161) * (1 - smooth((t - 0.575) / 0.179));
  joint(hips, w, aim, s * turn, s * bank);
  joint(spine, w, 0.65 * arch, -s * 0.46 * turn, -s * 0.55 * bank);
  joint(chest, w, 0.35 * arch, -s * 0.89 * turn, -s * 0.31 * bank);
  joint(neck, w, -0.19 + 0.35 * curl, 0.11 * s * turn);
  joint(head, w, -0.29 + 0.56 * curl - 0.076 * stretch, 0.3 * s * turn, 0.11 * s * bank);
  for (const b of m.sides) {
    if (b.s === s) {
      legs(b, w, knee, heel, 0.23 + 0.18 * curl, 0.37 + 0.38 * stretch - 0.21 * curl, -0.21);
      armPose(
        b,
        w,
        short,
        0.76 + 0.54 * stretch,
        0.46 + 0.69 * curl,
        0.16,
        -0.28,
        1.37 - 0.48 * curl,
        0.09 - 0.3 * stretch,
      );
    } else {
      legs(b, w, kick, drag, 0.21 + 0.13 * curl, 0.58 + 0.21 * stretch - 0.17 * curl, -0.13);
      armPose(
        b,
        w,
        long,
        0.64 + 0.29 * curl,
        0.43 + 0.81 * curl,
        0.18,
        -0.29,
        0.71 + 0.43 * curl,
        0.22 - 0.32 * curl,
      );
    }
  }
}

function brace(m, a, w) {
  const { hips, spine, chest, neck, head } = m.bones;
  const s = a.side,
    t = a.impact ? a.age - a.impact : 0;
  const load = smooth(t / 0.108) * (1 - smooth((t - 0.15) / 0.21));
  const slip = smooth((t - 0.113) / 0.218);
  joint(hips, w, -0.39 + 0.32 * load, s * (0.42 - 0.29 * load + 0.39 * slip), s * (0.38 - 0.69 * slip));
  joint(spine, w, 0.26 - 0.19 * slip, -s * 0.32, -s * 0.18);
  joint(chest, w, 0.084 - 0.22 * load, s * 0.14, -s * 0.28);
  joint(neck, w, 0.06 + 0.13 * slip, -s * 0.19);
  joint(head, w, 0.16 + 0.19 * slip, -s * 0.13);
  for (const b of m.sides) {
    if (b.s === s) {
      legs(b, w, 1.25 + 0.32 * load, 1.27 + 0.56 * load, 0.31, 0.09, -0.19);
      armPose(b, w, -0.91 + 0.53 * load, 0.91 + 0.47 * slip, 0.31 + 0.49 * load, 0.16, -0.15, 1.32, 0.16);
    } else {
      legs(b, w, -0.39 + 0.27 * slip, 0.76 + 0.66 * slip, 0.18, 0.41, -0.14);
      armPose(
        b,
        w,
        -0.74 + 0.9 * load - 0.29 * slip,
        1.37 - 0.37 * slip,
        0.24 + 0.33 * load,
        0.12,
        0.19,
        1.48,
        0.27,
      );
    }
  }
}

function coil(m, a, free) {
  const t = a.lift || 0;
  const w = free * smooth(a.plant) * (1 - smooth(t / 0.17));
  if (w < 0.001) return;
  const s = a.stepSide;
  const open = smooth(t / 0.132);
  const { hips, spine, chest, neck } = m.bones;
  hips.position.y -= 0.139 * w;
  joint(hips, w, -0.18 - 0.19 * open, -s * 0.33, s * 0.096);
  joint(spine, w, 0.22 - 0.39 * open, s * 0.2, -s * 0.093);
  joint(chest, w, 0.074 - 0.21 * open, s * 0.47, -s * 0.053);
  joint(neck, w, -0.25 + 0.18 * open, -s * 0.17);
  for (const b of m.sides) {
    if (b.s === s) armPose(b, w, -0.87 + 1.6 * open, 0.94, 0.53, 0.12, -0.27, 1.29, 0.23);
    else armPose(b, w, 0.39 + 1.54 * open, 0.91, 1.09 - 0.34 * open, 0.21, -0.14, 1.09, -0.19);
  }
}

export function wallPose(m, f, turn, free) {
  if (f?.facade?.plant) coil(m, f.facade, free);
  const a = f?.rebound;
  if (!a) return;
  if (a.angle) turn.setFromAxisAngle(axis.set(1, -0.08 * a.side, 0.142 * a.side).normalize(), a.angle);
  const w = free * a.weight;
  if (w <= 0) return;
  backTuck(m, a, w);
  const pressure = w * a.brace;
  if (pressure > 0.001) brace(m, a, pressure);
}

export function plantWall(m, f, yaw, free) {
  const a = f?.facade;
  if (!a?.plant) return;
  const t = a.lift || 0;
  const w = free * smooth(a.plant) * (1 - smooth((t - 0.009) / 0.093));
  if (w < 0.001) return;
  const angle = yaw + deltaAngle(Math.atan2(-a.n.x, a.n.z), f.yaw);
  const s = a.stepSide;
  const front = m.sides[s > 0 ? 1 : 0],
    rear = m.sides[s > 0 ? 0 : 1];
  const scale = m.root.scale.y;
  // Spring velocity changes in one tick. Unroll through the front boot
  // instead of yanking the knee straight as soon as the belt leaves.
  const follow = t / ((t + 0.013) * scale);
  const y = 0.585 - 0.343 * Math.tanh(((a.rise || 0) * follow) / 0.343);
  const z = a.base / scale - 0.131 + 0.308 * Math.tanh(((a.gap - a.base) * follow) / 0.308);
  setAnkle(m, front, w, 0.206, y, z, 2.19, angle, -1.47, 0.014);
  setAnkle(m, rear, w * (1 - smooth(t / 0.077)), 0.173, 0.127, -0.173, 0.46, angle);
}

export function touchWall(m, f, yaw, free) {
  const a = f?.rebound;
  if (!a || !a.brace) return;
  const age = a.impact ? a.age - a.impact : 0;
  const contact = free * a.brace * a.weight;
  const press = smooth((1.06 - a.gap) / 0.46) * contact;
  if (press <= 0.001) return;
  const hips = m.bones.hips;
  const offset = 0.218 * press;
  hips.position.x -= Math.sin(yaw) * offset;
  hips.position.z -= Math.cos(yaw) * offset;
  const leg = m.sides[a.side > 0 ? 1 : 0];
  const angle = yaw + deltaAngle(a.face, f.yaw);
  const y = 0.53 + 0.28 * smooth(age / 0.14) - 0.32 * smooth((age - 0.16) / 0.24);
  setAnkle(
    m,
    leg,
    press,
    0.215,
    y,
    clamp(a.gap / m.root.scale.y - 0.131, 0.11, 0.65),
    0.68,
    angle,
    -1.47,
    0.014,
  );
}
