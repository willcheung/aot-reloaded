import { test } from "node:test";
import assert from "node:assert/strict";
import { V } from "../../src/shared.mjs";
import { markSurface } from "../../src/world/shingles.mjs";
import { District, blocks, topAt } from "../../src/world/ward.mjs";

function fragments(b, point, load) {
  const items = [];
  const cracks = [];
  const shapes = { clay: "tile", beam: "wood", decks: "gap" };
  const hit = point ? { ...b, point, stress: load, normal: new V(0, 1, 0) } : b;
  markSurface(
    hit,
    shapes,
    (part, tint, x, y, z, w, h, d, pitch, yaw) => {
      items.push({ part, tint, x, y, z, w, h, d, pitch, yaw });
    },
    (p) => cracks.push(p),
  );
  if (!point || point.y > b.h + 0.34)
    assert.equal(cracks.length, 0, "a hit near the ridge cannot crack a wall");
  else assert.deepEqual(cracks, [point], "an eave strike also marks the supporting wall");
  return items;
}

test("the clay and exposed battens follow both roof pitches without overhanging a gable", () => {
  for (const axis of ["x", "z"]) {
    const b = blocks.find((b) => b.axis === axis);
    const cross = axis === "x";
    const half = (cross ? b.w : b.d) * 0.5 + 0.32;
    const end = (cross ? b.d : b.w) * 0.5 + 0.365;
    const angle = Math.atan2(b.rise, half);
    const mid = new V(b.x, b.h + b.rise, b.z);
    for (const side of [-1, 0, 1]) {
      const p = mid.clone();
      p[axis] += side * (half - 0.32);
      p[cross ? "z" : "x"] += side * (end - 0.365);
      p.y = topAt(b, p.x, p.z);
      const parts = fragments(b, p, 19);
      assert.ok(parts.length <= 18);
      for (const kind of ["wood", "gap", "tile"]) assert.ok(parts.some((q) => q.part === kind));
      for (const q of parts) {
        const u = cross ? b.z - q.z : q.x - b.x;
        const v = cross ? q.x - b.x : q.z - b.z;
        assert.ok(Math.abs(u) + 0.5 * q.w <= end + 1e-6);
        assert.ok(Math.abs(v) + 0.5 * q.d * Math.cos(angle) <= half + 1e-6);
        if (q.part !== "gap") continue;
        const face = b.h + b.rise * (1 - Math.abs(v) / half) - 0.025 + 0.072 / Math.cos(angle);
        assert.ok(Math.abs(q.y - face) < 1e-6);
        assert.ok(Math.abs(q.pitch - Math.sign(v) * angle) < 1e-6);
      }
    }
    const area = (energy) =>
      fragments(b, mid, energy)
        .filter((q) => q.part === "gap")
        .reduce((sum, q) => sum + q.w * q.d, 0);
    assert.ok(area(26) > area(7) * 1.5);
  }
});

test("two landing sites retain separate, stable breaks while the roof still carries a load", () => {
  const district = new District();
  const b = blocks.find((b) => b.axis === "x");
  const normal = new V(0, 1, 0);
  const stamp = () => fragments(district.block(b));
  const a = new V(b.x, b.h + b.rise, b.z - 1.5);
  const c = a.clone().add(new V(0, 0, 3));
  assert.equal(district.hit(b, a, normal, 8, 7), 1);
  const first = stamp();
  assert.equal(district.hit(b, c, normal, 11, 10), 0);
  const marks = stamp();
  assert.ok(marks.length > first.length);
  assert.deepEqual(marks.slice(0, first.length), first);
  assert.ok(marks.slice(first.length).every((q) => q.z > b.z - 0.5));
  assert.equal(district.block(b).rise, b.rise);
});
