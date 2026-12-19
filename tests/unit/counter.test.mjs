import { test } from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { counterWindow, startWind, releaseAt, clearedSwipe } from "../../src/game/rival.mjs";
import { fastestThreat } from "../../src/game/swarm.mjs";
import { poseGiant } from "../../src/characters/giant.mjs";
const dt = 1 / 120;

test("Dodge advice respects a cleared swipe without hiding a return into its path", () => {
  for (const mode of ["hunt", "swarm"]) {
    const g = new Run({ mode, intro: true });
    g.p.free = true;
    const p = g.p;
    let checked = 0;
    for (let step = 0; step < 4 * 120 && !p.ready; step++) {
      g.step(dt, { hook: step >= 100 });
      const e = fastestThreat(g);
      if (!e?.wind || e.resolved || e !== g.e) continue;
      const remaining = releaseAt(e) - e.attackTime;
      if (remaining < 0.15 || remaining > 0.34) continue;
      assert.ok(clearedSwipe(p, e, remaining), mode);
      assert.ok(!clearedSwipe({ ...p, vel: e.dir.clone().multiplyScalar(55) }, e, remaining));
      assert.ok(!clearedSwipe({ ...p, hooked: null }, e, remaining));
      if (!e.normal) assert.ok(!clearedSwipe({ ...p, pos: p.pos.clone().setY(3) }, e, remaining));
      checked++;
    }
    assert.ok(checked > 8 && p.ready);
    for (let step = 0; step < 180 && !g.hits; step++) g.step(dt, { hook: true, strike: step === 35 });
    assert.equal(p.health, 100);
    assert.equal(g.hits, 1);
  }
});

test("The rear edge of a swipe narrows next to the shoulder, even just before contact", () => {
  for (const mode of ["hunt", "swarm"]) {
    const g = new Run({ mode, intro: true });
    const { e, p } = g;
    p.cable = "titan";
    p.hooked = e;
    e.dir.set(0, 0, 1);
    e.vel.set(0, 0, 0);
    p.pos.copy(e.pos).setY(12);
    p.pos.z -= 2.5;
    p.vel.set(0, 0, 5);
    assert.ok(clearedSwipe(p, e, 0.13), mode);
    // At the outer edge a Titan sweeps behind the plane of its chest.
    p.pos.x += e.normal ? 8.8 : 12;
    p.vel.z = 7.8;
    assert.ok(!clearedSwipe(p, e, 0.13), mode);
    p.pos.x = e.pos.x;
    p.vel.z = 19;
    assert.ok(!clearedSwipe(p, e, 0.13), "turning back into the palm");
  }
});

for (const start of [0, 5]) {
  test(
    "Parry • a timed " +
      (start === 5 ? "stone break" : "swipe reversal") +
      " resolves on contact at any tested frame rate",
    () => {
      for (const hz of [30, 60, 120]) {
        const g = new Run({ start });
        for (let tick = 0; tick < hz * 7 && !counterWindow(g, g.e); tick++) g.step(1 / hz);
        assert.ok(counterWindow(g, g.e));
        g.step(1 / hz, { strike: true });
        assert.ok(g.p.counter);
        assert.equal(g.score, 0, "no points until impact");
        g.p.gas = 45;
        for (let tick = 0; tick < hz && !g.counters; tick++) g.step(1 / hz);
        assert.equal(g.counters, 1);
        assert.equal(g.score, 150);
        assert.equal(g.p.health, 100);
        assert.ok(g.p.vel.y > 11 && g.p.gas === 45 && !g.p.ground);
        assert.equal(g.swings, 0);
        assert.equal(g.p.counter, null);
        assert.ok(g.events.some((e) => e.type === "counter"));
        if (start === 5) {
          assert.equal(g.stones.length, 0);
          assert.ok(!g.events.some((e) => e.type === "rock"), "no second ground impact");
        } else assert.ok(g.e.stun > 1.3);
      }
    },
  );
}
test("Parry • a missed swing outside the gold window leaves the scout vulnerable", () => {
  const g = new Run({ start: 5 });
  for (let i = 0; i < 600 && !g.stones.length; i++) g.step(dt);
  assert.ok(g.stones.length && !counterWindow(g, g.e));
  g.step(dt, { strike: true });
  for (let i = 0; i < 100 && g.stones.length; i++) g.step(dt);
  assert.equal(g.counters, 0);
  assert.equal(g.p.health, 67);
  assert.ok(g.events.some((e) => e.type === "rock"));
});
test("Parry • an incoming swipe can be stopped without losing your selected Titan", () => {
  const g = new Run({ mode: "swarm" });
  const e = g.swarm.units.find((a) => a !== g.e && a.id === "march");
  assert.ok(e);
  const selected = g.e;
  g.p.invuln = 0;
  e.pos.set(0, 0, 54);
  e.yaw = 0;
  poseGiant(e, 0);
  g.p.pos.y = Math.min(g.p.pos.y, e.h * 0.8);
  startWind(g, e, g.p.pos, 0.2);
  e.attackTime = releaseAt(e) - 0.064;
  assert.equal(fastestThreat(g), e);
  assert.ok(counterWindow(g, e));
  e.sieging = true;
  assert.equal(counterWindow(g, e), null);
  e.sieging = false;
  g.step(0.09, { strike: true });
  assert.equal(g.e, selected);
  assert.equal(g.p.health, 100);
  assert.equal(g.counters, 1);
  assert.ok(e.stun);
});
test("Parry • heavy moves, a cleared arc, a nape opening and a dodge take precedence", () => {
  for (const start of [0, 1, 2, 3, 4, 6]) {
    const g = new Run({ start });
    const e = g.e;
    g.p.pos.copy(e.pos);
    g.p.pos.z += 4;
    startWind(g, e, g.p.pos, 0.2);
    e.attackTime = releaseAt(e) - 0.26;
    if (start !== 0) {
      assert.equal(counterWindow(g, e), null, e.id);
      continue;
    }
    assert.ok(counterWindow(g, e));
    g.p.ready = true;
    assert.equal(counterWindow(g, e), null);
    g.p.ready = false;
    g.p.pos.z -= 8;
    assert.equal(counterWindow(g, e), null);
    g.p.pos.z += 8;
    g.step(dt, { strike: true, dash: true });
    assert.equal(g.p.counter, null);
    assert.ok(g.p.dash > 0);
  }
});
