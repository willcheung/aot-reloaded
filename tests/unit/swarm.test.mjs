import { approachInput } from "../helpers/hunt-input.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { roster } from "../../src/characters/blueprints.mjs";
import { fastestThreat, quota, resupply } from "../../src/game/swarm.mjs";
import { canShift, fullCharge, shiftForm, startShift } from "../../src/game/shift.mjs";
import { drawingForm } from "../../src/game/forge.mjs";
import { surface, launch } from "../../src/world/ward.mjs";
import { sweepScenery } from "../../src/world/scenery.mjs";
import { bell, breachTime, stepBell, strikeBell } from "../../src/world/gantry.mjs";
import { releaseAt, startWind } from "../../src/game/rival.mjs";
import { sweepTime } from "../../src/game/nape.mjs";
import { horizontal, poseGiant } from "../../src/characters/giant.mjs";
import { streetTitan } from "../../src/characters/swarm-cast.mjs";

const mission = (opts) => new Run({ mode: "swarm", ...opts });
test("the first rooftop snatch lifts the free palm to the ledge before the striking hand", () => {
  const g = mission({ start: 0, intro: true });
  const e = g.swarm.units[0];
  let led = false,
    closed = false;
  for (let i = 0; i < 1010; i++) {
    g.step(1 / 120, {});
    g.take();
    if (!e.pose.highSnatch || !e.smash) continue;
    if (e.handL.y >= g.p.pos.y && e.palm.y < g.p.pos.y - 2) led = true;
    if (led && e.palm.y >= g.p.pos.y) closed = true;
  }
  assert.ok(closed);
  assert.equal(e.pose.highSnatch, false);
});

test("a flying scout or a neighbouring Titan keeps the rooftop attack one-handed", () => {
  for (const scenario of ["airborne", "crowded"]) {
    const g = mission({ intro: true });
    const [e, , , other] = g.swarm.units;
    e.pos.z = g.p.pos.z - 10;
    e.timeout = 0;
    if (scenario === "airborne") {
      g.p.ground = false;
      g.p.pos.y += 1;
    } else other.pos.set(6, 0, e.pos.z);
    g.step(1 / 120);
    assert.ok(e.wind && !e.sieging, scenario);
    assert.equal(e.pose.highSnatch, false, scenario);
  }
});

function playWave(g, { precise = false, shift = false, fps = 30 } = {}) {
  const { p, swarm: s } = g;
  const events = g.take();
  const limit = g.total + 90;
  let lastCount = s.alive;
  while (!g.result && !s.interlude && g.total < limit) {
    const opponent = fastestThreat(g);
    // A nape counter has its own warning clock on the HUD. A thrower's
    // regular wind-up timer cannot predict that contact.
    let danger = sweepTime(opponent);
    if (opponent?.wind && !opponent.resolved && opponent.id !== "beast")
      danger = Math.min(danger, releaseAt(opponent) - opponent.attackTime);
    for (const shot of g.stones) danger = Math.min(danger, shot.duration - shot.age);
    const gas = p.gas;
    g.step(1 / fps, {
      ...approachInput(g),
      strike: p.ready && (precise ? p.precision || p.contact > 0.35 : p.contact > 0.075),
      dash: danger < 0.22 && danger > 0 && !p.ready && !p.cd && !p.pass,
      shift: shift && canShift(g) && s.wave === 3 && s.alive === 10,
    });
    assert.ok(p.gas <= gas, "a hit or shift added gas");
    events.push(...g.take());
    assert.ok(s.alive <= lastCount);
    assert.equal(s.alive, s.units.filter((e) => e.hp > 0).length);
    assert.ok(Number.isFinite(p.pos.lengthSq()) && p.gas >= 0 && p.gas <= 100);
    lastCount = s.alive;
  }
  assert.ok(g.total < limit, "a target could not be reached");
  return events;
}

