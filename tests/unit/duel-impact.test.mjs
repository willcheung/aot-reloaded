import { test } from "node:test";
import assert from "node:assert/strict";
import { giant } from "../../src/characters/giant.mjs";
import { receiveBlow, advanceBlows, recoilBody } from "../../src/animation/duel-impact.mjs";
import { V, pi } from "../../src/shared.mjs";
import { strikeContact } from "../../src/game/strike-contact.mjs";
import { Run } from "../../src/simulation.mjs";
import { contact, minSpace } from "../../src/game/striking.mjs";
const dt = 1 / 120;

function hit({ index = 0, blocked = false, side = 1, height = 0.85, at = 0.07 } = {}) {
  const target = giant(index, 0, 0);
  const attacker = giant(1, 0, 12, pi);
  const { pose, model, h } = target;
  const b = model.bones;
  attacker.link = 3;
  const before = { head: b.head.rotation.x, hips: b.hips.position.y, turn: b.chest.rotation.y };
  receiveBlow(target, attacker, new V(0.06 * side, height, 0.08).multiplyScalar(h), false, blocked);
  const a = pose.blows[0];
  advanceBlows(pose, at * a.tempo);
  recoilBody(model, pose);
  return {
    target,
    attacker,
    a,
    head: b.head.rotation.x - before.head,
    drop: before.hips - b.hips.position.y,
    turn: b.chest.rotation.y - before.turn,
  };
}

test("All seven fighters make contact with the live skin and cannot hit an empty guard point", () => {
  for (let start = 0; start < 7; start++) {
    const g = new Run({ mode: "clash", start, rival: start === 3 ? 0 : 3 });
    const { you: a, e: b } = g;
    b.timeout = 200;
    for (let i = 0; i < 250 && a.light < 0.406; i++) g.step(dt, { z: 1, strike: i === 150 });
    assert.ok(a.light > 0.4 && a.light < 0.43);
    const site = strikeContact(a, b);
    assert.ok(site && site.distanceTo(a.pose.contact) < 0.08 * a.h, a.id + " missed the live target");
    // Keep range, heading and the attacker's aim intact while lifting
    // the receiving mesh, as in a spire launch.
    b.model.root.position.y += 70;
    b.model.root.updateMatrixWorld(true);
    assert.equal(strikeContact(a, b), null);
  }
});

test("A hook turns the head first, a low strike loads the hips and opposite contacts mirror", () => {
  const high = hit(),
    low = hit({ height: 0.24 }),
    left = hit({ side: -1 });
  assert.ok(high.head < -0.21 && Math.abs(low.head) < 0.03);
  assert.ok(high.turn * left.turn < 0);
  assert.ok(hit({ height: 0.24, at: 0.2 }).drop > hit({ at: 0.2 }).drop * 1.8);
  assert.ok(high.a.phase.snap > high.a.phase.ribs && high.a.phase.ribs > high.a.phase.catch);
  assert.ok(hit({ at: 0.135 }).turn > high.turn);
});

test("A live guard reduces and shortens a blow, while a heavier body yields slowly", () => {
  const { a } = hit(),
    deflect = hit({ blocked: true }).a,
    tall = hit({ index: 6 }).a;
  assert.ok(deflect.force < 0.6 * a.force && deflect.tempo < a.tempo);
  assert.ok(tall.force < a.force && tall.tempo > a.tempo);
});

test("A subsequent hit blends the old impulse off, preserving its orientation through a turn", () => {
  const { a, target, attacker } = hit();
  const { pose } = target;
  target.yaw += pi;
  receiveBlow(target, attacker, new V(0, 14, 0), true, false);
  assert.equal(pose.blows.length, 2);
  assert.ok(a.push > 0.9 && pose.blows[1].push < -0.9);
  advanceBlows(pose, 0.07);
  assert.ok(a.strength > 0 && a.strength < a.force);
  advanceBlows(pose, 0.12);
  assert.equal(pose.blows.length, 1);
  advanceBlows(pose, 1.2);
  assert.equal(pose.blows, null);
});

test("The striking paw commits to the moving calf and stops following it at contact", () => {
  const { you: a, e: b } = new Run({ mode: "clash", start: 2, rival: 6 });
  a.pos.z = b.pos.z + minSpace(a, b);
  for (let i = 0; i < 30; i++) {
    a.light = i / 60;
    a.link = 2;
    contact(a, b, dt);
  }
  const goal = a.pose.contact.clone();
  assert.ok(goal.y <= 0.31 * a.h);
  for (let s of b.model.sides) for (const bone of [s.shin, s.foot]) bone.matrixWorld.elements[12] += 7;
  contact(a, b, dt);
  assert.ok(goal.distanceTo(a.pose.contact) < 1e-6);
});

test("Coincident fighters separate on the facing line and a braced heavyweight gives less ground", () => {
  const g = new Run({ mode: "clash", start: 3, rival: 1 });
  const { you: a, e: b } = g;
  a.pos.set(0, 0, 0);
  b.pos.copy(a.pos);
  g.step(dt, { jump: true });
  assert.ok(a.pos.distanceTo(b.pos) >= minSpace(a, b) - 1e-5);
  assert.ok(a.pos.length() < b.pos.length());
  assert.ok(a.pos.toArray().every(Number.isFinite));
});

test("The spire lifts every opposing body, throws the arms apart and lands only once", () => {
  for (const rival of [0, 1, 2, 3, 5, 6]) {
    const g = new Run({ mode: "clash", start: 4, rival }),
      b = g.e;
    b.timeout = 4;
    b.pos.z = 0;
    let split = 0,
      spread = 0,
      landing = 0,
      extension = 0;
    const left = new V(),
      right = new V();
    for (let i = 0; i < 350; i++) {
      g.step(dt, { heavy: i === 0 });
      for (const event of g.take()) if (event.type === "land" && event.id === b.id) landing++;
      if (!b.loft) continue;
      assert.ok(b.pose.loft > 0);
      left.setFromMatrixPosition(b.model.sides[0].foot.matrixWorld);
      right.setFromMatrixPosition(b.model.sides[1].foot.matrixWorld);
      assert.ok(Math.min(left.y, right.y) > 0);
      split = Math.max(split, Math.abs(left.y - right.y) / b.h);
      spread = Math.max(spread, b.palm.distanceTo(b.handL) / b.h);
      extension = Math.max(extension, left.distanceTo(right) / b.h);
    }
    assert.ok(split > (b.low ? 0.04 : 0.09) && spread > 0.45 && extension > 0.31, b.id);
    assert.equal(b.pose.loft, 0);
    assert.equal(b.pos.y, 0);
    assert.equal(landing, 1);
  }
});
