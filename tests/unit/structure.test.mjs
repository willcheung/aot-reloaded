import { test } from "node:test";
import assert from "node:assert/strict";
import { V } from "../../src/shared.mjs";
import { Run } from "../../src/simulation.mjs";
import { advanceGiant, poseGiant } from "../../src/characters/giant.mjs";
import { checkStones } from "../../src/game/rival.mjs";
import { District, blocks, floorLevels } from "../../src/world/ward.mjs";
import { supportAt } from "../../src/world/bearing.mjs";
import { hitFacade } from "../../src/world/strikes.mjs";
import { strikeTrees, brushTrees, trees, dropTrees } from "../../src/world/grove.mjs";

// First unobstructed house across the street from the starting avenue.
const home = blocks.find((b) => b.x > 13 && b.x < 14 && b.z > 23 && b.z < 24);
const edge = home.x - home.w * 0.5;
const wall = new V(-1, 0, 0);
const dt = 1 / 120;
function settle(d) {
  const g = { emit() {} };
  const courses = [d.block(home).course];
  for (let i = 0; i < 360 && d.collapsing.size; i++) {
    d.clock += dt;
    d.settle(dt, g);
    const course = d.block(home).course;
    if (courses.at(-1) !== course) courses.push(course);
  }
  assert.equal(d.collapsing.size, 0);
  return courses;
}

test("equal blows at different storeys remove only the courses above the failed supports", () => {
  for (const [height, expected] of [
    [0.94, [3, 2]],
    [0.42, [3, 2, 1]],
    [0.21, [3, 2, 1, 0]],
  ]) {
    const d = new District();
    const point = new V(edge, home.h * height, home.z);
    const oldSurface = d.surface(home.x, home.z, 0);
    assert.equal(d.hit(home, point, wall, 160, 11), 3);
    assert.equal(d.surface(home.x, home.z, 0), oldSurface);
    assert.deepEqual(settle(d), expected);
    assert.equal(d.surface(home.x, home.z, 0), home.h * floorLevels[expected.at(-1)]);
  }
});

test("one broken corner can bridge the floor, then repeat blows load both neighbouring posts", () => {
  const d = new District();
  const p = new V(edge, 0.21 * home.h, home.z - home.d * 0.5);
  const hit = () => d.hit(home, p, wall, 95, 11);
  assert.equal(hit(), 3);
  assert.deepEqual(settle(d), [3, 2]);
  const { frame } = d.block(home);
  assert.equal(frame.lost, 1);
  assert.equal(supportAt(home, frame, p.x, p.z, 0), 0);
  assert.ok(supportAt(home, frame, p.x + home.w, p.z + home.d, 0) > 0.8);
  const [post, near, , far] = frame.wear[0];
  assert.equal(hit(), 0);
  assert.equal(frame.wear[0][0], post);
  assert.ok(frame.wear[0][1] - near > 4 * (frame.wear[0][3] - far));
  assert.equal(frame.wear[0][1], frame.wear[0][2]);
  assert.equal(hit(), 3);
  assert.deepEqual(settle(d), [2, 1, 0]);
  assert.equal(frame.marks.length, 1);
  assert.equal(new District().block(home), home);
  assert.equal(home.frame, undefined);
});

test("only an inward moving arm damages the wall, once per attack, and separate hits retain separate marks", () => {
  const g = new Run();
  const e = g.e;
  e.smash = 0.4;
  e.sequence = 12;
  const horizon = 0.041;
  const sample = { r: 1, last: new V(edge - 0.8, 4, home.z), lead: new V() };
  const state = { samples: [sample] };
  const around = new Set([home]);
  function swing(x, z) {
    sample.lead.set(x, 0, z).multiplyScalar(horizon);
    hitFacade(g, e, state, 1, around, horizon, e.model.sides[0]);
  }
  swing(0, 32);
  swing(-24, 0);
  assert.equal(g.district.changed.size, 0);
  swing(17, 8);
  const d = g.district.block(home);
  assert.ok(d.drift.x === 0 && d.drift.z > 0);
  const before = d.stress;
  swing(27, 9);
  assert.equal(g.district.block(home).stress, before);
  e.sequence++;
  sample.last.z += 2.25;
  swing(17, 0);
  const damage = g.district.block(home);
  assert.equal(damage.frame.marks.length, 2);
  assert.ok(damage.stress > before);
  assert.equal(g.take().filter((ev) => ev.type === "impact").length, 2);
});

