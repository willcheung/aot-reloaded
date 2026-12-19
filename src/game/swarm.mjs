import { inSwipeLane } from "./swipe.mjs";
import { titanReach } from "./grapple.mjs";
import { clearShot } from "../world/anchors.mjs";
import { breakLine } from "./traversal.mjs";
import { resetBalance } from "../animation/acrobatics.mjs";
import { resetMoves, transferCut } from "./skills.mjs";
import { V, clamp, lerp, decay, deltaAngle } from "../shared.mjs";
import { bell, makeGantry, stepBell, strikeBell, repairBell } from "../world/gantry.mjs";
import { launch } from "../world/ward.mjs";
import {
  advanceGiant,
  buildGiant,
  giant,
  poseGiant,
  turnTo,
  horizontal,
  facing,
} from "../characters/giant.mjs";
import { sweepTime } from "./nape.mjs";
import { skirtFalls } from "../world/traffic.mjs";
import { checkCrowd } from "../world/checks.mjs";
import { waypoint } from "../world/streets.mjs";
import { fullCharge } from "./shift.mjs";
import {
  act,
  attackRadius,
  cancel,
  dodgeOrDamage,
  oppose,
  releaseAt,
  startWind,
  walkStreet,
} from "./rival.mjs";

// Front, flank and rear entries all connect to streets on the district grid.
// Each squad has different foot speeds so they don't arrive in file order.
const M = { id: "march", name: "Normal", pace: 2.64, delay: 1.08, move: "Swipe", loss: 21, impact: 6 };
const S = { id: "slender", name: "Runner", pace: 4.22, delay: 0.79, move: "Snatch", loss: 17, impact: 4 };
const B = { id: "bulky", name: "Heavy", pace: 2.02, delay: 1.28, move: "Heavy blow", loss: 29, impact: 10 };
const waves = [
  [
    [M, 0, 30],
    [B, -7, 16],
    [S, 6, 2],
    [M, 23, 36],
    [M, -27, 36],
  ],
  [
    [B, 0, 20],
    [M, 27, 36],
    [S, -38, 36],
    [M, -32, 72],
    [S, 27, 72],
    [S, -6, -10],
    [B, 6, 9],
  ],
  [
    [S, 0, 14],
    [B, -25, 36],
    [M, 25, 36],
    [M, -7, 5],
    [B, 31, 72],
    [S, -45, 72],
    [M, 7, -10],
    [M, -36, 9],
    [S, 46, 36],
  ],
];
export const quota = waves.reduce((total, w) => total + w.length, 1);
export { bell };
export const stores = [
  { title: "Repair crew", detail: "Restore 35 bell and 40 health. Block the next bell hit." },
  { title: "Tailwind", detail: "Reel in 25% faster and use 25% less gas." },
  { title: "Aftershock", detail: "Perfect cuts stun nearby street Titans for 2 seconds." },
];

export function setupSwarm(g) {
  const gantry = makeGantry();
  g.district.bellFrame = gantry;
  g.swarm = {
    wave: 0,
    strength: 100,
    gantry,
    failure: 0,
    units: [],
    captain: null,
    alive: 0,
    interlude: false,
    ranks: [0, 0, 0],
    precise: 0,
    repairs: 0,
    hits: 0,
    alarm: 0,
    manualUntil: 0,
    charge: 0,
    used: false,
    shift: null,
    drawing: null,
    shield: 0,
  };
  g.remaining = 0;
  sendWave(g);
}

