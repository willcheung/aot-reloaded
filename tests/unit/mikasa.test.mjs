import { test } from "node:test";
import assert from "node:assert/strict";
import { V, pi } from "../../src/shared.mjs";
import { Run } from "../../src/simulation.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { scoutPose } from "../../src/animation/scout-pose.mjs";
import { animateHead, blinkAt } from "../../src/animation/scout-detail.mjs";
import { propPoint } from "../../src/animation/articulation.mjs";
import { recorder, replay } from "../../src/game/pace.mjs";

function model(detail = true) {
  const m = rig("rider", 0, detail);
  m.root.add(m.bones.hips);
  m.root.scale.setScalar(m.profile.height / 1.8);
  return m;
}
function pose(m, { p, time }) {
  m.root.position.copy(p.pos);
  m.root.rotation.set(0, pi - p.yaw, 0);
  scoutPose(m, time, pilotMotion(p));
  m.root.updateMatrixWorld(true);
}
const dt = 1 / 120;
const hook = (j) => ({ z: 1, hook: j < 222, x: j < 120 ? 1 : -1 });

test("a swinging release transfers load from the shoulder to the glove without a first-frame snap", () => {
  const g = new Run({ mode: "hunt" }),
    m = model();
  let previous,
    before,
    peak = 0;
  for (let j = 0; j < 260; j++) {
    g.step(dt, hook(j));
    if (j < 219) continue;
    pose(m, g);
    const tip = propPoint(m.sides[0], new V()).sub(g.p.pos);
    if (before) peak = Math.max(peak, tip.clone().add(before).addScaledVector(previous, -2).length());
    const { pull, sleeve, glove } = g.p.flightState;
    if (j === 221) assert.ok(g.p.cable && pull > 0.98);
    if (j === 222) {
      assert.ok(!g.p.cable);
      assert.ok(pull > 0.95 && pull < sleeve && sleeve < glove);
    }
    before = previous;
    previous = tip;
  }
  assert.ok(g.p.flightState.pull < 0.03);
  assert.ok(peak < 0.083, "abrupt tip speed change at release " + peak);
});

test("the moving bob settles, follows the turn and is identical after skipped frames", () => {
  const g = new Run({ mode: "hunt" }),
    m = model(),
    fresh = model();
  const hair = m.list.filter((b) => b.userData.cosmetic);
  assert.equal(hair.length, 4);
  let sideways = 0,
    lift = 0;
  for (let j = 0; j < 193; j++) {
    g.step(dt, hook(j));
    pose(m, g);
    const { bobLeft, bobRight, fringe } = m.bones;
    sideways = Math.max(sideways, Math.abs(bobRight.rotation.z));
    lift = Math.max(lift, Math.abs(bobLeft.rotation.x));
    assert.ok(fringe.rotation.x <= 0);
    for (const b of hair) assert.ok(b.quaternion.angleTo(fresh.bones[b.name].quaternion) < 0.35);
  }
  assert.ok(sideways > 0.02 && lift > 0.07);
  pose(fresh, g);
  for (const b of hair) assert.ok(b.quaternion.angleTo(fresh.bones[b.name].quaternion) < 1e-6);
  animateHead(m, g.time, g.p.flightState, 0, 0.6);
  for (const b of hair) assert.ok(b.quaternion.w === 1);
  assert.equal(blinkAt(0), 0);
  assert.equal(blinkAt(2.46), 1);
  assert.equal(blinkAt(2.64), 0);
});

test("a pre-Mikasa personal best still maps every arm and leg to the correct ghost joint", () => {
  const old = model(false),
    modern = model();
  const previous = [old.root, ...old.list],
    current = [modern.root, ...modern.list];
  const record = recorder(previous);
  record.sample(0);
  for (const [i, b] of previous.entries()) b.rotation.z = i * 0.05;
  record.sample(1, true);
  const play = replay(record.finish(1), 1, current);
  assert.ok(play && play(1));
  for (const source of previous) {
    const target = current.find((b) => b.name === source.name);
    assert.ok(target && source.quaternion.angleTo(target.quaternion) < 0.001, source.name);
  }
});

test("landing carries both hands around the knees and keeps the tips above the floor", () => {
  const g = new Run({ mode: "hunt" }),
    m = model();
  let frames = 0,
    last,
    before,
    peak = 0;
  for (let j = 0; j < 310; j++) {
    g.step(dt, { z: 1, jump: j > 60 && j < 84, strike: j === 133 });
    if (!g.p.land || g.p.compression < 0.8) continue;
    pose(m, g);
    const now = m.sides.map((b) => propPoint(b, new V()).sub(g.p.pos));
    for (const [i, tip] of now.entries()) {
      assert.ok(tip.y > 0.04, "tip penetrated the landing surface");
      if (before) peak = Math.max(peak, tip.clone().add(before[i]).addScaledVector(last[i], -2).length());
    }
    before = last;
    last = now;
    frames++;
  }
  assert.ok(frames > 45 && peak < 0.135, "landing samples " + frames + ", peak change " + peak);
});