test("a live punch and kick can break a wall during contact, leaving the wind-up intact", () => {
  for (const start of [0, 1]) {
    const g = new Run({ start }),
      e = g.e;
    e.yaw = Math.PI * 0.5;
    e.pos.set(edge - 6, 0, home.z);
    e.target.set(home.x + 3, 2, home.z);
    e.dir.set(1, 0, 0);
    e.pose.contact = e.target.clone();
    poseGiant(e, 0);
    for (let i = 0; i < 181 && !g.district.changed.has(home); i++) {
      e.wind = Math.min(1, i / 116);
      e.smash = Math.min(1, Math.max(0, (i - 116) / 63));
      advanceGiant(e, i * dt, dt, g);
    }
    assert.ok(e.smash > 0 && e.smash < 0.76, e.id);
    const damage = g.district.block(home);
    assert.ok(damage.stage >= 1, e.id);
    assert.ok(Math.abs(damage.point.x - edge) < 0.4, e.id);
  }
});

test("street trees tilt away from the limb and their hinge responds only once", () => {
  const g = new Run();
  const tree = trees.find((t) => Math.abs(t.x) < 72 && Math.abs(t.z) < 66);
  const p = new V(tree.x - 0.2, tree.h * 0.49, tree.z);
  strikeTrees(g, g.e.id, p, 0.2, new V(0.5, 0, 0));
  assert.equal(g.district.timber.size, 0);
  strikeTrees(g, g.e.id, p, 0.2, new V(21, 0, 0));
  const hinge = g.district.timber.get(tree);
  assert.ok(hinge.dir.x > 0.8);
  strikeTrees(g, g.e.id, p, 0.2, new V(-22, 0, 0));
  assert.equal(hinge, g.district.timber.get(tree));
  dropTrees(g.district, dt);
  assert.ok(hinge.angle > 0);
  assert.equal(g.take().filter((ev) => ev.type === "timber" && ev.data.tree === tree).length, 1);
});

function throwAt(x, y0, y1) {
  const g = new Run({ start: 5 });
  g.take();
  const from = new V(0, y0, home.z),
    to = new V(x, y1, home.z);
  const shot = {
    from,
    to,
    pos: from.clone(),
    age: 0,
    duration: 0.5,
    launch: { scale: new V(1.3, 1.3, 1.3) },
    sender: g.e,
  };
  g.stones.push(shot);
  return { g, shot };
}

test("a fast rock cannot tunnel through a wall or land a hit behind a corner", () => {
  for (const x of [edge + 0.1, 20]) {
    const { g, shot } = throwAt(x, 3, 3);
    g.p.counter = { shot };
    checkStones(g, 0.55, () => assert.fail("unreachable target was hit"));
    assert.equal(g.stones.length, 0);
    assert.equal(g.p.counter, null);
    assert.equal(shot.cover.home, home);
    assert.ok(Math.abs(shot.pos.x + 1.3 * 0.96 - edge) < 0.01);
    assert.ok(g.district.block(home).stage >= 1);
    assert.equal(g.take().filter((ev) => ev.type === "rock").length, 1);
  }
});

test("a rock goes over a roof or through a newly opened lane after cover collapses", () => {
  for (const high of [true, false]) {
    const h = high ? 20 : 3;
    const { g, shot } = throwAt(home.x, h, h);
    let hits = 0;
    checkStones(g, dt, () => hits++);
    assert.equal(Number.isFinite(shot.stop), !high);
    if (!high) {
      g.district.hit(home, new V(edge, 0.21 * home.h, home.z), wall, 160, 11);
      settle(g.district);
    }
    checkStones(g, 0.54, () => hits++);
    assert.equal(hits, 1);
    assert.equal(shot.cover, null);
    assert.equal(g.stones.length, 0);
  }
});

