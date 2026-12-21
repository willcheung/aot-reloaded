import { test } from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { select } from "../../src/game/swarm.mjs";
import { strikeCue } from "../../src/ui/strike-cue.mjs";
import { powerGas, strikeGas, powerWindow } from "../../src/game/strike-drive.mjs";

function opening(hz = 60, start = 1) {
  const g = Run.play({ start, intro: true });
  for (let i = 0; !g.p.ready && i < 3 * hz; i++) g.step(1 / hz, { hook: i >= Math.round(0.267 * hz) });
  assert.ok(powerWindow(g));
  g.take();
  return g;
}

test("A single strike from the roof chooses a line, draws once and scores only on contact", () => {
  for (const hz of [30, 60, 120]) {
    for (const [start, part, x, z, style] of [
      [1, 0, 0, 0, "split"],
      [6, 0, 0, 0, "long"],
      [0, 0, 0, 1, "cross"],
      [0, 1, 0, 0, "wrap"],
      [0, 1, 1, 0, "roll"],
      [5, -1, 0, 0, "head"],
    ]) {
      const g = Run.play({ start, intro: true });
      const { e, p } = g;
      const when = Math.round(0.7 * hz);
      const why = style + " at " + hz;
      const beats = [];
      for (let i = 0; i < 4.6 * hz; i++) {
        const before = p.pass;
        g.step(1 / hz, {
          part: i === 2 ? part : 0,
          strike: i === when,
          x: i >= when ? x : 0,
          z: i >= when ? z : 0,
        });
        if (i === when) assert.equal(p.hooked, e, why);
        if (p.pass && !before) {
          assert.equal(p.pass.drive.style, style, why);
          assert.ok(p.pass.auto && !p.pass.quick && !p.pass.power, why);
          if (style === "split" || style === "long") {
            assert.ok(p.pass.drive.high && p.dist > 16 && p.pos.y > e.nape.y + 10, why);
          }
        }
        for (const ev of g.take()) {
          if (["grapple", "draw", "propel", "slash"].includes(ev.type)) beats.push(ev.type);
          if (ev.data?.cut) beats.push(ev.data.cut.zone);
        }
        if (p.pass) assert.equal(e.hp, e.maxHp, why);
      }
      assert.deepEqual(beats, ["grapple", "draw", "propel", "slash", part < 0 ? 5 : part], why);
      assert.equal(e.hp, e.maxHp - (part ? 0 : 0.5), why);
      assert.equal(p.order, null);
    }
  }
});

test("All six one-click attacks land across the playable Hunt and Swarm roster", () => {
  const routes = [
    ["split", 0, 0, 0],
    ["long", 0, 0, 0],
    ["head", -1, 0, 0],
    ["cross", 0, 0, 1],
    ["wrap", 1, 0, 0],
    ["roll", 1, 1, 0],
  ];
  for (const mode of ["hunt", "swarm"]) {
    const street = mode === "swarm";
    for (const start of street ? [0, 1, 2] : [0, 1, 3, 5, 6]) {
      for (const [style, part, x, z] of routes) {
        const far = style === "long";
        const g = Run.play({ mode, start, forest: !street && far, intro: true });
        if (street) {
          // Give each moving body the same clear street. Aim through the ordinary
          // grapple ray, with a lower reticle for the shorter runner.
          const target = g.swarm.units[start];
          select(g, target);
          target.pos.set(0, 0, far ? 21 : 30);
          target.yaw = 0;
          for (const other of g.swarm.units) if (other !== target) other.pos.x += 35;
        }
        const { e, p } = g;
        const why = e.id + " " + style;
        // Close the longer starting gap for the short dive. Wait for the
        // Heavy's knee to rise on a sweep or the low opening selects a roll.
        const advance = e.id === "colossal" && style === "split";
        const click = e.id === "bulky" && style === "wrap" ? 70 : 42;
        let draw;
        for (let i = 0; i < 282 && !g.hits && !g.partHits; i++) {
          g.step(1 / 60, {
            part: i === 4 ? part : 0,
            jump: advance && i === 1,
            rise: advance && i < 16,
            dy: i === click && e.id === "slender" ? -0.15 : 0,
            strike: i === click,
            x: i >= click ? x : 0,
            z: i >= click ? z : Number(advance && i < 16),
          });
          if (i === click) assert.equal(p.hooked, e, why);
          if (!draw && p.pass) draw = p.pass;
        }
        assert.equal(draw?.drive?.style, style, why);
        assert.equal(draw.zone, part < 0 ? 5 : part, why);
        assert.equal(g.hits + g.partHits, 1, why);
      }
    }
  }
});

