import { test } from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { V } from "../../src/shared.mjs";
import {
  Woodland,
  gates,
  ground,
  trunks,
  startPoint,
  lengthMetres,
  routeDistance,
  featherCount,
} from "../../src/world/woodland.mjs";
import { crosses, flightTime, medal, recordFor } from "../../src/game/trial.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { recorder, replay } from "../../src/game/pace.mjs";
import { pacePilot } from "../../src/render/ghost.js";
import { Scene, BufferGeometry, PerspectiveCamera } from "three";

function pilot() {
  const r = rig("rider", 0, true);
  return [r.root, ...r.list];
}

test("Ghost records root motion and all local joints and interpolates without changing the real player", () => {
  const a = pilot(),
    b = pilot();
  const tape = recorder(a);
  a[0].position.set(0.1, 4.2, 114);
  a[0].rotation.y = 3.13;
  tape.sample(0);
  const original = a[1].position.y;
  a[1].position.y -= 0.4;
  a[0].position.z -= 3.4;
  a[0].rotation.y = -3.13;
  a.at(-1).rotation.x = 1.7;
  tape.sample(0.1, true);
  const read = replay(tape.finish(0.1), 0.1, b);
  assert.ok(read(0.05));
  assert.ok(Math.abs(b[0].position.z - 112.3) < 0.005);
  assert.ok(Math.abs(b[1].position.y - original + 0.2) < 0.001);
  assert.ok(Math.abs(b[0].quaternion.w) < 0.001);
  assert.ok(Math.abs(b.at(-1).rotation.x - 0.85) < 0.001);
  assert.ok(read(0.1));
  for (const [i, bone] of a.entries()) assert.ok(bone.quaternion.angleTo(b[i].quaternion) < 0.0001);
  assert.ok(!read(0.11));
  assert.ok(read(0));
  assert.equal(b[0].position.z, 114);
  assert.equal(a[0].position.z, 110.6);
});
test("Ghost hides during a reset and jumps to the exact checkpoint after the penalty", () => {
  const a = pilot(),
    b = pilot(),
    tape = recorder(a);
  tape.sample(0);
  a[0].position.z = -6;
  tape.sample(0.2);
  a[0].position.z = 31;
  tape.sample(1.7);
  for (let i = 0; i < 25; i++) tape.sample(1.7);
  a[0].position.z = 30;
  tape.sample(1.75);
  tape.sample(1.751, true);
  const read = replay(tape.finish(1.751), 1.751, b);
  assert.ok(read(0.2));
  assert.equal(b[0].position.z, -6);
  assert.ok(!read(0.21) && !read(1) && !read(1.69));
  assert.ok(read(1.7));
  assert.equal(b[0].position.z, 31);
  assert.ok(read(1.751));
  assert.equal(b[0].position.z, 30);
});
test("Ghost skips mismatched, broken, outdated and oversized recordings", () => {
  const a = pilot(),
    tape = recorder(a);
  for (let f = 0; f <= 2400; f++) tape.sample(f / 120);
  const best = tape.finish(20);
  assert.ok(best.path.length < 110000);
  assert.equal(replay(best, 21, a), null);
  assert.equal(replay(best, 20, a.slice(1)), null);
  for (const part of [
    { version: 2 },
    { path: null },
    { path: "?" },
    { path: "abcd" },
    { path: "A".repeat(best.path.length) },
    { path: "A".repeat(1000000) },
  ])
    assert.equal(replay({ ...best, ...part }, 20, a), null);
  const bytes = Uint8Array.from(atob(best.path), (c) => c.charCodeAt(0));
  const values = new Int16Array(bytes.buffer);
  values.fill(0, 7, 11);
  const path = Buffer.from(bytes).toString("base64");
  assert.equal(replay({ ...best, path }, 20, a), null);
  tape.sample(121, true);
  assert.equal(tape.finish(121), null);
});
test("Ghost uses one independent body and fades as it passes the camera and player", () => {
  const [root, ...bones] = pilot();
  const hero = { root, mesh: { skeleton: { bones }, geometry: new BufferGeometry() } };
  const scene = new Scene(),
    cam = new PerspectiveCamera(),
    pace = pacePilot(scene, hero);
  cam.position.z = 7;
  const tape = recorder([root, ...bones]);
  for (let i = 0; i <= 20; i++) {
    root.position.z = -i;
    tape.sample(i * 0.05);
  }
  root.position.z = 0;
  const best = tape.finish(1);
  const g = { trial: { record: [1], clock: 0 } };
  for (let round = 0; round < 3; round++) {
    pace.start(g.trial, best);
    assert.equal(scene.children.length, 2);
    const [body, trail] = scene.children;
    const frame = (time, still = false) => {
      g.trial.clock = time;
      pace.frame(g, cam, still);
    };
    frame(0);
    assert.ok(!body.visible);
    for (let i = 12; i < 18; i++) frame(i * 0.05);
    assert.ok(body.visible && trail.visible);
    assert.ok(Math.abs(body.position.z + 17) < 1e-7);
    frame(0.86, true);
    assert.ok(!trail.visible);
    cam.position.z = -18;
    frame(0.9);
    assert.ok(!body.visible);
    cam.position.z = 7;
    assert.equal(root.position.z, 0);
    pace.clear();
    assert.ok(!body.visible && !trail.visible);
  }
});

