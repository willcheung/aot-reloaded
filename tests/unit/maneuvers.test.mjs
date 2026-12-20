import assert from "node:assert/strict";
import { test } from "node:test";
import { Run } from "../../src/simulation.mjs";
import { directionalTaps } from "../../src/game/maneuvers.mjs";
import { cutStyle } from "../../src/game/style.mjs";
import { dashGas } from "../../src/game/traversal.mjs";
import { bladeReward } from "../../src/ui/reward.mjs";

const dt = 1 / 60;
test("Separate taps pair once. Wrong directions, late presses and input resets cancel the pair", () => {
  const t = directionalTaps();
  assert.equal(t.press("right", 0), undefined);
  assert.equal(t.press("left", 0.12), undefined);
  assert.equal(t.press("left", 0.38), "left");
  assert.equal(t.press("left", 0.41), undefined);
  assert.equal(t.press("left", 0.74), undefined);
  t.clear();
  assert.equal(t.press("left", 0.86), undefined);
  assert.equal(t.press("left", 0.95), "left");
});

test("A stick must centre between flicks. Holding, circling and moving diagonally are ordinary steering", () => {
  const t = directionalTaps();
  const path = [
    [1, 0],
    [0.7, 0.1],
    [1, 0.1],
    [0, 1],
    [1, 0],
    [0.1, 0.12],
    [0.8, 0.8],
    [0, 0],
    [1, 0],
    [0, 0],
  ];
  for (const [i, [x, z]] of path.entries()) assert.equal(t.stick(x, z, i * 0.02), undefined);
  assert.equal(t.stick(0.93, 0.12, 0.21), "right");
  assert.equal(t.stick(0.97, 0, 0.22), undefined);
  t.clear();
  for (const [x, z, name] of [
    [0, -1, "back"],
    [0, 1, "forward"],
    [-1, 0, "left"],
  ]) {
    t.stick(0, 0, 1);
    assert.equal(t.stick(x, z, 1), undefined);
    t.stick(0, 0, 1.13);
    assert.equal(t.stick(x, z, 1.22), name);
  }
});

function launch(options = {}, tap, at = 33, until = 110) {
  const g = Run.play({ start: 3, intro: true, ...options });
  for (let i = 0; i <= until; i++) {
    const down = (i >= at - 11 && i < at - 8) || (i >= at && i < at + 3);
    g.step(dt, {
      hook: i >= 16,
      x: down ? (tap === "right" ? 1 : tap === "left" ? -1 : 0) : 0,
      z: down ? (tap === "forward" ? 1 : tap === "back" ? -1 : 0) : 0,
      tap: i === at ? tap : undefined,
    });
  }
  return g;
}

