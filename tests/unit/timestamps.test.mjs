import { test } from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { V } from "../../src/shared.mjs";

test("A recorded browser flight follows the same arc as the exact simulation clock", () => {
  for (const hz of [30, 60, 120]) {
    const fly = () => {
      const g = new Run({ mode: "hunt", start: 0, intro: true });
      g.toggleLook();
      return g;
    };
    const exact = fly(),
      browser = fly();
    let now = 1000;
    for (let step = 0; step < 4 * hz; step++) {
      const last = now;
      now += 1000 / hz;
      const t = (step * 60) / hz;
      const keys = {
        z: +(t < 185),
        jump: t === 18,
        rise: t >= 18 && t < 40,
        left: t >= 28 && t < 78,
        right: t >= 52 && t < 102,
        dash: t === 108,
        x: +(t >= 94 && t < 126),
      };
      exact.step(1 / hz, keys);
      browser.step((now - last) / 1000, keys);
      assert.equal(browser.total, exact.total);
      assert.equal(browser.p.cable, exact.p.cable);
      assert.equal(browser.p.gas, exact.p.gas);
      assert.ok(browser.p.pos.equals(exact.p.pos), hz + " Hz " + step);
      assert.ok(browser.p.vel.equals(exact.p.vel), hz + " Hz " + step);
      assert.ok(browser.e.nape.equals(exact.e.nape), hz + " Hz " + step);
    }
    assert.ok(browser.p.pos.distanceTo(new V()) > 2);
  }
});
test("Irregular frame intervals accumulate their actual elapsed time", () => {
  const g = new Run({ mode: "hunt", intro: true });
  let time = g.total;
  for (const dt of [1 / 144, 1 / 59.94, 1 / 90, 0.0000000001, 1 / 30 - 0.000002, 1 / 120 + 0.000002]) {
    g.step(dt);
    time += dt;
    assert.ok(Math.abs(time - g.total) < 1e-13);
  }
});
