import { test } from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { V } from "../../src/shared.mjs";
import { contactHull } from "../../src/world/checks.mjs";
import { noteSwipe } from "../../src/world/collisions.mjs";
import { startFall } from "../../src/animation/fall.mjs";

test("a Swarm swipe knocks the neighbour's head aside once while keeping its target and HP", () => {
  const g = new Run({ mode: "swarm", intro: true });
  const [b, , , a] = g.swarm.units;
  const events = [];
  let strike,
    fold = 0,
    head,
    peak = 0;
  const hp = g.p.health;
  for (let i = 0; i < 680; i++) {
    g.step(1 / 60, { x: i < 8 ? -1 : 0 });
    events.push(...g.take());
    if (!b.bruises?.length) continue;
    if (!strike) {
      assert.equal(b.bruises[0].bone, "head");
      assert.ok(b.pose.blows?.at(-1).high > 0.65);
      assert.equal(a.pressure.swiped, a.sequence);
      assert.ok(a.smash > 0.18 && a.smash < 0.47);
      strike = i;
      head = b.face.clone();
    }
    peak = Math.max(peak, b.face.distanceTo(head));
    fold = Math.max(fold, head.y - b.face.y);
    if (i - strike === 32) break;
  }
  assert.ok(strike > 0 && peak > 0.79 && fold > 0.31);
  assert.equal(b.bruises.length, 1);
  assert.equal(a.bruises.length, 1);
  assert.equal(a.hp, 1);
  assert.equal(b.hp, 1);
  assert.equal(g.p.health, hp);
  assert.equal(g.score, 0);
  assert.ok(events.some((ev) => ev.type === "scuff" && ev.data.slide));
  assert.ok(!events.some((ev) => ev.type === "hit" || ev.type === "break"));
});

test("a balancing hand, static brush or retreat cannot generate a bystander recoil", () => {
  const g = new Run({ mode: "swarm" });
  const [b, , , a] = g.swarm.units;
  const hull = contactHull(a),
    other = contactHull(b).find((s) => s.start.name === "head");
  const hand = (s) => hull.find((j) => j.start.name === "hand" + s);
  const normal = new V(1, 0, 0);
  a.smash = 0.31;
  other.lead = new V(0, 0, 0);
  const tryContact = (s, speed) => {
    const arm = hand(s);
    arm.lead = new V(speed * 0.038, 0, 0);
    noteSwipe(a, b, arm, other, other.at, normal, 1, 0.038);
  };
  tryContact(-1, -23);
  tryContact(1, 0);
  tryContact(1, 17);
  other.lead.set(-32 * 0.038, 0, 0);
  tryContact(1, -23);
  assert.equal(a.pressure.swipe, undefined);
  other.lead.setScalar(0);
  tryContact(1, -23);
  assert.equal(a.pressure.swipe.target, b);
});

test("a knockdown consumes the swipe recoil instead of replaying it after the Titan stands", () => {
  const g = new Run({ mode: "swarm", intro: true });
  const striker = g.swarm.units[3];
  let impulse,
    upright = 0;
  for (let tick = 0; tick < 1120 && upright < 18; tick++) {
    g.step(1 / 60, { x: tick < 8 ? -1 : 0 });
    g.take();
    if (!impulse) {
      if (!striker.bruises?.length) continue;
      impulse = striker.pressure.limbs.find((limb) => limb.load)?.load;
      assert.ok(impulse);
      startFall(g, striker, new V(9, 0, 0));
    }
    if (striker.fall || striker.pose.rise) continue;
    assert.ok(!striker.pressure?.limbs.some((limb) => limb.load === impulse), "old shoulder load returned");
    upright++;
  }
  assert.equal(upright, 18);
});
