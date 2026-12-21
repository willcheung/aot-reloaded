import { strideRibs } from "./imported-motion.mjs";
import { lerp, smooth, tau } from "../shared.mjs";
import { curve, motionTrack } from "./tracks.mjs";

// The human runners share a contact clock. The light fighters bring the
// heel higher, while the two heavy frames carry a shorter, lower recovery.
const forms = {
  attack: { lift: 1, lean: 0.198, swing: 0.488, curl: 1.709, lag: 0.17, width: 0.16 },
  female: { lift: 1.075, lean: 0.153, swing: 0.466, curl: 1.796, lag: 0.12, width: 0.13 },
  armored: { lift: 0.92, lean: 0.235, swing: 0.479, curl: 1.627, lag: 0.27, width: 0.25 },
  war: { lift: 0.97, lean: 0.131, swing: 0.416, curl: 1.5, lag: 0.21, width: 0.15 },
  colossal: { lift: 0.899, lean: 0.124, swing: 0.422, curl: 1.49, lag: 0.33, width: 0.21 },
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
  // Walk freely on the approach. Close to a target, make room for
  // the posted guard. A forced slide cannot initiate a free run.
  const room =
    p.pursuit === undefined
      ? (p.openStride ?? 1)
      : Math.max(pursuitRun(p), smooth(p.balance?.approach || 0) * (1 - (p.run || 0)));
  return forward * freeToStep(p) * room * smooth((p.walk - 0.16) / 0.62);
}

