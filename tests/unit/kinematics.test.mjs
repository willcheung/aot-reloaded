import { test } from "node:test";
import assert from "node:assert/strict";
import { V, pi } from "../../src/shared.mjs";
import { Run } from "../../src/simulation.mjs";
import { PerspectiveCamera } from "three";
import { clearLane } from "../../src/game/zones.mjs";
import { cameraRig } from "../../src/render/camera.mjs";
import { huntInput } from "../helpers/hunt-input.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { advanceStride } from "../../src/animation/stride.mjs";
import { walkStreet } from "../../src/game/rival.mjs";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { scoutPose } from "../../src/animation/scout-pose.mjs";
import { scoutStudy } from "../../src/animation/scout-study.mjs";
import { fly } from "../../src/game/scout.mjs";
import { advanceFlight } from "../../src/game/flight.mjs";
import { blocks, topAt } from "../../src/world/ward.mjs";
import { fallStudy } from "../../src/animation/fall-study.mjs";

const dt = 1 / 120;
function rider() {
  const m = rig("rider");
  m.root.add(m.bones.hips);
  m.root.scale.setScalar(m.profile.height / 1.8);
  return m;
}
function draw(m, p, clock) {
  m.root.rotation.set(0, pi - p.yaw, 0);
  m.root.position.copy(p.pos);
  scoutPose(m, clock, pilotMotion(p));
  m.root.updateMatrixWorld(true);
}
test("both heels and toes conform to the actual tiled slope, then clear it on the uphill stride", () => {
  const b = blocks.find((b) => b.axis === "x" && b.z > 0 && b.x > 0);
  assert.ok((2 * b.rise) / b.w > 0.5);
  for (const yaw of [0, 0.68, pi * 0.5, -pi * 0.5]) {
    const g = new Run(),
      { p } = g,
      m = rider();
    p.free = true;
    p.yaw = p.view = yaw;
    p.pos.set(b.x + b.w * 0.27, 0, b.z);
    p.pos.y = p.floor = p.surface = topAt(b, p.pos.x, p.pos.z);
    for (let i = 0; i <= 130; i++) {
      fly(g, { x: 0, z: i > 100 ? 1 : 0, dx: 0, dy: 0 }, dt);
      draw(m, p, i * dt);
      if (i !== 89 && !(yaw === -pi * 0.5 && i >= 105 && i % 5 === 0)) continue;
      const gap = m.sides.flatMap(({ foot }) =>
        [-0.04, 0.117].map((z) => {
          const t = foot.localToWorld(new V(0, -0.127, z));
          return t.y - g.district.surface(t.x, t.z, 0);
        }),
      );
      assert.ok(p.ground);
      if (i === 89)
        assert.ok(
          gap.every((y) => Math.abs(y) < 0.007),
          gap.join(","),
        );
      else assert.ok(Math.abs(Math.min(...gap)) < 0.022, gap.join(","));
    }
  }
});
test("the anchor's elevation changes the reach and heel tuck without changing flight physics", () => {
  function pose(height) {
    const { p } = new Run(),
      m = rider();
    const start = p.pos.clone();
    p.cable = "roof";
    p.ground = false;
    p.roof = [start.clone().add(new V(-7, height, -16)), null];
    p.vel.set(-8, 4, -19);
    for (let i = 0; i < 52; i++) advanceFlight(p, null, dt);
    draw(m, p, 0.45);
    assert.deepEqual(p.pos, start);
    assert.deepEqual(p.vel, new V(-8, 4, -19));
    const side = m.sides.find((s) => s.s === 1);
    return {
      hand: side.hand.getWorldPosition(new V()),
      shin: side.shin.getWorldPosition(new V()),
      hips: m.bones.hips.quaternion,
    };
  }
  const high = pose(26),
    low = pose(-7);
  assert.ok(high.hand.y > low.hand.y + 0.12, high.hand.y - low.hand.y);
  assert.ok(high.shin.distanceTo(low.shin) > 0.085);
  assert.ok(high.hips.angleTo(low.hips) > 0.17);
});
test("the roof swing releases into free flight and compresses under the returning line before landing", () => {
  const stage = { demo: 5 };
  const at = (i) => {
    stage.clock = i * dt;
    return scoutStudy(stage).p;
  };
  let p = at(56);
  assert.ok(p.roof[0] && !p.roof[1] && p.gas < 100 && p.flightState.tension > 0.7);
  p = at(79);
  assert.ok(!p.cable && !p.ground && p.flightState.tension > 0.25);
  p = at(120);
  assert.ok(!p.cable && p.vel.z < 0 && p.flightState.stretch > 0.8 && p.flightState.tension < 0.02);
  p = at(160);
  assert.ok(p.roof[1] && !p.roof[0] && p.flightState.coil > 0.6 && p.flightState.trail < p.flightState.coil);
  p = at(180);
  assert.ok(p.vel.z > 0 && p.flightState.trail > p.flightState.coil);
  p = at(222);
  assert.ok(!p.cable && !p.ground && p.vel.y < 0);
  p = at(287);
  assert.ok(p.ground && p.pos.y > 10 && p.land > 0 && p.health === 100);
});
test("a blocked Titan settles without marching and can take a step along the obstruction", () => {
  const { e } = new Run();
  e.pos.set(0, 0, 0);
  e.yaw = e.model.root.rotation.y = 0;
  e.vel.set(0, 0, 6);
  const obstacle = { treeAt: (_, z) => z > 0 };
  const phase = e.phase;
  for (let i = 0; i < 95; i++) {
    walkStreet(e, dt, obstacle);
    advanceStride(e, dt);
  }
  assert.equal(e.phase, phase);
  assert.ok(e.walk < 0.01);
  e.vel.x = 2;
  walkStreet(e, dt, obstacle);
  advanceStride(e, dt);
  assert.ok(e.phase > phase && e.pos.x > 0 && e.pos.z === 0);
  assert.ok(e.pose.stepX > 0 && Math.abs(e.pose.stepZ) < 0.00001);
});
test("a sideways fall reaches, loads the shoulder and braces the head in order", () => {
  const { e } = fallStudy({ index: 0, site: 0, clock: 5.2 }),
    f = e.fall;
  const palm = (s) => f.arms.find((a) => a.side === s).palm.stamp;
  const first = palm(f.response.lead),
    second = palm(-f.response.lead);
  assert.ok(first + 0.13 < f.chest.stamp && f.chest.stamp + 0.1 < second);
  assert.ok(second + 0.055 < f.head.stamp && f.head.stamp < 2);
});
test("the same roof rehearsal leaves a different skyline at each impact weight", () => {
  const damage = (index, clock = 5.3) =>
    [...fallStudy({ index, site: 0, clock }).district.changed.values()].map((d) => d.course);
  assert.deepEqual(damage(0), [2]);
  assert.deepEqual(damage(3), [1]);
  // The trailing foot reaches a third roof after both primary impacts.
  assert.deepEqual(damage(6, 2.9), [0, 0, 2]);
  // The crown then brushes the fourth wall, cracking the plaster
  // without removing a storey or changing the first three courses.
  assert.deepEqual(damage(6), [0, 0, 2, 3]);
});
test("a glancing blow by the crown marks only the wall that meets it", () => {
  const stage = { index: 6, site: 0, clock: 2.9 },
    g = fallStudy(stage);
  const before = new Set(g.district.changed.keys());
  stage.clock = 2.96;
  fallStudy(stage);
  const strike = g.events.find((e) => e.type === "impact" && e.data?.home && !before.has(e.data.home));
  assert.ok(strike && strike.data.normal.x < -0.9);
  const head = g.e.fall.head;
  assert.ok(head.p.distanceTo(strike.point) <= head.r + head.sweep + 0.12);
  assert.equal(strike.data.stage, 1);
  assert.equal(g.district.block(strike.data.home).floors, 3);
});
test("a broken roof releases the hips, and the trailing foot only damages a roof on contact", () => {
  const stage = { index: 3, site: 0, clock: 1.7 },
    g = fallStudy(stage),
    body = g.e.fall;
  const height = body.hip.p.y;
  stage.clock = 5.19;
  fallStudy(stage);
  assert.ok(body.still);
  assert.ok(height - body.hip.p.y > 0.13 * g.e.h);
  assert.ok(body.hip.p.y < body.chest.p.y + 0.05 * g.e.h);
  const sweep = { index: 6, site: 0, clock: 2.48 },
    second = fallStudy(sweep);
  const before = new Set(second.district.changed.keys());
  assert.equal(before.size, 2);
  for (let i = 1; i <= 48; i++) {
    sweep.clock = 2.48 + i * dt;
    fallStudy(sweep);
    if (second.district.changed.size === before.size) continue;
    const [home] = [...second.district.changed.keys()].filter((b) => !before.has(b));
    const impact = second.events.find((e) => e.type === "impact" && e.data?.home === home);
    assert.ok(impact && impact.data.stage);
    const leg = second.e.fall.legs[0];
    const hit = [leg.ankle, leg.toe].some((a) => a.p.distanceTo(impact.point) < a.r + 0.27);
    assert.ok(hit, "neighbour failed without a foot making contact");
    sweep.clock = 5.22;
    fallStudy(sweep);
    assert.equal(second.district.block(home).course, 2);
    assert.ok(second.e.fall.hip.p.y < second.e.h * 0.19);
    return;
  }
  assert.fail("the trailing foot never met the far roof");
});
test("slow turns transfer weight between planted boots without spinning on both heels", () => {
  for (const sign of [-1, 1]) {
    const g = new Run(),
      { p } = g,
      m = rider(),
      lifted = new Set();
    p.free = true;
    let before;
    for (let i = 0; i < 205; i++) {
      fly(g, { dx: i >= 70 && i < 130 ? (sign * pi) / 120 : 0, dy: 0, x: 0, z: 0 }, dt);
      draw(m, p, i * dt);
      if (i < 65) continue;
      const pts = m.sides.map(({ foot }) => foot.localToWorld(new V(0, -0.127, 0)));
      const lift = pts.map((at) => at.y - p.pos.y);
      assert.ok(Math.min(...lift) < 0.006);
      for (let j = 0; j < 2; j++) {
        if (before) assert.ok(pts[j].distanceTo(before[j]) < 0.04);
        if (lift[j] > 0.085) {
          lifted.add(j);
          assert.ok(pts[1 - j].distanceTo(before[1 - j]) < 0.007);
        }
      }
      before = pts;
    }
    assert.ok(Math.abs(p.yaw - sign * pi * 0.5) < 0.01);
    assert.equal(lifted.size, 2);
  }
});
test("after a finishing pass the tracked lens shares the fall with the scout", () => {
  for (const aspect of [16 / 9, 390 / 844]) {
    const g = new Run({ start: 6, scout: "Levi" });
    const cam = new PerspectiveCamera(60, aspect, 0.065, 800);
    const lens = cameraRig(cam);
    let both = 0;
    while (!g.defeated && g.total < 40) {
      g.step(1 / 60, huntInput(g, -1, true, true));
      lens.update(g);
    }
    assert.ok(g.e.fall && !g.e.hp);
    while (g.next > 0.33) {
      const q = cam.quaternion.clone();
      g.step(1 / 60, { x: -1 });
      lens.update(g);
      const pilot = g.p.pos
        .clone()
        .add(new V(0, 1, 0))
        .project(cam);
      assert.ok(Math.abs(pilot.x) < 0.9 && Math.abs(pilot.y) < 0.9 && pilot.z < 1);
      assert.ok(q.angleTo(cam.quaternion) < 0.2);
      if (g.e.fall.age < 0.45) continue;
      const at = g.e.fall.chest.p.clone().lerp(g.e.fall.hip.p, 0.25);
      const body = at.clone().project(cam);
      if (
        Math.abs(body.x) < 0.88 &&
        Math.abs(body.y) < 0.86 &&
        body.z < 1 &&
        clearLane(g.district, cam.position, at)
      )
        both++;
    }
    assert.ok(both > 79, `only ${both} frames of the fall were visible`);
  }
});

test("tracking clears a wall behind a grounded scout without staring down at the street", () => {
  for (const aspect of [16 / 9, 390 / 844])
    for (const x of [-23.2, 23.2]) {
      const g = new Run({ start: x < 0 ? 3 : 0 });
      // Two narrow streets reached with a held strafe on the exit arc.
      g.defeated++;
      g.spawn();
      const { p } = g;
      const z = x < 0 ? 43.1 : 43;
      p.floor = g.district.surface(x, z, 0.29);
      p.pos.set(x, p.floor, z);
      p.ground = true;
      const cam = new PerspectiveCamera(60, aspect, 0.065, 800),
        lens = cameraRig(cam);
      for (let i = 0; i < 60; i++) {
        g.step(1 / 60);
        lens.update(g);
        const pilot = p.pos.clone().add(new V(0, 1, 0));
        assert.ok(clearLane(g.district, cam.position, pilot));
        pilot.project(cam);
        assert.ok(Math.max(Math.abs(pilot.x), Math.abs(pilot.y)) < 0.9 && pilot.z < 1);
      }
      assert.ok(cam.getWorldDirection(new V()).y > -0.3);
      assert.ok(cam.position.distanceTo(p.pos) > 3);
    }
});
