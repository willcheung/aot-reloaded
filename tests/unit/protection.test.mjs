import test from "node:test";
import assert from "node:assert/strict";
import { V, rad } from "../../src/shared.mjs";
import { buildGiant, poseGiant } from "../../src/characters/giant.mjs";
import { roster } from "../../src/characters/blueprints.mjs";
import { streetTitans } from "../../src/characters/swarm-cast.mjs";
import { respond, advanceReactions } from "../../src/animation/reaction.mjs";

function impact(e, zone, sign = 1) {
  respond(
    e,
    { zone, dir: sign, force: 1, sweep: new V(sign, -0.4, 0.11).normalize(), outward: new V(0, 0, 1) },
    zone >= 3,
  );
}
function at(e, dt) {
  advanceReactions(e.pose, dt);
  poseGiant(e, 0);
}
const position = (b) => b.getWorldPosition(new V());
const cast = [...roster, ...streetTitans];

test("Eye protection follows the face across body scales and leaves the Jaw on its paws", () => {
  for (const [i, actor] of cast.entries())
    for (const sign of [-1, 1]) {
      const e = buildGiant(actor, i, 0, 0),
        m = e.model;
      impact(e, 5, sign);
      const mass = e.pose.impacts[0].mass;
      at(e, 0.08 * mass);
      assert.ok(e.pose.flinch.shock > 0.45 && !e.pose.flinch.cover);
      at(e, 0.52 * mass);
      const { side, cover } = e.pose.flinch;
      assert.ok(cover > 0.87 && e.pose.flinch.kind === "face");
      if (e.low) {
        for (const limb of m.sides) assert.ok(position(limb.hand).y < e.h * 0.13);
        continue;
      }
      const near = m.sides[+(side > 0)],
        far = m.sides[+(side < 0)];
      const palm = position(near.hand);
      const ratio = palm.distanceTo(e.face) / (m.root.scale.y * m.scale * m.profile.head);
      assert.ok(ratio > 1.12 && ratio < 3.35, actor.id + " wrist to skull " + ratio);
      assert.ok(palm.y > position(far.hand).y, actor.id);
      if (e.id === "war") assert.equal(side, -1);
      at(e, 1.01 * mass);
      assert.equal(e.pose.flinch, null);
    }
});

test("Both wrists meet below the damaged forearm without collapsing into a single point", () => {
  for (const [i, actor] of cast.entries()) {
    if (["jaw", "war"].includes(actor.id)) continue;
    for (const zone of [3, 4]) {
      const e = buildGiant(actor, i, 0, 0),
        m = e.model;
      impact(e, zone);
      at(e, 0.73 * e.pose.impacts[0].mass);
      const unit = m.scale * m.profile.hand * m.root.scale.y;
      const a = position(m.sides[zone === 3 ? 1 : 0].hand),
        b = position(m.sides[zone === 3 ? 0 : 1].hand);
      const distance = a.distanceTo(b) / unit;
      assert.ok(distance > 1.49 && distance < 3.91, actor.id + " " + zone + " " + distance);
      assert.ok(a.y > b.y && a.y > position(m.bones.hips).y, actor.id + " " + zone);
    }
  }
});

test("Another impact releases a moving brace without flipping the elbow or forearm", () => {
  for (const [i, actor] of cast.entries()) {
    const e = buildGiant(actor, i, 0, 0);
    const before = new Map();
    for (let t = 0; t < 191; t++) {
      if (!t) impact(e, 3);
      if (t === 76) impact(e, 5, -1);
      e.walk = 0.67;
      e.phase = t * 0.031;
      at(e, 1 / 120);
      for (const limb of e.model.sides)
        for (const b of [limb.arm, limb.fore, limb.hand]) {
          const prev = before.get(b);
          if (prev) {
            const delta = prev.angleTo(b.quaternion) / rad;
            assert.ok(delta < 20, actor.id + " " + t + " " + b.name + " " + delta);
            prev.copy(b.quaternion);
          } else before.set(b, b.quaternion.clone());
        }
    }
  }
});

test("After a partial knee hit the next weight transfer loads the wounded side, then clears", () => {
  const e = buildGiant(roster[0], 0, 0, 0);
  function yieldAt(phase) {
    const baseline = buildGiant(roster[0], 0, 0, 0);
    for (const a of [e, baseline]) {
      a.walk = 1;
      a.phase = phase;
      poseGiant(a, 0);
    }
    return baseline.model.bones.hips.position.y - e.model.bones.hips.position.y;
  }
  impact(e, 1);
  at(e, 0.82);
  assert.ok(yieldAt(Math.PI) > yieldAt(0) + 0.033);
  at(e, 1.15);
  assert.ok(Math.abs(yieldAt(Math.PI)) < 1e-6);
});
