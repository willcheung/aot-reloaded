import { test } from "node:test";
import { Line3, Ray } from "three";
import { cablePoint } from "../../src/game/cables.mjs";
import assert from "node:assert/strict";
import { advanceFlight } from "../../src/game/flight.mjs";
import { clearArc } from "../../src/animation/corkscrew.mjs";
import { Run } from "../../src/simulation.mjs";
import { V, pi } from "../../src/shared.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { suit } from "../../src/characters/costume.js";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { scoutPose } from "../../src/animation/scout-pose.mjs";
import { scoutStudy } from "../../src/animation/scout-study.mjs";
import { propPoint } from "../../src/animation/articulation.mjs";

const dt = 1 / 120;
function rider(detail = false) {
  const m = rig("rider", 0, detail);
  m.root.add(m.bones.hips);
  m.root.scale.setScalar(m.profile.height / 1.8);
  return m;
}

// Measure silhouettes in the controller's facing frame. Changing the
// inspection camera, yaw or altitude should never change the result.
function sample(m, { p, time }) {
  m.root.rotation.set(0, pi - p.yaw, 0);
  m.root.position.copy(p.pos);
  scoutPose(m, time, pilotMotion(p));
  const local = (b) => m.root.worldToLocal(b.getWorldPosition(new V()));
  const [a, b] = m.sides;
  return {
    head: local(m.bones.head),
    hips: local(m.bones.hips),
    a: local(a.hand),
    b: local(b.hand),
    ankle: local(a.foot),
    boot: local(b.foot),
    edge: m.root.worldToLocal(propPoint(a, new V())),
    tip: m.root.worldToLocal(propPoint(b, new V())),
  };
}

test("a running jump trades high elbows with both blades trailing the belt", () => {
  for (const [takeoff, side] of [
    [65, 1],
    [91, -1],
  ]) {
    const m = rider(),
      g = new Run({ forest: true });
    let high = 0,
      split = 0,
      loaded,
      drive;
    for (let i = 0; i <= takeoff + 74; i++) {
      g.step(dt, { z: 1, jump: i === takeoff });
      const pose = sample(m, g);
      if (i < takeoff) {
        high = Math.max(high, pose.ankle.y, pose.boot.y);
        // Both hands trail during the sprint. Measure reach from
        // opposing boots while airborne between contacts.
        if (Math.min(pose.ankle.y, pose.boot.y) > 0.31)
          split = Math.max(split, Math.abs(pose.ankle.z - pose.boot.z));
        loaded = pose;
      }
      if (i >= takeoff) {
        assert.ok(Math.max(pose.a.z, pose.b.z) < pose.hips.z, "forward hilt on jump " + i);
        assert.ok(pose.edge.z < pose.a.z - 0.33 && pose.tip.z < pose.b.z - 0.33, "forward tip on jump " + i);
      }
      if (i === takeoff + 29) drive = pose;
    }
    assert.ok(high > 0.64 && split > 1.23);
    // The foot flat on the street must become the trailing heel.
    // Repeat a half-stride later to verify the opposite leg as well.
    const change = sample(m, g);
    assert.ok(side * (loaded.ankle.y - loaded.boot.y) > 0.46);
    assert.ok(side * (drive.boot.y - drive.ankle.y) > 0.24);
    assert.ok(side * (drive.ankle.z - drive.boot.z) > 0.88);
    assert.ok(side * (change.ankle.y - change.boot.y) > 0.27);
    // Check the arc in height. Requiring a long forward reach here
    // forced an uncommanded lunge on every running jump.
    assert.ok(side * (drive.a.y - drive.b.y) > 0.25);
    assert.ok(side * (change.b.y - change.a.y) > 0.2);
    assert.ok(side * (drive.edge.y - drive.tip.y) > 0.6);
    assert.ok(side * (change.tip.y - change.edge.y) > 0.49);
  }
});

test("the power dive inverts, spots the landing and carries the trailing arm through the skid", () => {
  const m = rider(),
    g = new Run();
  let dive, plant;
  for (let i = 0; i <= 245; i++) {
    g.step(dt, { z: 1, jump: i === 2, rise: i >= 3 && i < 90, dive: i >= 105 });
    if (i === 160) dive = sample(m, g);
    if (i === 211) plant = sample(m, g);
  }
  assert.ok(dive.head.y < dive.hips.y - 0.3);
  assert.ok(Math.min(dive.ankle.y, dive.boot.y) > dive.head.y + 0.72);
  const skim = sample(m, g);
  assert.ok(g.p.skate && skim.hips.y < 0.62);
  assert.ok(plant.head.y - plant.hips.y > 0.47);
  assert.ok(plant.b.distanceTo(skim.b) > 0.3);
});

test("a held nape line keeps the blades aft until the draw, crosses above the brow and opens into a cut", () => {
  const m = rider(),
    stage = { demo: 6, take: 2 };
  function pose(frame) {
    stage.clock = dt * frame;
    return sample(m, scoutStudy(stage));
  }
  const launch = pose(44),
    draw = pose(220),
    windup = pose(277),
    strike = pose(312);
  // Both grips are behind the belt. Clear the cases with a relaxed
  // elbow and keep the edges trailing on a split-leg approach.
  assert.ok(launch.a.x < -0.29 && launch.b.x > 0.29);
  assert.ok(Math.max(launch.a.z, launch.b.z) < launch.hips.z);
  assert.ok(launch.edge.z < launch.a.z - 0.5 && launch.tip.z < launch.b.z - 0.5);
  assert.ok(Math.abs(launch.a.y - launch.b.y) < 0.06);
  assert.ok(launch.boot.z - launch.ankle.z > 0.34);
  assert.ok(draw.a.x < draw.b.x && draw.edge.x > draw.tip.x + 0.19);
  assert.ok(Math.min(draw.edge.y, draw.tip.y) > draw.head.y + 0.42);
  assert.ok(windup.b.z < draw.b.z - 0.22 && windup.edge.x > draw.edge.x + 0.42);
  assert.ok(strike.edge.y < strike.head.y && strike.tip.y < strike.head.y);
});

