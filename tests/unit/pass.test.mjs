import { test } from "node:test";
import assert from "node:assert/strict";
import { Line3 } from "three";
import { Run } from "../../src/simulation.mjs";
import { V } from "../../src/shared.mjs";
import { roster } from "../../src/characters/blueprints.mjs";
import { approachInput } from "../helpers/hunt-input.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { scoutPose } from "../../src/animation/scout-pose.mjs";
import { suit } from "../../src/characters/costume.js";
import { releasePose } from "../../src/game/pass.mjs";

import { startWind } from "../../src/game/rival.mjs";
import { poseGiant, facing } from "../../src/characters/giant.mjs";
import { pounceTime, pounceHeight } from "../../src/game/pounce.mjs";

const dt = 1 / 120;
const where = (b) => b.getWorldPosition(new V());
const span = (p, before) => p.vel.distanceTo(before);
function engage(start, zone, dir, { precision = false, forest = false, takeoff = 0, delay } = {}) {
  const g = new Run({ start, forest, intro: true });
  let cue = Infinity,
    peak = 0,
    largest = 0;
  const { p } = g;
  for (let frame = 0; frame < 740; frame++) {
    const velocity = p.vel.clone(),
      before = p.pos.clone(),
      cutting = !!p.pass;
    if (p.ready && cue === Infinity) cue = frame;
    const strike = delay == null ? (precision ? p.precision : p.contact > 0.092) : frame >= cue + delay;
    g.step(dt, {
      ...(frame >= takeoff ? approachInput(g, dir) : {}),
      part: frame < zone ? 1 : 0,
      strike: p.ready && strike,
    });
    if (cutting) {
      peak = Math.max(peak, velocity.angleTo(p.vel));
      largest = Math.max(largest, span(p, velocity));
    }
    const hit = g.take().find((ev) => ev.data?.cut);
    if (hit) {
      assert.equal(hit.data.cut.zone, zone);
      assert.ok(cutting);
      return { g, velocity, peak, largest, point: hit.point, travel: p.pos.distanceTo(before) / dt };
    }
  }
  assert.fail([g.e.id, zone, dir, "never landed"].join(" "));
}

test("Every normal pass carries velocity across contact on both approaches", () => {
  const samples = [];
  for (const [start, boss] of roster.entries())
    for (let zone = 0; zone <= 5; zone++)
      for (const dir of [1, -1]) {
        const { g, velocity, travel, peak } = engage(start, zone, dir);
        const label = [boss.id, zone, dir].join(" ");
        const delta = span(g.p, velocity);
        assert.ok(travel > 11, label + " stopped before the hit");
        assert.ok(peak < Math.PI / 3, label + " sharp turn during swing " + peak);
        assert.ok(delta < 9, label + " jump in release velocity " + delta);
        assert.ok(velocity.angleTo(g.p.vel) < 0.39, label + " sudden turn at contact");
        samples.push(delta);
        // After the held impact, collision starts testing the target again.
        // A velocity-only check misses an instantaneous position correction.
        const contact = g.p.pos.clone(),
          exit = g.p.vel.clone(),
          at = g.time;
        for (let i = 0; i < 3; i++) g.step(dt, {});
        assert.ok(g.time > at);
        const error = contact.addScaledVector(exit, g.time - at).distanceTo(g.p.pos);
        assert.ok(error < 0.01, label + " left the exit tangent by " + error + " m");
      }
  samples.sort((a, b) => a - b);
  assert.ok((samples[41] + samples[42]) / 2 < 4);
});

test("Planting a paw, starting an attack or changing the exit lane cannot reverse a cut", () => {
  // Delays are ticks after the cue. The last two runs launch later
  // from the roof so they meet different phases of the walk.
  for (const [id, forest, zone, dir, takeoff, delay] of [
    ["jaw", false, 1, 1, 0, 49],
    ["jaw", false, 5, -1, 0, 12],
    ["armored", false, 2, -1, 0, 49],
    ["beast", true, 4, 1, 0, 49],
    ["beast", true, 4, 0, 53, 28],
    ["colossal", false, 2, -1, 13, 28],
  ]) {
    const start = roster.findIndex((boss) => boss.id === id);
    assert.ok(start >= 0);
    const { peak, largest } = engage(start, zone, dir, { forest, takeoff, delay });
    assert.ok(peak < Math.PI / 3, id + " made a sharp turn " + peak);
    assert.ok(largest < 25, id + " snapped to a new velocity " + largest);
  }
});

