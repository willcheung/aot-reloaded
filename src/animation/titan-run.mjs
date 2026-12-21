import { lerp, smooth } from "../shared.mjs";
import { curve, motionTrack } from "./tracks.mjs";

// The human runners share a contact clock. The light fighters bring the
// heel higher, while the two heavy frames carry a shorter, lower recovery.
const forms = {
  attack: { lift: 1, lean: 0.23, swing: 0.7, curl: 1.41, lag: 0.17, width: 0.16 },
  female: { lift: 1.075, lean: 0.17, swing: 0.65, curl: 1.53, lag: 0.12, width: 0.13 },
  armored: { lift: 0.92, lean: 0.28, swing: 0.57, curl: 1.31, lag: 0.27, width: 0.25 },
  war: { lift: 0.97, lean: 0.16, swing: 0.52, curl: 1.23, lag: 0.21, width: 0.15 },
  colossal: { lift: 0.85, lean: 0.14, swing: 0.47, curl: 1.08, lag: 0.33, width: 0.21 },
};

export const strideCadence = 10.1;
export const flightLead = 0.42;

function pursuitRun(p) {
  return smooth((p.balance?.freeRun ?? p.run ?? 0) / 0.32);
}

// Ease the legs back into the stride during follow-through instead
// of dropping from a full brace to a run on the final punch tick.
function freeToStep(p) {
  const finish = Math.max(p.smash || 0, p.punch || 0);
  const action = smooth(Math.max(p.wind || 0, finish) / 0.51) * (1 - smooth((finish - 0.59) / 0.41));
  return 1 - Math.max(action, p.block || 0, p.tuck || 0);
}

// Speed has already been filtered by the stride clock. Share the same
// forward gate between foot placement, balance and arm swing.
export function forwardGait(id, p) {
  if (!p.walk || p.normal || !forms[id]) return 0;
  const forward = p.balance?.forward ?? smooth(((p.stepZ ?? 1) - 0.24) / 0.65);
  // A hunting walk uses the character's own posted guard. In Clash,
  // finish the approach before entering the rival's striking distance.
  const room = p.pursuit === undefined ? (p.openStride ?? 1) : pursuitRun(p);
  return forward * freeToStep(p) * room * smooth((p.walk - 0.16) / 0.62);
}

// Side cuts and backpedalling keep the free foot low. A full tuck
// or a wide post here would put the ankle beyond the knee's reach.
export function cuttingStep(id, p) {
  if (!p.run || !forms[id] || p.normal) return 0;
  const drive = p.pursuit === undefined ? 1 : pursuitRun(p);
  const offset = Math.max(Math.abs(p.stepX || 0), -(p.stepZ || 0));
  return drive * p.run * smooth((offset - 0.28) / 0.65) * freeToStep(p);
}

// Normalized from toe-off to the next touchdown. Track the ankle in
// local space, leaving knee flexion and terrain to the two-link solver.
// The foot trails the hip first, rises under the folded knee, then
// passes forward. It is already travelling back at ground speed on arrival.
const fullEdge = Math.PI / 2 + flightLead;
const fullStance = 2 * (1 - fullEdge / Math.PI);
const strideRadius = 1.8 / strideCadence;
const reachAtSpeed = (Math.PI - fullEdge) * strideRadius;
const groundSlope = -2 * fullEdge * strideRadius;
const recovery = motionTrack({
  z: [
    [0, -reachAtSpeed, groundSlope],
    [0.063, -0.272],
    [0.135, -0.381],
    [0.224, -0.445],
    [0.32, -0.419],
    [0.425, -0.35],
    [0.538, -0.215],
    [0.64, -0.048],
    [0.732, 0.12],
    [0.843, 0.233],
    [0.924, 0.254],
    [1, reachAtSpeed, groundSlope],
  ],
  rise: [
    [0, 0],
    [0.06, 0.036],
    [0.134, 0.108],
    [0.21, 0.19],
    [0.29, 0.263],
    [0.39, 0.323],
    [0.47, 0.346],
    [0.57, 0.302],
    [0.665, 0.247],
    [0.76, 0.182],
    [0.84, 0.119],
    [0.905, 0.058],
    [0.96, 0.0215],
    [1, 0],
  ],
  pitch: [
    [0, 0],
    [0.06, 0.122],
    [0.135, 0.718],
    [0.235, 1.09],
    [0.35, 1.17],
    [0.47, 1.055],
    [0.56, 0.864],
    [0.66, 0.49],
    [0.767, 0.102],
    [0.857, -0.11],
    [0.922, -0.118],
    [1, 0],
  ],
});
const swing = {};
export function recoverHeel(id, p, out, edge, angle, travel, weight) {
  if (!weight) return;
  const push = angle + edge;
  const run = p.run;
  // Keep turning over the toes as the heel clears a planted stride.
  // An accelerating runner drives harder through the ankle at release.
  const drive = Math.max(0, p.balance?.lean || 0);
  const roll =
    run * (0.165 + 0.35 * drive) * smooth((push + 0.252) / 0.378) * (1 - smooth((push - 0.126) / 0.565));
  out.roll = lerp(out.roll, roll, weight);
  if (Math.abs(angle) >= edge) return;
  const f = push / (2 * edge);
  const { z, rise, pitch } = recovery(f, swing);
  // Shorter flight changes both the endpoints and the tangent of
  // the ankle path. A linear correction matches both at any speed.
  const depth = z + (fullEdge - edge) * strideRadius * (2 * f - 1);
  const front = p.stepZ ?? 1;
  const lift = forms[id].lift;
  // Higher tucks open earlier. Leave enough time to bring the leg
  // back under the body instead of reaching for the next footprint.
  const open = smooth((f - 0.49) / 0.25) * smooth((lift - 0.9) / 0.1);
  const height = rise * lerp(1, lift, smooth((f - 0.12) / 0.22)) * (1 - 0.139 * open);
  out.pullBack = lerp(out.pullBack, run * front * (travel - depth * p.walk), weight);
  out.lift = lerp(out.lift, run * height * p.walk, weight);
  out.pitch = lerp(out.pitch, run * pitch * Math.sqrt(lift), weight);
}

