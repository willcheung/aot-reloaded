import { test } from "node:test";
import assert from "node:assert/strict";
import { canRefuel } from "../../src/game/supply.mjs";
import { resupply } from "../../src/game/swarm.mjs";
import { sweepScenery } from "../../src/world/scenery.mjs";
import { Run } from "../../src/simulation.mjs";
import { fullCharge, shiftTiming } from "../../src/game/shift.mjs";
import { beginMove, moves } from "../../src/game/skills.mjs";
import { dashGas } from "../../src/game/traversal.mjs";
import { sightline } from "../../src/ui/sightline.mjs";

test("Releasing, landing, standing and changing opponents never add gas", () => {
  for (const forest of [false, true]) {
    const g = new Run({ forest }),
      { p } = g;
    g.step(0.25, { right: true });
    const left = p.gas;
    assert.ok(left < 100);
    g.step(1.6);
    assert.equal(p.gas, left);
    g.spawn();
    assert.equal(p.gas, left);
    assert.equal(new Run({ forest }).p.gas, 100);
  }
});

test("Empty gear cuts both lines, ignores power controls and leaves the scout playable", () => {
  for (const hz of [24, 60, 120]) {
    const g = new Run(),
      { p } = g;
    p.gas = 0.07;
    g.step(1 / hz, { left: true, right: true });
    assert.equal(p.cable, "roof");
    for (let i = 0; i < hz; i++) g.step(1 / hz, { left: true, right: true, rise: true });
    assert.equal(p.gas, 0);
    assert.deepEqual(p.roof, [null, null]);
    assert.ok(!p.jet && !p.cable && !p.hooked && p.vel.y < 0);
    g.step(1.1);
    sightline(g, null);
    assert.ok(!p.sight && !p.preview);
    g.take();
    g.step(0.05, { hook: true, rise: true, skill: 4, dash: true });
    g.step(0.05, { left: true, right: true, pin: true, skill: 3 });
    assert.ok(!p.cable && !p.jet && !p.queue && !p.dash && !p.pin);
    assert.equal(p.gas, 0);
    assert.ok(!g.take().some((e) => ["roof", "grapple", "empty", "jet", "dash", "skill"].includes(e.type)));
    const hop = new Run();
    hop.p.gas = 0;
    hop.step(0.1, { jump: true, z: 1 });
    assert.ok(hop.p.vel.y > 0 && hop.p.vel.z < 0);
    hop.step(0.22, { strike: true, rise: true });
    assert.ok(hop.take().some((e) => e.type === "slash"));
    assert.equal(hop.p.gas, 0);
  }
});

test("Paying the exact last burst or special cost emits empty once and cannot reactivate a line", () => {
  const dash = new Run();
  dash.p.gas = dashGas;
  dash.step(0.05, { dash: true, hook: true });
  assert.ok(dash.p.dash && !dash.p.cable);
  assert.equal(dash.p.gas, 0);
  assert.equal(dash.take().filter((e) => e.type === "empty").length, 1);
  const g = new Run({ scout: "Levi" }),
    { p } = g;
  for (let i = 0; i < 300 && !p.ready; i++) g.step(1 / 60, { hook: true });
  assert.ok(p.ready);
  p.gas = moves[1].gas;
  p.queue = { index: 1, second: false, target: g.e, age: 0 };
  assert.ok(beginMove(g));
  for (let i = 0; i < 95; i++) g.step(1 / 60, { hook: true });
  assert.ok(g.hits && !p.cable && !p.queue);
  assert.equal(p.gas, 0);
  assert.equal(g.take().filter((e) => e.type === "empty").length, 1);
});

test("A shift consumes charge and leaves the original tank alone at any level", () => {
  for (const gas of [0, 22.75]) {
    const g = new Run({ mode: "swarm" });
    g.p.gas = gas;
    g.swarm.charge = fullCharge;
    g.step(1 / 60, { shift: true });
    assert.ok(g.swarm.shift);
    g.step(shiftTiming.end);
    assert.ok(!g.swarm.shift);
    assert.equal(g.p.gas, gas);
  }
});

