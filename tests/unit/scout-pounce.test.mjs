import { test } from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { V, pi } from "../../src/shared.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { scoutPose } from "../../src/animation/scout-pose.mjs";
import { facing } from "../../src/characters/giant.mjs";
import { approachInput } from "../helpers/hunt-input.mjs";

test("a night cut rises over Jaw's hips before turning down into the nape", () => {
  for (const [dir, precise, hitTick] of [
    [-1, false, 262],
    [-1, true, 279],
    [1, false, 266],
    [1, true, 277],
  ]) {
    const g = new Run({ start: 2, intro: true, night: true }),
      { p, e } = g;
    const m = rig("rider");
    m.root.add(m.bones.hips);
    m.root.scale.setScalar(m.profile.height / 1.8);
    let cut,
      previous,
      samples = 0;
    for (let i = 0; i <= hitTick + 6; i++) {
      const strike = p.ready && (precise ? p.precision : p.contact >= 0.05);
      g.step(1 / 120, { ...approachInput(g, dir), strike });
      if (g.take().some((event) => event.data?.cut)) cut ??= i;
      if (i < hitTick - 20) continue;
      m.root.position.copy(p.pos);
      m.root.rotation.set(0, pi - p.yaw, 0);
      scoutPose(m, g.time, pilotMotion(p));
      const belt = m.bones.hips.getWorldPosition(new V());
      if (previous) assert.ok(belt.distanceTo(previous) < 0.41, "abrupt turn at " + i);
      previous = belt;
      const hip = e.model.bones.hips.getWorldPosition(new V());
      const forward = facing(e.yaw),
        right = facing(e.yaw + pi / 2);
      // At the center of the haunches, require a clear arc around the
      // elliptical hip section. The flanks leave room for a wider pass.
      function check(point) {
        const delta = point.sub(hip);
        if (Math.abs(delta.dot(right)) >= 0.84) return;
        samples++;
        assert.ok(Math.hypot(delta.dot(forward), 0.91 * delta.y) > 0.95, "buried in hip at " + i);
      }
      for (const joint of [m.bones.hips, m.bones.chest, m.bones.head]) check(joint.getWorldPosition(new V()));
      for (const b of m.sides) {
        for (const joint of [b.hand, b.fore, b.shin, b.foot]) check(joint.getWorldPosition(new V()));
        check(b.foot.localToWorld(new V(0, -83, 97).multiplyScalar(m.scale)));
      }
    }
    assert.equal(cut, hitTick);
    assert.equal(g.precise, +precise);
    assert.ok(samples > 20);
  }
});
