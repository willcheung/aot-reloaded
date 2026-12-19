import { test } from "node:test";
import assert from "node:assert/strict";
import { V } from "../../src/shared.mjs";
import { Run } from "../../src/simulation.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { titanHinges } from "../../src/characters/titan-hinges.mjs";
import { titanDetail } from "../../src/animation/titan-detail.mjs";
import { titanPose } from "../../src/animation/motion.mjs";
import { livingLegs } from "../../src/animation/stride-contact.mjs";

const dt = 1 / 120;
function figure(id) {
  const m = rig(id, 0, true);
  titanHinges(m);
  m.root.add(m.bones.hips);
  m.root.scale.setScalar(m.profile.height / 1.8);
  return m;
}

test("Both calves deflect the scout at the muscle, with room to slide past", () => {
  const m = figure("attack");
  const q = m.profile;
  const e = { model: m, h: q.height, pos: new V() };
  const radius = (q.leg[5] * q.height) / (q.bottom - q.top) + 0.312;
  for (const { shin, s } of m.sides) {
    for (const bend of [0, -0.62]) {
      shin.rotation.x = bend;
      m.root.updateMatrixWorld(true);
      const point = shin.localToWorld(
        new V(s * (q.leg[4] - q.leg[2]), (q.joints[9] - q.joints[10]) * 0.32, -9).multiplyScalar(m.scale),
      );
      for (const gap of [-0.15, 0.1]) {
        const start = point.clone().add(new V(s * (radius + gap), -0.92, 0));
        const next = start.clone();
        const p = { vel: new V(-s, 0, 1) };
        livingLegs(p, e, next);
        if (gap > 0) {
          assert.deepEqual(next, start, "empty space beside the calf stopped the runner");
          assert.equal(p.vel.x, -s);
        } else {
          assert.ok(s * (next.x - start.x) > 0.12, "missed the widest section");
          assert.ok(s * p.vel.x >= -1e-4 && p.vel.z > 0.92, "lost the tangential component");
        }
      }
    }
  }
});

function onSole(bone, z = 0) {
  return bone.localToWorld(new V(0, -bone.userData.ref.y, z));
}

test("The rear toes stay planted as the heel turns into the sweeping grab", () => {
  const m = figure("attack");
  const { ball, foot } = m.sides[1];
  const h = m.profile.height;
  const pose = { link: 0, wind: 1, smash: 0 };
  titanPose(m, 1, pose);
  const support = onSole(ball);
  let peak = 0;
  for (let i = 0; i < 90; i++) {
    pose.smash = i / 90;
    titanPose(m, 1 + i * dt, pose);
    if (ball.rotation.x > -0.03) continue;
    const pad = onSole(ball);
    const tip = onSole(ball, 0.055);
    peak = Math.max(peak, onSole(foot).y / h);
    assert.ok(Math.abs(pad.y - tip.y) < 0.002 * h, "toe pitched through the floor");
    assert.ok(pad.distanceTo(support) < 0.002 * h, "pivot slid");
  }
  assert.ok(peak > 0.016);
});

test("Armored lifts the elbow above the fist and rolls the rear heel off a loaded stance", () => {
  const m = figure("armored");
  const [off, drive] = m.sides;
  const h = m.profile.height;
  const p = { link: 0, focus: new V(0, 0.83 * h, 0.48 * h) };
  let initial, loaded, start, top;
  for (let tick = 0; tick <= 124; tick++) {
    p.wind = Math.min(1, tick * dt);
    p.smash = Math.max(0, tick * dt - 1);
    titanPose(m, tick * dt, p);
    const anchor = onSole(off.ball);
    initial ??= anchor;
    assert.ok(anchor.distanceTo(initial) < 0.002 * h, "lead foot drifted");
    const toe = onSole(drive.ball);
    start ??= toe;
    if (tick === 60) assert.ok(toe.y > 0.04 * h, "rear foot dragged");
    if (tick < 80) continue;
    loaded ??= toe;
    assert.ok(start.z - loaded.z > 0.076 * h && loaded.y < 0.002 * h, "short or floating plant");
    assert.ok(toe.distanceTo(loaded) < 0.002 * h, "pivot off the toes");
    const head = m.bones.head.getWorldPosition(new V());
    if (tick === 80) {
      top = head;
      const elbow = off.fore.getWorldPosition(new V());
      assert.ok(elbow.y - off.hand.getWorldPosition(new V()).y > 0.057 * h, "dropped elbow");
      assert.ok(elbow.y > head.y, "missed the high wind-up");
    }
    if (tick === 120) {
      assert.ok(onSole(drive.foot).y > 0.026 * h, "flat-footed launch");
      assert.ok(head.z - top.z > 0.131 * h && head.y < top.y - 0.04 * h, "shoulder stayed upright");
    }
  }
});

