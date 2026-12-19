import { test } from "node:test";
import assert from "node:assert/strict";
import { V, tau } from "../../src/shared.mjs";
import { advanceWake } from "../../src/game/slipstream.mjs";
import { spring3, stepSpring } from "../../src/animation/spring.mjs";

test("Secondary motion keeps the same velocity and displacement across subdivisions", () => {
  for (const damping of [0, 0.56, 0.78, 0.999999, 1]) {
    const coarse = spring3(4.6, damping);
    const fine = spring3(4.6, damping);
    const goal = new V(-0.86, 0.44, 1.5);
    for (const m of [coarse, fine]) {
      m.value.set(0.03, -0.17, -0.43);
      m.rate.set(2.24, -0.21, 1.7);
    }
    stepSpring(coarse, goal, 0.125);
    for (let i = 0; i < 15; i++) stepSpring(fine, goal, 1 / 120);
    assert.ok(fine.value.distanceTo(coarse.value) < 1e-11);
    assert.ok(fine.rate.distanceTo(coarse.rate) < 1e-10);
  }
  assert.throws(() => spring3(-0.5, 0.6), RangeError);
  assert.throws(() => spring3(7, 1.5), RangeError);
});

test("Loose ends keep angular momentum through a roll, settle and ignore a full turn of wrapping", () => {
  const f = { wind: [new V(), new V(), new V()], yaw: 0, turn: 0, rollAngle: 0, pike: true };
  const dt = 1 / 120;
  advanceWake(f, dt);
  const { air, turn } = f.locks;
  for (let i = 1; i <= 46; i++) {
    f.rollAngle = (i * tau) / 46;
    f.wind[0].set(5, 1, -23);
    advanceWake(f, dt);
  }
  assert.ok(turn.value.x > 0.09 && turn.value.z < -0.09);
  assert.ok(air.value.z < -0.9);
  const before = turn.value.clone();
  f.rollAngle = 0;
  f.wind[0].setScalar(0);
  advanceWake(f, dt);
  assert.ok(turn.value.distanceTo(before) < 0.01);
  assert.ok(air.value.z < -0.9);
  let crossed = false;
  for (let i = 0; i < 120; i++) {
    advanceWake(f, dt);
    crossed ||= turn.value.z > 0.001;
  }
  assert.ok(crossed, "the tips should settle through neutral");
  assert.ok(air.value.length() < 0.0001 && turn.value.length() < 0.0001);
});
