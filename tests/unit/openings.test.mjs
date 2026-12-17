import assert from "node:assert/strict";
import { test } from "node:test";
import { Run } from "../../src/simulation.mjs";
import { approachInput } from "../helpers/hunt-input.mjs";
import { timeLeft } from "../../src/game/openings.mjs";
import { select } from "../../src/game/swarm.mjs";
import { hitPart } from "../../src/animation/injury.mjs";
import { locatePart } from "../../src/game/zones.mjs";

function setup(g, zone) {
  g.p.zone = zone;
  locatePart(g.p, g.e);
  hitPart(g, { zone, speed: 23 });
}

test("Disable → nape earns the follow-up through ordinary controls, without taking extra HP", () => {
  for (const [zone, dir, start] of [
    [1, -1, 0],
    [2, 1, 0],
    [3, 1, 0],
    [4, -1, 0],
    [5, -1, 0],
    [3, -1, 6],
    [4, 1, 6],
  ]) {
    for (const precise of [true, false]) {
      const g = new Run({ start, intro: true }),
        { p, e } = g;
      let issued = false,
        paid;
      for (let i = 0; i < 1400 && !paid; i++) {
        g.step(1 / 120, {
          ...approachInput(g, dir),
          part: i < zone ? 1 : 0,
          strike: p.ready && (issued ? (precise ? p.precision : p.contact > 0.024) : p.contact > 0.092),
        });
        const events = g.take();
        if (events.some((k) => k.type === "wound")) {
          assert.equal(timeLeft(g), 0);
          assert.equal(g.score, 0);
        }
        if (!issued && timeLeft(g)) {
          assert.equal(e.hp, e.maxHp);
          assert.equal(g.score, 0);
          assert.equal(p.zone, 0);
          issued = true;
        }
        paid = events.find((k) => k.type === "hit");
      }
      const reason = [zone, dir, start, precise].join(" / ");
      assert.ok(issued && paid?.data?.follow, reason);
      assert.equal(g.followPoints, paid.id === "perfect" ? 300 : 150);
      if (precise) assert.equal(g.followPoints, 300, reason);
      assert.equal(g.score, paid.number);
      assert.equal(
        g.score - paid.data.follow.points,
        225 + Math.floor(Math.min(40, paid.data.speed) * 4) + (paid.id === "perfect" ? 175 : 0),
      );
      assert.equal(g.followUps, 1);
      assert.equal(g.hits, 1);
      assert.equal(e.hp, e.maxHp - 1);
      assert.equal(timeLeft(g), 0);
      const gas = p.gas;
      g.critical(true, 29);
      assert.equal(g.followUps, 1);
      assert.equal(p.gas, gas);
    }
  }
});

test("An opening cannot transfer between Swarm targets, stack, or survive interruption", () => {
  for (const stop of ["hurt", "guard", "deflect", "missedMove", "resist", "change", "timeout"]) {
    const g = new Run({ mode: "swarm" });
    setup(g, 3);
    const cap = timeLeft(g);
    assert.ok(cap > 0);
    g.step(0.02);
    assert.equal(timeLeft(g), cap, "hit stop used up the opportunity");
    if (stop === "change") {
      const old = g.e;
      select(
        g,
        g.swarm.units.find((t) => t !== old),
      );
      assert.equal(timeLeft(g), 0);
      select(g, old);
    } else if (stop === "timeout") g.time += cap;
    else g.emit(stop);
    assert.equal(timeLeft(g), 0, stop);
    g.critical(true, 25);
    assert.equal(g.followUps, 0, stop);
    assert.equal(g.followPoints, 0);
  }
});
test("Disabling a second part replaces the opportunity. Leaving a cable alone cannot score.", () => {
  const g = new Run({ start: 0 });
  setup(g, 3);
  setup(g, 5);
  assert.equal(g.opening.part, "face");
  for (let i = 0; i < 280; i++) g.step(1 / 60, { hook: true });
  assert.equal(timeLeft(g), 0);
  assert.equal(g.hits + g.followUps + g.score, 0);
});
