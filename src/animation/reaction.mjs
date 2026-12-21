import { staggerChest, staggerHead } from "./imported-motion.mjs";
// One clock per contact. Sample the same curves for gameplay sockets and
// rendering. The order of the peaks matters more than the size of a flinch.
import { protect, protectiveSide, shelter } from "./protection.mjs";
import { liftChest, liftLimbs } from "./knockup.mjs";
import { advanceBlows, recoilBody, recoilArms } from "./duel-impact.mjs";
import { Euler, Quaternion } from "three";
import { V, smooth, clamp } from "../shared.mjs";
import { regionOf, sideOf } from "../game/zones.mjs";

export function respond(e, cut, broken = false) {
  const { zone, force, sweep } = cut;
  const kind = regionOf(zone);
  const across = sweep.x * Math.cos(e.yaw) - sweep.z * Math.sin(e.yaw);
  const side = zone && zone !== 5 ? sideOf(zone) : Math.sign(across) || cut.dir || 1;
  const mass = e.id === "colossal" ? 1.33 : e.id === "armored" ? 1.11 : e.normal || e.low ? 0.89 : 1;
  const power = ((0.63 + 0.37 * force) * (broken ? 1 : kind === "nape" ? 0.95 : 0.8)) / mass;
  if (e.fall) {
    // A second cut on a fallen neck transfers momentum into the existing
    // chain. Keep all the contacts, including any supporting rooftop.
    const b = e.fall;
    b.still = false;
    b.sleep = 0;
    // Keep the head impulse even on a finish. Only a living body can
    // tense its back and bring a free hand up to shield the neck.
    b.response.flinch = e.hp ? { at: b.age, side, power } : null;
    const impulse = sweep
      .clone()
      .multiplyScalar(3.15 * power)
      .addScaledVector(cut.outward, -1.68 * power);
    b.neck.v.add(impulse);
    b.head.v.addScaledVector(impulse, 0.65);
    b.chest.v.addScaledVector(impulse, 0.22);
    return;
  }
  const list = (e.pose.impacts ??= []);
  const settle = kind === "leg" ? 1.89 : kind === "nape" ? 0.83 : 0.76;
  const duration = (broken ? (kind === "face" ? 1.56 : 1.36) : settle) * mass;
  // Successive hits can overlap. Let the first reaction finish, or bleed
  // it off gently when a second blow arrives during the initial impulse.
  for (const a of list) a.release ??= a.age;
  // A cut can steal the planted leg while a Titan loads up for a swing.
  // Once the weight has gone forward there's no stopping the blow.
  const load =
    kind === "leg" && !broken && e.wind && !e.low && e.id !== "colossal"
      ? smooth((e.wind - 0.11) / 0.12) * (1 - smooth((e.wind - 0.55) / 0.19))
      : 0;
  list.push({ kind, side, power, duration, mass, across, age: 0, load, broken });
}

export function plantedRate(e, dt) {
  const a = e.pose.impacts?.at(-1);
  if (!a?.load || e.wind >= 0.78) return 1;
  const t = (a.age + dt / 2) / a.mass;
  const unloaded = smooth(t / 0.13) * (1 - smooth((t - 0.35) / 0.35));
  // Blend out as the attack locks onto its heading. The actual swing,
  // including the instant of weapon release, still plays at full speed.
  const loading = smooth((0.78 - e.wind) / 0.08);
  return 1 - loading * a.load * unloaded * Math.min(0.93, 1.42 * force(a));
}

// Let the intact leg drive and shorten the next step under the wounded
// one. Use the same footfall phase for pursuit speed and body compression.
function bearing(side, phase) {
  return smooth((0.18 - side * Math.cos(phase || 0)) / 0.95);
}

export function chaseRate(e) {
  const a = e.pose.impacts?.at(-1);
  if (a?.kind !== "leg") return 1;
  const t = a.age / a.mass;
  const load = pulse(t, 0, 0.21, a.duration / a.mass);
  return 1 - load * (0.28 + 0.45 * bearing(a.side, e.phase)) * Math.min(1, force(a) * 1.4);
}

export function advanceReactions(p, dt) {
  if (p.blows) advanceBlows(p, dt);
  const list = p.impacts;
  if (!list) return;
  for (let i = list.length - 1; i >= 0; --i) {
    const a = list[i];
    a.age += dt;
    if (a.age >= a.duration || a.age - a.release >= 0.24) list.splice(i, 1);
  }
  if (!list.length) p.impacts = null;
}

function pulse(t, start, peak, end) {
  return smooth((t - start) / (peak - start)) * (1 - smooth((t - peak) / (end - peak)));
}
function force(a) {
  return a.power * (a.release === undefined ? 1 : 1 - smooth((a.age - a.release) / 0.24));
}

