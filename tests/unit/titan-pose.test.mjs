import assert from "node:assert/strict";
import test from "node:test";
import { Vector3 } from "three";
import { poseRig, sample } from "../../scripts/titan-pose.mjs";
import { anatomy } from "../../scripts/titan-anatomy.mjs";
import { roster } from "../../src/characters/blueprints.mjs";

function design() {
  const side = (s) => ({
    leg: { offset: [s * 0.23, s * 0.12], knee: 8 * s, yaw: 8 * s, thighRoll: 0, shinRoll: 0 },
    arm: {
      target: [0.18 * s, -0.47, 0.47],
      pole: [0.5 * s, -1, -0.4],
      thumb: [0, 1, 0],
      upperRoll: 0,
      forearmRoll: 0,
      palmRoll: 0,
    },
  });
  return {
    height: 0.82,
    core: Object.fromEntries(["hips", "spine", "chest", "neck", "head"].map((name) => [name, [0, 0, 0]])),
    negative: side(-1),
    positive: side(1),
    layer: { clip: "cross", phase: 0.25, weight: 0.23 },
  };
}

test("posing by pole keeps the selected hand targets and anatomical measurements in actor space", () => {
  for (const { id } of roster) {
    const recipe = design(),
      actor = poseRig(id, recipe);
    const read = anatomy(actor);
    const before = sample(actor);
    const check = read();
    assert.equal(check.muscles.length, 28);
    for (const { s, hand, fore, arm } of actor.sides) {
      const d = fore.userData.rest.length() + hand.userData.rest.length();
      const mark = arm
        .getWorldPosition(new Vector3())
        .addScaledVector(new Vector3(...(s < 0 ? recipe.negative : recipe.positive).arm.target), d);
      assert.ok(hand.getWorldPosition(new Vector3()).distanceTo(mark) < 1e-6, id);
    }
    actor.root.position.set(8, 3, 17);
    actor.root.rotation.set(0.5, -0.3, 1);
    actor.root.scale.setScalar(10);
    const moved = read();
    for (const [i, path] of moved.muscles.entries()) {
      assert.ok(path.distance > 0 && Math.abs(path.change - check.muscles[i].change) < 1e-7, id);
    }
    assert.deepEqual(sample(actor), before);
  }
});

test("posing rejects ambiguous elbow poles and unreachable legs", () => {
  const p = design();
  p.negative.arm.pole = p.negative.arm.target;
  assert.throws(() => poseRig("attack", p), /elbow pole/);
  assert.throws(() => poseRig("attack", { ...design(), height: 1.5 }), /cannot reach/);
});
