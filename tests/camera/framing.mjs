import { Run } from "../../src/simulation.mjs";
import assert from "node:assert/strict";
import { roster } from "../../src/characters/blueprints.mjs";
import { PerspectiveCamera } from "three";
import { cameraRig } from "../../src/render/camera.mjs";
import { V } from "../../src/shared.mjs";
import { fastestThreat, resupply } from "../../src/game/swarm.mjs";
import { releaseAt } from "../../src/game/rival.mjs";
import { sweepTime } from "../../src/game/nape.mjs";
import { approachInput, huntInput } from "../helpers/hunt-input.mjs";
import { guidedPoint } from "../../src/game/zones.mjs";
const swarm = process.argv.includes("--swarm");
const assisted = process.argv.includes("--assisted");
const unguarded = process.argv.includes("--no-dodge");
// At 45 Hz, a Jaw-first run without dodges ends with a Colossal
// knockback beside a chimney. At 30 Hz it reaches the opposite gable.
const rates = unguarded && !swarm ? [30, 45] : [30];
const views = rates.flatMap((rate) => [16 / 9, 390 / 844].map((aspect) => ({ rate, aspect })));
for (const { rate, aspect } of views) {
  let headClip = 0,
    crop = 0,
    near = 0,
    off = 0,
    total = 0,
    roof = 0,
    contacts = 0,
    peak = 0,
    failed = 0,
    minGap = 55,
    blocked = 0,
    others = 0,
    example = [];
  for (let start = 0; start < roster.length; start++)
    for (let night of [true, false])
      for (let dir of [0, -1, 1]) {
        if (rate === 45 && (roster[start].id !== "jaw" || night || dir !== 0)) continue;
        const g = new Run({
            start,
            night,
            assisted,
            mode: swarm ? "swarm" : "hunt",
            scout: !swarm && !unguarded && night ? "Levi" : "Mikasa",
          }),
          p = g.p;
        let cam = new PerspectiveCamera(60, aspect, 0.065, 800),
          rig = cameraRig(cam),
          last = cam.quaternion.clone();
        let frames = 0;
        while (!g.result && g.total < 190) {
          const cutToNextWave = !!g.swarm?.interlude;
          if (cutToNextWave) {
            // A physical brace can redirect a flank pass and cost the bell
            // another hit. Take a repair before the boss if the crew can
            // recover at least 20 points, otherwise pick Aftershock.
            const choice = g.swarm.wave === 1 ? 1 : g.swarm.strength <= 80 ? 0 : 2;
            assert.ok(resupply(g, choice));
            rig.reset();
          }
          // A second attacker can be closer to striking than the selected
          // grapple target. Use the same threat that drives the HUD warning.
          const threat = fastestThreat(g);
          const imminent =
            sweepTime(threat) <= 0.22 ||
            (threat?.hp &&
              threat.wind &&
              !threat.resolved &&
              threat.id !== "beast" &&
              releaseAt(threat) - threat.attackTime <= 0.17);
          let dodge = imminent && p.cd === 0 && !p.ready && !p.pass && p.invuln < 0.07;
          if (g.stones.some((s) => s.age > s.duration - 0.2) && !p.ready && p.cd === 0) dodge = true;
          const approach = swarm && approachInput(g, dir);
          const commands = swarm
            ? {
                ...approach,
                strike: p.ready && (p.precision || p.contact > 0.113),
                dash: (dodge || approach.dash) && !unguarded,
              }
            : // Take the double cut under time pressure after spending
              // the two extra approaches on the heavy bosses' knees.
              huntInput(g, dir, !unguarded, !unguarded && night);
          if (assisted) {
            commands.part = 0;
            // Daylight checks the longer light chain. In Nightfall,
            // use the opening on a standing boss and save gas for travel.
            if (night && commands.strike && !p.zone && !g.e.normal && p.gas >= 36 && !unguarded)
              commands.dash = commands.dashHeld = true;
          }
          g.step(1 / rate, commands);
          rig.update(g);
          let anchor = p.pos.clone().add(new V(0, 1, 0));
          let h = anchor.clone().project(cam);
          // The strike window belongs to the selected joint. A Colossal
          // nape can be several storeys above a valid knee approach.
          let e = guidedPoint(p, g.e).clone().project(cam);
          let clip = Math.abs(h.x) > 0.94 || Math.abs(h.y) > 0.94 || h.z >= 1;
          let foe = Math.abs(e.x) > 0.91 || Math.abs(e.y) > 0.9 || e.z >= 1;
          let gap = cam.position.distanceTo(anchor);
          let under = cam.position.y < g.district.surface(cam.position.x, cam.position.z);
          let turn = last.angleTo(cam.quaternion);
          if (process.argv.includes("--peaks") && !cutToNextWave && (turn > 0.43 || (p.ready && foe)))
            console.log(
              g.time.toFixed(3),
              start,
              night,
              dir,
              g.e.id,
              "turn",
              turn.toFixed(3),
              "at",
              p.pos.toArray().map(Math.round),
              "vel",
              p.vel.toArray().map(Math.round),
              "gap",
              gap.toFixed(2),
              "target",
              e.toArray().map((n) => n.toFixed(2)),
            );
          if (g.time > 0.2 && !cutToNextWave) peak = Math.max(peak, turn);
          last.copy(cam.quaternion);
          if (gap < minGap) {
            minGap = gap;
            example = [start, night, dir, g.time.toFixed(2), g.e.id, anchor.toArray().map(Math.round)];
          }
          if (clip) {
            crop++;
            if (crop < 3) console.log("pilot", dir, start, night, g.time, h.toArray(), gap, g.e.id);
          }
          if (gap < 1.5) near++;
          if (under) roof++;
          if (foe && g.e.hp > 0) headClip++;
          if (p.ready) {
            contacts++;
            if (foe) off++;
          }
          if (g.e.hp > 0) {
            let body = g.e.heart;
            let test = body.clone().sub(anchor);
            let d = cam.position.clone().sub(anchor);
            let r = test.dot(d) / d.lengthSq();
            if (r > 0.09 && r <= 1.02 && d.multiplyScalar(r).distanceTo(test) < g.e.h * 0.113) blocked++;
          }
          if (swarm)
            for (const unit of g.swarm.units)
              if (unit !== g.e && unit.hp) {
                const test = unit.heart.clone().sub(anchor);
                const d = cam.position.clone().sub(anchor);
                const r = test.dot(d) / d.lengthSq();
                if (r > 0.09 && r <= 1.02 && d.multiplyScalar(r).distanceTo(test) < unit.h * 0.113) others++;
              }
          frames++;
        }
        if (g.result !== "won") {
          if (process.argv.includes("--log"))
            console.log("route", start, night, dir, g.result, g.defeated, g.e.id, g.hits);
          failed++;
        }
        total += frames;
      }
  console.log({
    rate,
    aspect,
    total,
    failed,
    crop,
    near,
    minGap,
    headClip,
    off,
    contacts,
    roof,
    blocked,
    others,
    peak,
    example,
  });
  if (!unguarded) assert.equal(failed, 0, "a scripted flank route could not finish");
  assert.equal(crop + off + near + roof, 0, "clipping or missed strike-window framing");
  assert.ok(peak < 0.54, "sudden camera rotation");
}
