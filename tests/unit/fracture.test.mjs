import { test } from "node:test";
import assert from "node:assert/strict";
import { Body, Sphere, Vec3 } from "cannon-es";
import { Run } from "../../src/simulation.mjs";
import { fly } from "../../src/game/scout.mjs";
import { V, random } from "../../src/shared.mjs";
import { ejectDust, skim } from "../../src/render/pressure.js";
import { District, floorLevels, launch, roofs, blocks, topAt } from "../../src/world/ward.mjs";
import { Fractures, pieceLimit } from "../../src/world/fracture.mjs";
import { houseContact } from "../../src/animation/contact.mjs";
import { advanceFalls } from "../../src/animation/fall.mjs";
import { fallStudy, studyLength } from "../../src/animation/fall-study.mjs";

const normal = new V(0, 1, 0);
function block() {
  const district = new District();
  const point = district.tether(launch, 0, 0, -1);
  const home = point.building;
  const events = [];
  return {
    district,
    home,
    point,
    events,
    falls: [],
    emit(type, powerAt) {
      events.push([type, powerAt.y]);
    },
  };
}

test("a live roof yields over time, catches a weak load, and can fail again under a heavier load", () => {
  const g = block(),
    { district: d, home: b, point } = g;
  const hit = (energy) => d.hit(b, point, normal, energy, 11);
  const height = () => d.surface(b.x, b.z, 0);
  const roof = height();
  assert.equal(hit(51), 2);
  assert.equal(height(), roof);
  assert.equal(d.intact(roofs.get(b).chimney), false);
  advanceFalls(g, 1 / 20);
  assert.ok(height() > b.h && height() < roof);
  advanceFalls(g, 1);
  assert.equal(height(), b.h);
  assert.equal(hit(140), 3);
  advanceFalls(g, 1);
  assert.equal(height(), b.h * floorLevels[2]);
  assert.equal(hit(600), 3);
  let previous = height();
  for (let i = 0; i < 155; i++) {
    advanceFalls(g, 1 / 120);
    assert.ok(height() <= previous);
    assert.ok(previous - height() < 0.21);
    previous = height();
  }
  assert.equal(height(), b.h * floorLevels[0]);
  assert.equal(hit(999), 0);
  assert.equal(d.collapsing.size, 0);
  assert.ok(d.rubble.size);
  for (const pile of d.block(b).spill) {
    const y = d.surface(pile.x, pile.z, 0);
    assert.equal(y, pile.h + pile.rise);
    assert.ok(y > 0.5);
    assert.ok(houseContact(pile, new V(pile.x, y + 0.09, pile.z), 0.1, new V()) > 0);
    assert.equal(new District().surface(pile.x, pile.z, 0), 0);
  }
});

test("a progressive collapse has the same landings regardless of display frequency", () => {
  function run(rate) {
    const g = block(),
      { district: d, home: b, point } = g;
    d.hit(b, point, normal, 880, 9);
    const levels = [];
    for (let i = 1; i <= rate * 2; i++) {
      advanceFalls(g, 1 / rate);
      if (i % (rate / 6) === 0) levels.push(d.surface(b.x, b.z, 0));
    }
    const thuds = g.events.filter(([kind]) => kind === "settle");
    assert.deepEqual(
      thuds,
      floorLevels
        .slice()
        .reverse()
        .map((h) => ["settle", b.h * h]),
    );
    const stock = g.events.filter(([kind]) => kind === "timber");
    assert.ok(stock.length > 0);
    assert.equal(stock.length, d.wrecks.size);
    return { levels, events: g.events };
  }
  assert.deepEqual(run(30), run(144));
  assert.deepEqual(run(60), run(144));
});

test("only newly exposed courses detach, and a snapped chimney does not fall twice", () => {
  const g = block(),
    { district: d, home: b, point } = g;
  const field = new Fractures();
  d.hit(roofs.get(b).chimney, point, normal, 5);
  d.hit(b, point, normal, 93, 10);
  const damage = d.block(b);
  field.split(d, b, damage);
  assert.equal(field.pieces.filter((p) => p.kind === "tile").length, 16);
  assert.equal(field.pieces.filter((p) => p.kind === "brick").length, 0);
  assert.equal(field.pieces.filter((p) => p.kind === "wall").length, 0);
  const course = damage.course;
  advanceFalls(g, 0.55);
  field.split(d, b, damage, course);
  field.split(d, b, damage, damage.course);
  assert.equal(field.pieces.filter((p) => p.kind === "tile").length, 16);
  assert.equal(field.pieces.filter((p) => p.kind === "wall").length, 12);
  assert.equal(field.solids.get(b).height, b.h * floorLevels[2]);
  const snap = () =>
    field.pieces.map((p) => [p.age, ...p.body.position.toArray(), ...p.body.quaternion.toArray()]);
  field.advance(0.095, []);
  const positions = snap();
  field.advance(0, []);
  assert.deepEqual(snap(), positions);
});