test("a held guard shifts both shoulders and feet while keeping the mark in sight", () => {
  const m = rider(),
    g = scoutStudy({ demo: 6, take: 2, clock: 220 * dt });
  // Freeze travel and facing to isolate the limbs during a long cue.
  const guard = (drawAge, tension = 0.13, recoil = 0) => {
    const flightState = { ...g.p.flightState, prep: 1, brace: 1, drawAge, tension, recoil };
    return sample(m, { time: g.time, p: { ...g.p, flightState } });
  };
  for (const [a, b] of [
    [guard(0.57), guard(0.67)],
    [guard(1.2), guard(1.3)],
    [guard(1.4), guard(1.56)],
  ]) {
    assert.ok(a.a.distanceTo(b.a) > 0.08 && a.b.distanceTo(b.b) > 0.07);
    assert.ok(a.ankle.distanceTo(b.ankle) > 0.11 && a.boot.distanceTo(b.boot) > 0.09);
    assert.ok(a.head.distanceTo(b.head) < 0.085);
  }
  const slack = guard(1.37),
    taut = guard(1.37, 0.89, -0.15);
  assert.ok(taut.boot.distanceTo(slack.boot) > 0.11);
  assert.ok(taut.b.distanceTo(slack.b) > 0.04);
});

test("the steep drop after a face cut changes guard and recovers the trailing foot", () => {
  const m = rider(),
    g = new Run({ intro: true });
  g.p.free = true;
  let previous;
  for (let i = 0; i <= 175; i++) {
    g.step(1 / 60, {
      part: i >= 2 && i < 7 ? 1 : 0,
      hook: i >= 7 && i < 110,
      strike: i === 85,
    });
    g.take();
    if (i < 161 || i % 7) continue;
    const pose = sample(m, g);
    if (previous) {
      assert.ok(g.p.vel.y < -14 && g.p.pos.y - g.p.floor > 8);
      assert.ok(pose.boot.distanceTo(previous.boot) > 0.23);
      assert.ok(pose.ankle.distanceTo(previous.ankle) > 0.25);
      assert.ok(pose.b.distanceTo(previous.b) > 0.26);
    }
    previous = pose;
  }
});

test("the arm parry and low tendon cut load opposite legs and start from different guards", () => {
  const m = rider();
  const ready = (take) => sample(m, scoutStudy({ demo: 6, take, clock: 124 * dt }));
  const high = ready(0),
    low = ready(1);
  assert.ok(high.ankle.y > high.boot.y + 0.06 && low.ankle.y < low.boot.y - 0.14);
  assert.ok(high.a.z < low.a.z - 0.15 && high.b.z > low.b.z + 0.45);
  assert.ok(high.edge.x < -0.84 && low.edge.x > 0.51);
});

test("jumping through the timeline restores the fitted sheaths, hoses and jacket exactly", () => {
  const m = suit(rider()),
    stage = { demo: 6, take: 0 };
  const soft = m.root.getObjectByName("Hoses and jacket hem");
  function gear(frame) {
    stage.clock = frame * dt;
    sample(m, scoutStudy(stage));
    return {
      case: m.sides[0].carrier.quaternion.clone(),
      points: soft.geometry.attributes.position.array.slice(),
    };
  }
  const flying = gear(120),
    roll = gear(201),
    replay = gear(120);
  assert.ok(soft.visible && flying.points.every(Number.isFinite));
  assert.ok(roll.case.angleTo(flying.case) > 0.13);
  assert.ok(roll.points.some((v, i) => Math.abs(v - flying.points[i]) > 0.28));
  assert.ok(replay.case.angleTo(flying.case) < 1e-6);
  assert.deepEqual(replay.points, flying.points);
});

test("a hip catch stretches into a quiet trailing guard before the opposite reel takes over", () => {
  const m = rider(),
    stage = { demo: 5 };
  const at = (frame) => {
    stage.clock = frame * dt;
    return sample(m, scoutStudy(stage));
  };
  const loaded = at(75),
    cast = at(103),
    reach = at(123),
    catchAgain = at(167);
  assert.ok(loaded.boot.z - loaded.ankle.z > 0.54);
  assert.ok(loaded.a.y - loaded.b.y > 0.24);
  for (const at of [cast, reach]) {
    assert.ok(at.head.z > at.hips.z + 0.4);
    assert.ok(at.edge.z < at.a.z - 0.55 && at.tip.z < at.b.z - 0.55);
    assert.ok(Math.max(at.a.y, at.b.y) < at.head.y);
    assert.ok(at.a.distanceTo(at.b) < 0.94 && at.ankle.distanceTo(at.boot) < 0.72);
  }
  assert.ok(catchAgain.b.y - catchAgain.a.y > 0.33);
  assert.ok(catchAgain.ankle.z > catchAgain.boot.z + 0.34);
});

function releaseLine(steer, observe, interrupt = "", delay = 0) {
  const g = new Run({ intro: true });
  if (!g.p.free) g.toggleLook();
  for (let i = 0; i < 210; i++) {
    g.step(dt, {
      z: 1,
      jump: i === 40,
      left: i >= 56 && i < 96,
      x: i >= 96 + delay && i < 160 ? steer : 0,
      right: interrupt === "catch" && i >= 132,
      dash: interrupt === "dodge" && i === 132,
    });
    if (i >= 95) observe(g, i, g.p.flightState.cork);
  }
}