// One compression and rebound per step, timed from sole contact. Height
// is relative to full extension, in the rig's 1.8-unit reference space.
const compression = curve(
  [
    [0, -0.029, -0.094],
    [0.116, -0.0345],
    [0.28, -0.059],
    [0.49, -0.04],
    [0.62, -0.029],
    [0.68, -0.021],
    [0.74, -0.009],
    [0.819, 0.001],
    [1, -0.029, -0.094],
  ],
  { loop: true },
);

export function runBody(m, p, edge, free) {
  const available = forwardGait(m.id, p) * free * (1 - (p.hit || 0));
  const run = p.run || 0;
  const weight = run * available;
  const walk = (1 - run) * available * (1 - (p.pursuit || 0));
  if (!weight && !walk) return;
  const { lean, swing, curl, lag, width } = forms[m.id];
  const { hips, spine, chest, neck, head } = m.bones;
  const { shin, foot } = m.sides[1];
  const { phase = 0, balance } = p;
  const step = (phase - edge) / Math.PI;
  const cycle = step - Math.floor(step);
  const stance = 2 * (1 - edge / Math.PI);
  const rise = compression(
    cycle < stance ? (cycle / stance) * fullStance : 1 - ((1 - cycle) * (1 - fullStance)) / (1 - stance),
  );
  const high = shin.position.length() + foot.position.length() + foot.userData.ref.y;
  const load = -Math.cos(phase - 0.08);
  const turn = Math.sin(phase);
  const across = Math.sin(phase - lag);
  const settle = Math.cos(2 * Math.PI * (step - 0.36));
  const drive = balance?.lean || 0,
    bank = balance?.bank || 0;
  const brake = balance?.load || 0;
  // Rotate around the hip sockets and counter-turn the ribs. Do not add
  // the duel crouch and the walking sway on top of the running spring.
  const progress = weight + walk;
  const pass = -0.019 - 0.054 * turn * turn;
  hips.position.y += progress * (high - hips.position.y - 0.082 * brake) + rise * weight + pass * walk;
  hips.position.x += progress * (0.036 * bank - hips.position.x) + (0.022 * weight + 0.039 * walk) * load;
  if (!weight) return;
  hips.rotation.x = lerp(hips.rotation.x, lean * 0.35 + 0.056 * drive, weight);
  hips.rotation.y = lerp(hips.rotation.y, -0.126 * turn, weight);
  hips.rotation.z = lerp(hips.rotation.z, 0.031 * load - 0.026 * bank, weight);
  spine.rotation.x = lerp(
    spine.rotation.x,
    lean * 0.53 + 0.025 * settle + 0.119 * drive + 0.113 * brake,
    weight,
  );
  spine.rotation.z = lerp(spine.rotation.z, -0.046 * load - 0.067 * bank, weight);
  spine.rotation.y = lerp(spine.rotation.y, 0.073 * turn, weight);
  chest.rotation.x = lerp(chest.rotation.x, 0.12 * lean + 0.067 * brake, weight);
  chest.rotation.y = lerp(chest.rotation.y, 0.208 * across + 0.22 * (p.turn || 0), weight);
  chest.rotation.z = lerp(chest.rotation.z, -0.026 * across - 0.063 * bank, weight);
  neck.rotation.x = lerp(neck.rotation.x, 0.43 * (p.aim || 0) - 0.45 * lean - 0.055 * drive, weight);
  head.rotation.x = lerp(
    head.rotation.x,
    0.57 * (p.aim || 0) - 0.39 * lean - 0.019 * settle - 0.09 * drive,
    weight,
  );
  head.rotation.y = lerp(head.rotation.y, 0.48 * (p.turn || 0) - 0.13 * across, weight);
  head.rotation.z = lerp(head.rotation.z, 0.022 * across + 0.083 * bank, weight);
  for (const { s, arm, fore, hand } of m.sides) {
    if (m.id === "war" && s > 0) continue;
    const beat = s * across;
    const trailing = s * Math.sin(phase - lag - 0.28);
    const front = Math.max(0, -beat);
    arm.rotation.x = lerp(arm.rotation.x, 0.035 + swing * beat, weight);
    arm.rotation.z = lerp(arm.rotation.z, s * (width + 0.069 * trailing), weight);
    arm.rotation.y = lerp(arm.rotation.y, -s * (0.055 + 0.21 * front), weight);
    fore.rotation.x = lerp(fore.rotation.x, -curl + 0.21 * trailing, weight);
    hand.rotation.x = lerp(hand.rotation.x, 0.056 + 0.109 * trailing, weight);
  }
}
