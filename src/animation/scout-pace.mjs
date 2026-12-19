// The stick controls speed, while the ankle needs a distance per stride.
// A shorter cycle also spends more of its time in support. Walking
// includes double support, with the weight passing over the planted boot.
import { clamp, deltaAngle, decay, lerp, pi, smooth, tau } from "../shared.mjs";
import { soleLength } from "./scout-sole.mjs";
import { curve, motionTrack } from "./tracks.mjs";

// Metres ahead at heel strike, fraction of the cycle at toe-off,
// and angular travel per metre all describe the same sprint.
export const touchdown = 0.34,
  pushOff = 0.21,
  sprintRate = 1.49,
  sprintLength = tau / sprintRate;
const stanceDistance = pushOff * sprintLength;
const distance = curve([
  [0, 0.42],
  [0.5, 0.71],
  [1.4, 1.47],
  [2, 1.75],
  [3.2, 2.23],
  [4.8, 2.94],
  [6.7, 3.75],
  [8.6, sprintLength],
]);

export function samplePace(f, p, input, dt) {
  const stick = Math.hypot(input?.x || 0, input?.z || 0);
  if ((!stick || stick >= 0.97) && !f.cadence) return;
  const speed = Math.hypot(p.vel.x, p.vel.z);
  const requested =
    p.ground && !p.stun && !p.skate && !p.dash && !p.pass && !p.cable && !p.land
      ? smooth(stick / 0.05) * (1 - smooth((stick - 0.86) / 0.11)) * smooth(speed / 0.37)
      : 0;
  if (!requested && !f.cadence) return;
  const start = !f.cadence && f.run < 0.035 && f.weight < 0.02;
  const c = (f.cadence ??= { amount: 0, speed, along: 1, across: 0, entry: start ? 1 : 0 });
  c.amount = lerp(c.amount, requested, decay(requested ? 13 : 11, dt));
  c.weight = smooth(c.amount);
  if (!requested && c.weight < 0.001) {
    f.cadence = null;
    return;
  }
  if (requested) {
    const gain = decay(18, dt);
    c.speed = lerp(c.speed, speed, gain);
    // At a walking pace it is possible to face one way and step
    // sideways or back. Resolve the step in the pelvis' local axes.
    const x = Math.sin(f.yaw),
      z = -Math.cos(f.yaw);
    c.along = lerp(c.along, (x * p.vel.x + z * p.vel.z) / speed, gain);
    c.across = lerp(c.across, (z * p.vel.x - x * p.vel.z) / speed, gain);
  }
  // Shorten a side step before the trailing foot crosses the lead.
  const stride = distance(c.speed);
  const span = stride / (1 + ((stride * c.across) / 0.75) ** 4) ** 0.25;
  const blend = Math.max(smooth(c.entry), c.weight);
  c.entry = Math.max(0, c.entry - dt / 0.31);
  c.span = lerp(sprintLength, span, blend);
  c.support = lerp(pushOff, Math.min(0.602, 0.824 / span), blend);
  if (start) {
    // The first boot is already beneath the belt. Start in single
    // support and let the free boot pass it before either touches down.
    f.gait = Math.round(f.gait / pi) * pi + 0.328 * tau * c.support;
  }
  c.walk = 1 - smooth((c.speed - 1.55) / 1.5);
  c.extend = smooth((c.speed - 1.35) / 6.97);
}

// One toe offset in the rig's rest frame. Use the same splay as the
// ankle solver so rotating the foot doesn't walk the tip in a circle.
export const stepSplay = 0.094;
const tipX = soleLength * Math.sin(stepSplay);
const tipZ = soleLength * Math.cos(stepSplay);