test("a full steering throw turns around the belt with split boots and a smooth return on either side", () => {
  for (const steer of [-1, 1]) {
    const m = suit(rider(true));
    let upsideDown = 0,
      previous,
      finished = false;
    releaseLine(steer, (g, tick, cork) => {
      if (cork) assert.equal(cork.side, steer);
      const pose = sample(m, g);
      const orientation = m.bones.hips.quaternion.clone();
      if (previous) assert.ok(previous.angleTo(orientation) < 0.24, "hip snap at " + tick);
      previous = orientation;
      if (pose.hips.y - pose.head.y > 0.28) {
        assert.ok(cork);
        assert.ok(pose.ankle.distanceTo(pose.boot) > 0.51);
        upsideDown++;
      }
      if (tick > 185 && !cork && pose.head.y > pose.hips.y) finished = true;
    });
    assert.ok(upsideDown >= 6 && finished);
  }
});

test("steering just after release catches the flip, but a later course correction stays level", () => {
  for (const delay of [1, 6, 12, 19]) {
    let first;
    releaseLine(
      1,
      (g, tick, cork) => {
        if (cork) first ??= tick;
      },
      "",
      delay,
    );
    assert.equal(first, delay < 19 ? 96 + delay : undefined);
  }
});

test("steering gently stays in glide and a low roof or a tree rules out the rotation", () => {
  releaseLine(0.72, (g, tick, cork) => assert.ok(!cork));
  const p = { pos: new V(0, 14, 0), vel: new V(0, 3, 30) };
  const across = (_x, z) => z > 10 && z < 15;
  const district = { surface: () => 0 };
  assert.ok(clearArc(p, district, 0.8, 1.6));
  assert.ok(!clearArc(p, { surface: (x, z) => (across(x, z) ? 15 : 0) }, 0.8, 1.6));
  assert.ok(!clearArc(p, { ...district, treeAt: across }, 0.8, 1.6));
});

test("a fresh hook and a dodge take control mid-turn before the Scout has righted herself", () => {
  for (const kind of ["catch", "dodge"]) {
    releaseLine(
      1,
      (g, tick, cork) => {
        if (tick === 133) {
          assert.ok(cork?.stop > 0);
          assert.ok(kind === "catch" ? g.p.cable === "roof" : g.p.dash > 0);
        }
        if (tick >= 170) assert.ok(!cork);
      },
      kind,
    );
  }
});

test("a second roof hook seats independently while the old hand still owns a line", () => {
  const m = suit(rider(true)),
    g = new Run();
  g.p.free = true;
  const [right, left] = m.sides;
  const trigger = (side) => Math.abs(side.glove[0].base.rotation.z);
  for (let i = 0; i <= 140; i++) {
    g.step(dt, { z: 1, jump: i === 13, left: i >= 25 && i < 117, right: i >= 68 });
    const pose = sample(m, g);
    if (i === 59) {
      assert.ok(g.p.roof[0] && !g.p.roof[1]);
      assert.ok(trigger(left) < 0.025 && trigger(right) > 0.05);
      assert.ok(pose.a.y > pose.b.y + 0.24 && pose.edge.y > pose.tip.y + 0.54);
      assert.ok(pose.boot.z > pose.ankle.z + 0.54);
    }
    if (i === 93) {
      assert.ok(g.p.roof.every(Boolean));
      assert.ok(trigger(left) < 0.025 && trigger(right) < 0.025);
      assert.ok(g.p.flightState.reels.right.pulse > 0.55);
      assert.ok(Math.abs(pose.a.y - pose.b.y) < 0.22 && Math.max(pose.tip.z, pose.edge.z) < -0.51);
    }
    if (i === 140) {
      assert.ok(!g.p.roof[0] && g.p.roof[1]);
      assert.ok(trigger(right) < 0.025 && trigger(left) > 0.05);
      assert.ok(pose.b.y > pose.a.y + 0.32 && pose.tip.y > pose.edge.y + 0.91);
      assert.ok(pose.boot.y > pose.ankle.y + 0.32);
    }
  }
});