function course(night = false, splits = null) {
  const game = new Run({ mode: "trial", night, splits });
  game.toggleLook();
  return game;
}
const dt = 1 / 120;

function race({ night = false, z = 1, boost = true, steer = false, step = dt, splits = null } = {}) {
  const r = course(night, splits),
    t = r.trial;
  for (let i = 0; i < Math.ceil(40 / step) && !r.result; i++) {
    const gas = r.p.gas;
    r.step(step, { hook: true, z, x: steer ? gates[t.index].side : 0, strike: boost && t.ready });
    assert.ok(r.p.gas <= gas, "gates, feathers and chain boosts never restore gas");
    assert.ok(r.p.pos.y >= ground(r.p.pos.x, r.p.pos.z) - 0.002);
  }
  assert.equal(r.result, "finished");
  assert.equal(t.index, gates.length);
  assert.equal(t.splits.at(-1), t.clock);
  assert.ok(recordFor(t.splits));
  return r;
}
test("Elderwood • continuous reeling fires one pair of grapples per gate and lets the lines extend", () => {
  for (const hz of [24, 60, 120]) {
    const g = course(true);
    let fired = 0;
    const reached = new Set();
    for (let i = 0; i < 25 * hz && !g.result; i++) {
      const { trial: t, p } = g;
      g.step(1 / hz, { hook: true, z: 1, x: gates[t.index].side, strike: t.ready });
      fired += g.take().filter((k) => k.type === "grapple").length;
      if (p.hookTime > 0.132) {
        assert.equal(p.roof[0], t.nodes[0]);
        assert.equal(p.roof[1], t.nodes[1]);
        reached.add(t.index);
      }
    }
    assert.equal(fired, gates.length);
    assert.equal(reached.size, gates.length);
  }
  const g = course();
  for (let i = 0; i < 16; i++) g.step(dt, { hook: true });
  g.step(dt);
  assert.deepEqual(g.p.roof, [null, null]);
  assert.equal(g.p.hookTime, 0);
  g.step(dt, { hook: true });
  assert.equal(g.take().filter((k) => k.type === "grapple").length, 2);
});
test("Elderwood • seeded trees leave the entire flight path clear and accept visible side tethers", () => {
  const w = new Woodland();
  assert.equal(gates.length, 20);
  assert.equal(lengthMetres, 581);
  for (const t of trunks) {
    assert.ok(routeDistance(t.x, t.z) > t.radius + 8.29);
    assert.equal(w.surface(t.x, t.z), t.h);
  }
  const origin = startPoint.clone();
  origin.y++;
  for (const side of [-1, 1]) {
    const hit = w.tether(startPoint, 0, 0.1, side);
    assert.ok(hit.tree);
    assert.equal(Math.sign(hit.x), side);
    const tree = hit.tree;
    assert.ok(Math.abs(Math.hypot(hit.x - tree.x, hit.z - tree.z) - tree.radius) < 0.001);
    const direction = hit.clone().sub(origin).normalize();
    const hidden = hit.clone().addScaledVector(direction, tree.radius * 2 + 5);
    assert.equal(w.cast(origin, direction, hidden), null, "a trunk blocks the pilot's line of sight");
    assert.equal(w.cast(origin, new V(0, 1, 0), startPoint), null);
  }
});
test("Elderwood • sweeps through tilted rings score once, near misses, parallel motion and later gates do not", () => {
  for (const gate of gates) {
    const from = gate.center.clone().addScaledVector(gate.dir, -6).addScaledVector(gate.right, 4.42);
    const to = from.clone().addScaledVector(gate.dir, 24);
    assert.ok(Math.abs(crosses(gate, from, to, 5.32) - 0.25) < 1e-8);
    assert.equal(crosses(gate, from, to, 4.04), -1, "Nightfall is narrower");
    assert.equal(crosses(gate, from, from, 5.32), -1);
    assert.equal(crosses(gate, to, to.clone().addScaledVector(gate.dir, 5), 5.32), -1);
  }
  const g = course(),
    other = gates[4];
  g.p.pos.copy(other.center).addScaledVector(other.dir, -0.03);
  g.p.pos.y -= 0.99;
  g.p.vel.copy(other.dir).multiplyScalar(22);
  g.p.ground = false;
  g.step(1 / 30, { z: 1 });
  assert.equal(g.trial.index, 0);
});
test("Elderwood • free look, reset and idling at launch cost nothing, manual steering overrides auto-framing", () => {
  const g = course();
  g.step(0.4, { dx: 1, dy: 0.3 });
  assert.equal(g.trial.clock, 0);
  assert.ok(Math.abs(g.p.view - 1) < 1e-7);
  g.step(0.3, { rewind: true });
  assert.equal(g.trial.resets, 0);
  assert.equal(g.trial.clock, 0);
  g.step(0.3, { hook: true, dx: 0.75 });
  assert.ok(Math.abs(g.p.view - 0.75) < 1e-6);
  g.step(0.6, { hook: true });
  assert.ok(Math.abs(g.p.view - 0.75) < 1e-6);
  g.step(1.15, { hook: true });
  assert.ok(Math.abs(g.p.view) < 0.2);
  assert.ok(g.trial.clock > 2);
});
test("Elderwood • gamepad drift cannot move a pilot under a stopped clock", () => {
  const g = course();
  g.step(0.4, { x: 0.06 });
  assert.ok(g.trial.clock > 0.39 || g.p.pos.equals(startPoint));
});
test("Elderwood • missed boosts lapse, a late tap can save the chain and reset charges exactly one penalty", () => {
  const g = course(),
    t = g.trial;
  for (let i = 0; i < 240 && t.index < 1; i++) g.step(dt, { hook: true });
  assert.ok(t.late > 0);
  g.step(0.03, { strike: true, hook: true });
  assert.equal(g.combo, 1);
  assert.equal(t.slings, 1);
  for (let i = 0; i < 240 && t.index < 2; i++) g.step(dt, { hook: true });
  g.step(0.15, { hook: true });
  assert.equal(g.combo, 0);
  assert.equal(t.slings, 1);
  const clock = t.clock;
  g.step(0.08, { rewind: true });
  assert.ok(Math.abs(t.clock - clock - 1.58) < 1e-7);
  assert.equal(t.resets, 1);
  assert.equal(t.index, 2);
  assert.equal(g.p.cable, "");
  assert.ok(
    g.p.pos
      .clone()
      .setY(g.p.pos.y + 0.99)
      .distanceTo(gates[1].center) < 0.12,
  );
  assert.equal(t.splits.length, 2);
  assert.equal(t.ready, false);
});
test("Elderwood • holding a line earns bronze, timing boosts earns silver, and carrying speed earns gold", () => {
  const easy = race({ z: 0, boost: false }).trial;
  const medium = race({ z: 0, splits: easy.splits }).trial;
  const fast = race({ splits: medium.splits });
  assert.equal(medal(easy.clock), "Bronze");
  assert.equal(medal(medium.clock), "Silver");
  assert.equal(medal(fast.trial.clock), "Gold");
  assert.deepEqual(fast.trial.record, medium.splits);
  assert.equal(easy.slings, 0);
  assert.equal(fast.bestCombo, gates.length);
  assert.equal(fast.trial.feathers, 0);
  const finish = fast.trial.clock;
  fast.step(1, { rewind: true });
  assert.equal(fast.trial.clock, finish);
});
test("Elderwood • Nightfall feathers reward steering, with every gate and boost hittable from 12 to 120 Hz", () => {
  const control = race({ night: true }).trial;
  assert.equal(control.feathers, 0);
  for (const step of [1 / 120, 1 / 60, 1 / 30, 1 / 12, 0.085]) {
    const g = race({ night: true, steer: true, step }),
      t = g.trial;
    assert.equal(t.feathers, featherCount);
    assert.equal(g.bestCombo, gates.length);
    assert.ok(t.top >= 50 && t.top <= 51.001);
    assert.ok(t.clock < control.clock - 1);
    assert.ok(Math.abs(t.clock - 13.4) < 0.13);
  }
});
test("Elderwood • invalid records never leak into comparisons, clock carries at 60 s and awards include exact cuts", () => {
  for (const data of [
    null,
    {},
    false,
    [],
    [5],
    Array(gates.length).fill(0),
    Array(gates.length).fill(12),
    Array.from({ length: gates.length }, (_, i) => (i === 14 ? Infinity : i + 1)),
  ])
    assert.equal(recordFor(data), null);
  assert.deepEqual([18, 18.1, 22, 22.1, 30, 32].map(medal), [
    "Gold",
    "Silver",
    "Silver",
    "Bronze",
    "Bronze",
    "Complete",
  ]);
  assert.equal(flightTime(59.998), "1:00.00");
  assert.equal(flightTime(3789.953), "63:09.95");
});
