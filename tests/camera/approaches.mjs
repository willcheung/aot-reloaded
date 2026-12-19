import { approachInput } from "../helpers/hunt-input.mjs";
import { braced } from "../../src/game/vulnerability.mjs";
// A scout can call a special at launch, in transit, or right at the neck.
// Vary both sides of the orbit as well as the timing of the input.
import assert from "node:assert/strict";
import { PerspectiveCamera } from "three";
import { Run } from "../../src/simulation.mjs";
import { cameraRig } from "../../src/render/camera.mjs";
import { moves } from "../../src/game/skills.mjs";
import { roster } from "../../src/characters/blueprints.mjs";
import { fastestThreat, resupply, quota } from "../../src/game/swarm.mjs";
import { releaseAt } from "../../src/game/rival.mjs";
import { sweepTime } from "../../src/game/nape.mjs";
import { V } from "../../src/shared.mjs";

const starts = roster.map((_, start) => ({ mode: "hunt", start })).concat({ mode: "swarm", start: 0 });
const totals = moves.map(() => 0);
let transfers = 0;
for (const opener of starts)
  for (const night of [false, true])
    for (const x of [-1, 1]) {
      for (const press of [0, 59, 113, 177, 215])
        for (const [i, move] of moves.entries()) {
          const g = new Run({ ...opener, night }),
            p = g.p;
          let ready = false,
            relay = 0;
          for (let tick = 0; tick < 800; tick++) {
            g.step(1 / 120, { skill: tick === press ? i + 1 : 0, hook: tick < press, x });
            for (const event of g.take()) {
              if (event.type === "crest" && p.ready) ready = true;
              if (event.type === "relay") relay++;
              assert.notEqual(event.type, "missedMove");
            }
            assert.ok(p.gas >= 0 && p.gas <= 100);
            if (tick > press + 1 && !p.queue && !p.pass && !p.relay) break;
          }
          const note = [move.id, opener.mode, opener.start, night, x, press].join(" ");
          assert.ok(!p.pass && !p.queue && !p.relay, note);
          if (move.id === "vault") assert.ok(ready && !g.hits, note);
          else assert.ok(g.hits >= 1 && g.hits <= (move.id === "cyclone" ? 1 : 2), note);
          assert.ok(!relay || (move.id === "crosscut" && g.swarm && relay === 1 && g.hits === 2), note);
          totals[i]++;
          transfers += relay;
        }
    }
assert.ok(transfers > 0);
console.log("Approaches", totals, "successful second targets", transfers);

for (const aspect of [16 / 9, 390 / 844]) {
  let frames = 0,
    tightest = Infinity;
  for (const [i, move] of moves.entries())
    for (const opener of starts) {
      const g = new Run(opener),
        cam = new PerspectiveCamera(60, aspect, 0.065, 800),
        lens = cameraRig(cam);
      for (let j = 0; j < 140; j++) {
        const old = cam.quaternion.clone(),
          last = g.p.pos.clone();
        g.step(1 / 30, { skill: j ? 0 : i + 1 });
        lens.update(g);
        const p = g.p,
          eye = cam.position,
          center = p.pos.clone().add(new V(0, 1, 0));
        const target = g.e.nape.clone().project(cam),
          pilot = center.clone().project(cam);
        const note = [move.id, opener.mode, opener.start, j, aspect].join(" ");
        assert.ok(Math.abs(pilot.x) < 0.93 && Math.abs(pilot.y) < 0.93 && pilot.z < 1, note);
        if (p.ready || (g.e.hp && p.pass))
          assert.ok(Math.abs(target.x) < 0.91 && Math.abs(target.y) < 0.91 && target.z < 1, note);
        const ray = eye.clone().sub(center),
          body = g.e.heart.clone().sub(center);
        const k = body.dot(ray) / ray.lengthSq();
        assert.ok(k <= 0 || k >= 1 || body.distanceTo(ray.multiplyScalar(k)) >= g.e.h * 0.125, note);
        assert.ok(eye.y >= g.district.surface(eye.x, eye.z), note);
        assert.ok(last.distanceTo(p.pos) < 2.05, note);
        if (j) assert.ok(old.angleTo(cam.quaternion) < 0.5, note);
        tightest = Math.min(tightest, center.distanceTo(eye));
        frames++;
      }
    }
  assert.ok(tightest > 2);
  console.log("Scout move camera", aspect, frames, "frames, closest distance", tightest.toFixed(2));
}

// Repeat whole campaigns. This exercises cooldowns and transfers across
// target changes, fallback strikes while recharging, and both supply stops.
for (const mode of ["hunt", "swarm"])
  for (const night of [false, true]) {
    const uses = moves.map(() => 0);
    let relays = 0;
    const options = mode === "swarm" ? [2, 3, 1] : [1, 2, 3];
    for (const [start, boss] of roster.entries()) {
      const g = new Run({ mode, start, night }),
        p = g.p;
      while (!g.result && g.total < 180) {
        if (g.swarm?.interlude) assert.ok(resupply(g, g.swarm.wave === 1 ? 1 : 2));
        let skill = 0;
        if (
          g.e.hp &&
          !p.queue &&
          !p.pass &&
          !p.relay &&
          !p.dash &&
          !p.stun &&
          !g.next &&
          !p.grip &&
          !p.reload &&
          p.gas >= 39
        ) {
          for (const key of options) {
            if (!p.cooldowns[key - 1] && !(key === 1 && p.ready) && (key !== 3 || p.gas >= 46)) {
              skill = key;
              break;
            }
          }
        }
        if (p.pass?.move === "vault" && p.pass.progress > 0.6 && !p.cooldowns[1] && p.gas > 23) skill = 2;
        const foe = fastestThreat(g);
        const danger = Math.min(
          sweepTime(foe),
          g.stones.length
            ? g.stones[0].duration - g.stones[0].age
            : foe?.wind && !foe.resolved
              ? releaseAt(foe) - foe.attackTime
              : Infinity,
        );
        const dash = !p.pass && !p.ready && danger > 0 && danger < 0.26 && !p.cd && !p.invuln;
        // The numbered attacks aim at the nape. A sealed stance calls
        // for a leg selection and a manual blade pass first.
        const sealed = braced(g.e);
        if (dash || sealed) skill = 0;
        const strike = !skill && p.ready && !p.pass && !p.relay && !p.queue && p.contact > 0.1;
        g.step(1 / 30, { ...approachInput(g), part: sealed && !p.zone ? 1 : 0, skill, dash, strike });
        for (const event of g.take()) {
          if (event.type === "skill") uses[event.number]++;
          if (event.type === "relay") relays++;
        }
      }
      assert.equal(g.result, "won", [mode, boss.id, night].join(" "));
      assert.equal(g.defeated, g.swarm ? quota : roster.length);
    }
    assert.ok(uses.every((n) => n > 0));
    if (mode === "swarm") assert.ok(relays > 0);
    console.log(mode, night ? "night" : "day", roster.length, "victories, moves", uses, "transfers", relays);
  }
