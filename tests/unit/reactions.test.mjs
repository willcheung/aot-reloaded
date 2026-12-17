import { test } from "node:test";
import assert from "node:assert/strict";
import { V } from "../../src/shared.mjs";
import { Run } from "../../src/simulation.mjs";
import { advanceReactions, respond } from "../../src/animation/reaction.mjs";
import { poseGiant } from "../../src/characters/giant.mjs";
import { act, startWind } from "../../src/game/rival.mjs";
import { startFall } from "../../src/animation/fall.mjs";

const impulse = (zone, x = 1) => ({
  zone,
  force: 1,
  dir: 1,
  sweep: new V(x, -0.5, 0).normalize(),
  outward: new V(0, 0, -1),
});
const world = (b) => b.getWorldPosition(new V());
function rest(start = 0) {
  const { e } = new Run({ start });
  e.yaw = 0;
  poseGiant(e, 0);
  return e;
}
function advance(e, seconds) {
  advanceReactions(e.pose, seconds);
  poseGiant(e, 0);
}
test("A cut travels from elbow to ribs to chin, then the counterweight returns to rest", () => {
  for (const zone of [3, 4]) {
    const e = rest(),
      m = e.model;
    const { chest, head } = m.bones;
    const { fore } = m.sides[zone === 3 ? 1 : 0];
    const other = m.sides[zone === 3 ? 0 : 1].arm;
    const original = new Map(m.list.map((b) => [b, b.quaternion.clone()]));
    const turn = (b) => b.quaternion.angleTo(original.get(b));
    respond(e, impulse(zone), true);
    advance(e, 0.07);
    assert.ok(turn(fore) > 0.4 && turn(chest) < 0.09 && turn(head) < 1e-5);
    const elbow = turn(fore);
    advance(e, 0.125);
    assert.ok(turn(fore) < elbow && turn(chest) > 0.25 && turn(head) > 0.05);
    advance(e, 0.08);
    assert.ok(turn(other) > 0.43);
    advance(e, 1.2);
    for (const b of m.list) assert.ok(turn(b) < 0.0001, b.name);
    assert.equal(e.pose.impacts, null);
  }
});

test("The unloaded heel rises, the sound foot bears the weight and stays planted", () => {
  for (const zone of [1, 2]) {
    const e = rest(),
      m = e.model;
    const side = zone === 1 ? 1 : 0;
    const foot = m.sides[side].foot,
      support = m.sides[1 - side].foot;
    const floor = world(foot),
      fixed = world(support),
      x = m.bones.hips.position.x;
    respond(e, impulse(zone));
    advance(e, 0.165);
    assert.ok(world(foot).y - floor.y > 0.045 * e.h);
    assert.ok(world(support).distanceTo(fixed) < 0.01 * e.h);
    assert.ok((m.bones.hips.position.x - x) * (side ? 1 : -1) < -0.04);
    advance(e, 0.32);
    assert.ok(world(foot).distanceTo(floor) < 0.01 * e.h);
  }
});
test("Only a loaded foot delays a windup. A committed swing keeps its release and fires once.", () => {
  function release(start, phase, zone, rate) {
    const g = new Run({ start });
    const { e } = g;
    const dt = 1 / rate;
    startWind(g, e, g.p.pos, e.delay);
    let injected = false,
      release = 0;
    for (let i = 1; i <= rate * 6 && e.attackTime; i++) {
      if (!injected && e.wind >= phase) {
        if (zone) respond(e, impulse(zone));
        injected = true;
      }
      const last = e.attackTime;
      act(g, e, dt, () => {
        assert.equal(release, 0);
        release = i * dt;
      });
      if (e.attackTime) assert.ok(e.attackTime > last, "the windup froze or rewound");
      advanceReactions(e.pose, dt);
    }
    assert.ok(injected && release && !e.attackTime);
    return release;
  }
  for (const rate of [60, 120, 144]) {
    const base = release(0, 0, 0, rate);
    for (const knee of [1, 2]) {
      const delay = release(0, 0.4, knee, rate) - base;
      assert.ok(delay > 0.32 && delay < 0.49);
      assert.equal(release(0, 0.8, knee, rate), base);
    }
    assert.equal(release(0, 0.4, 3, rate), base);
  }
  // Neither a pounce nor an eruption depends on this foot plant.
  for (const start of [2, 6]) assert.equal(release(start, 0.4, 1, 120), release(start, 0, 0, 120));
});

test("Face and nape hits move the head in opposite directions and respond to sweep direction", () => {
  for (const zone of [0, 5])
    for (const dir of [-1, 1]) {
      const e = rest(),
        { neck, head } = e.model.bones;
      const pitch = head.rotation.x + neck.rotation.x;
      const roll = head.rotation.z;
      respond(e, impulse(zone, dir));
      advance(e, 0.08);
      assert.ok((head.rotation.x + neck.rotation.x - pitch) * (zone ? -1 : 1) > 0.17);
      assert.ok((head.rotation.z - roll) * dir < -0.09);
      const before = world(head);
      respond(e, impulse(3, -dir), true);
      advance(e, 0);
      assert.ok(before.distanceTo(world(head)) < 1e-6);
      advance(e, 0.25);
      assert.equal(e.pose.impacts.length, 1);
    }
});
test("A prone nape cut wakes the same constrained body and applies a localized impulse", () => {
  const g = new Run(),
    { e } = g;
  const body = startFall(g, e, new V(0, -3, 0));
  body.temporary = body.still = true;
  const v = body.neck.v.clone(),
    hip = body.hip.v.clone();
  assert.ok(g.critical(true, 32));
  assert.equal(body, e.fall);
  assert.equal(body.still, false);
  assert.ok(body.neck.v.distanceTo(v) > 1);
  assert.ok(body.hip.v.equals(hip));
});
