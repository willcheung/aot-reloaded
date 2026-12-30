import { test } from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import {
  alarmGate,
  currentChapter,
  availableScout,
  cleared,
  mission,
  missionOptions,
  missionEvent,
  recordMission,
  readCampaign,
} from "../../src/game/campaign.mjs";
import { mark } from "../../src/game/leaderboard.mjs";
import { resupply } from "../../src/game/swarm.mjs";
import { roster, huntOrder } from "../../src/characters/blueprints.mjs";
import { approachInput, huntInput } from "../helpers/hunt-input.mjs";
import { PerspectiveCamera } from "three";
import { cameraRig } from "../../src/render/camera.mjs";
import { sightline } from "../../src/ui/sightline.mjs";

import { hurt } from "../../src/game/scout.mjs";
import { profile, scouts, recordSuffix } from "../../src/game/scouts.mjs";
import { V } from "../../src/shared.mjs";
const fresh = readCampaign(null);
const play = (book, i, scout) => Run.play({ scout, ...missionOptions(mission(book, i)), intro: true });
test("a save cannot unlock orphaned chapters or unavailable reports", () => {
  for (const bad of [
    null,
    {},
    true,
    Infinity,
    [],
    { flight: -1 },
    { flight: "21", warned: true, saved: 300, seen: ["Both"], answered: true },
  ]) {
    assert.deepEqual(readCampaign(bad), fresh);
  }
  for (const n of [1, 2, 3, "0", -1]) assert.equal(mission(fresh, n), null);
  for (const saved of [-1, 0.1, 301, null, "300"])
    assert.equal(currentChapter(readCampaign({ flight: 2033, saved })), 1);
  const book = readCampaign({ flight: 2033, saved: 280, seen: ["unknown", "Everyone"] });
  assert.equal(book.complete, false);
  for (const id of ["Ren", "Tomas", "Both", "Everyone"]) {
    const old = readCampaign({ flight: 2033, saved: 300, seen: [id], answered: false });
    assert.equal(cleared(old), 3);
    assert.equal(old.complete, true);
    assert.equal(currentChapter(old), 2);
    assert.deepEqual(readCampaign(old), old);
  }
  assert.equal(readCampaign({ complete: true }).complete, false);
});
test("one unlock per chapter, with no duplicate Scout on the course or at the bell", () => {
  const books = [
    fresh,
    readCampaign({ flight: 1 }),
    readCampaign({ flight: 1, saved: 250 }),
    readCampaign({ flight: 1, saved: 250, complete: true }),
  ];
  for (const [i, book] of books.entries()) {
    assert.equal(cleared(book), i);
    for (const [j, scout] of scouts.entries()) {
      assert.equal(availableScout(book, scout.name), j <= i ? scout : scouts[0]);
    }
    assert.equal(availableScout(book, "Levi", 0), scouts[0]);
    assert.equal(availableScout(book, "Levi", 2), scouts[0]);
    assert.equal(availableScout(book, "Hange", 1), scouts[0]);
  }
  assert.equal(availableScout(books[3], "Levi", 1), scouts[3]);
  assert.equal(availableScout(books[2], "Hange", 2), scouts[2]);
  assert.equal(availableScout(books[3], "constructor"), scouts[0]);
  const book = { ...books[2], started: true };
  assert.equal(recordMission(book, { story: mission(book, 1), result: "won" }).started, true);
  assert.equal(recordMission(book, { story: mission(book, 1), result: "won" }).saved, 250);
});

function flight(book, boost) {
  const g = play(book, 0),
    t = g.trial;
  for (let i = 0; i < 1800 && !g.result; i++) {
    g.step(1 / 30, { hook: true, z: 1, strike: t.ready && boost(t.index) });
    assert.equal(!!t.distress, t.index >= alarmGate);
  }
  assert.equal(g.result, "finished");
  assert.equal(t.index, 20);
  assert.equal(mark(g), 0);
  return recordMission(book, g);
}
test("a real flight earns the warning after gate six and replays never remove it", () => {
  const first = flight(fresh, (i) => i < alarmGate + 2);
  assert.equal(first.warned, false);
  assert.equal(play(first, 1).swarm.shield, 0);
  const clean = flight(first, () => true);
  assert.equal(clean.warned, true);
  assert.equal(play(clean, 1).swarm.shield, 1);
  const slow = flight(clean, () => false);
  assert.deepEqual(slow, clean);
  assert.equal(new Run({ mode: "swarm" }).swarm.shield, 0);
});