// Capture the point where the forward foot is about to land. Aim into
// the new lane during the swing. Once the heel is down it can't chase
// the hips around a corner. Hold the mark in street coordinates.
export function trackStep(f, p, dt) {
  const phase = f.gait / tau;
  const index = Math.floor(phase * 2 + 0.26);
  const u = phase - index * 0.5;
  const fast =
    f.running &&
    !f.cadence &&
    !f.action &&
    !f.paceChange &&
    p.ground &&
    f.weight < 0.08 &&
    f.run > 0.69 &&
    !p.land &&
    !p.stun &&
    !p.cable &&
    !p.skate &&
    !p.pass;
  const locked = f.cutback?.age < 0.076 && !f.cutback.cancel && f.cutback.side !== f.plant?.side;
  if ((!fast && !locked) || (f.plant?.release && f.plant.index === index)) {
    // Freeze the correction in belt space before fading it. A jet or
    // release may move the belt well beyond the reach of the leg.
    f.aimStep = 0;
    if (f.plant) {
      const mark = f.plant;
      mark.release = (mark.release || 0) + dt;
      if (mark.release >= 0.084) f.plant = null;
    }
    return;
  }
  if (fast) {
    const heading = Math.atan2(p.vel.x, -p.vel.z);
    const yaw = heading + deltaAngle(heading, f.lane) * 0.43;
    const turn = clamp(deltaAngle(f.yaw, yaw), -0.68, 0.68);
    f.aimStep = lerp(f.aimStep || 0, turn, decay(39, dt));
    const mark = (f.plant ??= {});
    if (mark.index !== index || mark.u < -0.023) {
      mark.index = index;
      mark.side = index % 2 ? -1 : 1;
      mark.x = p.pos.x;
      mark.z = p.pos.z;
      const lead = f.aimStep * mark.side;
      mark.yaw = f.yaw + mark.side * (lead < 0 ? lead : Math.min(0.196, lead * 0.63));
      mark.u = u;
      mark.release = 0;
    }
  }
  const mark = f.plant;
  if (!mark) return;
  mark.dx = mark.x - p.pos.x;
  mark.dz = mark.z - p.pos.z;
  mark.facing = f.yaw;
  mark.phase = phase - mark.index * 0.5;
}

// Convert back into the current belt frame. A foot approaching the
// outside of the hip rolls free instead of crossing the other shin.
export function plantedStep(a, b, boot, width, scale, load) {
  if (!a || a.side !== b.s || !load) return width;
  const u = a.phase;
  const yaw = a.facing,
    r = a.yaw - yaw;
  const x = b.s * (width + tipX);
  const z = (touchdown - a.u * sprintLength) / scale + tipZ;
  const dx = a.dx / scale,
    dz = a.dz / scale;
  const across = x * Math.cos(r) - z * Math.sin(r) - Math.cos(yaw) * dx - Math.sin(yaw) * dz;
  const along = x * Math.sin(r) + z * Math.cos(r) + Math.sin(yaw) * dx - Math.cos(yaw) * dz;
  const target = b.s * across - tipX;
  const reach = along - tipZ;
  const w =
    load * (1 - smooth(a.release / 0.084)) * smooth((u + 0.13) / 0.106) * (1 - smooth((u - 0.184) / 0.117));
  boot.z += w * (reach - (touchdown - u * sprintLength) / scale);
  return lerp(width, clamp(target, -0.252, 0.495), w);
}

// Swing time, from the toe leaving the ground to the next heel strike.
// Keep the heel low on a walk. A jog gathers the ankle under the knee
// before the leg unfolds. Drop the heel before rolling onto the toe.
const walk = motionTrack({
  y: [
    [0, 0.129],
    [0.21, 0.228],
    [0.52, 0.185],
    [0.83, 0.162],
    [1, 0.129],
  ],
  pitch: [
    [0, 0.43],
    [0.2, 0.62],
    [0.55, 0.063],
    [0.81, -0.16],
    [1, 0],
  ],
});
const slow = {};

export function shortenStep(c, u, boot) {
  const support = c.span * c.support;
  const start = support * (touchdown / stanceDistance);
  const blend = c.weight * (1 - c.extend);
  const straight = Math.max(0, c.along);
  const recovery = (1 - c.walk) * (0.39 + 0.61 * c.extend);
  if (u <= c.support) {
    boot.z = start - u * c.span;
    boot.pitch *= lerp(1, (0.43 / 0.56) * straight, c.weight * (1 - recovery));
    boot.y = lerp(boot.y, 0.129, c.weight * (1 - recovery));
  } else {
    const t = (u - c.support) / (1 - c.support);
    walk(t, slow);
    // Match the backward tangential velocity at both ends of the
    // swing so the boot doesn't snap forward at touchdown.
    const follow = c.span * (1 - c.support) * t * (1 - t) * (1 - 2 * t);
    const z = start - support * (1 - smooth(t)) - follow;
    const scale = support / stanceDistance;
    boot.z = lerp(boot.z * scale, z, blend);
    boot.y = lerp(boot.y, slow.y, c.weight * (1 - recovery));
    boot.pitch = lerp(boot.pitch, slow.pitch * straight, c.weight * (1 - recovery));
  }
}
