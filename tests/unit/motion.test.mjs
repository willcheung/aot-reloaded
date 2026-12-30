import { test } from "node:test";
import assert from "node:assert/strict";
import { demos, scoutLens, scoutStudy } from "../../src/animation/scout-study.mjs";
import { PerspectiveCamera, DirectionalLight, Quaternion } from "three";
import { Run } from "../../src/simulation.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { V, pi } from "../../src/shared.mjs";
import { scoutPose } from "../../src/animation/motion.mjs";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { moves } from "../../src/game/skills.mjs";
import { hurt } from "../../src/game/scout.mjs";
import { cameraRig } from "../../src/render/camera.mjs";
import { fallStudy } from "../../src/animation/fall-study.mjs";
import { hands } from "../../src/animation/grip.mjs";
import { advanceFalls } from "../../src/animation/fall.mjs";
import { fullCharge } from "../../src/game/shift.mjs";
import { resupply } from "../../src/game/swarm.mjs";
import { roster } from "../../src/characters/blueprints.mjs";

const dt = 1 / 120;
function until(g, condition, seconds = 5, input = {}) {
  for (let i = 0; i < seconds * 120 && !g.result && !condition(); i++) g.step(dt, input);
  assert.ok(condition(), [g.mode, g.e.id, g.time, g.p.queue?.index, g.p.pass?.move, g.result].join(" "));
}
function placeScout(p, t) {
  const m = rig("rider");
  m.root.add(m.bones.hips);
  m.root.rotation.set(0, pi - p.yaw, 0);
  m.root.position.copy(p.pos);
  m.root.scale.setScalar(m.profile.height / 1.8);
  scoutPose(m, t, pilotMotion(p));
  m.root.updateMatrixWorld(true);
  return m;
}
const at = (bone) => bone.getWorldPosition(new V());
const finite = (bone) => bone.matrixWorld.elements.every(Number.isFinite);
const qId = new Quaternion();

test("a falling Titan reaches, braces at the eave, yields at the elbow and twists through the waist", () => {
  const g = fallStudy({ index: 0, site: 0, clock: 0.38 }),
    b = g.e.fall;
  const lead = b.response.lead;
  const arm = b.arms.find((a) => a.side === lead);
  const visual = rig("attack", 0, true);
  const finger = visual.sides.find((s) => s.s === lead).fingers;
  hands(visual, b);
  assert.equal(finger[0].tip.quaternion.angleTo(qId), 0);
  const initial = arm.shoulder.p.distanceTo(arm.palm.p);
  const rib = g.e.model.bones.spine;
  const head = g.e.model.bones.head;
  const start = rib.quaternion.clone();
  const lengths = b.legs.map((l) => l.leg.p.distanceTo(l.ankle.p));
  advanceFalls(g, 0.24, true);
  hands(visual, b);
  assert.ok(finger[0].tip.quaternion.angleTo(qId) > finger[3].tip.quaternion.angleTo(qId) + 0.05);
  assert.ok(arm.extend > 0.5);
  assert.equal(arm.palm.stamp, Infinity);
  advanceFalls(g, 0.64, true);
  assert.ok(arm.palm.stamp + 0.15 < b.chest.stamp);
  assert.ok(arm.shoulder.p.distanceTo(arm.palm.p) < initial * 0.76);
  assert.ok(rib.quaternion.angleTo(start) > 0.19);
  assert.ok(head.quaternion.angleTo(b.response.head) > 0.12);
  const bends = b.legs.map((l, i) => lengths[i] - l.leg.p.distanceTo(l.ankle.p));
  assert.ok(Math.max(...bends) > 1.3 && Math.abs(bends[0] - bends[1]) > 0.6);
  advanceFalls(g, 4.23, true);
  assert.ok(b.still && b.nodes.every((n) => !n.v.lengthSq()));
  assert.ok(b.head.stamp > b.chest.stamp);
  hands(visual, null);
  assert.ok(
    finger.every(
      (d) => d.knuckle.quaternion.angleTo(qId) === 0 && (!d.tip || d.tip.quaternion.angleTo(qId) === 0),
    ),
  );
});

