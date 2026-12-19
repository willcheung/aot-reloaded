import { test } from "node:test";
import assert from "node:assert/strict";
import { animateHead } from "../../src/animation/scout-detail.mjs";
import { V, pi } from "../../src/shared.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { scoutPose } from "../../src/animation/motion.mjs";
import { scoutStudy } from "../../src/animation/scout-study.mjs";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { suit } from "../../src/characters/costume.js";

function rider() {
  const m = rig("rider");
  m.root.add(m.bones.hips);
  m.root.scale.setScalar(m.profile.height / 1.8);
  suit(m);
  return m;
}
function draw(model, game) {
  const { p, time } = game;
  model.root.rotation.set(0, pi - p.yaw, 0);
  model.root.position.copy(p.pos);
  scoutPose(model, time, pilotMotion(p));
  model.root.updateMatrixWorld(true);
  const neck = model.bones.neck;
  return model.silk.paths.map((path) =>
    neck.localToWorld(path.at(-1).p.clone()).sub(neck.getWorldPosition(new V())),
  );
}

test("loose scarf ends hang below the shoulder at rest and load progressively on takeoff", () => {
  const m = rider(),
    stage = { demo: 5, clock: 0 };
  const tails = draw(m, scoutStudy(stage));
  assert.ok(tails[0].y < -0.59 && tails[1].y < -0.47);
  for (let i = 1; i <= 84; i++) {
    stage.clock = i / 120;
    draw(m, scoutStudy(stage));
    for (const [s, path] of m.silk.paths.entries()) {
      const spacing = (s ? 0.745 : 1.045) / (path.length - 1);
      for (let j = 1; j < path.length; j++)
        assert.ok(Math.abs(path[j].p.distanceTo(path[j - 1].p) - spacing) < 1e-6);
    }
  }
  assert.ok(m.silk.weight > 0.95);
});
test("headwind lifts the same strands on every heading", () => {
  const m = rig("rider", 0, true);
  m.root.add(m.bones.hips);
  suit(m);
  const up = new V(0, 1, 0);
  const g = scoutStudy({ demo: 5, clock: 0.72 });
  const f = g.p.flightState;
  const at = (heading) => {
    m.root.rotation.set(0, heading, 0);
    const rotate = (v) => v.clone().applyAxisAngle(up, heading);
    const wind = [new V(0, 2, 36), new V(0, 2, 34), new V(0, 1, 29)].map(rotate);
    const locks = { ...f.locks, air: { value: rotate(new V(0, 0.12, 1)) } };
    animateHead(m, g.time, { ...f, wind, locks });
    return ["nape1", "ear-1", "cheek1", "temple-1"].map((name) => m.bones[name].quaternion.clone());
  };
  const reference = at(0);
  for (const heading of [-pi / 2, pi, pi / 3]) {
    at(heading).forEach((q, i) => assert.ok(q.angleTo(reference[i]) < 1e-6));
  }
});

test("neither end switches sides of the head in one tick when the pilot reverses", () => {
  const m = rider();
  for (const [demo, start, end] of [
    [0, 160, 212],
    [2, 46, 142],
    [3, 77, 119],
    [6, 148, 205],
  ]) {
    const stage = { demo };
    let last;
    for (let i = start; i < end; i++) {
      stage.clock = i / 120;
      const tails = draw(m, scoutStudy(stage));
      if (last)
        for (const [s, tip] of tails.entries()) {
          assert.ok(tip.distanceTo(last[s]) < 0.265, "scarf popped in demo " + demo + " tick " + i);
        }
      last = tails;
    }
    const expected = draw(rider(), scoutStudy({ demo, clock: stage.clock }));
    last.forEach((tip, j) => assert.ok(tip.distanceTo(expected[j]) < 1e-6));
  }
});
