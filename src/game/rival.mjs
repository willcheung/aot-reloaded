import { beginIntercept, interceptHit } from "./intercept.mjs";
import { inSwipeLane } from "./swipe.mjs";
import { disabledArm, armMove } from "./vulnerability.mjs";
import { roundhouseThreat } from "./roundhouse.mjs";
import { chaseRate, plantedRate } from "../animation/reaction.mjs";
import { pounceTime, pounceHeight } from "./pounce.mjs";
import { stonePosition, traceStone, strikeStone } from "../world/strikes.mjs";
import { trackDefender, advanceThrow } from "./stone-contact.mjs";
import { skirtFalls } from "../world/traffic.mjs";
import { footprint, treeClearance, waypoint } from "../world/streets.mjs";
import { pi, clamp, sat, lerp, decay, deltaAngle, smooth } from "../shared.mjs";
import { advanceGiant, horizontal, turnTo, facing, cancel } from "../characters/giant.mjs";
import { breakLine } from "./traversal.mjs";
import { cancelApproach } from "./skills.mjs";
import { surface } from "../world/ward.mjs";
import { hurt } from "./scout.mjs";
import { prepare, materialize, footprintOf } from "./forge.mjs";
import { stoneFrame, stonePose, releasePhase, findStone } from "../animation/boulder.mjs";
import { stoneDuration } from "../animation/pitch.mjs";
import { advanceGuard, inSweep, sweepTime } from "./nape.mjs";
export const impactTime = releasePhase;
const jumpMove = (e) => e.low || e.id === "armored";
const actionLength = (e) => (e.id === "colossal" ? 1.42 : jumpMove(e) ? pounceTime : 0.77);
export const releaseAt = (e) => e.attackLength + actionLength(e) * (jumpMove(e) ? 0.55 : impactTime);
const { sin, cos, abs, atan2, max, min } = Math;
export function attackRadius(e) {
  if (e.normal) return e.h * (e.id === "slender" ? 0.61 : 0.55);
  switch (e.id) {
    case "attack":
      return 14;
    case "female":
      return 13;
    case "armored":
      return 11;
    case "jaw":
      return 7.5;
    case "war":
      return (e.casting || e.equipped).radius;
    case "beast":
      return 8.5;
    case "colossal":
      return 29;
  }
}
export function walkStreet(e, dt, woods) {
  // Giants approaching a block corner follow the wider of the two streets.
  const { pos, vel } = e,
    { x: x0, z: z0 } = pos,
    x = pos.x + vel.x * dt,
    z = pos.z + vel.z * dt,
    margin = woods ? treeClearance(e) : footprint(e);
  const blocked = woods ? (x, z, r) => woods.treeAt(x, z, r) : surface;
  if (!blocked(x, z, margin)) {
    pos.x = x;
    pos.z = z;
  } else if (!blocked(x, pos.z, margin)) pos.x = x;
  else if (!blocked(pos.x, z, margin)) pos.z = z;
  if (Math.hypot(pos.x, pos.z) > 138) pos.setLength(138);
  // The AI may still be pushing into a wall. Only play the portion of
  // the stride that traversed the street, including sliding along it.
  if (dt > 0 && (pos.x !== x || pos.z !== z)) {
    const v = (e.groundVelocity ??= {});
    v.x = (pos.x - x0) / dt;
    v.z = (pos.z - z0) / dt;
    v.pending = true;
  } else if (e.groundVelocity) e.groundVelocity.pending = false;
}
export function startWind(g, e, point, length) {
  if (disabledArm(e, 1) && armMove(e, 3)) return;
  length *= prepare(g, e, point);
  e.attackTime = 0.00001;
  e.attackLength = length;
  e.wind = 0.0001;
  e.resolved = false;
  e.target.copy(point);
  if (e.id === "beast") {
    e.pose.rockTarget = e.target;
    e.pose.stoneSource = findStone(e.model, g.district);
  }
  e.dir.copy(point).sub(e.pos).setY(0).normalize();
  if (!e.dir.lengthSq()) e.dir.copy(facing(e.yaw));
  e.sequence++;
  g.emit("warn", e.pos, 0, e.id);
}
export { cancel } from "../characters/giant.mjs";
export function act(g, e, dt, fire, duel = false) {
  if (!e.attackTime) return;
  e.attackTime += dt * plantedRate(e, dt);
  const previous = e.wind;
  e.wind = sat(e.attackTime / e.attackLength);
  if (e.id === "beast" && previous < 0.269 && e.wind >= 0.269 && e.pose.stoneSource)
    g.emit("scoop", e.pose.stoneSource.position, 1, e.id);
  let jump = jumpMove(e);
  if (e.wind < 1) {
    e.vel.multiplyScalar(Math.exp(-8 * dt));
    return;
  }
  const len = actionLength(e);
  e.smash = sat((e.attackTime - e.attackLength) / len);
  if (jump) {
    let distance = horizontal(e.target, e.pos);
    if (!e.resolved && e.smash > 0.035) {
      let power = (duel ? 26 : 34) * sin(e.smash * pi);
      // Compress the last stride before planting instead of slamming the
      // brakes at a fixed radius. Leave room for the planted shoulder.
      e.vel.copy(e.dir).multiplyScalar(min(max(0, distance - 1.25) * 6, power));
    } else e.vel.multiplyScalar(Math.exp(-6 * dt));
    if (e.low) e.pos.y = pounceHeight(e, 0, duel);
  }
  if (e.attackTime >= releaseAt(e) && !e.resolved) {
    e.resolved = true;
    fire(e);
  }
  if (e.smash >= 1) {
    e.attackTime = e.wind = e.smash = 0;
    e.vel.set(0, 0, 0);
    e.pos.y = 0;
    e.timeout = (duel ? 0.91 : e.id === "colossal" ? 1.3 : 0.74) + (e.sequence % 3) * 0.19;
  }
}
export function throwStone(g, e, point, duel = false) {
  // The last simulated pose is the final held frame. Start flight there
  // before advancing the arm through its follow-through this tick.
  const launch = stonePose(e.model, stoneFrame());
  let from = launch.position,
    end = point.clone(),
    duration = stoneDuration(from, end);
  const shot = { launch, from, to: end, pos: from.clone(), age: 0, duration, duel, sender: e };
  if (duel) trackDefender(shot, e === g.you ? g.e : g.you);
  g.stones.push(shot);
  g.emit("throw", from);
}
export function checkStones(g, dt, hit) {
  for (let i = g.stones.length - 1; i >= 0; i--) {
    let s = g.stones[i];
    if (s.duel) {
      const site = advanceThrow(s, dt);
      if (!site && s.age < s.duration) continue;
      if (site) hit(s, site);
      g.emit("rock", site ?? s.pos, 8.5);
      g.stones.splice(i, 1);
      continue;
    }
    if (!g.forest && (s.revision !== g.district.version || g.district.collapsing.size))
      traceStone(g.district, s);
    s.age += dt;
    // Trees in the hunt keep their positions. Compute the first contact
    // once so the prompt and the actual impact agree even on a grazing hit.
    if (g.forest && s.stop === undefined)
      s.stop =
        g.district.firstTree(s.from, s.to.x - s.from.x, s.to.z - s.from.z, 1, s.launch.scale.x * 0.96)
          ?.dist ?? Infinity;
    const t = Math.min(sat(s.age / s.duration), s.stop ?? Infinity);
    stonePosition(s, t);
    if (t === s.stop) {
      strikeStone(g, s);
      g.emit("rock", s.pos, 8.5);
      if (g.p.counter?.shot === s) g.p.counter = null;
      g.stones.splice(i, 1);
      continue;
    }
    if (t >= 1) {
      hit(s);
      strikeStone(g, s);
      if (!s.parried) g.emit("rock", s.pos, 8.5);
      g.stones.splice(i, 1);
    }
  }
}
// A charged swipe has a fixed heading. Once the line carries the
// scout behind it, keep the wind-up bar but don't call for a dodge.
// Stay outside the entire rear edge of the hit arc until release,
// allowing extra room for the orbit to turn back in.
export function clearedSwipe(p, e, remaining) {
  if (p.cable !== "titan" || p.hooked !== e) return false;
  if (e.id === "female") return !roundhouseThreat(e, p, remaining);
  if (!e.normal && e.id !== "attack") return false;
  const x = p.pos.x - e.pos.x,
    z = p.pos.z - e.pos.z;
  const forward = x * e.dir.x + z * e.dir.z;
  const drift = (p.vel.dot(e.dir) - Math.min(0, e.vel.dot(e.dir))) * remaining;
  // The rear edge is angular. Conservatively bound the radius at impact
  // by the distance we can travel before release. Using full reach when
  // tucked against a shoulder made a dodge flash just before the blue cue.
  const speed = Math.hypot(p.vel.x - e.vel.x, p.vel.z - e.vel.z);
  const radius = Math.hypot(x, z) + (speed + 15 * remaining) * remaining;
  const margin = 0.15 * Math.min(attackRadius(e), radius) + 0.45;
  if (forward + Math.max(0, drift) >= -margin) return false;
  // Attack can still catch a low scout behind its feet.
  return e.normal || p.pos.y + Math.min(0, p.vel.y * remaining) - 11.5 * remaining ** 2 > 4.5;
}
// Gold is reserved for an attack that can actually connect at the scout's
// current location. A bell siege, a heavy blow or an attack from outside
// its arc must never consume the ordinary strike input.
export function counterWindow(g, e) {
  const { p } = g;
  if (
    g.you ||
    g.down ||
    g.swarm?.shift ||
    !e?.hp ||
    p.pass ||
    p.stun ||
    p.dash ||
    p.invuln ||
    p.ready ||
    p.swing ||
    p.reload ||
    p.counter ||
    !p.health
  )
    return null;
  const sweep = sweepTime(e);
  if (Number.isFinite(sweep)) {
    if (!e.guard.light || sweep <= 0 || sweep > 0.34 || !inSweep(p, e, 0.7, g.district)) return null;
    return {
      attacker: e,
      remaining: sweep,
      sequence: e.sequence,
      expires: g.time + sweep + (e.guard.check ? 0.115 : 0.018),
      rear: true,
    };
  }
  if (p.cable === "titan" && p.dist < 9 && Math.abs(p.angle) > 1.4) return null;
  let remaining, shot;
  if (e.id === "beast") {
    shot = g.stones.find((s) => s.sender === e);
    if (
      !shot ||
      Number.isFinite(shot.stop) ||
      Math.hypot(p.pos.x - shot.to.x, p.pos.y + 0.91 - shot.to.y, p.pos.z - shot.to.z) >= 8.5
    )
      return null;
    remaining = shot.duration - shot.age;
  } else {
    if (!e.wind || e.resolved || e.sieging || !["attack", "march", "slender"].includes(e.id)) return null;
    const d = horizontal(p.pos, e.pos);
    if (d > attackRadius(e) || p.pos.y - e.pos.y > e.h * (e.normal ? 1.064 : 1.02)) return null;
    const front = ((p.pos.x - e.pos.x) * e.dir.x + (p.pos.z - e.pos.z) * e.dir.z) / max(0.001, d);
    if (front < -0.12 || !inSwipeLane(e, p)) return null;
    remaining = releaseAt(e) - e.attackTime;
  }
  if (remaining <= 0 || remaining > 0.34) return null;
  return { attacker: e, shot, remaining, sequence: e.sequence, expires: g.time + remaining + 0.018 };
}
export function guardStrike(g, e) {
  const counter = counterWindow(g, e);
  if (!counter) return false;
  const { p } = g;
  cancelApproach(p);
  p.intent = 0;
  p.counter = counter;
  p.swing = 0.01;
  p.reload = counter.remaining + 0.135;
  g.emit("slash", p.pos);
  return true;
}
function resolveCounter(g, e, shot, kick) {
  const { p } = g;
  const guard = p.counter;
  if (
    !guard ||
    !e ||
    guard.attacker !== e ||
    guard.shot !== shot ||
    guard.sequence !== e.sequence ||
    guard.expires < g.time ||
    p.stun ||
    p.dash ||
    p.invuln
  )
    return false;
  p.counter = null;
  if (shot) shot.parried = true;
  else {
    cancel(e, 1.53);
    e.hit = 1;
    e.vel.multiplyScalar(0.18);
  }
  const contact = p.pos.clone().addScaledVector(kick, -0.024);
  contact.y += 1.18;
  breakLine(p);
  p.grip = 0.13;
  p.vel.copy(kick).multiplyScalar(0.42);
  p.vel.y = 13.4;
  p.ground = false;
  p.boost = 0.22;
  p.invuln = 0.42;
  g.freeze = 0.069;
  g.counters++;
  g.score += 150;
  g.emit("counter", contact, 150, shot ? "stone" : e.id);
  return true;
}
export function dodgeOrDamage(g, loss, kick, e, shot) {
  if (g.swarm?.shift) return;
  if (resolveCounter(g, e, shot, kick)) return;
  if (g.p.invuln > 0 && g.p.cd > 0.35 && g.p.health > 0) {
    g.score += 110;
    g.emit("evade", g.p.pos, 110);
  } else hurt(g, loss, kick);
}
function impact(g, e) {
  const { p } = g;
  if (e.id === "beast") {
    throwStone(g, e, e.target);
    return;
  }
  if (e.id === "war") {
    const { form } = materialize(g, e, 23);
    const center = footprintOf(e);
    if (horizontal(center, p.pos) > form.radius || abs(p.pos.y - center.y) > 16) return;
    const kick = p.pos
      .clone()
      .sub(center)
      .setY(0)
      .normalize()
      .multiplyScalar(form.type === "bind" ? 0 : form.type === "wall" ? 39 : 26);
    if (form.type === "spire") kick.y = 24;
    let caught = !p.invuln;
    dodgeOrDamage(g, form.scout, kick);
    if (caught && form.type === "bind") {
      p.grip = 1.19;
      p.stun = 0.65;
      p.vel.set(0, 0, 0);
    }
    return;
  }
  let steam = e.id === "colossal";
  let point = e.pos;
  let radius = attackRadius(e);
  let dist = horizontal(p.pos, point),
    height = Math.abs(p.pos.y - point.y);
  // A pounce connects in front of the muzzle. A pilot on the rear of the neck has cleared it.
  let forward = p.pos
    .clone()
    .sub(e.low ? e.face : e.pos)
    .setY(0)
    .normalize()
    .dot(e.dir);
  g.emit(steam ? "steam" : "pulse", point, radius);
  if (dist > radius || height > (steam ? 51 : e.h * (e.low ? 0.91 : 1.02))) return;
  if (!steam && e.id !== "female" && forward < -0.15 && p.pos.y > 4) return;
  if (e.id === "attack" && !inSwipeLane(e, p)) return;
  if (e.id === "female" && !roundhouseThreat(e, p)) return;
  let kick = p.pos.clone().sub(point).setY(0).normalize().multiplyScalar(28);
  dodgeOrDamage(g, steam ? 43 : e.low ? 23 : 30, kick, e);
}
// During a close pass the bearing can cross the ±pi seam in a single
// tick. Let a committed turn run out instead of snapping head and nape
// from one shoulder to the other, including during an attack wind-up.
function followScout(e, yaw, rate, dt, passing) {
  if (passing && abs(deltaAngle(e.yaw, yaw)) > 1.9) {
    e.yaw += e.turn * rate * dt;
    e.turn *= Math.exp(-2.1 * dt);
  } else turnTo(e, yaw, rate, dt);
}