test("A roof dive stays available while the player reads the cue and the nape closes inside 20 m", () => {
  for (const hz of [30, 60, 120, 144]) {
    const g = Run.play({ start: 1, intro: true });
    const { p, e } = g;
    for (let i = 0; i < Math.round(hz * 2.42); i++) g.step(1 / hz);
    assert.ok(p.ground && p.dist > 15 && p.dist < 20);
    for (const [touch, pad, key] of [
      [false, false, ""],
      [true, false, "Strike"],
      [false, true, "X"],
    ])
      assert.deepEqual(strikeCue(g, touch, pad), {
        key,
        title: "",
        phase: "approach",
        ...(!touch && !pad ? { combo: "W", held: false } : {}),
      });
    g.step(1 / hz, { strike: true });
    assert.equal(strikeCue(g, false, false), null);
    assert.ok(p.order?.high);
    for (let i = 0; !p.pass && i < 2 * hz; i++) g.step(1 / hz);
    assert.ok(p.pass?.drive.high && p.dist > 16 && p.pos.y > e.nape.y + 10);
    assert.equal(p.pass.drive.style, "split");
    assert.equal(strikeCue(g, false, false), null);
    for (let i = 0; i < 2 * hz; i++) g.step(1 / hz);
    assert.equal(g.hits, 1);
    assert.equal(e.hp, e.maxHp - 0.5);
  }
});

test("A manual nape reel keeps the high dive until blue, even while moving forward", () => {
  for (const hz of [30, 60, 120]) {
    for (const start of [0, 1, 3, 5, 6]) {
      const g = Run.play({ start, intro: true });
      const { p, e } = g;
      for (let i = 0; i < Math.round(0.82 * hz); i++) g.step(1 / hz, { hook: true, z: 1 });
      assert.ok(p.dist < 20 && p.hookDistance > 20 && !p.ready, e.id);
      assert.equal(strikeCue(g, false, false, { hook: true, z: 1 })?.combo, "Space");
      g.step(1 / hz, { strike: true, hook: true, z: 1 });
      assert.ok(p.order?.high);
      let draw;
      for (let i = 0; i < 4 * hz && !g.hits; i++) {
        g.step(1 / hz);
        if (!draw && p.pass) {
          draw = p.pass;
          assert.ok(draw.drive.high && p.pos.y > e.nape.y + 7 && p.dist > 14, e.id);
          assert.equal(draw.drive.style, start === 6 ? "long" : "split");
          assert.equal(e.hp, e.maxHp);
        }
      }
      assert.ok(draw);
      assert.equal(g.hits, 1);
      assert.equal(e.hp, e.maxHp - 0.5);
    }
  }
});

test("A manual dive accepts a short chord, respects braking and leaves blue timing alone", () => {
  const g = Run.play({ start: 1, intro: true });
  g.step(1 / 60, { strike: true, cutHook: true, z: 1 });
  assert.ok(g.p.order?.high);
  g.step(1 / 60, { z: -1, hook: true });
  assert.equal(g.p.order, null);
  const ready = opening();
  ready.step(1 / 60, { hook: true, strike: true, z: 1 });
  assert.equal(ready.p.order, null);
  assert.ok(ready.p.pass?.quick && !ready.p.pass.drive.high);
});

