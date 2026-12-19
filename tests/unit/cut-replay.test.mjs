import { test } from "node:test";
import assert from "node:assert/strict";
import { DirectionalLight, Line3, PerspectiveCamera } from "three";
import { cutTakes, scoutLens, scoutStudy } from "../../src/animation/scout-study.mjs";
import { V } from "../../src/shared.mjs";
import { trees } from "../../src/world/grove.mjs";

const lens = (take, wide) => ({ demo: 6, take, wide, clock: 0, zoom: 1, pitch: 0, yaw: 0 });

test("Each angle replays the same controls, joint and follow-through, including after rewinding", () => {
  for (const [take, clip] of cutTakes.entries()) {
    const stage = lens(take, false);
    const contacts = [];
    for (let tick = 0; tick < clip.duration * 120; tick++) {
      stage.clock = tick / 120;
      const g = scoutStudy(stage);
      for (const event of g.take())
        if (event.data?.cut) {
          const { cut } = event.data;
          assert.equal(cut.zone, clip.zone);
          assert.ok(cut.second);
          contacts.push({ tick, type: event.type, at: g.p.pos.clone() });
        }
    }
    assert.deepEqual(
      contacts.map((e) => e.type),
      [["arm"], ["wound", "topple"], ["hit"]][take],
    );
    for (const { tick, at } of contacts.reverse()) {
      stage.clock = tick / 120;
      let visits = 0;
      const g = scoutStudy(stage, () => visits++);
      assert.ok(visits > 0 && visits <= 28);
      assert.ok(g.p.pos.equals(at));
      stage.wide = true;
      assert.equal(scoutStudy(stage), g);
      assert.ok(g.p.pos.equals(at));
    }
  }
});

test("Both lenses keep contact clear of controls, tiles, canopy and the falling Titan's hand", () => {
  for (const [take, clip] of cutTakes.entries())
    for (const wide of [true, false]) {
      for (const [aspect, top, bottom] of [
        [0.38, 0.2, 0.817],
        [390 / 844, 0.2, 0.817],
        [844 / 390, 0.114, 0.712],
        [16 / 9, 0.085, 0.78],
      ]) {
        const cam = new PerspectiveCamera(46, aspect, 0.065, 800),
          key = new DirectionalLight();
        const stage = lens(take, wide);
        stage.safe = { span: bottom - top, center: (bottom + top) / 2 };
        let hits = 0;
        for (let tick = 0; tick < clip.duration * 120; tick += 2) {
          stage.clock = tick / 120;
          const prev = cam.quaternion.clone();
          const g = scoutStudy(stage),
            { center } = scoutLens(g, stage, cam, key);
          const label = [clip.label, wide ? "wide" : "close", aspect, tick].join(" ");
          if (tick) assert.ok(cam.quaternion.angleTo(prev) < 0.07, label + " lens snapped");
          const { x, y, z } = cam.position;
          assert.ok(y > g.district.surface(x, z, 0.14), label + " inside roof");
          for (const tree of trees)
            if (y <= tree.h + 1)
              assert.ok(Math.hypot(x - tree.x, z - tree.z) > tree.h * 0.415, label + " inside canopy");
          for (const k of g.take())
            if (k.data?.cut) {
              const screen = k.point.clone().project(cam);
              const y = 0.5 - 0.5 * screen.y;
              assert.ok(Math.abs(screen.x) < 0.96 && y > top && y < bottom, label + " contact hidden");
              hits++;
            }
          if (g.e.fall && !wide) {
            const view = new Line3(center, cam.position);
            for (const { at, r } of g.e.fall.contacts)
              assert.ok(
                view.closestPointToPoint(at, true, new V()).distanceTo(at) > r,
                label + " lens passed through fallen Titan",
              );
          }
        }
        assert.equal(hits, clip.hits);
      }
    }
});
