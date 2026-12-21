// A hit has a direction, a height and a contact time. Capture those in
// the defender's stance at contact. Turning later must not reverse a hit.
import { brokenGuard } from "./imported-motion.mjs";
import { V, clamp, smooth } from "../shared.mjs";
import { pawFloor } from "../characters/claw-shape.mjs";
import { motionTrack } from "./tracks.mjs";
import { stanceDepth } from "./clash-motion.mjs";

// Shared with the duel simulation so projected plants decay at the same rate.
export const knockDrag = 4.7;

const recoil = motionTrack({
  snap: [
    [0, 0],
    [0.064, 1],
    [0.151, 0.61],
    [0.295, -0.16],
    [0.423, 0.05],
    [0.61, 0],
  ],
  ribs: [
    [0, 0],
    [0.041, 0.18],
    [0.134, 1],
    [0.242, 0.73],
    [0.399, -0.19],
    [0.64, 0],
  ],
  catch: [
    [0, 0],
    [0.054, 0.04],
    [0.201, 1],
    [0.33, 0.77],
    [0.6, 0],
  ],
  recover: [
    [0, 0],
    [0.15, 0.03],
    [0.299, 1],
    [0.423, 0.64],
    [0.69, 0],
  ],
});

// Freeze the footprints at contact, before a cancelled windup unwinds.
// A leg that is already in the air catches first. Otherwise step with the
// foot on the side of travel, keeping the other sole under the load.
function planStagger(e) {
  if (!e.knock || e.pos.y > 0.01 || e.dropSpeed != null || e.loft || e.fall || e.pose.rise) return;
  const { model: m, knock, h, low } = e;
  const speed = knock.length();
  if (speed < 8) return;
  const rate = clamp(Math.sqrt(21 / h), 0.83, 1.13);
  const force = clamp(speed / (2.2 * h), 0.44, 1);
  const pads = m.sides.map(({ foot }) => foot.getWorldPosition(new V()));
  const height = low
    ? pawFloor(m, m.sides[1], false) - pawFloor(m, m.sides[0], false)
    : pads[1].y - pads[0].y;
  const first = Math.abs(height) > h * 0.007 ? height > 0 : pads[1].dot(knock) > pads[0].dot(knock);
  const high = !low && Math.max(pads[0].y, pads[1].y) > h * 0.23;
  const contacts = [];
  function mark(i, front) {
    const side = m.sides[i];
    const lead = (i === Number(first)) !== front;
    const from = front ? side.hand.getWorldPosition(new V()) : pads[i];
    const clearance = low ? Math.max(0, pawFloor(m, side, front)) : 0;
    const width = low
      ? front
        ? 0.182
        : 0.17
      : (Math.abs(side.foot.userData.ref.x) * (m.profile.stance ?? 1)) / 1.8;
    const depth = low ? (front ? 0.217 : -0.106) : (side.s * stanceDepth(m, e.pose)) / 1.8;
    const place = new V(side.s * (width + force * 0.016), 0, depth)
      .multiplyScalar(h)
      .applyQuaternion(m.root.quaternion)
      .add(e.pos);
    // Lead the decaying shove into the first plant. By the second
    // touchdown the body has almost stopped travelling backwards.
    const project = (t) =>
      place.clone().addScaledVector(knock, (1 - Math.exp((-knockDrag * t) / rate)) / knockDrag);
    // Jaw braces in three short diagonal steps. Its hind paws cannot
    // reach as far through the chest as an upright fighter's front foot.
    const through = low && lead ? project(0.15) : null;
    const landing = project(low ? (lead ? 0.376 : 0.27) : lead ? 0.246 : 0.37);
    const pad = { i, front, lead, from, through, landing, high, clearance };
    if (high && !lead && m.id === "female" && e.smash) {
      // The planted foot may be facing almost backwards on a high
      // roundhouse. Save its heading before the release pose unwinds.
      const axis = side.foot.matrixWorld.elements;
      pad.pivot = Math.atan2(axis[8], axis[10]);
      pad.pitch = Math.atan2(-axis[9], Math.hypot(axis[8], axis[10]));
    }
    contacts.push(pad);
  }
  for (const i of [0, 1]) {
    mark(i, false);
    if (low) mark(i, true);
  }
  const direction = knock.clone().normalize().applyQuaternion(m.root.quaternion.clone().invert());
  return { rate, force, contacts, direction, side: first ? 1 : -1 };
}

