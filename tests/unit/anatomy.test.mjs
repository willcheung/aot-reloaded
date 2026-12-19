import test from "node:test";
import assert from "node:assert/strict";
import { Quaternion, Group } from "three";
import { advanceFalls, startFall } from "../../src/animation/fall.mjs";
import { hands } from "../../src/animation/grip.mjs";
import { curlFingers } from "../../src/animation/boulder.mjs";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { approachInput, huntInput } from "../helpers/hunt-input.mjs";
import { fastestThreat, resupply } from "../../src/game/swarm.mjs";
import { sweepTime } from "../../src/game/nape.mjs";
import { V } from "../../src/shared.mjs";
import { Run } from "../../src/simulation.mjs";
import { giant, horizontal, buildGiant, poseGiant, advanceGiant } from "../../src/characters/giant.mjs";
import { streetTitans } from "../../src/characters/swarm-cast.mjs";
import { fallStudy } from "../../src/animation/fall-study.mjs";
import { scoutPose, titanPose } from "../../src/animation/motion.mjs";
import { startWind, releaseAt } from "../../src/game/rival.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { suit } from "../../src/characters/costume.js";
import { joinGrip } from "../../src/characters/palm.js";
import { fist } from "../../src/characters/fists.js";
import { throwingHand } from "../../src/characters/throwing-hand.js";
import { gripCenter, ivoryTurn, gripDigits } from "../../src/animation/ivory.mjs";

const dt = 1 / 120;
const degrees = 180 / Math.PI;
const where = (bone) => bone.getWorldPosition(new V());
const rotation = (bone) => bone.getWorldQuaternion(new Quaternion());
const down = new V(0, -1, 0);

// Measure the rendered rig, independently of the Euler conventions of the
// animator. A straight wrist puts the middle knuckle on the line from elbow
// to wrist. Rotation of the entire figure must not change this measurement.
function bend({ fore, hand }) {
  const axis = where(hand).sub(where(fore)).normalize();
  return degrees * axis.angleTo(down.clone().applyQuaternion(rotation(hand)));
}

function actors() {
  return [
    ...Array.from({ length: 7 }, (_, i) => giant(i, 0, 0)),
    ...streetTitans.map((spec, i) => buildGiant(spec, i + 7, 0, 0)),
  ];
}

test("War Hammer • planted grip stays in line with the forearm through breathing and yaw", () => {
  const e = giant(4, 2, -6, 0.3);
  e.pose.show = 1;
  for (let i = 0; i <= 120; i++) {
    e.yaw = i * 0.076;
    poseGiant(e, i / 12);
    const angle = bend(e.model.sides[1]);
    assert.ok(angle < 10, "planted wrist bends " + angle.toFixed(1) + "°");
  }
});

test("War Hammer • the left thumb crosses the front and four finger joints stack behind it", () => {
  const m = rig("war", 0, true);
  m.root.add(m.bones.hips);
  suit(m);
  const { hand, fingers } = m.sides[1];
  const unit = m.profile.hand * m.scale;
  assert.equal(m.relic.parent, hand);
  for (let i = 0; i < 48; i++) {
    m.root.rotation.y = i * 0.19;
    m.root.scale.setScalar(9);
    titanPose(m, i / 6, { show: 1, aim: 0.033 });
    // Use the actual prop and bones in the figure's frame. Changing the
    // camera or rotating the entire figure must not change the result.
    const center = m.root.worldToLocal(where(m.relic));
    const offset = (bone) => m.root.worldToLocal(where(bone)).sub(center).divideScalar(unit);
    const shaft = new V(0, 0, 1)
      .applyQuaternion(rotation(m.relic))
      .applyQuaternion(rotation(m.root).invert());
    const outside = new V(0, 0, 1).cross(shaft).normalize();
    const front = new V().crossVectors(shaft, outside);
    assert.ok(shaft.x > 0 && shaft.y < 0 && front.z > 0.85);
    const thumb = fingers[4];
    const base = offset(thumb.knuckle),
      end = offset(thumb.tip);
    assert.ok(base.dot(outside) > 0.3 && end.dot(outside) < -0.2);
    assert.ok(end.y < base.y - 0.9);
    for (const joint of [thumb.knuckle, thumb.middle, thumb.tip]) {
      assert.ok(offset(joint).dot(front) > 0.35, "thumb hidden behind the grip");
    }
    let last = Infinity;
    for (const finger of fingers.slice(0, 4)) {
      const joint = offset(finger.middle);
      assert.ok(joint.dot(front) < -0.4, "finger crossed into the front");
      assert.ok(offset(finger.knuckle).dot(outside) > 0.33 && offset(finger.tip).dot(outside) < -0.32);
      assert.ok(last - joint.dot(shaft) > 0.36, "two rows folded into one");
      last = joint.dot(shaft);
    }
  }
});