test("the glove, pommel hose and sword clear the outgoing cable during launches and reversals", () => {
  const m = suit(rider(true));
  const { position } = m.root.getObjectByName("Hoses and jacket hem").geometry.attributes;
  const wire = new Ray(),
    tip = new V(),
    a = new V(),
    b = new V(),
    v = new V(),
    near = new V();
  const ring = (k, point) => {
    point.setScalar(0);
    for (let i = 0; i < 6; i++) point.add(v.fromBufferAttribute(position, 6 * k + i));
    point.multiplyScalar(1 / 6).applyMatrix4(m.root.matrixWorld);
  };
  let checks = 0;
  for (const route of ["gate", "pair", "reverse", "left", "trees"]) {
    const g = new Run({
      mode: route === "gate" ? "trial" : "hunt",
      forest: route === "reverse" || route === "trees",
    });
    const p = g.p;
    p.free = true;
    const reverse = route === "reverse";
    for (let i = 0; i < (g.trial ? 340 : 156); i++) {
      g.step(
        dt,
        g.trial
          ? { hook: true, z: 1 }
          : {
              z: 1,
              jump: i === 13,
              left: i >= 25 && (!reverse || i < 87),
              right: route !== "left" && i >= (reverse ? 87 : 25),
              x: i < 25 ? 0 : route === "left" ? -0.6 : !reverse ? 0 : i < 87 ? -0.65 : 1,
              dx: reverse && i === 82 ? 1.92 : 0,
            },
      );
      sample(m, g);
      for (const [j, side] of m.sides.entries()) {
        const anchor = p.roof[1 - j];
        if (!anchor || (anchor.line?.age ?? p.hookTime) < 0.07) continue;
        // Use the actual first segment from the hip port. Only a ray
        // close to the harness can be reached by a blade or hose.
        side.port.getWorldPosition(wire.origin);
        cablePoint(tip, wire.origin, anchor, p, 0.05, g.time, side.s);
        const span = tip.distanceToSquared(wire.origin);
        wire.direction.subVectors(tip, wire.origin).normalize();
        const clearance = (radius, label) => {
          const d = wire.distanceSqToSegment(a, b, near);
          if (wire.origin.distanceToSquared(near) <= span)
            assert.ok(d > radius * radius, route + " frame " + i + " " + label);
        };
        side.hand.getWorldPosition(a);
        assert.ok(wire.distanceToPoint(a) > 0.045);
        // Passing above the anchor brings the low wire up the shin.
        // A direction reversal brings it back past the elbow.
        assert.ok(wire.distanceToPoint(side.shin.getWorldPosition(a)) > 0.071);
        assert.ok(wire.distanceToPoint(side.fore.getWorldPosition(a)) > 0.041);
        propPoint(side, a, 0.1);
        propPoint(side, b);
        clearance(0.016, "blade");
        ring(j * 19, a);
        for (let k = 1; k < 19; k++) {
          ring(j * 19 + k, b);
          clearance(0.011, "hose");
          a.copy(b);
        }
        checks++;
      }
    }
  }
  assert.ok(checks > 800);
});

test("the pressure loop slips over the raised knee and around the bent elbow on release", () => {
  const m = suit(rider(true));
  const { position } = m.root.getObjectByName("Hoses and jacket hem").geometry.attributes;
  const v = new V(),
    point = new V(),
    line = new Line3();
  for (const forest of [false, true]) {
    const g = new Run({ forest });
    g.p.free = true;
    const j = forest ? 0 : 1;
    const { shin, fore, carrier, inlet, blade } = m.sides[j];
    for (let i = 0; i < 242; i++) {
      g.step(dt, {
        z: i < 226 ? 1 : 0,
        jump: i === 13,
        left: i >= 25 && (forest || i < 117),
        right: forest ? i >= 25 : i >= 68 && i < 195,
      });
      if (i < 95) continue;
      sample(m, g);
      const knee = shin.getWorldPosition(new V()),
        elbow = fore.getWorldPosition(new V());
      for (let k = 0; k < 19; k++) {
        line.start.copy(line.end);
        line.end.setScalar(0);
        for (let h = 0; h < 6; h++) line.end.add(v.fromBufferAttribute(position, (j * 19 + k) * 6 + h));
        m.root.localToWorld(line.end.divideScalar(6));
        if (!k) {
          const reel = carrier.localToWorld(v.set(0.128 * m.sides[j].s, 0, 0.12));
          assert.ok(line.end.distanceTo(reel) < 0.0001);
          continue;
        }
        assert.ok(line.closestPointToPoint(knee, true, point).distanceTo(knee) > 0.077, "knee " + i);
        assert.ok(line.closestPointToPoint(elbow, true, point).distanceTo(elbow) > 0.047, "elbow " + i);
      }
      assert.ok(line.end.distanceTo(blade.localToWorld(v.copy(inlet))) < 0.0001);
    }
  }
});

test("an open-air lateral dodge rolls over the belt and opens into the glide", () => {
  for (const direction of [-1, 1]) {
    const m = rider(),
      g = new Run();
    let inverted = 0,
      opened = false;
    for (let i = 0; i < 174; i++) {
      g.step(dt, {
        jump: i === 3,
        z: i < 92 ? 1 : 0,
        rise: i > 3 && i < 75,
        x: i >= 92 ? direction : 0,
        dash: i === 92,
      });
      if (i < 92) continue;
      const { head, hips, ankle, boot, a, b } = sample(m, g);
      if (head.y < hips.y - 0.2 && Math.min(ankle.y, boot.y) > head.y + 0.44) inverted++;
      if (inverted && head.y > hips.y && a.distanceTo(b) > 0.81) opened = true;
      // One sword reaches well beyond its mate as the belt comes
      // around. On the glide the hand falls behind the other guard.
      if (i === 144) {
        assert.ok((a.z - b.z) * direction > 0.57);
        assert.ok((head.x - hips.x) * direction > 0.19);
      }
      if (i === 162) {
        assert.ok((a.y - b.y) * direction < -0.1);
        assert.ok((head.x - hips.x) * direction < -0.055);
      }
    }
    assert.ok(inverted >= 5 && opened);
    assert.ok(g.p.gas < 100 && g.p.gas > 96);
  }
});

test("a low tree or roof on the dodge trajectory keeps the pilot in a shallow bank", () => {
  const peak = (district) => {
    const { p } = new Run();
    p.ground = false;
    p.pos.set(0, 21, 0);
    p.floor = p.surface = 0;
    p.vel.set(0, 0, -16);
    for (let i = 0; i < 50; i++) advanceFlight(p, null, dt, district);
    p.vel.set(32, 6, 0);
    let angle = 0;
    for (let i = 0; i < 80; i++) {
      p.dash = Math.max(0, 0.173 - i * dt);
      advanceFlight(p, null, dt, district);
      angle = Math.max(angle, Math.abs(p.flightState.rollAngle));
    }
    return angle;
  };
  assert.ok(peak({ surface: () => 0 }) > 6);
  assert.equal(peak({ surface: (x) => (x > 5 ? 21 : 0) }), 0);
  assert.equal(peak({ surface: () => 0, treeAt: (x) => x > 4 }), 0);
});

