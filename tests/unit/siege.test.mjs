import { test } from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { V } from "../../src/shared.mjs";
import { framePieces, repairBell, stepBell, strikeBell } from "../../src/world/gantry.mjs";
import { terrace } from "../../src/world/ward.mjs";

function palm(e) {
  const { profile, scale, sides } = e.model;
  return new V(0, -1.44 * profile.hand * scale, 0).applyMatrix4(sides[1].hand.matrixWorld);
}

test("night siege leaves one strike per swing where the hand reaches the wall", () => {
  const game = new Run({ mode: "swarm", night: true }),
    s = game.swarm;
  const releases = new Set();
  let distanceSaved = 0,
    cost = 0;
  for (let i = 0; i < 45 * 120 && !s.failure; i++) {
    const candidates = s.units
      .filter((e) => e.sieging && !e.resolved && e.smash > 0)
      .map((e) => ({ e, hand: palm(e) }));
    game.step(1 / 120);
    for (const { point, number, type } of game.take()) {
      if (type !== "breach") continue;
      const [{ e, hand }] = candidates
        .filter(({ e }) => e.resolved)
        .sort((a, b) => a.hand.distanceTo(point) - b.hand.distanceTo(point));
      const beat = e.order + "/" + e.sequence;
      assert.ok(!releases.has(beat));
      releases.add(beat);
      const x = Math.abs(point.x - terrace.x) - terrace.w / 2;
      const z = Math.abs(point.z - terrace.z) - terrace.d / 2;
      assert.ok(Math.abs(Math.max(x, z)) < 1e-5 && point.y > 0 && point.y <= terrace.h);
      const saved = hand.distanceTo(e.target) - hand.distanceTo(point);
      assert.ok(saved >= -0.2);
      distanceSaved += saved;
      cost += number;
      assert.equal(number, e.impact + 2);
    }
  }
  assert.ok(s.failure && releases.size > 7 && cost >= 100);
  assert.equal(s.hits, releases.size);
  assert.ok(distanceSaved > releases.size * 0.16);
  assert.ok(s.gantry.scars.length > 1 && s.gantry.scars.length < releases.size);
  game.step(2.5);
  const drops = game.take().filter((event) => event.type === "bellDrop");
  assert.equal(drops.length, 1);
  assert.equal(drops[0].point.distanceTo(s.gantry.impact), 0);
});

test("a front or rear blow splits the nearest brace and swings the bell away from that face", () => {
  const template = framePieces.map((p) => p.at);
  for (const direction of [-1, 1]) {
    const g = new Run({ mode: "swarm" }),
      s = g.swarm,
      f = s.gantry;
    const e = g.e,
      m = e.model;
    const z = terrace.z + (direction * terrace.d) / 2;
    m.sides[1].hand.matrixWorld.makeTranslation(
      direction * 4.2,
      14 + 1.44 * m.scale * m.profile.hand,
      z + direction * 0.5,
    );
    for (const strength of [92, 84, 76, 68]) {
      s.strength = strength;
      strikeBell(g, e, 8);
      stepBell(g, 1 / 120);
    }
    assert.equal(f.scars.length, 1);
    assert.equal(f.scars[0].loss, 32);
    assert.equal(f.scars[0].point.z, z);
    assert.ok(direction * f.omega > 0);
    assert.equal(f.broken, 1);
    const [brace] = framePieces.filter((p, i) => f.bodies[i].mass);
    assert.equal(brace.id, "brace");
    assert.equal(brace.side, direction);
    assert.equal(Math.sign(brace.z), direction);
    s.strength = 84;
    repairBell(s);
    assert.equal(f.broken, 0);
    assert.equal(f.scars[0].loss, 16);
    s.strength = 100;
    repairBell(s);
    assert.equal(f.scars.length, 0);
    assert.deepEqual(
      framePieces.map((p) => p.at),
      template,
    );
  }
});

test("low repeated hits open the coping without moving damage around a corner", () => {
  const g = new Run({ mode: "swarm" }),
    e = g.e;
  const m = e.model,
    f = g.swarm.gantry;
  const x = terrace.w / 2,
    z = terrace.z - terrace.d / 2;
  const h = terrace.h - 8 + 1.44 * m.scale * m.profile.hand;
  const hand = m.sides[1].hand.matrixWorld;
  hand.makeTranslation(x - 0.22, h, z - 0.15);
  strikeBell(g, e, 4);
  assert.equal(f.scars[0].crack, 0);
  assert.ok(!g.take().some((event) => event.type === "scuff"));
  hand.makeTranslation(x + 0.12, h, z + 0.18);
  strikeBell(g, e, 4);
  strikeBell(g, e, 8);
  assert.equal(f.scars.length, 2);
  assert.equal(f.scars[0].loss, 4);
  assert.ok(f.scars[1].crack >= 2);
  assert.equal(g.take().filter((event) => event.type === "scuff").length, 1);
  assert.equal(g.district.surface(0, terrace.z), terrace.h);
});