function sendWave(g) {
  const { swarm: s, p } = g;
  s.wave++;
  g.falls.length = 0;
  if (g.fallPairs) g.fallPairs.length = 0;
  g.fallTime = 0;
  s.interlude = false;
  s.alarm = s.precise = s.manualUntil = 0;
  g.next = 0;
  p.pos.copy(launch);
  resetMoves(p);
  p.vel.set(0, 0, 0);
  p.ready = p.precision = false;
  p.ground = true;
  breakLine(p);
  p.sideKeys = 0;
  p.hookDown = false;
  p.floor = launch.y;
  p.view = p.pitch = p.yaw = p.lean = p.air = p.contact = p.focus = 0;
  resetBalance(p);
  p.stun = p.dash = p.boost = p.swing = p.intent = p.cd = p.grip = p.reload = p.hookTime = 0;
  p.invuln = 1;
  const line = waves[s.wave - 1];
  const slots = { march: 0, bulky: 0, slender: 0 };
  s.units = line.map(([spec, x, z], i) => {
    const size = 1 + (((i * 13 + s.wave * 17) % 11) - 5) * 0.015;
    const slot = slots[spec.id]++;
    const e = buildGiant({ ...spec, normal: true, slot, hp: 1 }, i, x, z, Math.atan2(-x, 62 - z), size);
    e.order = i;
    e.phase = (i + s.wave) * 2.417;
    e.pace *= (g.night ? 1.28 : 1) * [1.15, 1.46, 1.57][s.wave - 1];
    e.hunter = (i === 4 && s.wave === 2) || (i === 7 && s.wave === 3);
    e.goal = new V();
    e.sieging = false;
    e.aim = clamp(Math.atan2(e.face.y - p.pos.y - 0.9, horizontal(e.pos, p.pos)), -0.42, 0.5);
    poseGiant(e, g.time);
    return e;
  });
  if (s.wave === waves.length) {
    const captain = giant(g.start, 0, -20);
    if (g.night) captain.maxHp = ++captain.hp;
    captain.order = s.units.length;
    s.captain = captain;
    s.units.push(captain);
  }
  s.count = s.alive = s.units.length;
  select(g, s.units[0]);
  g.emit("spawn", bell, s.wave, "swarm");
}

export function resupply(g, choice) {
  const s = g.swarm;
  if (!s?.interlude || g.result || !Number.isInteger(choice) || !stores[choice]) return false;
  s.ranks[choice]++;
  if (choice === 0) {
    s.shield++;
    s.strength = Math.min(100, s.strength + 35);
    repairBell(s);
    g.p.health = Math.min(100, g.p.health + 40);
  }
  sendWave(g);
  return true;
}

// Use the closest point of the actual stone platform. Each attacker can hit
// a different face of the foundation, even if a front lane has filled up.
function edge(e) {
  return e.goal.set(clamp(e.pos.x, -6.725, 6.725), Math.min(e.h * 0.72, 15.4), clamp(e.pos.z, 59.3, 71.7));
}
export function toBell(e) {
  return Math.hypot(Math.max(0, Math.abs(e.pos.x) - 6.725), Math.max(0, Math.abs(e.pos.z - 65.5) - 6.2));
}
export function select(g, e) {
  const { p } = g;
  if (g.e !== e) g.opening = null;
  g.e = e;
  p.zone = 0;
  p.ready = p.precision = false;
  p.focus = p.contact = 0;
  p.dist = p.pos.distanceTo(e.nape);
  if (p.cable === "titan" || p.hooked) breakLine(p);
}
function priority(g, e) {
  const travel = g.p.pos.distanceTo(e.nape);
  if (!e.normal || e.hunter) return 13 + travel * 0.46;
  const eta = Math.max(0, toBell(e) - e.h * 0.245) / e.pace;
  // Releasing at speed can put the bell between us and the old
  // nearest threat. Prefer a reachable approach before sending the
  // reticle across a roof. This never fires or extends a hook.
  const gear = g.p.pos.clone();
  gear.y += 1.05;
  // A bobbing runner can hide its upper back behind an eave while the
  // face is still in sight. Lead it on the near side before sending the
  // player against their momentum to a distant formation.
  const visible = clearShot(g.district, gear, e.pivot) || clearShot(g.district, gear, e.face);
  const delay = travel > titanReach + e.h * 0.09 || !visible ? 3.7 : 0;
  return eta + travel * 0.18 + delay - (e.sieging ? 3 : 0) - e.impact * 0.19;
}
function nextThreat(g) {
  let best,
    cost = Infinity;
  for (const e of g.swarm.units)
    if (e.hp) {
      const k = priority(g, e);
      if (k < cost) {
        cost = k;
        best = e;
      }
    }
  return best;
}
// Acquire once at launch, never chase the reticle while a cable is attached.
function aimed(g, input) {
  const p = g.p;
  // Include mouse travel from the same frame as the grapple button.
  // Otherwise a fast turn followed by a hook would latch onto the previous target.
  const yaw = p.view + input.dx;
  const pitch = clamp(p.pitch + input.dy, -1.14, 1.15);
  const dir = new V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  let best = null,
    fit = 0.908;
  for (const e of g.swarm.units)
    if (e.hp) {
      const ray = e.pivot.clone().sub(p.pos);
      ray.y -= 1.04;
      let d = ray.length();
      const score = ray.normalize().dot(dir) - 0.00019 * d;
      if (score > fit) {
        fit = score;
        best = e;
      }
    }
  return best;
}
export function target(g, input) {
  const { swarm: s, p } = g;
  if (!s || s.interlude || p.pass || g.next || s.alive < 2) return;
  if (input.cycle) {
    const total = s.units.length;
    for (let i = 1; i < total; i++) {
      const e = s.units[(g.e.order + Math.sign(input.cycle) * i + total) % total];
      if (!e.hp) continue;
      select(g, e);
      s.manualUntil = g.time + 2.6;
      g.emit("focus");
      break;
    }
  } else if (!p.zone && p.free && !p.cable && g.time >= s.manualUntil && !p.ready && !p.grip) {
    const best = aimed(g, input);
    if (best && best !== g.e) select(g, best);
  }
}