test("the index loads the trigger independently and both blades stay seated through the passing cut", () => {
  const m = suit(rider(true)),
    stage = { demo: 6, take: 0 };
  let turn = 0,
    separate = 0,
    tight = 0,
    previous;
  const poses = [];
  for (let tick = 0; tick < 250; tick++) {
    stage.clock = tick * dt;
    const g = scoutStudy(stage);
    sample(m, g);
    const joints = [];
    for (const side of m.sides) {
      const { glove, blade, tip } = side;
      assert.equal(glove.length, 5);
      assert.ok(propPoint(side, new V()).distanceTo(tip.getWorldPosition(new V())) < 1e-6);
      const band = blade.worldToLocal(tip.getWorldPosition(new V()));
      assert.ok(Math.abs(band.x) + Math.abs(band.y) < 1e-6);
      turn = Math.max(turn, Math.abs(glove[4].base.rotation.x));
      separate = Math.max(separate, Math.abs(glove[0].base.rotation.z - glove[2].base.rotation.z));
      tight = Math.max(tight, -glove[3].end.rotation.z * side.s);
      for (const { base, end } of glove) {
        assert.ok(base.userData.cosmetic && end.userData.cosmetic);
        joints.push(base.quaternion.clone(), end.quaternion.clone());
      }
    }
    if (previous) joints.forEach((q, i) => assert.ok(q.angleTo(previous[i]) < 0.09));
    if (tick === 89) poses.push(...joints);
    previous = joints;
  }
  assert.ok(turn > 0.15 && separate > 0.08 && tight > 0.028);
  stage.clock = 89 * dt;
  sample(m, scoutStudy(stage));
  for (const { glove } of m.sides)
    for (const { base, end } of glove) {
      assert.ok(base.quaternion.angleTo(poses.shift()) < 1e-6);
      assert.ok(end.quaternion.angleTo(poses.shift()) < 1e-6);
    }
});

test("a racing wrist clears the pressure bottles and reel through two strides and an airborne dodge", () => {
  const m = suit(rider(true));
  const wrist = new V(),
    palm = new V();
  for (const sprint of [true, false]) {
    const g = new Run({ forest: sprint });
    for (let i = 0; i < (sprint ? 260 : 115); i++) {
      g.step(dt, {
        z: 1,
        jump: !sprint && i === 3,
        x: !sprint && i >= 38 ? 1 : 0,
        dash: !sprint && i === 38,
      });
      sample(m, g);
      for (const { carrier, s, hand, blade } of m.sides) {
        // Bounds in the moving case's local frame, including its brass cap.
        function clearance(v) {
          const box = Math.max(Math.abs(v.x) - 0.058, Math.abs(v.y) - 0.14, Math.abs(v.z) - 0.213);
          const spool = Math.max(Math.abs(v.x - s * 0.064) - 0.056, Math.hypot(v.y, v.z - 0.12) - 0.073);
          return Math.min(box, spool);
        }
        carrier.worldToLocal(hand.getWorldPosition(wrist));
        carrier.worldToLocal(blade.getWorldPosition(palm));
        assert.ok(clearance(wrist) > 0.025 && clearance(palm) > 0.045, "case at " + i + " on " + s);
        // Test the span next to the moving case, not only the hilt or
        // the tip. A straight trail can pass closer than a wide guard.
        if (sprint) {
          for (let j = 1; j <= 18; j++) {
            const edge = carrier.worldToLocal(blade.localToWorld(new V(0, 0, 0.05 * j)));
            assert.ok(clearance(edge) > 0.04, "blade at " + i + " on " + s);
          }
        }
      }
    }
  }
});

test("the temple strands separate during an inversion and the eyes hold focus across the strike", () => {
  const m = suit(rider(true));
  const lid = { value: 0 };
  m.mesh = { material: { userData: { eyelid: lid } } };
  const stage = { demo: 0 };
  let spread = 0,
    peaked = 0,
    last;
  for (let frame = 0; frame < 240; frame++) {
    stage.clock = frame * dt;
    sample(m, scoutStudy(stage));
    const { temple1, nape1, ear1 } = m.bones;
    assert.ok(temple1.userData.cosmetic && nape1.userData.cosmetic);
    spread = Math.max(spread, temple1.quaternion.angleTo(nape1.quaternion));
    peaked = Math.max(peaked, Math.abs(ear1.rotation.x));
    if (last) assert.ok(last.angleTo(nape1.quaternion) < 0.24);
    last = nape1.quaternion.clone();
  }
  assert.ok(spread > 0.27 && peaked > 0.17);
  const nape = { demo: 6, take: 2, clock: 2.46 };
  sample(m, scoutStudy(nape));
  assert.ok(lid.value > 0.08 && lid.value < 0.4);
});