test("A quick direction and click keeps the cut after key-up without forcing steering", () => {
  for (const [part, x, z, combo, style] of [
    [0, 0, 1, "W", "cross"],
    [1, -1, 0, "A/D", "roll"],
    [1, 1, 0, "A/D", "roll"],
  ]) {
    for (const released of [false, true]) {
      const g = Run.play({ start: 1, intro: true });
      for (let i = 0; i < 42; i++) g.step(1 / 60, { part: i === 3 ? part : 0 });
      assert.equal(strikeCue(g, false, false).combo, combo);
      assert.equal(strikeCue(g, false, false, { x, z }).held, true);
      const input = released ? { cutForward: !!z, cutSide: !!x } : { x, z };
      g.step(1 / 60, { strike: true, ...input });
      assert.equal(strikeCue(g, false, false), null);
      let draw;
      for (let i = 0; i < 240 && !g.hits && !g.partHits; i++) {
        g.step(1 / 60);
        draw ??= g.p.pass;
      }
      assert.equal(draw?.drive.style, style);
      assert.equal(g.hits + g.partHits, 1);
    }
  }
});

test("No directional suggestion without a suitable target and room for a reel", () => {
  const g = Run.play({ start: 1, intro: true });
  for (let i = 0; i < 30; i++) g.step(1 / 60);
  const { p } = g;
  for (const change of [
    { zone: 5 },
    { zone: 3 },
    { gas: 0 },
    { cable: "titan" },
    { dist: 5 },
    { zone: 1, dist: 6 },
    { plunge: true },
  ]) {
    assert.equal(strikeCue({ ...g, p: { ...p, ...change } }, false, false).combo, undefined);
  }
});

test("A clicked target survives mouse drift. Back cancels before the draw and a miss never reels", () => {
  for (const kind of ["drift", "brake", "miss", "precision", "empty", "dash"]) {
    const g = Run.play({ start: 1, intro: true }),
      { p, e } = g;
    for (let i = 0; i < 36; i++) g.step(1 / 60);
    if (kind === "precision") p.grappleAssist = false;
    if (kind === "empty") p.gas = 0;
    g.step(1 / 60, { strike: true, dx: kind === "miss" ? Math.PI : 0 });
    if (["miss", "empty", "precision"].includes(kind)) assert.ok(!p.order && !p.cable, kind);
    else assert.equal(p.hooked, e, kind);
    for (let i = 1; i <= 240; i++) {
      const motion = kind === "drift" && i === 3;
      g.step(1 / 60, {
        dx: motion ? 0.0062 : 0,
        aimStamp: motion ? 1 : undefined,
        hover: motion ? { unit: e, zone: 5, reachable: true } : null,
        z: kind === "brake" && i === 16 ? -1 : 0,
        dash: kind === "dash" && i === 16,
      });
      if (motion) assert.ok(p.guided && !p.zone, kind);
    }
    assert.equal(g.hits, kind === "drift" ? 1 : 0, kind);
    assert.equal(g.partHits, 0, kind);
    assert.equal(p.order, null);
  }
});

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
    const limit = mode === "hunt" ? 85 : 120;
    for (let i = 0; i < limit && !p.ready; i++) g.step(1 / 60, { hook: i >= 16 });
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

test("One hold previews and commits the contextual cut at different render rates", () => {
  // First approach from the roof. Only the target, height and steering change.
  const routes = [
    [1, 0, 0, 0, "split"],
    [6, 0, 0, 0, "long"],
    [5, -1, 0, 0, "head"],
    [0, 0, 0, 1, "cross"],
    [0, 1, 0, 0, "wrap"],
    [0, 1, 1, 0, "roll"],
  ];
  for (const hz of [30, 60, 120])
    for (const [start, part, x, z, style] of routes) {
      const g = Run.play({ start, intro: true }),
        { p, e } = g;
      const latch = Math.round(hz * 0.267);
      const hold = hz === 30 ? latch : Math.round(hz * 0.517);
      const why = style + " at " + hz;
      let draws = 0;
      for (let i = 0; i < hz * 5; i++) {
        const hook = i >= latch;
        const before = p.pass,
          cue = p.technique?.style;
        const blue = p.ready;
        g.step(1 / hz, {
          hook,
          dash: i === hold,
          dashHeld: i >= hold,
          part: i === 3 ? part : 0,
          x: hook ? x : 0,
          z: hook ? z : 0,
        });
        if (before || !p.pass) continue;
        draws++;
        assert.ok(blue && p.pass.auto && !p.pass.quick && !p.pass.power, why);
        assert.equal(cue, style, why);
        assert.equal(p.pass.drive?.style, style, why);
      }
      assert.equal(draws, 1, why);
      const hits = g.take().filter((v) => v.data?.cut);
      assert.equal(hits.length, 1, why);
      assert.equal(hits[0].data.cut.zone, part < 0 ? 5 : part, why);
      assert.equal(e.hp, e.maxHp - (part ? 0 : 0.5), why);
    }
});