function settleHit(g, e) {
  const { p, swarm: s } = g;
  if (e.sieging) {
    if (toBell(e) > e.h * 0.356) return;
    if (s.shield) {
      s.shield--;
      g.emit("ward", bell);
      return;
    }
    const harm = e.impact + (g.night ? 2 : 0);
    s.strength = Math.max(0, s.strength - harm);
    s.hits++;
    s.alarm = 1;
    const point = strikeBell(g, e, harm);
    g.emit("breach", point, harm);
    return;
  }
  const radius = attackRadius(e);
  const hand = p.pos.clone().sub(e.pos).setY(0);
  if (hand.length() > radius || p.pos.y > e.h * 1.064 || hand.normalize().dot(e.dir) < -0.12) return;
  if (inSwipeLane(e, p)) dodgeOrDamage(g, e.loss, hand.multiplyScalar(22), e);
}
function avoidCrowd(g, e) {
  if (e.pose.rise) return;
  // Steer along the outside of a queue instead of pushing other attackers
  // into walls. The lead transform and the NPC's neck remain on the same rig.
  for (const other of g.swarm.units) {
    if (other === e || !other.hp || other.fall) continue;
    const dx = e.pos.x - other.pos.x,
      dz = e.pos.z - other.pos.z;
    const gap = (e.h + other.h) * 0.16;
    const d2 = dx * dx + dz * dz;
    if (d2 >= gap * gap) continue;
    const d = Math.max(0.012, Math.sqrt(d2)),
      force = Math.min(5, (gap - d) * 1.88) / d;
    const side = e.order % 2 ? 0.34 : -0.34;
    e.vel.x += (dx + dz * side) * force;
    e.vel.z += (dz - dx * side) * force;
  }
}
function canSnatch({ p, swarm }, e) {
  if (e.id !== "march" || e.sieging || !p.ground || e.target.y - e.pos.y <= e.h * 0.72) return false;
  // Opening both arms needs more space than walking shoulder to shoulder.
  // In a crowd keep the one-handed swipe and its bystander contacts.
  return !swarm.units.some(
    (other) =>
      other !== e && other.hp && !other.fall && horizontal(e.pos, other.pos) < (e.h + other.h) * 0.24,
  );
}
function normal(g, e, dt) {
  const { p, time } = g;
  if (!e.hp || e.fall) return;
  const dist = horizontal(e.pos, p.pos);
  const ward = toBell(e);
  const canReach = dist < attackRadius(e) + 1.7 && p.pos.y < e.h * 1.17;
  const defend = ward < e.h * 0.271 && !e.hunter;
  const grappled = g.e === e && p.cable === "titan" && dist < e.h * 0.5 + 7;
  if (e.stun) e.vel.multiplyScalar(Math.exp(-9 * dt));
  else if (e.attackTime) {
    e.turn *= Math.exp(-5 * dt);
    if (!e.sieging && e.wind < 0.58) e.target.lerp(p.pos, decay(2.6, dt));
    act(g, e, dt, () => settleHit(g, e));
    if (!e.attackTime) e.timeout += g.night ? 0.05 : 0.59;
  } else {
    const intercept = (!defend && (canReach || e.hunter)) || (defend && grappled && e.sequence % 2 === 0);
    const goal = intercept ? p.pos : edge(e);
    const distance = horizontal(goal, e.pos);
    const atGate = !intercept && defend;
    const dest = distance > 10 ? waypoint(e, goal, time) : goal;
    const angle = Math.atan2(dest.x - e.pos.x, dest.z - e.pos.z);
    const diff = Math.abs(deltaAngle(e.yaw, angle));
    turnTo(e, angle, grappled ? 0.134 : e.id === "slender" ? 1.32 : 0.81, dt);
    e.aim = lerp(
      e.aim,
      clamp(Math.atan2(e.face.y - goal.y - 0.8, Math.max(1, distance)), -0.41, 0.61),
      decay(3, dt),
    );
    const closing = atGate ? 0 : clamp((distance - (intercept ? 4 : e.h * 0.212)) * 0.91, 0, 1);
    e.vel.lerp(facing(e.yaw).multiplyScalar(e.pace * closing * clamp(1.88 - diff, 0, 1)), decay(5, dt));
    if (!e.timeout && diff < 1.28 && (atGate || (intercept && canReach))) {
      e.sieging = atGate;
      startWind(g, e, goal, e.delay * (g.night ? 0.73 : 0.91));
      if (!atGate) e.target.y += 0.89;
      // Commit at the warning, even if the scout dives off the roof.
      e.pose.highSnatch = canSnatch(g, e);
    }
    if (!e.attackTime) e.sieging = false;
  }
  const drive = e.vel.clone();
  avoidCrowd(g, e);
  skirtFalls(g, e);
  walkStreet(e, dt);
  if (!e.attackTime) e.pose.highSnatch = false;
  e.pose.contact = e.target;
  advanceGiant(e, time, dt, g);
  e.vel.copy(drive);
}
export function advanceSwarm(g, dt) {
  const s = g.swarm;
  s.alarm = Math.max(0, s.alarm - dt * 1.7);
  for (const e of s.units) {
    if (e.normal) normal(g, e, dt);
    else oppose(g, dt, e);
    if (g.result || s.failure) break;
  }
  if (!g.result && !s.failure) checkCrowd(g, dt);
  stepBell(g, dt);
}
export function fastestThreat(g) {
  if (!g.swarm) return g.e;
  let next = Infinity,
    warning = null;
  for (const e of g.swarm.units) {
    if (!e.hp) continue;
    const shot = g.stones.find((s) => s.sender === e);
    const sweep = sweepTime(e);
    if (!shot && !Number.isFinite(sweep) && (e.sieging || !e.wind || e.resolved)) continue;
    const delay = shot
      ? shot.duration - shot.age
      : Number.isFinite(sweep)
        ? sweep
        : releaseAt(e) - e.attackTime;
    if (delay < next) {
      warning = e;
      next = delay;
    }
  }
  return warning;
}

