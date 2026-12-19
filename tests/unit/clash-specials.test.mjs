import { test } from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { V, clamp, deltaAngle } from "../../src/shared.mjs";
import { ballDistance } from "../../src/characters/foot-shape.mjs";
import { frontTips } from "../../src/characters/claw-shape.mjs";
import { cancel, poseGiant } from "../../src/characters/giant.mjs";
import { minSpace, reach } from "../../src/game/striking.mjs";
import { specialContact } from "../../src/game/strike-contact.mjs";
import { contactHull } from "../../src/world/checks.mjs";

const dt = 1 / 120;

function stationary(start, rival, spacing = minSpace, yaw = Math.PI) {
  const g = new Run({ mode: "clash", start, rival });
  const { you: a, e: b } = g;
  a.pos.z = spacing(a, b);
  a.yaw = yaw;
  b.pos.z = 0;
  b.stun = 4;
  poseGiant(a, 0);
  poseGiant(b, 0);
  return g;
}

function gap(point, part) {
  const offset = point.clone().sub(part.at);
  const t = clamp(offset.dot(part.line) / part.span, 0, 1);
  return offset.addScaledVector(part.line, -t).length() - part.r;
}

// Check the emitted spot against the passive collision hulls independently
// of the strike solver. The long claws extend beyond the wrist capsule.
function verifyImpact(a, b, point) {
  const id = a.id + " vs " + b.id;
  const surface = contactHull(b).some((part) => Math.abs(gap(point, part)) < 1e-5);
  assert.ok(surface, id + " missed the receiving surface");
  let distance = Infinity;
  for (const part of contactHull(a)) {
    const limb = part.limb;
    const edge = a.low
      ? part.start === a.model.bones.head || (!limb?.leg && part.distal)
      : limb?.s === 1 && limb.leg === (a.id === "female") && (part.distal || a.id === "armored");
    if (edge) distance = Math.min(distance, gap(point, part));
  }
  if (a.low) {
    for (const paw of a.model.sides)
      for (const [x, z] of frontTips) {
        const tip = new V(x * paw.s, -110, z)
          .multiplyScalar(a.model.scale)
          .applyMatrix4(paw.hand.matrixWorld);
        distance = Math.min(distance, point.distanceTo(tip));
      }
  }
  assert.ok(distance < 0.04 * a.h, id + " hit " + distance + " m from the striking limb");
}

test("Attack's opening sweep misses Colossal without a hit, freeze or knockback", () => {
  const g = new Run({ mode: "clash", start: 0, rival: 6 });
  let swings = 0;
  for (let i = 0; i < 222; i++) {
    g.step(dt, { heavy: i === 0 });
    for (const event of g.take()) {
      if (event.type === "swing") swings++;
      assert.ok(!["block", "hit", "pulse", "break"].includes(event.type));
    }
    assert.equal(g.freeze, 0);
    assert.equal(g.e.knock.length(), 0);
  }
  assert.deepEqual([g.e.hp, g.hits, g.score, swings], [100, 0, 0, 1]);
});

test("Every physical special makes one real contact at close range and at ordinary reach", () => {
  for (const spacing of [minSpace, reach])
    for (let start = 0; start < 4; start++)
      for (let rival = 0; rival < 7; rival++) {
        if (rival === start) continue;
        const g = stationary(start, rival, spacing);
        const { you: a, e: b } = g;
        const damage = [20, 18, 17, 21][start];
        // A previous cross must not switch the signature move to the left.
        if (spacing === reach) a.link = 2;
        for (let i = 0; i < 260; i++) {
          g.step(dt, { heavy: i === 0 });
          for (const event of g.take()) {
            if (event.type !== "hit") continue;
            assert.equal(event.number, damage);
            verifyImpact(a, b, event.point);
            // Keep the same range and aiming point, but lift the target.
            b.model.root.position.y += 80;
            b.model.root.updateMatrixWorld(true);
            assert.equal(specialContact(a, b), null);
            b.model.root.position.copy(b.pos);
            b.model.root.updateMatrixWorld(true);
          }
        }
        assert.deepEqual([g.hits, b.hp], [1, 100 - damage], a.id + " vs " + b.id);
      }
});

test("Female turns onto a rear target, plants the supporting toes and follows through", () => {
  const g = stationary(1, 0, minSpace, 0);
  const { you: a, e: b } = g;
  const foot = a.model.sides[0].foot;
  let pivot;
  for (let i = 0; i < 200; i++) {
    const yaw = a.yaw;
    g.step(dt, { heavy: i === 0 });
    assert.ok(Math.abs(deltaAngle(yaw, a.yaw)) <= 5.41 * dt, "turn snapped");
    if (a.smash <= 0 || a.smash > 0.55) continue;
    const toes = new V(0, -foot.userData.ref.y, ballDistance(a.model)).applyMatrix4(foot.matrixWorld);
    pivot ??= toes;
    assert.ok(Math.abs(toes.y) < a.h * 0.006 && pivot.distanceTo(toes) < a.h * 0.006, "sliding pivot");
    for (const event of g.take()) if (event.type === "hit") verifyImpact(a, b, event.point);
  }
  assert.ok(pivot && Math.cos(a.yaw) < -0.98 && g.hits === 1);
});

test("One guard or dodge consumes the full melee window", () => {
  for (const evade of [false, true]) {
    const g = evade ? stationary(0, 1) : new Run({ mode: "clash", start: 0, rival: 1 });
    if (evade) g.e.invuln = 1.28;
    const events = [];
    for (let i = 0; i < 214; i++) {
      g.step(dt, { heavy: i === 0 });
      for (const event of g.take())
        if (["hit", "block", "evade"].includes(event.type)) events.push(event.type);
    }
    assert.deepEqual(events, [evade ? "evade" : "block"]);
    assert.equal(g.e.hp, evade ? 100 : 95);
  }
});

test("Stopping a shoulder rush at Colossal's knee releases its step gradually", () => {
  const g = stationary(3, 6);
  const { you: a, e: b } = g;
  for (let i = 0; i < 200 && a.smash < 0.5; i++) g.step(dt, { heavy: i === 0 });
  const tight = a.pos.distanceTo(b.pos);
  assert.ok(tight < minSpace(a, b) - 1);
  cancel(a, 0.5);
  a.vel.set(0, 0, 0);
  g.step(dt);
  assert.ok(a.pos.distanceTo(b.pos) < tight + 0.12);
  for (let i = 0; i < 30; i++) g.step(dt);
  assert.ok(a.pos.distanceTo(b.pos) >= minSpace(a, b) - 1e-6 && !g.hits);
});