test("a moving Titan displaces the debris, which lands and clears on a bounded budget", () => {
  const stage = { index: 6, site: 0, clock: 0 },
    g = fallStudy(stage);
  const field = new Fractures(),
    seen = new Map();
  let contacts = 0,
    peak = 0,
    limbs = 0;
  for (let i = 1; i < studyLength * 60; i++) {
    stage.clock = i / 60;
    fallStudy(stage);
    for (const [b, d] of g.district.changed)
      if (d.stage >= 2 && d.course < (seen.get(b) ?? 4)) {
        field.split(g.district, b, d, seen.get(b));
        seen.set(b, d.course);
      }
    field.advance(1 / 60, g.falls, () => contacts++);
    peak = Math.max(peak, field.pieces.length);
    limbs = Math.max(limbs, field.targets.size);
    for (const { body } of field.pieces) {
      assert.ok(Number.isFinite(body.position.length()));
      assert.ok(body.velocity.length() < 25.001);
      assert.ok(body.angularVelocity.length() < 12.001);
    }
  }
  assert.ok(peak > 20 && peak <= pieceLimit);
  assert.ok(contacts > 5 && limbs > 0);
  // Let the last fragments finish falling without looping the viewer.
  for (let i = 0; i < 180; i++) field.advance(1 / 60, []);
  assert.equal(field.pieces.length, 0);
});
test("fragments slide down the correct pitch of intact neighbouring roofs until the rafters fail", () => {
  for (const axis of ["x", "z"])
    for (const sign of [-1, 1]) {
      const b = blocks.find((b) => b.axis === axis && b.rise > 1.5 && !b.tower);
      const field = new Fractures(),
        district = new District();
      field.support(district, b);
      const { body } = field.solids.get(b);
      const pos = new Vec3(b.x, 0, b.z);
      pos[axis] += sign * (axis === "x" ? b.w : b.d) * 0.22;
      const surface = topAt(b, pos.x, pos.z);
      pos.y = surface + 0.45;
      const shard = new Body({ shape: new Sphere(0.15), mass: 1, position: pos });
      field.world.addBody(shard);
      for (let i = 0; i < 24; i++) field.world.step(1 / 90);
      assert.ok(shard.position.y > b.h && Math.sign(shard.velocity[axis]) === sign);
      assert.equal(district.hit(b, new V(b.x, b.h, b.z), normal, 48, 9), 2);
      field.support(district, b);
      assert.ok(!field.world.bodies.includes(body));
      assert.equal(field.solids.get(b).body.shapes.length, 1);
      for (let i = 0; i < 45; i++) field.world.step(1 / 90);
      assert.ok(Math.abs(shard.position.y - b.h - 0.15) < 0.05);
    }
});
test("reversing the incoming slide reverses the shear passed to a roof without changing damage", () => {
  function fire(vx) {
    const { district, home, point } = block(),
      field = new Fractures();
    assert.equal(district.hit(home, point, normal, 72, 11, new V(vx, 0, 0)), 2);
    field.split(district, home, district.block(home));
    return field.pieces.map((p) => p.body.velocity);
  }
  const east = fire(9),
    west = fire(-9);
  assert.equal(east.length, west.length);
  for (const [i, v] of east.entries()) {
    assert.ok(v.x > west[i].x + 2);
    assert.equal(v.y, west[i].y);
  }
});
test("a scout on a failing roof loses her footing, drops under gravity and absorbs the landing", () => {
  const g = new Run(),
    { p, district } = g;
  const b = district.tether(launch, 0, 0, -1).building;
  p.pos.set(b.x, 0, b.z);
  p.floor = p.pos.y = p.surface = topAt(b, b.x, b.z);
  const y = p.floor;
  assert.equal(district.hit(b, p.pos, normal, 570, 15), 3);
  let airborne = false,
    gap = 0,
    landings = 0;
  for (let i = 0; i < 200; i++) {
    advanceFalls(g, 1 / 120);
    fly(g, { x: 0, z: 0, dx: 0, dy: 0 }, 1 / 120);
    if (i === 0) {
      assert.ok(!p.ground);
      assert.ok(Math.abs(y - p.pos.y - 23 / (120 * 120)) < 0.00001);
    }
    airborne ||= !p.ground;
    gap = Math.max(gap, p.pos.y - p.floor);
    assert.ok(p.pos.y >= p.floor);
    landings += g.take().filter((e) => e.type === "land").length;
  }
  assert.ok(airborne && gap > 0.75);
  assert.ok(p.ground && p.pos.y === district.block(b).deck);
  assert.equal(landings, 1);
});
test("a bottom-storey collapse scatters nearby cargo once and lets it settle", () => {
  const g = block(),
    { district, home, point } = g;
  district.hit(home, point, normal, 101, 12);
  advanceFalls(g, 1.5);
  assert.equal(district.wrecks.size, 0);
  district.hit(home, point, normal, 761, 14);
  advanceFalls(g, 1.5);
  assert.ok(district.wrecks.size > 0);
  const count = district.wrecks.size;
  advanceFalls(g, 5);
  assert.equal(district.loose.length, 0);
  assert.equal(district.wrecks.size, count);
});

