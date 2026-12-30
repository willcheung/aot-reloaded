import { approachInput } from "../helpers/hunt-input.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { Line3, Quaternion } from "three";
import { Run } from "../../src/simulation.mjs";
import { V } from "../../src/shared.mjs";
import { parts, strength, sideOf, integrity, reelPart, clearLane } from "../../src/game/zones.mjs";
import { roster } from "../../src/characters/blueprints.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { suit } from "../../src/characters/costume.js";
import { scoutPose } from "../../src/animation/motion.mjs";

const tick = 1 / 120;
const world = (b) => b.getWorldPosition(new V());
const m = rig("rider");
m.root.add(m.bones.hips);
m.root.scale.setScalar(m.profile.height / 1.8);
suit(m);

// Use the rendered joint chain, not the point used to award damage.
function gap({ p, time }, at) {
  m.root.position.copy(p.pos);
  m.root.rotation.set(0, Math.PI - p.yaw, 0);
  scoutPose(m, time, pilotMotion(p));
  m.root.updateMatrixWorld(true);
  const hand = m.sides.find((s) => s.s === p.flightState.action.dir);
  const path = new Line3(world(hand.blade), world(hand.tip));
  return path.closestPointToPoint(at, true, new V()).distanceTo(at);
}
const result = new Set(["wound", "topple", "arm", "daze"]);
function approach(g, zone, until, hz = 120) {
  const p = g.p;
  let count = 0;
  for (let i = 0; i < 10 * hz && !g.result; i++) {
    g.step(1 / hz, { ...approachInput(g), part: i < zone ? 1 : 0, strike: p.ready && p.contact > 0.083 });
    const events = g.take();
    for (const ev of events) {
      if (result.has(ev.type)) count++;
      if (until(ev, count)) return;
    }
  }
  assert.fail("No contact on " + g.e.id + " · " + parts[zone]);
}

