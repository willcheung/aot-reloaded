import test from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { assistTarget, approachPart } from "../../src/game/targeting.mjs";
import { mark } from "../../src/game/leaderboard.mjs";
import { nextLesson } from "../../src/game/training.mjs";
import { cutStyle, trackStyle } from "../../src/game/style.mjs";
import { approachInput, huntInput } from "../helpers/hunt-input.mjs";
import { bladeReward } from "../../src/ui/reward.mjs";

const dt = 1 / 60;

test("Every playable Scout starts in free look with automatic targeting in combat", () => {
  for (const options of [
    {},
    { mode: "swarm" },
    { mode: "trial" },
    { practice: "air" },
    { practice: "blade" },
  ]) {
    const g = Run.play({ ...options, assisted: false });
    assert.ok(g.p.free);
    assert.equal(g.assisted, !g.trial);
  }
  const clash = Run.play({ mode: "clash", rival: 1 });
  assert.ok(clash.you && !clash.p.free && !clash.assisted);
});

test("A clear line stays live after focus ends until the incoming kick reaches the Scout", () => {
  // A wide left approach can clear the heel. Keep to the right
  // until blue and try the same return on both sides of impact.
  const trials = [
    [0, 0, true],
    [0, 1.32, true],
    [0, 1.55, true],
    [1, 1.64, true],
    [1, 1.8, false],
  ];
  for (const hz of [30, 60, 120, 144]) {
    for (const [steer, delay, shouldHit] of trials) {
      const g = Run.play({ start: 1, intro: true });
      const initial = g.e.hp;
      for (let i = 0; i < 4 * hz && !g.p.ready; i++) {
        const hook = i >= Math.round((16 * hz) / 60);
        g.step(1 / hz, { hook, x: hook ? steer : 0 });
      }
      assert.ok(g.p.ready && !g.p.zone);
      for (let i = 0; i < Math.round(delay * hz); i++) g.step(1 / hz, { hook: true });
      assert.equal(g.p.ready, shouldHit, hz + " Hz, " + delay + " s");
      assert.equal(g.p.health < 100, !shouldHit);
      g.step(1 / hz, { hook: true, strike: true });
      for (let i = 0; i < 1.6 * hz && !g.hits; i++) g.step(1 / hz, { hook: true });
      assert.equal(g.e.hp, initial - Number(shouldHit) * 0.5);
      assert.equal(g.p.health < 100, !shouldHit);
      const hit = g.take().find((e) => e.type === "hit");
      assert.equal(hit?.data.quick ?? 0, delay === 0 ? 100 : 0);
      if (hit) assert.equal(bladeReward(hit).points, g.score);
    }
  }
});

test("A single strike chooses the approach, keeps one contact and only damages a nape", () => {
  for (const [start, leg, expected] of [
    [5, false, ["cross"]],
    [2, false, ["rake"]],
    [3, false, ["dive", "rise", "dive", "dive"]],
    [0, true, ["sweep"]],
    [0, false, ["dive", "rise"]],
  ]) {
    const g = Run.play({ start, intro: true });
    const { p, e } = g;
    const forms = [];
    let presses = 0,
      hp = e.hp;
    for (let i = 0; i < 540 && forms.length < expected.length; i++) {
      const strike = p.ready;
      if (strike) presses++;
      g.step(dt, {
        hook: i >= 16,
        strike,
        ...(leg ? { aimStamp: 1, hover: { unit: e, zone: 1, reachable: true } } : {}),
      });
      for (const hit of g.take()) {
        const cut = hit.data?.cut;
        if (!cut) continue;
        if (!cut.zone) {
          const damage = start === 3 && forms.length === 3 ? 1 : 0.5;
          assert.equal(hit.data.damage, damage);
          hp -= damage;
        }
        assert.equal(e.hp, hp);
        assert.equal(cut.form, p.flightState.action.form);
        if (start === 5 || start === 2) {
          assert.ok(p.flightState.action.exit.roll, e.id);
          assert.equal(!!cut.second, start === 5);
        }
        forms.push(cut.form);
      }
    }
    assert.deepEqual(forms, expected, e.id);
    assert.equal(presses, expected.length);
  }
});

