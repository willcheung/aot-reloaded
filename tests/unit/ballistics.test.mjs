import test from "node:test";
import assert from "node:assert/strict";
import { V } from "../../src/shared.mjs";
import { stonePosition, stoneVelocity } from "../../src/world/strikes.mjs";

test("A downward throw departs the palm, accelerates continuously and hits the locked point", () => {
  for (const duration of [0.48, 1, 1.71]) {
    const shot = { from: new V(-1, 21, 0), to: new V(1, 12, -1.5), duration };
    const at = (t) => stonePosition(shot, t, new V());
    assert.ok(at(0).equals(shot.from));
    assert.ok(at(1).equals(shot.to));
    if (duration === 0.48) {
      assert.ok(stoneVelocity(shot, 0).y < -10);
      assert.ok(at(0.33).distanceTo(shot.from) > 2);
    }
    for (let i = 1; i < 60; i++) {
      const t = i / 60,
        eps = 0.001;
      const estimate = at(t + eps)
        .sub(at(t - eps))
        .divideScalar(2 * duration * eps);
      const velocity = stoneVelocity(shot, t);
      assert.ok(estimate.distanceTo(velocity) < 1e-8);
      const acceleration = stoneVelocity(shot, t + eps)
        .sub(velocity)
        .divideScalar(duration * eps);
      assert.ok(acceleration.distanceTo(new V(0, -23, 0)) < 1e-8);
    }
  }
});
