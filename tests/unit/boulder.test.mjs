import test from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { V } from "../../src/shared.mjs";
import { giant, poseGiant } from "../../src/characters/giant.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { titanPose } from "../../src/animation/motion.mjs";
import { stoneFrame, stonePose, stoneFlight, throwingDigits } from "../../src/animation/boulder.mjs";
import { roster } from "../../src/characters/blueprints.mjs";
import { contactHull } from "../../src/world/checks.mjs";
import { stonePosition } from "../../src/world/strikes.mjs";
import { checkStones, throwStone } from "../../src/game/rival.mjs";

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
      if (mode === "hunt") assert.ok(ball.pos.distanceTo(ball.to) < 1e-6);
      else {
        assert.ok(ball.age < ball.duration);
        assert.ok(ball.pos.distanceTo(stonePosition(ball, ball.age / ball.duration, new V())) < 1e-6);
        assert.equal(game.hits, 1);
      }
    },
  );
}

test("Beast • the boulder breaks at Armored's forehead, before it can cross the face", () => {
  const g = new Run({
    mode: "clash",
    start: roster.findIndex((actor) => actor.id === "beast"),
    rival: roster.findIndex((actor) => actor.id === "armored"),
    intro: true,
  });
  for (let i = 0; i < 208; i++) g.step(dt);
  let shot;
  const events = [];
  for (let tick = 0; tick < 472; tick++) {
    g.step(dt, {
      heavy: tick === 0,
      x: tick >= 210 && tick < 316 ? -1 : 0,
      jump: tick >= 332 && tick < 460,
    });
    shot ??= g.stones[0];
    for (const event of g.take()) {
      if (event.type !== "rock" && event.type !== "hit") continue;
      events.push([tick / 2, event.type]);
      assert.equal(g.stones.length, 0);
      const head = contactHull(g.e).find((part) => part.start === g.e.model.bones.head);
      const axis = head.at.clone().add(head.line);
      assert.ok(Math.abs(axis.distanceTo(event.point) - head.r) < 0.04);
      assert.ok(Math.abs(shot.pos.distanceTo(event.point) - shot.launch.scale.x * 0.96) < 0.001);
    }
  }
  assert.deepEqual(events, [
    [89, "hit"],
    [89, "rock"],
  ]);
  assert.equal(g.hits, 1);
  assert.equal(g.e.hp, 81);
});

test("Beast • a strafe clears the locked throw, while a late dash or a guard still resolves on contact", () => {
  for (const response of ["strafe", "dash", "guard", "run"]) {
    const g = new Run({ mode: "clash", start: 0, rival: 5 });
    const moveAt = { strafe: 280, dash: 364, guard: Infinity, run: 333 }[response];
    const events = [];
    let shot, aim;
    for (let i = 0; i < 415; i++) {
      g.step(dt, {
        x: i >= moveAt ? 1 : 0,
        dash: response === "dash" && i === moveAt,
        jump: response === "guard" && i >= 340,
      });
      if (g.stones.length) {
        shot ??= g.stones[0];
        aim ??= shot.to.clone();
        assert.ok(shot.to.equals(aim));
      }
      for (const event of g.take()) {
        if (["hurt", "evade", "block", "rock"].includes(event.type)) events.push(event.type);
      }
      if (shot && !g.stones.length) break;
    }
    assert.ok(shot && !g.stones.length);
    if (response === "strafe") {
      assert.deepEqual(events, ["rock"]);
      assert.ok(Math.hypot(g.you.pos.x - aim.x, g.you.pos.z - aim.z) < 10.5);
      assert.ok(shot.pos.distanceTo(aim) < 1e-6);
      assert.equal(g.you.hp, 100);
    } else {
      assert.ok(shot.age < shot.duration);
      const [type, hp] = { dash: ["evade", 100], guard: ["block", 96], run: ["hurt", 81] }[response];
      assert.deepEqual(events, [type, "rock"]);
      assert.equal(g.you.hp, hp);
      assert.equal(g.score, response === "dash" ? 110 : 0);
    }
  }
});

test("Beast • a one-tick graze hits even with both endpoints clear, a near miss flies on", () => {
  for (const clearance of [-0.001, 0.001]) {
    const g = new Run({ mode: "clash", start: 0, rival: 5 });
    g.step(dt);
    throwStone(g, g.e, g.you.heart, true);
    const [shot] = g.stones;
    const head = contactHull(g.you).find((part) => part.start === g.you.model.bones.head);
    const top = head.at.clone().add(head.line);
    const radii = head.r + shot.launch.scale.x * 0.96;
    // Set the apex midway through this step, sweeping 36 cm across the crown.
    const t = shot.duration;
    shot.from = top.clone().add(new V(-0.18, radii + clearance, 0));
    shot.pos.copy(shot.from);
    shot.to.copy(shot.from).add(new V((0.36 * t) / dt, -11.5 * t * (t - dt), 0));
    for (const elapsed of [0, dt]) {
      assert.ok(stonePosition(shot, elapsed / t, new V()).distanceTo(top) > radii);
    }
    let contacts = 0;
    checkStones(g, dt, (s, site) => {
      contacts++;
      assert.ok(s.age > 0 && s.age < dt / 2);
      assert.ok(Math.abs(site.distanceTo(top) - head.r) < 1e-6);
    });
    assert.equal(contacts, clearance < 0 ? 1 : 0);
    assert.equal(g.stones.length, 1 - contacts);
  }
});