test("a wall and the street shed chips from the struck face with the incoming panel's tangential velocity", () => {
  for (const street of [true, false]) {
    const { district, home, point } = block();
    district.hit(home, point, normal, 50, 11);
    const field = new Fractures();
    field.split(district, home, district.block(home));
    const tile = field.pieces.find((p) => p.kind === "tile");
    field.pieces = [tile];
    // Isolate this panel from neighbouring roofs. It will land on the
    // street or strike the side of a tall fixed wall.
    const origin = 500;
    if (!street) field.support(district, { x: origin + 3, z: origin, w: 2, h: 16, d: 14 });
    const body = tile.body;
    tile.age = 0.21;
    // The nominal cleanup time expires well before impact.
    tile.life = tile.age + 0.055;
    body.position.set(origin, street ? 4 : 8, origin);
    body.velocity.set(street ? 6 : 15, street ? -8 : -2, 3);
    body.quaternion.setFromEuler(0.3, 0.15, 0.17);
    body.angularVelocity.set(0.12, -0.28, 0.09);
    const hits = [];
    field.advance(0.62, [], (point, kind, speed, hit) => hits.push({ point, kind, speed, ...hit }));
    assert.equal(hits.length, 1);
    const hit = hits[0];
    assert.equal(hit.kind, "tile");
    assert.ok(hit.speed > 8);
    assert.ok(hit.normal.distanceTo(street ? normal : new V(-1, 0, 0)) < 1e-5);
    assert.ok(Math.abs(street ? hit.point.y : hit.point.x - origin - 2) < 1e-4);
    assert.ok(Math.abs(hit.normal.dot(hit.drift)) < 1e-5);
    assert.ok(hit.drift.z > 2);
  }
});

test("falling panels and low dust deflect out of the struck face and inherit the slide", () => {
  const wall = new V(-1, 0, 0);
  for (const side of [-1, 1]) {
    const out = [],
      slide = new V(0, 0, side * 11);
    ejectDust(out, random(), 0.45, new V(), wall, slide, 0.91, 0.94, false, false);
    assert.ok(out.length >= 8);
    let velocity = 0;
    for (const shot of out) {
      assert.ok(shot.origin.dot(wall) > 0);
      assert.ok(shot.vel.dot(wall) > 0);
      velocity += shot.vel.z;
    }
    assert.ok(velocity * side > 0);
    const vel = skim(new V(10, 1, -side), wall, slide, 0.62, random());
    assert.ok(vel.dot(wall) > 0);
    assert.ok(vel.z * side > 2);
    assert.ok(vel.length() <= 16);
  }
});

test("a hand and trunk landing within one beat throw separate dust without two camera shakes", () => {
  const site = { index: 5, site: 2, clock: 1.84 };
  const g = fallStudy(site);
  const floor = g.events.filter((e) => e.data && !e.data.home && (e.type === "impact" || e.type === "scuff"));
  assert.deepEqual(
    floor.map((e) => e.type),
    ["impact", "scuff"],
  );
  const [hand, body] = floor;
  assert.ok(body.data.radius > 2 * hand.data.radius);
  assert.ok(body.point.distanceTo(hand.point) > 4);
  assert.ok(body.number > hand.number);
});
