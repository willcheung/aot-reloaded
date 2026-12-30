import { CatmullRomCurve3 } from "three";
import { enterSkill, departure, bankCrosscut, finishSpiral, crossShoulder, crossLow } from "./skill-path.mjs";
import { spendGas } from "./traversal.mjs";
import { braced, sealedForMove } from "./vulnerability.mjs";
import { scouts } from "./scouts.mjs";
import { aimHook } from "./grapple.mjs";
import { clearShot } from "../world/anchors.mjs";
import { firstContactFraction } from "./flight.mjs";
import { V, pi, clamp, lerp, smooth, sat, deltaAngle, decay } from "../shared.mjs";
import { horizontal, facing, cancel } from "../characters/giant.mjs";

const { abs, min, max, atan2, sin, cos } = Math;
export const moves = [
  {
    id: "vault",
    name: "Vault",
    pad: "LT",
    gas: 1,
    cooldown: 4,
    detail: "Flip behind and recover up to 12 gas. Strike on blue.",
  },
  {
    id: "crosscut",
    name: "Crosscut",
    pad: "L3",
    gas: 2,
    cooldown: 7,
    detail: "Cut twice. The return blade deals double damage if both hit.",
  },
  {
    id: "cyclone",
    name: "Cyclone",
    pad: "↓",
    gas: 3,
    cooldown: 11,
    detail: "Break guard and interrupt Titans within 42 m.",
  },
  {
    id: "strike",
    name: "Quick Strike",
    pad: "Y",
    gas: 1,
    cooldown: 3,
    detail: "Reel in and cut at the first open nape. +100 on early blue.",
  },
].map((move) => ({ ...move, owner: scouts.find((scout) => scout.move === move.id).name }));

export function canUseMove(g, key) {
  return !!g && !g.you && !g.trial && !g.down && !g.swarm?.shift && moves[key - 1]?.owner === g.p.scout.name;
}

