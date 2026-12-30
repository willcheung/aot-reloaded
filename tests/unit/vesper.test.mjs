import { test } from "node:test";
import assert from "node:assert/strict";
import { PerspectiveCamera } from "three";
import { cameraRig } from "../../src/render/camera.mjs";
import { sightline } from "../../src/ui/sightline.mjs";
import { roster } from "../../src/characters/blueprints.mjs";
import { wagonCall, guardHit } from "../../src/game/campaign.mjs";
import { Run } from "../../src/simulation.mjs";
import {
  alarmGate,
  flareSplit,
  mission,
  missionOptions,
  readCampaign,
  recordMission,
} from "../../src/game/campaign.mjs";
import { report } from "../../src/ui/reports.js";
import { mark } from "../../src/game/leaderboard.mjs";

const complete = readCampaign({ flight: 2410, saved: 280, complete: true, warned: true });

function sprint(scout, fps, boosts, quick = true) {
  const g = Run.play({ scout, ...missionOptions(mission(complete, 0, quick)) });
  const t = g.trial;
  for (let i = 0; i < fps * 45 && !g.result; i++) {
    g.step(1 / fps, { hook: true, z: 1, strike: t.ready && boosts.includes(t.index + 1) });
    g.take();
  }
  assert.equal(g.result, "finished");
  assert.equal(t.index, quick ? alarmGate : 20);
  assert.equal(t.splits.length, t.index);
  assert.equal(t.clock, t.splits.at(-1));
  assert.equal(mark(g), 0);
  return g;
}

test("the replay is six real crossings with an independently measured finish", () => {
  assert.equal(mission(readCampaign(null), 0, true), null);
  assert.equal(mission(complete, 1, true), null);
  for (const fps of [30, 60, 120]) {
    const loss = sprint("Mikasa", fps, []);
    const win = sprint("Mikasa", fps, [2]);
    assert.ok(flareSplit(loss).gap > 0);
    assert.ok(flareSplit(win).gap < 0);
    assert.equal(flareSplit(loss).rival, flareSplit(win).rival);
    assert.equal(flareSplit(win).rival, flareSplit(sprint("Armin", fps, [1, 2, 3, 4, 5])).rival);
    assert.equal(flareSplit(win).time, flareSplit(sprint("Mikasa", fps, [2], false)).time);
    assert.equal(!!win.trial.distress, false);
    assert.equal(win.story.warning, 0);
    assert.equal(recordMission(complete, win), complete);
    assert.equal(recordMission(complete, loss), complete);
    const partial = readCampaign({ flight: 2499, started: true });
    assert.equal(recordMission(partial, win), partial);
    assert.equal(partial.warned, false);
    assert.match(report(loss, complete).order, /Levi beat you by/);
    assert.match(report(loss, complete).reward, /ring 2/);
    assert.match(report(win, complete).order, /You beat Levi by/);
  }
});
test("the full report separates the split, course time and shield, even when nearly tied", () => {
  const flight = sprint("Mikasa", 60, [2, 6, 7, 8, 9], false);
  assert.equal(flight.story.warning, 3);
  assert.match(report(flight, complete).reward, /20 rings.*warning reached Hange/);
  const tie = {
    story: { index: 0, warning: 0 },
    trial: { splits: [1, 2, 3, 4, 5, 6], clock: 22 },
    levi: { trial: { splits: [1, 2, 3, 4, 5, 6] } },
  };
  assert.match(report(tie, complete).order, /Dead heat/);
  assert.equal(flareSplit({ ...tie, levi: null }), null);
  assert.equal(new Run({ mode: "trial" }).trial.finishAt, 20);
});

test("Hange only calls for a reachable repair and the final cut counts before departure", () => {
  for (const perfect of [false, true]) {
    const game = Run.play(missionOptions(mission(complete, 1)));
    const s = game.swarm;
    Object.assign(s, { wave: 3, count: 10, alive: 1, strength: 74, precise: 0 });
    Object.assign(game.story, { wave: 3, previous: 200, saved: 272 });
    assert.equal(wagonCall(s), "stranded");
    s.precise = 1;
    assert.equal(wagonCall(s), "oneCut");
    assert.equal(wagonCall({ ...s, strength: 66 }), "stranded");
    assert.equal(wagonCall({ ...s, precise: 2 }), "stranded");
    assert.equal(wagonCall({ ...s, strength: 67 }), "oneCut");
    assert.equal(wagonCall({ ...s, precise: 0, captain: { hp: 2 } }), "stopped");
    game.critical(perfect, 22);
    assert.equal(s.strength, perfect ? 82 : 74);
    assert.equal(game.story.saved, perfect ? 300 : 280);
    assert.equal(game.story.wagon, perfect);
    assert.equal(wagonCall(s), "");
  }
});

function armored() {
  const g = Run.play({
    forest: true,
    start: roster.findIndex((s) => s.id === "armored"),
    story: { index: 2, rescued: true },
  });
  g.escape.departed = true;
  return g;
}
test("Levi spends only the block. The player owns the knee and nape contacts in both camera layouts", () => {
  for (const [fps, aspect] of [
    [60, 16 / 9],
    [120, 0.46],
  ]) {
    const g = armored(),
      cam = new PerspectiveCamera(56, aspect, 0.065, 800),
      rig = cameraRig(cam);
    rig.reset();
    const sequence = [];
    for (let i = 0; i < fps * 10 && g.story.team !== "complete"; i++) {
      rig.update(g, false);
      sightline(g, cam);
      g.step(1 / fps, { hook: true, strike: g.p.ready && !g.e.guard, shift: !!g.e.guard });
      for (const event of g.take()) {
        if (event.type === "team") {
          assert.equal(guardHit(g, 10), false);
          assert.equal(g.partHits, 0);
        }
        if (!g.story.team || !event.data?.cut) continue;
        sequence.push(event.type);
        const { x, y, z } = event.point.clone().project(cam);
        assert.ok(Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) < 1, event.type);
        if (event.type === "arm") {
          assert.equal(g.escape.p.flightState.action.move, "strike");
          assert.equal(g.partHits, 0);
          assert.equal(g.hits, 1);
          assert.equal(event.data.cut.time, g.time);
        }
      }
    }
    assert.deepEqual(sequence, ["arm", "topple", "hit"]);
    assert.equal(g.story.team, "complete");
    assert.equal(g.partHits, 1);
    assert.equal(g.hits, 2);
  }
});

test("letting the knee window expire leaves normal combat live and gives no free hit", () => {
  const g = armored();
  for (let i = 0; i < 720 && g.story.team !== "missed"; i++) {
    g.step(1 / 60, { hook: true, strike: g.p.ready && !g.story.team, shift: !!g.e.guard });
  }
  assert.equal(g.story.team, "missed");
  assert.equal(g.hits, 1);
  assert.equal(g.topples, 0);
  assert.equal(guardHit(g, 10), false);
  for (let i = 0; i < 500 && g.hits === 1; i++) g.step(1 / 60, { hook: true, strike: g.p.ready });
  assert.ok(g.hits > 1);
});
