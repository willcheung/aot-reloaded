import { tilePlane } from "../world/shingles.mjs";
import { V, clamp, decay, smooth } from "../shared.mjs";

const { abs, hypot, sin, cos, min } = Math;
const probe = { support: null };

// At street level a shallow touchdown can carry much more speed than
// a deep drop. Don't ask a running foot to arrest it in one stride.
export function carriesLanding(v, drop, floor) {
  return drop < 29 && (drop > 9 || (floor < 0.35 && drop > 3 && v.x * v.x + v.z * v.z > 32 ** 2));
}

function openEdge(district, x, z, floor, v, speed) {
  const sample = (t) => district.surface(x + v.x * t, z + v.z * t, 0.29);
  const gap = min(0.165, 5.8 / speed);
  if (floor - sample(gap) < 1.45 || floor - sample(gap + 0.044) < 1) return false;
  const lift = clamp(speed * 0.21, 4.6, 7.7);
  for (const t of [0.034, 0.075, 0.11]) if (sample(t) > floor + lift * t + 0.08) return false;
  return lift;
}

// Use the landing solver's forecast for the pose only. The sole still
// has to find the edge in collision() before it can push off.
export function readEdge(p, district, eta, roof, forward, dt) {
  const f = p.flightState,
    v = p.vel;
  if (!f.assisted || f.vault || !district) return;
  let step = f.ledge;
  let goal = 0;
  if (
    forward > 0.4 &&
    roof &&
    !roof.rubble &&
    !roof.fixture &&
    !district.trunks &&
    eta < 0.2 &&
    !p.braking &&
    !p.jet &&
    !p.kick &&
    !p.swing &&
    !f.action &&
    !f.wall &&
    !f.cork &&
    !f.rollAngle &&
    !f.rebound &&
    !p.assist &&
    !p.queue
  ) {
    const impact = -v.y + 23 * eta;
    const speed = hypot(v.x, v.z);
    if (speed >= 16 && impact > 8 && impact < 18.6) {
      const x = p.pos.x + v.x * eta,
        z = p.pos.z + v.z * eta;
      const floor = district.surface(x, z, 0.29);
      if (floor > 2.4 && openEdge(district, x, z, floor, v, speed)) {
        step ??= { weight: 0, side: p.plant || 1, age: 0 };
        if (step.roof !== roof) {
          step.roof = roof;
          step.pitch = roof.axis && roof.rise ? tilePlane(roof) : null;
        }
        step.eta = eta;
        goal = smooth((0.19 - eta) / 0.107);
      }
    }
  }
  if (!step) return;
  step.weight += (goal - step.weight) * decay(28, dt);
  f.ledge = step.weight > 0.001 || goal ? step : null;
}

// A single foot can rebound from a narrow lip. The collision sweep
// already found real support here. Trade horizontal speed for lift,
// leaving both blocking faces and the controller's collision radius alone.
export function vault(g, p, x, z, roof) {
  const f = p.flightState,
    { vel: v, floor } = p;
  if (
    !roof ||
    roof.fixture ||
    roof.rubble ||
    roof.stage >= 2 ||
    floor < 2.4 ||
    f.vault ||
    f.wall ||
    p.braking ||
    p.plunge ||
    p.stun ||
    p.skate ||
    p.reload ||
    v.y < -18 ||
    f.rollAngle ||
    f.cork ||
    f.action ||
    f.rebound ||
    g.district.trunks
  )
    return false;
  const speed = hypot(v.x, v.z);
  if (speed < 16) return false;
  const lift = openEdge(g.district, x, z, floor, v, speed);
  if (!lift) return false;
  const leave = Math.sqrt(speed * speed - lift * lift) * 0.93;
  v.multiplyScalar(leave / speed);
  v.y = lift;
  const side = f.ledge?.side || p.plant || 1;
  f.vault = { age: 0, side, pitch: f.ledge?.pitch, weight: f.ledge?.weight || 0, foot: new V(x, floor, z) };
  f.ledge = null;
  g.emit("jump", f.vault.foot.clone());
  return true;
}

function wallFace(p, district, input, wall, preview = false) {
  const { pos, vel } = p;
  // Sample the side of the moving capsule. Exclude slopes, foliage,
  // rubble and small fixtures. The far leg has to fit the same face.
  const alongX = abs(vel.x) > abs(vel.z);
  const speed = alongX ? vel.x : vel.z;
  const side = alongX ? vel.z : vel.x;
  if (abs(speed) < 7 || abs(side) > abs(speed) * (preview ? 1.1 : 0.48) || vel.y < -12 || vel.y > 10) return;
  const sx = sin(p.view),
    cz = cos(p.view);
  const { x: lateral = 0, z: forward = 0 } = input;
  const dx = sx * forward + cz * lateral,
    dz = -cz * forward + sx * lateral;
  if ((alongX ? dx : dz) * Math.sign(speed) < 0.32) return;
  for (let n = -1; n <= 1; n += 2) {
    if (side * n > 1.4 || (alongX ? dz : dx) * n > 0.31) continue;
    const reach = preview ? 1.1 + min(2.2, 0.092 * abs(side)) : 0.61;
    const x = pos.x - (alongX ? 0 : n * reach);
    const z = pos.z - (alongX ? n * reach : 0);
    if (district.surface(x, z, 0.012, probe) < pos.y + 1.3) continue;
    const b = probe.support;
    if (!b || b.fixture || b.rubble || b.stage >= 2 || b.h < pos.y + 0.98) continue;
    const plane = n * (alongX ? b.z : b.x) + (alongX ? b.d : b.w) / 2;
    const gap = n * (alongX ? pos.z : pos.x) - plane;
    if (gap < 0.26 || gap > reach + 0.01) continue;
    if (preview) return { block: b, gap, n: new V(alongX ? 0 : n, 0, alongX ? n : 0) };
    if (wall)
      return (
        wall.block === b && wall.alongX === alongX && wall.sign === Math.sign(speed) && wall.normal === n
      );
    const lead = (alongX ? b.x - pos.x : b.z - pos.z) * Math.sign(speed) + (alongX ? b.w : b.d) / 2;
    if (lead < abs(speed) * 0.14) continue;
    const s = (alongX ? n : -n) * Math.sign(speed);
    return {
      side: s,
      block: b,
      alongX,
      normal: n,
      sign: Math.sign(speed),
      plane,
      n: new V(alongX ? 0 : n, 0, alongX ? n : 0),
      yaw: Math.atan2(alongX ? speed : 0, alongX ? 0 : -speed),
      age: 0,
      stride: clamp(0.235 - abs(speed) * 0.003, 0.14, 0.207),
    };
  }
}