test("turning, catching the ground and coming to rest keep the render skeleton on the physical joints", () => {
  for (const site of [0, 1, 2]) {
    const g = fallStudy({ index: 0, site, clock: 0.38 }),
      b = g.e.fall;
    const m = g.e.model;
    let largest = 0;
    for (let j = 0; j < 300; j++) {
      advanceFalls(g, 1 / 60, true);
      assert.ok(m.list.every(finite));
      assert.ok(b.ribs.rotation.angleTo(b.pelvis.rotation) < 0.64);
      const pairs = [
        [m.bones.hips, b.hip],
        [m.bones.spine, b.waist],
        [m.bones.neck, b.neck],
      ];
      for (const [i, s] of m.sides.entries()) {
        pairs.push(
          [s.arm, b.arms[i].shoulder],
          [s.fore, b.arms[i].elbow],
          [s.hand, b.arms[i].wrist],
          [s.thigh, b.legs[i].leg],
          [s.shin, b.legs[i].knee],
          [s.foot, b.legs[i].ankle],
        );
      }
      for (const [bone, node] of pairs) largest = Math.max(largest, at(bone).distanceTo(node.p) / g.e.h);
    }
    assert.ok(largest < 0.009, "relative error " + largest);
  }
});

test("a hard landing lowers the hips more deeply, loads both feet, then recovers control", () => {
  const measure = (speed) => {
    const g = new Run(),
      p = g.p;
    p.pos.y += 0.05;
    p.ground = false;
    p.air = 1;
    p.vel.y = -speed;
    let low = 2,
      duration = 0;
    for (let i = 0; i < 110; i++) {
      g.step(dt);
      const m = placeScout(p, g.time);
      assert.ok(m.list.every(finite));
      if (p.land) {
        duration += dt;
        low = Math.min(low, m.bones.hips.position.y);
        if (p.land / p.impactDuration > 0.2 && p.land / p.impactDuration < 0.36)
          for (const s of m.sides) assert.ok(Math.abs(at(s.foot).y - p.floor - 0.125) < 0.019);
      }
    }
    assert.equal(p.land, 0);
    assert.ok(p.ground);
    const events = g.take().filter((k) => k.type === "land");
    assert.equal(events.length, 1);
    assert.equal(events[0].point.y, p.floor);
    return { low, duration };
  };
  const light = measure(9),
    heavy = measure(28);
  assert.ok(heavy.low + 0.26 < light.low);
  assert.ok(heavy.duration > light.duration + 0.19);
});

test("dropping under gravity spreads the arms and anticipates touchdown, a live cable relaxes that pose", () => {
  let g = new Run(),
    p = g.p;
  p.ground = false;
  p.air = 1;
  p.pos.y += 19;
  p.vel.y = -15;
  until(g, () => p.drop > 0.84);
  let model = placeScout(p, g.time);
  // Measure wrist to wrist. The gloves and their tips extend past these bones.
  const span = at(model.sides[0].hand).distanceTo(at(model.sides[1].hand));
  const shoulder = at(model.sides[0].arm).distanceTo(at(model.sides[1].arm));
  assert.ok(span > 3.6 * shoulder);
  for (const side of model.sides) assert.ok(at(side.hand).y > at(side.arm).y - 0.17);
  until(g, () => p.prepare > 0.42);
  assert.equal(p.ground, false);
  until(g, () => p.drop < 0.05, 1, { hook: true });
  assert.equal(p.cable, "titan");
  assert.equal(p.land, 0);
});

