import { test } from "node:test";
import assert from "node:assert/strict";
import { Line3 } from "three";
import { Run } from "../../src/simulation.mjs";
import { V, pi } from "../../src/shared.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { scoutPose } from "../../src/animation/scout-pose.mjs";
import { roster } from "../../src/characters/blueprints.mjs";
import { suit } from "../../src/characters/costume.js";

const start = roster.findIndex((b) => b.id === "jaw");
const world = (joint) => joint.getWorldPosition(new V());

// Project into the moving chest, using the widest shoulder and
// deepest pectoral rings in forms.js as an upper-back envelope.
function clearBack({ bones, root, profile, scale }, joint, radius, tick) {
  const { chest } = bones;
  const p = chest
    .worldToLocal(world(joint))
    .add(chest.userData.ref)
    .multiplyScalar(1 / scale);
  const [, neck, , rib] = profile.joints;
  const y = profile.bottom - p.y;
  if (y < neck || y > rib) return;
  const [width, pec] = profile.body;
  const depth = 0.58 * pec;
  const gap = (Math.hypot((p.x * depth) / width, p.z) - depth) * scale * root.scale.x;
  assert.ok(gap > radius, joint.name + " inside the upper back at " + tick);
}

function cross(night, x, press = 0, single = false) {
  const g = new Run({ mode: "hunt", start, night, scout: "Levi" });
  const { p, e } = g;
  if (single) e.hp = 1;
  const m = rig("rider");
  m.root.add(m.bones.hips);
  m.root.scale.setScalar(m.profile.height / 1.8);
  suit(m);
  const hits = [];
  let gas;
  for (let i = 0; i < 540; i++) {
    const prev = p.vel.clone();
    g.step(1 / 120, { hook: i < press, skill: i === press ? 2 : 0, x });
    const events = g.take();
    if (events.some((ev) => ev.type === "skill")) gas = p.gas;
    if (!p.pass) {
      if (!hits.length) continue;
      assert.ok(Math.abs(Math.hypot(p.vel.x, p.vel.z) - 23) < 1e-6);
      assert.equal(p.vel.y, 9);
      break;
    }
    const t = p.pass.progress;
    if (t < 0.24) continue;
    if (p.pass.double && t > 0.31 && t < 0.8) {
      assert.ok(p.vel.length() > 5, "stalled over the far shoulder at " + i);
      assert.ok(p.vel.angleTo(prev) < 0.45, "reversed at touchdown at " + i);
      assert.ok(p.vel.distanceTo(prev) < 6, "snapped to neck velocity at " + i);
    }
    m.root.position.copy(p.pos);
    m.root.rotation.set(0, pi - p.yaw, 0);
    scoutPose(m, g.time, pilotMotion(p));
    m.root.updateMatrixWorld(true);
    clearBack(e.model, m.bones.chest, 0.16, i);
    clearBack(e.model, m.bones.head, 0.12, i);
    for (const s of m.sides) {
      clearBack(e.model, s.hand, 0.056, i);
      clearBack(e.model, s.fore, 0.06, i);
      clearBack(e.model, s.shin, 0.08, i);
      clearBack(e.model, s.foot, 0.08, i);
    }
    for (const hit of events) {
      if (hit.type !== "hit" && hit.type !== "break") continue;
      const lead = p.pass.dir * (hits.length ? -1 : 1);
      const hand = m.sides.find((s) => s.s === lead);
      const blade = new Line3(world(hand.blade), world(hand.tip));
      const closest = blade.closestPointToPoint(hit.point, true, new V());
      assert.ok(closest.distanceTo(hit.point) < 0.13, "missed the spark at " + i);
      assert.equal(p.gas, gas);
      hits.push(i);
    }
  }
  assert.equal(g.precise, press ? 1 : 0);
  return hits;
}

test("Crosscut clears Jaw's upper back and keeps both edges on target across a pounce", () => {
  assert.deepEqual(cross(false, -1), [229, 299]);
  assert.deepEqual(cross(false, 1), [231, 301]);
  assert.deepEqual(cross(true, -1), [247, 317]);
  assert.deepEqual(cross(true, 1), [250, 320]);
});

test("late Crosscut reaches a deep crouch and carries through a landing between cuts", () => {
  assert.deepEqual(cross(false, 1, 286), [318, 388]);
  assert.deepEqual(cross(false, 1, 376), [408, 478]);
});

test("a single finishing cut clears Jaw's ribs on the way out", () => {
  // The wounded Jaw ducks into its pounce, delaying the approach.
  assert.deepEqual(cross(true, -1, 0, true), [256]);
  assert.deepEqual(cross(true, 1, 0, true), [256]);
});