// Sample the same sweeps, bind points and skin weights as the renderer.
// Retain a sphere around each ring from the first joint to the pad, so
// a fingertip cannot pass through the middle of the opposing thumb.
function gripSkin(m) {
  const { arm, hand: h, joints } = m.profile,
    { s, hand, fingers } = m.sides[1];
  const D = arm[6],
    wrist = joints[8];
  const center = gripCenter(m, new V()),
    axis = new V(0, 0, 1).applyQuaternion(ivoryTurn);
  const distances = [],
    sections = [];
  let ring,
    count = 36;
  const triangles = [];
  const build = m.id === "beast" ? throwingHand : fist;
  build({
    s,
    hand,
    fingers,
    h,
    id: m.id,
    D,
    wrist,
    wristStart: 0,
    G: arm[7],
    sweep(n, steps, rows, emit, seam, hole) {
      distances.push(Infinity);
      const part = [];
      if (!hole) sections.push(part);
      function sample(row, u, c, t, theta) {
        if (theta === 0) ring = { points: [] };
        const index = emit(row, u, c, t, theta);
        if (hole || (ring.points.length < n && t !== 1)) return index;
        const { points, a, b, mix } = ring;
        const center = points.reduce((sum, p) => sum.add(p), new V()).divideScalar(points.length);
        const radius = Math.max(...points.map((p) => p.distanceTo(center)));
        const first = center.clone().sub(a.userData.ref),
          second = center.clone().sub(b.userData.ref);
        const scratch = new V();
        part.push({
          c: center,
          radius,
          pose() {
            center
              .copy(first)
              .applyMatrix4(a.matrixWorld)
              .lerp(scratch.copy(second).applyMatrix4(b.matrixWorld), mix);
          },
        });
        return index;
      }
      return joinGrip(triangles, n, steps, sample, seam, hole);
    },
    bodyPoint(x, y, z, shade, [a, b = a, mix = 0]) {
      const p = new V(x - D, wrist - y, z - 3).multiplyScalar(m.scale);
      const distance = p.clone().sub(center).projectOnPlane(axis).length();
      const i = distances.length - 1;
      distances[i] = Math.min(distances[i], distance);
      ring.a = a;
      ring.b = b;
      ring.mix = mix;
      ring.points.push(p.add(hand.userData.ref));
      return count++;
    },
  });
  return { distances, sections, triangles, count };
}

for (const [id, name] of [
  ["war", "War Hammer"],
  ["beast", "Beast"],
]) {
  test(name + " • all five digits share skin with the palm and close at the tips", () => {
    const { triangles, count } = gripSkin(rig(id, 0, true));
    const edges = new Map();
    const used = new Set();
    for (let k = 0; k < triangles.length; k += 3) {
      for (let j = 0; j < 3; j++) {
        const a = triangles[k + j],
          b = triangles[k + ((j + 1) % 3)];
        assert.ok(Number.isInteger(a) && a >= 0 && a < count && a !== b);
        used.add(a);
        const key = a * count + b;
        assert.ok(!edges.has(key), "duplicate directed edge");
        edges.set(key, [a, b]);
      }
    }
    // The only open boundary must be the forearm's last 36 vertices.
    let rim = 0;
    for (const [a, b] of edges.values()) {
      if (edges.has(b * count + a)) continue;
      assert.ok(a < 36 && b < 36 && (a + 35) % 36 === b, "an open seam in the hand");
      rim++;
    }
    assert.equal(rim, 36);
    // A disk with one boundary has Euler characteristic one.
    assert.equal(used.size - (edges.size + rim) / 2 + triangles.length / 3, 1);
  });
}