for (const [start, boss] of roster.entries()) {
  test(boss.name + " • five moving targets in both maps, nape required to finish", () => {
    for (const forest of [false, true])
      for (let zone = 1; zone < parts.length; zone++) {
        const g = new Run({ start, forest, intro: true });
        const { e, p } = g;
        const expected = strength(e, zone);
        let done = false;
        approach(g, zone, (ev, count) => {
          const body = result.has(ev.type);
          if (!body && ev.type !== "hit") return false;
          const error = gap(g, ev.point);
          assert.ok(error < 0.28, boss.id + " " + parts[zone] + " " + ev.type + " gap " + error);
          if (body) {
            assert.equal(e.hp, e.maxHp);
            assert.equal(g.defeated + g.hits + g.combo + g.score, 0);
            assert.equal(g.partHits, count);
            if (count < expected) {
              assert.equal(ev.type, "wound");
              assert.equal(integrity(e, zone), expected - count);
              assert.equal(p.zone, zone);
              return false;
            }
            assert.equal(ev.type, zone <= 2 ? "topple" : zone === 5 ? "daze" : "arm");
            assert.equal(p.zone, 0);
            assert.equal(g.topples, zone <= 2 ? 1 : 0);
            if (zone > 2) assert.ok(e.stun > 1 && !e.attackTime);
            done = true;
            return false;
          }
          assert.ok(done);
          assert.equal(e.hp, e.maxHp - 1);
          assert.equal(g.defeated, 0);
          return true;
        });
      }
  });

  test(boss.name + " • left and right recovery preserve the falling pose and ground contacts", () => {
    for (const forest of [false, true])
      for (const zone of [1, 2]) {
        const g = new Run({ start, forest, intro: true });
        const { e, p } = g;
        approach(g, zone, (k) => k.type === "topple");
        const body = e.fall;
        assert.ok(body?.temporary);
        assert.equal(body.response.buckle, sideOf(zone));
        assert.equal(body.response.lead, sideOf(zone));
        assert.equal(g.falls.length, 1);
        const { sides, bones } = e.model;
        const watch = [
          bones.hips,
          bones.neck,
          bones.head,
          ...sides.flatMap((a) => [a.fore, a.hand, a.shin, a.foot]),
        ];
        const before = watch.map(world);
        const orientations = watch.map((b) => b.getWorldQuaternion(new Quaternion()));
        const turn = new Quaternion();
        let seen = false,
          restored = false;
        const original = e.nape.y;
        let lowest = original,
          lean = 0;
        for (let i = 0; i < 1000; i++) {
          g.step(tick);
          if (!seen) {
            lowest = Math.min(lowest, e.nape.y);
            lean = Math.max(lean, body.hip.p.clone().sub(e.pos).dot(body.response.right) * sideOf(zone));
          }
          seen ||= !!e.pose.rise;
          for (const [j, b] of watch.entries()) {
            const pos = world(b);
            b.getWorldQuaternion(turn);
            if (seen) {
              assert.ok(pos.y > -0.001, boss.id + " " + b.name + " below ground");
              assert.ok(pos.distanceTo(before[j]) < e.h * 0.06, boss.id + " " + b.name + " snapped on rise");
              assert.ok(turn.angleTo(orientations[j]) < 0.25, boss.id + " " + b.name + " flipped on rise");
            }
            before[j].copy(pos);
            orientations[j].copy(turn);
          }
          assert.equal(e.dead, 0);
          if (seen && !e.pose.rise) {
            restored = true;
            break;
          }
        }
        assert.ok(lowest < original * 0.87, boss.id + " did not lose height");
        assert.ok(lean > 0, boss.id + " did not lean toward injured side");
        assert.ok(restored);
        assert.ok(!e.fall && !g.falls.length && !e.pose.rise);
        assert.equal(e.hp, e.maxHp);
        assert.ok(p.health > 0);
        assert.ok(!g.district.surface(e.pos.x, e.pos.z, 0.15));
      }
  });

  test(boss.name + " • a covering arm is selectable before the counter in day and night", () => {
    for (const forest of [false, true])
      for (const night of [false, true]) {
        const g = new Run({ start, forest, night, intro: true });
        const { e, p } = g;
        let tried = false,
          broken = false;
        for (let i = 0; i < 480 && !broken; i++) {
          const part = !tried && e.guard?.age > 0.28 ? 1 : 0;
          const guard = e.guard?.side;
          g.step(1 / 60, { ...approachInput(g), part, strike: p.ready && p.contact > 0.07 });
          if (part) {
            tried = true;
            assert.equal(p.zone, guard === 1 ? 3 : 4);
          }
          broken = g.take().some((k) => k.type === "disarm");
        }
        assert.ok(broken && tried);
        assert.equal(e.hp, e.maxHp - 1);
        assert.equal(g.hits, 1);
        assert.equal(g.partHits, 1);
        assert.ok(!e.guard && !e.covered && e.stun > 1.45);
      }
  });
}
test("Swarm • a one-bar Titan recovers from each injury if the Scout leaves its nape alone", () => {
  for (let zone = 1; zone < parts.length; zone++) {
    const g = new Run({ mode: "swarm" });
    const { e, swarm } = g;
    const alive = swarm.alive;
    assert.equal(e.hp, 1);
    approach(g, zone, (ev) => ["topple", "arm", "daze"].includes(ev.type), 60);
    assert.ok(e.refractory[zone] > 0, parts[zone]);
    for (let i = 0; i < 600 && (e.refractory[zone] || e.fall || e.pose.rise); i++) g.step(1 / 60);
    assert.equal(e.refractory[zone], 0);
    assert.ok(!e.fall && !e.pose.rise);
    assert.equal(e.hp, 1);
    assert.equal(g.defeated, 0);
    assert.equal(swarm.alive, alive);
    assert.equal(g.hits, 0);
  }
});