test("Quick Strike rewards the press through 350 ms, once, only for a confirmed nape cut", () => {
  const cue = Run.play({ start: 1, intro: true });
  let first = 0;
  while (!cue.p.ready && first < 180) cue.step(dt, { hook: first++ >= 16 });
  assert.ok(cue.p.ready && cue.p.dist > 8);
  for (const [frames, bonus] of [
    [-1, 0],
    [21, 100],
    [22, 0],
  ]) {
    const g = Run.play({ start: 1, intro: true });
    // A pre-blue click now takes the high arc. Allow for the climb,
    // then read the actual contact without moving the scoring boundary.
    const limit = first + frames + (frames < 0 ? 130 : 100);
    for (let i = 0; i < limit && !g.hits; i++) g.step(dt, { hook: i >= 16, strike: i === first + frames });
    const hit = g.take().find((e) => e.type === "hit");
    assert.ok(hit, "the strike must land");
    assert.equal(hit.data.quick, bonus);
    assert.equal(g.style.points, bonus);
    assert.equal(bladeReward(hit).detail, bonus ? "−½ HP  ·  +100 Quick Strike" : "−½ HP");
    assert.equal(g.score, Math.round((200 + Math.floor(hit.data.speed * 4) + 25) / 2) + bonus);
  }
  const g = Run.play({ start: 1, intro: true });
  assert.equal(g.critical(false, 30, { zone: 1, quick: true }), false);
  g.e.covered = true;
  assert.equal(g.critical(false, 30, { quick: true }), false);
  assert.equal(g.score, 0);
  assert.equal(g.style.points, 0);
});

test("A fresh grapple catches during recoil without resetting the blade cooldown", () => {
  for (const hz of [30, 60, 120]) {
    const g = Run.play({ start: 1, intro: true });
    const { p } = g;
    for (let i = 0; i < hz * 4 && !g.hits; i++)
      g.step(1 / hz, { hook: i >= Math.round((16 * hz) / 60), strike: p.ready });
    assert.ok(p.grip && g.hits === 1);
    for (let i = 1; i < Math.round(0.43 * hz); i++) g.step(1 / hz, { hook: i < hz * 0.12 });
    assert.ok(!p.ground && !p.grip && !p.hooked);
    g.step(1 / hz, approachInput(g));
    assert.equal(p.cable, "titan");
    assert.equal(p.hooked, g.e);
    assert.ok(p.reload > 0 && !p.ready);
    assert.equal(g.hits, 1);
  }
});

test("Holding a hook keeps the next opening framed through recoil until the player steers", () => {
  const g = Run.play({ start: 3, intro: true });
  const { p } = g;
  for (let i = 0; i < 450 && !g.hits; i++) g.step(1 / 120, { hook: i >= 32, strike: p.ready });
  for (let i = 0; i < 64 && !p.zone; i++) g.step(1 / 120, { hook: true });
  assert.equal(g.hits, 1);
  assert.ok(p.grip && p.guided);
  assert.equal(p.zone, 3);
  g.step(1 / 120, { hook: true, dx: 0.1 });
  assert.ok(p.free && !p.guided);
});

test("An unreachable Swarm target cannot take focus from a clear shot", () => {
  const g = Run.play({ mode: "swarm" });
  const first = g.e;
  const other = g.swarm.units.find((unit) => unit !== first);
  g.p.aimRay = {};
  g.p.preview = { titan: first };
  g.step(dt, { aimStamp: 1, hover: { unit: other, zone: 5, reachable: false } });
  assert.equal(g.e, first);
  g.step(dt, { aimStamp: 2, hover: { unit: first, zone: 4, reachable: false } });
  assert.equal(g.p.zone, 4);
  assert.ok(g.p.aim.over && !g.p.aim.reachable && !g.p.hooked && !g.p.cable);
});