test("An automatic cut reads the length of the line and the bank even with a delayed start", () => {
  // The same moving nape draws two different dives at different ranges.
  // The stride at a knee must not override a deliberate lateral roll.
  // Pull the trigger at a measured range so a faster pursuit doesn't
  // turn the nape fixture into a point-blank approach to a knee.
  for (const [start, forest, range, x, style] of [
    [1, true, 40, 0, "long"],
    [1, true, 33, 0, "split"],
    // Start before the steam warning. The Colossal's rocking stride
    // can cross a shorter range only after the warning is live.
    [6, false, 38.5, 0, "long"],
    [0, false, 26.3, 0, "wrap"],
    [0, false, 26.3, -1, "roll"],
    [0, false, 25.5, 1, "roll"],
  ]) {
    const g = Run.play({ start, forest, intro: true });
    g.step(1 / 60, { part: start === 0 ? 1 : 0 });
    for (let i = 0; i < 240 && g.p.dist > range; i++) g.step(1 / 60);
    assert.ok(g.p.dist <= range, style + " setup");
    let draw;
    for (let i = 0; i < 300 && !g.hits && !g.partHits; i++) {
      const cue = g.p.technique?.style;
      g.step(1 / 60, { hook: true, x, dash: i === 0, dashHeld: true });
      if (!draw && g.p.pass) {
        draw = g.p.pass;
        assert.equal(cue, style);
      }
    }
    assert.equal(draw?.drive.style, style);
    assert.equal(g.hits + g.partHits, 1, style);
  }
});

test("Steam interrupts a late automatic approach before either blade can score", () => {
  for (const hz of [30, 60, 120]) {
    const g = Run.play({ start: 6, intro: true });
    for (let i = 0; i < Math.round(1.3 * hz); i++) g.step(1 / hz);
    assert.ok(g.e.wind);
    const hp = g.e.hp;
    g.take();
    const events = [];
    for (let i = 0; i < 4 * hz; i++) {
      g.step(1 / hz, { hook: true, dash: !i, dashHeld: true });
      for (const e of g.take()) events.push(e.type);
    }
    assert.ok(events.includes("grapple") && events.includes("steam") && events.includes("hurt"));
    assert.ok(!events.includes("draw") && !events.includes("hit"));
    assert.equal(g.e.hp, hp);
    assert.equal(g.hits, 0);
    assert.equal(g.p.hooked, null);
  }
});

test("Either key can lead. A fresh hold on the way out queues the hand, releasing cancels it", () => {
  for (const retry of ["carry", "release", "swing", "recover"]) {
    const g = Run.play({ start: 1, intro: true });
    const styles = [];
    let held = false,
      draw = -1;
    for (let i = 0; i < 340; i++) {
      const age = draw < 0 ? 0 : i - draw;
      const next =
        i >= 14 &&
        (retry === "carry" ||
          age < 5 ||
          (retry === "swing" && age > 45) ||
          (retry === "recover" && age > 96));
      const pass = g.p.pass;
      g.step(1 / 60, { hook: i >= 16, dash: next && !held, dashHeld: next });
      held = next;
      if (!pass && g.p.pass) {
        if (draw < 0) draw = i;
        styles.push(g.p.pass.drive.style);
      }
    }
    assert.deepEqual(
      styles,
      retry === "carry" || retry === "release" ? ["split"] : ["split", "shear"],
      retry,
    );
  }
  const g = opening();
  for (let i = 0; i < 48; i++) g.step(1 / 60, { hook: true, dash: i === 0, dashHeld: i < 10 });
  assert.equal(g.swings, 0);
  assert.ok(!g.p.dash && !g.p.cd && !g.p.powerState);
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
