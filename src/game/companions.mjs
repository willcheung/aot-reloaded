import { timeLeft } from "./openings.mjs";
import { locatePart } from "./zones.mjs";
import { bladeStop } from "./blade.mjs";
import { ground } from "../world/woodland.mjs";
import { alarmGate } from "./campaign.mjs";
import { fly, pilot } from "./scout.mjs";
import { strikeDuration } from "./flight.mjs";
import { V } from "../shared.mjs";

// A second pilot with his own gas, snag checks, gear and clock. He flies
// a right-hand line through the first six gates. At the fork he releases
// both reels and plants a single hook in a tree across the clearing.
export function leadScout(flight) {
  const { p } = flight;
  p.pos.x += 2.65;
  p.pos.z -= 1.85;
  p.pos.y = p.floor = p.surface = ground(p.pos.x, p.pos.z);
  return flight;
}

export function flyWithLevi(g) {
  const r = g.levi;
  if (!g.trial.started || r.departed) return;
  const { trial: t } = r;
  // Follow real race time including penalties. Stop once Levi has left the
  // course, even if the player releases the hook or resets a gate.
  // A winning six-ring sprint can end before Levi gets there. Finish his
  // independent line off the player's clock so even that margin is measured.
  const finish = g.story?.rematch && g.result === "finished";
  while (r.total < 10 && (r.total + 1 / 240 < g.trial.clock || (finish && t.index < alarmGate))) {
    const exit = t.clock - (t.splits[alarmGate - 1] ?? Infinity);
    if (exit > 1.2) break;
    if (exit >= 0)
      r.step(1 / 120, {
        left: exit < 0.88,
        x: -1,
        z: 0.64,
        jump: exit < 0.9,
        dash: exit > 0.4 && exit < 0.41,
      });
    else r.step(1 / 120, { hook: true, z: 1, x: 0.53, strike: t.ready && (t.index === 1 || t.index === 4) });
    r.take();
  }
  r.departed = r.total >= 10 || t.clock - (t.splits[alarmGate - 1] ?? Infinity) > 1.2;
}

export const lookout = new V(9, 0, 36);
export function watchTrail(g) {
  const p = pilot();
  p.pos.copy(lookout);
  p.surface = p.floor = 0;
  p.free = true;
  const aim = new V(21, 41, 4);
  const turn = Math.sign(aim.x - p.pos.x);
  p.view = p.yaw = Math.atan2(aim.x - p.pos.x, p.pos.z - aim.z) - turn * 0.2;
  return {
    p,
    aim,
    turn,
    time: 0,
    forest: true,
    district: g.district,
    falls: g.falls,
    // The other Scout's actions must never score a hit or steal a cue.
    emit() {},
  };
}

// Cut across the line of attack, then aim a real hook into the canopy.
export function intercept(g) {
  const r = watchTrail(g),
    { p } = r;
  const yaw = g.p.view;
  const forward = new V(Math.sin(yaw), 0, -Math.cos(yaw));
  const across = new V(-forward.z, 0, forward.x);
  p.pos.copy(g.p.pos).addScaledVector(forward, 1.35).addScaledVector(across, -2.06);
  p.pos.y += 0.36;
  p.ground = false;
  p.air = 1;
  p.view = p.yaw = yaw + Math.PI * 0.4;
  p.vel.copy(g.p.vel).multiplyScalar(0.46).addScaledVector(across, 16.6);
  p.vel.y = Math.max(p.vel.y, 2.6);
  p.boost = 0.23;
  // He arrives under load. Commit the free-hand slash before firing the
  // next hook. Only the player's attacks have authority to deal damage.
  p.flightState.weight = 1;
  p.flightState.age = 0.4;
  p.flightState.yaw = p.yaw;
  p.swing = 0.01;
  r.aim.copy(p.pos).addScaledVector(across, 25).addScaledVector(forward, 9);
  r.aim.y += 22;
  return r;
}