test("a lethal aerial hit releases the live pose, retains momentum and waits for the body to land", () => {
  let g = new Run(),
    p = g.p;
  for (let i = 0; i < 48; i++) g.step(dt, { hook: true });
  const last = placeScout(p, g.time + dt);
  assert.ok(hurt(g, 102, new V(12, 8, 8)));
  g.step(dt);
  assert.equal(g.result, "");
  assert.ok(g.down);
  for (const side of last.sides) {
    const location = at(side.hand);
    assert.ok(location.distanceTo(at(g.down.e.model.bones[side.hand.name])) < 0.001);
  }
  const score = g.score;
  until(g, () => !!g.result, 5, { skill: 2, hook: true, strike: true });
  assert.equal(g.score, score);
  assert.equal(g.result, "lost");
  assert.ok(g.down.age > 0.65 && g.down.landedAt);
  assert.ok(g.down.nodes.every((n) => n.p.toArray().every(Number.isFinite)));
  assert.equal(g.district.changed.size, 0);
  assert.equal(g.hits, 0);
});
test("the camera follows the last knockback in all seven hunts without entering walls", () => {
  for (const [start, { id }] of roster.entries()) {
    let g = new Run({ start }),
      cam = new PerspectiveCamera(60, 16 / 9, 0.065, 800),
      lens = cameraRig(cam);
    for (let j = 0; j < 3000 && !g.result; j++) {
      g.step(1 / 30);
      lens.update(g);
      if (!g.down) continue;
      const c = g.down.chest.p,
        screen = c.clone().project(cam);
      assert.ok(cam.position.distanceTo(c) > 1.64, id);
      assert.ok(g.district.surface(cam.position.x, cam.position.z, 0.1) < cam.position.y, id);
      assert.ok(Math.abs(screen.x) < 0.92 && Math.abs(screen.y) < 0.92 && screen.z < 1, id);
    }
    assert.ok(g.down && g.result === "lost", id);
  }
});