test("A low kick clears the pavement while the opposing foot turns on a fixed point", () => {
  for (const start of [0, 1, 3, 4, 5, 6]) {
    const g = new Run({ mode: "clash", start, rival: 2 });
    const e = g.you;
    const m = figure(e.id);
    let kicks = 0,
      plants = 0,
      last;
    for (let tick = 1; tick < 196; tick++) {
      g.step(dt, { z: 1, strike: tick % 42 === 0 });
      g.take();
      if (!e.pose.kick || !e.pose.punch) continue;
      m.root.position.copy(e.model.root.position);
      m.root.quaternion.copy(e.model.root.quaternion);
      for (const b of e.model.list) {
        m.bones[b.name].position.copy(b.position);
        m.bones[b.name].quaternion.copy(b.quaternion);
      }
      titanDetail(m, tick * dt, e.pose);
      const index = e.link === 2 ? 0 : 1;
      const side = m.sides[index];
      const heel = onSole(side.foot, -0.04);
      const toe = onSole(side.ball, 0.054);
      assert.ok(Math.min(heel.y, toe.y) > -0.002 * e.h, e.id + " at tick " + tick);
      if (e.pose.punch > 0.27 && e.pose.punch < 0.6) {
        const pad = onSole(m.sides[1 - index].ball);
        assert.ok(Math.abs(pad.y) < 0.002 * e.h, e.id + " lost support");
        if (last) assert.ok(last.distanceTo(pad) < 0.001 * e.h, e.id + " slid at tick " + tick);
        last = pad;
        plants++;
      } else last = null;
      kicks++;
    }
    assert.ok(kicks > 90);
    assert.ok(plants >= 40);
  }
});

test("The free hand protects the cheek as the other arm sweeps behind the kicking knee", () => {
  for (const start of [0, 1, 3, 4, 5, 6]) {
    const g = new Run({ mode: "clash", start, rival: 2 });
    const e = g.you;
    for (let tick = 1; tick <= 70; tick++) {
      g.step(dt, { z: 1, strike: tick === 42 });
      g.take();
    }
    assert.ok(e.pose.kick && e.pose.punch > 0.39);
    assert.ok(e.handL.y > e.face.y - 0.114 * e.h, e.id + " dropped the guard");
    const forward = new V(Math.sin(e.yaw), 0, Math.cos(e.yaw));
    const span = e.handL.clone().sub(e.palm).dot(forward);
    assert.ok(span > 0.087 * e.h, e.id + " failed to counterbalance");
  }
});

test("Attack, Female and Armored retain distinct guards on the run and turn the fist on extension", () => {
  for (const start of [0, 1, 3]) {
    const g = new Run({ mode: "clash", start, rival: start === 3 ? 1 : 3 });
    const e = g.you;
    const [lead, rear] = e.model.sides;
    const wrist = (side) => side.hand.getWorldPosition(new V()).sub(e.pos).divideScalar(e.h);
    let turn,
      turned = false;
    for (let tick = 0; tick < 90; tick++) {
      g.step(dt, { z: 1, strike: tick === 42 });
      g.take();
      if (tick === 41) {
        const a = wrist(lead),
          b = wrist(rear);
        assert.ok(e.pose.run > 0.58);
        if (e.id === "attack") {
          const forward = new V(Math.sin(e.yaw), 0, Math.cos(e.yaw));
          assert.ok(a.y > 0.62 && b.y > 0.64 && a.sub(b).dot(forward) > 0.09, "keep one hand posted");
        } else if (e.id === "female") assert.ok(Math.min(a.y, b.y) > 0.7, "keep both fists high");
        else assert.ok(a.y - b.y > 0.056, "load the rear arm against the ribs");
      }
      const palm = new V(-rear.s, 0, 0).transformDirection(rear.hand.matrixWorld);
      if (e.pose.punch > 0.16 && e.pose.punch <= 0.19) turn = palm.y;
      if (e.pose.punch > 0.415 && e.pose.punch <= 0.445) {
        assert.ok(palm.y < -0.8 && palm.y < turn - 0.3, e.id + " did not turn the knuckles over");
        turned = true;
      }
    }
    assert.ok(turned);
  }
});

