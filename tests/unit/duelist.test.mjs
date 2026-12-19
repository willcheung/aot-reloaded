import { test } from "node:test";
import assert from "node:assert/strict";
import { PerspectiveCamera } from "three";
import { Run } from "../../src/simulation.mjs";
import { cameraRig } from "../../src/render/camera.mjs";
import { stoneFrame, stonePose } from "../../src/animation/boulder.mjs";
import { V } from "../../src/shared.mjs";

const dt = 1 / 120;
function observe(rival, n = 126) {
  const g = new Run({ mode: "clash", start: rival === 0 ? 3 : 0, rival });
  for (let i = 0; i < n; i++) g.step(dt);
  return g.e;
}

test("A flanking approach, direct charge, technical pivot and ranged set-up read differently before contact", () => {
  const jaw = observe(2),
    armor = observe(3),
    female = observe(1),
    beast = observe(5),
    war = observe(4),
    tall = observe(6);
  assert.ok(Math.abs(jaw.pos.x) > 5 && Math.abs(armor.pos.x) < 0.025);
  assert.ok(female.pos.x > 4 && female.pos.x * jaw.pos.x < 0);
  assert.ok(beast.pos.z < armor.pos.z - 2.5 && beast.pos.z < war.pos.z - 2);
  assert.ok(tall.vel.length() < 8 && tall.timeout > jaw.timeout);
});

test("Female reads the first jab after it leaves guard. The next one gets through", () => {
  const g = new Run({ mode: "clash", start: 0, rival: 1 });
  const events = [];
  for (let i = 0; i < 251; i++) {
    g.step(dt, { z: 1, strike: i === 110 || i === 190 });
    if (i === 111) assert.ok(!g.e.brace, "guard anticipated the button");
    for (const event of g.take()) if (event.type === "hit" || event.type === "block") events.push(event);
  }
  assert.deepEqual(
    events.map((e) => e.type),
    ["block", "hit"],
  );
  assert.ok(events[0].number < events[1].number);
});

test("Attack pursues a three-punch combination with a break before the next heavy", () => {
  const g = new Run({ mode: "clash", start: 3, rival: 0 });
  const landed = [];
  for (let i = 0; i < 1100; i++) {
    g.step(dt);
    for (const event of g.take()) if (event.type === "hurt" && g.e.light) landed.push(g.e.link);
  }
  assert.deepEqual(landed.slice(0, 3), [1, 2, 3]);
});

test("A throwing arm can rise into view and release without hiding its opponent behind the shoulder", () => {
  // Keep checking a long flight as well as the opening throw caught at forehead height.
  for (const [z, minFlight] of [
    [-14, 8],
    [-41, 25],
  ]) {
    for (const aspect of [16 / 9, 960 / 1080, 390 / 844]) {
      const g = new Run({ mode: "clash", start: 5, rival: 3 });
      g.e.pos.z = z;
      const cam = new PerspectiveCamera(60, aspect, 0.065, 800),
        lens = cameraRig(cam);
      const rock = stoneFrame();
      let flight = 0;
      for (let i = 0; i < 140; i++) {
        g.step(1 / 60, { heavy: i === 0 });
        lens.update(g);
        if (g.you.wind > 0.53 && !g.you.resolved) {
          stonePose(g.you.model, rock);
          const centre = rock.position.clone().project(cam);
          const radius =
            (rock.scale.y * cam.projectionMatrix.elements[5]) /
            -rock.position.clone().applyMatrix4(cam.matrixWorldInverse).z;
          assert.ok(Math.abs(centre.x) + radius / aspect < 1 && Math.abs(centre.y) + radius < 1);
        }
        if (g.stones.length) {
          const a = g.you.heart.clone().project(cam),
            b = g.e.heart.clone().project(cam);
          const projectile = new V().copy(g.stones[0].pos).project(cam);
          assert.ok(Math.abs(a.x - b.x) * aspect > 0.17, "merged shoulders");
          assert.ok(Math.abs(projectile.x) < 0.96 && Math.abs(projectile.y) < 0.94);
          flight++;
        }
      }
      assert.ok(flight >= minFlight);
      assert.equal(g.hits, 1);
    }
  }
});