test("Swarm • an ordinary Titan can fall without paying a kill, then be finished in the same body", () => {
  const g = new Run({ mode: "swarm" });
  const { p, e, swarm } = g;
  const before = swarm.alive;
  let body;
  approach(
    g,
    1,
    (k) => {
      if (k.type === "topple") {
        body = e.fall;
        assert.ok(body.temporary);
        assert.equal(swarm.alive, before);
        assert.equal(swarm.charge, 0);
      }
      return k.type === "break";
    },
    60,
  );
  assert.ok(e.fall === body, "a prone hit replaced the falling body");
  assert.equal(body.temporary, false);
  assert.equal(g.falls.length, 1);
  assert.equal(g.defeated, 1);
  assert.equal(swarm.alive, before - 1);
  for (let i = 0; i < 440 && !g.result; i++) g.step(1 / 60);
  assert.ok(g.e !== e, "target did not advance after the kill");
  assert.equal(p.zone, 0);
  assert.ok(e.fall === null, "fallen body not retired");
  assert.equal(e.hp, 0);
});
test("Changing parts never spends gas, changes enemies, or grants a remote hit", () => {
  const g = new Run({ scout: "Armin" }),
    { p, e } = g;
  for (let zone = 1; zone < parts.length; zone++) {
    g.step(1 / 30, { part: 1, strike: true });
    assert.equal(p.zone, zone);
    assert.ok(e === g.e, "the target changed when cycling parts");
  }
  assert.equal(p.gas, 100);
  assert.equal(g.partHits + g.hits, 0);
  g.step(tick, { nape: true });
  assert.equal(p.zone, 0);
  g.step(tick, { part: -1 });
  assert.equal(p.zone, 5);
  g.step(tick, { skill: 1 });
  assert.equal(p.zone, 0);
  assert.ok(p.queue);
});
test("Swarm • changing enemies releases the limb and restores the new nape", () => {
  const g = new Run({ mode: "swarm" });
  const { p, e } = g;
  g.step(tick, { part: 1 });
  assert.equal(p.zone, 1);
  g.step(tick, { cycle: 1 });
  assert.ok(g.e !== e, "target did not advance after cycling enemies");
  assert.equal(p.zone, 0);
});
test("Daylight and Nightfall • all seven bosses require repeat hits and take up guard", () => {
  for (const night of [false, true]) {
    let total = 0;
    for (const [start] of roster.entries()) {
      const g = new Run({ start, night });
      const { e, p } = g;
      assert.ok(e.hp >= 3 + Number(night));
      total += e.hp;
      approach(g, 0, (ev) => ev.type === "hit");
      for (let i = 0; i < 125 && !e.covered; i++) g.step(tick, { hook: true });
      assert.ok(e.covered);
      const hp = e.hp;
      assert.equal(g.critical(true, 44), false);
      assert.equal(e.hp, hp);
      assert.ok(!p.ready);
    }
    assert.equal(total, night ? 36 : 29);
  }
});
test("A face below the bell terrace draws the Scout around the edge, never through the roof", () => {
  const g = Run.play({ mode: "swarm", night: true });
  const { p, e, district } = g;
  e.pos.set(-2.5, 0, 56.2);
  e.vel.setScalar(0);
  p.zone = 5;
  p.dir = 1;
  p.cable = "titan";
  p.hookTime = 0.7;
  p.pos.set(-2, 16.85, 59.6);
  p.vel.setScalar(0);
  p.zonePoint.set(-2, 11.3, 57.65);
  p.zoneAxis.set(0, 0, 1);
  assert.ok(district.surface(-2, 59.48, 0.54) > p.zonePoint.y);
  for (let i = 0; i < 156; i++) {
    p.dist = p.pos.distanceTo(p.zonePoint);
    reelPart(g, p, e, { z: 0 }, 1 / 120);
    p.pos.addScaledVector(p.vel, 1 / 120);
    assert.ok(p.pos.y >= district.surface(p.pos.x, p.pos.z, 0.29));
    const eye = p.pos.clone().add(new V(0, 0.92, 0));
    if (
      eye.distanceTo(p.zonePoint) < 3.94 &&
      eye.z > p.zonePoint.z + 0.04 &&
      clearLane(district, eye, p.zonePoint)
    )
      return;
  }
  assert.fail("hook stalled on the bell terrace");
});
