import { huntInput } from "../helpers/hunt-input.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { PerspectiveCamera } from "three";
import { Run } from "../../src/simulation.mjs";
import { V } from "../../src/shared.mjs";
import { cameraRig } from "../../src/render/camera.mjs";
import { checkStones, counterWindow, releaseAt } from "../../src/game/rival.mjs";
import { houseContact } from "../../src/animation/contact.mjs";
import { glade, course, clearingStart, forestSpawns } from "../../src/world/woodland.mjs";

const dt = 1 / 60;
test("Elderwood • a Hunt uses the clearings, while trials and the ward keep their own terrain", () => {
  const g = new Run({ forest: true });
  assert.equal(g.district.layout, glade);
  assert.deepEqual(g.p.pos, clearingStart);
  assert.equal(g.e.pos.z, forestSpawns[0][1]);
  assert.equal(new Run({ forest: true, mode: "trial" }).district.layout, course);
  for (const mode of ["swarm", "clash"]) assert.equal(new Run({ mode, forest: true }).forest, false);
  assert.equal(new Run().district.trunks, undefined);
  for (const [x, z] of forestSpawns) assert.equal(g.district.treeAt(x, z, 18), null);
});
test("Elderwood • a root, wall slide and falling body agree on the round surface of a tree", () => {
  const { district } = new Run({ forest: true });
  const tree = glade.trunks.find((t) => Math.hypot(t.x, t.z) < 10);
  const { x, z, radius: r } = tree;
  const n = new V();
  assert.equal(houseContact(tree, new V(x + r, 8, z + r), 0.2, n), 0);
  const p = new V(x + 0.6 * r, 8, z + 0.8 * r);
  assert.ok(Math.abs(houseContact(tree, p, 0.53, n) - 0.53) < 1e-6);
  assert.ok(n.distanceTo(new V(0.6, 0, 0.8)) < 1e-6);
  const v = new V(-15, 7, 0);
  const [a, b] = district.slide(p.clone().add(n), v, p.x, p.z);
  assert.equal(district.treeAt(a, b, 0.3), null);
  assert.ok(Math.abs(v.dot(n)) < 1e-6);
  assert.equal(v.y, 7);
  assert.ok(v.length() > 10);
  const hand = p.clone().addScaledVector(n, 6);
  const hook = district.cast(hand, n.clone().negate(), hand);
  assert.equal(hook.tree, tree);
  assert.ok(hook.distanceTo(p) < 1e-5);
  assert.equal(district.cast(hand, n.clone().negate(), p.clone().addScaledVector(n, -2 * r - 6)), null);
});
test("Elderwood • taking cover stops a Beast throw and cancels the guard for that rock", () => {
  const g = new Run({ forest: true, start: 5 });
  const tree = glade.trunks.find((t) => Math.hypot(t.x, t.z) < 10);
  for (const blocked of [true, false]) {
    const from = blocked ? new V(tree.x, 5, tree.z + 8) : new V(0, 5, 65);
    const to = from.clone().add(new V(0, 0, -16));
    let hits = 0;
    const shot = {
      launch: { scale: new V(0.84, 0.84, 0.84) },
      sender: g.e,
      from,
      to,
      pos: from.clone(),
      age: 0,
      duration: 0.31,
    };
    g.stones.push(shot);
    g.p.pos.copy(to);
    checkStones(g, dt, () => hits++);
    assert.equal(!!counterWindow(g, g.e), !blocked, "no parry prompt when the trunk will intercept");
    if (blocked) g.p.counter = { shot };
    checkStones(g, 0.4, () => hits++);
    assert.equal(hits, Number(!blocked));
    assert.equal(g.stones.length, 0);
    assert.equal(g.p.counter, null);
    assert.equal(g.take().filter((k) => k.type === "rock").length, 1);
    if (blocked) assert.ok(Math.abs(shot.pos.z - tree.z - tree.radius - 0.84 * 0.96) < 1e-6);
  }
});
test("Elderwood • steam punishes a missed warning and rewards a dodge in the final 340 ms", () => {
  for (const night of [false, true])
    for (const avoid of [true, false]) {
      const g = new Run({ forest: true, start: 6, night });
      for (let i = 0; i < 300 && !g.e.resolved; i++) {
        const e = g.e,
          dash = avoid && e.wind > 0 && releaseAt(e) - e.attackTime <= 0.34 && !g.p.cd;
        g.step(dt, { hook: true, dash });
      }
      assert.ok(g.e.resolved);
      assert.equal(g.p.health, avoid ? 100 : 57);
      assert.ok(g.events.some((x) => x.type === (avoid ? "evade" : "hurt")));
    }
});
test("Grapple camera • the manual setting holds bearing through a whole orbit", () => {
  for (const forest of [false, true]) {
    const g = new Run({ forest });
    g.toggleLook();
    const p = g.p;
    p.hookAssist = false;
    const [yaw, pitch] = [p.view, p.pitch];
    for (let i = 0; i < 180; i++) {
      g.step(dt, { hook: true, x: 1 });
      assert.equal(p.guided, false);
      assert.equal(p.view, yaw);
      assert.equal(p.pitch, pitch);
    }
    assert.ok(p.dist < 12);
  }
});
test("Grapple camera • untended free look holds every first approach in both arenas and orientations", () => {
  let windows = 0,
    approach = 0,
    ready = 0;
  for (const aspect of [16 / 9, 390 / 844])
    for (const forest of [false, true])
      for (let start = 0; start < 7; start++)
        for (const x of [-1, 1]) {
          const g = new Run({ forest, start });
          g.toggleLook();
          const cam = new PerspectiveCamera(65, aspect, 0.06, 450),
            lens = cameraRig(cam);
          lens.reset();
          lens.update(g);
          let saw = false;
          for (let i = 0; i < 180; i++) {
            const p = g.p;
            g.step(dt, { hook: true, x });
            lens.update(g);
            if (p.cable !== "titan" || p.hookTime < 0.14) continue;
            const n = g.e.nape.clone().project(cam);
            assert.ok(
              Math.abs(n.x) <= 0.93 && Math.abs(n.y) <= 0.92 && n.z < 1,
              `lost ${g.e.id}, side ${x}, aspect ${aspect}`,
            );
            approach++;
            if (p.ready) {
              saw = true;
              ready++;
              if (p.contact > 0.22) break;
            }
          }
          if (saw) windows++;
        }
  assert.equal(windows, 56);
  assert.ok(approach > 6000 && ready > 1200);
});
test("Elderwood • the whole roster can be cleared in either light, from every start and orbit", () => {
  let impacts = 0;
  for (const night of [false, true])
    for (let start = 0; start < 7; start++)
      for (const x of [-1, 0, 1]) {
        const g = new Run({ forest: true, night, start, scout: night && x !== 0 ? "Levi" : "Mikasa" });
        if (x !== 0) g.toggleLook();
        for (let i = 0; i < 5400 && !g.result; i++) {
          const { p } = g;
          // A constant flank takes the long arc on each pass. Spend gas
          // on a double whenever a timed run has that extra distance.
          g.step(1 / 30, huntInput(g, x, true, night && x !== 0));
          assert.ok(p.pos.y >= 0 && p.pos.y < 68);
          assert.ok(!g.district.treeAt(p.pos.x, p.pos.z, 0.1));
          impacts += g.take().filter((k) => k.type === "impact" && k.data.home?.trunk).length;
        }
        assert.equal(g.result, "won", `start ${start}, side ${x}, night ${night}`);
        assert.equal(g.defeated, 7);
      }
  assert.ok(impacts > 0);
});
