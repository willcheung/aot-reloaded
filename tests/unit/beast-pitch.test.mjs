import test from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { V } from "../../src/shared.mjs";
import { giant, poseGiant, cancel } from "../../src/characters/giant.mjs";
import { rig } from "../../src/animation/rig.mjs";
import {
  findStone,
  pickupStone,
  stoneFrame,
  stonePose,
  throwingDigits,
} from "../../src/animation/boulder.mjs";
import { stoneVelocity } from "../../src/world/strikes.mjs";

const dt = 1 / 120;

function windUp(mode, rivalZ = -14, rival = 3) {
  const g = new Run({ mode, start: 5, rival });
  if (g.you) g.e.pos.z = rivalZ;
  const e = g.you ?? g.e;
  // Exercise the detailed thumb and fingertips on the live attack clock.
  const m = rig("beast", 0, true);
  m.root.add(m.bones.hips);
  m.root.scale.copy(e.model.root.scale);
  e.model = m;
  poseGiant(e, g.time);
  return { g, e, m };
}

for (const mode of ["hunt", "clash"]) {
  test("Beast • " + mode + " plants an open hand around a stationary, full-sized stone", () => {
    const { g, e, m } = windUp(mode);
    let first,
      scoops = 0,
      ground = Infinity;
    for (let i = 0; i < 400 && e.wind < 0.52; i++) {
      g.step(dt, { heavy: !i });
      for (const event of g.take()) if (event.type === "scoop") scoops++;
      if (e.wind < 0.01) continue;
      const rock = pickupStone(m, stoneFrame(), e.wind, e.pose.stoneSource);
      first ??= rock;
      assert.ok(rock.scale.equals(first.scale));
      if (e.wind < 0.2) {
        assert.ok(rock.position.distanceTo(first.position) < 1e-6);
        assert.ok(rock.quaternion.angleTo(first.quaternion) < 1e-6);
        assert.ok(Math.abs(rock.position.y - rock.scale.y) < 0.25);
      }
      if (e.wind >= 0.28) assert.ok(rock.position.equals(stonePose(m, stoneFrame()).position));
      if (e.wind < 0.19 || e.wind > 0.29) continue;
      for (const [j, finger] of m.sides[1].fingers.entries()) {
        const { length, joints } = throwingDigits[j];
        const tip = new V(0, -(length - joints[2].offset) * m.scale * m.profile.hand, 0).applyMatrix4(
          finger.tip.matrixWorld,
        );
        ground = Math.min(ground, tip.y, ...finger.links.map((b) => b.matrixWorld.elements[13]));
        assert.ok(tip.distanceTo(rock.position) > 0.88 * rock.scale.x, "finger passed through the stone");
      }
    }
    assert.equal(scoops, 1);
    assert.ok(ground >= 0 && ground < 0.13, "fingers missed the paving");
    assert.ok(e.palm.y > 0.38 * e.h, "the grip did not lift clear");
  });
}

test("Beast • the stone and closing wrist share a clear pickup site near streets and eaves", () => {
  for (const [x, z, yaw] of [
    [-99, 85.5, 0.55],
    [-118.5, -36, 1.65],
    [-105, -52.5, 0],
    [-99, -73.5, 1.1],
  ]) {
    const g = new Run({ mode: "hunt", start: 5 });
    const e = giant(5, x, z, yaw);
    g.e = e;
    e.interval = dt;
    const source = findStone(e.model, g.district);
    e.pose.stoneSource = source;
    const { position } = source;
    const first = pickupStone(e.model, stoneFrame(), 0, source);
    const radius = first.scale.x;
    assert.equal(g.district.surface(position.x, position.z, radius * 1.04), 0, "blocked pickup");
    let last = first.position;
    let approach = Infinity;
    for (let i = 0; i < 53; i++) {
      g.time = i * dt;
      e.wind = (i + 1) / 174;
      poseGiant(e, g.time, g);
      const { position: at } = pickupStone(e.model, stoneFrame(), e.wind, source);
      assert.ok(last.distanceTo(at) < radius * 0.5, "stone jumped toward the eaves");
      if (e.wind > 0.18 && e.wind < 0.25) {
        const center = stonePose(e.model, stoneFrame()).position;
        approach = Math.min(approach, center.distanceTo(first.position));
      }
      last = at;
    }
    assert.ok(approach < 2 * radius, "the hand never reached the stone");
  }
});