test("wagons pay once at 75 and a later repair never changes the previous convoy", () => {
  const story = mission(readCampaign({ flight: 2000 }), 1);
  const swarm = { wave: 1, count: 5, alive: 5, strength: 74 };
  const g = { swarm, story };
  missionEvent(g, "spawn");
  swarm.alive = 1;
  missionEvent(g, "break");
  assert.equal(story.saved, 64);
  swarm.alive = 0;
  missionEvent(g, "break");
  assert.equal(story.saved, 80);
  Object.assign(swarm, { wave: 2, count: 7, alive: 7, strength: 100 });
  missionEvent(g, "spawn");
  assert.equal(story.previous, 80);
  Object.assign(swarm, { strength: 75, alive: 0 });
  missionEvent(g, "break");
  missionEvent(g, "break");
  assert.equal(story.saved, 180);
});

test("a failed defense or partial sortie cannot unlock a chapter", () => {
  const book = readCampaign({ flight: 2000 });
  const g = play(book, 1);
  assert.equal(recordMission(book, g), book);
  assert.equal(recordMission(book, { story: g.story, result: "lost" }), book);
  for (let i = 0; i < 1200 && !g.result; i++) g.step(0.05);
  assert.equal(g.result, "breached");
  assert.equal(recordMission(book, g), book);
  assert.equal(mark(g), 0);
});

function pilot(g) {
  const camera = new PerspectiveCamera(56, 16 / 9, 0.065, 800);
  const rig = cameraRig(camera);
  rig.reset();
  return () => {
    rig.update(g, false);
    sightline(g, camera);
    const flags = g.forest ? huntInput(g) : approachInput(g);
    const m = g.story;
    if (g.forest && !m.rescued && !g.p.zone) flags.part = 1;
    g.step(1 / 30, { ...flags, strike: g.p.ready && g.p.contact >= 0.08 });
    g.take();
  };
}
test("the 300 crossing and the rescue are attainable through actual controls", () => {
  const book = readCampaign({ flight: 2048, warned: true });
  const defense = play(book, 1);
  const step = pilot(defense);
  for (let i = 0; i < 5400 && !defense.result; i++) {
    if (defense.swarm.interlude) {
      assert.equal(resupply(defense, 0), true);
    }
    step();
  }
  assert.equal(defense.result, "won");
  assert.equal(defense.defeated, 22);
  assert.equal(defense.story.saved, 300);
  const crossing = recordMission(book, defense);
  assert.equal(crossing.held, true);
  for (const name of ["Mikasa", "Armin", "Hange"]) {
    const g = play(crossing, 2, name);
    assert.deepEqual(
      g.targets.map((i) => roster[i].id),
      ["attack", "female", "armored"],
    );
    const advance = pilot(g);
    for (let i = 0; i < 5400 && !g.result; i++) advance();
    assert.equal(g.defeated, 3, name);
    assert.equal(g.result, "won");
    assert.equal(g.story.rescued, true, name);
    assert.equal(recordMission(crossing, g).complete, true);
    assert.equal(mark(g), 0);
  }
  assert.equal(new Run({ mode: "hunt", forest: true }).targets, huntOrder);
});