test("A hook at close range loads the rear thigh to leave space in front of the shoulder", () => {
  const g = new Run({ mode: "clash", start: 0, rival: 3 });
  const e = g.you;
  for (let tick = 0; tick < 320; tick++) {
    g.step(dt, { z: 1, strike: tick > 0 && tick % 42 === 0 });
    g.take();
    if (e.pose.link === 3 && e.pose.punch >= 0.43) break;
  }
  const { arm, hand } = e.model.sides[1];
  const palm = hand.getWorldPosition(new V());
  const shoulder = arm.getWorldPosition(new V());
  const forward = new V(Math.sin(e.yaw), 0, Math.cos(e.yaw));
  assert.ok(e.pose.link === 3 && Math.abs(e.pose.punch - 0.43) < 0.02);
  assert.ok(palm.distanceTo(e.pose.contact) < 0.027 * e.h);
  assert.ok(palm.sub(shoulder).dot(forward) > 0.071 * e.h);
});

test("A close guard shortens the feint and shifts weight without skating or burying a fist in the cheek", () => {
  for (const id of ["attack", "female", "armored"]) {
    const m = figure(id);
    const h = m.profile.height;
    const [lead, rear] = m.sides;
    const probe = (distance) => {
      const p = { link: 0, focus: new V(0, 0.83 * h, distance * h) };
      const depths = [],
        positions = [];
      let initial;
      for (let tick = 0; tick < 150; tick++) {
        titanPose(m, tick / 60, p);
        const hand = lead.hand.getWorldPosition(new V());
        const face = m.bones.head.getWorldPosition(new V());
        depths.push(hand.z / h);
        positions.push(face.x / h);
        assert.ok(rear.hand.getWorldPosition(new V()).distanceTo(face) > 0.077 * h, id + " clipped cheek");
        const soles = m.sides.map(({ foot }) => onSole(foot));
        initial ??= soles;
        soles.forEach((v, i) => assert.ok(v.distanceTo(initial[i]) < 0.002 * h, id + " slid in guard"));
      }
      assert.ok(Math.max(...depths) - Math.min(...depths) > 0.087, id + " held one pose");
      assert.ok(Math.max(...positions) - Math.min(...positions) > 0.05, id + " failed to slip");
      return depths.reduce((sum, d) => sum + d) / depths.length;
    };
    assert.ok(probe(0.72) - probe(0.326) > 0.05, id + " reached through the opposing glove");
  }
});

test("Heavy releases have a leading step, a loaded heel and a recovery step", () => {
  for (const id of ["attack", "beast", "war", "colossal"]) {
    const m = figure(id);
    const [lead, rear] = m.sides;
    const h = m.profile.height;
    const sample = (wind, smash) => {
      titanPose(m, 0.5 * (wind + smash), { wind, smash, link: 0 });
      return onSole(lead.foot).divideScalar(h);
    };
    const start = sample(0, 0);
    assert.ok(sample(0.8, 0).y > 0.046, id + " dragged the lead foot");
    const planted = sample(1, 0.21);
    assert.ok(start.distanceTo(planted) > 0.061, id + " failed to step");
    assert.ok(planted.distanceTo(sample(1, 0.54)) < 0.002, id + " slipped during release");
    assert.ok(onSole(rear.foot).y > h * 0.005, id + " rear heel stayed flat");
    assert.ok(sample(1, 0.79).y > 0.027, id + " slid back into stance");
    assert.ok(sample(1, 1).distanceTo(start) < 0.002, id + " missed recovery");
  }
});
