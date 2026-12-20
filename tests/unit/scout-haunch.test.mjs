import { test } from "node:test";
import assert from "node:assert/strict";
import { Line3, PerspectiveCamera } from "three";
import { Run } from "../../src/simulation.mjs";
import { V, pi } from "../../src/shared.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { propPoint } from "../../src/animation/articulation.mjs";
import { scoutPose } from "../../src/animation/scout-pose.mjs";
import { facing } from "../../src/characters/giant.mjs";
import { roster } from "../../src/characters/blueprints.mjs";
import { cameraRig } from "../../src/render/camera.mjs";

const start = roster.findIndex((b) => b.id === "jaw");
const world = (bone) => bone.getWorldPosition(new V());

// Leave the nape line attached through the leap. The neck rises before
// the pilot catches up, passing the belt right behind the hindquarters.
function follow(night, x, z, firstReady, firstPrecision) {
  const g = new Run({ mode: "hunt", start, night });
  const { p, e } = g;
  const camera = new PerspectiveCamera(60, 16 / 9, 0.065, 800);
  const lens = cameraRig(camera);
  const m = rig("rider");
  m.root.add(m.bones.hips);
  m.root.scale.setScalar(m.profile.height / 1.8);
  let ready, precision, last;
  let samples = 0;
  for (let i = 0; i < (night ? 370 : 420); i++) {
    g.step(1 / 120, { x, z, hook: true });
    lens.update(g);
    g.take();
    if (p.ready) ready ??= i;
    if (p.precision) precision ??= i;
    if (p.cable !== "titan" || !p.ready || !e.smash) continue;
    m.root.position.copy(p.pos);
    m.root.rotation.set(0, pi - p.yaw, 0);
    scoutPose(m, g.time, pilotMotion(p));
    const belt = world(m.bones.hips).sub(p.pos);
    if (last) assert.ok(belt.distanceTo(last) < 0.13, "belt snapped at " + i);
    last = belt;
    const hip = world(e.model.bones.hips);
    const rear = facing(e.yaw).negate();
    const right = facing(e.yaw + pi / 2);
    // Sample the central band of the rear hip shell. Outside this
    // band a limb can pass above or around the moving pelvis.
    function check(joint, r) {
      const at = world(joint).sub(hip);
      if (Math.abs(at.y) > 0.45 || Math.abs(at.dot(right)) > 0.88) return;
      samples++;
      assert.ok(at.dot(rear) - r > 0.87, joint.name + " inside the pelvis at " + i);
    }
    check(m.bones.hips, 0.135);
    check(m.bones.chest, 0.156);
    check(m.bones.head, 0.12);
    for (const b of m.sides) {
      check(b.fore, 0.055);
      check(b.hand, 0.056);
      check(b.shin, 0.079);
      check(b.foot, 0.067);
      const toe = b.foot.localToWorld(new V(0, -80, 99).multiplyScalar(m.scale));
      assert.ok(toe.project(camera).y > -1, "boot below the frame at " + i);
      const edge = new Line3(propPoint(b, new V(), 0), propPoint(b, new V()));
      const point = edge.closestPointToPoint(hip, true, new V());
      assert.ok(point.distanceTo(hip) > 1.1, "blade swept through the hip at " + i);
    }
  }
  assert.ok(samples > 20, "expected a close pass");
  assert.equal(ready, firstReady);
  assert.equal(precision, firstPrecision);
}

test("a held line clears the rising hips from both shoulders without moving the strike cue", () => {
  follow(false, -1, 0, 203, 234);
  follow(false, 1, 0, 204, 231);
  follow(true, -1, 0, 222, 252);
  follow(true, 1, 0, 225, 251);
});

test("the draw stays clear of the outer hip on a slower, wider reel", () => {
  // The 1.38 s focus curve reaches the precision mark 66 ticks after blue.
  follow(false, -1, -1, 267, 333);
  follow(false, 1, -1, 294, 322);
});