// Apply the load before IK so that a planted foot stays on the actual
// surface. Hips drift off the cut knee, the ribs tilt back over it.
export function absorb(m, p) {
  if (p.loft) liftChest(m, p);
  if (p.blows) recoilBody(m, p);
  if (p.hunch > 0.001) {
    const { hips, spine, chest, neck, head } = m.bones;
    const h = p.hunch * (m.id === "jaw" ? 0.36 : 1);
    hips.position.y -= 0.11 * h;
    spine.rotation.x += 0.21 * h;
    chest.rotation.x += 0.13 * h;
    neck.rotation.x -= 0.28 * h;
    head.rotation.x += 0.11 * h;
  }
  if (!p.impacts) {
    if (p.flinch) p.flinch = null;
    return;
  }
  const { hips, spine, chest, neck, head } = m.bones;
  const cue = (p.flinch ??= {});
  cue.shock = cue.cover = 0;
  for (const a of p.impacts) {
    const { kind, side: s, across } = a;
    const k = force(a) * (m.id === "jaw" ? 0.63 : 1);
    const t = a.age / a.mass;
    const end = a.duration / a.mass;
    // A cut to the arm travels from the elbow into the ribs. Give the
    // struck elbow the first beat before adding the recorded chest recoil.
    if (kind === "arm") staggerChest(m, t, k * smooth((t - 0.07) / 0.08));
    if (kind === "face") staggerChest(m, t, k);
    const impact = k * pulse(t, 0, 0.078, 0.34);
    const weight = k * pulse(t, 0.032, 0.19, 0.54);
    const lag = k * pulse(t, 0.087, 0.254, 0.6);
    const recover = k * pulse(t, 0.18, 0.44, kind === "leg" ? 0.94 : end);
    const shock = Math.min(1, impact + weight * 0.36);
    const cover =
      Math.min(1, force(a) * (a.broken ? 1.23 : 0.84)) *
      smooth((t - 0.15) / 0.33) *
      (kind === "leg" ? 1 - smooth((t - 0.473) / 0.422) : 1 - smooth((t - end * 0.6) / (end * 0.4)));
    // A fresh strike begins with zero displacement. Keep the pose of
    // the older hand until its release catches up to this one.
    if (shock + cover >= cue.shock + cue.cover) {
      cue.kind = kind;
      cue.side = protectiveSide(m, a);
      cue.cover = cover;
      cue.shock = shock;
    }
    if (kind === "leg") {
      // On the first few steps, compression returns precisely when the
      // injured foot takes load. Keep foot timing and travel unchanged.
      const stance = bearing(s, p.phase);
      const limping = k * pulse(t, 0.326, 0.67, end) * (p.walk || 0);
      const reluctant = (0.26 + 0.74 * stance) * limping;
      hips.position.y -= 0.14 * reluctant;
      hips.position.x -= s * 0.1 * reluctant;
      hips.rotation.z -= s * 0.14 * reluctant;
      spine.rotation.x += 0.137 * reluctant;
      chest.rotation.z += s * 0.191 * reluctant;
      neck.rotation.z -= s * 0.098 * reluctant;
      hips.position.y -= 0.064 * impact + 0.175 * weight + 0.085 * recover;
      hips.position.x -= s * (0.086 * weight + 0.03 * recover);
      hips.rotation.z -= s * (0.117 * impact + 0.054 * weight);
      spine.rotation.x += 0.286 * weight + 0.16 * recover;
      chest.rotation.z -= s * (0.17 * lag - 0.08 * recover);
      chest.rotation.y += s * 0.129 * lag;
      neck.rotation.z += s * 0.173 * lag;
      head.rotation.x += 0.139 * lag - 0.096 * recover;
    } else if (kind === "arm") {
      chest.rotation.y += s * (0.306 * weight - 0.159 * recover);
      chest.rotation.x -= 0.115 * weight;
      spine.rotation.z += s * (0.135 * weight - 0.111 * recover);
      spine.rotation.x += 0.236 * recover;
      neck.rotation.y -= s * 0.302 * lag;
      head.rotation.z -= s * (0.147 * lag - 0.064 * recover);
      hips.position.y -= 0.046 * lag + 0.062 * recover;
      chest.rotation.z -= s * 0.123 * recover;
      head.rotation.x += 0.22 * recover;
      head.rotation.y += s * 0.275 * recover;
    } else if (kind === "face") {
      staggerHead(m, t, k, s);
      head.rotation.x -= 0.365 * impact - 0.234 * lag;
      head.rotation.z -= s * (0.133 * impact - 0.07 * recover);
      neck.rotation.y += s * (0.412 * impact + 0.105 * weight);
      neck.rotation.x += 0.234 * recover;
      chest.rotation.x -= 0.223 * weight;
      chest.rotation.y += across * 0.22 * weight;
      spine.rotation.x += 0.359 * recover;
      spine.rotation.z += s * 0.109 * recover;
      hips.position.y -= 0.095 * lag + 0.068 * recover;
    } else {
      // A surviving nape cut lands from behind. The head goes forward,
      // the sternum follows, then the shoulders pull back to guard.
      neck.rotation.x += 0.253 * impact - 0.144 * lag;
      head.rotation.z -= across * 0.23 * impact;
      head.rotation.x += 0.13 * weight - 0.137 * recover;
      chest.rotation.y += across * (0.23 * weight - 0.11 * recover);
      chest.rotation.x += 0.182 * weight;
      spine.rotation.x += 0.121 * lag - 0.081 * recover;
      spine.rotation.z -= across * 0.111 * lag;
      hips.position.y -= 0.058 * lag;
    }
  }
}

