import { test } from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { clearedSwipe, counterWindow, oppose, releaseAt, startWind } from "../../src/game/rival.mjs";

test("Reeling above a low roundhouse keeps the line, while running into the sweep still hurts", () => {
  for (const forest of [false, true]) {
    for (const hz of [30, 60, 120]) {
      for (const reel of [true, false]) {
        const g = new Run({ start: 1, forest });
        const { e, p } = g;
        let clear = false;
        for (let i = 0; i < 6 * hz && !e.resolved; i++) {
          if (e.wind && releaseAt(e) - e.attackTime < 0.34) {
            assert.equal(counterWindow(g, e), null);
            clear = clearedSwipe(p, e, releaseAt(e) - e.attackTime);
          }
          g.step(1 / hz, reel && e.wind ? { hook: true } : { z: 1 });
        }
        const events = g.take().map((ev) => ev.type);
        assert.equal(events.filter((type) => type === "warn").length, 1);
        assert.equal(events.filter((type) => type === "pulse").length, 1);
        assert.equal(p.health, reel ? 100 : 70, `forest=${forest}, ${hz} Hz, reel=${reel}`);
        assert.equal(events.includes("hurt"), !reel);
        assert.equal(clear, reel);
        if (reel) {
          assert.ok(p.pos.y > e.target.y + 8);
          assert.equal(p.cable, "titan");
          assert.equal(p.hooked, e);
        }
      }
    }
  }
});

// Hold the aim steady through the wind-up, then sample a different
// point around the Titan for the final tick of the kick.
function intercept(height, move, yaw = 0) {
  const g = new Run({ start: 1, forest: true });
  const { e, p } = g;
  p.pos.copy(e.pos);
  e.yaw = yaw;
  p.pos.x += 9 * Math.sin(yaw);
  p.pos.z += 9 * Math.cos(yaw);
  p.pos.y = height;
  const mark = p.pos.clone();
  mark.y += 0.91;
  startWind(g, e, mark, e.delay);
  const dt = 1 / 120;
  for (let i = 0; i < 300 && !e.resolved; i++) {
    if (releaseAt(e) - e.attackTime <= dt) move(p, e);
    g.time += dt;
    oppose(g, dt);
  }
  assert.ok(e.resolved);
  assert.deepEqual(e.target, mark);
  return g;
}

test("A roundhouse catches a crossing in front but clears a rear pass or a dive underneath", () => {
  for (const height of [0, 13]) {
    for (const yaw of [0, Math.PI / 2, -2.9]) {
      for (const [forward, across, health] of [
        [-8, 0, 100],
        [0, 8, 100],
        [0, -8, 100],
        [8, 2, 70],
        [8, -2, 70],
      ]) {
        const g = intercept(
          height,
          (p, e) => {
            p.pos.x = e.pos.x + e.dir.x * forward + e.dir.z * across;
            p.pos.z = e.pos.z + e.dir.z * forward - e.dir.x * across;
          },
          yaw,
        );
        assert.equal(g.p.health, health, [height, yaw, forward, across].join(", "));
      }
    }
  }
  const duck = intercept(13, (p) => {
    p.pos.y = 0;
  });
  assert.equal(duck.p.health, 100);
});

test("The roundhouse cue clears behind the pivot and returns for a fast approach", () => {
  intercept(8, (p, e) => {
    p.cable = "titan";
    p.hooked = e;
    p.pos.z = e.pos.z - 6;
    p.vel.set(0, 0, 0);
    assert.ok(clearedSwipe(p, e, 0.2));
    p.vel.z = -35;
    assert.ok(clearedSwipe(p, e, 0.2));
    p.vel.z = 35;
    assert.ok(!clearedSwipe(p, e, 0.2));
    p.pos.z = e.pos.z + 1;
    p.pos.x = e.pos.x + 8;
    p.vel.set(35, 0, 0);
    assert.ok(clearedSwipe(p, e, 0.2));
    p.vel.x = -35;
    assert.ok(!clearedSwipe(p, e, 0.2));
  });
});

test("Only a working hand can catch a close pass during the high kick backswing", () => {
  for (const trial of ["contact", "clear", "injury"]) {
    const g = intercept(17, (p, e) => {
      p.pos.copy(e.palm);
      p.pos.y -= 0.91;
      assert.ok(p.pos.clone().sub(e.pos).dot(e.dir) < -1);
      if (trial === "clear") p.pos.addScaledVector(e.dir, -3);
      if (trial === "injury") {
        e.refractory = new Float32Array(6);
        e.refractory[3] = 1;
      }
    });
    assert.equal(g.p.health, trial === "contact" ? 70 : 100, trial);
  }
});

test("Only the actual raised knee can catch a scout above the boot's path", () => {
  for (const across of [0, 7]) {
    const g = intercept(0, (p, e) => {
      p.pos.setFromMatrixPosition(e.model.sides[1].shin.matrixWorld);
      p.pos.y -= 0.91;
      p.pos.x += across;
    });
    assert.equal(g.p.health, across ? 100 : 70);
  }
});

test("The dodge cue returns if the grapple dives back through a low kick before release", () => {
  const g = new Run({ start: 1 });
  const { p, e } = g;
  for (let i = 0; i < 600 && (!e.wind || releaseAt(e) - e.attackTime > 0.1); i++)
    g.step(1 / 120, e.wind ? { hook: true } : { z: 1 });
  const remaining = releaseAt(e) - e.attackTime;
  assert.ok(remaining > 0 && remaining <= 0.1);
  assert.ok(clearedSwipe(p, e, remaining));
  // The reel has already carried the pilot behind the pivot. Diving
  // there is safe. Repeat directly over the committed line of attack.
  assert.ok(p.pos.clone().sub(e.pos).dot(e.dir) < -3);
  p.vel.y = -30;
  assert.ok(clearedSwipe(p, e, remaining));
  p.pos.x = e.target.x;
  p.pos.z = e.target.z;
  p.vel.y = 0;
  assert.ok(clearedSwipe(p, e, remaining));
  p.vel.y = -30;
  assert.ok(!clearedSwipe(p, e, remaining));
  p.vel.y = 0;
  p.hooked = null;
  assert.ok(!clearedSwipe(p, e, remaining));
});
