import { test } from "node:test";
import assert from "node:assert/strict";
import { V } from "../../src/shared.mjs";
import { District, blocks, towers } from "../../src/world/ward.mjs";
import { Fractures, pieceLimit } from "../../src/world/fracture.mjs";

test("a full debris pool preserves both falling and settled tower bells", () => {
  for (const settled of [false, true]) {
    const district = new District(),
      field = new Fractures();
    function collapse(b) {
      district.hit(b, new V(b.x - b.w / 2, 3, b.z), new V(-1, 0, 0), 170, 12);
      for (let i = 0; i < 360 && district.collapsing.size; i++) district.settle(1 / 120, { emit() {} });
      field.split(district, b, district.block(b));
    }
    collapse(towers[0]);
    const bell = field.pieces.find((p) => p.kind === "bell");
    assert.ok(bell);
    field.advance(0.15, []);
    assert.ok(bell.active && bell.body.velocity.y < 0);
    if (settled) {
      for (let i = 0; i < 360; i++) field.advance(1 / 60, []);
      assert.ok(bell.split && field.pieces.length === 1);
    }
    for (const b of blocks.filter((b) => !b.platform && !b.tower).slice(0, 3)) collapse(b);
    assert.equal(field.pieces.length, pieceLimit);
    assert.ok(field.pieces.includes(bell), "lost the " + (settled ? "settled" : "falling") + " bell");
    assert.ok(field.world.bodies.includes(bell.body));
  }
});
