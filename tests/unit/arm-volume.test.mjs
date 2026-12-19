import { test } from "node:test";
import assert from "node:assert/strict";
import { Quaternion } from "three";
import { V } from "../../src/shared.mjs";
import { poseArm } from "../../src/animation/anatomy.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { titanDetail } from "../../src/animation/titan-detail.mjs";
import { armProfile, armSkin } from "../../src/characters/arm-skin.mjs";
import { titanHinges } from "../../src/characters/titan-hinges.mjs";
import { streetTitans } from "../../src/characters/swarm-cast.mjs";

const bosses = ["attack", "female", "armored", "war", "beast", "colossal", "jaw"];

test("A raised street shoulder rolls partway with the arm and stays continuous through the overhead twist", () => {
  const z = new V(0, 0, 1);
  const roll = new Quaternion();
  for (const { id, slot, gait } of streetTitans) {
    const actor = rig(id, slot, true);
    titanHinges(actor);
    actor.root.add(actor.bones.hips);
    const depth = actor.profile.arm[1] * actor.scale;
    for (const { deltoid, humerus, arm, hand, s } of actor.sides) {
      const { axis } = humerus;
      const saved = deltoid.quaternion.clone();
      for (let i = 0; i <= 96; i++) {
        const lift = 1.94 * Math.min(1, i / 48);
        const twist = 3.72 * Math.max(0, i / 48 - 1);
        arm.quaternion.setFromAxisAngle(z, lift * s).multiply(roll.setFromAxisAngle(axis, twist * s));
        const wrist = hand.getWorldPosition(new V());
        titanDetail(actor, 0, {});
        assert.ok(hand.getWorldPosition(new V()).distanceTo(wrist) < 1e-7, gait + " shifted the palm");
        assert.ok(deltoid.quaternion.angleTo(saved) < 0.137, gait + " snapped at " + i);
        saved.copy(deltoid.quaternion);
        if (i !== 48) continue;
        assert.ok(deltoid.position.y > deltoid.userData.rest.y + depth * 0.164, gait);
        const direction = axis.clone().applyQuaternion(deltoid.quaternion);
        assert.ok(direction.x * s > 0.83 && direction.y < 0.48, gait + " lost the shoulder cap");
      }
      arm.quaternion.identity();
      titanDetail(actor, 0, {});
      assert.ok(deltoid.position.distanceTo(deltoid.userData.rest) < 1e-7);
      assert.ok(deltoid.quaternion.angleTo(new Quaternion()) < 1e-6);
    }
  }
});

test("The biceps shortens and rises with the elbow while the wrist stays on target", () => {
  for (const id of bosses) {
    const actor = rig(id, 0, true);
    titanHinges(actor);
    actor.root.add(actor.bones.hips);
    const width = actor.profile.arm[1] * actor.scale;
    for (const side of actor.sides) {
      const { hand, brachium, olecranon } = side;
      const bend = (angle, roll = 0) => {
        poseArm(actor.root, side, new Quaternion(), angle, roll, 0);
        const anchor = hand.getWorldPosition(new V());
        titanDetail(actor, 0, {});
        assert.ok(hand.getWorldPosition(new V()).distanceTo(anchor) < 1e-7, id + " moved the wrist");
        return brachium.position.clone();
      };
      const start = bend(0);
      const flex = bend(2.05);
      assert.ok(flex.z > start.z + width * 0.19 && flex.y > start.y + width * 0.095, id);
      assert.ok(brachium.scale.y < 0.92);
      const elbow = olecranon.quaternion.clone();
      bend(2.05, 1.19);
      assert.ok(elbow.angleTo(olecranon.quaternion) < 1e-6, id + " spun the elbow with the wrist");
      assert.ok(start.distanceTo(bend(0)) < 1e-8, id + " retained the bulge on extension");
    }
  }
});

test("The elbow cap occupies the outside of the hinge and leaves the inside crease free", () => {
  for (const id of bosses) {
    const m = rig(id, 0, true);
    titanHinges(m);
    const [side] = m.sides;
    const joint = [side.arm, side.fore, 0.5];
    const [, , shoulder, , , , , elbow, wrist] = m.profile.joints;
    const surface = armProfile(id, shoulder, elbow, wrist);
    const outer = armSkin([...joint], side, 1, 0, -1);
    assert.equal(outer[3], side.olecranon);
    assert.ok(outer[4] > 0.6 && outer[4] < 1);
    assert.equal(armSkin([...joint], side, 1, 0, 1)[4], 0);
    const muscle = armSkin([...joint], side, 0.55, -2, 1);
    assert.equal(muscle[3], side.brachium);
    assert.ok(muscle[4] > 0.68);
    for (let theta = 0; theta < 2 * Math.PI; theta += 0.105) {
      const { shape, uv, shear } = surface(wrist, Math.sin(theta), Math.cos(theta), Math.sin(theta));
      assert.ok(Math.abs(shape - 1) < 1e-5 && Math.abs(uv) + Math.abs(shear) < 1e-5, id + " wrist seam");
    }
  }
});