export function heelLift(p, s) {
  let lift = 0;
  if (p.impacts)
    for (const a of p.impacts)
      if (a.kind === "leg" && a.side === s) lift += force(a) * pulse(a.age / a.mass, 0, 0.134, 0.45);
  return lift;
}

const q = new Quaternion(),
  rotation = new Euler(0, 0, 0, "YXZ");
const axis = new V(),
  down = new V(0, -1, 0),
  direction = new V();

// Bend at the hinge in the rig's own rest frame. The roll belongs to
// the radius. Do not twist the wrist or stretch either bone to hit a pose.
function bend(limb, pitch, yaw, flare, flex) {
  const { arm, fore, humerus, radius, s } = limb;
  arm.quaternion.premultiply(q.setFromEuler(rotation.set(pitch, yaw, s * flare)));
  q.copy(humerus.undo).multiply(fore.quaternion).multiply(radius.align);
  const angle = down.angleTo(direction.copy(down).applyQuaternion(q));
  axis.set(1, 0, 0).applyQuaternion(humerus.align);
  const delta = clamp(flex, Math.min(0, 0.04 - angle), Math.max(0, 2.41 - angle));
  fore.quaternion.premultiply(q.setFromAxisAngle(axis, -delta));
}

// Sample after the interrupted strike has been blended out. Otherwise a
// cancelled swing masks the fast forearm beat. Leave supports and grips
// with their contact solvers.
export function counterbalance(m, p) {
  shelter(m, p);
  if (p.blows) recoilArms(m, p, bend);
  if (p.loft) liftLimbs(m, p, bend);
  if (p.enclose > 0.001) {
    for (const arm of m.sides) {
      const w = p.enclose * (arm.s === 1 ? 1 : 0.8);
      bend(arm, -0.64 * w, -0.23 * arm.s * w, 0.19 * w, 1.23 * w);
    }
  }
  if (!p.impacts || m.id === "jaw") return;
  // A guard release starts on the exact post-impact skeleton. Hand
  // the old recoil back as that pose fades, without delaying a new hit.
  const release = p.release;
  const guard = release?.gesture?.cover || release?.gesture?.intercept;
  for (const a of p.impacts) {
    const inherited = guard && m.id !== "war" && a.age > release.age + 1e-6;
    const t = a.age / a.mass,
      k = force(a) * (inherited ? smooth(release.age / release.duration) : 1),
      end = a.duration / a.mass;
    const hand = k * pulse(t, 0, 0.071, 0.32);
    const pull = k * pulse(t, 0.021, 0.135, 0.52);
    const catchUp = k * pulse(t, 0.078, 0.257, 0.64);
    const settle = k * pulse(t, 0.198, 0.426, a.kind === "leg" ? 0.917 : end);
    for (const limb of m.sides) {
      const { s } = limb;
      if (s === 1 && (m.id === "war" || m.id === "beast")) continue;
      const free =
        (1 - (p.cover && p.guardSide === s ? p.cover : 0)) * (1 - Math.max(p.wind || 0, p.smash || 0));
      if (free <= 0) continue;
      const near = a.side === s;
      let pitch, yaw, flare, flex;
      if (a.kind === "arm" && near) {
        pitch = 0.33 * pull - 0.41 * settle;
        yaw = s * (0.17 * hand - 0.12 * settle);
        flare = 0.48 * pull + 0.112 * settle;
        flex = 0.73 * hand + 0.43 * settle;
      } else if (a.kind === "face") {
        pitch = 0.19 * pull - (near ? 0.85 : 0.45) * settle;
        yaw = -s * 0.22 * settle;
        flare = 0.26 * catchUp;
        flex = (near ? 1.03 : 0.57) * settle;
      } else {
        const f = near ? 0.72 : 1;
        pitch = (near ? 0.36 : -0.54) * catchUp + (near ? -0.22 : 0.16) * settle;
        yaw = s * 0.1 * pull;
        flare = (a.kind === "leg" ? 0.7 : 0.5) * catchUp * f;
        flex = 0.21 * settle - 0.148 * catchUp;
      }
      bend(limb, free * pitch, free * yaw, free * flare, free * flex);
    }
    protect(m, p, a, k, t, end);
  }
}
