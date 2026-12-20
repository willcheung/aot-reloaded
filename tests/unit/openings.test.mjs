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
        quick = 0,
        paid;
      for (let i = 0; i < 1400 && !paid; i++) {
        const strike = p.ready && (issued ? (precise ? p.precision : p.contact > 0.024) : p.contact > 0.092);
        if (strike && !p.zone) quick = p.focus <= 0.35 + 1e-8 ? 100 : 0;
        g.step(1 / 120, {
          ...approachInput(g, dir),
          part: i < zone ? 1 : 0,
          strike,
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
      assert.equal(paid.data.quick, quick);
      assert.equal(
        g.score - paid.data.follow.points - quick,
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

test("A delayed launch and three separate presses take either knee into a nape follow-up", () => {
  const cases = [30, 60, 90, 144].flatMap((rate) => [1, 2].map((zone) => [rate, zone, 0.8, [310, 270, 340]]));
  // The neck rolls sideways between two shoulders. A premature flash
  // used to disappear under the upper arm before the third click.
  cases.push([60, 1, 2.22, [367, 308, 337]]);
  for (const [rate, zone, launch, delay] of cases) {
    const g = new Run({ start: 0, intro: true });
    const { p, e } = g;
    if (!p.free) g.toggleLook();
    const start = Math.round(launch * rate);
    const cuts = [];
    let queued = -1,
      count = 0;
    for (let i = 0; i < (7.2 + launch) * rate && !g.followUps; i++) {
      const strike = i === queued;
      if (strike) {
        assert.ok(p.ready, "opening vanished before the click");
        count++;
      }
      g.step(1 / rate, {
        part: i >= start && i < start + zone ? 1 : 0,
        hook: i >= start + 2,
        strike,
      });
      if (p.ready && queued < i && count < delay.length)
        queued = i + Math.round((delay[count] * rate) / 1000);
      for (const event of g.take()) if (event.data?.cut) cuts.push(event.data.cut.zone);
    }
    assert.deepEqual(cuts, [zone, zone, 0], zone + " at " + rate + " Hz");
    assert.equal(count, 3);
    assert.equal(g.followUps, 1);
    assert.equal(e.hp, e.maxHp - 1);
    assert.equal(p.health, 100);
  }
});

test("A gap beside Jaw's shoulder must stay open long enough to get the belt through", () => {
  const g = new Run({ start: 2, intro: true });
  let press = -1;
  const cuts = [];
  for (let frame = 0; frame < 30 * 9 && !g.followUps; frame++) {
    const strike = frame === press;
    if (frame <= press) assert.ok(g.p.ready, "the shoulder closed over a blue prompt");
    g.step(1 / 30, {
      ...(frame >= 14 ? approachInput(g) : {}),
      part: frame === 0 ? 1 : 0,
      strike,
    });
    if (g.p.ready && frame > press) press = frame + 6;
    for (const event of g.take()) if (event.data?.cut) cuts.push(event.data.cut.zone);
  }
  assert.deepEqual(cuts, [1, 1, 0]);
  assert.equal(g.followUps, 1);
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