// Keep the guard up when walking an opponent down. Let the arms
// swing freely once the chase opens into a run.
export function freeArms(p) {
  return p.pursuit === undefined ? 1 : Math.max(pursuitRun(p), smooth(p.balance?.easy || 0));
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
const strideRadius = 1.8 / strideCadence;
const reachAtSpeed = (Math.PI - fullEdge) * strideRadius;
const groundSlope = -2 * fullEdge * strideRadius;
const recovery = motionTrack({
  z: [
    [0, -reachAtSpeed, groundSlope],
    [0.069, -0.291],
    [0.15, -0.39],
    [0.217, -0.433],
    [0.307, -0.401],
    [0.414, -0.314],
    [0.492, -0.229],
    [0.586, -0.094],
    [0.694, 0.085],
    [0.787, 0.181],
    [0.927, 0.22],
    [1, reachAtSpeed, groundSlope],
  ],
  rise: [
    [0, 0],
    [0.055, 0.029],
    [0.148, 0.107],
    [0.215, 0.184],
    [0.31, 0.261],
    [0.395, 0.304],
    [0.463, 0.33],
    [0.548, 0.302],
    [0.66, 0.241],
    [0.755, 0.165],
    [0.84, 0.08],
    [0.919, 0.027],
    [1, 0],
  ],
  pitch: [
    [0, 0],
    [0.075, 0.301],
    [0.174, 0.936],
    [0.275, 1.28],
    [0.344, 1.369],
    [0.464, 1.156],
    [0.55, 0.96],
    [0.68, 0.536],
    [0.774, 0.132],
    [0.871, -0.094],
    [0.933, -0.068],
    [1, 0],
  ],
});
const swing = {};

// Heel contact and push-off overlap the opposite stance. Travel is
// measured in the same 1.8-unit frame as the distance-driven root.
// Phase starts at toe-off. Match both the position and velocity of
// the planted foot at the ends of its trip past the supporting leg.
export const overlapAngle = 0.1 * Math.PI;
const walkEdge = 0.5 * Math.PI - overlapAngle;
const walkReach = (Math.PI - walkEdge) * strideRadius;
const walkSlope = -2 * walkEdge * strideRadius;
const passFoot = motionTrack({
  z: [
    [0, -walkReach, walkSlope],
    [0.084, -0.379],
    [0.143, -0.351],
    [0.245, -0.231],
    [0.394, -0.078],
    [0.553, 0.104],
    [0.728, 0.295],
    [0.878, 0.366],
    [1, walkReach, walkSlope],
  ],
  rise: [
    [0, 0],
    [0.053, 0.021],
    [0.14, 0.067],
    [0.283, 0.098],
    [0.386, 0.058],
    [0.556, 0.018],
    [0.703, 0.014],
    [0.803, 0.012],
    [0.933, 0.004],
    [1, 0],
  ],
  pitch: [
    [0, 0],
    [0.114, 0.261],
    [0.256, 0.651],
    [0.349, 0.642],
    [0.58, 0.14],
    [0.724, 0],
    [1, 0],
  ],
});

export function walkStep(p, phase, out, travel, open) {
  const blend = p.run || 0;
  const weight = open * (1 - blend);
  if (!weight) return;
  const edge = Math.PI / 2 + flightAngle(p);
  const angle = phase - tau * Math.floor(phase / tau + 0.5);
  const size = p.walk * weight;
  const scale = size * (p.stepZ ?? 1);
  // Continue through the planted interval at ground speed, even
  // past the vertical of the opposite heel strike. A small rear bias
  // gives the body time to travel over the ball of the trailing foot.
  let reach = (Math.sign(angle) * Math.PI - angle) * strideRadius;
  const release = angle + edge;
  const contact = angle - edge;
  const rocker = overlapAngle * (p.balance?.overlap || 0);
  const leave = p.pursuit === undefined ? (p.steps ? 2 * overlapAngle - 0.464 * rocker : 0) : rocker;
  out.heel =
    -0.224 *
    size *
    smooth((contact + 0.84) / 0.48) *
    (1 - smooth((contact + 0.319) / (0.319 + 0.618 * rocker)));
  out.push =
    0.683 *
    size *
    (1 - blend) *
    smooth((release + leave) / (0.321 + leave)) *
    (1 - smooth((release - 0.273) / 0.627));
  if (Math.abs(angle) < edge) {
    const f = release / (2 * edge);
    const arc = passFoot(f, swing);
    reach = arc.z + (walkEdge - edge) * strideRadius * (2 * f - 1);
    reach += 0.15 * blend * smooth((f - 0.032) / 0.11) * (1 - smooth((f - 0.172) / 0.239));
    out.air = size * (1 - blend) * arc.rise;
    out.pitch += size * (1 - blend) * arc.pitch;
  }
  const depth = p.steps ? reach - 0.048 + 0.023 * (p.pursuit || 0) : 0.79 * reach;
  out.pullBack += weight * travel * (p.stepZ ?? 1) - scale * depth;
}

// A walker transfers weight with both feet on the ground. A runner
// has two short periods in the air. Share the contact clock with the
// world locks, the pose solver and the skin's loading response.
export function flightAngle(p) {
  return flightLead * (p.run || 0) - overlapAngle * (p.balance?.overlap || 0);
}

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
  const height = rise * lerp(1, lift, smooth((f - 0.12) / 0.22)) * (1 - 0.091 * open);
  out.pullBack = lerp(out.pullBack, run * front * (travel - depth * p.walk), weight);
  out.lift = lerp(out.lift, run * height * p.walk, weight);
  out.pitch = lerp(out.pitch, run * pitch * Math.sqrt(lift), weight);
}

// One compression and rebound per step, timed from sole contact. Height
// is relative to full extension, in the rig's 1.8-unit reference space.
const compression = curve(
  [
    [0, -0.033, -0.123],
    [0.132, -0.035],
    [0.28, -0.059],
    [0.49, -0.04],
    [0.62, -0.029],
    [0.68, -0.021],
    [0.74, -0.009],
    [0.819, 0.001],
    [1, -0.033, -0.123],
  ],
  { loop: true },
);

// In a walk the pelvis passes highest over one leg. In a run it
// drops onto that leg, absorbs the impact, then rises into flight.
const walkingHeight = curve(
  [
    [0, -0.043, -0.019],
    [0.154, -0.046],
    [0.402, -0.021],
    [0.526, -0.012],
    [0.77, -0.023],
    [1, -0.043, -0.019],
  ],
  { loop: true },
);

