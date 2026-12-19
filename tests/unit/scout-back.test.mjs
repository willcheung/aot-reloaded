import { test } from "node:test";
import assert from "node:assert/strict";
import { V } from "../../src/shared.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { scoutFitting, coatWeights } from "../../src/characters/scout-fitting.mjs";
import { shoulderGirdle, shapeJacket } from "../../src/animation/scout-back.mjs";
import { scoutPose } from "../../src/animation/scout-pose.mjs";
import { recorder, replay } from "../../src/game/pace.mjs";

function full() {
  const m = rig("rider", 0, true);
  m.root.add(m.bones.hips);
  scoutFitting(m);
  return m;
}

test("An overhead reach lifts its own shoulder and keeps clavicle lengths fixed", () => {
  const m = full();
  const [left, right] = m.sides;
  left.arm.quaternion.setFromUnitVectors(left.humerus.axis, new V(0, 1, 0));
  right.arm.quaternion.setFromUnitVectors(right.humerus.axis, new V(0, 0, 1));
  shoulderGirdle(m);
  shapeJacket(m);
  assert.ok(left.arm.position.y - left.arm.userData.rest.y > 0.025);
  assert.ok(left.arm.position.z < 0 && right.arm.position.z > 0.023);
  for (const { s, arm } of m.sides) {
    const pivot = new V(s * 0.029, arm.userData.rest.y, arm.userData.rest.z);
    assert.ok(Math.abs(arm.position.distanceTo(pivot) - arm.userData.rest.distanceTo(pivot)) < 1e-7);
    assert.ok(m.bones["scapula" + s].position.equals(arm.position));
  }
});

test("Paired blade contact braces without shortening either clavicle or freezing the exit", () => {
  const m = full();
  for (const arm of m.sides) arm.arm.quaternion.setFromUnitVectors(arm.humerus.axis, new V(0, 0, 1));
  const { arm } = m.sides[1];
  const action = { duration: 0.158, age: 0.158, speed: 38, move: "strike", locked: true };
  const shift = () => {
    shoulderGirdle(m, { action });
    return arm.position.z - arm.userData.rest.z;
  };
  const braced = shift();
  action.age += 0.14;
  const released = shift();
  assert.ok(braced > 0 && braced < released * 0.5);
  action.age = action.duration;
  action.locked = false;
  assert.equal(shift(), released);
});

test("Jacket midpoints preserve the original blend and half the twist", () => {
  const m = full(),
    b = m.bones;
  b.spine.rotation.set(0.4, -0.82, 0.18);
  b.chest.rotation.set(-0.7, 0, 0.3);
  shapeJacket(m);
  for (const [a, end, mid] of [
    [b.spine, b.hips, b.lumbar],
    [b.chest, b.spine, b.thoracic],
  ]) {
    const q = mid.quaternion.clone();
    assert.ok(q.multiply(q).angleTo(a.quaternion) < 1e-6);
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const [, , next, extra, share] = coatWeights(b, m.profile, [a, end, t], 22, 410, 1);
      assert.equal(extra, mid);
      assert.ok(Math.abs((1 - share) * next + share * 0.5 - t) < 1e-7);
      assert.ok(next >= 0 && next <= 1 && share >= 0 && share <= 0.5);
    }
  }
});

test("Paused poses and old body-only ghost samples reproduce the same socket positions", () => {
  const m = full(),
    echo = full();
  const joints = [m.root, ...m.list];
  const tape = recorder(joints);
  const positions = () => m.sides.map((side) => side.hand.getWorldPosition(new V()));
  scoutPose(m, 0, {});
  tape.sample(0);
  scoutPose(m, 1, { flight: 1, speed: 28 });
  const held = positions();
  tape.sample(1, true);
  const path = tape.finish(1);
  assert.equal(path.width, 7 + 4 * (rig("rider").list.length + 1));
  const read = replay(path, 1, [echo.root, ...echo.list]);
  assert.ok(read(1));
  shoulderGirdle(echo);
  shapeJacket(echo);
  scoutPose(m, 2, {});
  scoutPose(m, 1, { flight: 1, speed: 28 });
  for (const [i, pt] of positions().entries()) {
    assert.ok(pt.distanceTo(held[i]) < 1e-7);
    assert.ok(echo.sides[i].hand.getWorldPosition(new V()).distanceTo(pt) < 0.001);
  }
});
