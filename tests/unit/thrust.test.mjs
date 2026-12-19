import { test } from "node:test";
import assert from "node:assert/strict";
import { V } from "../../src/shared.mjs";
import { Run } from "../../src/simulation.mjs";
import { dashGas } from "../../src/game/traversal.mjs";
import { loadThrust, driveThrust, trimThrust } from "../../src/game/thrust.mjs";

test("A lateral burst ramps up with gas and dodge protection on the same press", () => {
  const g = new Run(),
    { p } = g;
  p.free = true;
  p.pos.y = 33;
  p.ground = false;
  p.vel.set(-20, 0, -20);
  const start = p.pos.clone(),
    tank = p.gas;
  const target = new V(-20 + 60 * 0.81, 6.8, -20 * 0.19);
  let peak = 0;
  for (let i = 0; i < 21; i++) {
    const last = p.vel.clone();
    g.step(1 / 120, { dash: !i, x: 1 });
    if (!i) {
      assert.ok(p.invuln && p.dash && p.boost);
      assert.ok(p.vel.x > -15 && p.vel.x < 0, "retain some incoming momentum on the first tick");
      assert.equal(tank - p.gas, dashGas);
    }
    if (i === 3) assert.ok(p.vel.x > 23, "a reversal responds within two 60 Hz frames");
    peak = Math.max(peak, p.vel.distanceTo(last));
  }
  assert.equal(p.thrust, null);
  assert.ok(peak < 19);
  const y = target.y - (23 * 21) / 120;
  assert.ok(p.vel.distanceTo(target.clone().setY(y)) < 1e-8);
  const arc = target.clone().multiplyScalar(21 / 120);
  arc.y -= (23 * 21 * 22) / (2 * 120 ** 2);
  assert.ok(p.pos.clone().sub(start).distanceTo(arc) < 1e-8);
  assert.equal(g.take().filter((e) => e.type === "dash").length, 1);
});

test("Gas thrust integrates to the same displacement through uneven ticks", () => {
  const start = new V(8, 6, -32),
    exit = new V(-21, 8, -5);
  const p = { vel: start.clone(), dash: 0.17 };
  const distance = new V();
  loadThrust(p, exit);
  let t = 0;
  while (t < 0.2) {
    const dt = 0.0038 + 0.002 * Math.cos(38 * t);
    driveThrust(p, dt);
    distance.addScaledVector(p.vel, dt);
    t += dt;
  }
  assert.ok(distance.distanceTo(exit.clone().multiplyScalar(t)) < 1e-7);
  assert.ok(p.vel.distanceTo(exit) < 1e-7);
});

test("An interrupted burst cannot restore velocity into a wall or outlive a launch", () => {
  const p = { vel: new V(), dash: 0.17 };
  loadThrust(p, new V(30, 7, -9));
  driveThrust(p, 1 / 120);
  const incoming = p.vel.clone();
  p.vel.x = 0;
  trimThrust(p, incoming);
  driveThrust(p, 1 / 120);
  assert.equal(p.vel.x, 0);
  assert.ok(p.vel.z < incoming.z);
  const stop = p.vel.clone();
  p.stun = 0.1;
  driveThrust(p, 1 / 120);
  assert.equal(p.thrust, null);
  assert.ok(stop.equals(p.vel));
});