test("Beast • the empty hand curls on the swing and the thumb closes outside the index and middle fingers", () => {
  const m = rig("beast", 0, true);
  const { sections } = gripSkin(m);
  const side = m.sides[1];
  const { hand } = side;
  const digits = sections.slice(0, 4).flat(),
    thumb = sections[4];
  for (const relax of [0, 0.5, 1]) {
    for (let frame = 0; frame <= 120; frame++) {
      curlFingers(side, 0, 0, 0, 1, frame / 120, relax);
      hand.updateWorldMatrix(true, true);
      for (const ring of digits) ring.pose();
      for (const ring of thumb) {
        ring.pose();
        for (const other of digits) {
          if (ring.c.distanceToSquared(other.c) <= (ring.radius + other.radius) ** 2)
            assert.fail("thumb crossed a curled finger at " + frame + " with swing " + relax);
        }
      }
    }
  }
  const tips = sections.slice(0, 4).map((finger) => finger.at(-1).c.clone());
  curlFingers(side);
  hand.updateWorldMatrix(true, true);
  const travel = tips.map((p, i) => {
    const end = sections[i].at(-1);
    end.pose();
    return end.c.distanceTo(p) / (m.profile.hand * m.scale);
  });
  assert.ok(travel[0] > 1.1 && travel[3] > travel[0] + 0.66);
});

test("War Hammer • the thumb and each curled finger meet the handle without crossing its core", () => {
  const { distances } = gripSkin(rig("war", 0, true));

  assert.equal(distances.length, 6);
  for (const [i, distance] of distances.entries()) {
    const name = ["palm", "index", "middle", "ring", "little", "thumb"][i];
    // The smooth core is .0139 and the raised ridges reach .0144.
    assert.ok(distance >= 0.0139 && distance < 0.0152, name + " clearance " + distance);
  }
});

test("War Hammer • lifting off, carrying and casting keep a continuous grip", () => {
  for (const intro of [true, false]) {
    const g = new Run({ start: 4, intro });
    const side = g.e.model.sides[1];
    if (!intro) {
      g.p.free = true;
      g.p.pos.set(0, 0, 39);
      g.p.invuln = 20;
      startWind(g, g.e, new V(2, g.e.h * 0.46, 39), g.e.delay);
    }
    let previous;
    for (let i = 0; i < 600; i++) {
      g.step(dt);
      const angle = bend(side),
        q = rotation(side.hand);
      assert.ok(angle < 12, "frame " + i + " bends " + angle.toFixed(1) + "°");
      if (previous) assert.ok(q.angleTo(previous) * degrees < 7, "grip flips at " + i);
      previous = q;
    }
  }
});

test("Stride • backs of hands follow the forearms across the roster", () => {
  for (const { model: m } of actors()) {
    for (let i = 0; i < 240; i++) {
      titanPose(m, i * dt, { normal: !!m.profile.normal, walk: 1, phase: (Math.PI * i) / 120 });
      for (const s of m.sides) {
        const angle = bend(s);
        assert.ok(
          angle < (m.id === "jaw" ? 64 : 40),
          (m.profile.gait || m.id) + " " + s.s + " bends " + angle.toFixed(1) + "° at " + i,
        );
      }
    }
  }
});

