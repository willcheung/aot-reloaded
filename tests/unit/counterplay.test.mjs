import { test } from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { braced, napeDefense } from "../../src/game/vulnerability.mjs";
import { guardNape } from "../../src/game/nape.mjs";
import { startWind } from "../../src/game/rival.mjs";
import { integrity, priorityPart, strength } from "../../src/game/zones.mjs";
import { huntInput } from "../helpers/hunt-input.mjs";

for (const [start, name] of [
  [3, "Armored"],
  [6, "Colossal"],
]) {
  test(name + " needs a knockdown before the last Hunt cut", () => {
    const g = new Run({ start, scout: "Levi" });
    const { p, e } = g;
    const dt = 1 / 120;
    for (let i = 0; i < 2400 && !braced(e); i++) g.step(dt, huntInput(g));
    assert.equal(e.hp, 1);
    assert.equal(napeDefense(e, p), "stance");
    assert.equal(g.topples, 0);
    // A queued double strike cannot bypass the lock or take the last point.
    const score = g.score;
    assert.equal(g.critical(true, 35, { committed: true }), false);
    assert.equal(g.score, score);
    g.take();
    g.step(dt, { part: 1, hook: true });
    assert.equal(p.zone, 1);
    assert.equal(integrity(e, 1), 1);
    assert.equal(integrity(e, 2), 1);
    const gas = p.gas;
    g.step(dt, { skill: 2, hook: true });
    g.step(dt, { hook: true });
    assert.equal(p.zone, 1);
    assert.ok(!p.queue && !p.pass && !p.cooldowns[1]);
    assert.ok(p.gas > gas - 0.1);
    assert.ok(g.take().some((k) => k.type === "unavailable" && k.id.includes("leg")));
    for (let i = 0; i < 1800 && e.hp; i++) g.step(dt, huntInput(g));
    assert.equal(g.topples, 1);
    assert.equal(g.partHits, 1);
    assert.equal(g.hits, e.maxHp);
    assert.equal(e.hp, 0);
  });
}

test("take the covering arm, follow it to the same knee, finish even after the Titan gets back up", () => {
  const g = new Run({ start: 3, intro: true });
  if (!g.p.free) g.toggleLook();
  const { p, e } = g;
  const cuts = new Set([168, 263, 359, 454, 546, 651, 734]);
  let arm,
    knee,
    gotUp = false,
    bracedOnPalm = false;
  for (let frame = 0; frame < 754; frame++) {
    g.step(1 / 60, {
      hook: frame >= 16,
      hookStart: frame === 16,
      part: frame === 230 || frame === 298 ? 1 : 0,
      strike: cuts.has(frame),
    });
    if (frame === 230) {
      arm = p.zone;
      assert.ok(arm === 3 || arm === 4);
      assert.equal(integrity(e, arm), 1);
    }
    if (frame === 298) {
      assert.equal(p.flightState.action.exit.sweep, true);
      knee = p.zone;
      assert.equal(knee, arm - 2);
      assert.equal(strength(e, knee), 1);
      assert.equal(strength(e, 3 - knee), 3);
    }
    if (g.take().some((k) => k.type === "topple")) {
      assert.equal(e.fall.response.exposed, true);
      assert.equal(e.fall.response.buckle, knee === 1 ? 1 : -1);
      assert.equal(g.opening.duration, 4.25);
      assert.equal(p.zone, 0);
      assert.equal(p.flightState.action.exit.cork, true);
    }
    if (e.pose.rise) {
      assert.equal(e.pose.rise.handSide, -e.pose.rise.side);
      bracedOnPalm = true;
    }
    if (e.stanceBroken && !e.fall && !e.pose.rise && e.hp === 1) {
      assert.equal(braced(e), false);
      gotUp = true;
    }
  }
  assert.ok(bracedOnPalm && gotUp);
  assert.equal(g.partHits, 2);
  assert.equal(g.topples, 1);
  assert.equal(g.followUps, 1);
  assert.equal(g.hits, e.maxHp);
  assert.equal(e.hp, 0);
});

test("fast turns and individual attack timing narrow the nape cone without closing a clean rear pass", () => {
  const { e } = new Run();
  e.hp--;
  e.attackTime = 0.35;
  e.wind = 0.45;
  e.smash = 0;
  assert.equal(napeDefense(e), "");
  e.id = "female";
  assert.equal(napeDefense(e), "attack");
  assert.equal(napeDefense(e, { angle: Math.PI, dist: 3 }), "");
  assert.equal(napeDefense(e, { angle: 2, dist: 3 }), "attack");
  e.smash = 0.9;
  assert.equal(napeDefense(e), "");
  e.attackTime = 0;
  e.vel.set(4.5, 0, 0);
  assert.equal(napeDefense(e), "speed");
  e.id = "jaw";
  assert.equal(napeDefense(e), "");
  e.vel.set(7, 0, 0);
  assert.equal(napeDefense(e), "speed");
  e.stun = 1;
  assert.equal(napeDefense(e), "");
  e.stun = 0;
  e.hunt = false;
  assert.equal(napeDefense(e), "");
  e.id = "colossal";
  e.hp = 1;
  assert.equal(braced(e), false);
});

test("a disabled hand cannot cover the nape and a target change cancels a special", () => {
  const g = new Run({ scout: "Levi" });
  const { p, e } = g;
  g.step(1 / 120, { skill: 2 });
  assert.ok(p.queue);
  g.step(1 / 120, { part: 1 });
  assert.equal(p.zone, 1);
  assert.ok(!p.queue && !p.assist);
  g.step(1 / 120, { nape: true });
  assert.equal(p.zone, 0);
  e.hp--;
  e.refractory = new Float32Array(6);
  e.refractory[4] = 1;
  assert.equal(priorityPart(e), 2);
  p.angle = -2.6;
  guardNape(g, e);
  assert.equal(e.guard.side, 1);
  assert.equal(priorityPart(e), 3);
});

test("an arm selection during hit stop supersedes the buffered nape special", () => {
  const g = new Run({ scout: "Levi" });
  g.freeze = 2 / 120;
  g.e.hp--;
  guardNape(g, g.e);
  g.step(1 / 120, { skill: 2 });
  assert.equal(g.p.bufferMove, 2);
  g.step(1 / 120, { part: 1 });
  g.step(1 / 60, {});
  assert.ok(g.p.zone >= 3 && g.p.zone <= 4);
  assert.ok(!g.p.bufferMove && !g.p.queue && !g.p.assist);
});

test("disabling the striking arm stops a swipe, rock or weapon but leaves non-hand attacks available", () => {
  for (let start = 0; start < 7; start++) {
    const g = new Run({ start });
    const { e, p } = g;
    e.refractory = new Float32Array(6);
    e.refractory[3] = 1;
    startWind(g, e, p.pos, 1);
    const blocked = ["attack", "beast", "war"].includes(e.id);
    assert.equal(!e.wind, blocked, e.id);
    if (!blocked) continue;
    assert.ok(!e.attackTime && !e.pose.stoneSource && !e.casting);
    e.refractory[3] = 0;
    e.refractory[4] = 1;
    startWind(g, e, p.pos, 1);
    assert.ok(e.attackTime && e.wind, e.id);
  }
});