test("Vault can open the neck on every target without spending a hit, even from the terrace", () => {
  for (const [start, { id }] of roster.entries()) {
    let g = new Run({ start, scout: "Armin" }),
      p = g.p;
    g.step(1 / 30, { skill: 1 });
    until(g, () => p.pass?.move === "vault");
    let apex = -Infinity,
      hasTucked = false;
    while (p.pass) {
      g.step(dt);
      apex = Math.max(apex, p.pos.y - g.e.face.y);
      if (p.pass?.progress > 0.4 && p.pass.progress < 0.6) {
        const m = placeScout(p, g.time);
        assert.ok(m.list.every(finite));
        // Measure knee flexion in space. After aligning the thigh to
        // the hinge, Euler X can wrap through 90° during a full tuck.
        const { thigh, shin, foot } = m.sides[1];
        const bend = at(shin)
          .sub(at(thigh))
          .angleTo(at(foot).sub(at(shin)));
        hasTucked ||= at(m.bones.head).y < at(m.bones.hips).y && bend > 1.81;
      }
    }
    assert.ok(hasTucked && apex > 1.1, id);
    assert.equal(g.hits, 0);
    assert.ok(p.ready && p.assist > 0, id);
    assert.ok(p.cooldowns[0] > 2.7);
    g.step(dt, { strike: true });
    until(g, () => g.hits === 1);
  }
});
test("Levi's Crosscut resolves each hit once and doubles the returning blade", () => {
  for (const start of [1, 3, 4, 5, 6]) {
    const g = new Run({ start, scout: "Levi" }),
      p = g.p;
    const hp = g.e.hp;
    g.step(dt, { skill: 2 });
    until(g, () => g.hits === 2 && !p.pass);
    assert.equal(g.e.hp, hp - 3);
    assert.equal(g.swings, 2);
    const ev = g.take(),
      arcs = ev.filter((e) => e.type === "arc");
    assert.equal(arcs.length, 2);
    assert.equal(arcs[0].number, -arcs[1].number);
    assert.ok(arcs[1].time - arcs[0].time > 0.25);
    assert.equal(ev.filter((k) => k.type === "skill").length, 1);
  }
});
test("Crosscut carries one spare strike in a swarm without a second gas charge or a third transfer", () => {
  const g = new Run({ mode: "swarm", scout: "Levi" }),
    p = g.p;
  let first = g.e;
  g.step(dt, { skill: 2 });
  until(g, () => g.hits === 1);
  assert.ok(!first.hp && p.relay);
  until(g, () => p.pass?.second);
  const second = g.e;
  assert.notEqual(first, second);
  const gas = p.gas;
  assert.ok(gas > 36);
  until(g, () => !p.pass);
  assert.equal(g.hits, 2);
  assert.equal(g.defeated, 2);
  assert.equal(g.swarm.alive, 3);
  assert.ok(!p.relay);
  assert.equal(g.take().filter((k) => k.type === "relay").length, 1);
  assert.ok(p.cooldowns[1] < moves[1].cooldown - 1);
});
test("Cyclone interrupts only nearby wind-ups, breaks incoming stones and delivers one real cut", () => {
  const g = new Run({ mode: "swarm", scout: "Hange" }),
    p = g.p;
  const near = g.swarm.units[1],
    far = g.swarm.units[2];
  far.pos.copy(g.e.pos).add(new V(60, 0, 0));
  near.attackTime = 0.12;
  near.attackLength = 3;
  near.sieging = true;
  const rock = (pos) => ({ pos: pos.clone(), from: pos.clone(), to: pos.clone(), age: 0, duration: 4 });
  g.stones.push(rock(g.e.nape), rock(new V(97, 20, 89)));
  g.step(dt, { skill: 3 });
  until(g, () => !!p.pass);
  assert.ok(near.stun > 2.5 && near.attackTime === 0 && !near.sieging);
  assert.equal(far.stun, 0);
  assert.equal(g.stones.length, 1);
  assert.equal(g.take().filter((k) => k.type === "gust").length, 1);
  until(g, () => g.hits === 1);
  assert.ok(!g.e.hp);
});
test("a cancelled approach spends no special gas, and locked moves respect cooldown, gas and mode", () => {
  let g = new Run({ scout: "Levi" }),
    p = g.p;
  g.step(1 / 30, { skill: 2 });
  assert.equal(p.queue.index, 1);
  g.step(1 / 30, { skill: 2 });
  assert.equal(p.queue, null);
  assert.equal(p.cooldowns[1], 0);
  assert.ok(p.gas > 98);
  g.step(dt, { skill: 2 });
  g.step(dt, { dash: true });
  assert.ok(p.dash && !p.queue);
  g = new Run({ scout: "Hange" });
  p = g.p;
  p.gas = 2.9;
  g.step(dt, { skill: 3 });
  assert.equal(p.queue, null);
  assert.ok(!p.cable);
  p.gas = 100;
  p.cooldowns[2] = 3;
  g.step(dt, { skill: 3 });
  assert.equal(p.queue, null);
  const duel = new Run({ mode: "clash", start: 4 });
  duel.step(1 / 30, { skill: 2, recipe: 1 });
  assert.equal(duel.p.queue, null);
  assert.ok(duel.p.cooldowns.every((t) => t === 0));
});
test("Shift, changing targets and resupply clear a pending move", () => {
  const g = new Run({ mode: "swarm", scout: "Hange" }),
    p = g.p;
  g.step(dt, { skill: 3 });
  assert.ok(p.queue);
  g.step(dt, { cycle: 1 });
  assert.equal(p.queue, null);
  g.step(dt, { cycle: -1 });
  g.step(dt, { skill: 3 });
  assert.ok(p.queue);
  g.swarm.charge = fullCharge;
  g.step(dt, { shift: true });
  assert.ok(g.swarm.shift && !p.queue);
  until(g, () => !g.swarm.shift);
  p.cooldowns[0] = 2;
  g.swarm.interlude = true;
  assert.ok(resupply(g, 1));
  assert.ok(!p.pass && !p.queue && p.cooldowns.every((t) => !t));
});

