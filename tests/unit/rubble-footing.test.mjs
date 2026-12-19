import assert from "node:assert/strict";
import { test } from "node:test";
import { V } from "../../src/shared.mjs";
import { Run } from "../../src/simulation.mjs";
import { advanceGiant, buildGiant, giant, poseGiant } from "../../src/characters/giant.mjs";
import { roster } from "../../src/characters/blueprints.mjs";
import { streetTitans } from "../../src/characters/swarm-cast.mjs";
import { pawFloor } from "../../src/characters/claw-shape.mjs";
import { ballDistance } from "../../src/characters/foot-shape.mjs";
import { blocks } from "../../src/world/ward.mjs";

const dt = 1 / 120;
const home = blocks.find((b) => b.x > 13 && b.x < 14 && b.z > 12 && b.z < 13);
const edge = home.x - home.w * 0.5;
function collapse(g) {
  g.district.hit(home, new V(edge, 2, home.z), new V(-1, 0, 0), 700, 24);
}

function walk(x, broken) {
  const g = new Run({ start: 6 });
  if (broken) {
    collapse(g);
    for (let i = 0; i < 280 && g.district.collapsing.size; i++) g.district.settle(dt, g);
    assert.ok(g.district.rubble.size);
  }
  g.e.pos.set(x, 0, 5);
  g.e.yaw = 0;
  poseGiant(g.e, 0);
  g.p.pos.set(x, 0, 48);
  g.p.floor = g.p.surface = 0;
  return g;
}

function sole(e, side = 1, forward = 0) {
  const foot = e.model.sides[side].foot;
  return new V(0, -foot.userData.ref.y, forward).applyMatrix4(foot.matrixWorld);
}

test("Colossal plants one heel on the rubble ridge and rolls the toes up the broken foundation", () => {
  for (const x of [4.2, 4.8]) {
    const g = walk(x, true);
    const { e, district } = g;
    let first,
      frames = 0;
    const contact = {};
    for (let i = 0; i < 670; i++) {
      g.step(dt);
      if (!e.pose.steps.foot1.planted) continue;
      const heel = sole(e);
      const ball = sole(e, 1, ballDistance(e.model));
      const toe = sole(e, 1, 0.158);
      const base = district.surface(heel.x, heel.z, 0, contact);
      const front = district.surface(toe.x, toe.z, 0);
      if (!base || !front) continue;
      assert.equal(!!contact.support.rubble, x === 4.2);
      assert.ok(Math.abs(heel.y - base) < 0.11, `heel ${heel.y} on ${base}`);
      assert.ok(Math.abs(toe.y - front) < 0.11, `toe ${toe.y} on ${front}`);
      assert.ok(ball.y > district.surface(ball.x, ball.z, 0) - 0.05, "rubble through the arch");
      first ??= heel;
      assert.ok(first.distanceTo(heel) < 0.02, "foot slid on the debris");
      frames++;
    }
    assert.ok(frames > 300);
  }
});

test("A standing leg follows fresh debris without popping or lifting the other foot", () => {
  const g = walk(4.2, false);
  const { e, district } = g;
  e.pos.z = home.z;
  e.vel.set(0, 0, 0);
  for (let i = 0; i < 24; i++) advanceGiant(e, i * dt, dt, g);
  collapse(g);
  let previous = sole(e);
  for (let i = 0; i < 360; i++) {
    district.settle(dt, g);
    advanceGiant(e, i * dt, dt, g);
    const heel = sole(e);
    assert.ok(Math.abs(heel.y - previous.y) < 0.13, "fresh rubble launched the heel");
    assert.ok(sole(e, 0).y < 0.06, "opposite foot lifted");
    previous = heel;
  }
  assert.ok(previous.y > 0.35, "ankle still below the settled rubble");
  assert.ok(previous.y >= district.surface(previous.x, previous.z, 0) - 0.04);
});

test("Each boss and street gait can load a rubble ridge and step back onto clear pavement", () => {
  const g = walk(0, true);
  const actors = [
    ...roster.map((_, i) => giant(i, 0, 0)),
    ...streetTitans.map(({ id, slot }) => buildGiant({ id, slot, normal: true, hp: 1 }, 0, 0, 0)),
  ];
  const ridge = g.district.block(home).spill.find((b) => b.x < edge);
  for (const e of actors) {
    g.e = e;
    e.yaw = -0.144;
    poseGiant(e, 0);
    const start = sole(e);
    e.pos.set(ridge.x - start.x, 0, ridge.z - start.z - 1.7);
    poseGiant(e, 0);
    for (let i = 0; i < 120; i++) advanceGiant(e, i * dt, dt, g);
    const pad = sole(e);
    if (e.low) {
      const side = e.model.sides[1];
      pad.setFromMatrixPosition(side.toes.matrixWorld);
      pad.y = pawFloor(e.model, side, false);
    }
    const h = g.district.surface(pad.x, pad.z, 0);
    assert.ok(h > 0.3 && Math.abs(pad.y - h) < 0.04, e.id + " missed the ridge");
    assert.equal(e.pose.steps.terrain, null, "the pose retained the district");
    e.vel.set(-3, 0, 0);
    for (let i = 0; i < 430; i++) {
      if (i === 196) e.vel.set(0, 0, 0);
      e.pos.addScaledVector(e.vel, dt);
      advanceGiant(e, (i + 120) * dt, dt, g);
    }
    assert.ok(Math.abs(sole(e).y) < 0.04, e.id + " kept the foot raised after leaving the ridge");
    if (e.low) assert.ok(Math.abs(pawFloor(e.model, e.model.sides[1], true)) < 0.04);
  }
});
