import { V, pi, clamp, sat, lerp, smooth, decay, deltaAngle } from "../shared.mjs";
import { advanceFlight, strikeDuration } from "./flight.mjs";
import { launch, limit } from "../world/ward.mjs";
import { horizontal, facing } from "../characters/giant.mjs";
import { beginMove, performMove, resetMoves, tickMoves, cancelApproach } from "./skills.mjs";
import { absorb, balance, loseBalance, resetBalance, pilotMotion } from "../animation/acrobatics.mjs";
import {
  blendTraversal,
  breakLine,
  flightCeiling,
  resetTraversal,
  startSlide,
  steerSlide,
  takeOff,
  trimFlight,
} from "./traversal.mjs";
import { pinLine, reelPin } from "../ui/sightline.mjs";
import { gateReel } from "./trial.mjs";
import { livingLegs } from "../animation/stride-contact.mjs";
import { sweepScenery } from "../world/scenery.mjs";
import { guidedPoint, locatePart, reelPart, downed, partExit, proneOpening, clearLane } from "./zones.mjs";
import { hitPart } from "../animation/injury.mjs";
import { stopCut } from "./nape.mjs";
const { sin, cos, abs, atan2, max, min } = Math;
export function pilot() {
  const p = {
    pos: launch.clone(),
    vel: new V(),
    yaw: 0,
    view: 0,
    pitch: 0,
    free: false,
    hookAssist: true,
    guided: false,
    handSteered: false,
    lookHold: 0,
    health: 100,
    gas: 100,
    tired: false,
    ground: true,
    floor: launch.y,
    invuln: 0,
    stun: 0,
    phase: 0,
    air: 0,
    lean: 0,
    dash: 0,
    cd: 0,
    reload: 0,
    swing: 0,
    grip: 0,
    hookTime: 0,
    boost: 0,
    cable: "",
    side: 1,
    roof: [null, null],
    dir: 1,
    ready: false,
    precision: false,
    focus: 0,
    contact: 0,
    dist: 0,
    zone: 0,
    zonePoint: new V(),
    zoneAxis: new V(),
    angle: 0,
    intent: 0,
    barrier: 0,
  };
  resetBalance(p);
  resetMoves(p);
  return p;
}
const eye = new V();
function survey(p, e, district) {
  const x = p.pos.x - e.pivot.x,
    z = p.pos.z - e.pivot.z;
  p.angle = deltaAngle(e.yaw, atan2(x, z));
  const point = guidedPoint(p, e);
  p.dist = Math.hypot(p.pos.x - point.x, p.pos.y + 0.92 - point.y, p.pos.z - point.z);
  if (p.zone || downed(e)) {
    const front = (p.pos.x - point.x) * p.zoneAxis.x + (p.pos.z - point.z) * p.zoneAxis.z;
    const active = !e.fall || (p.dist < 5.6 && proneOpening(p, e, district));
    p.ready =
      active &&
      !!e.hp &&
      !p.stun &&
      !p.reload &&
      !(e.refractory?.[p.zone] > 0) &&
      p.dist < (p.ready ? 4.51 : 4.06) &&
      (front > 0.04 || (!p.zone && e.nape.y > e.pivot.y && p.pos.y > point.y - 1)) &&
      clearLane(district, eye.set(p.pos.x, p.pos.y + 0.92, p.pos.z), point);
    p.precision = p.ready && p.dist < 2.83 && (front > p.dist * 0.64 || !p.zone);
    return;
  }
  // Hysteresis keeps the prompt stable when a crouching target suddenly lifts its head.
  const grace = p.ready ? 0.62 : 0;
  p.ready =
    e.hp > 0 &&
    !e.covered &&
    p.stun === 0 &&
    p.reload === 0 &&
    p.dist < (e.low ? 4.3 : 4.65 + e.h * 0.033) + grace &&
    abs(p.angle) > (e.low ? 1.92 : 2.07) - grace * 0.15;
  p.precision = p.ready && abs(p.angle) > 2.66 && p.dist < 3.48 + e.h * 0.014;
}
function hook(g, p, e, input, dt) {
  const { pos, vel } = p;
  let x = pos.x - e.pivot.x,
    z = pos.z - e.pivot.z;
  const r = max(0.01, Math.hypot(x, z)),
    rad = new V(x / r, 0, z / r),
    tangent = new V(z / r, 0, -x / r);
  if (p.cable !== "titan") {
    p.hookTime = 0;
    p.cable = "titan";
    p.dir = input.x ? Math.sign(input.x) : abs(p.angle) < 0.24 ? p.side : Math.sign(p.angle);
    p.side = -p.dir;
    g.emit("grapple");
  }
  p.hookTime += dt;
  if (abs(input.x) > 0.42) p.dir = Math.sign(input.x);
  if (p.zone || downed(e)) return reelPart(g, p, e, input, dt);
  const rear = smooth((abs(p.angle) - 1.67) / 1.16);
  const radius = lerp(e.h * (e.low ? 0.258 : 0.246) + 2.42, e.low ? 3.09 : 2.78 + e.h * 0.053, rear);
  const excess = r - radius;
  const near = 1 - smooth((excess - 1.5) / 25);
  const cruise = (1 + input.z * 0.19) * (1 + 0.25 * (g.swarm?.ranks[1] || 0));
  const speed = (p.boost > 0 ? 52 : 34) * cruise;
  const rate = lerp(2.53, 0.59, rear);
  const desiredSide = near * min(r * rate, 22.5) * p.dir * cruise;
  const desired = -clamp(excess * (excess > 0 ? 4.25 : 12), -22, speed);
  const wish = rad.multiplyScalar(desired).addScaledVector(tangent, desiredSide);
  wish.addScaledVector(e.vel, near * 0.81);
  const correction = decay(near > 0.66 ? 13 : 7.1, dt);
  vel.x = lerp(vel.x, wish.x, correction);
  vel.z = lerp(vel.z, wish.z, correction);
  // Rise on the way in. Near the anchor use the swing's momentum to clear the shoulder.
  let target = e.nape.y - 0.94 + sin(min(1, p.hookTime / 1.32) * pi) * 2.43;
  target += (1 - rear) * near * (e.low ? 2.88 : 1.48);
  if (e.low) target += rear * 1.69;
  if (r > 13) target = max(target, min(18.5, 4.2 + (r - 11) * 1.41));
  let safe = target;
  if (g.forest) g.district.skirt(pos, vel, p.dir);
  else
    for (let i = 1; i <= 5; i++) {
      let interval = i * 0.084,
        dx = vel.x * interval,
        dz = vel.z * interval;
      safe = max(safe, g.district.surface(pos.x + dx, pos.z + dz, 0.53) + 1.35);
    }
  let lift = clamp((safe - pos.y) * (safe > target ? 8 : 4.32), -26, 39);
  vel.y = lerp(vel.y, lift, decay(9.1, dt));
  p.lean = lerp(p.lean, p.dir * near, decay(7, dt));
}
function grappleRoofs(g, p, input, dt, f, r) {
  const { pos, vel } = p;
  let active = 0,
    target = new V();
  for (let i = 0; i < 2; i++) {
    const held = i === 0 ? input.left : input.right;
    if (!held) {
      p.roof[i] = null;
      continue;
    }
    // A lost ridge releases its cable. A held hook can catch the exposed floor.
    const hook = p.roof[i];
    if (hook?.building && hook.y > g.district.surface(hook.x, hook.z) + 0.2) p.roof[i] = null;
    if (!p.roof[i] || horizontal(pos, p.roof[i]) < 2.3) {
      p.roof[i] = g.district.tether(pos, p.view, p.pitch, i * 2 - 1);
      if (p.roof[i]) g.emit("roof");
    }
    if (p.roof[i]) {
      target.add(p.roof[i]);
      active++;
    }
  }
  if (!active) return false;
  target.multiplyScalar(1 / active);
  if (p.cable !== "roof") p.hookTime = 0;
  p.cable = "roof";
  p.hookTime += dt;
  let delta = target.clone().sub(pos),
    distance = delta.length();
  const axis = delta.normalize(),
    pull = vel.dot(axis),
    tang = vel.clone().addScaledVector(axis, -pull);
  // Take slack out of the cable without erasing velocity across it.
  const reel = clamp(distance * 2.3, 9, 33) * (0.97 + 0.36 * input.z);
  vel.addScaledVector(axis, (reel - pull) * decay(7, dt));
  vel.addScaledVector(r, 29 * dt * input.x).addScaledVector(f, 22 * dt * input.z);
  vel.addScaledVector(tang, -decay(0.81, dt));
  let alt = max(1, target.y + 5.2 - pos.y);
  let vertical = clamp(alt * 3.36, -14, 29);
  if (pos.y > target.y + 7.5) vertical = -11;
  vel.y = lerp(vel.y, vertical, decay(7, dt));
  p.lean = lerp(p.lean, input.x || Number(!!p.roof[1]) - Number(!!p.roof[0]), decay(7, dt));
  return true;
}
// A scout is light compared with a falling Titan. Resolve the scout's
// capsule against each link without disturbing the heavier body's motion.
// These contacts can carry or push the scout, but never change hit points.
function crossFallen(g, p, next) {
  const { pos, vel } = p;
  let floor = 0;
  for (const body of g.falls) {
    // Give the finishing pass room to clear the nape.
    if (body.age < 0.12 || body.e.dead > 6.16) continue;
    const { box } = body;
    if (
      next.x < box.min.x ||
      next.x > box.max.x ||
      next.z < box.min.z ||
      next.z > box.max.z ||
      next.y > box.max.y + 0.51 ||
      next.y + 1.9 < box.min.y
    )
      continue;
    for (const c of body.contacts) {
      const dx = next.x - c.at.x,
        dz = next.z - c.at.z,
        r = c.r + 0.29;
      const across = dx * dx + dz * dz;
      if (across >= r * r) continue;
      const skin = Math.sqrt(r * r - across);
      const top = c.at.y + skin - 0.29;
      if (pos.y > top - (p.ground ? 0.53 : 0.34) && skin > r * 0.39) {
        floor = max(floor, top);
        continue;
      }
      const dy = clamp(c.at.y, next.y + 0.29, next.y + 1.51) - c.at.y;
      if (dy * dy + across >= r * r) continue;
      const length = Math.sqrt(across);
      const nx = length > 1e-5 ? dx / length : 1,
        nz = length > 1e-5 ? dz / length : 0;
      const push = min(0.29, Math.sqrt(r * r - dy * dy) - length);
      const x = next.x + nx * push,
        z = next.z + nz * push;
      if (g.district.surface(x, z, 0.29) > max(pos.y, next.y) + 0.27) continue;
      next.x = x;
      next.z = z;
      const carry = lerp(c.a.v.x, c.b.v.x, c.t) * nx + lerp(c.a.v.z, c.b.v.z, c.t) * nz;
      const closing = vel.x * nx + vel.z * nz - clamp(carry, -12, 12);
      if (closing < 0) {
        vel.x -= nx * closing;
        vel.z -= nz * closing;
      }
    }
  }
  return floor;
}
const sceneryEnd = new V();
function collision(g, p, e, dt, cutting = false) {
  let { pos, vel } = p;
  let x = pos.x + vel.x * dt,
    z = pos.z + vel.z * dt,
    y = pos.y + vel.y * dt;
  // Sweep both horizontal axes separately so that glancing contacts slide.
  let old = p.floor,
    step = p.ground ? 0.55 : 0.29;
  let wallX = g.district.surface(x, pos.z, 0.29),
    wallZ = g.district.surface(pos.x, z, 0.29);
  if (g.district.trunks) {
    const slide = g.district.slide(pos, vel, x, z);
    if (slide) [x, z] = slide;
  } else if (wallX > max(pos.y, y) + step) {
    x = pos.x;
    vel.x = 0;
  }
  if (!g.district.trunks && wallZ > max(pos.y, y) + step) {
    z = pos.z;
    vel.z = 0;
  }
  if (g.district.surface(x, z, 0.29) > max(pos.y, y) + step) {
    x = pos.x;
    z = pos.z;
    vel.x = vel.z = 0;
  }
  for (const obstacle of g.swarm?.units || (e ? [e] : [])) {
    if (
      (cutting && obstacle === e) ||
      !obstacle.hp ||
      obstacle.fall ||
      y >= obstacle.pos.y + obstacle.h * (obstacle.low ? 0.58 : 0.862)
    )
      continue;
    if (y < obstacle.pos.y + obstacle.h * 0.61) {
      sceneryEnd.set(x, y, z);
      livingLegs(p, obstacle, sceneryEnd);
      x = sceneryEnd.x;
      z = sceneryEnd.z;
      if (y + 1.45 < obstacle.pos.y + obstacle.h * (obstacle.low ? 0.141 : 0.414)) continue;
    }
    if (
      obstacle.pose.rise ||
      (obstacle.low && (y > obstacle.h * 0.33 || y + 0.95 < obstacle.heart.y - obstacle.h * 0.13))
    )
      continue;
    const neck = !obstacle.low
      ? (p.pass?.move ? 1 : smooth(p.glide * 3)) * smooth((y / obstacle.h - 0.68) / 0.156)
      : 0;
    let c = obstacle.low
        ? obstacle.heart
        : neck
          ? obstacle.pos.clone().lerp(obstacle.pivot, neck)
          : obstacle.pos,
      dx = x - c.x,
      dz = z - c.z,
      h = max(0.001, Math.hypot(dx, dz));
    let width = obstacle.h * (obstacle.low ? 0.135 : 0.092 - neck * 0.05) + 0.22;
    if (h < width) {
      let a = c.x + (dx * width) / h,
        b = c.z + (dz * width) / h;
      if (g.district.surface(a, b, 0.29) <= y) {
        x = a;
        z = b;
      }
    }
  }
  let support = 0;
  if (g.falls.length) {
    const next = new V(x, y, z);
    support = crossFallen(g, p, next);
    x = next.x;
    z = next.z;
  }
  let radius = Math.hypot(x, z);
  if (radius > limit) {
    x *= limit / radius;
    z *= limit / radius;
    let d = (x * vel.x + z * vel.z) / limit;
    if (d > 0) {
      vel.x -= (x * d) / limit;
      vel.z -= (z * d) / limit;
    }
    if (g.district.treeAt?.(x, z, 0.29)) {
      x = pos.x;
      z = pos.z;
    }
  }
  sceneryEnd.set(x, y, z);
  const floor = sweepScenery(g.district, p, sceneryEnd);
  ({ x, y, z } = sceneryEnd);
  // A moving limb or a piece of cargo must not eject us through a wall
  // or hoist us to the top of a neighbouring trunk.
  if (g.district.surface(x, z, 0.29) > max(pos.y, y) + step || Math.hypot(x, z) > limit + 0.001) {
    x = pos.x;
    z = pos.z;
    y = min(y, max(pos.y, pos.y + vel.y * dt));
    vel.x = vel.z = 0;
  } else support = max(support, floor);
  p.surface = g.district.surface(x, z, 0.29);
  p.floor = max(support, p.surface);
  let grounded =
    y <= p.floor ||
    (vel.y <= 0 && y <= p.floor + 0.018) ||
    (p.ground && vel.y <= 0 && old - p.floor < 0.46 && y < p.floor + 0.41);
  if (grounded) {
    const slide = !p.ground && p.plunge && startSlide(g, p, -vel.y, new V(x, p.floor, z));
    if (!slide && vel.y < -8 && !p.ground) absorb(g, -vel.y, x, p.floor, z);
    vel.y = 0;
    y = p.floor;
  } else if (y > flightCeiling) {
    y = flightCeiling;
    vel.y = min(0, vel.y);
  }
  p.ground = grounded;
  pos.set(x, y, z);
}
export function hurt(g, loss, kick) {
  let p = g.p;
  if (p.invuln > 0 || !p.health) return false;
  if (loss >= p.health) p.releaseMotion = pilotMotion(p);
  p.health = max(0, p.health - loss);
  p.stun = 0.32;
  p.invuln = 1.31;
  p.grip = 0.38;
  breakLine(p);
  resetTraversal(p);
  p.ready = false;
  p.intent = 0;
  loseBalance(p, kick);
  cancelApproach(p);
  p.vel.copy(kick);
  p.vel.y = max(7, kick.y);
  g.emit("hurt", p.pos, loss);
  g.combo = 0;
  return true;
}
export function fly(g, input, dt) {
  steer(g, input, dt);
  cameraHeading(g, input, dt);
  blendTraversal(g.p, dt);
  advanceFlight(g.p, g.e, dt);
}
// Free look stays manual until a new line is held without camera input.
// Keep the bearing after the line breaks so the player can turn from the
// current sight line, with no snap back to the heading before launch.
function cameraHeading(g, input, dt) {
  const { p, e } = g;
  if (!p.free || !e || !p.hookAssist) {
    p.guided = p.handSteered = false;
    return;
  }
  const trackFall = input.hook && p.grip > 0 && !!e.fall?.temporary;
  const linked = p.cable === "titan" || !!p.pass || trackFall;
  if (!linked) p.handSteered = false;
  if (input.dx || input.dy) {
    p.lookHold = 0.46;
    if (linked) p.handSteered = true;
  } else p.lookHold = max(0, p.lookHold - dt);
  p.guided = linked && !!e.hp && !p.handSteered && !p.lookHold;
  if (!p.guided) return;
  const point = trackFall ? e.heart : guidedPoint(p, e);
  const blend = p.zone || downed(e) ? 1 : 0.34;
  const x = lerp(e.pivot.x, point.x, blend) - p.pos.x;
  const z = lerp(e.pivot.z, point.z, blend) - p.pos.z;
  const y = lerp(e.pivot.y, point.y, blend) - p.pos.y - 1.5;
  p.view += clamp(deltaAngle(p.view, atan2(x, -z)) * decay(14, dt), -6.5 * dt, 6.5 * dt);
  p.pitch = lerp(p.pitch, clamp(atan2(y, Math.hypot(x, z)), -0.96, 1.06), decay(9, dt));
}
function steer(g, input, dt) {
  const { p, e } = g,
    { pos, vel } = p;
  balance(p, dt);
  for (let k of ["invuln", "stun", "cd", "dash", "reload", "grip", "boost", "intent", "barrier"])
    p[k] = max(0, p[k] - dt);
  if (p.swing > 0) {
    p.swing += dt / 0.39;
    if (p.swing >= 1) p.swing = 0;
  }
  if (!g.trial) {
    tickMoves(g, input, dt);
    if (p.queue) p.zone = 0;
    locatePart(p, e);
  }
  if (p.free) {
    p.view += input.dx;
    p.pitch = clamp(p.pitch + input.dy, -1.14, 1.15);
  }
  if (p.pass?.move) {
    performMove(g, dt, collision, survey);
    return;
  }
  if (p.pass) {
    const pass = p.pass;
    pass.age += dt;
    // Finish the approach before committing damage. The release velocity is
    // tangent to the cut, carrying the player clear of the collapsing giant.
    let t = sat(pass.age / (pass.duration || strikeDuration)),
      k = 1 - (1 - t) ** 1.74;
    const point = guidedPoint(p, e);
    const axis = pass.direct ? pass.axis : facing(e.yaw).negate();
    let aim = point.clone().addScaledVector(axis, 1.04);
    aim.y += pass.low || (e.low && !pass.direct) ? 0.51 : -0.84;
    const intended = aim.y;
    if (!g.forest) aim.y = max(aim.y, g.district.surface(aim.x, aim.z, 0.33) + 0.64);
    let target = pass.start.clone().lerp(aim, k);
    target.y += 0.25 * sin(t * pi);
    vel
      .copy(target)
      .sub(pos)
      .multiplyScalar(1 / dt)
      .clampLength(0, 60);
    collision(g, p, e, dt, true);
    p.yaw += deltaAngle(p.yaw, atan2(point.x - pos.x, pos.z - point.z)) * decay(21, dt);
    p.air = p.ground ? 0 : 1;
    if (t === 1) {
      const obstructed =
        pass.direct && (Math.abs(intended - pos.y) > 0.21 || Math.hypot(pos.x - aim.x, pos.z - aim.z) > 0.2);
      if (pos.distanceTo(aim) > 1.24 || obstructed) {
        if (pass.direct) {
          p.grip = 0.1;
          p.invuln = Math.min(0.102, p.invuln);
        }
        p.pass = null;
        p.reload = 0.28;
        vel.clampLength(0, 22);
        g.emit("guard");
        return;
      }
      if (pass.direct) {
        pass.contact = point.clone();
        p.finishedPass = pass;
        partExit(g, pass);
      } else {
        vel.copy(facing(e.yaw - pi * 0.647 * pass.dir)).multiplyScalar(23.2);
        vel.y = 10.3;
      }
      if (!pass.zone) p.gas = min(100, p.gas + (g.swarm ? (pass.crit ? 16 : 5) : 23));
      p.pass = null;
      p.coastHeight = clamp(p.pos.y + 2.7, 18.9, 39);
      if (pass.zone) hitPart(g, pass);
      else g.critical(pass.crit, pass.speed);
    }
    return;
  }
  if (e) survey(p, e, g.district);
  if (e && input.strike && p.stun === 0) p.intent = 0.24;
  if (!p.free && e) {
    const point = p.zone ? p.zonePoint : e.pivot;
    let look = atan2(point.x - pos.x, pos.z - point.z);
    p.view += deltaAngle(p.view, look) * decay(12, dt);
  }
  const f = new V(sin(p.view), 0, -cos(p.view)),
    r = new V(-f.z, 0, f.x);
  const move = f.clone().multiplyScalar(input.z).addScaledVector(r, input.x).clampLength(0, 1);
  if (input.dash && !p.stun && !p.cd && p.gas >= 13) {
    const directed = move.lengthSq() > 0.25;
    const assisted = g.trial && !directed && input.hook;
    const vec = assisted
      ? g.trial.axis.clone()
      : directed
        ? move.clone().normalize()
        : p.cable
          ? r.clone().multiplyScalar(p.dir)
          : f.clone();
    p.invuln = max(0.39, p.invuln);
    p.dash = 0.173;
    p.cd = 0.89;
    p.boost = 0.31;
    p.gas -= 13;
    // A neutral dodge on a taut rear line follows the arc under tension.
    // A straight burst here can overshoot a small target by a full orbit.
    // Explicit directional dashes keep their full travel.
    if (!p.zone && !directed && p.cable === "titan" && abs(p.angle) > 2.12 && p.dist < 8.2 && e.hp) {
      const rear = e.nape.clone().addScaledVector(facing(e.yaw), -2.38);
      rear.y = e.nape.y - 0.72;
      const slip = rear.sub(pos).multiplyScalar(4.83).clampLength(0, 32);
      vel.lerp(slip.addScaledVector(vec, 5.1), 0.9);
    } else {
      const tilt = assisted
        ? Math.asin(clamp(vec.y, -1, 1))
        : p.free && !p.cable && (!directed || input.z > 0.35)
          ? p.pitch
          : 0;
      if (assisted) vec.setY(0).normalize();
      vec.multiplyScalar(cos(tilt));
      vec.y = sin(tilt);
      vel.lerp(vec.multiplyScalar(40), 0.81);
      if (p.ground || tilt > -0.12) vel.y = max(vel.y, 6.8);
    }
    g.emit("dash", pos);
  }
  takeOff(g, input, dt);
  const canHook = p.grip === 0 && !p.stun && !p.tired;
  const cable = canHook && (input.hook || p.queue || p.assist) && (g.trial || e.hp > 0);
  pinLine(g, input, canHook);
  if (g.trial && !cable && p.roof[0] === g.trial.nodes[0]) breakLine(p);
  const roof = canHook && !cable && (input.left || input.right || p.pin);
  // The two sockets on a gate share the roof-line slots. Preserve them
  // until a crossing or release, just as we do with a real anchor.
  if (!roof && !(g.trial && cable)) p.roof.fill(null);
  if (!roof && !cable) {
    p.cable = "";
    p.hookTime = 0;
  }
  if (!p.dash && !p.stun) {
    if (cable) {
      if (g.trial) gateReel(g, p, input, dt);
      else hook(g, p, e, input, dt);
    } else if (p.pin) {
      reelPin(g, p, input, dt, move);
    } else if (!roof || !grappleRoofs(g, p, input, dt, f, r)) {
      p.cable = "";
      p.lean = lerp(p.lean, input.x * 0.57, decay(6, dt));
      if (p.ground && p.skate) {
        steerSlide(p, move, dt);
      } else if (p.ground) {
        vel.x = lerp(vel.x, move.x * 9.6, decay(14, dt));
        vel.z = lerp(vel.z, move.z * 9.6, decay(14, dt));
      } else {
        vel.x *= Math.exp(-0.43 * dt);
        vel.z *= Math.exp(-0.43 * dt);
        vel.addScaledVector(move, 20.6 * dt);
      }
    }
  }
  // A held line after a finishing pass vents the remaining boost upwards.
  // Release to dive, or carry the arc into the next encounter.
  if (g.next > 0 && input.hook && !p.dash && !p.stun && !p.cable) {
    let safe = p.coastHeight;
    if (g.forest) g.district.skirt(pos, vel, p.dir);
    else
      for (let i = 1; i <= 4; i++)
        safe = max(safe, g.district.surface(pos.x + vel.x * i * 0.12, pos.z + vel.z * i * 0.12, 0.42) + 1.2);
    vel.y = lerp(vel.y, clamp((safe - pos.y) * 2.97, -14, 20), decay(6, dt));
    vel.x *= Math.exp(-0.61 * dt);
    vel.z *= Math.exp(-0.61 * dt);
  } else if (!p.cable || p.stun) vel.y -= 23 * dt;
  trimFlight(p, dt);
  if ((p.cable && !p.dash) || p.jet) {
    const drain = (p.cable ? (p.cable === "roof" ? 8 : 9.35) : 0) + (p.jet ? 17 : 0);
    p.gas = max(0, p.gas - dt * drain * (1 - 0.25 * (g.swarm?.ranks[1] || 0)));
    if (!p.gas) {
      p.tired = true;
      breakLine(p);
      p.jet = false;
      g.emit("empty");
    }
  } else p.gas = min(100, p.gas + dt * (p.ground ? 34 : 22));
  if (p.gas > 26) p.tired = false;
  vel.clampLength(0, p.dash ? 60 : 51);
  collision(g, p, e, dt);
  let speed = vel.length();
  p.phase += speed * dt * 1.49;
  p.air = lerp(p.air, p.ground ? 0 : 1, decay(10, dt));
  let facingYaw = p.view;
  if (speed > 2.1 && abs(vel.x) + abs(vel.z) > 1.3) facingYaw = atan2(vel.x, -vel.z);
  if (e && (p.ready || p.swing || p.dist < 5)) {
    const point = guidedPoint(p, e);
    facingYaw = atan2(point.x - pos.x, pos.z - point.z);
  }
  if (!p.stun) {
    const aiming = p.cable || p.ready || p.swing || p.dash || move.lengthSq() > 0.02;
    const settle = p.land && !aiming ? smooth((p.land / p.impactDuration - 0.41) / 0.56) : 1;
    const turn = deltaAngle(p.yaw, facingYaw) * decay(14, dt);
    const limit = (aiming || (!p.land && !p.dropAge && !p.recoil) ? 44 : 8.3) * dt;
    p.yaw += settle * clamp(turn, -limit, limit);
  }
  if (!e) return;
  survey(p, e, g.district);
  if (beginMove(g)) return;
  if (p.ready) {
    p.focus += dt;
    p.contact += dt;
  } else {
    p.contact = 0;
    if (p.dist > 8) p.focus = 0;
  }
  if (p.intent && p.reload === 0 && !p.stun && (p.ready || p.intent < 0.104 || p.dist > 9)) {
    p.swing = 0.01;
    p.intent = 0;
    p.reload = 0.37;
    g.emit("slash", pos);
    if (p.ready) {
      const crit = p.precision;
      p.ready = false;
      p.grip = 0.84;
      p.reload = 0.82;
      p.invuln = 0.83;
      p.cable = "";
      p.pass = { start: p.pos.clone(), age: 0, dir: p.dir, crit, speed, zone: p.zone };
      if (p.zone || downed(e)) {
        p.pass.direct = true;
        p.pass.axis = p.zoneAxis.clone();
        if (!p.zone) {
          // Take the opening from the side we're already on. A prone neck
          // is often horizontal, and the ground may be right underneath.
          if (!e.fall) {
            p.pass.axis.copy(pos).sub(e.nape).setY(0);
            if (p.pass.axis.lengthSq() < 0.16) p.pass.axis.copy(p.zoneAxis);
            p.pass.axis.normalize();
          }
          p.pass.low = e.nape.y > e.pivot.y || e.nape.y - p.floor < 1.73 || !!e.fall;
        }
        p.pass.heading = atan2(-p.pass.axis.x, p.pass.axis.z);
        const turn = Math.abs(deltaAngle(p.flightState.yaw, p.pass.heading));
        p.pass.duration = strikeDuration + 0.134 * smooth((turn - 0.87) / 1.72);
      }
    } else if (p.zone && e.refractory?.[p.zone] > 0) g.emit("resist", p.zonePoint, p.zone);
    else if (p.dist < 8 && e.hp > 0 && (p.zone || !stopCut(g, e))) g.emit("guard");
  }
}