test("A Swarm limb drifting under an idle reticle needs fresh aim, including after a flick", () => {
  const g = Run.play({ mode: "swarm" });
  const hand = { unit: g.e, zone: 4, reachable: true };
  g.p.lastContact = g.time;
  assistTarget(g, { aimStamp: 1, dx: 0.15 }, dt);
  assistTarget(g, { aimStamp: 1 }, dt);
  assistTarget(g, { aimStamp: 1, hover: hand }, dt);
  assert.equal(g.p.zone, 0);
  // The input is sampled using the previous frame's lens. Only the
  // next frame sees the actual endpoint of this flick.
  assistTarget(g, { aimStamp: 2, dx: -0.13 }, dt);
  assistTarget(g, { aimStamp: 2, hover: hand }, dt);
  assert.equal(g.p.zone, 4);
  // Outside the short recovery, a slower camera pan still reaches its endpoint.
  g.time += 2;
  assistTarget(g, { aimStamp: 3, dx: -0.17 }, dt);
  for (let i = 0; i < 6; i++) assistTarget(g, { aimStamp: 3 }, dt);
  assistTarget(g, { aimStamp: 3, hover: { ...hand, zone: 1 } }, dt);
  assert.equal(g.p.zone, 1);
});

test("A settled Swarm aim can preview a face outside grapple range without firing a line", () => {
  const g = Run.play({ mode: "swarm", intro: true });
  const { p, e } = g;
  p.lookHold = 0.4;
  const pick = { hover: { unit: e, zone: 5, reachable: false }, aimStamp: 1 };
  for (let i = 0; i < 9; i++) assistTarget(g, pick, dt);
  assert.equal(p.zone, 5);
  assert.equal(p.aim.reachable, false);
  assert.ok(!p.hooked && !p.cable);
});

test("A Swarm flick past a knee keeps the nape on the next hook, but a settled aim or strike picks the knee", () => {
  for (const mode of ["brush", "hold", "click", "steer"]) {
    const g = Run.play({ mode: "swarm", intro: true });
    const { p, e } = g;
    const pick = { hover: { unit: e, zone: 1, reachable: true }, aimStamp: 2 };
    p.lookHold = 0.4;
    assistTarget(g, pick, dt);
    assert.equal(p.zone, 0);
    if (mode === "hold") {
      for (let i = 0; i < 7; i++) assistTarget(g, pick, dt);
      assert.equal(p.zone, 1);
    }
    p.hooked = e;
    const trigger = { ...pick, hook: true, acquired: true };
    if (mode === "click") trigger.attackShot = { titan: e };
    if (mode === "steer") trigger.dx = 0.1;
    assistTarget(g, trigger, dt);
    const expected = mode === "brush" ? 0 : 1;
    assert.equal(p.zone, expected, mode);
    for (let i = 0; i < 9; i++) assistTarget(g, { ...pick, hook: true }, dt);
    assert.equal(p.zone, expected, "no second order from the same flick");
  }
});

test("Hover is a suggestion, never a hit or a change mid-swing", () => {
  const g = new Run({ assisted: true });
  const { p, e } = g;
  const aim = (zone, stamp, extra = {}) =>
    assistTarget(g, { hover: { zone, unit: e, reachable: true }, aimStamp: stamp, ...extra }, dt);
  aim(3, 1);
  assert.equal(p.zone, 3);
  p.hooked = e;
  p.ready = true;
  aim(1, 2, { hook: true, strike: true });
  assert.equal(p.zone, 3);
  assert.equal(p.ready, true);
  p.pass = { zone: 3 };
  aim(4, 3, { hook: true });
  assert.equal(p.zone, 3);
  p.pass = null;
  p.ready = false;
  aim(5, 4, { hook: true });
  aim(5, 4, { hook: true });
  assert.equal(p.zone, 3);
  aim(5, 4, { hook: true });
  assert.equal(p.zone, 5);
  assert.equal(g.score + g.partHits + g.hits, 0);
});