export function rewardCut(g, perfect) {
  const { p, swarm: s, e } = g;
  if (!s.used && s.charge < fullCharge) {
    s.charge = Math.min(fullCharge, s.charge + (perfect ? 2 : 1));
    if (s.charge === fullCharge) g.emit("charged", p.pos);
  }
  if (!e.hp) {
    s.alive--;
    g.next = s.alive ? 0.42 : 2.2;
    if (s.alive) {
      p.grip = 0.41;
      p.reload = 0.46;
    }
  }
  if (!perfect) return;
  s.precise++;
  if (s.precise === 2) {
    g.score += 475;
    s.repairs++;
    s.strength = Math.min(100, s.strength + 8);
    g.emit("bonus", bell, 475);
  }
  const rank = s.ranks[2];
  if (rank) {
    const radius = 29;
    for (const other of s.units)
      if (other.hp && other.normal && other !== e && horizontal(other.pos, e.pos) <= radius) {
        cancel(other, rank * 2);
        other.sieging = false;
        other.hit = 0.83;
      }
    g.emit("resonate", e.nape, radius);
  }
}
export function finishTransfer(g) {
  const s = g.swarm;
  g.next = 0;
  if (s.alive) select(g, transferCut(g) || nextThreat(g));
  else if (s.wave === waves.length) {
    g.score += 10 * s.strength;
    g.end("won");
  } else {
    s.interlude = true;
    g.emit("cleared", bell, s.wave);
  }
}