// Top speed in standing heights per second. Jaw travels on four feet
// and Beast walks into throwing range. Neither uses the upright run.
export const pursuitPace = { attack: 0.59, female: 0.68, armored: 0.55, war: 0.56, colossal: 0.47 };
const gatherTime = 0.78;
const chargeRange = 18;

// Give a crossing or incoming Scout room to pass the shoulder. Start
// accelerating once there is space to take a full step and brake again.
function pursue(g, e, d, dt) {
  const { p } = g;
  if (p.hooked === e || (g.e === e && (p.cable === "titan" || p.pass || p.ready))) return 0;
  if (e.pose.rise || e.openTime || p.stun || p.grip) return 0;
  const reach = e.id === "war" || e.id === "armored" ? chargeRange : attackRadius(e);
  const committed = e.chase > gatherTime;
  if (d <= reach + (committed ? 0 : e.h * 0.41)) return 0;
  const { x, z } = p.vel;
  const leaving = ((p.pos.x - e.pos.x) * x + (p.pos.z - e.pos.z) * z) / d;
  if (!committed && !p.ground && !p.cable) return 0;
  if (leaving < 0.52 * Math.hypot(x, z) - 0.85 && d + 2 * leaving < 3 * e.h) return 0;
  return (e.chase || 0) + dt;
}