test("The loaded foot stays on its footprint during a curve and an in-place pivot", () => {
  for (const [speed, spin] of [
    [0.113, 0.236],
    [0, 0.75],
  ])
    for (const e of actors()) {
      const last = new Map(),
        loaded = new Set(),
        lifted = new Set();
      for (let i = 0; i < 660; i++) {
        e.yaw += spin * dt;
        e.vel.set(Math.sin(e.yaw + 0.54), 0, Math.cos(e.yaw + 0.54)).multiplyScalar(e.h * speed);
        e.pos.addScaledVector(e.vel, dt);
        advanceGiant(e, i * dt, dt);
        if (i < 180) continue;
        for (const { s, foot, toes, hand } of e.model.sides) {
          for (const bone of e.low ? [toes, hand] : [foot]) {
            const sole =
              bone === hand ? e.model.scale * 110 : bone === toes ? e.model.scale * 23 : foot.userData.ref.y;
            const at = new V(0, -sole, 0).applyMatrix4(bone.matrixWorld);
            const name = (e.model.profile.gait || e.id) + " " + bone.name + " tick " + i;
            if (Math.cos(e.phase) * s * (bone === hand ? -1 : 1) > 0) {
              last.delete(bone);
              if (at.y > e.h * 0.003) lifted.add(bone);
              continue;
            }
            loaded.add(bone);
            assert.ok(Math.abs(at.y) < e.h * 0.002, name + " off ground " + at.y);
            if (!last.has(bone)) last.set(bone, { at, q: rotation(bone) });
            const plant = last.get(bone);
            assert.ok(
              at.distanceTo(plant.at) < e.h * 0.002,
              name + " footprint moved " + at.distanceTo(plant.at) / e.h,
            );
            assert.ok(rotation(bone).angleTo(plant.q) < 0.015, name + " rotated under load");
          }
        }
      }
      assert.equal(loaded.size, e.low ? 4 : 2, e.id + " no contact");
      assert.equal(lifted.size, loaded.size, e.id + " no push-off");
    }
});

test("Impacts • wrists stay connected and palms cannot flip in a single physics step", () => {
  for (const { index } of actors())
    for (const site of [0, 1, 2]) {
      const stage = { index, actor: streetTitans[index - 7], clock: 0, site };
      const { e } = fallStudy(stage);
      const last = new Map();
      for (let i = 1; i <= 440; i++) {
        stage.clock = i * dt;
        fallStudy(stage);
        for (const side of e.model.sides) {
          const q = rotation(side.hand);
          const prev = last.get(side);
          const name = (e.model.profile.gait || e.id) + " side " + side.s + " site " + site + " at " + i;
          const angle = bend(side);
          assert.ok(angle < 66, name + " bends " + angle.toFixed(1) + "°");
          if (prev)
            assert.ok(
              q.angleTo(prev) * degrees < 27,
              name + " spins " + (q.angleTo(prev) * degrees).toFixed(1) + "°",
            );
          last.set(side, q);
        }
      }
    }
});

test("War Hammer • the thumb clears the fingertips on release and returns last", () => {
  const model = rig("war", 0, true);
  const { hand, fingers } = model.sides[1];
  const unit = model.profile.hand * model.scale;
  const { sections } = gripSkin(model);
  const digits = sections.slice(0, 4).flat(),
    thumb = sections[4];
  // Use the actual end of each skinned finger, beyond its last pivot.
  const ends = fingers.map(({ tip }, i) => {
    const [x, y, z] = gripDigits[i].at(-1);
    return new V(x, -y, z).multiplyScalar(unit).add(hand.userData.ref).sub(tip.userData.ref);
  });
  for (const lead of [-1, 1]) {
    const arms = [-1, 1].map(() => ({ extend: 0.87, palm: { stamp: 1.01 }, wrist: { stamp: 1.01 } }));
    const grip = { lead, t: 2.5, arms: arms.map((a) => ({ ...a, pressure: 1.49 })) };
    for (let frame = 0; frame <= 480; frame++) {
      if (frame < 300) hands(model, { lead, age: frame * dt, tempo: 1, response: { lead }, arms });
      else hands(model, null, { age: (frame - 300) * dt, duration: 1.5, side: lead, grip });
      hand.updateWorldMatrix(true, true);
      for (const ring of digits) ring.pose();
      for (const ring of thumb) {
        ring.pose();
        for (const other of digits) {
          if (ring.c.distanceToSquared(other.c) <= (ring.radius + other.radius) ** 2)
            assert.fail("thumb crossed a curled finger at " + frame + " with lead " + lead);
        }
      }
      const pads = fingers.map(({ tip }, i) =>
        hand.worldToLocal(tip.localToWorld(ends[i].clone())).divideScalar(unit),
      );
      for (let i = 0; i < 4; i++) {
        assert.ok(pads[4].distanceTo(pads[i]) > 0.48, "thumb crossed finger " + i + " on frame " + frame);
      }
      if (frame === 60) {
        const [index, middle, ring, little] = pads;
        assert.ok(middle.y < index.y && middle.y < ring.y && ring.y < little.y, "check open finger lengths");
        assert.ok(little.y < -2.8 && little.z < ring.z && ring.z < middle.z && middle.z < index.z);
        for (const digit of fingers) assert.ok(digit.middle.quaternion.angleTo(new Quaternion()) > 0.25);
      }
    }
  }
});