test("Beast • pickups beside and behind the leg clear the thigh during a retreat along the avenue", () => {
  const g = new Run({ mode: "hunt", start: 5, intro: true });
  const e = g.e;
  const hip = new V();
  const knee = new V();
  const launches = [];
  let sequence, first, previous, closest;
  for (let i = 0; i <= 1160; i++) {
    g.step(1 / 60, { x: 1, z: -1 });
    const events = g.take();
    if (e.sequence !== 4 && e.sequence !== 6) continue;
    if (events.some(({ type }) => type === "throw")) {
      launches.push(i);
      assert.ok(closest < 1, "the closing hand missed the stone under the eaves");
    }
    if (!e.wind || e.wind > 0.55) continue;
    const { position, scale } = pickupStone(e.model, stoneFrame(), e.wind, e.pose.stoneSource);
    if (e.wind > 0.3) {
      e.model.sides[1].thigh.getWorldPosition(hip);
      e.model.sides[1].shin.getWorldPosition(knee);
      assert.ok(position.distanceTo(hip) > 2.5 * scale.x, "the lifted stone crossed the hip");
      assert.ok(position.distanceTo(hip.lerp(knee, 0.5)) > 2.5 * scale.x, "stone passed through the thigh");
      continue;
    }
    if (e.sequence !== sequence) {
      sequence = e.sequence;
      first = position;
      closest = Infinity;
    } else assert.ok(previous.distanceTo(position) < 0.55, "stone jumped around the leg");
    previous = position;
    if (e.wind > 0.18 && e.wind < 0.25) {
      const center = stonePose(e.model, stoneFrame()).position;
      closest = Math.min(closest, center.distanceTo(first));
    }
  }
  assert.deepEqual(launches, [746, 1136]);
});

test("Beast • the short push and the long pitch match the flight tangent before the fingers let go", () => {
  const samples = [];
  for (const [mode, z] of [["clash", -14], ["hunt"], ["clash", -41]]) {
    const { g, e, m } = windUp(mode, z);
    let held, velocity, loaded;
    for (let i = 0; i < 430; i++) {
      g.step(dt, { heavy: !i });
      if (g.stones.length) break;
      const next = stonePose(m, stoneFrame()).position;
      if (held) velocity = new V().subVectors(next, held).divideScalar(dt);
      if (e.wind === 1 && e.smash < 0.04) loaded = m.root.worldToLocal(next.clone());
      held = next;
    }
    const [shot] = g.stones;
    const launch = stoneVelocity(shot, 0);
    assert.ok(shot.from.equals(held));
    assert.ok(launch.angleTo(velocity) < 0.04, "stone changed heading at separation");
    assert.ok(launch.distanceTo(velocity) < 0.04 * launch.length(), "stone braked above the target");
    samples.push({ loaded, speed: launch.length() });
    const { fore, fingers } = m.sides[1];
    const thumb = fingers[4].links[1];
    const padRadius = throwingDigits[4].width * m.scale * m.profile.hand * m.root.scale.y;
    for (let i = 0; i <= 7; i++) {
      if (i) g.step(dt);
      const axis = e.palm.clone().sub(fore.getWorldPosition(new V())).normalize();
      assert.ok(shot.pos.clone().sub(e.palm).dot(axis) > 0, "wrist overtook the stone");
      assert.ok(
        thumb.getWorldPosition(new V()).distanceTo(shot.pos) > shot.launch.scale.y + padRadius,
        "thumb hooked the released stone",
      );
    }
    assert.ok(e.palm.distanceTo(shot.pos) > 1.7 * shot.launch.scale.x, "hand chased the projectile");
  }
  const [push, hunt, pitch] = samples;
  assert.ok(push.loaded.z > pitch.loaded.z + 0.31, "short cast drew the wrist behind the shoulder");
  assert.ok(push.speed < hunt.speed && hunt.speed < pitch.speed && pitch.speed > 38);
});

test("Beast • the fingers clear a sideways throw as Female circles under the release point", () => {
  const { g, m } = windUp("clash", -14, 1);
  for (let i = 0; i < 260 && !g.stones.length; i++) g.step(dt, { heavy: !i });
  const [shot] = g.stones;
  const launch = stoneVelocity(shot, 0).applyQuaternion(m.root.quaternion.clone().invert());
  assert.ok(launch.x < -10 && launch.z < 0, "target did not cross behind the wrist");
  for (let i = 0; i < 8; i++) {
    for (const [j, finger] of m.sides[1].fingers.entries()) {
      const padRadius = throwingDigits[j].width * m.scale * m.profile.hand * m.root.scale.y;
      for (const joint of finger.links) {
        const distance = joint.getWorldPosition(new V()).distanceTo(shot.pos);
        assert.ok(distance > shot.launch.scale.x + padRadius, joint.name + " caught on the stone");
      }
    }
    g.step(dt);
  }
});

test("Beast • interrupting a pickup leaves no delayed dust or projectile", () => {
  const { g, e } = windUp("clash");
  for (let i = 0; i < 24; i++) g.step(dt, { heavy: !i });
  assert.ok(e.wind > 0 && e.wind < 0.2);
  cancel(e, 2);
  for (let i = 0; i < 198; i++) g.step(dt);
  assert.ok(!g.take().some(({ type }) => type === "scoop" || type === "throw"));
  assert.equal(g.stones.length, 0);
});
