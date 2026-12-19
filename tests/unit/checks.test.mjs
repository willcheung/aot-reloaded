import { test } from "node:test";
import assert from "node:assert/strict";
import { Quaternion } from "three";
import { V } from "../../src/shared.mjs";
import { giant, poseGiant } from "../../src/characters/giant.mjs";
import { Run } from "../../src/simulation.mjs";
import { checkBlow, checkFighters } from "../../src/world/checks.mjs";
import { approachInput } from "../helpers/hunt-input.mjs";

const position = (bone) => new V().setFromMatrixPosition(bone.matrixWorld);

test("a Swarm attacker tracks a high target across its elbow plane without reversing its shoulder", () => {
  const g = new Run({ mode: "swarm", intro: true });
  const attacker = g.swarm.units[3];
  const arm = attacker.model.sides[1].arm;
  const previous = arm.quaternion.clone();
  let frames = 0,
    ready = 0,
    deep = 0;
  for (let tick = 0; tick < 900 && !g.result; tick++) {
    let keys = {};
    if (g.falls.length) keys = { hook: true };
    else if (tick >= 360) {
      ready = g.p.ready ? ready + 1 : 0;
      keys = { ...approachInput(g, -1), strike: ready === 16 };
    }
    g.step(1 / 120, keys);
    g.take();
    if (attacker.smash) {
      deep = Math.max(deep, previous.angleTo(arm.quaternion));
      frames++;
    } else if (frames) break;
    previous.copy(arm.quaternion);
  }
  assert.ok(frames > 64);
  assert.ok(deep < 0.34, `Shoulder jumped ${(deep * 180) / Math.PI} degrees`);
});

test("a guarded jab folds the near elbow, then rebounds through the attacking shoulder", () => {
  const g = new Run({ mode: "clash", start: 0, rival: 1 });
  const { you: a, e: b } = g;
  const forearm = b.model.sides[0];
  let contact,
    fold = 0,
    rebound = 0,
    blocks = 0;
  for (let i = 0; i < 105; i++) {
    g.step(1 / 60, { z: 1, strike: i === 60 });
    const length = position(forearm.arm).distanceTo(b.handL);
    for (const event of g.take()) {
      if (event.type !== "block") continue;
      blocks++;
      contact = { length, pitch: a.model.bones.spine.rotation.x };
      assert.equal(b.bruises.at(-1).bone, forearm.fore.name);
    }
    if (!contact) continue;
    fold = Math.max(fold, contact.length - length);
    rebound = Math.max(rebound, contact.pitch - a.model.bones.spine.rotation.x);
  }
  assert.equal(blocks, 1);
  assert.ok(fold > 0.45, "the shielding forearm compresses");
  assert.ok(rebound > 0.17, "the puncher rocks back from the guard");
  assert.ok(position(forearm.arm).distanceTo(b.handL) > contact.length, "guard opens again");
  assert.deepEqual([a.hp, b.hp], [100, 98]);
});

test("a shin taking a low blow can turn without dragging or tilting the supporting foot", () => {
  for (const i of [0, 1, 3, 4, 5, 6]) {
    const a = giant(0, 0, -21),
      b = giant(i, 0, 0, Math.PI);
    const { shin, foot } = b.model.sides[0];
    const site = position(shin);
    checkBlow(a, b, site, false, true);
    let moved = 0,
      last;
    for (let j = 0; j < 80; j++) {
      poseGiant(a, j / 120);
      poseGiant(b, j / 120);
      const from = position(shin);
      const sole = position(foot);
      const flat = foot.getWorldQuaternion(new Quaternion());
      checkFighters(a, b, 1 / 120);
      last = position(shin).distanceTo(from);
      moved = Math.max(moved, last);
      assert.ok(sole.distanceTo(position(foot)) < 1e-6, b.id);
      assert.ok(flat.angleTo(foot.getWorldQuaternion(new Quaternion())) < 1e-6, b.id);
    }
    assert.ok(moved > b.h * 0.008, b.id);
    assert.ok(last < moved * 0.01, b.id + " releases the load");
  }
});

test("a close kick opens around the shorter opponent's skull while the foot still connects", () => {
  const g = new Run({ mode: "clash", start: 6, rival: 5 });
  const { you: a, e: b } = g;
  let closest = Infinity,
    kicks = 0;
  for (let i = 0; i < 312; i++) {
    g.step(1 / 60, { z: 1, strike: i >= 60 && i % 20 === 0 });
    for (const hit of g.take()) if (hit.type === "hit") kicks++;
    if (i < 260 || !a.pose.kick || a.link !== 3 || a.light < 0.3 || a.light > 0.57) continue;
    const knee = position(a.model.sides[1].shin);
    closest = Math.min(closest, knee.distanceTo(b.face));
  }
  assert.ok(Number.isFinite(closest) && closest > a.h * 0.128, `knee to head ${closest}`);
  assert.equal(kicks, 5);
});