test("An interrupted cast opens the actual fingers through contact and restores the grip after rising", () => {
  for (const index of [4, 5]) {
    const g = new Run({ start: index }),
      e = g.e;
    const display = rig(e.id, 0, true);
    e.wind = 0.86;
    poseGiant(e, 0);
    if (index === 4) display.relic = new Group();
    else curlFingers(display.sides[1], e.wind, e.smash, 0);
    const joints = display.sides[1].fingers.flatMap(
      (d) => d.links || [d.knuckle, d.middle, d.tip].filter(Boolean),
    );
    const held = joints.map((j) => j.quaternion.clone());
    const last = held.map((q) => q.clone());
    const body = startFall(g, e, new V(8, -0.22, 5));
    body.temporary = true;
    body.response.buckle = 1;
    let opened = false,
      rose = false,
      final = false,
      previousSize = 1;
    for (let i = 0; i < 1000; i++) {
      if (e.fall) advanceFalls(g, dt);
      else advanceGiant(e, i * dt, dt, g);
      hands(display, e.fall, e.pose.rise);
      if (e.pose.rise) rose = true;
      if (display.relic) {
        const size = display.relic.scale.x;
        assert.ok(Math.abs(size - previousSize) < 0.1, "relic popped in");
        assert.equal(display.relic.visible, size > 0);
        if (e.fall?.age > 0.4) assert.equal(size, 0);
        previousSize = size;
      }
      for (const [k, j] of joints.entries()) {
        const delta = degrees * last[k].angleTo(j.quaternion);
        assert.ok(delta < 9, e.id + " " + j.name + " turned " + delta + " at " + i);
        last[k].copy(j.quaternion);
        if (held[k].angleTo(j.quaternion) > 0.25) opened = true;
      }
      if (rose && !e.pose.rise) {
        final = true;
        break;
      }
    }
    assert.ok(opened && final);
    const rest = rig(e.id, 0, true);
    hands(rest, null);
    if (index === 5) curlFingers(rest.sides[1], 0, 0, 0);
    for (const j of joints) assert.ok(j.quaternion.angleTo(rest.bones[j.name].quaternion) < 1e-5, j.name);
    assert.equal(previousSize, 1);
  }
});

// Check joint-local angles independently from world translation, camera
// movement and changing target. Prior samples belong to one live rig.
function motionProbe() {
  const history = new WeakMap();
  const lower = new Quaternion();
  return function sample(m, frame, label) {
    for (const side of m.sides) {
      for (const joint of [side.arm, side.fore, side.hand, side.thigh, side.shin, side.foot]) {
        const q = joint.quaternion;
        const prev = history.get(joint);
        if (prev?.frame === frame - 1) {
          const change = degrees * prev.q.angleTo(q);
          if (!(change < 23))
            assert.fail(label + " " + m.id + " " + joint.name + " snapped " + change + "° at " + frame);
        }
        const entry = prev || { q: q.clone() };
        entry.q.copy(q);
        entry.frame = frame;
        if (!prev) history.set(joint, entry);
      }
      lower.copy(side.humerus.undo).multiply(side.fore.quaternion).multiply(side.radius.align);
      const turn = 2 * degrees * Math.atan2(Math.abs(lower.y), Math.abs(lower.w));
      if (!(turn < 99)) assert.fail(label + " " + m.id + " forearm twist " + turn + "° at " + frame);
    }
  };
}
test("Clash • a kick or pounce into a fall does not eject a joint through the opponent", () => {
  for (const [start, rival] of [
    [5, 2],
    [6, 3],
    [2, 4],
    [4, 0],
    [0, 1],
    [1, 5],
    [3, 6],
  ]) {
    const g = new Run({ mode: "clash", start, rival }),
      sample = motionProbe();
    const { you: a, e: b } = g;
    let fell = false;
    for (let i = 0; i < 4800 && !g.result; i++) {
      const dash = b.wind === 1 && !b.resolved && b.smash > 0.22 && a.special > 0;
      g.step(dt, { z: 1, hook: !a.special && horizontal(a.pos, b.pos) < 17, strike: i % 48 === 0, dash });
      g.take();
      for (const e of [a, b]) {
        sample(e.model, i, a.id + " vs " + b.id);
        if (e.fall?.age > 0.38) fell = true;
      }
    }
    assert.ok(fell);
  }
});

