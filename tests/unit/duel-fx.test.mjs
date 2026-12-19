import { test } from "node:test";
import assert from "node:assert/strict";
import { traceBlow, strikeSpray } from "../../src/render/duel-fx.mjs";
import { strikeSegment } from "../../src/game/strike-contact.mjs";
import { Run } from "../../src/simulation.mjs";
import { V, random } from "../../src/shared.mjs";

test("Every light attack trails its striking limb and clears on recovery or reduced motion", () => {
  for (let start = 0; start < 7; start++) {
    const g = new Run({ mode: "clash", start, rival: start === 2 ? 6 : 2 });
    const a = g.you;
    g.e.timeout = 40;
    for (let i = 0; i < 210; i++) g.step(1 / 120, { z: 1, strike: i === 187 });
    const base = new V(),
      tip = new V();
    let sample;
    const draw = (p, q, t, w) => {
      sample = p && { p: p.clone(), q: q.clone(), t, w };
    };
    for (const kick of [true, false])
      for (const link of [1, 2, 3]) {
        a.link = link;
        a.pose.kick = kick;
        a.light = 0.384;
        strikeSegment(a, base, tip);
        traceBlow(draw, a, g.time, false);
        assert.ok(sample.w > 0.28 && sample.t === g.time);
        if (!kick && a.id === "war" && link !== 2) {
          const len = tip.distanceTo(base);
          for (const p of [sample.p, sample.q])
            assert.ok(Math.abs(p.distanceTo(base) + p.distanceTo(tip) - len) < 1e-6);
        } else assert.deepEqual(sample.p, tip);
        traceBlow(draw, a, g.time, true);
        assert.equal(sample, null);
        a.light = 0.85;
        traceBlow(draw, a, g.time, false);
        assert.equal(sample, null);
      }
  }
});

test("A guarded jab and the cross through it emit separate, directional contact cues", () => {
  const g = new Run({ mode: "clash", start: 0, rival: 1 });
  const log = [];
  for (let i = 0; i < 251; i++) {
    g.step(1 / 120, { z: 1, strike: i === 110 || i === 190 });
    for (const k of g.take()) if (k.type === "swing" || k.data?.impact) log.push(k);
  }
  assert.deepEqual(
    log.map((k) => k.type),
    ["swing", "block", "swing", "hit"],
  );
  const parts = (k) => {
    const pieces = [];
    strikeSpray(pieces, random(812), k.time, k.point, k.data.impact);
    assert.ok(k.point.y > 0 && pieces.every((p) => p.loc.equals(k.point) && p.life > 0 && p.v.length() > 0));
    return pieces;
  };
  const blocked = parts(log[1]),
    full = parts(log[3]);
  assert.ok(log[1].time - log[0].time > 0.12 && log[3].time - log[2].time > 0.12);
  assert.ok(blocked.every((p) => p.cold) && full.every((p) => !p.cold));
  assert.ok(blocked[0].w < full[0].w);
  const impact = log[3].data.impact;
  assert.ok(full.every((p) => p.v.dot(impact.direction) > 0));
  const hard = [];
  for (let i = 0; i < 25; i++) strikeSpray(hard, random(i), 0, log[3].point, { ...impact, hard: true });
  assert.ok(hard.length <= 490 && hard.some((p) => p.kind === "rock"));
  assert.ok(hard.filter((p) => p.kind === "spark").every((p) => p.v.dot(impact.direction) < 0));
});