export function cancelApproach(p) {
  p.queue = null;
  p.relay = null;
  p.assist = 0;
  p.bufferMove = 0;
}
export function resetMoves(p) {
  cancelApproach(p);
  p.cooldowns = moves.map(() => 0);
  p.glide = 0;
  p.pass = null;
}
export function tickMoves(g, input, dt) {
  const { p, e } = g;
  for (let i = 0; i < moves.length; i++) p.cooldowns[i] = max(0, p.cooldowns[i] - dt);
  p.assist = max(0, p.assist - dt);
  p.glide = max(0, p.glide - dt);
  if (input.dash || input.left || input.right || input.pin || input.cycle || input.strike || p.stun) {
    cancelApproach(p);
    return;
  }
  if (p.queue && !canUseMove(g, p.queue.index + 1)) cancelApproach(p);
  if (p.queue) {
    p.queue.age += dt;
    if (
      p.queue.age > 5.6 ||
      !e.hp ||
      p.queue.target !== e ||
      !p.gas ||
      (!p.queue.second && p.gas < moves[p.queue.index].gas)
    ) {
      if (e.hp)
        g.emit(
          "unavailable",
          p.pos,
          0,
          !p.gas || p.gas < moves[p.queue.index].gas ? "Not enough gas" : "Out of reach",
        );
      p.queue = null;
    }
  }
  const key = input.skill || p.bufferMove;
  p.bufferMove = 0;
  // Only the two cuts need an open nape. Vault and Cyclone still have utility.
  if (sealedForMove(e, key) || (p.queue && sealedForMove(e, p.queue.index + 1))) {
    cancelApproach(p);
    g.emit("unavailable", p.pos, 0, "Nape sealed  ·  Cut a leg");
    return;
  }
  if (!key || p.pass || !canUseMove(g, key)) return;
  const index = key - 1,
    move = moves[index];
  if (p.queue?.index === index) {
    cancelApproach(p);
    return;
  }
  if (g.next || !e.hp || p.dash) return;
  if (p.cooldowns[index] > 0 || !p.gas || p.gas < move.gas) {
    g.emit(
      "unavailable",
      p.pos,
      0,
      p.cooldowns[index] > 0
        ? move.name + "  ·  " + p.cooldowns[index].toFixed(1) + "s"
        : "Need " + move.gas + " gas",
    );
    return;
  }
  if (!p.ready && !p.assist && !p.queue && p.hooked !== e) {
    const shot = input.skillShot !== undefined ? input.skillShot : p.preview || aimHook(g);
    if (shot?.titan !== e) {
      g.emit("unavailable", p.pos, 0, "Aim at a nearby Titan");
      return;
    }
  }
  p.queue = { target: e, index, age: 0, second: false };
  p.intent = 0;
}
// A spare stroke can transfer only once and only to a living neighbour.
// The spare uses the original payment. It still has to travel there.
export function transferCut(g) {
  const { p, swarm } = g;
  const from = p.relay;
  if (!from) return null;
  p.relay = null;
  let best = null,
    range = 28;
  for (const other of swarm.units)
    if (other.hp) {
      const d = from.distanceTo(other.nape);
      if (d < range && clearShot(g.district, from, other.nape)) {
        best = other;
        range = d;
      }
    }
  if (best) {
    p.queue = { target: best, index: 1, age: 0, second: true };
    g.emit("relay", best.nape);
  }
  return best;
}
function interrupt(g) {
  const { e } = g,
    radius = g.p.scout.name === "Hange" ? 42 : 28;
  let count = 0;
  for (const other of g.swarm?.units ?? [e]) {
    if (!other.hp || horizontal(other.pos, e.pos) > radius) continue;
    if (other.guard) g.emit("disarm", other.nape, 0, other.id);
    cancel(other, max(other.stun, other === e ? 1.66 : 2.65));
    other.sieging = false;
    if (other !== e) other.hit = 0.94;
    count++;
  }
  // Wind also catches incoming boulders, never those still far away.
  for (let i = g.stones.length - 1; i >= 0; i--) {
    const stone = g.stones[i];
    if (stone.pos.distanceTo(e.pivot) > radius) continue;
    g.emit("shatter", stone.pos);
    g.stones.splice(i, 1);
  }
  g.emit("gust", e.pivot, radius, "cyclone", { count });
}
function crossPath(start, dir, second, double, level) {
  const k = second ? -dir : dir;
  const points = [
    start,
    new V(2.32 * k, level + 1.64, -1.58),
    new V(0, level, -0.97),
    new V(-2.07 * k, level - 1.48, -1.43),
  ];
  if (double)
    points.push(
      new V(-2.94 * k, level, -1.94),
      new V(-2.02 * k, level + 1.65, -1.58),
      new V(0, level, -0.97),
      new V(2.18 * k, level - 1.44, -1.57),
    );
  return new CatmullRomCurve3(points);
}
// Store the pass in the target's frame. The cable endpoint follows the
// actual neck through a turn, a step or a crouch during the approach.
export function beginMove(g) {
  const { p, e } = g;
  if (!p.queue || p.stun || p.dash || p.grip || p.reload || !p.gas || !e.hp) return;
  const { index, second } = p.queue;
  if (!canUseMove(g, index + 1)) return;
  const { id: move, gas, cooldown } = moves[index];
  const vault = move === "vault",
    cross = move === "crosscut",
    cut = cross || move === "strike";
  if (cut && !p.ready) return;
  if (!cut && (p.dist > min(22, 14 + e.h * 0.26) || p.pos.y < e.nape.y - max(6, e.h * 0.25))) return;
  if (!second && p.gas < gas) return;
  p.queue = null;
  if (!second) {
    spendGas(g, gas);
    p.cooldowns[index] = cooldown;
  }
  g.emit("skill", p.pos, index, move);
  // Quick Strike commits the regular blade pass on the first clear opening.
  // Its contact, collision checks and recovery stay with the normal strike.
  if (move === "strike") {
    g.swings++;
    return move;
  }
  const f = facing(e.yaw),
    r = facing(e.yaw + pi / 2);
  const relative = p.pos.clone().sub(e.nape);
  const start = new V(relative.dot(r), relative.y, relative.dot(f));
  const dir = abs(p.angle) < 0.12 ? p.dir : Math.sign(p.angle);
  const level = e.low ? 0.42 : -0.85;
  const double = cross && e.hp > 1 && !second;
  const duration = vault ? 0.67 + p.dist * 0.0125 : cross ? (double ? 0.91 : 0.45) : 0.79 + e.h * 0.009;
  const pass = (p.pass = {
    move,
    index,
    age: 0,
    progress: 0,
    duration,
    dir,
    second,
    double,
    level,
    start,
    angle: p.angle,
    radius: horizontal(p.pos, e.pivot),
    height: p.pos.y - e.pivot.y,
    speed: p.vel.length(),
    crit: p.precision,
    curve: cross ? crossPath(start, dir, second, double, level) : null,
  });
  p.ready = p.precision = false;
  p.air = 1;
  p.ground = false;
  // The cable can take the load mid-descent. Let the brace and recoil
  // unwind through balance() while the new move gathers momentum.
  p.land = p.assist = 0;
  p.focus = p.contact = p.intent = p.swing = 0;
  p.invuln = max(p.invuln, duration + 0.24);
  p.cable = p.gas ? "titan" : "";
  p.dir = dir;
  p.hookTime = max(p.hookTime, 0.14);
  p.roof.fill(null);
  if (move === "cyclone") interrupt(g);
  if (!vault) g.swings += double ? 2 : 1;
  return move;
}
function destination(e, a, t, p, dt) {
  if (a.releasing) return bankCrosscut(p, a, e, dt);
  if (a.move === "cyclone" && t >= 0.64) return finishSpiral(p, a, e, dt);
  const f = facing(e.yaw),
    r = facing(e.yaw + pi / 2);
  const { start, dir, level } = a;
  const ease = smooth(t),
    rise = sin(t * pi);
  if (a.move === "cyclone") {
    const orbit = lerp(a.angle, dir * (pi + 0.13), ease);
    const radius = lerp(a.radius, horizontal(e.pivot, e.nape) + 1.04, ease) + rise * (1.5 + e.h * 0.067);
    const to = e.pivot.clone().addScaledVector(facing(orbit + e.yaw), radius);
    to.y += lerp(a.height, level, ease) + rise * (2.9 + e.h * 0.045) + sin(4 * pi * t) * rise;
    return to;
  }
  let local;
  if (a.move === "vault") {
    local = start.clone().lerp(new V(-dir * 0.42, level, -2.17), ease);
    local.x += dir * rise * (2.2 + 0.07 * e.h);
    const crown = max(0, e.face.y - e.nape.y) + e.h * 0.082 + 2.06;
    local.y += rise * max(3.2, crown - 0.5 * (start.y + level));
  } else {
    local = a.curve.getPoint(t);
    const phase = t / firstContactFraction(a);
    if (e.low) crossLow(e, a, local, phase, dt);
    else if (a.double) crossShoulder(e, a, local, f, r, phase);
  }
  const to = e.nape.clone().addScaledVector(f, local.z).addScaledVector(r, local.x);
  to.y += local.y;
  return to;
}
function finish(g, a) {
  const { p, e } = g;
  p.pass = null;
  if (a.move === "vault") {
    if (p.scout.name === "Armin") {
      const restored = min(12, 100 - p.gas);
      p.gas += restored;
      if (restored > 0) g.emit("slipstream", p.pos, restored);
    }
    p.glide = 0.41;
    p.assist = p.gas ? 0.48 : 0;
    p.hookTime = max(1.38, p.hookTime);
    p.vel.lerp(e.vel, 0.69);
    p.grip = p.reload = 0;
    p.lean = 0.28 * a.dir;
    g.emit("crest", p.pos);
    return;
  }
  p.glide = 0.36;
  p.grip = g.swarm && !e.hp ? 0.3 : 0.56;
  p.reload = p.grip + 0.075;
  p.invuln = max(p.invuln, 0.5);
  p.cable = "";
  p.boost = 0.22;
  p.vel.copy(a.arc?.out ?? departure(e, a));
}
// Move through the same collision sweep as ordinary flight. A blocked
// pass is a miss, even when the animated stroke reaches its contact frame.
export function performMove(g, dt, collision, survey) {
  const { p, e } = g,
    a = p.pass;
  const prev = a.progress;
  a.age += dt;
  const t = (a.progress = sat(a.age / a.duration));
  const to = destination(e, a, t, p, dt);
  enterSkill(p, a, to, dt);
  p.vel
    .copy(to)
    .sub(p.pos)
    .multiplyScalar(1 / dt)
    .clampLength(0, 59);
  collision(g, p, e, dt);
  const direction = atan2(e.nape.x - p.pos.x, p.pos.z - e.nape.z);
  p.yaw += deltaAngle(p.yaw, direction) * decay(a.move === "vault" ? 8 : 16, dt);
  p.hookTime += dt;
  p.lean = lerp(p.lean, a.dir * 0.5, decay(8, dt));
  survey(g);
  const first = firstContactFraction(a);
  const stroke = a.double && prev >= first ? 3 * first : first;
  if (a.move !== "vault" && prev < stroke && t >= stroke && e.hp) {
    g.emit("slash", p.pos, 0, a.move);
    if (p.ready) {
      if (a.move === "crosscut")
        g.emit("arc", e.nape, a.dir * (a.connected || a.second ? -1 : 1), "crosscut", { yaw: e.yaw });
      const speed = max(a.speed, min(p.vel.length(), 36));
      // Precision belongs to the approach. Auto-aiming the last metre
      // cannot manufacture a perfect hit or an extra upgrade charge.
      // Both cuts strike the top of a crawler's neck. The returning
      // shoulder rolls back, but the contact normal still points up.
      const contact = e.low && a.move === "crosscut" ? { ...a, slope: pi / 2, low: true } : a;
      const returning = p.scout.name === "Levi" && a.move === "crosscut" && a.landed;
      a.landed = g.critical(a.crit && !a.connected, speed, returning ? { ...contact, damage: 2 } : contact);
      if (a.move === "crosscut" && (!a.double || a.connected)) a.releasing = true;
      a.connected = true;
      if (p.gas && !e.hp && g.swarm?.alive && a.move === "crosscut" && !a.double && !a.second)
        p.relay = e.nape.clone();
      if (e.hp && a.move === "cyclone") cancel(e, 1.87);
    } else if (!braced(e)) g.emit("missedMove", p.pos, 0, a.move);
  }
  p.ready = p.precision = false;
  if (t >= 1) {
    finish(g, a);
    if (a.move === "vault") survey(g);
  }
}
