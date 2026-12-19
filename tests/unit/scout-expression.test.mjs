import assert from "node:assert/strict";
import { test } from "node:test";
import { V } from "../../src/shared.mjs";
import { resetFlight } from "../../src/game/flight.mjs";
import { stepExpression } from "../../src/animation/scout-expression.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { animateHead } from "../../src/animation/scout-detail.mjs";
import { scoutFitting } from "../../src/characters/scout-fitting.mjs";

function athlete() {
  const p = { pos: new V(), vel: new V(), yaw: 0 };
  resetFlight(p);
  return p.flightState;
}

test("Load the brows on the draw, part the lips on the cut and settle on recovery", () => {
  const f = athlete();
  const run = (n, effort = 0) => {
    for (let i = 0; i < n; i++) stepExpression(f, 1 / 120, effort);
    return f.expression.muscles.value.clone();
  };
  assert.equal(run(10).length(), 0);
  f.prep = -1;
  const drawn = run(34);
  assert.ok(drawn.x > 0.75 && drawn.y < 0.01);
  f.prep = 0;
  const cut = run(19, 1);
  assert.ok(cut.y > 0.39 && cut.z > 0.5);
  const release = run(12);
  assert.ok(release.x < cut.x && release.y > 0.1);
  assert.ok(run(635).length() < 0.005);
});

test("A recoil never forces the mouth beyond its rig or leaves the jaw displaced on replay", () => {
  const f = athlete();
  f.flinch = 1;
  f.run = 1;
  f.wind[0].set(40, 0, 0);
  for (let i = 0; i < 160; i++) {
    stepExpression(f, 1 / 120, +(i % 7 < 3));
    assert.ok(f.expression.muscles.value.toArray().every((x) => x >= 0 && x <= 1));
  }
  assert.equal(athlete().expression, undefined);
});

test("The portrait follows a loaded draw, breathes after the cut, and resets on a seek", () => {
  const m = rig("rider", 0, true);
  m.root.add(m.bones.hips);
  scoutFitting(m);
  const partLips = { value: 0 };
  m.mesh = { material: { userData: { partLips } } };
  const { browLeft, browRight, chin, malar1 } = m.bones;
  const f = athlete();
  const draw = (effort) => {
    for (let i = 0; i < 30; i++) stepExpression(f, 1 / 120, effort);
    animateHead(m, 1, f);
  };
  f.prep = -1;
  draw(0);
  assert.ok(browLeft.rotation.z < -0.052 && browRight.rotation.z > 0.052);
  assert.ok(malar1.position.y > malar1.userData.rest.y + 0.0007);
  assert.ok(chin.rotation.x < 0.001 && partLips.value < 0.01);
  f.prep = 0;
  draw(1);
  const q = chin.quaternion.clone();
  assert.ok(chin.rotation.x > 0.046 && partLips.value > 0.39);
  animateHead(m, 0, undefined);
  assert.equal(partLips.value, 0);
  for (const bone of [browLeft, browRight, chin, malar1]) {
    assert.ok(bone.userData.cosmetic);
    assert.ok(bone.position.equals(bone.userData.rest));
    assert.equal(bone.quaternion.w, 1);
  }
  animateHead(m, 1, f);
  assert.ok(chin.quaternion.angleTo(q) < 1e-6);
});