test("A timed lap cannot refill at a checkpoint or trigger a free boost while empty", () => {
  const g = new Run({ mode: "trial" });
  g.step(0.4, { hook: true });
  const left = g.p.gas;
  assert.ok(left < 100);
  g.step(1 / 60, { rewind: true });
  assert.equal(g.p.gas, left);
  g.p.gas = 0;
  g.trial.late = 0.1;
  g.step(0.04, { strike: true, hook: true });
  g.step(0.04, { rewind: true, hook: true });
  assert.ok(!g.trial.slings && !g.p.cable);
  assert.equal(g.p.gas, 0);
});

test("With empty gear, a scout can get to the spare on foot and only a new pickup press uses it", () => {
  for (const opts of [{}, { forest: true }, { mode: "swarm" }]) {
    const g = new Run(opts),
      { p, district: d } = g;
    g.toggleLook();
    p.gas = 0;
    g.step(1 / 60, { refuel: true });
    assert.ok(!d.supply.spent && !p.gas, "remote pickup");
    for (let i = 0; i < 35; i++) g.step(0.05, { z: i < (opts.forest ? 23 : 5) ? 1 : 0 });
    assert.ok(p.ground && canRefuel(g), JSON.stringify(opts));
    assert.ok(!d.supply.spent && p.gas === 0);
    g.step(0.05, { refuel: true });
    assert.ok(d.supply.spent);
    assert.equal(p.gas, 100);
    assert.equal(g.take().filter((k) => k.type === "refuel").length, 1);
    p.gas = 7;
    g.step(0.05, { refuel: true });
    assert.equal(p.gas, 7);
    if (g.swarm) {
      g.swarm.interlude = true;
      resupply(g, 0);
    } else g.spawn();
    assert.equal(p.gas, 7);
    assert.ok(d.supply.spent);
    assert.ok(!new Run(opts).district.supply.spent);
  }
});

test("A full tank, flyby, stagger or attack cannot consume the reserve", () => {
  const g = new Run({ forest: true }),
    {
      p,
      district: { supply },
    } = g;
  p.pos.copy(supply.pos);
  p.pos.x -= 1;
  g.step(0.01, { refuel: true });
  assert.ok(!supply.spent);
  p.gas = 18;
  for (const [key, value] of [
    ["ground", false],
    ["swing", 0.2],
    ["stun", 0.16],
    ["cable", "roof"],
    ["dash", 0.1],
    ["pass", {}],
  ]) {
    const old = p[key];
    p[key] = value;
    assert.equal(canRefuel(g), false, key);
    p[key] = old;
  }
  p.pos.y += 2;
  assert.equal(canRefuel(g), false);
  p.pos.y -= 2;
  g.step(0.01, { refuel: true });
  assert.equal(p.gas, 100);
  assert.equal(g.take().find((k) => k.type === "refuel").number, 82);
  assert.ok(!new Run({ mode: "clash" }).district.supply);
});

test("The spare is solid until pickup and cannot reappear on a gate reset", () => {
  for (const o of [{ mode: "trial" }, { mode: "swarm" }, { forest: true }, {}]) {
    const g = new Run(o),
      { p, district: d } = g;
    const { pos } = d.supply;
    assert.ok(pos.y < 2.5);
    p.pos.copy(pos);
    p.pos.x -= 1.35;
    const to = pos.clone();
    to.x += 1.4;
    sweepScenery(d, p, to);
    assert.ok(to.x < pos.x - 0.5);
    p.gas = 0;
    p.floor = p.surface = pos.y;
    g.step(1 / 60, { refuel: true });
    assert.ok(d.supply.spent && p.gas === 100);
    to.x = pos.x + 1.4;
    sweepScenery(d, p, to);
    assert.ok(to.x > pos.x + 1.35);
    if (g.trial) {
      g.p.gas = 0;
      g.step(0.04, { rewind: true });
      assert.ok(!p.gas && d.supply.spent);
    }
  }
});
