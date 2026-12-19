import { test } from "node:test";
import assert from "node:assert/strict";
import { V, random } from "../../src/shared.mjs";
import { bootContact } from "../../src/render/boot-dust.mjs";
import { startSlide } from "../../src/game/traversal.mjs";
import { Run } from "../../src/simulation.mjs";

test("A fast sliding landing fans out from the boot once and keeps its low profile", () => {
  const g = new Run(),
    { p } = g;
  p.vel.set(0, -21, -18);
  g.take();
  assert.ok(startSlide(g, p, 21, new V(6, 0, -2)));
  const events = g.take();
  assert.deepEqual(
    events.map((e) => e.type),
    ["slide", "land"],
  );
  const dust = [],
    rng = random(31);
  assert.ok(bootContact(dust, rng, g, events[0]));
  const count = dust.length;
  assert.ok(bootContact(dust, rng, g, events[1]));
  assert.ok(count > 0);
  assert.equal(dust.length, count);
  for (const { v, loc, life } of dust) {
    assert.ok((loc.x - 6) * v.x > 0, "fan should open to either side of the boot");
    assert.ok(
      v.z < 0 && v.y > 0 && loc.y + v.y * life * 0.68 < 0.55,
      "dust should start below the knee and carry forward",
    );
  }
});
test("A planted jump displaces less than a hard fall and leaves other plumes alone", () => {
  const g = new Run(),
    rng = random(45),
    jump = [],
    fall = [];
  const hit = { type: "land", point: new V(2, 12, 5), number: 1 };
  bootContact(jump, rng, g, { ...hit, type: "jump" });
  bootContact(fall, rng, g, hit);
  assert.ok(jump.length > 0 && jump.length < fall.length);
  assert.ok(fall.every((b) => b.tint[0] > b.tint[1] && b.tint[1] > b.tint[2]));
  assert.equal(bootContact([], rng, g, { ...hit, type: "dash" }), false);
  assert.equal(bootContact([], rng, { you: {} }, hit), false);
  assert.equal(bootContact([], rng, { down: {} }, hit), false);
});
