import { Quaternion } from "three";
import { V, clamp, deltaAngle, lerp, pi, smooth } from "../shared.mjs";
import { groundHeight, pinBoot } from "./terrain.mjs";
import { sprintRate } from "./scout-pace.mjs";
import { sole, solePoint } from "./scout-sole.mjs";
import { groundResponse } from "../game/traversal.mjs";

// A contact can arrive faster than the sprint. Match the first
// crossing to ground speed, keeping a limit on the recovery cadence.
export function landingSpeed(speed, run = 0) {
  return Math.min(speed, 10.3 + 5.8 * run);
}
function effort(input) {
  return Math.hypot(input?.x || 0, input?.z || 0);
}
export function startLanding(f, p, input, dt) {
  const v = p.vel,
    speed = Math.hypot(v.x, v.z);
  const along = v.x * Math.sin(f.yaw) - v.z * Math.cos(f.yaw);
  const run = smooth((effort(input) - 0.12) / 0.59) * smooth((along - 2.1) / 5);
  // The front boot already passed through the arc in mid-air.
  // Resume the running clock at its contact, never mid-stride.
  if (run > 0.5 && f.weight > 0.8) {
    const touchdown = (p.plant === 1 ? 0 : pi) + (0.036 - dt * landingSpeed(speed, run)) * sprintRate;
    f.gait += deltaAngle(f.gait, touchdown);
    if (f.gait < 0) f.gait += 2 * pi;
  }
  // The controller eases velocity towards the requested ground speed.
  // Integrate the exponential tail for the stopping spot, then
  // let the body travel over it.
  const coast = dt > 0 ? dt / Math.expm1(groundResponse * dt) : 1 / groundResponse;
  const yaw = pi - f.yaw;
  return {
    landingYaw: yaw,
    x: p.pos.x + coast * v.x,
    z: p.pos.z + coast * v.z,
    on: 1,
    run,
    speed,
    depth: 0.26 + 0.74 * p.compression,
    lead: p.plant,
  };
}
export function stepLanding(f, p, input, dt) {
  const stop = f.approach?.stop;
  if (!stop) return;
  if (!p.ground || p.pass || p.stun || p.skate || p.swing || p.kick || effort(input) > 0.18)
    stop.on = Math.max(0, stop.on - dt * 8.5);
}

export function runningLanding(f) {
  const run = f?.approach?.stop?.run;
  return run ? run * smooth(f.unplant) * (1 - smooth((f.landing - 0.093) / 0.15)) : 0;
}

const forward = new V(),
  left = new V(),
  up = new V(0, 1, 0),
  right = new V(1, 0, 0);
const goal = new V(),
  pt = new V(),
  normal = new V(),
  axis = new V();
const flat = new Quaternion(),
  orient = new Quaternion(),
  tilt = new Quaternion();
function pin(m, p, leg, g, weight, x, z, yaw, lift, pitch, bend) {
  const scale = m.root.scale.y;
  const dx = x - p.pos.x,
    dz = z - p.pos.z;
  // Read the same roof patch as the rest of the terrain pass.
  const span = 0.12;
  normal
    .set(
      groundHeight(g, dx - span, dz) - groundHeight(g, dx + span, dz),
      2 * span,
      groundHeight(g, dx, dz - span) - groundHeight(g, dx, dz + span),
    )
    .normalize();
  flat.setFromAxisAngle(up, yaw);
  orient.setFromUnitVectors(up, normal).multiply(flat).multiply(tilt.setFromAxisAngle(right, pitch));
  // Roll about the ball of the boot. Pin the tread, so raising the
  // heel does not move the contact point across the tiles.
  const toe = sole.at(-2);
  axis.set(toe[0], toe[1], toe[2]).applyQuaternion(flat);
  axis.sub(solePoint(pt, toe, bend).applyQuaternion(orient)).multiplyScalar(scale);
  goal.set(x + axis.x, p.pos.y, z + axis.z);
  let y = -Infinity;
  for (const sample of sole) {
    solePoint(pt, sample, bend).applyQuaternion(orient).multiplyScalar(scale);
    y = Math.max(y, groundHeight(g, goal.x + pt.x - p.pos.x, goal.z + pt.z - p.pos.z) - pt.y);
  }
  goal.y += y + lift;
  leg.toeFlex = lerp(leg.toeFlex || 0, bend, weight);
  if (leg.forefoot) leg.forefoot.rotation.x = -leg.toeFlex;
  pinBoot(leg, goal, orient, weight, 0.012, 0.47);
}

