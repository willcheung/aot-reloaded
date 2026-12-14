import { Run } from "../../src/simulation.mjs";
import assert from "node:assert/strict";
import { roster } from "../../src/characters/blueprints.mjs";
import { cameraRig } from "../../src/render/camera.mjs";
import { PerspectiveCamera } from "three";
import { horizontal } from "../../src/characters/giant.mjs";
for (let aspect of [16 / 9, 390 / 844]) {
  const sample = [0, 0, 0],
    clip = [0, 0, 0],
    finish = { frames: 0, crop: 0, miss: 0, max: 0, example: null },
    worst = [0, 0, 0],
    bodyTouch = [0, 0, 0],
    example = [];
  for (let start = 0; start < roster.length; start++)
    for (let rival = 0; rival < roster.length; rival++) {
      if (start === rival) continue;
      let g = new Run({ mode: "clash", start, rival }),
        c = new PerspectiveCamera(60, aspect, 0.065, 800),
        r = cameraRig(c);
      for (let i = 0; i < 900 && !g.result; i++) {
        const a = g.you,
          b = g.e,
          d = horizontal(a.pos, b.pos);
        g.step(1 / 30, {
          z: 1,
          x: 0.39 * Math.sin(i * 0.055),
          hook: a.special === 0 && d < 17,
          strike: i % 12 === 0,
          dash: b.wind === 1 && !b.resolved && b.smash > 0.22 && a.special > 0,
        });
        r.update(g);
        for (const body of g.falls) {
          finish.frames++;
          for (const node of [body.head, body.chest, body.hip]) {
            const v = node.p.clone().project(c),
              edge = Math.max(Math.abs(v.x), Math.abs(v.y));
            if (edge > finish.max) {
              finish.max = edge;
              finish.example = [a.id, b.id, body.e.id, node.name, v.x.toFixed(2), v.y.toFixed(2)];
            }
            if (edge > 0.97 || v.z > 1 || v.z < 0) finish.crop++;
          }
          if (g.result && !body.landedAt && !body.still) finish.miss++;
        }
        for (let fighter of [a, b]) {
          if (fighter.hp <= 0) continue;
          for (let [index, v] of [fighter.face, fighter.heart, fighter.pos].entries()) {
            let pt = v.clone().project(c);
            sample[index]++;
            if (Math.abs(pt.x) > 0.96 || Math.abs(pt.y) > 0.94 || pt.z < 0 || pt.z > 1) clip[index]++;
            if (Math.abs(pt.x) > 0.9 || Math.abs(pt.y) > 0.86) bodyTouch[index]++;
            let q = Math.max(Math.abs(pt.x), Math.abs(pt.y));
            if (q > worst[index]) {
              worst[index] = q;
              example[index] = [a.id, b.id, fighter.id, g.time.toFixed(2), pt.x.toFixed(2), pt.y.toFixed(2)];
            }
          }
        }
      }
    }
  console.log({ aspect, sample, clip, bodyTouch, example, finish });
  assert.ok(finish.frames > 0 && !finish.crop && !finish.miss, "the finish follows the fall through contact");
  assert.deepEqual(clip, [0, 0, 0], "a standing combatant left the frame");
}
