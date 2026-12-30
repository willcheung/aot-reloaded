import { test } from "node:test";
import assert from "node:assert/strict";
import { Plane } from "three";
import { Run } from "../../src/simulation.mjs";
import { V, pi } from "../../src/shared.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { scoutPose } from "../../src/animation/scout-pose.mjs";
import { roster } from "../../src/characters/blueprints.mjs";

// At the Colossal's upper back the collar and shoulder rings are
// fully weighted to the chest. Use their posterior tangent from forms.js
// so the test follows the animated skin independently of the cable.
function shoulderPlane({ profile, bones, scale }) {
  const [, neck, shoulder] = profile.joints;
  const [, pec] = profile.body;
  const collar = (neck + shoulder) / 2;
  const { chest } = bones;
  const point = new V(0, profile.bottom - collar, -0.45 * pec)
    .multiplyScalar(scale)
    .sub(chest.userData.ref)
    .applyMatrix4(chest.matrixWorld);
  const normal = new V(0, (0.52 - 0.45) * pec, collar - shoulder).transformDirection(chest.matrixWorld);
  return new Plane().setFromNormalAndCoplanarPoint(normal, point);
}

test("Crosscut keeps both hands and boots clear of the heaving back on both cuts", () => {
  const m = rig("rider");
  m.root.add(m.bones.hips);
  m.root.scale.setScalar(m.profile.height / 1.8);
  const samples = [
    [m.bones.hips, 0.15],
    [m.bones.chest, 0.16],
    [m.bones.head, 0.12],
    ...m.sides.flatMap((s) => [
      [s.hand, 0.056],
      [s.fore, 0.06],
      [s.shin, 0.08],
      [s.foot, 0.08],
    ]),
  ];
  const start = roster.findIndex((b) => b.id === "colossal");
  for (const x of [-1, 1]) {
    const g = new Run({ start, night: true, mode: "hunt", scout: "Levi" });
    const { p, e } = g;
    const hits = [];
    for (let i = 0; i < 435; i++) {
      const old = p.vel.clone();
      g.step(1 / 120, { x, skill: i === 0 ? 2 : 0 });
      if (g.take().some((c) => c.type === "hit")) hits.push(i);
      if (!p.pass) continue;
      const t = p.pass.progress;
      if (t > 0.31 && t < 0.8) {
        assert.ok(p.vel.length() > 6, "stalled in the turn at " + i);
        assert.ok(p.vel.distanceTo(old) < 5, "velocity jump at " + i);
      }
      if (!((t >= 2 / 7 && t < 0.55) || (t > 0.83 && t < 0.92))) continue;
      m.root.position.copy(p.pos);
      m.root.rotation.set(0, pi - p.yaw, 0);
      scoutPose(m, g.time, pilotMotion(p));
      m.root.updateMatrixWorld(true);
      const plane = shoulderPlane(e.model);
      for (const [joint, radius] of samples) {
        const gap = plane.distanceToPoint(joint.getWorldPosition(new V())) - radius;
        assert.ok(gap > 0, joint.name + " through shoulder at " + i + " by " + -gap);
      }
    }
    assert.deepEqual(hits, x < 0 ? [330, 400] : [334, 404]);
  }
});

test("a late Crosscut stays in the nape lane as the opponent turns side-on", () => {
  const start = roster.findIndex((b) => b.id === "attack");
  const g = new Run({ start, night: true, mode: "hunt", scout: "Levi" });
  const hits = [];
  let gas;
  for (let i = 0; i < 380; i++) {
    g.step(1 / 120, { hook: i < 215, skill: i === 215 ? 2 : 0, x: -1 });
    for (const ev of g.take()) {
      if (ev.type === "skill") gas = g.p.gas;
      if (ev.type === "hit" || ev.type === "break") {
        assert.equal(g.p.gas, gas);
        assert.ok(Math.abs(g.p.angle) > 2.07);
        hits.push(i);
      }
    }
  }
  assert.deepEqual(hits, [273, 343]);
  assert.equal(g.precise, 0);
});
