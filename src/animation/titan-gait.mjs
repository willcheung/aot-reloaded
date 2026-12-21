import { clamp, lerp, smooth, tau } from "../shared.mjs";
import { motionTrack } from "./tracks.mjs";
import { flightLead, forwardGait, recoverHeel } from "./titan-run.mjs";
import { streetStep } from "./street-stride.mjs";

// Contact is measured in a continuous stride clock. A walking sole is
// loaded for half the cycle. A runner lets go earlier and has a brief
// unsupported interval before landing on the other foot.
export function flightAngle(p) {
  return flightLead * (p.run || 0);
}

// Phase 0 is the middle of the passing step. After the toe pushes off,
// fold the heel up behind the hips. The knee drives through first, then
// the lower leg whips open, preparing to accept the weight.
const recoverFoot = motionTrack({
  heel: [
    [0, 0],
    [0.11, 0.37],
    [0.32, 0.965],
    [0.47, 1],
    [0.71, 0.72],
    [0.89, 0.21],
    [1, 0],
  ],
  trail: [
    [0, 0],
    [0.23, 0.62],
    [0.45, 1],
    [0.72, 0.07],
    [0.84, -0.05],
    [1, 0],
  ],
  pitch: [
    [0, 0],
    [0.16, 0.64],
    [0.34, 0.99],
    [0.55, 0.58],
    [0.78, -0.11],
    [0.87, -0.16],
    [1, 0],
  ],
});
const swing = {};

// The ordinary hunt is a purposeful walk. In particular, the Colossal
// covers only five percent of his height in a second. Keep the shoulder
// rhythm and the heel-to-toe roll legible even well below a sprint.
const passing = motionTrack({
  heel: [
    [0, 0],
    [0.18, 0.56],
    [0.398, 1],
    [0.544, 0.76],
    [0.729, 0.34],
    [0.89, 0.09],
    [1, 0],
  ],
  trail: [
    [0, 0],
    [0.223, 0.71],
    [0.376, 1],
    [0.609, 0.31],
    [0.805, -0.107],
    [1, 0],
  ],
  pitch: [
    [0, 0],
    [0.172, 0.442],
    [0.334, 0.682],
    [0.539, 0.249],
    [0.756, -0.16],
    [0.893, -0.103],
    [1, 0],
  ],
});
const roll = {};
const approach = {
  // Track width, heel height, recovery distance and toe roll,
  // followed by the trunk pitch, knee compression and stance angle.
  attack: { width: 0.59, lift: 0.187, pull: 0.104, tip: 0.96, pitch: 0.173, crouch: 0.036, stance: 0.201 },
  female: { width: 0.52, lift: 0.213, pull: 0.124, tip: 1.08, pitch: 0.112, crouch: 0.046, stance: -0.294 },
  armored: { width: 0.79, lift: 0.163, pull: 0.093, tip: 0.89, pitch: 0.263, crouch: 0.047, stance: -0.223 },
  war: { width: 0.71, lift: 0.16, pull: 0.089, tip: 0.94, pitch: 0.048, crouch: 0.021, stance: 0.13 },
  beast: { width: 0.82, lift: 0.174, pull: 0.111, tip: 0.92, pitch: 0.086, crouch: 0.009, stance: 0.133 },
  colossal: { width: 0.825, lift: 0.143, pull: 0.094, tip: 0.79, pitch: 0.06, crouch: 0.015, stance: 0 },
};

