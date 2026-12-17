// Swarm's rooftop bell is a separate structure from the masonry towers.
// All dimensions are metres relative to the centre of the hanging bell.
import { Body, Box, Cylinder, Vec3, World } from "cannon-es";
import { launch } from "./ward.mjs";
import { V, clamp } from "../shared.mjs";

export const bell = new V(0, launch.y + 2.85, 68);
export const breachTime = 2.25;
const pivot = 1.65;
const tick = 1 / 120;
const failureDelay = 0.24;
const height = launch.y - bell.y;
const pieces = [];
function beam(id, side, at, x, y, z, w, h, d, tilt = 0, roll = 0) {
  pieces.push({ id, side, at, x, y, z, w, h, d, tilt, roll });
}
for (const i of [-1, 1]) {
  beam("foot", i, -1, i * 2.52, -2.65, 0, 0.86, 0.4, 4.65);
  beam("stump", i, -1, i * 2.52, -2.18, 0, 0.61, 0.54, 0.68);
  beam("post", i, 0, i * 2.52, -0.015, 0, 0.61, 3.79, 0.68);
  beam("brace", i, i < 0 ? 75 : 50, i * 2.52, -0.72, 1.04, 0.38, 3.99, 0.4, -0.52);
  beam("brace", i, i < 0 ? 25 : 0, i * 2.52, -0.72, -1.04, 0.38, 3.99, 0.4, 0.52);
  beam("knee", i, i < 0 ? 50 : 25, i * 1.97, 1.32, 0, 0.32, 1.55, 0.35, 0, i * 0.79);
}
beam("lintel", 0, 0, 0, 2.21, 0, 6.55, 0.66, 0.73);
beam("bell", 0, 0, 0, 0, 0, 3.42, 2.8, 3.42);
export const framePieces = pieces;

// The same cut list supplies walking contacts. Only fixed timbers block
// the scout. A snapped brace leaves the path clear until it is repaired.
function contacts(f) {
  f.obstacles = [];
  for (const [i, p] of pieces.entries()) {
    if (f.bodies[i].mass || p.id === "bell") continue;
    const x = bell.x + p.x,
      y = bell.y + p.y,
      z = bell.z + p.z;
    const lo = y - p.h / 2,
      hi = y + p.h / 2;
    if (p.tilt || p.roll) {
      const dx = -Math.sin(p.roll) * p.h,
        dz = Math.sin(p.tilt) * p.h,
        dy = Math.cos(p.roll + p.tilt) * p.h;
      const a = new V(x - dx / 2, y - dy / 2, z - dz / 2);
      f.obstacles.push({ lo, hi, rod: { a, x: dx, y: dy, z: dz, r: p.w / 2, length: dx * dx + dz * dz } });
    } else {
      f.obstacles.push({ x, z, lo, hi, w: p.w / 2, d: p.d / 2, c: 1, s: 0 });
    }
  }
  if (!f.bodies.at(-1).mass) f.obstacles.push(f.rim, f.clapper);
}

// Approximate the lip and clapper separately, so a slide clears the rim.
function followBell(f) {
  const c = Math.cos(f.angle),
    s = Math.sin(f.angle);
  f.rim.z = bell.z - (pivot + 0.94) * s;
  f.rim.lo = bell.y + pivot - (pivot + 1.18) * c - 1.65 * Math.abs(s);
  f.rim.hi = bell.y + 1.58;
  f.clapper.z = bell.z - (pivot + 1.42) * s;
  f.clapper.lo = bell.y + pivot - (pivot + 1.42) * c - 0.26;
  f.clapper.hi = f.clapper.lo + 0.52;
}
const box = (w, h, d) => new Box(new Vec3(w / 2, h / 2, d / 2));

function build(spec) {
  const { id, x, y, z, w, h, d, tilt, roll } = spec;
  // Shorten the cut faces where mortises and straps interlock. Releasing
  // two overlapping timbers would otherwise create an explosive impulse.
  const tenon = id === "brace" || id === "knee";
  const body = new Body({
    mass: 0,
    position: new Vec3(x, y, z),
    linearDamping: 0.09,
    angularDamping: 0.25,
    sleepTimeLimit: 0.35,
    sleepSpeedLimit: 0.22,
  });
  body.quaternion.setFromEuler(tilt, 0, roll);
  if (id === "bell") {
    body.addShape(new Cylinder(0.87, 1.33, 2.21, 12), new Vec3(0, 0.4, 0));
    body.addShape(new Cylinder(1.36, 1.72, 0.48, 16), new Vec3(0, -0.945, 0));
    body.addShape(new Cylinder(0.14, 0.18, 0.47, 6), new Vec3(0, -1.41, 0));
  } else body.addShape(box(w * 0.96, h * (tenon ? 0.79 : 0.985), d * 0.96));
  return body;
}