// Enter only on the actual wall side, with the stick steering along it.
// Two or three short footfalls can check a fall. There is no attraction
// to the surface, extra launch or fresh jump allowance.
export function followWall(g, input, dt) {
  const { p, district } = g,
    f = p.flightState;
  const a = f.vault;
  if (a) {
    if (a.started) a.age += dt;
    else a.started = true;
    if (p.cable || p.dash || p.stun || p.jet || p.kick || p.plunge || p.ground || p.pass || p.swing)
      a.stop ??= a.age;
    if (a.age > 0.56 || (a.stop != null && a.age - a.stop > 0.15)) f.vault = null;
  }
  const run = f.wall;
  // One run per approach. A long facade cannot repeatedly reset the
  // stride budget while the harness stays beside the same wall.
  const last = f.lastWall;
  if (last && (p.ground || p.pos.dot(last.n) - last.plane > 0.94 || p.pos.dot(last.n) < last.plane - 0.1))
    f.lastWall = null;
  if (run?.end != null) {
    run.end += dt;
    // Let the last stride spend its angular speed instead of freezing
    // both knees when the player fires the next cable or kicks away.
    run.phase = run.leavePhase + (0.049 / run.stride) * decay(1 / 0.049, run.end);
    if (run.end > 0.34) f.wall = null;
    return;
  }
  const free =
    g.assisted &&
    !district.trunks &&
    !p.ground &&
    !p.stun &&
    !p.dash &&
    !p.braking &&
    !p.pass &&
    !p.jet &&
    !p.kick &&
    !p.plunge &&
    !p.swing &&
    !p.assist &&
    !p.queue &&
    !p.land &&
    !f.rollAngle &&
    !f.cork &&
    !f.rebound &&
    !f.action &&
    !f.vault &&
    p.pos.y - p.floor > 0.95;
  // A closing line brings the sword to the wall before the capsule
  // arrives. Lead the harness away from it without changing the line.
  if (!run) {
    const near = free && p.cable === "roof" && wallFace(p, district, input, null, true);
    if (near || f.braceWall) {
      const brace = f.braceWall;
      const weight = brace && (!near || near.block === brace.block) ? brace.weight : 0;
      const goal = near ? smooth((2.48 - near.gap) / 1.55) : 0;
      const next = near || brace;
      next.weight = weight + (goal - weight) * decay(23, dt);
      f.braceWall = next.weight > 0.001 ? next : null;
    }
  }
  const touch = free && !p.cable && wallFace(p, district, input, run);
  if (!run && (!touch || (touch.block === f.lastWall?.block && touch.n.equals(f.lastWall.n)))) return;
  const wall = run || (f.wall = touch);
  if (!run) {
    wall.brace = f.braceWall?.block === wall.block ? f.braceWall.weight : 0;
    f.braceWall = null;
  }
  if (!touch || wall.age >= wall.stride * 3) {
    f.lastWall = { block: wall.block, plane: wall.plane, n: wall.n };
    wall.end = dt;
    wall.kick = !!p.kick;
    wall.leavePhase = wall.phase;
    wall.slide = -(wall.alongX ? p.vel.x : p.vel.z) * 0.023;
    wall.phase += (0.049 / wall.stride) * decay(1 / 0.049, dt);
    wall.gap = (wall.alongX ? wall.plant.x - p.pos.x : wall.plant.z - p.pos.z) - (wall.slide * dt) / 0.023;
    wall.push = wall.kick ? p.vel.dot(wall.n) : 0;
    wall.lift = wall.kick ? p.vel.y : 0;
    return;
  }
  wall.age += dt;
  const beat = wall.age / wall.stride - 0.67;
  const index = Math.round(beat);
  if (wall.index !== index) {
    wall.index = index;
    const wait = (index - beat) * wall.stride;
    wall.plant = p.pos.clone().addScaledVector(p.vel, wait);
    wall.plant.y += 0.54;
    wall.plant.addScaledVector(wall.n, wall.plane - wall.plant.dot(wall.n));
  }
  wall.phase = beat;
  const load = 1 - smooth(abs(beat - index) / 0.32);
  if (p.vel.y < 0) p.vel.y = min(0, p.vel.y + 52 * dt * load);
}
