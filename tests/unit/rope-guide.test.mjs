import { test } from "node:test";
import assert from "node:assert/strict";
import { District, blocks, towers } from "../../src/world/ward.mjs";
import { Woodland } from "../../src/world/woodland.mjs";
import { routeCable } from "../../src/world/rope-guide.mjs";
import { obstruction } from "../../src/world/anchors.mjs";
import { cablePoint, guideFraction, rigLine } from "../../src/game/cables.mjs";
import { attachPin, reelPin, settleLines } from "../../src/game/swing.mjs";
import { Run } from "../../src/simulation.mjs";
import { V } from "../../src/shared.mjs";

const hip = new V(0, 0.91, 0);
function check(district, from, tip, obstacle) {
  const p = { pos: from.clone().sub(hip), yaw: 0 };
  const a = rigLine(p, tip, 1);
  const { line } = a;
  line.age = 0.16;
  assert.equal(obstruction(district, from, a), obstacle);
  assert.ok(routeCable(district, from, a));
  const at = line.guide;
  assert.equal(line.support, obstacle);
  assert.ok(!obstruction(district, from, at, 0.01) && !obstruction(district, at, a, 0.12));
  assert.ok(line.range > from.distanceTo(a));
  assert.ok(line.axis.distanceTo(at.clone().sub(from).normalize()) < 1e-6);
  const f = guideFraction(from, at, tip);
  for (const [u, v] of [
    [0, from],
    [f, at],
    [1, tip],
  ]) {
    const point = cablePoint(new V(), from, a, p, u, 1.57, 1);
    assert.ok(point.distanceTo(v) < 1e-6);
  }
  return a;
}

test("A hook rides over the lip, slides sideways and clears the edge as the scout climbs", () => {
  const district = new District();
  const b = blocks.find((b) => b.platform);
  const from = new V(b.x + b.w * 0.5 + 3, b.h - 2, b.z);
  const a = check(district, from, new V(b.x, b.h, b.z), b);
  const first = a.line.guide.clone();
  assert.ok(first.x > b.x + b.w * 0.5 && first.y > b.h);
  from.z += 0.75;
  assert.ok(routeCable(district, from, a));
  assert.ok(a.line.guide.z > first.z);
  from.y += 4;
  assert.ok(routeCable(district, from, a));
  assert.equal(a.line.guide, null);
  assert.equal(a.line.range, from.distanceTo(a));
});

test("A round trunk has two tangent lines, without imaginary box corners", () => {
  const district = new Woodland();
  const tree = { ...district.trunks[0], x: 0, z: 0, radius: 2, w: 4, d: 4 };
  district.trunks = [tree];
  const from = new V(-8, 14, 1);
  const a = check(district, from, new V(8, 9, 1), tree);
  const at = a.line.guide;
  assert.ok(Math.abs(at.x) < 1e-6 && at.z > 2 && at.z < 2.1 && Math.abs(at.y - 11.5) < 1e-6);
  district.trunks.push({ ...tree, x: 4, z: 1.5 });
  assert.equal(routeCable(district, from, a), false);
  const knots = rigLine({ pos: new V(-2.18, 5, 0), yaw: 0 }, new V(2.18, 6, 0), 1);
  assert.equal(routeCable(district, new V(-2.18, 6, 0), knots), false);
});

test("The pin releases when a strike removes the masonry holding it", () => {
  const g = new Run(),
    { district, p } = g,
    b = towers[0];
  const tip = new V(b.x, b.h + b.rise, b.z);
  tip.building = b;
  p.pos.set(b.x + 9, b.h + 2, b.z);
  attachPin(g, tip, false);
  p.pin.line.age = 0.2;
  settleLines(g);
  assert.equal(p.pin, tip);
  district.hit(b, tip, new V(1, 0, 0), 500);
  const before = p.vel.clone();
  reelPin(g, p, { z: 1 }, 1 / 120, new V());
  assert.equal(p.pin, null);
  assert.equal(p.cable, "");
  assert.ok(p.vel.equals(before));
});

test("The two loaded lines are clear after the pilot moves over a ridge", () => {
  const g = new Run(),
    { p, district } = g;
  p.free = true;
  let bent = 0,
    loaded = 0;
  for (let tick = 0; tick < 204; tick++) {
    g.step(1 / 120, {
      jump: tick === 13,
      left: tick >= 25 && tick < 145,
      right: tick >= 25 && tick < 185,
      z: 1,
    });
    for (const a of p.roof) {
      if (!a || a.line.age < a.line.flight) continue;
      const from = p.pos.clone().add(hip),
        at = a.line.guide;
      if (at) {
        bent++;
        assert.ok(!obstruction(district, from, at, 0.012));
      }
      assert.ok(!obstruction(district, at ?? from, a, 0.12));
      loaded++;
    }
  }
  assert.ok(loaded > 100 && bent > 0);
});