// The painted atlas has a wide symmetrical stance. Use the distance
// between the hip sockets for a travelling step. Keep that wider base
// for lateral movement, blocking and stops.
export function footLane(m, p, open = forwardGait(m.id, p)) {
  const { walk = 0, stepZ = 1, run = 0, wind = 0 } = p;
  if (!approach[m.id] || p.normal) return 0;
  const stride = smooth((walk - 0.12) / 0.81) * smooth((stepZ - 0.32) / 0.61);
  // The armored charge stays low and wide through shoulder contact.
  // Resume the narrower running stride when the drive leg comes back.
  const release = p.smash || 0;
  const recovery = m.id === "armored" ? smooth((release - 0.81) / 0.19) : smooth(release / 0.24);
  const free = 1 - smooth(wind / 0.6) * (1 - recovery);
  // A slow advance already narrows in walkingFoot. Widen again
  // when the feet have to straddle an opponent.
  const origin = m.root.position;
  const gap = p.focus ? Math.hypot(p.focus.x - origin.x, p.focus.z - origin.z) / (m.root.scale.y * 1.8) : 2;
  const room = smooth((gap - 1.04) / 0.58);
  const space = smooth((gap - 0.56) / 0.58);
  const runLane = open * (run * (0.8 + 0.2 * space) + 0.91 * (1 - run) * (1 - (p.pursuit || 0)) * space);
  const lane = m.id === "war" ? 0 : smooth((run - 0.24) / 0.655) * room;
  return free * Math.max(stride * lane, smooth((walk - 0.12) / 0.81) * runLane);
}

export function walkingFoot(m, p, angle, out, open = forwardGait(m.id, p)) {
  out.pitch = out.lift = out.pullBack = 0;
  out.width = 1;
  if (p.normal) return streetStep(m, p, angle, out);
  const stride = approach[m.id];
  if (!stride) return;
  const advance = (p.walk || 0) * (1 - (p.run || 0));
  const drive = (p.pursuit || 0) * advance;
  const walk = open * (advance - drive);
  if (!drive && !walk) return;
  const { width, lift, pull, tip } = stride;
  const forward = clamp(p.stepZ ?? 1, -1, 1);
  out.width = 1 - (1 - width) * drive * Math.max(0, forward);
  if (Math.cos(angle) <= 0) return;
  const t = 0.5 + Math.asin(Math.sin(angle)) / Math.PI;
  const { heel, trail, pitch } = passing(t, roll);
  out.pitch = (drive * tip + 0.64 * walk) * pitch * forward;
  out.lift = (drive * lift + 0.087 * walk) * heel;
  out.pullBack = (drive * pull + 0.13 * walk) * trail * forward;
}

export function runningFoot(p, phase, out, id, lane = 0, travel = 0, weight = 0) {
  const run = p.run || 0;
  out.lift = out.pitch = out.pullBack = out.roll = 0;
  if (run <= 0) return;
  // Wrap about mid-swing so the seam is hidden in the loaded interval.
  const edge = Math.PI * 0.5 + flightAngle(p);
  const angle = phase - tau * Math.floor(phase / tau + 0.5);
  // Peel the heel from the ground while the ball is still supporting
  // the stride. Carry it into the first part of recovery, avoiding a
  // single frame of full knee lock at the end of the push.
  const push = angle + edge;
  out.roll = lane * run * 0.236 * smooth((push + 0.263) / 0.523) * (1 - smooth((push - 0.26) / 0.657));
  if (weight === 1 || Math.abs(angle) >= edge) return recoverHeel(id, p, out, edge, angle, travel, weight);
  const f = (angle / edge + 1) * 0.5;
  const { heel, trail, pitch } = recoverFoot(f, swing);
  const strength = run * p.walk;
  const front = clamp(p.stepZ ?? 1, -1, 1);
  out.lift = strength * heel * (0.25 + 0.076 * Math.abs(front));
  out.pitch = strength * pitch * (0.48 + 0.52 * Math.abs(front));
  out.pullBack = strength * trail * (0.076 + 0.102 * Math.max(0, front));
  // Short, driving recoveries under the heavier bodies. The two lighter
  // fighters pull the heel closer to the seat and lead with the knee.
  // Blend out before a planted attack takes ownership of the foot.
  const flight = smooth((run - 0.19) / 0.54) * (1 - smooth((p.wind || 0) * 2));
  if (id === "female" || id === "attack") {
    const tuck = flight * 4 * f * (1 - f) * Math.max(0, front);
    out.lift *= 1 + ((id === "female" ? 0.136 : 0.093) + 0.135 * lane) * tuck;
    out.pullBack *= 1 + 0.173 * tuck;
  } else if (id === "armored" || id === "colossal") {
    out.pullBack *= 1 - flight * (id === "armored" ? 0.159 : 0.287);
    out.pitch *= 1 - flight * 0.109;
  }
  recoverHeel(id, p, out, edge, angle, travel, weight);
}