test("the blade hoses bend around the torso without snapping as a glove passes the reel", () => {
  const m = suit(rider(true));
  const { position } = m.root.getObjectByName("Hoses and jacket hem").geometry.attributes;
  // Each hose is an indexed tube of 19 hexagonal cross-sections. Check
  // the actual deformed vertices against the body in the root's frame.
  const rings = 19,
    sides = 6,
    vertex = new V(),
    center = new V();
  const guard = [
    ["chest", 0.161],
    ["hips", 0.186],
    ["spine", 0.146],
  ].map(([name, r]) => ({
    bone: m.bones[name],
    r,
    origin: new V(),
  }));
  for (const mode of ["sprint", "roll", "cut"]) {
    const g = new Run({ forest: mode === "sprint" }),
      stage = { demo: 2 };
    const history = Array.from({ length: 2 * rings }, () => new V());
    for (let tick = 0; tick < 270; tick++) {
      if (mode === "cut") {
        stage.clock = tick * dt;
        sample(m, scoutStudy(stage));
      } else {
        g.step(
          dt,
          mode === "sprint"
            ? { z: 1 }
            : {
                jump: tick === 3,
                z: tick < 92 ? 1 : 0,
                rise: tick > 3 && tick < 75,
                x: tick >= 92 ? 1 : 0,
                dash: tick === 92,
              },
        );
        sample(m, g);
      }
      for (const { bone, origin } of guard) m.root.worldToLocal(bone.getWorldPosition(origin));
      for (let j = 0; j < history.length; j++) {
        center.set(0, 0, 0);
        for (let k = 0; k < sides; k++) center.add(vertex.fromBufferAttribute(position, j * sides + k));
        center.divideScalar(sides);
        for (const { origin, r } of guard)
          assert.ok(center.distanceTo(origin) > r, "torso in " + mode + " frame " + tick);
        // The root yaw can track a new target instantly. Measure visible
        // motion in world space after removing translation.
        center.applyMatrix4(m.root.matrixWorld).sub(m.root.position);
        if (tick > 0) assert.ok(center.distanceTo(history[j]) < 0.18, "hose in " + mode + " frame " + tick);
        history[j].copy(center);
      }
    }
  }
});

test("the ball of the foot stays planted as the heel lifts through a fast stride", () => {
  const m = suit(rider(true)),
    g = new Run({ forest: true });
  const { forefoot, foot } = m.sides[1];
  assert.ok(forefoot.userData.cosmetic && forefoot.parent === foot);
  let anchor,
    heelRise = 0,
    flex = 0;
  for (let tick = 0; tick < 78; tick++) {
    g.step(dt, { z: 1 });
    sample(m, g);
    if (tick < 60) continue;
    const toe = forefoot.localToWorld(new V(0, -0.01475, 0.0516));
    const heel = foot.localToWorld(new V(0, -0.127, -0.042));
    if (tick <= 67) {
      anchor ??= toe;
      assert.ok(Math.abs(toe.z - anchor.z) < 0.003);
      assert.ok(Math.abs(toe.y) < 0.003);
      heelRise = Math.max(heelRise, heel.y);
    }
    flex = Math.max(flex, -forefoot.rotation.x);
  }
  assert.ok(heelRise > 0.022 && flex > 0.29);
  assert.ok(Math.abs(forefoot.rotation.x) < 0.001);
});

test("boot soles clear the street through sprint pickup, impact and the exit from a skid", () => {
  const m = suit(rider(true));
  for (const take of ["sprint", "landing", "brake"]) {
    const stage = { demo: 3 };
    const run = new Run({ forest: take === "sprint" });
    let contacts = 0;
    for (let tick = 0; tick < (take === "sprint" ? 45 : 335); tick++) {
      stage.clock = tick * dt;
      const g = take === "landing" ? scoutStudy(stage) : run;
      if (g === run)
        g.step(
          dt,
          take === "sprint"
            ? { z: 1 }
            : {
                z: 1,
                jump: tick === 2,
                rise: tick >= 3 && tick < 90,
                dive: tick >= 105 && tick <= 280,
              },
        );
      if (!g.p.ground || g.p.pos.y > 0.01) continue;
      sample(m, g);
      for (const { foot, forefoot } of m.sides) {
        const heel = foot.localToWorld(new V(0, -0.127, -0.042));
        const toe = forefoot.localToWorld(new V(0, -0.01475, 0.0516));
        assert.ok(Math.min(heel.y, toe.y) > -0.006, take + " at " + tick);
        if (Math.min(heel.y, toe.y) < 0.012) contacts++;
      }
    }
    assert.ok(contacts > 15, take + " made too few supporting contacts");
  }
});

test("a held skid transfers the guard across the shoulder before rising into the stride", () => {
  const m = rider(),
    g = new Run();
  g.p.free = true;
  let windup, sweep, recover;
  for (let i = 0; i <= 315; i++) {
    g.step(dt, { z: 1, jump: i === 2, rise: i >= 3 && i < 90, dive: i >= 105 });
    if (i === 240) windup = sample(m, g);
    if (i === 270) sweep = sample(m, g);
    if (i === 315) recover = sample(m, g);
  }
  assert.ok(g.p.skate && windup.tip.z - sweep.tip.z > 1.46);
  assert.ok(windup.b.distanceTo(sweep.b) > 0.54 && sweep.b.distanceTo(recover.b) > 0.31);
  assert.ok(windup.boot.z - sweep.boot.z > 0.094 && sweep.hips.y < recover.hips.y - 0.087);
});

test("a reversing catch turns through one arc while the boots and shoulders change shape", () => {
  const m = rider();
  const stage = { demo: 5 };
  let before = 0,
    peak = 0;
  let seat, open;
  for (let frame = 137; frame < 203; frame++) {
    stage.clock = frame * dt;
    const g = scoutStudy(stage);
    const { yaw, turn } = g.p.flightState;
    if (frame > 137) assert.ok(yaw >= before - 0.0005, "heading reversed at " + frame);
    before = yaw;
    peak = Math.max(peak, turn);
    if (frame === 159) seat = sample(m, g);
    if (frame === 197) open = sample(m, g);
  }
  assert.ok(before > 2.2 && peak > 5 && peak < 10);
  assert.ok(open.head.y - open.hips.y < seat.head.y - seat.hips.y - 0.18);
  assert.ok(open.tip.z < open.head.z - 1.18 && open.edge.z < open.a.z - 0.48);
  assert.ok(open.a.distanceTo(open.b) < seat.a.distanceTo(seat.b) - 0.18);
  assert.ok(open.boot.distanceTo(seat.boot) > 0.75);
  assert.ok(open.ankle.y > seat.ankle.y + 0.31);
});

