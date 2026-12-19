// Swarm's rooftop bell is a separate structure from the masonry towers.
// All dimensions are metres relative to the centre of the hanging bell.
import { Body, Box, Cylinder, Vec3, World } from "cannon-es";
import { launch, terrace } from "./ward.mjs";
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
  const frame = {
    bodies,
    world: null,
    elapsed: 0,
    angle: 0,
    omega: 0,
    landed: false,
    broken: 0,
    threshold: pieces.map((p) => p.at),
    shock: new V(),
    scars: [],
    revision: 0,
  };
  frame.rim = { x: bell.x, r: 1.65 };
  frame.clapper = { x: bell.x, r: 0.26 };
  followBell(frame);
  contacts(frame);
  chime.addEventListener("collide", ({ contact }) => {
    if (!chime.mass || frame.impact || Math.abs(contact.getImpactVelocityAlongNormal()) <= 3) return;
    const offset = contact.bi === chime ? contact.ri : contact.rj;
    frame.impact = bell.clone().add(chime.position).add(offset);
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
    body.velocity.x += 0.71 * f.shock.x;
    body.velocity.z += 0.71 * f.shock.z;
    body.angularVelocity.set(0.92 * sign, side * 0.38, -side * (id === "post" ? 3.1 : 1.28));
  }
  f.broken++;
}

function loadStone(mark, loss) {
  mark.loss = loss;
  // A low blow needs more force to carry up into the coping.
  mark.crack = clamp(Math.floor(5 + 0.44 * loss - (terrace.h - mark.point.y)), 0, 8);
}

// Repairs happen during the supply stop. Replace only the timbers
// the crew can restore. The other loose pieces stay where they landed.
export function repairBell(s) {
  const f = s.gantry;
  // Repoint the most recent damage first, including strikes that did
  // not knock down any timber. The stone platform itself stays solid.
  let left = 100 - s.strength;
  for (const scar of f.scars) {
    loadStone(scar, Math.min(left, scar.loss));
    left -= scar.loss;
  }
  f.scars = f.scars.filter((mark) => mark.loss > 0);
  f.revision++;
  if (!f.world) return;
  for (const [i, b] of f.bodies.entries()) {
    if (!b.mass || f.threshold[i] >= s.strength) continue;
    f.world.removeBody(b);
    f.bodies[i] = build(pieces[i]);
    f.world.addBody(f.bodies[i]);
    f.broken--;
  }
  contacts(f);
}

// A swipe travels sideways while closing. Project the animated knuckles
// onto the nearest stone face instead of using the old aim from windup.
function wallStrike(e) {
  const m = e.model;
  const point = new V(0, -1.44 * m.profile.hand * m.scale, 0).applyMatrix4(m.sides[1].hand.matrixWorld);
  const { w, d, x, z, h } = terrace;
  const u = point.x - x,
    v = point.z - z;
  const side = Math.abs(u) - w / 2 > Math.abs(v) - d / 2;
  point.x = x + (side ? (Math.sign(u) * w) / 2 : clamp(u, 0.1 - w / 2, w / 2 - 0.1));
  point.z = z + (side ? clamp(v, 0.1 - d / 2, d / 2 - 0.1) : (Math.sign(v || 1) * d) / 2);
  point.y = clamp(point.y, 0.2, h - 0.28);
  return point;
}

// Keep the authored health gates and the same number of supports. The
// closest intact joint of each kind carries the shock into the yoke.
function loadSupports(f, point) {
  const distance = (i) => (bell.x + pieces[i].x - point.x) ** 2 + (bell.z + pieces[i].z - point.z) ** 2;
  for (const kind of ["brace", "knee"]) {
    let next, near;
    for (let i = 0; i < pieces.length; i++) {
      if (pieces[i].id !== kind || f.bodies[i].mass) continue;
      if (next == null || f.threshold[i] > f.threshold[next]) next = i;
      if (near == null || distance(i) < distance(near)) near = i;
    }
    if (near !== next) [f.threshold[near], f.threshold[next]] = [f.threshold[next], f.threshold[near]];
  }
}

export function strikeBell(g, attacker, loss = attacker?.impact) {
  const { gantry: f, hits, strength } = g.swarm;
  let point,
    kick = (f.omega < 0 || (!f.omega && hits % 2 === 0) ? -1 : 1) * 1.32;
  if (attacker) {
    point = wallStrike(attacker);
    // Merge repeated hits on one face. A blow around the corner has a
    // different path through the mortar, even if the two fists were close.
    let scar = f.scars.find(
      ({ point: p }) => (p.x === point.x || p.z === point.z) && p.distanceToSquared(point) < 1.6,
    );
    if (!scar) {
      scar = { point, loss: 0 };
      f.scars.push(scar);
    }
    loadStone(scar, scar.loss + loss);
    f.revision++;
    loadSupports(f, point);
    f.shock.set(terrace.x - point.x, 0, terrace.z - point.z).setLength(Math.sqrt(loss / 6));
    // The trunnion runs along X. A side hit can break a knee without
    // driving the same pendulum motion as a head-on blow.
    kick = -1.47 * f.shock.z;
    if (scar.crack >= 2) {
      const seam = point.clone().setY(terrace.h).addScaledVector(f.shock, 1.18);
      g.emit("scuff", seam, 0.52, attacker.id, {
        home: terrace,
        secondary: true,
        normal: new V(0, 1, 0),
        drift: f.shock.clone().multiplyScalar(4.7),
      });
    }
  }
  f.omega = clamp(f.omega + kick, -2.2, 2.2);
  if (!strength) g.swarm.failure = tick;
  return point;
}

export function stepBell(g, dt) {
  const { swarm: s } = g,
    f = s.gantry;
  if (!f.world && !f.omega && !s.failure && s.strength > 75) return;
  f.elapsed += dt;
  while (f.elapsed >= tick - 1e-9) {
    f.elapsed -= tick;
    if (!f.bodies.at(-1).mass) swing(f);
    let split;
    for (let i = 0; i < pieces.length; i++) {
      const at = f.threshold[i];
      if (f.bodies[i].mass || at < s.strength || (at === 0 && s.failure < failureDelay)) continue;
      if (!f.world) f.world = simulation(f.bodies);
      release(f, i);
      split = pieces[i];
    }
    if (split) {
      contacts(f);
      g.emit("splinter", bell.clone().add(split), s.failure ? 2 : 1);
    }
    if (f.broken && f.bodies.some((b) => b.mass && b.sleepState !== Body.SLEEPING)) f.world.step(tick);
    if (f.impact && !f.landed) {
      f.landed = true;
      g.emit("bellDrop", f.impact);
    }
  }
}
