import assert from "node:assert/strict";
import { test } from "node:test";
import { Run } from "../../src/simulation.mjs";
import { V } from "../../src/shared.mjs";
import { trees, stemRadius } from "../../src/world/grove.mjs";
import { scatterForest } from "../../src/world/forest-plan.mjs";
import { sweepScenery } from "../../src/world/scenery.mjs";
import { market } from "../../src/world/market.mjs";
import { glade } from "../../src/world/woodland.mjs";

const dt = 1 / 120;
const oak = trees.find((t) => t.x === 6.13 && t.z < -74 && t.z > -75);
function place(x, z, y = 0, forest = false) {
  const g = new Run({ forest });
  g.p.free = true;
  g.p.pos.set(x, y, z);
  g.p.ground = y === 0;
  g.p.floor = g.p.surface = 0;
  return g;
}
function run(g, keys, n = 80) {
  for (let i = 0; i < n; i++) g.step(dt, keys);
  return g.p;
}
for (const [name, id, side] of [
  ["street trunk", null, false],
  ["cart", 96, false],
  ["counter", 93, false],
  ["barrel", 86, true],
  ["crates", 85, true],
]) {
  test("Scenery • walk into a " + name + " from open pavement", () => {
    const c = id === null ? oak : market.stock[id].box.getCenter(new V());
    const g = place(c.x - (side ? 3 : 0), c.z + (side ? 0 : 3));
    const p = run(g, side ? { x: 1 } : { z: 1 });
    assert.ok(
      (side ? c.x - p.pos.x : p.pos.z - c.z) > 0.44,
      "walked through " + name + " at " + p.pos.toArray(),
    );
    assert.equal(p.ground, true);
    assert.ok(p.pos.y < 0.25);
    assert.ok(Math.abs(side ? p.vel.x : p.vel.z) < 0.6, "still accelerating into a solid");
  });
}
test("Scenery • on the terrace the side rail stops a run and the open front still allows takeoff", () => {
  const g = new Run();
  g.p.free = true;
  g.p.pos.z = 65.5;
  run(g, { x: 1 }, 105);
  assert.ok(g.p.pos.x < 6 && g.p.pos.x > 5.4);
  const h = new Run();
  h.p.free = true;
  run(h, { z: 1 }, 65);
  assert.ok(h.p.pos.z < 57 && !h.p.ground);
});
test("Scenery • a burst cannot tunnel through timber, and the high line clears it", () => {
  const g = place(oak.x, oak.z + 3);
  g.p.vel.z = -60;
  g.p.dash = 0.16;
  run(g, {}, 10);
  assert.ok(g.p.pos.z > oak.z + 0.42);
  const h = place(oak.x, oak.z + 3, oak.h + 1);
  h.p.vel.z = -60;
  h.p.dash = 0.16;
  run(h, {}, 10);
  assert.ok(h.p.pos.z < oak.z - 1);
});
test("Scenery • barrels support a landing, a broken shop releases the scout", () => {
  const shop = market.stock[86],
    c = shop.box.getCenter(new V());
  const g = place(c.x, c.z, 4);
  const p = run(g, {}, 90);
  assert.ok(p.ground && Math.abs(p.pos.y - shop.box.max.y) < 0.02);
  g.district.wrecks.set(shop, []);
  run(g, {}, 45);
  assert.ok(p.ground && p.pos.y < 0.17);
});
test("Scenery • the broad visible base of an Elderwood tree extends beyond its high trunk", () => {
  const t = glade.trunks.find((a) => a.x > 22 && a.x < 23 && a.z > 83 && a.z < 84);
  const g = place(t.x, t.z + t.radius + 4.8, 0, true);
  const p = run(g, { z: 1 }, 95);
  assert.ok(p.pos.z - t.z > 1.2 * t.radius + 0.22, "feet inside flared bark");
  assert.ok(p.pos.y < 2.2);
});
test("Elderwood • a rising Scout can slide out from the fork between a root and a low limb", () => {
  // A Colossal-first approach leaves the pilot under the round tip here.
  const { p, district } = place(-37.8, 26.8, 0.44, true);
  const end = new V();
  for (let i = 0; i < 96; i++) {
    p.vel.set(0, 8, 0);
    end.copy(p.pos).addScaledVector(p.vel, dt);
    sweepScenery(district, p, end);
    assert.ok(end.y >= 0 && !district.treeAt(end.x, end.z, 0.29));
    p.pos.copy(end);
  }
  assert.ok(p.pos.y > 5, "stuck under branch");
  assert.ok(p.pos.x < -37.9, "rise should glance off the bark");
});
test("Scenery • glancing contact slides and conserves tangential velocity", () => {
  const { p, district } = place(oak.x + 0.25, oak.z + 1);
  const end = p.pos.clone();
  end.z--;
  p.vel.z = -9;
  sweepScenery(district, p, end);
  assert.ok(Math.hypot(end.x - oak.x, end.z - oak.z) > stemRadius(oak) + 0.32);
  assert.ok(p.vel.x > 1 && p.vel.z < -1 && p.vel.length() < 9);
});
test("Scenery • a felled trunk blocks at ankle height and releases the old crown", () => {
  const { p, district } = place(oak.x - 2.1, oak.z + 2);
  district.timber.set(oak, { dir: new V(-1, 0, 0), angle: 1.53 });
  const pass = (x, y) => {
    p.pos.set(x, y, oak.z + 2);
    p.vel.set(0, 0, -10);
    const end = new V(x, y, oak.z - 2);
    sweepScenery(district, p, end);
    return end.z - oak.z;
  };
  assert.ok(pass(oak.x - 2.1, 0) > 0.52);
  assert.ok(pass(oak.x - 2.1, 2) < -1.99);
  assert.ok(pass(oak.x, 3) < -1.99);
});
test("Scenery • a rising shoulder glances off the lip of the terrace and clears it", () => {
  const { p, district } = place(-7.02, 65, 13.5);
  p.vel.set(0, 18, -9);
  const speed = p.vel.lengthSq();
  const end = new V();
  for (let i = 0; i < 12; i++) {
    end.copy(p.pos).addScaledVector(p.vel, dt);
    sweepScenery(district, p, end);
    assert.ok(p.vel.lengthSq() <= speed + 1e-6);
    assert.ok(end.y > p.pos.y, "pinned below parapet");
    assert.ok(Math.abs(p.vel.z + 9) < 1e-6);
    p.pos.copy(end);
  }
  assert.ok(end.x < -7.28 && end.y > 14.4, "missed the edge or tunneled through it");
});