export function receiveBlow(target, attacker, site, heavy, blocked) {
  const { pos, yaw, h, pose } = target;
  const dx = site.x - pos.x,
    dz = site.z - pos.z;
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  // A straight to the centre has little lever arm. Carry the handedness
  // through the sternum instead of flickering between sides at the seam.
  const off = (dx * c - dz * s) / h;
  const right = attacker.link === 2 ? 1 : -1;
  const side = Math.abs(off) > 0.02 ? Math.sign(off) : right;
  const line = Math.atan2(attacker.pos.x - pos.x, attacker.pos.z - pos.z) - yaw;
  const height = (site.y - pos.y) / h;
  const jaw = target.low;
  const low = jaw ? 0 : 1 - smooth((height - 0.32) / 0.18);
  const high = jaw ? 0.51 : smooth((height - 0.677) / 0.125);
  const hook = !heavy && attacker.link === 3;
  const mass = target.id === "colossal" ? 1.32 : target.id === "armored" ? 1.15 : jaw ? 0.85 : 1;
  const drive = heavy ? 1.14 : hook ? 0.98 : attacker.link === 2 ? 0.82 : 0.68;
  const weight = clamp(Math.sqrt(attacker.h / h), 0.79, 1.17);
  const strokes = (pose.blows ??= []);
  for (const hit of strokes) hit.release ??= hit.age;
  strokes.push({
    side,
    low,
    high,
    blocked,
    exhausted: !!(blocked && !target.ward && target.brace && target.stamina <= 4),
    heavy,
    stagger: heavy && !blocked ? planStagger(target) : null,
    age: 0,
    tilt: clamp(0.71 * Math.sin(line) + side * (hook ? 0.78 : 0.43), -1, 1),
    twist: clamp(off * 6 + side * (hook ? 0.91 : 0.39) - 0.37 * Math.sin(line), -1, 1),
    force: ((blocked ? 0.56 : 1) * drive * weight) / mass,
    tempo: mass * (blocked ? 0.69 : heavy ? 1.08 : 0.85),
    push: Math.cos(line),
    phase: {},
  });
}

export function advanceBlows(pose, dt) {
  const list = pose.blows;
  if (!list) return;
  for (let i = list.length - 1; i >= 0; i--) {
    const a = list[i];
    a.age += dt;
    const t = a.age / a.tempo;
    const fade = a.release === undefined ? 1 : 1 - smooth((a.age - a.release) / 0.177);
    if (t >= 0.69 || fade === 0) {
      list.splice(i, 1);
      continue;
    }
    recoil(t, a.phase);
    a.strength = fade * a.force;
  }
  if (!list.length) pose.blows = null;
}

// Wind stays at one through the committed follow-through. Return the
// response gradually as the striking arm is freed.
const occupied = (p) => (p.wind || 0) * (1 - smooth(((p.smash || 0) - 0.61) / 0.39));

// Before planting the legs. A low blow steals the near support. A hook
// turns the jaw before the shoulders, a body shot folds the ribs around it.
export function recoilBody(m, p) {
  const { hips, spine, chest, neck, head } = m.bones;
  for (const a of p.blows) {
    if (!a.strength) continue;
    const { snap, ribs, catch: catchStep, recover } = a.phase;
    const { side, twist, tilt, push, high, low } = a;
    const busy = Math.max(occupied(p), p.punch ? Math.sin(Math.PI * p.punch) : 0);
    brokenGuard(m, a, busy);
    const k = a.strength * (1 - 0.58 * busy) * (m.id === "jaw" ? 0.6 : 1);
    const body = 1 - high - low;
    const fold = (0.19 * body + 0.14 * low) * ribs + 0.11 * recover;
    hips.position.x -= (side * 0.112 * low + 0.064 * tilt) * catchStep * k;
    hips.position.y -= (a.blocked ? 0.048 : 0.069 + 0.081 * low) * catchStep * k;
    hips.position.z -= 0.102 * push * catchStep * k;
    hips.rotation.y += twist * 0.165 * catchStep * k;
    hips.rotation.z -= side * 0.151 * low * ribs * k;
    spine.rotation.x += (fold - 0.155 * push * high * ribs) * k;
    spine.rotation.z += tilt * (0.177 * ribs - 0.094 * recover) * k;
    chest.rotation.y += twist * (0.438 * ribs - 0.07 * recover) * k;
    chest.rotation.x += (0.53 * fold - (0.115 + 0.23 * high) * push * ribs) * k;
    chest.rotation.z += tilt * 0.17 * snap * k;
    neck.rotation.y -= twist * (0.12 * ribs + 0.27 * high * snap) * k;
    head.rotation.x += ((0.12 * body - 0.31 * high) * snap + 0.082 * recover) * k;
    head.rotation.z += tilt * (0.135 + 0.17 * high) * snap * k;
    head.rotation.y -= twist * (0.135 + 0.17 * high) * snap * k;
  }
}

// The non-striking arm catches balance. A guard gives at the wrist first.
// Do not take a loaded arm off its target or pry open the hammer grip.
export function recoilArms(m, p, bend) {
  if (m.id === "jaw") return;
  for (const a of p.blows) {
    if (!a.strength) continue;
    const { snap, ribs, catch: catchStep, recover } = a.phase;
    const k =
      a.strength *
      (1 -
        Math.max(occupied(p), p.punch ? smooth(p.punch / 0.31) * (1 - smooth((p.punch - 0.6) / 0.37)) : 0));
    for (const limb of m.sides) {
      const s = limb.s;
      if (m.id === "war" && s === 1) continue;
      const near = s === a.side;
      if (a.blocked) {
        const tuck = k * (near ? 1 : 0.51);
        bend(limb, 0.25 * snap * tuck, 0.09 * s * snap * tuck, 0.11 * ribs * tuck, 0.35 * snap * tuck);
        continue;
      }
      const free = k * (1 - (p.block || 0));
      bend(
        limb,
        free * ((near ? 0.54 : -0.41) * ribs - 0.23 * recover),
        s * free * (0.14 * snap - 0.11 * recover),
        free * ((near ? 0.37 : 0.71) * catchStep + 0.18 * a.low * ribs),
        free * (0.34 * recover + (near ? 0.24 : -0.27) * snap),
      );
    }
  }
}
