import { test } from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { powerGas, strikeGas, powerWindow } from "../../src/game/strike-drive.mjs";

function opening(hz = 60, start = 1) {
  const g = Run.play({ start, intro: true });
  for (let i = 0; !g.p.ready && i < 3 * hz; i++) g.step(1 / hz, { hook: i >= Math.round(0.267 * hz) });
  assert.ok(powerWindow(g));
  g.take();
  return g;
}

test("Back checks a live cable without spending a dash, breaking blue or losing the rope", () => {
  for (const hz of [30, 60, 120, 144]) {
    for (const kind of ["titan", "roof", "gate", "blue"]) {
      const g =
        kind === "blue" ? opening(hz) : Run.play({ mode: kind === "gate" ? "trial" : "hunt", intro: true });
      const { p } = g;
      const keys = kind === "roof" ? { left: true } : { hook: true };
      if (kind !== "blue") for (let i = 0; i < Math.round(hz * 0.36); i++) g.step(1 / hz, keys);
      const line = p.cable;
      const speed = p.vel.length();
      const why = kind + " at " + hz;
      assert.ok(line && speed > 13, why);
      for (let i = 0; i < Math.ceil(hz * 0.28); i++) g.step(1 / hz, { ...keys, z: -1 });
      assert.equal(p.cable, line, why);
      assert.ok(p.lineBrake && p.vel.length() < speed * 0.45 && !p.cd && !p.dash, why);
      if (kind === "blue") assert.ok(p.ready, why);
      for (let i = 0; i < Math.ceil(hz * 0.22); i++) g.step(1 / hz, keys);
      assert.ok(!p.lineBrake && p.vel.length() > 9, why);
      assert.equal(g.take().filter((e) => e.type === "dash").length, 0);
    }
  }
});

test("A fresh Shift chord on blue powers one cut. Late and low-gas clicks stay regular", () => {
  for (const hz of [30, 60, 120, 144]) {
    for (const kind of ["plain", "together", "lead", "late", "exact", "dry"]) {
      const g = opening(hz),
        { p, e } = g;
      const expected = ["lead", "together", "exact"].includes(kind);
      const delay = kind === "late" ? 0.4 : 0.16;
      for (let tick = 0; tick < Math.round(hz * delay); tick++) {
        g.step(1 / hz, { hook: true, dash: kind === "lead" && tick === 0, dashHeld: kind === "lead" });
      }
      if (kind === "exact") p.gas = powerGas;
      if (kind === "dry") p.gas = powerGas - 0.1;
      const before = p.gas;
      g.step(1 / hz, {
        hook: true,
        strike: true,
        dash: kind !== "lead" && kind !== "plain",
        dashHeld: kind !== "plain",
      });
      assert.ok(p.pass?.drive.overhead, kind + " " + hz);
      assert.equal(p.pass.power, expected);
      // The first substep still pays up to one tick of reel flow.
      const extra = before - p.gas - (expected ? powerGas : strikeGas);
      assert.ok(extra >= -1e-8 && extra < 1 / 120, kind + " gas " + extra);
      assert.equal(e.hp, e.maxHp);
      for (let i = 0; i < 2 * hz && !g.hits; i++) g.step(1 / hz, { hook: true, dashHeld: kind !== "plain" });
      const events = g.take();
      assert.equal(events.filter((v) => v.data?.cut).length, 1);
      assert.equal(events.find((v) => v.data?.cut).data.power, expected);
      assert.equal(events.filter((v) => v.type === "dash").length, 0);
      assert.equal(e.hp, e.maxHp - (expected ? 1 : 0.5));
      assert.ok(!p.cd);
    }
  }
});

test("Shift can lead the click by a full approach. Releasing it before the click disarms the bonus", () => {
  for (const hold of [true, false]) {
    const g = Run.play({ start: 1, intro: true });
    for (let i = 0; i < 160 && !g.p.ready; i++) {
      g.step(1 / 60, { hook: i >= 16, dash: i === 30, dashHeld: i >= 30 && (hold || i < 75) });
    }
    assert.ok(g.p.ready && g.total > 1.5);
    assert.equal(g.p.powerState, hold ? "primed" : "");
    g.step(1 / 60, { hook: true, dashHeld: hold, strike: true });
    assert.equal(g.p.pass.power, hold);
    assert.equal(g.p.powerState, hold ? "spent" : "");
  }
});

test("A buffered chord and a street Titan both use a regular cut instead of a dash", () => {
  for (const mode of ["hunt", "swarm"]) {
    const g = Run.play({ mode, start: 1, intro: true });
    const { e, p } = g;
    // Four frames before blue against the boss. Right on blue in the street.
    const frame = mode === "hunt" ? 85 : 93;
    for (let i = 0; i < frame; i++) g.step(1 / 60, { hook: i >= 16 });
    assert.ok(p.driveWindow);
    assert.equal(!!p.ready, mode === "swarm");
    g.step(1 / 60, { hook: true, dash: true, dashHeld: true, strike: true });
    for (let i = 0; i < 110 && !g.hits; i++) g.step(1 / 60, { hook: true });
    const events = g.take();
    assert.ok(!events.some((ev) => ev.type === "dash"));
    assert.equal(events.find((ev) => ev.data?.cut)?.data.power, false);
    assert.equal(e.hp, mode === "hunt" ? e.maxHp - 0.5 : 0);
  }
});

test("Modifier must be renewed. A repeated light chain faces a real backhand, a bank targets the hand", () => {
  for (const bank of [false, true]) {
    const g = opening(),
      { p, e } = g;
    let pressed = false,
      warned = false,
      ready = 0,
      cuts = [],
      blocked = false;
    for (let t = 0; t < 900 && !g.defeated; t++) {
      const strike = p.ready && ready === 10;
      const shift = strike && !pressed;
      ready = p.ready ? ready + 1 : 0;
      if (e.guard?.riposte && !e.guard.done) {
        warned = true;
        assert.ok(p.zone || !p.ready);
      }
      g.step(1 / 60, {
        hook: true,
        dash: shift,
        dashHeld: pressed || shift,
        strike,
        x: bank && warned ? 1 : 0,
      });
      pressed ||= shift;
      for (const ev of g.take()) {
        if (ev.data?.cut && !ev.data.cut.zone) cuts.push(ev.data.damage);
        if (warned && ev.type === "disarm") blocked = true;
      }
      if (blocked || p.stun) break;
    }
    assert.equal(warned, true);
    assert.equal(cuts[0], 1);
    assert.ok(cuts.length >= 3 && cuts.slice(1).every((n) => n === 0.5));
    assert.equal(blocked, bank);
    assert.equal(p.health === 100, bank);
  }
});
