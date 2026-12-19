import { test } from "node:test";
import assert from "node:assert/strict";
import { V } from "../../src/shared.mjs";
import { Run } from "../../src/simulation.mjs";
import { strikeProps, dropMarket } from "../../src/game/cargo.mjs";
import { perimeter } from "../../src/world/perimeter.mjs";
import { market } from "../../src/world/market.mjs";
import { propContact, propsAt } from "../../src/world/props.mjs";
import { strikeTrees, movingTrees, dropTrees, arenaTrees } from "../../src/world/grove.mjs";

test("empty air below an awning and the corners outside its inclined canvas stay clear", () => {
  const g = new Run();
  const stall = market.stock.find((item) => item.kind === "stall");
  const below = stall.box.getCenter(new V());
  const part = stall.chunks[0];
  const q = part.box.max.clone().lerp(part.box.min, 0.02);
  const n = new V();
  assert.ok(part.box.containsPoint(q));
  assert.equal(propContact(part, q, 0.068, n), 0);
  assert.ok(propsAt(false, below, 0.1).includes(stall));
  strikeProps(g, g.e.id, below, 0.1, new V(0, -31, 0));
  assert.equal(g.district.wrecks.size, 0);
  const up = new V(0, 1, 0).applyQuaternion(part.rot);
  const point = part.start.clone().addScaledVector(up, part.size.y + 0.09);
  assert.ok(Math.abs(propContact(part, point, 0.11, n) - 0.02) < 0.0001);
  assert.ok(n.dot(up) < -0.999);
  for (const speed of [17, 0, -2]) strikeProps(g, g.e.id, point, 0.11, up.clone().multiplyScalar(speed));
  assert.equal(g.district.wrecks.size, 0);
  strikeProps(g, g.e.id, point, 0.11, up.clone().multiplyScalar(-15));
  assert.equal(g.district.wrecks.get(stall).length, stall.chunks.length);
  assert.equal(g.take().filter((ev) => ev.data?.shop === "stall").length, 1);
});

test("a blow separates the handcart into assemblies once, keeping each wheel on its hub", () => {
  const g = new Run();
  const cart = market.stock.find((item) => item.kind === "cart");
  const wheel = cart.chunks.find((c) => c.type === "wheel");
  const outward = new V(0, 0, -1).applyQuaternion(wheel.rot);
  const point = wheel.start.clone().addScaledVector(outward, wheel.size.z + 0.09);
  for (let i = 0; i < 3; i++) strikeProps(g, g.e.id, point, 0.11, outward.clone().multiplyScalar(-15));
  const pieces = g.district.wrecks.get(cart);
  assert.equal(pieces.length, cart.chunks.length);
  assert.equal(pieces.filter((c) => c.part.type === "wheel").length, 2);
  assert.ok(pieces.find((c) => c.part === wheel).vel.dot(outward) < 0);
  assert.equal(g.take().filter((ev) => ev.data?.shop === "cart").length, 1);
  for (let i = 0; i < 480 && g.district.loose.length; i++) dropMarket(g.district, 1 / 120, g);
  assert.equal(g.district.loose.length, 0);
  assert.ok(pieces.every((c) => c.pos.y > 0 && !c.vel.lengthSq()));
});

test("only loose stones in the square lift free, settle without teleporting and kick dust on landing", () => {
  const g = new Run({ mode: "clash" });
  const stones = perimeter();
  const free = stones.filter((item) => !item.anchored);
  const impacts = [];
  assert.ok(free.length > 400 && free.length < stones.length);
  assert.equal(propsAt(true, new V(), 1).length, 0);
  for (const item of stones) {
    const part = item.chunks[0];
    const up = new V(0, 1, 0).applyQuaternion(part.rot);
    const point = part.start.clone().addScaledVector(up, part.size.y + 0.32);
    strikeProps(g, g.you.id, point, 0.6, up.multiplyScalar(-15));
    impacts.push(...g.take().filter((ev) => ev.type === "impact"));
  }
  assert.equal(g.district.wrecks.size, free.length);
  assert.ok([...g.district.wrecks.keys()].every((item) => !item.anchored));
  // A cluster can break in a single step, but the camera reacts only once.
  assert.equal(impacts.length, 1);
  dropMarket(g.district, 1 / 120, g);
  assert.ok(g.district.loose.every((piece) => piece.pos.distanceTo(piece.part.start) < 0.17));
  for (let i = 0; i < 480 && g.district.loose.length; i++) dropMarket(g.district, 1 / 120, g);
  assert.equal(g.district.loose.length, 0);
  assert.ok(g.take().some((ev) => ev.type === "scuff" && ev.data.secondary && ev.data.material === "stone"));
});

test("a retreating palm clears a tree, an incoming one tips it and a changed support wakes it", () => {
  const g = new Run({ mode: "clash" });
  const tree = arenaTrees[0];
  const at = new V(tree.x - 0.2, tree.h * 0.26, tree.z);
  const d = g.district;
  strikeTrees(g, g.you.id, at, 0.2, new V(-16, 0, 0));
  assert.ok(!d.timber.has(tree));
  strikeTrees(g, g.you.id, at, 0.2, new V(16, 0, 0));
  assert.ok(d.timber.has(tree) && movingTrees(d));
  for (let i = 0; i < 360 && movingTrees(d); i++) dropTrees(d, 1 / 120, g);
  assert.equal(movingTrees(d), false);
  d.version++;
  assert.ok(movingTrees(d));
  dropTrees(d, 1 / 120, g);
  assert.equal(movingTrees(d), false);
  assert.ok(!new Run({ mode: "clash" }).district.timber.has(tree));
});

test("live Hunt and Clash inputs break nearby scenery with no extra hit or score", () => {
  for (const hunt of [true, false]) {
    const g = new Run({ mode: hunt ? "hunt" : "clash", start: hunt ? 3 : 5, rival: 0, intro: true });
    const events = [];
    for (let i = 0; i < (hunt ? 412 : 281); i++) {
      const input = hunt
        ? { z: i < 110 ? 1 : 0, x: i < 90 ? -1 : 0, dash: i === 7 }
        : { z: -1, x: i < 87 ? 1 : 0, dash: i < 190 && i % 79 === 10 };
      g.step(1 / 60, input);
      events.push(...g.take());
    }
    if (hunt) {
      assert.ok(events.some((e) => e.type === "impact" && e.id === "armored" && e.data.stage === 3));
      assert.ok(events.some((e) => e.type === "settle" && e.data.home));
      assert.ok(events.some((e) => e.type === "timber" && e.data.shop === "stall"));
      assert.ok(events.some((e) => e.type === "bough"));
      assert.equal(events.filter((e) => e.type === "hurt").length, 1);
    } else {
      assert.ok(events.some((e) => e.type === "impact" && e.id === "beast" && e.data.material === "stone"));
      assert.ok(g.district.wrecks.size > 1);
      assert.equal(g.you.hp, g.you.maxHp);
    }
    assert.equal(g.score, 0);
  }
});