test("a descending rock leaves the full parry window for a scout standing on the receiving roof", () => {
  for (const parried of [false, true]) {
    const { g, shot } = throwAt(home.x, 21, home.h + home.rise);
    let hits = 0;
    checkStones(g, shot.duration - 0.001, () => hits++);
    assert.equal(shot.cover.home, home);
    assert.equal(shot.stop, Infinity);
    assert.equal(g.stones.length, 1);
    assert.equal(g.district.changed.size, 0);
    checkStones(g, dt, (s) => {
      hits++;
      s.parried = parried;
    });
    assert.equal(hits, 1);
    assert.equal(g.district.changed.size, Number(!parried));
  }
});

test("rubble builds under a resting hand over several steps and stops at the walkable crest", () => {
  const d = new District();
  const point = new V(edge, home.h * 0.21, home.z);
  assert.equal(d.hit(home, point, wall, 160, 11), 3);
  let prior = 0,
    steps = 0;
  for (let i = 0; i < 360 && d.collapsing.size; i++) {
    d.clock += dt;
    d.settle(dt, { emit() {} });
    const pile = d.block(home).spill?.[0];
    if (!pile) continue;
    const y = d.surface(pile.x, pile.z, 0);
    assert.ok(y >= prior && y - prior < 0.11, "crest rose by " + (y - prior) + " m");
    prior = y;
    steps++;
  }
  assert.ok(steps >= 8);
  assert.ok(Math.abs(prior - 0.606) < 1e-6);
});

test("a felled crown rebounds once against masonry or settles onto the paving at its true length", () => {
  for (const wall of [true, false]) {
    const g = new Run();
    const tree = trees.find((t) => t.x === 6.13 && Math.floor(t.z) === (wall ? -82 : -75));
    const b = { dir: new V(1, 0, 0), angle: 0, omega: 3.3, version: -1 };
    g.district.timber.set(tree, b);
    let bounced = false;
    for (let i = 0; i < 300; i++) {
      dropTrees(g.district, dt, g);
      if (b.omega < 0) bounced = true;
    }
    assert.ok(bounced);
    assert.equal(b.version, g.district.version);
    const events = g.take().filter((e) => e.type === "bough");
    assert.equal(events.length, 1);
    const { point, data } = events[0];
    const height = tree.h * Math.cos(b.angle);
    assert.ok(Math.abs(height - point.y) < 0.024);
    if (wall) {
      assert.ok(data.normal.x < -0.95);
      assert.ok(height > tree.h * 0.91);
    } else {
      assert.equal(data.normal.y, 1);
      assert.ok(Math.abs(height - 0.18) < 1e-6);
    }
  }
});

test("the load of a falling forearm can press a trunk down while a light brush leaves it standing", () => {
  const g = new Run();
  const tree = trees.find((t) => t.x === 6.13 && Math.floor(t.z) === -75);
  const limb = { p: new V(tree.x - 0.3, 1.8, tree.z), v: new V(0.1, -0.2, 0) };
  const sample = { a: limb, b: limb, t: 0.5, r: 0.83, weight: 0.35 };
  const body = { e: g.e, mass: 0.7, contacts: [sample] };
  const graze = () => brushTrees(g, body, limb.p.x - 1, limb.p.z - 1, limb.p.x + 1, limb.p.z + 1);
  graze();
  assert.equal(g.district.timber.size, 0);
  body.mass = 4.5;
  graze();
  assert.ok(g.district.timber.get(tree).dir.x > 0);
});
test("A cut can throw a stationary Titan's arm into a building only once, only during the flinch", () => {
  const g = new Run(),
    e = g.e;
  const horizon = 0.041;
  const sample = { r: 1, last: new V(edge - 0.75, 4, home.z), lead: new V(20 * horizon, 0, 0) };
  const around = new Set([home]);
  const contact = (side = 0) =>
    hitFacade(g, e, { samples: [sample] }, 1, around, horizon, e.model.sides[side]);
  contact();
  assert.equal(g.district.changed.size, 0);
  const recoil = { kind: "arm", age: 0.18, mass: 1 };
  e.pose.impacts = [recoil];
  sample.lead.x *= -1;
  contact();
  assert.equal(g.district.changed.size, 0);
  sample.lead.x *= -1;
  contact();
  const d = g.district.block(home);
  assert.ok(d.stress > 0 && d.stage < 2);
  const stress = d.stress;
  contact(1);
  assert.equal(d.stress, stress);
  e.pose.impacts = [{ kind: "arm", age: 0.73, mass: 1 }];
  contact();
  assert.equal(d.stress, stress);
});