test("Quick turns on either side work in real flight and early in the lesson, with no extra gas or points", () => {
  for (const options of [{}, { practice: "air" }]) {
    const neutral = launch(options);
    for (const side of ["left", "right"]) {
      const run = launch(options, side, options.practice ? 28 : 33);
      assert.equal(run.p.flightState.turns, 1);
      assert.equal(run.p.cd, 0);
      assert.equal(run.score, 0);
      assert.ok(Math.abs(neutral.p.gas - run.p.gas) < 0.1);
      if (options.practice) assert.ok(run.practice.done.has(1));
    }
  }
});
test("Ground steering, a strike and a simultaneous Shift press all take priority over a tap shortcut", () => {
  const g = Run.play({ intro: true });
  for (const tap of ["left", "back", "right", "forward"]) {
    g.step(dt, { tap });
    assert.equal(g.p.cd, 0);
  }
  const attack = launch({}, "right", 33, 32);
  attack.step(dt, { hook: true, tap: "right", strike: true });
  assert.equal(attack.p.cd, 0);
  assert.ok(!attack.p.flightState.cork && !attack.p.flightState.bankRequest);
  const dodge = launch({}, "left", 33, 32);
  dodge.step(dt, { hook: true, tap: "back", dash: true });
  assert.ok(dodge.p.cd > 0);
  assert.ok(!dodge.p.flightState.jetMove);
});
test("Forward boost and air brake share Shift's gas and cooldown. No automatic spending on the ground", () => {
  for (const tap of ["forward", "back"]) {
    const g = launch({}, tap, 33, 32),
      p = g.p;
    const speed = p.vel.length();
    p.cable = "";
    const before = p.gas;
    g.step(dt, { tap });
    assert.ok(p.cd > 0 && p.dash > 0);
    assert.ok(Math.abs(before - p.gas - dashGas) < 1e-5);
    for (let i = 0; i < 16; i++) {
      g.step(dt, { tap });
      if (i === 7) {
        assert.ok(tap === "forward" ? p.vel.length() > speed + 6 : p.vel.length() < speed - 8 && p.vel.y > 6);
      }
    }
    assert.equal(g.take().filter((e) => e.type === "dash").length, 1);
    const ground = Run.play({ intro: true });
    ground.step(dt, { tap });
    assert.equal(ground.p.cd, 0);
    p.cd = 0;
    p.gas = 0.1;
    g.step(dt, { tap });
    assert.equal(p.cd, 0);
  }
});
test("A real guard break leads to a descending knee strike, one takedown, a chain and a finish", () => {
  const g = launch({}, "right");
  const hits = [],
    events = [];
  let buckle,
    flinch = false;
  g.take();
  for (let i = 0; i < 790 && g.e.hp; i++) {
    const strike = g.p.ready && !g.p.reload;
    g.step(dt, { hook: true, strike });
    for (const k of g.take()) {
      if (k.type === "topple") {
        assert.equal(k.data.cut.diving, true);
        assert.equal(k.data.exposed, true);
        buckle = g.e.fall;
        assert.equal(buckle.arms.find((a) => a.side === buckle.response.buckle).disabled, true);
      }
      if (k.type === "hit" || k.type === "break") hits.push(k);
      events.push(k);
    }
    if (g.e.fall?.response.flinch) {
      assert.equal(g.e.fall, buckle);
      flinch = true;
    }
  }
  assert.equal(g.defeated, 1);
  assert.ok(flinch);
  assert.equal(hits[0].data.style.cork, true);
  assert.equal(hits[1].data.style.setup, 250);
  assert.equal(hits[1].data.follow.part, "leg");
  assert.equal(hits[2].data.style.streak, 100);
  assert.equal(hits.filter((k) => k.data.style?.setup).length, 1);
  assert.ok(events.some((k) => k.type === "impact" && k.data?.stage >= 2));
  const bonus = events.find((k) => k.type === "disarm").data.bonus;
  assert.equal(
    hits.reduce((n, k) => n + bladeReward(k).points, bonus),
    g.score,
  );
});

test("Milestones reward confirmed hits with a cap. Pair receipts include the repair once", () => {
  const g = Run.play({ intro: true });
  for (const [combo, points] of [
    [1, 0],
    [2, 0],
    [3, 100],
    [6, 200],
    [9, 300],
    [12, 300],
  ]) {
    g.combo = combo;
    assert.equal(cutStyle(g, false, false)?.points ?? 0, points);
  }
  const hit = {
    type: "hit",
    number: 450,
    data: { combo: 2, pair: 475, style: { label: "Corkscrew cut", points: 300 } },
  };
  const receipt = bladeReward(hit);
  assert.equal(receipt.points, 925);
  assert.match(receipt.detail, /300 style.*475 pair/);
});
test("The line leveling out just before blue keeps a descending knee slash through a late click", () => {
  for (const options of [{ practice: "blade" }, { start: 3, forest: true }]) {
    const g = Run.play({ ...options, intro: true });
    const { p, e } = g;
    let wait = 0,
      diving = false;
    for (let i = 0; i < 620 && !e.fall; i++) {
      if (p.ready && !p.pass && !p.reload && !wait) wait = 21;
      const strike = wait > 0 && --wait === 0;
      g.step(dt, { hook: i >= 16, strike });
      for (const k of g.take()) if (k.type === "topple") diving = k.data.cut.diving;
    }
    assert.ok(e.fall && diving);
    if (g.practice) assert.equal(g.style.points, 0);
  }
});