test("the same rooftop hit has an active recovery and a separate last-hit fall", () => {
  const active = { demo: 3, clock: 0.394 },
    down = { demo: 4, clock: 0.394 };
  const run = scoutStudy(active),
    out = scoutStudy(down);
  assert.ok(run.p.pos.equals(out.p.pos));
  active.clock = down.clock = 0.54;
  scoutStudy(active);
  scoutStudy(down);
  assert.ok(run.p.recoil && run.p.health > 0 && out.down && !out.p.health);
  let first = null,
    turn = 0,
    crouch = false,
    spread = 0,
    impact = 0;
  for (let i = 66; i <= 370; i++) {
    active.clock = down.clock = i / 120;
    const p = scoutStudy(active).p,
      b = scoutStudy(down).down;
    if (p.land) {
      first ??= { yaw: p.yaw, at: p.pos.clone() };
      if (p.land < p.impactDuration * 0.4) {
        turn = Math.max(turn, Math.abs(first.yaw - p.yaw));
        assert.ok(first.at.distanceTo(p.pos) < 0.45);
        crouch ||= p.compression > 0.9;
      }
    }
    const [a, c] = b.legs.map((l) => l.knee.p.clone().sub(l.leg.p));
    spread = Math.max(spread, a.angleTo(c));
    if (b.firstLanding) impact++;
    for (const { points } of b.cloth) {
      for (const point of points.slice(1)) {
        assert.ok(point.p.toArray().every(Number.isFinite));
        assert.ok(point.p.y >= 0.019);
      }
    }
  }
  assert.ok(first && crouch && turn < 0.01 && !run.p.land);
  assert.equal(run.result, "");
  assert.ok(impact > 30 && spread < 1.98 && out.down.cloth.length === 2);
  assert.equal(out.result, "lost");
});
test("the replay controller runs the live scout at the same time on 30 and 144 Hz displays", () => {
  for (const [demo, clip] of demos.entries()) {
    function atRate(rate) {
      const stage = { demo, clock: 0 };
      for (let i = 0; i < rate * 2.41; i++) {
        stage.clock = i / rate;
        scoutStudy(stage);
      }
      stage.clock = 2.42;
      const g = scoutStudy(stage);
      const events = g.take().map((x) => x.type);
      const frozen = g.p.pos.clone();
      assert.equal(scoutStudy(stage), g);
      assert.deepEqual(g.take(), []);
      assert.ok(frozen.equals(g.p.pos));
      assert.equal(g.hits, [1, 2, 1, 0, 0, 0, 0][demo]);
      if (clip.name === "Perfect cut") {
        assert.equal(g.partHits, 1);
        assert.equal(g.e.cuts.length, 1);
        assert.ok(g.e.cuts[0].second);
      }
      stage.clock = clip.duration + 0.05;
      const reset = scoutStudy(stage);
      assert.notEqual(reset, g);
      assert.equal(reset.hits, 0);
      return { events, position: frozen, scarf: g.down?.cloth[0].points.at(-1).p };
    }
    assert.deepEqual(atRate(30), atRate(144), clip.name);
  }
});
test("all moving scout cameras clear the ward in phone and landscape framing", () => {
  for (const aspect of [0.38, 390 / 844, 2 / 3, 16 / 9]) {
    const cam = new PerspectiveCamera(46, aspect, 0.065, 800),
      key = new DirectionalLight();
    for (const [demo, clip] of demos.entries()) {
      const stage = { demo, clock: 0, zoom: 1, yaw: 0, pitch: 0 };
      for (let f = 0; f < clip.duration * 60; f++) {
        stage.clock = f / 60;
        const g = scoutStudy(stage),
          last = cam.quaternion.clone();
        const { center } = scoutLens(g, stage, cam, key);
        if (f) assert.ok(last.angleTo(cam.quaternion) < 0.07, clip.name);
        assert.ok(center.clone().project(cam).setZ(0).length() < 1e-6);
        const { x, y, z } = cam.position;
        assert.ok(g.district.surface(x, z, 0.15) < y, clip.name);
      }
    }
  }
});
test("a neutral rear dodge stays on the taut line, directional dashes still travel", () => {
  const reached = [];
  for (const x of [0, 1]) {
    const g = new Run({ mode: "swarm" }),
      p = g.p;
    until(g, () => p.dist < 7 && Math.abs(p.angle) > 2.34, 4, { hook: true });
    const from = p.pos.clone(),
      gas = p.gas;
    for (let i = 0; i < 22; i++) g.step(dt, { hook: true, dash: i === 0, x });
    assert.ok(p.invuln > 0 && p.cd > 0 && p.gas < gas);
    reached.push(from.distanceTo(p.pos));
    if (!x) assert.ok(p.ready && p.dist < 5);
  }
  assert.ok(reached[1] > reached[0] + 1.7);
});