test("Levi takes a real line out of the clearing within the gameplay camera", () => {
  const book = readCampaign({ flight: 2050, saved: 200 });
  for (const aspect of [16 / 9, 0.46]) {
    const g = play(book, 2);
    const camera = new PerspectiveCamera(56, aspect, 0.065, 800);
    const rig = cameraRig(camera);
    rig.reset();
    let visible = 0,
      latched = false,
      released = false;
    for (let i = 0; i < 3600 && !g.result && !g.escape.departed; i++) {
      rig.update(g, false);
      sightline(g, camera);
      const keys = huntInput(g);
      if (!g.next && !g.story.rescued && !g.p.zone) keys.part = 1;
      g.step(1 / 60, { ...keys, strike: g.p.ready && g.p.contact >= 0.08 });
      g.take();
      const { p } = g.escape;
      if (!g.story.rescued) {
        assert.ok(p.ground && !p.cable);
        continue;
      }
      if (p.pin?.tree && p.pin.line.load > 0) latched = true;
      if (latched && !p.pin && p.pos.y > 10) released = true;
      if (p.pos.y < 2) continue;
      const belt = p.pos.clone();
      belt.y += 1;
      if (camera.position.distanceTo(belt) >= 25) continue;
      belt.project(camera);
      if (Math.abs(belt.x) < 0.92 && Math.abs(belt.y) < 0.9 && belt.z < 1) visible++;
    }
    assert.ok(latched && released && g.escape.departed);
    assert.ok(visible >= 6, "Levi at " + aspect);
  }
});

test("Levi waits for launch, races on his own reels and breaks left without changing the player's flight", () => {
  let finish;
  for (const fps of [30, 60, 120]) {
    const g = play(fresh, 0),
      peer = g.levi,
      arcade = Run.play({ mode: "trial" });
    assert.equal(arcade.levi, undefined);
    const start = peer.p.pos.clone();
    const dt = 1 / fps;
    let turned = false;
    for (let i = 0; i < 9 * fps; i++) {
      const input = i < fps ? {} : { hook: true, z: 1, strike: fps === 60 && g.trial.ready };
      g.step(dt, input);
      arcade.step(dt, input);
      if (i < fps) {
        assert.equal(peer.total, 0);
        assert.ok(peer.p.pos.equals(start));
      }
      if (peer.trial.index === alarmGate && peer.p.roof[0] && !peer.p.roof[1]) turned = true;
      assert.ok(g.p.pos.equals(arcade.p.pos));
      assert.equal(g.p.gas, arcade.p.gas);
      g.take();
      arcade.take();
    }
    assert.equal(turned, true);
    assert.ok(peer.departed);
    assert.equal(peer.trial.slings, 2);
    assert.deepEqual(g.trial.splits, arcade.trial.splits);
    const split = peer.trial.splits[alarmGate - 1];
    assert.ok(split > 6 && split < 7);
    assert.equal(split, (finish ??= split));
    assert.equal(g.trial.splits[alarmGate - 1] < split, fps === 60);
  }
});

test("direct kills and topples release Levi. He absorbs just one actual hit", () => {
  for (const trigger of ["topple", "break"]) {
    const game = play(readCampaign({ flight: 2400, saved: 240 }), 2);
    const p = game.p,
      kick = new V(0, 1, 0);
    game.emit("daze");
    assert.equal(game.story.rescued, false);
    game.emit(trigger);
    assert.equal(game.story.rescued, true);
    p.invuln = 0.5;
    hurt(game, 20, kick);
    assert.equal(game.story.returned, false);
    p.invuln = 0;
    const original = game.escape;
    hurt(game, 25, kick);
    assert.equal(p.health, 100);
    assert.equal(game.story.returned, true);
    assert.notEqual(game.escape, original);
    assert.ok(game.escape.p.pos.distanceTo(p.pos) < 3);
    assert.deepEqual(
      game
        .take()
        .filter((k) => k.type === "lifeline")
        .map((k) => [k.number, k.id]),
      [[25, "Levi"]],
    );
    p.invuln = 0;
    hurt(game, 25, kick);
    assert.equal(p.health, 75);
    assert.ok(!game.take().some((k) => k.type === "lifeline"));
  }
});

