import test from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { V } from "../../src/shared.mjs";
import { giant, poseGiant } from "../../src/characters/giant.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { titanPose } from "../../src/animation/motion.mjs";
import { stoneFrame, stonePose, stoneFlight, throwingDigits } from "../../src/animation/boulder.mjs";

const dt = 1 / 120;
function sameFrame(a, b) {
  assert.ok(a.position.distanceTo(b.position) < 1e-6, "same center");
  assert.ok(a.quaternion.angleTo(b.quaternion) < 1e-6, "same orientation");
  assert.ok(a.scale.distanceTo(b.scale) < 1e-6, "same radius");
}

test("Beast • the detailed thumb and four finger pads wrap the moving stone and unfold on release", () => {
  const e = giant(5, 8, 3, 2.1);
  const m = rig("beast", 0, true);
  m.root.add(m.bones.hips);
  m.root.scale.copy(e.model.root.scale);
  let last;
  for (let i = 0; i <= 267; i++) {
    const t = i * dt;
    e.wind = Math.min(1, t / 1.45);
    e.smash = Math.max(0, Math.min(1, (t - 1.45) / 0.77));
    e.yaw += dt * 0.26;
    e.pos.z += dt;
    poseGiant(e, t);
    m.root.rotation.copy(e.model.root.rotation);
    m.root.position.copy(e.pos);
    titanPose(m, t, e.pose);
    m.root.updateMatrixWorld(true);
    const frame = stonePose(m, stoneFrame());
    sameFrame(frame, stonePose(e.model, stoneFrame()));
    if (last) assert.ok(last.quaternion.angleTo(frame.quaternion) < 0.17, "no wrist snap at tick " + i);
    last = frame;
    if (e.wind < 0.26 || (e.smash > 0.3 && e.smash < 0.53)) continue;
    assert.equal(m.sides[1].fingers.length, 5);
    for (const [j, finger] of m.sides[1].fingers.entries()) {
      const { length, joints, thumb } = throwingDigits[j];
      if (e.smash >= 0.53) {
        finger.links.forEach((b, k) => assert.ok(b.quaternion.angleTo(joints[k].open) < 1e-6));
        continue;
      }
      const pad = new V(0, -(length - joints[2].offset) * m.profile.hand * m.scale, 0)
        .applyMatrix4(finger.tip.matrixWorld)
        .sub(frame.position)
        .applyQuaternion(frame.quaternion.clone().invert())
        .divide(frame.scale);
      assert.ok(Math.abs(pad.length() - 1) < 0.035, "pad touches the rock");
      assert.ok(thumb ? pad.y > 0.3 : pad.y < -0.7, "thumb opposes the fingers");
    }
  }
});

for (const mode of ["hunt", "clash"]) {
  test(
    "Beast • " + mode + " projectile launches from the last held orientation, then spins independently",
    () => {
      const game = new Run({ mode, start: 5, rival: 3 });
      const e = game.you || game.e;
      let held;
      for (let i = 0; i < 700 && !game.stones.length; i++) {
        held = stonePose(e.model, stoneFrame());
        game.step(dt, { heavy: i === 0 });
      }
      const [ball] = game.stones;
      assert.ok(ball);
      assert.equal(ball.sender, e);
      sameFrame(ball.launch, held);
      assert.ok(ball.from.equals(held.position));
      const frame = stoneFrame();
      stoneFlight(ball.launch, frame, 0);
      assert.ok(frame.quaternion.angleTo(held.quaternion) < 1e-6);
      for (let i = 0; i < 18; i++) game.step(dt);
      stoneFlight(ball.launch, frame, ball.age);
      assert.ok(frame.quaternion.angleTo(held.quaternion) > 0.9);
      assert.ok(frame.scale.equals(held.scale));
      assert.ok(ball.pos.distanceTo(held.position) > 1);
      sameFrame(ball.launch, held);
      for (let i = 0; i < 220 && game.stones.length; i++) game.step(dt);
      assert.equal(game.stones.length, 0);
      assert.ok(ball.pos.distanceTo(ball.to) < 1e-6);
    },
  );
}