export function oppose(g, dt, e = g.e) {
  const passing = g.e === e && g.p.pass && !g.p.pass.move && !g.p.pass.direct;
  const { p, time } = g;
  if (e.hp <= 0) return;
  const { pos, id, h } = e;
  let target = p.pos.clone();
  target.y += 0.91;
  if (e.fall) {
    travelStones(g, e, target, dt);
    return;
  }
  let d = horizontal(target, pos);
  let yaw = atan2(target.x - pos.x, target.z - pos.z);
  let pitch = atan2(e.face.y - target.y, max(1, d));
  e.aim = lerp(e.aim, clamp(pitch, -0.56, 0.64), decay(3, dt));
  advanceGuard(g, e, dt);
  let canMove = !e.stun && !e.attackTime && !e.guard && e.dropSpeed == null;
  if (canMove && !e.timeout && beginIntercept(g, e, target)) canMove = false;
  const pace = pursuitPace[id];
  if (pace) e.chase = canMove ? pursue(g, e, d, dt) : 0;
  if (canMove) {
    const pressure = 1 - e.hp / e.maxHp;
    let speed = (id === "colossal" ? 2.21 : e.low ? 7.2 : 4.1) * (1 + 0.27 * pressure);
    // Keep following the corner until the planted paws can clear it.
    // Starting a pounce early would drive the crawler into the wall.
    let destination = d > (e.low ? 8 : 17) ? waypoint(e, target, time, g.forest ? g.district : null) : target;
    if (destination !== target) yaw = atan2(destination.x - pos.x, destination.z - pos.z);
    // The cable detaches at windup. Keep Jaw at the standing pivot
    // rate through the cut so a knee cannot whip across the blades.
    const cutting = g.e === e && p.pass?.direct && p.pass.zone;
    let rate =
      g.e === e && p.cable === "titan" && d < h * 0.5 + 7
        ? 0.14 + pressure * 0.25
        : (e.low && !cutting ? 1.6 : 0.89) * (1 + pressure * 0.38);
    if (g.e === e && p.ready) rate = 0;
    followScout(e, yaw, rate, dt, passing);
    const dash = id === "armored" || e.low;
    const ranged = id === "war" || id === "beast";
    // Steam is centered on the planted body. Lead an incoming aerial
    // pass, but get inside the actual radius before venting at a runner.
    const lead = id === "colossal" ? (p.ground ? 0 : 1) : 0.4;
    let reach = ranged ? 76 : dash ? chargeRange : attackRadius(e) + lead;
    const enter = id === "colossal" ? 14 : e.low ? 7.8 : 9.8;
    const forward = facing(e.yaw);
    const turn = abs(deltaAngle(e.yaw, yaw));
    if (e.chase) {
      // Close before the first ranged cast, but don't chase a fleeing
      // Scout indefinitely when a shot is already available.
      if (id === "war" && !e.sequence && e.age < 2.32) reach = chargeRange;
      // Plant short of an elevated opponent. The last few metres are
      // a measured step into guard, leaving room to strike over the ledge.
      const high = id === "attack" || id === "female" ? smooth(((p.pos.y - pos.y) / h - 0.38) / 0.24) : 0;
      const corner = destination === target ? 1 : smooth(horizontal(pos, destination) / (h * 0.24));
      const gap = (d - reach) / h;
      const room = smooth((gap - 0.175 * high) / 0.34);
      const drive = smooth((e.chase - gatherTime) / 0.64) * (1 - smooth((turn - 0.32) / 0.89));
      const approach = lerp(speed, 1.35, high * smooth(gap / 0.12));
      speed = lerp(speed, lerp(approach, h * pace * (1 + 0.09 * pressure), room), drive * corner);
      // A shortened step carries less momentum into the windup.
      reach -= 0.2 * high * drive;
    }
    const intent = clamp((d - enter) * 0.2, 0, 1) * clamp(1.65 - turn, 0, 1);
    e.vel.lerp(forward.multiplyScalar(speed * intent * chaseRate(e)), decay(4, dt));
    if (!e.timeout && d < reach && (!e.low || destination === target) && turn < 1.5) {
      startWind(g, e, target, e.delay * (g.night ? 0.84 : 1) * (1 - 0.21 * pressure));
    }
  } else if (e.attackTime) {
    e.turn *= Math.exp(-4 * dt);
    if (e.wind < 0.78) {
      followScout(e, yaw, 0.38, dt, passing);
      if (id === "war" || id === "beast" || e.low || id === "armored") {
        e.target.lerp(target, decay(id === "beast" ? 6 : 3.5, dt));
        e.dir.copy(e.target).sub(e.pos).setY(0).normalize();
      }
    }
    act(g, e, dt, (att) => impact(g, att));
  } else {
    e.turn *= Math.exp(-6 * dt);
    if (e.guard && !e.stun && !e.guard.locked) followScout(e, yaw, e.low ? 0.49 : 0.31, dt, passing);
    e.vel.multiplyScalar(Math.exp(-5 * dt));
  }
  skirtFalls(g, e);
  walkStreet(e, dt, g.forest ? g.district : null);
  e.pose.contact = e.target;
  advanceGiant(e, time, dt, g);
  if (e.guard?.check) {
    const kick = interceptHit(g, e);
    if (kick) dodgeOrDamage(g, e.guard.check.loss + (g.night ? 4 : 0), kick, e);
  } else if (sweepTime(e) <= 0) {
    const guard = e.guard;
    guard.done = true;
    const hand = guard.side > 0 ? e.palm : e.handL;
    g.emit("swat", hand, 0, e.id);
    // A last-moment escape or a change of height can evade the actual
    // palm. A warning is not a guarantee that the attack will connect.
    if (inSweep(p, e) && hand.distanceTo(target) < Math.max(2.3, e.h * 0.124)) {
      const kick = target.clone().sub(e.pivot).setY(0).normalize().multiplyScalar(24);
      dodgeOrDamage(g, (guard.light ? 20 : 24) + (g.night ? 5 : 0), kick, e);
    }
  }
  travelStones(g, e, target, dt);
}
function travelStones(g, e, target, dt) {
  checkStones(g, dt, (s) => {
    if (s.pos.distanceTo(target) < 8.5 && e.hp > 0)
      dodgeOrDamage(g, 33, s.to.clone().sub(s.from).setY(0).normalize().multiplyScalar(29), e, s);
  });
}