test("Low approach, raised hand, exposed face and rear approach read the actual pose", () => {
  const g = new Run({ assisted: true }),
    { p, e } = g;
  p.angle = 0;
  p.dist = 7;
  p.pos.y = e.pos.y;
  assert.ok([1, 2].includes(approachPart(g)));
  p.pos.y += e.h * 0.8;
  assert.equal(approachPart(g), 5);
  e.wind = 0.5;
  e.resolved = false;
  assert.equal(approachPart(g), 3);
  p.angle = Math.PI;
  assert.equal(approachPart(g), 0);
});

test("All seven opening fights reward timed power cuts and have different openings", () => {
  for (let start = 0; start < 7; start++) {
    const g = new Run({ start, intro: true, assisted: true });
    let at = -1,
      open = false;
    const events = [];
    for (let i = 0; i < 1650 && !g.defeated; i++) {
      if (!open && g.p.ready) at = i + 6;
      open = g.p.ready;
      const strike = open && at === i;
      const power = strike && !g.p.zone;
      g.step(dt, { hook: i >= 16, strike, dash: power, dashHeld: power });
      for (const k of g.take()) if (["disarm", "topple", "break"].includes(k.type)) events.push(k);
    }
    assert.equal(g.defeated, 1, g.e.id);
    assert.ok(g.p.gas > 0 && g.p.gas < 100);
    const guard = events.find((k) => k.type === "disarm");
    if (guard) assert.equal(guard.data.bonus, 150);
    if (["armored", "colossal"].includes(g.e.id)) {
      assert.ok(guard);
      assert.equal(events.at(-1).type, "break");
      assert.ok(events.findIndex((k) => k.type === "topple") > events.indexOf(guard));
    } else assert.equal(g.topples, 0, g.e.id);
  }
});

test("Each active press can transfer once ahead on a real roof or tree. Manual never transfers", () => {
  for (const forest of [false, true])
    for (const assisted of [false, true]) {
      const g = new Run({ assisted, forest }),
        { p } = g;
      g.toggleLook();
      const heading = ((forest ? 1 : 7) * Math.PI) / 8;
      let initial = null,
        second = null,
        connections = 0;
      for (let n = 0; n < 149; n++) {
        const speed = p.vel.length();
        g.step(dt, { dx: n ? 0 : heading - p.view, dy: n ? 0 : 0.18 - p.pitch, hook: n > 0, z: 1 });
        if (n === 1) initial = p.pin;
        if (p.pin?.line.transferred && !second) {
          second = p.pin;
          assert.ok(second.distanceTo(initial) > 8);
          assert.ok(Math.abs(p.vel.length() - speed) < 2);
          assert.ok(second.line.age < second.line.flight);
        }
        connections += g.take().filter((k) => k.type === "roof").length;
      }
      assert.ok(initial);
      assert.equal(!!second, assisted);
      assert.equal(connections, assisted ? 2 : 1);
      assert.ok(p.gas < 100 && p.gas > 0);
    }
});

test("Fast landings convert to a short slide only under forward input and are cancellable", () => {
  const g = new Run({ assisted: true }),
    { p } = g;
  g.toggleLook();
  for (let n = 0; n < 202 && !p.rollOut; n++) {
    g.step(dt, { dx: n ? 0 : Math.PI / 8 - p.view, dy: n ? 0 : 0.41 - p.pitch, z: 1, hook: n > 0 && n < 95 });
  }
  assert.ok(p.ground && p.rollOut > 0 && p.rollOut <= 0.34 && p.skate > 0);
  g.step(dt, { z: -1 });
  assert.equal(p.rollOut, 0);
  assert.equal(p.skate, 0);
});