// Let the pelvis settle *after* the sole arrives. The opposite shoulder
// follows with a short delay, and the skull counter-rotates to hold aim.
const loadCycle = motionTrack(
  {
    land: [
      [0, 0.19],
      [0.16, 0],
      [0.29, 0.48],
      [0.4, 1],
      [0.66, 0],
      [0.79, 0.48],
      [0.9, 1],
      [1, 0.19],
    ],
    carry: [
      [0, -1],
      [0.28, 0.13],
      [0.5, 1],
      [0.78, -0.13],
      [1, -1],
    ],
  },
  { loop: true },
);
const load = {};

// Additional torso, arm pump, elbow curl, shoulder lag, lateral sway.
// Values describe motion in the fighter's own space, independent of size.
const builds = {
  attack: { lean: 0.245, pump: 0.84, curl: 1.27, delay: 0.19, sway: 0.08 },
  armored: { lean: 0.31, pump: 0.65, curl: 1.08, delay: 0.31, sway: 0.13 },
  female: { lean: 0.15, pump: 0.56, curl: 1.39, delay: 0.14, sway: 0.072 },
  war: { lean: 0.13, pump: 0.48, curl: 0.74, delay: 0.26, sway: 0.07 },
  beast: { lean: 0.12, pump: 0.58, curl: 0.58, delay: 0.49, sway: 0.132 },
  colossal: { lean: 0.087, pump: 0.4, curl: 0.45, delay: 0.55, sway: 0.168 },
};

