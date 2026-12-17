import { test } from "node:test";
import assert from "node:assert/strict";
import { bladeStop, bladeTime } from "../../src/game/blade.mjs";
import { Run } from "../../src/simulation.mjs";

import { approachInput } from "../helpers/hunt-input.mjs";
import { hitPart } from "../../src/animation/injury.mjs";
import { locatePart } from "../../src/game/zones.mjs";
import { roster } from "../../src/characters/blueprints.mjs";

test("The blade pose holds for one frame and accelerates into the exit without changing the timing budget", () => {
  for (const ticks of [5, 8, 12])
    for (const hz of [60, 90, 120, 144, 240]) {
      const g = {};
      bladeStop(g, ticks);
      let lost = g.freeze,
        speed = 0;
      assert.equal(g.freeze, 1 / 60);
      for (let i = 0; i < hz; i++) {
        const dt = 1 / hz,
          advance = bladeTime(g, dt);
        const rate = advance / dt;
        assert.ok(rate >= 0.25 && rate <= 1 && rate >= speed - 1e-12);
        lost += dt - advance;
        speed = rate;
      }
      assert.equal(g.bladePause, null);
      assert.ok(Math.abs(lost - ticks / 120) < 1e-10);
    }
});
test("The struck elbow starts moving during the glint and the original cut stays attached", () => {
  const g = new Run();
  const { e } = g;
  const hit = strike(g, 3);
  const fore = e.model.sides[1].fore;
  const atContact = fore.quaternion.clone();
  const pos = g.p.pos.clone();
  g.step(1 / 60);
  assert.ok(g.p.pos.equals(pos));
  g.step(2 / 60);
  assert.ok(fore.quaternion.angleTo(atContact) > 0.006);
  assert.ok(g.p.pos.distanceTo(pos) > 0.08);
  assert.equal(e.cuts[0], hit.data.cut);
  assert.equal(e.cuts.length, 1);
});

function strike(g, zone) {
  for (let tick = 0; tick < 720; tick++) {
    g.step(1 / 120, {
      ...approachInput(g),
      part: tick < zone ? 1 : 0,
      strike: g.p.ready && g.p.contact > 0.08,
    });
    const event = g.take().find((k) => ["wound", "topple", "arm", "daze", "hit", "break"].includes(k.type));
    if (event) return event;
  }
  assert.fail("No strike on " + g.e.id + " / " + zone);
}

test("A blade leaves a skin-space stroke on the contacted side, independent of camera and render rate", () => {
  for (const [start, boss] of roster.entries())
    for (let zone = 0; zone <= 5; zone++) {
      const g = new Run({ start, intro: true });
      const { e } = g;
      const k = strike(g, zone);
      const cut = e.cuts?.at(-1);
      assert.equal(cut?.zone, zone, boss.name + " / " + zone);
      assert.equal(k.data.cut, cut);
      assert.ok(Math.abs(cut.normal.dot(cut.edge)) < 1e-6);
      assert.ok(Math.abs(cut.normal.length() - 1) < 1e-6 && Math.abs(cut.edge.length() - 1) < 1e-6);
      const bone = e.model.bones[cut.bone];
      const at = cut.center.clone().sub(bone.userData.ref).applyMatrix4(bone.matrixWorld);
      assert.ok(at.distanceTo(k.point) < 1e-4);
      if (zone && zone < 5) assert.equal(Math.sign(cut.center.x), zone % 2 ? 1 : -1);
      const was = cut.center.clone();
      for (let i = 0; i < 80; i++) g.step(1 / 120, {});
      assert.ok(cut.center.equals(was));
      assert.ok(
        cut.center.clone().sub(bone.userData.ref).applyMatrix4(bone.matrixWorld).distanceTo(at) > 0.025,
      );
      assert.equal(e.cuts.length, 1);
    }
});
test("Protection, a recovering limb and an empty swing leave no phantom strokes", () => {
  const g = new Run({ start: 0 });
  g.step(0.03, { strike: true });
  assert.ok(!g.e.cuts?.length);
  g.e.covered = true;
  assert.equal(g.critical(true, 31), false);
  assert.ok(!g.e.cuts?.length);
  const s = new Run({ mode: "swarm" });
  s.p.zone = 3;
  locatePart(s.p, s.e);
  hitPart(s, { zone: 3, speed: 18 });
  hitPart(s, { zone: 3, speed: 18 });
  assert.equal(s.e.cuts?.length, 1);
  assert.ok(s.swarm.units.every((t) => t === s.e || !t.cuts?.length));
});