test("Training reads physical actions and scores no leaderboard record, even after a full run", () => {
  for (const hz of [20, 30, 60, 120, 144]) {
    const g = new Run({ practice: "air", night: true }),
      t = g.practice;
    g.step(1 / hz, { strike: true, dash: true });
    assert.equal(t.done.size, 0);
    g.step(1 / hz, { rewind: true });
    for (let i = 0; i < 32 * hz && !g.result; i++) {
      const n = nextLesson(t);
      g.step(1 / hz, {
        hook: n !== 4,
        x: n === 1 ? 1 : 0,
        dash: n === 2 && !g.p.cd && g.total > t.until,
        strike: n === 3 && g.trial.ready && !g.trial.armed,
      });
    }
    assert.equal(g.result, "finished", String(hz));
    assert.equal(g.night, false);
    assert.equal(t.done.size, 5);
    assert.equal(mark(g), 0);
    assert.ok(g.p.gas < 100);
  }
  const g = new Run({ practice: "blade" });
  for (let i = 0; i < 2200 && !g.result; i++) g.step(dt, { ...huntInput(g), part: 0 });
  assert.equal(g.result, "won");
  assert.equal(g.defeated, 1);
  assert.equal(g.practice.done.size, 4);
  assert.equal(mark(g), 0);
});

test("Finish bonuses require actual consecutive airborne finishes. Damage and landings reset the chain", () => {
  const g = new Run({ assisted: true }),
    { p } = g;
  p.ground = false;
  p.flightState.turns = 1;
  trackStyle(g);
  assert.equal(g.style.points + g.score, 0);
  assert.equal(cutStyle(g, true, true).points, 300);
  assert.equal(cutStyle(g, true, true).points, 350);
  assert.equal(cutStyle(g, true, true).points, 700);
  g.emit("hurt");
  assert.equal(cutStyle(g, true, true), null);
  p.ground = true;
  trackStyle(g);
  assert.equal(g.style.air, 0);
  p.ground = false;
  p.flightState.turns++;
  trackStyle(g);
  g.time += 3;
  assert.equal(cutStyle(g, true, true), null);
});
test("An early click on a Titan line waits for a real opening, without auto-fire or an extra hit", () => {
  const cue = new Run({ start: 3, assisted: true, intro: true });
  let first = 0;
  while (!cue.p.ready && first < 180) cue.step(dt, { hook: first++ >= 16 });
  assert.ok(cue.p.ready);
  for (const [press, hits] of [
    [first - 12, 1],
    [first - 13, 1],
    [first - 25, 1],
    [null, 0],
  ]) {
    const g = new Run({ start: 3, assisted: true, intro: true });
    let blue = false;
    for (let n = 0; n < 230; n++) {
      if (n === press) assert.ok(!g.p.ready);
      g.step(dt, { hook: n >= 16, strike: n === press });
      if (g.p.ready || g.p.pass) blue = true;
    }
    assert.ok(blue);
    assert.equal(g.hits, hits);
  }
});

test("A Swarm camera pan cannot take the focus from a manual switch or choose through a live line", () => {
  const g = new Run({ mode: "swarm", assisted: true });
  const [first, second, third] = g.swarm.units;
  const at = (unit, stamp, extra) =>
    g.step(dt, { aimStamp: stamp, hover: { unit, zone: 1, reachable: true }, ...extra });
  at(second, 1);
  assert.equal(g.e, second);
  at(third, 1);
  assert.equal(g.e, second);
  at(second, 1, { cycle: 1 });
  const cycled = g.e;
  assert.notEqual(cycled, second);
  at(second, 1);
  assert.equal(g.e, cycled);
  at(first, 2, { hook: true });
  assert.equal(g.p.hooked, first);
  at(third, 3, { hook: true });
  assert.equal(g.e, first);
  assert.equal(g.p.hooked, first);
});

test("Assisted steering after a successful pass resets on a fresh directional change", () => {
  const g = new Run({ start: 3, assisted: true, intro: true });
  const { p } = g;
  for (let n = 0; n < 320 && !g.hits; n++)
    g.step(dt, { x: 1, hook: n >= 16, strike: p.ready && p.contact > 0.11 });
  assert.equal(g.hits, 1);
  assert.equal(p.aim.bank, 1);
  g.step(dt, { hook: true, x: -1 });
  assert.equal(p.aim.bank, 0);
});