// A pursuer moves differently from a fighter circling in the duel.
// Enter over the lead shoulder and let the near guard travel with it.
function pursuit(m, p, free, land, carry) {
  const { walk = 0, phase = 0, run = 0, hit = 0 } = p;
  if (!p.pursuit || !walk) return;
  const { id } = m;
  const { hips, spine, chest, neck, head } = m.bones;
  const weight =
    p.pursuit *
    free *
    (1 - hit) *
    smooth(walk / (id === "colossal" ? 0.49 : 0.84)) *
    (1 - smooth((run - 0.31) / 0.69));
  if (!weight) return;
  const boxer = id === "attack",
    martial = id === "female",
    heavy = id === "armored";
  const giant = id === "colossal",
    thrower = id === "beast";
  const { pitch, crouch, stance } = approach[id];
  const turn = Math.sin(phase - (heavy ? 0.341 : giant ? 0.513 : 0.208));
  const settle = Math.cos(2 * phase - 0.75);
  hips.position.y -= weight * crouch * (0.63 + 0.37 * land);
  hips.position.x += carry * weight * (heavy ? 0.045 : giant ? 0.059 : 0.023);
  hips.rotation.y += weight * (0.49 * stance - 0.152 * turn);
  hips.rotation.x += weight * 0.29 * pitch;
  spine.rotation.x += weight * (0.48 * pitch + 0.034 * settle);
  spine.rotation.y += weight * (0.21 * stance + 0.117 * turn);
  chest.rotation.y += weight * (0.32 * stance + 0.132 * turn);
  chest.rotation.x += weight * (0.23 * pitch + 0.052 * land);
  chest.rotation.z += weight * (heavy ? 0.096 : -0.03) * carry;
  neck.rotation.y -= weight * 0.41 * stance;
  neck.rotation.x -= weight * (0.47 * pitch + 0.075 * land);
  head.rotation.y -= weight * (0.54 * stance + 0.097 * turn);
  head.rotation.x -= weight * (0.413 * pitch + 0.033 * settle);
  for (const { s, arm, fore, hand } of m.sides) {
    if (martial || (id === "war" && s > 0)) continue;
    const beat = s * turn;
    const ahead = Math.max(0, -beat);

    if (boxer || heavy) {
      const front = boxer ? s < 0 : s > 0;
      // Keep a fist posted and load the other beside the ribs. The
      // charging fighter leads with the plated shoulder.
      const drive = heavy ? (front ? 0.38 : 0.61) : front ? 0.367 : 0.341;
      const angle = heavy ? (front ? -0.061 : 0.481) : front ? -0.872 : -0.413;
      arm.rotation.x = lerp(arm.rotation.x, angle + beat * drive, weight);
      arm.rotation.y -= weight * s * (0.22 + 0.24 * ahead);
      arm.rotation.z += weight * s * (heavy ? 0.225 : 0.124);
      const curl = heavy ? (front ? 1.42 : 0.72) : front ? 1.82 : 1.68;
      fore.rotation.x = lerp(fore.rotation.x, -curl - 0.293 * ahead, weight);
      hand.rotation.x -= weight * (0.11 + 0.092 * beat);
    } else if (thrower) {
      // The elbow trails the shoulder. Keep the long radius nearly
      // vertical until the wrist travels past the advancing thigh.
      const swing = s * Math.sin(phase - 0.681);
      arm.rotation.x = lerp(arm.rotation.x, 0.064 + 0.308 * swing, weight);
      arm.rotation.z = lerp(arm.rotation.z, -s * 0.072, weight);
      fore.rotation.x = lerp(fore.rotation.x, -0.271 - 0.133 * ahead, weight);
      hand.rotation.x += weight * 0.124 * s * Math.sin(phase - 1.014);
    } else {
      const hang = giant ? 0.46 : 0.59;
      const target = 0.199 + hang * beat;
      arm.rotation.x = lerp(arm.rotation.x, target, weight);
      arm.rotation.z += weight * s * 0.098;
      fore.rotation.x -= weight * 0.124 * (0.5 + ahead);
      hand.rotation.x += weight * 0.175 * s * Math.sin(phase - 0.942);
    }
  }
}