export function runBody(m, p, edge, free) {
  const available = forwardGait(m.id, p) * free * (1 - (p.hit || 0));
  if (!available) return;
  const run = p.run || 0;
  const { lean, swing, curl, lag, width } = forms[m.id];
  const { hips, spine, chest, neck, head } = m.bones;
  const { shin, foot } = m.sides[1];
  const { phase = 0, balance, aim = 0, turn = 0 } = p;
  const step = (phase - edge) / Math.PI;
  const cycle = step - Math.floor(step);
  // Time the rebound from contact, even as the two support intervals
  // meet. Dividing by flight time would collapse the rebound on a stop.
  const rise = compression(cycle);
  const high = shin.position.length() + foot.position.length() + foot.userData.ref.y;
  const shift = -Math.cos(phase - 0.029);
  const stride = Math.sin(phase);
  const across = Math.sin(phase - lag);
  const settle = Math.cos(2 * Math.PI * (step - 0.36));
  const drive = balance?.lean || 0,
    bank = balance?.bank || 0;
  const brake = balance?.load || 0;
  const pitch = lerp(0.34 * lean, lean, run);
  // Roll onto the supporting hip. Counter-turn the ribs and keep the
  // head looking down the travel line as the shoulders pass through.
  const reach = Math.max(0, p.walk * p.walk - 0.725) * (1 - smooth(run / 0.49));
  const stepHeight = walkingHeight(cycle) - reach * (0.037 + 0.034 * Math.cos(tau * cycle));
  hips.position.y = lerp(hips.position.y, high + lerp(stepHeight, rise, run) - 0.082 * brake, available);
  hips.position.x = lerp(hips.position.x, 0.036 * bank + lerp(0.034, 0.018, run) * shift, available);
  hips.rotation.x = lerp(hips.rotation.x, pitch * 0.35 + 0.056 * drive, available);
  hips.rotation.y = lerp(hips.rotation.y, -lerp(0.091, 0.109, run) * stride, available);
  hips.rotation.z = lerp(hips.rotation.z, lerp(0.042, 0.033, run) * shift - 0.026 * bank, available);
  spine.rotation.x = lerp(
    spine.rotation.x,
    pitch * 0.53 + lerp(-0.009, 0.021, run) * settle + 0.119 * drive + 0.113 * brake,
    available,
  );
  spine.rotation.z = lerp(spine.rotation.z, -0.052 * shift - 0.067 * bank, available);
  spine.rotation.y = lerp(spine.rotation.y, 0.067 * stride, available);
  chest.rotation.x = lerp(chest.rotation.x, 0.12 * pitch + 0.067 * brake, available);
  chest.rotation.y = lerp(chest.rotation.y, lerp(0.112, 0.188, run) * across + 0.22 * turn, available);
  chest.rotation.z = lerp(chest.rotation.z, -0.026 * across - 0.063 * bank, available);
  neck.rotation.x = lerp(neck.rotation.x, 0.43 * aim - 0.45 * pitch - 0.055 * drive, available);
  head.rotation.x = lerp(
    head.rotation.x,
    0.57 * aim - 0.39 * pitch - 0.019 * settle - 0.09 * drive,
    available,
  );
  head.rotation.y = lerp(head.rotation.y, 0.48 * turn - lerp(0.073, 0.13, run) * across, available);
  head.rotation.z = lerp(head.rotation.z, 0.022 * across + 0.083 * bank, available);
  const pump = available * freeArms(p);
  if (!pump) return;
  strideRibs(m, phase - edge, run, pump);
  // The upper arm swings mostly behind the torso. The elbow folds
  // through the forward pass rather than reaching out like a punch.
  for (const { s, arm, fore, hand } of m.sides) {
    if (m.id === "war" && s > 0) continue;
    const beat = s * across;
    const trailing = s * Math.sin(phase - lag - 0.227);
    const front = Math.max(0, -beat);
    arm.rotation.x = lerp(
      arm.rotation.x,
      lerp(0.052, 0.205, run) + lerp(0.189, swing - 0.032, run) * beat,
      pump,
    );
    arm.rotation.z = lerp(arm.rotation.z, s * (width - lerp(0.151, 0.075, run) + 0.041 * trailing), pump);
    arm.rotation.y = lerp(arm.rotation.y, -s * (0.074 + lerp(0.059, 0.289, run) * front), pump);
    fore.rotation.x = lerp(
      fore.rotation.x,
      -lerp(0.502, curl + 0.078, run) + (0.16 + 0.041 * run) * trailing,
      pump,
    );
    fore.rotation.z = lerp(fore.rotation.z, -0.084 * s, pump);
    hand.rotation.x = lerp(hand.rotation.x, 0.019 + 0.092 * trailing, pump);
  }
}