test("Live motion • both shoulders and knees flow through a side swing, release and landing", () => {
  for (const forest of [false, true]) {
    for (const keys of [{ left: true }, { right: true }, { left: true, right: true }]) {
      const g = new Run({ forest }),
        { p } = g;
      g.toggleLook();
      const m = rig("rider"),
        sample = motionProbe();
      m.root.add(m.bones.hips);
      m.root.scale.setScalar(m.profile.height / 1.8);
      let flew = false,
        landed = false;
      for (let i = 0; i < 600; i++) {
        g.step(dt, i < 36 ? { jump: i === 0 } : keys);
        flew ||= p.cable === "roof";
        landed ||= flew && !p.cable && p.ground;
        m.root.position.copy(p.pos);
        m.root.rotation.set(0, Math.PI - p.yaw, 0);
        scoutPose(m, g.time, pilotMotion(p));
        sample(m, i, (forest ? "forest " : "city ") + Object.keys(keys).join("+"));
      }
      assert.ok(flew && landed);
    }
  }
});

test("Live motion • guard release, scout flight, hit stop and climbing across other bodies", () => {
  for (const mode of ["hunt", "swarm"]) {
    const swarm = mode === "swarm";
    const g = new Run({ mode, start: swarm ? 2 : 1, night: !swarm, intro: true });
    const m = rig("rider");
    m.root.add(m.bones.hips);
    m.root.scale.setScalar(m.profile.height / 1.8);
    let sample = motionProbe();
    let sawJaw = false,
      contact = false;
    for (let i = 0; i < (swarm ? 4700 : 3100) && !g.result; i++) {
      const { p, swarm: s } = g;
      if (s?.interlude) {
        // Resupply cuts to a new wave and resets the scout to the roof.
        assert.ok(resupply(g, s.wave));
        sample = motionProbe();
      }
      let input;
      if (!s) input = huntInput(g);
      else {
        const foe = fastestThreat(g);
        let eta = sweepTime(foe);
        if (foe?.wind && !foe.resolved && foe.id !== "beast")
          eta = Math.min(eta, releaseAt(foe) - foe.attackTime);
        for (const shot of g.stones) eta = Math.min(eta, shot.duration - shot.age);
        input = {
          ...approachInput(g),
          strike: p.ready && p.contact > 0.075,
          dash: eta > 0 && eta < 0.22 && !p.ready && !p.cd && !p.pass,
        };
      }
      g.step(dt, input);
      g.take();
      for (const e of s ? s.units : [g.e]) {
        if (e.fall || !e.hp) continue;
        sample(e.model, i, mode);
        if (e.id === "jaw") {
          sawJaw = true;
          if (
            s &&
            g.falls.length &&
            e.walk > 0.5 &&
            !e.wind &&
            e.pos.y === 0 &&
            e.model.sides.some((side) => where(side.hand).y > e.h * 0.22)
          )
            contact = true;
        }
      }
      for (const body of g.falls) {
        sample(body.e.model, i, mode + " fall");
        if (!swarm && body.e.id === "jaw") contact = true;
      }
      if (g.down || s?.shift) continue;
      m.root.position.copy(p.pos);
      m.root.rotation.set(0, Math.PI - p.yaw, 0);
      scoutPose(m, g.time, pilotMotion(p));
      sample(m, i, mode);
    }
    assert.ok(sawJaw && contact, mode + " did not reach the contact");
  }
});
