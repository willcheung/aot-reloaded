import { test } from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { moves } from "../../src/game/skills.mjs";
import { fieldGuide } from "../../src/ui/guide.mjs";

const powers = ["Armin", "Levi", "Hange", "Mikasa"];
const dt = 1 / 120;

test("each Scout has one power, and other keys leave aim, orders and queued moves alone", () => {
  assert.deepEqual(
    moves.map((move) => move.owner),
    powers,
  );
  for (const mode of ["hunt", "swarm"]) {
    for (const [i, scout] of powers.entries()) {
      const g = Run.play({ mode, scout });
      const { p } = g;
      const otherKeys = [1, 2, 3, 4].filter((key) => key !== i + 1);
      g.step(dt, { part: 1 });
      assert.equal(p.zone, 1);
      g.take();
      for (const skill of otherKeys) g.step(dt, { skill });
      assert.equal(p.zone, 1, scout);
      assert.equal(p.gas, 100);
      assert.ok(!p.queue && !p.pass && !p.cable && !p.bufferMove);
      assert.ok(!g.take().some((e) => ["skill", "unavailable"].includes(e.type)));
      g.step(dt, { nape: true });
      g.step(dt, { strike: true });
      const order = p.order;
      assert.ok(order);
      for (const skill of otherKeys) g.step(dt, { skill });
      assert.equal(p.order, order);
      g.step(dt, { skill: i + 1 });
      const queue = p.queue;
      assert.equal(queue?.index, i);
      for (const skill of otherKeys) g.step(dt, { skill });
      assert.equal(p.queue, queue);
      g.step(dt, { skill: i + 1 });
      assert.equal(p.queue, null);
      assert.ok(p.cooldowns.every((t) => !t));
      const guide = fieldGuide(g, g.e, { scout: p.scout, grappleAssist: true });
      const entries = guide.bindings.filter(([label]) => /^\d · /.test(label));
      assert.equal(entries.length, 1);
      assert.equal(entries[0][0], i + 1 + " · " + moves[i].name);
    }
  }
});

test("only the owner's press survives hit stop, including the default and practice kits", () => {
  for (const options of [{}, { scout: "Armin", practice: "blade" }, { scout: "Hange" }, { scout: "Levi" }]) {
    const g = new Run(options);
    const key = powers.indexOf(g.p.scout.name) + 1;
    g.freeze = dt * 3.5;
    g.step(dt, { skill: key });
    for (const skill of [1, 2, 3, 4]) if (skill !== key) g.step(dt, { skill });
    assert.equal(g.p.bufferMove, key);
    g.step(dt);
    assert.equal(g.p.queue?.index, key - 1);
  }
});

test("Quick Strike reels in once, uses the blade contact and recovers on its own cooldown", () => {
  for (const hz of [30, 60, 120]) {
    const g = Run.play({ start: 1 });
    const { p } = g;
    g.step(1 / hz, { skill: 4 });
    assert.equal(p.queue?.index, 3);
    assert.equal(p.cooldowns[3], 0);
    for (let i = 0; i < 4 * hz && !p.pass; i++) g.step(1 / hz);
    assert.ok(p.pass?.quickStrike);
    assert.equal(g.hits, 0);
    assert.equal(g.score, 0);
    assert.equal(g.swings, 1);
    assert.ok(p.cooldowns[3] > 2.9 && p.cooldowns.slice(0, 3).every((t) => !t));
    const gas = p.gas;
    for (let i = 0; i < 2 * hz && p.pass; i++) g.step(1 / hz);
    assert.equal(g.hits, 1);
    assert.equal(p.gas, gas);
    const events = g.take();
    assert.deepEqual(
      events.filter((e) => e.type === "skill").map((e) => e.id),
      ["strike"],
    );
    assert.equal(events.find((e) => e.type === "hit")?.data.quick, 100);
    for (let i = 0; i < hz; i++) g.step(1 / hz);
    g.step(1 / hz, { skill: 4 });
    assert.ok(!p.pass && !p.queue && p.cooldowns[3] > 0);
    assert.ok(g.take().some((e) => e.type === "unavailable" && e.id.startsWith("Quick Strike")));
    assert.equal(g.swings, 1);
  }
});

test("Quick Strike follows a retreating nape on a late Nightfall approach", () => {
  for (const start of [4, 6]) {
    const game = new Run({ start, night: true });
    for (let n = 0; n < 450 && !game.hits; n++)
      game.step(dt, { hook: n < 215, skill: n === 215 ? 4 : 0, x: 1 });
    assert.equal(game.hits, 1);
    assert.equal(game.p.health, 100);
    assert.equal(game.take().find((event) => event.type === "hit")?.data.quick, 100);
  }
});

test("Quick Strike cannot bypass a sealed nape, gas cost, guard or cooldown", () => {
  const g = new Run({ start: 3 });
  const { p, e } = g;
  e.hp = 1;
  g.step(dt, { part: 1 });
  g.step(dt, { skill: 4 });
  assert.equal(p.zone, 1);
  assert.ok(!p.queue && !p.cooldowns[3] && p.gas === 100);
  assert.ok(g.take().some((k) => k.type === "unavailable" && k.id.includes("leg")));
  e.hp = 3;
  p.gas = 0.9;
  g.step(dt, { skill: 4 });
  assert.ok(!p.queue && !p.cooldowns[3] && !g.swings);
  p.gas = 100;
  g.step(dt, { skill: 4 });
  for (let i = 0; i < 500 && !p.pass; i++) g.step(dt);
  assert.ok(p.pass?.quickStrike);
  g.critical = () => false;
  for (let i = 0; i < 180 && p.pass; i++) g.step(dt);
  assert.ok(!p.pass && !g.hits && !g.score);
  assert.equal(e.hp, 3);
});