// The ally takes a running start, jumps, banks and lets go of a real
// precision hook. Advance on world time so focus and hit stops apply.
export function escapeClearing(g, dt, neutral) {
  const r = g.escape;
  const { p, time, turn } = r;
  r.e = g.e;
  r.time += dt;
  const covering = !!g.story.blocked;
  if (r.guard && p.pass) {
    // The original guard must still be there. A solo strike can beat
    // Levi to the wrist, in which case he simply flies past.
    if (r.guard === g.e.guard && !r.guard.done && g.e.hp) {
      fly(r, neutral, dt);
      if (!p.pass && g.story.team === "arm") g.story.team = "missed";
      return;
    }
    p.pass = null;
    g.story.team = "missed";
  }
  const pin = r.time >= (covering ? 0.188 : 0.08) && r.time < 0.92;
  if (pin && !p.pinDown) {
    const eye = p.pos.clone();
    eye.y += 1;
    p.sight = r.district.cast(eye, r.aim.clone().sub(eye).normalize(), p.pos);
  }
  fly(
    r,
    {
      ...neutral,
      pin,
      jump: !covering && time < 0.14 && r.time >= 0.14,
      z: 1,
      x: turn * (r.time < 0.88 ? 0.25 : -0.5),
    },
    dt,
  );
  if (covering && time < strikeDuration && r.time >= strikeDuration) {
    const point = p.pos.clone();
    point.y += 1.18;
    g.emit("rescueCut", point);
  }
  r.departed = r.time >= 2.8;
}

// The player can keep the automatic block by ignoring the offer.
// Leave enough time to arrive before the swat locks its target.
export function canSignal(g) {
  const { story: m, e } = g;
  return !!(
    m?.rescued &&
    !m.returned &&
    e.id === "armored" &&
    e.hp &&
    !g.down &&
    e.guard &&
    !e.guard.check &&
    !e.guard.done &&
    e.guard.strikeAt - e.guard.age > 0.75 &&
    !(g.p.pass?.zone >= 3)
  );
}

export function signalLevi(g) {
  if (!canSignal(g)) return;
  g.story.returned = true;
  g.story.team = "arm";
  g.teamGuard = g.e.guard;
  g.emit("team");
}

export function advanceRescue(g, dt, neutral) {
  const m = g.story;
  // A dropped follow-up or a different disable releases the ordinary
  // combat controls without credit for a team finish.
  const expected = m.team === "knee" ? "arm" : m.team === "nape" ? "leg" : null;
  if (expected && (!timeLeft(g) || g.opening.part !== expected)) m.team = "missed";
  if (g.teamGuard) joinGuard(g);
  if (!g.escape.departed) escapeClearing(g, dt, neutral);
}

function joinGuard(g) {
  const { e, teamGuard: guard } = g;
  if (!guard) return;
  if (guard !== e.guard || guard.done || !e.hp) {
    g.story.team = "missed";
    g.teamGuard = null;
    return;
  }
  // Let the wrist settle behind the neck before crossing the elbow.
  if (guard.age < guard.rise) return;
  g.teamGuard = null;
  const r = (g.escape = watchTrail(g)),
    { p } = r,
    dir = guard.side;
  r.guard = guard;
  r.e = e;
  p.zone = dir > 0 ? 3 : 4;
  locatePart(p, e);
  const axis = new V(-Math.sin(e.yaw), 0, -Math.cos(e.yaw));
  const across = new V(axis.z, 0, -axis.x).multiplyScalar(dir);
  p.pos.copy(p.zonePoint).addScaledVector(axis, 6).addScaledVector(across, -7);
  p.pos.y += 3;
  p.vel.copy(across).multiplyScalar(21).addScaledVector(axis, -14);
  p.vel.y = -10;
  p.ground = false;
  p.air = p.flightState.weight = 1;
  p.view = p.yaw = p.flightState.yaw = Math.atan2(-axis.x, axis.z);
  p.flightState.age = 0.4;
  p.swing = 0.01;
  p.pass = {
    start: p.pos.clone(),
    age: 0,
    dir,
    speed: p.vel.length(),
    zone: p.zone,
    committed: true,
    direct: true,
    axis,
    heading: p.yaw,
    duration: 0.42,
    form: "rise",
    paired: true,
    reach: 0.16,
  };
  r.aim.copy(e.nape).addScaledVector(axis, 18).addScaledVector(across, 24);
  r.aim.y += 19;
  // fly() resolves scenery, reach, skin mark and the Titan's injury
  // on Levi's own pilot. Only share the opening, never player score.
  r.emit = (type, point, number, id, data) => {
    if (type !== "arm") return;
    data.cut.time = g.time;
    g.opening = { ...r.opening, until: g.time + r.opening.duration };
    g.story.team = "knee";
    g.story.knee = dir > 0 ? 1 : 2;
    bladeStop(g, 12);
    g.emit("arm", point, number, id, data);
    g.emit("rescueCut", point);
  };
}
