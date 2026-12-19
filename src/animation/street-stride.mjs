import { clamp, smooth, tau } from "../shared.mjs";
import { curve, motionTrack } from "./tracks.mjs";

// Travel is always driven by the real foot clock. The first heel lands a
// quarter cycle in. The pelvis accepts the weight, then the sternum drops
// and the head catches up. A dragging step carries the lean for longer.
const weight = motionTrack(
  {
    load: [
      [0, 0],
      [0.19, 0.17],
      [0.29, 1],
      [0.36, 0.64],
      [0.5, 0],
    ],
    lag: [
      [0, 0.22],
      [0.12, -0.25],
      [0.24, 0.05],
      [0.335, 1],
      [0.41, 0.64],
      [0.5, 0.22],
    ],
  },
  { loop: true },
);
const carry = curve(
  [
    [0, 1],
    [0.16, 0.82],
    [0.32, -0.72],
    [0.5, -1],
    [0.61, -0.94],
    [0.815, 0.66],
    [1, 1],
  ],
  { loop: true },
);
const transfer = {};

// Drop and extra heel lift are in the 1.8-unit rig. The sign of bias
// selects the long, high step. The other leg accepts the heavier load.
const stride = {
  Pout: { drop: 0.043, bank: 0.111, hunch: 0.094, bias: -0.18, heel: 0.092, drag: 0.077 },
  Sway: { drop: 0.029, bank: 0.142, hunch: 0.061, bias: 0.38, heel: 0.055, drag: 0.091 },
  Howl: { drop: 0.037, bank: 0.146, hunch: 0.152, bias: -0.22, heel: 0.072, drag: 0.024 },
  Prance: { drop: 0.054, bank: 0.147, hunch: -0.086, bias: -0.27, heel: 0.127, drag: 0.09 },
  Drift: { drop: 0.055, bank: 0.131, hunch: 0.162, bias: 0.45, heel: 0.073, drag: 0.035 },
  Trudge: { drop: 0.062, bank: 0.126, hunch: 0.213, bias: -0.37, heel: 0.047, drag: 0.046 },
  Waddle: { drop: 0.053, bank: 0.151, hunch: -0.125, bias: 0.37, heel: 0.085, drag: 0.067 },
  Scuttle: { drop: 0.041, bank: 0.121, hunch: 0.23, bias: -0.29, heel: 0.058, drag: 0.037 },
  Bank: { drop: 0.022, bank: 0.161, hunch: 0.087, bias: 0.32, heel: 0.096, drag: 0.053 },
};

// The broad swings stop as the line takes the shoulder or the arms
// close around an injury. Keep the feet on their existing phase.
function freeSwing(p) {
  let loose = smooth(p.slack ?? 1);
  if (!loose || !p.impacts) return loose;
  for (const a of p.impacts) {
    if (a.kind !== "face" && a.kind !== "arm") continue;
    const release = a.release === undefined ? 1 : 1 - smooth((a.age - a.release) / 0.24);
    const guard = release * smooth(a.age / (a.mass * 0.285)) * smooth((a.duration - a.age) / (a.mass * 0.38));
    loose = Math.min(loose, 1 - guard);
  }
  return loose;
}

export function streetWeight(m, p, free) {
  p.loose = freeSwing(p);
  if (!p.walk || !free || p.loose === 0) return;
  const { hips, spine, chest, neck, head, mandible, belly, locks } = m.bones;
  const { gait } = m.profile;
  const { drop, bank, hunch, bias } = stride[gait];
  const beat = (p.phase || 0) / tau;
  const moving = p.walk * free * p.loose;
  const { load, lag } = weight(beat, transfer);
  const landing = load * (1 - bias * Math.sin(beat * tau)) * moving;
  const lean = carry(beat - 0.036) * moving;
  const roll = bank * lean;
  const fold = hunch * (0.43 + 0.83 * lag) * moving;
  hips.position.y -= drop * landing;
  hips.position.x -= 0.032 * carry(beat + 0.064) * moving;
  hips.rotation.z -= roll * 0.34;
  spine.rotation.x += fold * 0.42;
  spine.rotation.z += roll * 0.63;
  chest.rotation.z += roll * 0.71;
  chest.rotation.x += fold * 0.58;
  chest.rotation.y += moving * 0.104 * carry(beat - 0.281);
  neck.rotation.z -= roll * 0.19;
  neck.rotation.x -= fold * 0.65;
  head.rotation.z += bank * carry(beat - 0.135) * 0.71 * moving;
  head.rotation.y -= 0.128 * carry(beat - 0.344) * moving;
  head.rotation.x += hunch * 0.5 * moving * (weight(beat - 0.081, transfer).lag - 0.58);
  mandible.rotation.x += lag * moving * (gait === "Howl" || gait === "Bank" ? 0.123 : 0.041);
  if (locks) locks.rotation.z -= 0.19 * carry(beat - 0.151) * moving;
  if (belly) belly.position.x += 0.134 * m.profile.belly * m.scale * lean;
}

// Add a late, asymmetric recovery to the existing heel-to-toe roll.
// The offsets and their tangents vanish before the support interval.
export function streetStep(m, p, angle, out) {
  const { walk = 0, phase = 0, run = 0, stepZ = 1 } = p;
  const free = Math.cos(angle);
  if (free <= 0 || !walk || p.loose === 0) return;
  const { bias, heel, drag } = stride[m.profile.gait];
  const side = Math.cos(phase) > 0 ? 1 : -1;
  const effort = free * free * walk * (1 - run * 0.78) * (p.loose ?? 1);
  const lift = effort * (1 + 1.7 * side * bias);
  const sweep = Math.sin(angle);
  const forward = clamp(stepZ, -1, 1);
  out.lift = heel * lift * (1 + 0.83 * sweep);
  out.pitch = lift * forward * heel * (3.86 - 6.24 * sweep);
  out.pullBack = drag * lift * forward * (1 - 1.87 * sweep);
}