test("Upright precision cuts land both edges, once. The blades clear the opposite hand and elbow.", () => {
  const m = rig("rider");
  m.root.add(m.bones.hips);
  m.root.scale.setScalar(m.profile.height / 1.8);
  suit(m);
  let low = 0;
  for (const [start, boss] of roster.entries())
    for (let zone = 0; zone <= 5; zone++)
      for (const dir of [1, -1]) {
        const { g, point } = engage(start, zone, dir, { precision: true });
        const { p, e } = g;
        const label = [boss.id, zone, dir].join(" ");
        const action = p.flightState.action;
        assert.equal(e.cuts.length, 1, label);
        assert.equal(g.hits + g.partHits, 1, label);
        assert.equal(!!e.cuts[0].second, !action.low, label);
        if (action.low) {
          low++;
          continue;
        }
        m.root.position.copy(p.pos);
        m.root.rotation.set(0, Math.PI - p.yaw, 0);
        scoutPose(m, g.time, pilotMotion(p));
        m.root.updateMatrixWorld(true);
        if (!zone) {
          const lead = m.sides[action.dir === 1 ? 1 : 0];
          const back = m.sides[action.dir === 1 ? 0 : 1];
          assert.ok(where(lead.shin).y > where(back.shin).y + 0.14, label + " dropped the leading knee");
          assert.ok(where(lead.foot).distanceTo(where(lead.thigh)) < 0.55, label + " lost the tuck");
          assert.ok(where(back.foot).distanceTo(where(back.thigh)) > 0.8, label + " lost the long leg");
        }
        for (const [i, side] of m.sides.entries()) {
          const line = new Line3(where(side.blade), where(side.tip));
          line.start.lerp(line.end, 0.1);
          const distance = (v) => line.closestPointToPoint(v, true, new V()).distanceTo(v);
          assert.ok(distance(point) < 0.13, label + " blade missed the contact");
          const other = m.sides[1 - i];
          const fore = new Line3(where(other.fore), where(other.hand));
          for (let step = 0; step <= 8; step++) {
            assert.ok(distance(fore.at(step / 8, new V())) > 0.14, label + " grazed opposite arm");
          }
        }
      }
  assert.equal(low, 2);
});

test("The exit bank becomes one aerial on a clear precision hit. Both blades clear the body.", () => {
  const m = rig("rider");
  m.root.add(m.bones.hips);
  m.root.scale.setScalar(m.profile.height / 1.8);
  suit(m);
  for (const dir of [-1, 1])
    for (const wait of [true, false]) {
      const { g } = engage(0, 0, dir, { precision: wait });
      const { p } = g;
      assert.equal(p.flightState.action.exit.roll, wait);
      let inverted = false,
        turns = 0,
        maxSplit = 0;
      const history = new Map();
      for (let frame = 0; frame < 98; frame++) {
        m.root.position.copy(p.pos);
        m.root.rotation.set(0, Math.PI - p.yaw, 0);
        scoutPose(m, g.time, pilotMotion(p));
        m.root.updateMatrixWorld(true);
        const axis = where(m.bones.neck).sub(where(m.bones.hips)).normalize();
        const tipped = axis.y < -0.31;
        if (tipped && !inverted) turns++;
        inverted = tipped;
        maxSplit = Math.max(maxSplit, Math.abs(where(m.sides[1].foot).y - where(m.sides[0].foot).y));
        const samples = [
          [m.bones.head, 0.12],
          [m.bones.chest, 0.15],
          [m.bones.hips, 0.16],
        ];
        for (const b of m.sides) samples.push([b.shin, 0.076], [b.foot, 0.07]);
        for (const b of m.sides) {
          const line = new Line3(where(b.blade), where(b.tip));
          line.start.lerp(line.end, 0.125);
          for (const [bone, r] of samples) {
            const center = where(bone);
            assert.ok(line.closestPointToPoint(center, true, new V()).distanceTo(center) > r + 0.02);
          }
          for (const joint of [b.foot, b.hand, m.bones.head]) {
            const last = history.get(joint),
              local = where(joint).sub(p.pos);
            if (last) assert.ok(local.distanceTo(last) < 0.2, joint.name + " snapped on " + frame);
            history.set(joint, local);
          }
        }
        g.step(dt, {});
      }
      assert.equal(turns, wait ? 1 : 0);
      assert.ok(maxSplit > 0.38);
      assert.ok(!inverted);
    }
});