export function landingFeet(m, p, action) {
  const f = p.flightState,
    stop = f?.approach?.stop;
  if (!stop || !stop.on || stop.run >= 1) return;
  const g = f.footing,
    t = f.landing,
    phase = t / p.impactDuration;
  const slope = Math.max(g?.pitchX || 0, g?.pitchZ || 0);
  const strength =
    (1 - smooth(g.balance || 0)) *
    smooth(stop.on) *
    smooth(f.unplant) *
    (1 - stop.run) *
    (1 - smooth(action / 0.4)) *
    (1 - smooth((slope - 0.24) / 0.55)) *
    (1 - smooth((phase - 0.79) / 0.21));
  if (strength < 0.001) return;
  const { landingYaw: yaw, depth, lead } = stop;

  forward.set(Math.sin(yaw), 0, Math.cos(yaw));
  left.set(forward.z, 0, -forward.x);
  const distance = (stop.x - p.pos.x) * forward.x + (stop.z - p.pos.z) * forward.z;
  const lateral = clamp((stop.x - p.pos.x) * left.x + (stop.z - p.pos.z) * left.z, -0.09, 0.09);
  const travel = clamp(distance, -0.08, 0.277);
  const base = 0.138 + depth * 0.033;
  const drive = smooth(stop.speed / 6);
  for (const leg of m.sides) {
    const front = leg.s === lead;
    const hit = front ? 0.046 : 0.098;
    const weight = strength * smooth((t + 0.009) / hit);
    // First collect the rear foot, then pivot the loaded sole into
    // its quiet guard. Each foot moves while the other bears weight.
    const step = front ? smooth((phase - 0.69) / 0.22) : smooth((phase - 0.38) / 0.29);
    const lift = 4 * step * (1 - step);
    const arrive = front ? 0 : drive * (1 - smooth(t / 0.12));
    const heel = front
      ? (0.13 + 0.16 * smooth((depth - 0.58) / 0.33)) * (1 - smooth(t / 0.093))
      : drive * (0.16 + 0.36 * depth) * smooth(t / 0.125) * (1 - smooth((phase - 0.4) / 0.29));
    const track = leg.s * lerp(base, 0.149, step) + lateral;
    const heelUp = front ? 0.026 : 0.116;
    const offset =
      travel +
      lerp(front ? 0.042 + 0.043 * depth : -0.126 - drive * (0.092 + 0.174 * depth), 0.025 * leg.s, step);
    pin(
      m,
      p,
      leg,
      g,
      weight,
      p.pos.x + left.x * track + forward.x * offset,
      p.pos.z + left.z * track + forward.z * offset,
      yaw + leg.s * lerp(front ? 0.141 : 0.24, 0.14, step),
      lift * heelUp + 0.079 * depth * arrive,
      heel + 0.15 * lift,
      0.81 * heel,
    );
  }
}

// One tread per pot. Reach with the leading knee while the body is
// still approaching, then bring the unloaded boot under the other hip.
// During the step back around, use each boot's independent heading.
export function precisionFeet(m, p, action) {
  const f = p.flightState;
  const g = f?.footing;
  if (!g?.landingSite) return;
  const top = g.landingSite;
  const gap = Math.max(0, p.pos.y - top.h);
  const range = Math.hypot(top.x - p.pos.x, top.z - p.pos.z);
  const near = 1 - smooth((range - 0.56) / 3.1);
  const weight = smooth(g.balance) * near * (1 - smooth(action / 0.26)) * (1 - smooth((gap - 0.29) / 1.26));
  if (!weight) return;
  const pivot = g.turn;
  const stop = f.approach?.stop;
  const turn = smooth(pivot?.weight || 0);
  const depth = smooth((range - 0.14) / 0.47);
  const seat = g.seat;
  m.bones.hips.position.y -= weight * (0.047 + 0.094 * depth) * (1 - turn);
  const xAxis = top.w > top.d;
  for (const leg of m.sides) {
    const { s } = leg;
    const leading = (stop?.lead ?? p.plant) === s;
    const index = s === 1 ? 1 : 0;
    const yaw = pi - lerp(f.yaw, pivot?.angle[index] ?? f.yaw, turn);
    const lx = Math.cos(yaw) * s;
    const lz = -Math.sin(yaw) * s;
    const along = xAxis ? lx : lz;
    const across = xAxis ? lz : lx;
    const swing = pivot?.step === index ? pivot.lift * turn : 0;
    const reaching = 1 - smooth(seat / 0.251);
    const width = 0.212 * Math.tanh(2.1 * along);
    const offset = clamp(across * 0.139, -0.13, 0.13);
    // Each cap has 21 cm of radius. Centre the ball of the boot
    // over the support, allowing the heel to trail off the rim.
    const x = top.x + (xAxis ? width : offset) - 0.062 * Math.sin(yaw);
    const z = top.z + (xAxis ? offset : width) - 0.062 * Math.cos(yaw);
    const reach = Math.min(
      1,
      (0.405 + 0.128 * depth) / Math.max(0.001, Math.hypot(x - p.pos.x, z - p.pos.z)),
    );
    const toe = leading ? 0.21 * reaching : 0.6 * (1 - smooth(seat / 0.42));
    const lift = swing * 0.103 + (leading ? 0.022 * depth : 0.169 * reaching);
    pin(
      m,
      p,
      leg,
      g,
      weight * (leading ? 1 : 0.18 + 0.82 * smooth(seat / 0.225)),
      lerp(p.pos.x, x, reach),
      lerp(p.pos.z, z, reach),
      yaw + 0.115 * s,
      lift,
      toe + 0.23 * swing,
      toe * 0.68,
    );
  }
}
