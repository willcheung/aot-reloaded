import { test } from "node:test";
import assert from "node:assert/strict";
import { Group, NormalBlending } from "three";
import { Run } from "../../src/simulation.mjs";
import { V } from "../../src/shared.mjs";
import { rigLine, drawLine, hookTravel, cablePoint, followHooks } from "../../src/game/cables.mjs";
import { tethers } from "../../src/render/tethers.js";

const dt = 1 / 120;
test("A reversing hook must reach its own surface before it can load the belt", () => {
  const g = new Run(),
    { p } = g;
  p.free = true;
  let airborne = 0,
    pulled = false,
    turn = false;
  for (let i = 0; i < 163; i++) {
    const before = p.vel.clone();
    g.step(dt, {
      jump: i === 13,
      left: i >= 25 && i < 87,
      right: i >= 87,
      dx: i === 82 ? 1.92 : 0,
      x: i < 25 ? 0 : i < 87 ? -0.65 : 1,
      z: 1,
    });
    if (i === 86) assert.ok(p.roof[0] && !p.roof[1] && p.vel.x < -15 && p.vel.z < -37);
    if (i < 87) continue;
    const a = p.roof[1];
    if (!a) continue;
    assert.equal(p.roof[0], null);
    if (hookTravel(a, p) < 1) {
      assert.equal(a.line.load, 0);
      assert.ok(p.vel.distanceTo(before) < 1, "instantaneous change while the hook is in flight");
      airborne++;
    }
    if (a.line.load > 0.7) pulled = true;
    if (p.vel.z > 4 && p.vel.x > 14) turn = true;
  }
  assert.ok(airborne >= 4 && pulled && turn && p.gas < 100);
});

test("The reel leaves a faster inward pass alone and takes up slack before redirecting a fall", () => {
  const { p } = new Run();
  const a = rigLine(p, p.pos.clone().add(new V(0, 0.91, -30)), 1);
  const { line } = a;
  line.axis.set(0, 0, -1);
  line.age = 0.21;
  const fast = new V(12, -7, -39);
  assert.equal(drawLine(line, fast, 30, 21, dt), 0);
  const fall = new V(12, -7, 5);
  assert.equal(drawLine(line, fall, 29, 21, dt), 0);
  assert.ok(line.slack > 0.5);
  const middle = cablePoint(new V(), line.muzzle, a, p, 0.5, 0.25, 1);
  assert.ok(middle.y < a.y - 0.42);
  for (let i = 0; i < 16; i++) {
    const impulse = drawLine(line, fall, 29, 21, dt);
    assert.ok(impulse >= 0 && impulse <= 320 * dt);
    fall.addScaledVector(line.axis, impulse);
  }
  assert.ok(fall.z < 0);
  assert.equal(fall.x, 12);
  assert.equal(fall.y, -7);
});

test("a short tap recalls the flying dart while the other reel keeps its corner", () => {
  const { p } = new Run();
  const f = p.flightState;
  p.cable = "roof";
  const q = (p.roof[0] = rigLine(p, p.pos.clone().add(new V(-9, 4, -30)), 1));
  const e = (p.roof[1] = rigLine(p, p.pos.clone().add(new V(12, 5, -21)), -1));
  q.line.age = q.line.flight * 0.5;
  e.line.age = e.line.flight * 2;
  e.line.guide = new V(4, 14, 56);
  followHooks(f, p, dt);
  const [right, left] = f.takeup;
  const halfway = q.line.muzzle.clone().lerp(q, 0.5);
  assert.ok(left.tip.distanceTo(halfway) < 1e-6);
  assert.deepEqual(right.guide, e.line.guide);
  p.roof[0] = null;
  p.pos.z -= 6;
  e.line.guide.z -= 2;
  followHooks(f, p, dt);
  assert.equal(left.age, dt);
  assert.deepEqual(right.guide, e.line.guide);
  assert.equal(right.age, 0);
  p.roof[1] = null;
  p.cable = "";
  e.line.guide.setScalar(0);
  followHooks(f, p, dt);
  assert.ok(left.tip.distanceTo(halfway) < 1e-6);
  assert.equal(right.guide.z, 54);
  assert.equal(right.age, dt);
  for (let i = 0; i < 40; i++) followHooks(f, p, dt);
  assert.deepEqual(f.takeup, [null, null]);
});

test("Q and E unspool from their own hip sockets and retract from the last visible point", () => {
  const { p } = new Run();
  const scene = new Group(),
    wires = tethers(scene),
    eye = new V(1, 2, 10);
  const hero = {
    sides: [-1, 1].map((s) => ({ s, port: { getWorldPosition: (v) => v.set(-0.3 * s, 0.9, 0) } })),
  };
  const draw = (t) => wires.draw(p, null, hero, eye, t, { add() {} }, false);
  const strands = scene.children.filter((o) => o.isMesh && !o.isInstancedMesh);
  const center = (s, j) => {
    const v = s.geometry.attributes.position;
    return new V().fromBufferAttribute(v, j * 2).lerp(new V().fromBufferAttribute(v, j * 2 + 1), 0.5);
  };
  p.cable = "roof";
  p.roof[0] = new V(-9, 11, -16);
  p.roof[1] = new V(11, 2, -21);
  p.hookTime = 0.2;
  draw(0.2);
  const solid = strands.filter((s) => s.material.blending === NormalBlending);
  assert.equal(solid.length, 2);
  for (const wire of solid)
    assert.ok(wire.material.depthWrite, "keep the wire in focus over distant rooftops");
  const byHip = solid.sort((a, b) => center(a, 0).x - center(b, 0).x);
  const end = (s) => center(s, s.geometry.attributes.position.count / 2 - 1);
  for (const i of [0, 1]) assert.ok(end(byHip[i]).distanceTo(p.roof[i]) < 0.0001);
  const q = p.roof[0];
  p.roof[0] = null;
  draw(0.24);
  assert.ok(byHip[0].visible && end(byHip[0]).distanceTo(q) > 2);
  draw(0.4);
  assert.ok(!byHip[0].visible && byHip[1].visible);
  wires.clear();
  assert.ok(scene.children.every((o) => !o.visible));
});