test("a clear nape opens both knees over the head while a lower cut stays tucked", () => {
  const m = rig("rider");
  m.root.add(m.bones.hips);
  m.root.scale.setScalar(m.profile.height / 1.8);
  for (const dir of [1, -1])
    for (const zone of [0, 1]) {
      const { g } = engage(0, zone, dir, { precision: true });
      const { p } = g;
      assert.ok(p.flightState.action.exit.roll);
      let height = 0,
        longest = 0,
        crossed = false;
      for (let i = 0; i < 85; i++) {
        m.root.position.copy(p.pos);
        m.root.rotation.set(0, Math.PI - p.yaw, 0);
        scoutPose(m, g.time, pilotMotion(p));
        const head = where(m.bones.head).y;
        const up = where(m.bones.hips).y - head;
        if (up > 0.16) {
          const [a, b] = m.sides.map((s) => where(s.foot).y - head);
          height = Math.max(height, Math.min(a, b));
          longest = Math.max(
            longest,
            Math.min(...m.sides.map((s) => where(s.foot).distanceTo(where(s.thigh)))),
          );
          if ((a - b) * dir > 0.1 && height > 1.06) crossed = true;
        }
        g.step(dt, {});
      }
      if (zone === 0) {
        assert.ok(
          height > 1.16 && longest > 0.81 && crossed,
          "the second heel must pass the first at inversion",
        );
      } else {
        assert.ok(height > 0.37 && height < 0.84 && longest < 0.55, "keep the heels inside a tight exit");
      }
    }
});

test("A low, interrupted or obstructed exit cannot lead into a full roll", () => {
  const g = new Run(),
    p = g.p,
    pass = { crit: true, dir: 1 };
  p.pos.set(0, 8, 0);
  p.vel.set(21, 11, 0);
  g.district.surface = () => 0;
  assert.ok(releasePose(g, pass).roll);
  assert.ok(!releasePose(g, { ...pass, low: true }).roll);
  g.district.surface = (x) => (x > 8 ? 14 : 0);
  assert.ok(!releasePose(g, pass).roll);
  p.vel.set(0, 0, 0);
  assert.ok(!releasePose(g, pass).roll);
});
test("Jaw's leap can be intercepted from a clear nape lane, even across touchdown", () => {
  // Trigger at 194 points from takeoff to the last compression of the paws.
  for (let sample = 6; sample < 200; sample++) {
    const phase = sample / 200;
    const g = new Run({ start: 2, night: true }),
      { e, p } = g;
    startWind(g, e, e.pos.clone().setY(18.1), 1);
    e.smash = phase;
    e.wind = 1;
    e.attackTime = e.attackLength + phase * pounceTime;
    e.resolved = phase >= 0.55;
    e.pos.y = pounceHeight(e);
    poseGiant(e, g.time);
    p.pos.copy(e.nape).addScaledVector(facing(e.yaw), -3.35);
    p.pos.y -= 0.24;
    p.ground = false;
    p.vel.set(4, phase < 0.5 ? 12 : 0, 4);
    let connected = false;
    for (let i = 0; i < 50; i++) {
      const v = p.vel.clone();
      g.step(dt, { strike: i === 0 });
      const hit = g.take().find((ev) => ev.data?.cut);
      if (hit) {
        assert.equal(hit.data.cut.zone, 0);
        assert.ok(p.vel.distanceTo(v) < 9, phase + " abrupt release");
        assert.ok(p.vel.angleTo(v) < 0.39, phase + " reversed direction");
        const contact = e.nape.clone().addScaledVector(facing(e.yaw), -1.04);
        contact.y += 0.51;
        assert.ok(p.pos.distanceTo(contact) < 0.12, phase + " missed the nape plane");
        connected = true;
        break;
      }
      assert.ok(p.vel.distanceTo(v) < 15, phase + " braking snap");
    }
    assert.ok(connected, "lost contact at " + phase);
  }
});