function simulation(bodies) {
  const world = new World({ gravity: new Vec3(0, -23, 0), allowSleep: true });
  world.defaultContactMaterial.friction = 0.63;
  world.defaultContactMaterial.restitution = 0.08;
  world.solver.iterations = 13;
  function slab(x, y, z, w, h, d) {
    world.addBody(new Body({ position: new Vec3(x, y, z), shape: box(w, h, d) }));
  }
  // The terrace is finite. An ejected timber can go over the ledge and
  // land on the pavement below.
  slab(0, height - launch.y / 2, -2.5, 13.45, launch.y, 12.4);
  slab(0, -bell.y - 0.5, 0, 100, 1, 100);
  for (const i of [-1, 1]) {
    slab(i * 6.5, height + 0.45, -2.5, 0.68, 0.9, 12);
    slab(i * 4.46, height + 0.32, -8.31, 4.39, 0.64, 0.91);
  }
  for (const b of bodies) world.addBody(b);
  return world;
}

export function makeGantry() {
  const bodies = pieces.map(build);
  const chime = bodies.at(-1);
  const frame = { bodies, world: null, elapsed: 0, angle: 0, omega: 0, landed: false, broken: 0 };
  frame.rim = { x: bell.x, r: 1.65 };
  frame.clapper = { x: bell.x, r: 0.26 };
  followBell(frame);
  contacts(frame);
  chime.addEventListener("collide", ({ contact }) => {
    if (chime.mass && Math.abs(contact.getImpactVelocityAlongNormal()) > 3) frame.impact = true;
  });
  return frame;
}

// The bell rotates about its crown. When the yoke snaps it inherits the
// tangent velocity of that swing, then the rigid-body solver takes over.
function swing(f) {
  const chime = f.bodies.at(-1);
  f.omega += (-15.2 * Math.sin(f.angle) - 1.32 * f.omega) * tick;
  f.angle += f.omega * tick;
  chime.position.set(0, pivot * (1 - Math.cos(f.angle)), -pivot * Math.sin(f.angle));
  chime.quaternion.setFromEuler(f.angle, 0, 0);
  chime.aabbNeedsUpdate = true;
  followBell(f);
}

function release(f, i) {
  const part = pieces[i],
    body = f.bodies[i];
  const { side, id, w, h, d } = part;
  body.type = Body.DYNAMIC;
  body.mass = id === "bell" ? 940 : 125 * w * h * d;
  body.updateMassProperties();
  body.wakeUp();
  if (id === "bell") {
    body.velocity.set(0.33, pivot * Math.sin(f.angle) * f.omega, -pivot * Math.cos(f.angle) * f.omega + 1.2);
    body.angularVelocity.set(f.omega - 0.87, 0.11, 0.62);
  } else if (id === "lintel") {
    body.velocity.set(-0.86, 1.3, -3.86);
    body.angularVelocity.set(-0.9, -0.47, -0.61);
  } else {
    const sign = part.z < 0 ? -1 : 1;
    body.velocity.set(side * (id === "knee" ? -0.83 : 1.88), 0.5, sign * (id === "post" ? 1.6 : 1.25));
    body.angularVelocity.set(0.92 * sign, side * 0.38, -side * 1.28);
  }
  f.broken++;
}

// Repairs happen during the supply stop. Replace only the timbers
// the crew can restore. The other loose pieces stay where they landed.
export function repairBell(s) {
  const f = s.gantry;
  if (!f.world) return;
  for (const [i, b] of f.bodies.entries()) {
    if (!b.mass || pieces[i].at >= s.strength) continue;
    f.world.removeBody(b);
    f.bodies[i] = build(pieces[i]);
    f.world.addBody(f.bodies[i]);
    f.broken--;
  }
  contacts(f);
}

export function strikeBell(g) {
  const { gantry: f, hits, strength } = g.swarm;
  f.omega = clamp(f.omega + (f.omega < 0 || (!f.omega && hits % 2 === 0) ? -1 : 1) * 1.32, -2.2, 2.2);
  if (!strength) g.swarm.failure = tick;
}

export function stepBell(g, dt) {
  const { swarm: s } = g,
    f = s.gantry;
  if (!f.world && !f.omega && !s.failure && s.strength > 75) return;
  f.elapsed += dt;
  while (f.elapsed >= tick - 1e-9) {
    f.elapsed -= tick;
    if (!f.bodies.at(-1).mass) swing(f);
    let split = false;
    for (let i = 0; i < pieces.length; i++) {
      const { at } = pieces[i];
      if (f.bodies[i].mass || at < s.strength || (at === 0 && s.failure < failureDelay)) continue;
      if (!f.world) f.world = simulation(f.bodies);
      release(f, i);
      split = true;
    }
    if (split) {
      contacts(f);
      g.emit("splinter", bell, s.failure ? 2 : 1);
    }
    if (f.broken && f.bodies.some((b) => b.mass && b.sleepState !== Body.SLEEPING)) f.world.step(tick);
    if (f.impact && !f.landed) {
      f.landed = true;
      const p = f.bodies.at(-1).position;
      g.emit("bellDrop", new V(bell.x + p.x, launch.y, bell.z + p.z));
    }
  }
}