test("Levi's block sweeps across the player once, even on a slow display", () => {
  for (const fps of [30, 60, 120]) {
    const g = play(readCampaign({ flight: 2000, saved: 270 }), 2);
    g.emit("topple");
    g.p.invuln = 0;
    hurt(g, 35, new V(0, 1, 0));
    const partner = g.escape.p;
    const side = new V(Math.cos(g.p.view), 0, Math.sin(g.p.view));
    assert.ok(partner.pos.clone().sub(g.p.pos).dot(side) < 0);
    let sparks = 0;
    for (let i = 0; i < fps; i++) {
      g.step(1 / fps, {});
      for (const event of g.take())
        if (event.type === "rescueCut") {
          sparks++;
          assert.equal(partner.flightState.action?.move, "strike");
          assert.equal(partner.flightState.action?.flying, true);
          assert.ok(i / fps > 0.25 && i / fps < 0.7);
          assert.ok(partner.pos.clone().sub(g.p.pos).dot(side) > 0);
        }
    }
    assert.equal(sparks, 1);
    assert.equal(g.hits, 0);
    assert.equal(g.p.health, 100);
  }
});

test("only Mikasa earns the Quick Strike bonus for an early blue cut", () => {
  for (const { name } of scouts) {
    const g = Run.play({ scout: name, start: 1, intro: true });
    for (let i = 0; i < 280 && !g.hits; i++) g.step(1 / 60, { hook: i >= 16, strike: g.p.ready });
    assert.equal(g.take().find((e) => e.type === "hit")?.data.quick, name === "Mikasa" ? 100 : 0, name);
  }
});

test("the four kits differ in travel and dodge recovery, with personal records isolated", () => {
  const times = [],
    dashes = [];
  for (const { name } of scouts) {
    const game = new Run({ mode: "trial", scout: name });
    for (let n = 0; n < 1300 && !game.result; n++) game.step(1 / 30, { z: 1, hook: true });
    assert.equal(game.result, "finished", name);
    times.push(game.trial.clock);
    assert.equal(mark(game) > 0, name === "Mikasa");
    const battle = new Run({ scout: name });
    battle.step(1 / 120, { dash: true });
    dashes.push(battle.p.cd);
    assert.equal(new Run({ scout: name, mode: "clash", rival: 3 }).p.scout.name, "Mikasa");
    assert.equal(new Run({ scout: name, practice: "air" }).p.scout.name, "Mikasa");
  }
  assert.ok(times[1] < times[3] && times[3] < times[0] && times[0] < times[2], times.join());
  assert.ok(dashes[3] < dashes[2] && dashes[2] < dashes[1] && dashes[1] < dashes[0]);
  assert.equal(new Set(scouts.map(recordSuffix)).size, 4);
  assert.equal(recordSuffix(profile("Mikasa")), "");
});

test("each signature requires real move contact or completion", () => {
  const move = (scout, skill, guarded = false) => {
    const g = new Run({ scout });
    g.p.gas = 70;
    if (guarded) {
      const contact = g.critical.bind(g);
      g.critical = (...args) => {
        g.critical = contact;
        return false;
      };
    }
    let started = false;
    const events = [];
    for (let i = 0; i < 750; i++) {
      g.step(1 / 120, { skill: i ? 0 : skill });
      events.push(...g.take());
      if (g.p.pass) started = true;
      if (started && !g.p.pass) break;
    }
    assert.ok(started && !g.p.pass, scout + " " + skill);
    return { g, events };
  };
  const vault = move("Armin", 1);
  assert.equal(vault.events.find((e) => e.type === "slipstream").number, 12);
  assert.ok(vault.g.p.gas > 80);
  assert.equal(move("Hange", 3).events.find((e) => e.type === "gust").number, 42);
  assert.equal(move("Mikasa", 4).events.find((e) => e.type === "hit").data.quick, 100);
  const cut = move("Levi", 2);
  assert.equal(cut.g.hits, 2);
  assert.equal(cut.g.e.hp, 0);
  assert.equal(cut.events.find((e) => e.type === "break").data.damage, 2);
  assert.equal(move("Levi", 2, true).g.e.hp, 2, "no multiplier on an unpaired return");
});