test("a hot release into a forward jet folds over one shoulder before opening on descent", () => {
  const m = rider(),
    g = new Run({ intro: true });
  g.p.free = true;
  const at = (frame) => {
    for (; tick <= frame * 2; tick++) {
      const n = tick / 2;
      g.step(dt, {
        z: n < 124 ? 1 : 0,
        jump: n === 20,
        left: n >= 28 && n < 58,
        right: n >= 68 && n < 99,
        dash: n === 106,
      });
      g.take();
    }
    return sample(m, g);
  };
  let tick = 0;
  const enter = at(108),
    tuck = at(124),
    open = at(136),
    fan = at(146),
    descend = at(156),
    extend = at(180);
  assert.ok(enter.head.y > enter.hips.y + 0.24);
  assert.ok(tuck.head.y < tuck.hips.y - 0.38);
  assert.ok(tuck.ankle.distanceTo(tuck.boot) < 0.37 && tuck.a.distanceTo(tuck.b) < 0.89);
  // Lengthen along the axis of the flip, keeping both boots close.
  assert.ok(open.ankle.distanceTo(open.boot) < 0.46 && open.a.distanceTo(open.b) < 0.85);
  assert.ok(open.head.distanceTo(open.ankle) > 1.23 && open.head.distanceTo(open.boot) > 1.27);
  assert.ok(open.head.y > open.hips.y + 0.33);
  // She opens the blades on different planes. The leading knee
  // is already down while the other boot stays behind the belt.
  assert.ok(fan.edge.y > fan.a.y + 0.16 && fan.tip.y < fan.b.y - 0.44);
  assert.ok(fan.boot.y > fan.ankle.y + 0.18);
  assert.ok(descend.edge.y < fan.edge.y - 0.1);
  assert.ok(extend.head.z > extend.hips.z + 0.47 && descend.head.z > descend.hips.z + 0.47);
  assert.ok(extend.boot.y - extend.ankle.y > 0.3 && extend.boot.y > descend.boot.y + 0.12);
  for (const glide of [descend, extend]) {
    assert.ok(glide.edge.z < glide.a.z - 0.6 && glide.tip.z < glide.b.z - 0.54);
    assert.ok(glide.head.z > glide.a.z + 0.5 && glide.head.z > glide.b.z + 0.5);
  }
  assert.ok(g.p.gas < 100);
});

test("the roof edge loads the hips, then the free knee clears the departing stride", () => {
  const m = rider(),
    g = new Run({ intro: true });
  g.p.free = true;
  const start = sample(m, g);
  let loaded, clear;
  for (let i = 0; i < 40; i++) {
    g.step(dt, { z: 1 });
    const pose = sample(m, g);
    if (g.p.ground) loaded = pose;
    if (i >= 12) {
      assert.ok(pose.edge.z < pose.a.z - 0.4 && pose.tip.z < pose.b.z - 0.4, "edge " + i);
      assert.ok(Math.max(pose.a.z, pose.b.z) < pose.hips.z, "hands reaching forward at " + i);
    }
    if (!g.p.ground) {
      assert.ok(pose.ankle.z - pose.boot.z > 0.91, "double step off the edge at " + i);
    }
    if (g.p.flightState.age > 0.14) {
      clear = pose;
      break;
    }
  }
  assert.ok(start.hips.y - loaded.hips.y > 0.12 && loaded.head.z > start.head.z + 0.23);
  assert.ok(clear.hips.y > loaded.hips.y + 0.088);
  assert.ok(Math.abs(clear.ankle.z - clear.boot.z) > 0.81);
  assert.ok(loaded.b.y - loaded.a.y > 0.14);
  assert.ok(clear.a.y - clear.b.y > 0.28 && clear.edge.y - clear.tip.y > 0.69);
});

test("the incoming boot and sword clear the roof before the ground plane changes", () => {
  const m = rider(),
    stage = { demo: 5 };
  let split, up, touch, crouch;
  let peak = 0,
    last;
  for (let frame = 220; frame <= 300; frame++) {
    stage.clock = frame * dt;
    const g = scoutStudy(stage),
      s = sample(m, g);
    if (last) peak = Math.max(peak, s.edge.distanceTo(last.edge), s.tip.distanceTo(last.tip));
    if (frame === 232) split = s;
    if (frame === 260) {
      up = s;
      assert.equal(g.p.floor, 0);
    }
    if (frame === 280) touch = s;
    if (frame === 300) crouch = s;
    last = s;
  }
  assert.ok(up.head.y - split.head.y > 0.19);
  assert.ok(split.boot.y - up.boot.y > 0.54 && up.boot.z - up.ankle.z > 0.44);
  assert.ok(split.ankle.y > up.ankle.y + 0.2);
  assert.ok(touch.boot.y - touch.ankle.y > 0.15 && crouch.hips.y < touch.hips.y - 0.36);
  assert.ok(peak < 0.33, "sword tip moved " + peak + " m relative to the pilot in one tick");
});

