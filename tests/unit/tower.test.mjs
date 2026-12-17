import { test } from "node:test";
import assert from "node:assert/strict";
import { V } from "../../src/shared.mjs";
import { District, towers, floorLevels } from "../../src/world/ward.mjs";
import { Fractures, fracturePlan, pieceLimit } from "../../src/world/fracture.mjs";
import { towerParts } from "../../src/world/tower.mjs";
import { fallStudy } from "../../src/animation/fall-study.mjs";

test("A tower sheds only the courses it loses, once each. A low load breaks more masonry", () => {
  const t = towers[0],
    normal = new V(1, 0, 0);
  const top = new V(t.x + t.w / 2, t.h, t.z);
  const bottom = top.clone().setY(3);
  const d = new District();
  assert.equal(d.hit(t, top, normal, 1), 0);
  assert.equal(d.hit(t, top, normal, 4), 1);
  assert.equal(d.surface(t.x, t.z, 0), t.h + t.rise);
  assert.equal(d.hit(t, top, normal, 16), 2);
  assert.equal(d.surface(t.x, t.z, 0), t.h);
  const expected = [],
    actual = [];
  towerParts(t, (tier, kind) => {
    if (tier > 0) expected.push(kind);
  });
  function collect(previous) {
    fracturePlan(t, d.block(t), previous, (p) => actual.push(p.kind));
  }
  collect(4);
  assert.ok(actual.includes("pinnacle") && !actual.includes("bell"));
  d.hit(t, top, normal, 40);
  assert.equal(d.block(t).course, 2);
  collect(3);
  d.hit(t, bottom, normal, 6);
  assert.equal(d.block(t).course, 1);
  collect(2);
  d.hit(t, bottom, normal, 130);
  assert.equal(d.block(t).course, 0);
  collect(1);
  assert.deepEqual(actual.sort(), expected.sort());
  assert.equal(actual.filter((k) => k === "bell").length, 1);
  assert.equal(d.surface(t.x, t.z, 0), t.h * floorLevels[0]);
  assert.equal(new District().surface(t.x, t.z, 0), t.h + t.rise);
});

test("The same fall releases a single bronze bell. A heavier body takes down the shaft as well", () => {
  for (const [index, courses] of [
    [0, [3, 2]],
    [5, [3, 2, 1, 0]],
  ]) {
    const stage = { index, site: 1, actor: null, revision: 0, clock: 0 };
    const g = fallStudy(stage),
      field = new Fractures(),
      d = g.district,
      t = g.tower;
    const lost = [],
      hits = [];
    let prev = 4,
      bell,
      sounds = 0,
      last = t.h + t.rise;
    for (let frame = 1; frame <= 330; frame++) {
      stage.clock = frame / 60;
      fallStudy(stage);
      const section = d.block(t);
      for (const event of g.events) if (event.data?.bell && event.data.home === t) sounds++;
      const y = d.surface(t.x, t.z, 0);
      assert.ok(y <= last + 1e-6 && y >= t.h * floorLevels[0] - 1e-6);
      last = y;
      if (section.stage >= 2 && section.course < prev) {
        field.split(d, t, section, prev);
        prev = section.course;
        lost.push(prev);
        const chimes = field.pieces.filter((p) => p.kind === "bell");
        assert.equal(chimes.length, prev <= 2 ? 1 : 0);
        bell ||= chimes[0];
      }
      field.advance(1 / 60, g.falls, (_, kind, speed) => {
        if (kind === "bell") hits.push(speed);
      });
      assert.ok(field.pieces.length <= pieceLimit);
      assert.ok(field.pieces.every((p) => Number.isFinite(p.body.position.lengthSquared())));
    }
    assert.deepEqual(lost, courses);
    assert.equal(sounds, 1);
    assert.equal(hits.length, 1);
    assert.ok(hits[0] > 5 && bell.body.position.y < bell.position.y - 3);
    assert.equal(d.collapsing.has(t), false);
    for (let i = 0; i < 150; i++) field.advance(1 / 30, []);
    assert.equal(field.pieces.length, 1);
    assert.ok(field.pieces[0] === bell && bell.body.position.y > 0);
    stage.clock = 0;
    const fresh = fallStudy(stage);
    assert.equal(fresh.district.changed.size, 0);
    assert.equal(fresh.district.surface(t.x, t.z, 0), t.h + t.rise);
  }
});
