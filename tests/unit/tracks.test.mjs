import test from "node:test";
import assert from "node:assert/strict";
import { curve, motionTrack } from "../../src/animation/tracks.mjs";
const near = (a, b, eps = 1e-7) => assert.ok(Math.abs(a - b) < eps, a + " != " + b);
test("nonuniform phases preserve holds and stay within the neighboring authored poses", () => {
  const keys = [
    [-2, 1],
    [-1, 3],
    [-0.98, 3],
    [0.1, -0.7],
    [0.102, -0.9],
    [1, 0],
  ];
  const sample = curve(keys);
  for (let i = 1; i < keys.length; i++) {
    const [start, a] = keys[i - 1],
      [end, b] = keys[i];
    near(sample(end), b);
    for (let j = 0; j < 101; j++) {
      const v = sample(start + ((end - start) * j) / 100);
      assert.ok(v >= Math.min(a, b) - 1e-12 && v <= Math.max(a, b) + 1e-12);
    }
  }
  assert.equal(sample(-3), 1);
  assert.equal(sample(3), 0);
});
test("a stride can be sampled backwards, through its seam, with continuous speed", () => {
  const sample = curve(
    [
      [1, 0.25],
      [1.2, 1],
      [1.83, -0.8],
      [2, 0.25],
    ],
    { loop: true },
  );
  near(sample(-0.1), sample(1.9));
  near(sample(2.1), sample(1.1));
  const h = 1e-6;
  near((sample(2) - sample(2 - h)) / h, (sample(1 + h) - sample(1)) / h, 1e-3);
  assert.ok(sample(2 - h) < 0.25 && sample(1 + h) > 0.25);
});
test("explicit velocity, scratch targets and independent channel timings", () => {
  const track = motionTrack({
    x: [
      [0, 1, 2],
      [2, 5, 2],
    ],
    y: [
      [0.1, 0],
      [0.3, 1],
    ],
  });
  const out = {};
  assert.equal(track(0.2, out), out);
  near(out.x, 1.4);
  near(out.y, 0.5);
  assert.deepEqual(track(1), { x: 3, y: 1 });
  near(out.x, 1.4);
});
test("bad motion data fails at compile time", () => {
  for (const keys of [
    [],
    [[0, 2]],
    [
      [0, 2],
      [0, 3],
    ],
    [
      [0, 2],
      [1, Infinity],
    ],
    [
      [0, 2, NaN],
      [2, 3],
    ],
  ])
    assert.throws(() => curve(keys));
  assert.throws(() =>
    curve(
      [
        [0, 0],
        [1, 1],
      ],
      { loop: true },
    ),
  );
  assert.throws(() =>
    curve(
      [
        [0, 0, 1],
        [1, 0, -1],
      ],
      { loop: true },
    ),
  );
});