test("on a sprint pickup and stop the loaded boot stays still as the other steps through", () => {
  const m = suit(rider(true)),
    g = new Run({ forest: true });
  const [right, left] = m.sides;
  let push, plant, brace, stand;
  const toe = (side) => side.forefoot.localToWorld(new V(0, -0.01475, 0.0516));
  for (let tick = 0; tick <= 132; tick++) {
    g.step(dt, { z: tick < 65 ? 1 : 0 });
    const pose = sample(m, g);
    if (tick >= 3 && tick <= 9) {
      const here = toe(right);
      push ??= here;
      assert.ok(Math.abs(here.z - push.z) < 0.004 && Math.abs(here.y) < 0.003);
      if (tick === 4) assert.ok(toe(left).y > 0.061);
    }
    if (tick >= 82 && tick <= 94) {
      const here = toe(right);
      plant ??= here;
      assert.ok(Math.abs(here.z - plant.z) < 0.006 && Math.abs(here.y) < 0.003);
      if (tick === 82) brace = pose;
      if (tick === 87) assert.ok(toe(left).y > 0.046);
    }
    if (tick === 132) stand = pose;
  }
  assert.ok(stand.hips.y - brace.hips.y > 0.17 && brace.ankle.z - brace.boot.z > 0.64);
  assert.ok(stand.head.y - brace.head.y > 0.18);
  assert.ok(brace.a.z < 0 && brace.b.z < 0 && Math.abs(brace.a.z - brace.b.z) > 0.045);
  assert.ok(brace.tip.z < -0.51 && brace.edge.z < -0.51);
});

// The street corner north of the relay start. An almost square-on jump
// used to swivel twice, sweep both swords through the masonry and leave
// the boots dangling at the same height all the way down.
function againstWall(side) {
  const g = new Run({ intro: true });
  const { p } = g;
  p.free = p.ground = true;
  p.pos.set(49.103, 0.105, -79.1093);
  p.yaw = p.view = 0.01 * side;
  p.floor = p.surface = 0.105;
  for (let i = 0; i < 36; i++) {
    g.step(dt, {});
    g.take();
  }
  return g;
}

test("a wall spring tucks over the belt, opens individually and sets a boot against the facade", () => {
  for (const side of [-1, 1]) {
    const g = againstWall(side),
      m = rider();
    const { p } = g;
    let point = new V();
    for (let i = 0; i < 175; i++) {
      g.step(dt, { z: 1, jump: i === 0, rise: i > 0 && i < 38 });
      g.take();
      const pose = sample(m, g);
      if (i === 0) assert.ok(p.kickNormal.dot(p.vel) > 1);
      assert.ok(Math.abs(p.flightState.yaw) < 0.32);
      if (i === 40) {
        assert.ok(pose.head.y + 0.46 < pose.hips.y);
        assert.ok(Math.min(pose.ankle.y, pose.boot.y) > pose.head.y + 0.52);
      }
      const wall = -79.379;
      for (const b of m.sides) assert.ok(propPoint(b, point).z > wall + 0.025);
      if (i >= 110 && i <= 137) {
        const [front, back] = m.sides
          .map(({ foot }) => foot.getWorldPosition(point).z - wall)
          .sort((a, b) => a - b);
        assert.ok(Math.abs(front - 0.122) < 0.014 && back > 0.53);
      }
    }
  }
});

test("a second jump, a gas pulse and a free cut can interrupt the wall spring without a body snap", () => {
  for (const [key, at] of [
    ["jump", 111],
    ["dash", 27],
    ["strike", 34],
    ["right", 55],
  ]) {
    const g = againstWall(1),
      m = rider();
    let old;
    const ori = m.sides.map(({ hand }) => hand.quaternion.clone());
    for (let i = 0; i < 165; i++) {
      g.step(dt, {
        z: 1,
        jump: i === 0,
        rise: i > 0 && i < 38,
        ...(i === at || (key === "right" && i > at && i < at + 50) ? { [key]: true } : {}),
      });
      g.take();
      const { p } = g;
      sample(m, g);
      const head = m.bones.head.getWorldPosition(new V()).sub(p.pos);
      if (i === at) {
        if (key === "strike") assert.ok(p.flightState.action);
        if (key === "dash") assert.ok(p.dash);
      }
      if (old) assert.ok(head.distanceTo(old) < 0.14, `${key} head at ${i}`);
      for (const [j, { hand }] of m.sides.entries()) {
        if (old) assert.ok(ori[j].angleTo(hand.quaternion) < 0.6, `${key} wrist at ${i}`);
        ori[j].copy(hand.quaternion);
      }
      old = head;
    }
  }
});

test("an oblique gas kick gathers one guard, stretches the other and exchanges the leading knee", () => {
  const district = { surface: () => 0 };
  for (const side of [-1, 1]) {
    const g = new Run(),
      m = rider();
    const { p } = g;
    p.ground = false;
    p.pos.set(0, 21, 0);
    p.floor = p.surface = 0;
    p.vel.set(0, 0, -29);
    for (let i = 0; i < 87; i++) advanceFlight(p, null, dt, district);
    p.vel.set(15 * side, 5, -34);
    let tick = 0;
    const at = (time) => {
      for (; tick <= time; tick++) {
        g.time = tick * dt;
        p.dash = Math.max(0, 0.173 - g.time);
        advanceFlight(p, null, dt, district);
      }
      return sample(m, g);
    };
    const close = at(24),
      reach = at(48),
      swap = at(60);
    assert.ok(close.a.distanceTo(close.b) < 0.82 && reach.a.distanceTo(reach.b) > 1.02);
    // The head and free foot travel through opposite arcs, including
    // when the player aims the boost to the other side.
    assert.ok((close.head.x - close.hips.x) * side < -0.39);
    assert.ok((swap.head.x - swap.hips.x) * side > 0.25);
    assert.ok((close.ankle.z - close.boot.z) * side < -0.46);
    assert.ok((swap.ankle.z - swap.boot.z) * side > 0.69);
    assert.ok(close.head.y > close.hips.y && swap.head.y > swap.hips.y);
  }
});