export function travelPose(m, p, free) {
  const { walk = 0, phase = 0, run = 0 } = p;
  if (!walk || !free) return;
  const { hips, spine, chest, neck, head } = m.bones;
  const stride = walk * free;
  const { land, carry } = loadCycle(phase / tau, load);
  const { id } = m;
  if (id === "jaw") {
    // Opposite palm and hind foot push the spine into a shallow S.
    // The visible crest leads the next paw while the chest pitches down.
    const coil = -stride * run;
    hips.rotation.y -= 0.071 * coil * Math.sin(phase);
    hips.position.y += 0.014 * coil * land;
    spine.rotation.y += 0.11 * coil * Math.sin(phase - 0.35);
    chest.rotation.z += 0.102 * coil * carry;
    chest.rotation.x += 0.056 * coil * (land - 0.38);
    neck.rotation.z -= 0.072 * coil * carry;
    head.rotation.y -= 0.071 * coil * Math.sin(phase - 0.61);
    return;
  }
  if (p.normal) {
    // Recover each heel at a different height on the uneven runs.
    const gait = m.profile.gait;
    const skip = gait === "Prance" || gait === "Scuttle";
    const lurch = stride * run * (skip ? 1 : 0.66);
    hips.position.y -= lurch * (0.014 + 0.051 * land * (1 + 0.35 * carry));
    spine.rotation.z += 0.084 * carry * lurch;
    chest.rotation.x += 0.118 * lurch * land;
    head.rotation.x -= 0.077 * lurch * land;
    return;
  }
  const body = builds[id];
  if (!body) return;
  const loaded =
    stride *
    smooth((walk - 0.24) / 0.54) *
    (id === "colossal" ? 0.84 : id === "beast" ? 0.26 : 0.43 + 0.57 * run);
  const ride = body.sway * loaded;
  const drive = stride * run;
  const lean = body.lean * drive * clamp(p.stepZ ?? 1, -0.52, 1);
  const twist = Math.sin(phase - body.delay) * (drive * 0.127 + 0.062 * loaded);
  // Keep a bent leg under the pelvis even at the long end of the stride.
  hips.position.x += 0.116 * ride * carry;
  hips.position.y += drive * (0.026 - 0.057 * land - 0.039 * Math.cos(phase * 2)) - 0.027 * land * loaded;
  const pace = footLane(m, p) * free * smooth((run - 0.14) / 0.78);
  // Higher during flight, lower when catching the next foot. Avoid
  // rolling the pelvis all the way out over a narrowing lane.
  const push = Math.max(0, Math.sin(phase * 2 - 0.15));
  hips.position.y += pace * (0.034 + 0.031 * land - 0.009 * Math.cos(2 * phase) - 0.027 * push * push);
  hips.position.x -= pace * 0.031 * carry;
  hips.rotation.z -= pace * 0.024 * carry;
  hips.rotation.y -= 0.115 * drive * Math.sin(phase);
  hips.rotation.z += 0.32 * ride * carry;
  hips.rotation.x += 0.32 * lean;
  spine.rotation.x += 0.47 * lean;
  spine.rotation.z -= ride * carry;
  chest.rotation.z += 0.43 * ride * Math.cos(phase - body.delay);
  chest.rotation.y += twist;
  chest.rotation.x += 0.21 * lean + 0.046 * land * loaded;
  neck.rotation.x -= 0.41 * lean;
  head.rotation.x -= 0.43 * lean + 0.025 * land * loaded;
  head.rotation.y -= 0.61 * twist;
  head.rotation.z += 0.68 * ride * carry;
  // The compression wave reaches the rib cage after contact. Keep
  // the gaze comparatively still as the pelvis catches the next foot.
  if (id !== "war" && p.link === undefined) {
    const running = smooth((run - 0.21) / 0.73);
    // A braced attack (especially a charge) already owns the weight
    // transfer. Let it take over before the striking shoulder commits.
    const moving = stride * running * (1 - smooth((p.wind || 0) * 2));
    const impact = moving * (land - 0.28);
    const rebound = moving * (0.5 - 0.5 * Math.cos(phase * 2 - 2 * body.delay - 0.81));
    const swing = moving * Math.sin(phase - body.delay - 0.29);
    const brace = id === "armored" ? 1.26 : id === "female" ? 0.58 : id === "colossal" ? 1.41 : 1;
    hips.rotation.z += 0.037 * swing;
    spine.rotation.x += brace * (0.049 * impact - 0.028 * rebound);
    chest.rotation.z -= 0.053 * swing;
    chest.rotation.y += 0.064 * swing;
    neck.rotation.x -= brace * (0.036 * impact - 0.022 * rebound);
    head.rotation.z += 0.021 * swing;
    head.rotation.y -= 0.049 * swing;
  }
  for (const { s, arm, fore, hand } of m.sides) {
    if ((id === "war" && s > 0) || id === "female") continue;
    const swing = s * Math.sin(phase - body.delay);
    const trail = s * Math.sin(phase - 2 * body.delay);
    // On a sprint the rear elbow drives well behind the ribs. The fist
    // travels on a narrower track on the forward half of the pump.
    const forward = Math.max(0, -swing);
    const wide = id === "armored" || id === "beast";
    const power = id === "colossal" ? loaded : drive;
    const shoulder = 0.22 + body.pump * swing;
    arm.rotation.x = lerp(arm.rotation.x, shoulder, power);
    arm.rotation.z += s * power * ((wide ? 0.19 : 0.095) + 0.096 * trail);
    arm.rotation.y -= s * power * 0.29 * forward;
    fore.rotation.x = lerp(fore.rotation.x, -body.curl - 0.29 * forward, power);
    hand.rotation.x += 0.138 * power * trail;
  }
  pursuit(m, p, free, land, carry);
}