test("defend against every final boss by day and night through scout controls", () => {
  assert.equal(quota, 22);
  for (const night of [false, true])
    for (const [start, boss] of roster.entries()) {
      const g = mission({ night, start });
      const s = g.swarm;
      let remaining = 100;
      for (const [index, size] of [5, 7, 10].entries()) {
        assert.equal(s.alive, size);
        assert.equal(s.wave, index + 1);
        assert.equal(g.p.gas, remaining);
        const regulars = s.units.filter((e) => e.normal);
        assert.equal(regulars.length, index === 2 ? 9 : size);
        assert.equal(new Set(regulars.map((e) => e.model.profile.face)).size, regulars.length);
        for (const unit of regulars) assert.equal(unit.model.profile, streetTitan(unit.id, unit.slot));
        if (index === 2) {
          assert.equal(s.captain.id, boss.id);
          assert.equal(s.captain.maxHp, boss.hp + (night ? 1 : 0));
          assert.equal(s.charge, fullCharge);
        }
        const events = playWave(g);
        assert.ok(g.p.gas < remaining);
        remaining = g.p.gas;
        assert.equal(s.alive, 0);
        assert.equal(events.filter((e) => e.type === "break").length, size);
        if (index < 2) {
          assert.equal(s.interlude, true);
          assert.equal(g.result, "");
          assert.ok(resupply(g, index + 1));
        }
      }
      assert.equal(g.result, "won", boss.id + " night " + night);
      assert.equal(g.defeated, quota);
      assert.equal(g.hits, 21 + boss.hp + (night ? 1 : 0));
      assert.ok(g.score > 10000);
      assert.ok(s.strength > 0);
      const finalScore = g.score;
      g.step(3, { hook: true, strike: true, shift: true });
      assert.equal(g.score, finalScore);
    }
});
test("an unattended night defense falls sooner and never deals negative bell strength", () => {
  const elapsed = [];
  for (const night of [false, true]) {
    const g = mission({ night });
    for (let i = 0; i < 45 * 20 && !g.swarm.failure; i++) g.step(0.05);
    const { gantry: f } = g.swarm;
    const start = g.total,
      score = g.score,
      gas = g.p.gas;
    assert.ok(g.swarm.failure && !g.result);
    assert.ok(f.broken > 0 && !f.bodies.at(-1).mass);
    while (!g.result && g.total - start < breachTime + 0.1) {
      g.step(0.05, { strike: true, shift: true, hook: true, refuel: true, dash: true, jump: true });
    }
    assert.ok(Math.abs(g.total - start - breachTime) < 0.07);
    assert.equal(g.score, score);
    assert.equal(g.p.gas, gas);
    assert.ok(f.bodies.at(-1).mass && f.landed);
    assert.ok(f.bodies.at(-1).position.y < -0.12);
    assert.equal(g.result, "breached");
    assert.equal(g.swarm.strength, 0);
    assert.ok(g.swarm.hits > 4);
    assert.ok(g.p.health > 0);
    const events = g.take().map((e) => e.type);
    assert.equal(events.filter((t) => t === "bellDrop").length, 1);
    assert.equal(events.filter((t) => t === "breached").length, 1);
    assert.ok(events.indexOf("bellDrop") < events.indexOf("breached"));
    elapsed.push(g.total);
  }
  assert.ok(elapsed[1] < elapsed[0]);
});
test("Only Swarm has a solid bell. Its braces leave the path as they break and return with repairs", () => {
  const g = mission(),
    { swarm: s } = g,
    f = s.gantry;
  function walk(run, x, z, dx, dz, lift = 0) {
    const { p, district } = run;
    p.pos.set(x, launch.y + lift, z);
    p.ground = true;
    const end = p.pos.clone();
    end.x += dx;
    end.z += dz;
    sweepScenery(district, p, end);
    return end;
  }
  assert.ok(walk(new Run(), 0, bell.z - 3, 0, 5).z > bell.z + 1);
  const stop = walk(g, 0, bell.z - 3, 0, 5);
  assert.ok(stop.z < bell.z - 1.3 && stop.y >= launch.y);
  // Traverse at the level of the 40 cm timber foot.
  const pastBrace = () => walk(g, -1.2, bell.z + 1.46, -2.8, 0, 0.4).x;
  assert.ok(pastBrace() > -2.3);
  s.strength = 76;
  strikeBell(g);
  stepBell(g, 0.1);
  assert.equal(f.broken, 0);
  assert.ok(Math.abs(f.rim.z - bell.z) > 0.05);
  for (const [strength, loose] of [
    [75, 1],
    [50, 3],
    [25, 5],
  ]) {
    s.strength = strength;
    stepBell(g, 0.5);
    assert.equal(f.broken, loose);
    assert.ok(pastBrace() < -3.5);
  }
  s.interlude = true;
  assert.equal(resupply(g, 0), true);
  assert.equal(s.strength, 60);
  assert.equal(f.broken, 1);
  assert.ok(pastBrace() < -3.5);
  s.interlude = true;
  assert.equal(resupply(g, 0), true);
  assert.equal(s.strength, 95);
  assert.equal(f.broken, 0);
  assert.ok(pastBrace() > -2.3);
  assert.equal(f.world.bodies.length, new Set(f.world.bodies).size);
});
test("target cycle wraps, skips the fallen and suppresses automatic aim while attached", () => {
  const g = mission(),
    { p, swarm: s } = g;
  const units = s.units;
  g.step(0.016, { cycle: -1 });
  assert.equal(g.e, units.at(-1));
  g.step(0.016, { cycle: 1 });
  assert.equal(g.e, units[0]);
  g.step(0.016, { cycle: 1, hook: true, look: true });
  assert.equal(g.e, units[1]);
  assert.equal(p.free, true);
  s.manualUntil = 0;
  function aimAt(e) {
    p.view = Math.atan2(e.pivot.x - p.pos.x, p.pos.z - e.pivot.z);
    p.pitch = Math.atan2(e.pivot.y - p.pos.y - 1.04, horizontal(e.pivot, p.pos));
  }
  aimAt(units[4]);
  g.step(0.033, { hook: true });
  assert.equal(g.e, units[1]);
  g.step(0.02);
  g.step(0.02);
  assert.equal(g.e, units[4]);
  units[0].hp = 0;
  g.step(0.02, { cycle: 1 });
  assert.equal(g.e, units[1]);
  aimAt(units[4]);
  g.step(0.02);
  assert.equal(g.e, units[1]);
});
test("turning the mouse and grappling in one frame follows the new aim", () => {
  const g = mission();
  const side = g.swarm.units[4];
  const yaw = Math.atan2(side.pivot.x - g.p.pos.x, g.p.pos.z - side.pivot.z);
  const pitch = Math.atan2(side.pivot.y - g.p.pos.y - 1.04, horizontal(side.pivot, g.p.pos));
  g.step(1 / 60, { look: true, dx: yaw, dy: pitch, hook: true });
  assert.equal(g.e, side);
  assert.equal(g.p.cable, "titan");
  assert.ok(Math.abs(g.p.view - yaw) < 0.001);
});
test("an off-camera attacker can hit the scout or be dodged independently of the selected target", () => {
  for (const dash of [false, true]) {
    const g = mission(),
      enemy = g.swarm.units[3];
    g.p.invuln = 0;
    enemy.pos.set(0, 0, 54);
    enemy.yaw = 0;
    poseGiant(enemy, 0);
    startWind(g, enemy, g.p.pos, 0.2);
    enemy.attackTime = releaseAt(enemy) - 0.07;
    assert.equal(fastestThreat(g), enemy);
    assert.notEqual(g.e, enemy);
    g.step(0.1, { dash });
    assert.equal(g.p.health, dash ? 100 : 79);
    assert.ok(g.take().some((e) => e.type === (dash ? "evade" : "hurt")));
  }
});
test("death while defending ends the run even if the bell stands", () => {
  const g = mission();
  g.p.health = 1;
  for (let n = 0; n < 600 && !g.result; n++) g.step(0.05);
  assert.equal(g.result, "lost");
  assert.ok(g.swarm.strength > 0);
});
test("one resupply per clear, no spending before a clear or advancing the clock in camp", () => {
  const g = mission(),
    s = g.swarm;
  assert.equal(resupply(g, 0), false);
  playWave(g);
  const clock = g.total,
    score = g.score;
  for (const i of [-1, 3, 1.5, NaN, "1", null]) assert.equal(resupply(g, i), false);
  g.step(0.7, { look: true, hook: true, shift: true });
  assert.equal(g.total, clock);
  assert.equal(g.score, score);
  assert.equal(g.p.free, false);
  s.strength = 54;
  g.p.health = 65;
  assert.ok(resupply(g, 0));
  assert.equal(s.shield, 1);
  assert.equal(g.p.health, 100);
  assert.equal(s.strength, 89);
  assert.equal(resupply(g, 1), false);
  for (let k = 0; k < 500 && s.shield; k++) g.step(0.02);
  assert.equal(s.shield, 0);
  assert.equal(s.strength, 89);
  assert.ok(g.take().some((e) => e.type === "ward"));
});
test("a perfect pair pays only once per wave and a nearby Aftershock interrupts a swing", () => {
  const g = mission(),
    s = g.swarm;
  s.strength = 72;
  const events = playWave(g, { precise: true });
  assert.ok(s.precise > 2);
  assert.equal(s.repairs, 1);
  assert.equal(events.filter((k) => k.type === "bonus").length, 1);
  assert.deepEqual(
    events.filter((k) => k.data?.pair).map((k) => k.data.pair),
    [475],
  );
  assert.equal(
    s.strength,
    Math.min(100, 80 - events.filter((e) => e.type === "breach").reduce((a, e) => a + e.number, 0)),
  );
  assert.equal(s.charge, 5 + s.precise);
  assert.ok(resupply(g, 2));
  assert.equal(s.precise, 0);
  const other = s.units[6],
    distant = s.units[3];
  startWind(g, other, g.p.pos, 1);
  g.critical(true, 30);
  assert.equal(other.attackTime, 0);
  assert.equal(other.stun, 2);
  assert.equal(distant.stun, 0);
  assert.ok(g.take().some((e) => e.type === "resonate"));
});
test("Tailwind stacks, lowering gas draw and raising approach speed", () => {
  const speeds = [],
    gas = [];
  for (const rank of [0, 1, 2]) {
    const g = mission();
    g.swarm.ranks[1] = rank;
    g.step(0.29, { hook: true });
    speeds.push(g.p.vel.length());
    gas.push(g.p.gas);
  }
  assert.ok(speeds[2] > speeds[1] && speeds[1] > speeds[0]);
  assert.ok(gas[2] > gas[1] && gas[1] > gas[0]);
});
test("War Hammer can shift once, use a saved sketch or Starfall and finish against another War Hammer", () => {
  for (const custom of [false, true]) {
    const g = mission({ start: 4, night: custom });
    const s = g.swarm;
    if (custom)
      s.drawing = drawingForm([
        [
          [0.2, 0.3],
          [0.7, 0.6],
          [0.5, 0.85],
          [0.2, 0.3],
        ],
      ]);
    assert.equal(shiftForm(s).name, custom ? "Imprint" : "Starfall");
    assert.equal(startShift(g), false);
    playWave(g);
    resupply(g, 1);
    playWave(g);
    resupply(g, 2);
    assert.equal(canShift(g), true);
    const out = playWave(g, { shift: true, fps: custom ? 24 : 60 });
    assert.equal(out.filter((e) => e.type === "shift").length, 1);
    assert.equal(out.filter((e) => e.type === "return").length, 1);
    const burst = out.find((e) => e.type === "burst");
    assert.equal(burst.id, shiftForm(s).name);
    assert.ok(burst.number >= 2);
    assert.equal(s.used, true);
    assert.equal(g.result, "won");
    assert.equal(g.defeated, quota);
    assert.equal(s.alive, 0);
  }
});
test("A War Hammer knockdown on the last bar leaves a living target that can stand again", () => {
  const g = mission();
  const { e, swarm } = g;
  const alive = swarm.alive;
  swarm.charge = fullCharge;
  g.step(3, { shift: true });
  assert.ok(e.fall?.temporary);
  assert.equal(e.hp, 1);
  assert.equal(g.hits, 0);
  assert.equal(g.defeated, 0);
  assert.equal(g.combo, 0);
  assert.equal(swarm.alive, alive);
  assert.equal(g.next, 0);
  g.step(7);
  assert.ok(!e.fall && !e.pose.rise);
  assert.equal(e.hp, 1);
  assert.equal(swarm.alive, alive);
});

test("a single shift aimed at the boss damages it once and restores airborne control", () => {
  const g = mission({ start: 5 }),
    s = g.swarm;
  playWave(g);
  resupply(g, 1);
  playWave(g);
  resupply(g, 0);
  const before = s.captain.hp;
  g.step(1 / 30, { cycle: -1, shift: true, look: true });
  const at = s.shift.pos;
  assert.equal(surface(at.x, at.z, 2.35), 0);
  assert.equal(g.e, s.captain);
  for (let j = 0; j < 90; j++) g.step(1 / 30, { shift: true, cycle: 1 });
  assert.equal(s.captain.hp, before - 1);
  assert.equal(s.shift, null);
  assert.equal(canShift(g), false);
  assert.ok(g.p.free && g.p.pos.y > 15);
  // The same blast knocks a one-bar street Titan down without killing it.
  const down = s.units.find((e) => e.normal && e.fall);
  assert.ok(down?.fall.temporary && down.hp === 1);
  assert.equal(s.alive, 10);
  assert.equal(g.defeated, 12);
  assert.equal(g.take().find((e) => e.type === "burst").number, 2);
});