test("Scenery • the awning has head clearance and stops upward movement at the cloth", () => {
  const canvas = market.stock[93].chunks[6].start;
  const { p, district } = place(canvas.x, canvas.z - 0.85);
  const end = p.pos.clone().setY(3.8);
  p.vel.y = 14;
  sweepScenery(district, p, end);
  assert.equal(p.vel.y, 0);
  assert.ok(end.y > 1 && end.y < 1.36 && Math.abs(end.z - p.pos.z) < 1e-6);
});
test("Scenery • a large rock supports descending feet at the rendered crown", () => {
  let rock;
  scatterForest(glade, {
    branch() {},
    boulder(x, y, z, r, yaw, h) {
      if (Math.abs(x + 49) < 0.1 && Math.abs(z + 33.6) < 0.1 && r > 1.7) rock = { x, y, z, h };
    },
  });
  assert.ok(rock);
  const { x, y, z, h } = rock;
  const { p, district } = place(x, z, 5, true);
  p.vel.y = -35;
  const end = new V(x, 0, z);
  const support = sweepScenery(district, p, end);
  assert.ok(Math.abs(end.y - y - h) < 0.001 && Math.abs(end.y - support) < 0.001);
});
test("Scenery • animated toes deflect a runner but leave the gap between the legs open", () => {
  for (const center of [false, true]) {
    const g = place(0, 0),
      { e, p } = g;
    e.stun = 5;
    const foot = e.model.sides[0].foot.getWorldPosition(new V());
    p.pos.set(center ? 0 : foot.x, 0, foot.z + 5);
    run(g, { z: 1 }, center ? 150 : 75);
    if (center) assert.ok(p.pos.z < e.pos.z - 5 && Math.abs(p.pos.x) < 0.1);
    else assert.ok(p.pos.z - foot.z > 1.2 && p.pos.x - foot.x > 0.28);
  }
});
