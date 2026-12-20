import { test } from "node:test";
import assert from "node:assert/strict";
import { DirectionalLight, Matrix4, PerspectiveCamera } from "three";
import { Run } from "../../src/simulation.mjs";
import { District, arcade, blocks, roofs, nearby, topAt, surface, launch } from "../../src/world/ward.mjs";
import { V } from "../../src/shared.mjs";
import { houseContact } from "../../src/animation/contact.mjs";
import { skirtFalls } from "../../src/world/traffic.mjs";
import { giant, buildGiant, poseGiant, advanceGiant } from "../../src/characters/giant.mjs";
import { streetTitans } from "../../src/characters/swarm-cast.mjs";
import { advanceFalls, startFall, clearAt } from "../../src/animation/fall.mjs";
import { fallStudy, frameFall } from "../../src/animation/fall-study.mjs";
import { resupply } from "../../src/game/swarm.mjs";
import { fly } from "../../src/game/scout.mjs";
import { market } from "../../src/world/market.mjs";

const close = (a, b, delta = 0.000001) => assert.ok(Math.abs(a - b) < delta, a + " differs from " + b);
const normal = new V();
function stage(i, site = 0, clock = 0) {
  return { index: i, actor: i >= 7 ? streetTitans[i - 7] : null, site, clock, yaw: -0.21, zoom: 1, pitch: 0 };
}

test("sphere contacts distinguish a ridge, a pitched slope, a wall, a gable end and an open corner", () => {
  const b = { x: 3, z: 9, w: 8, d: 12, h: 10, rise: 3, axis: "x" };
  const p = (x, y, z) => houseContact(b, new V(x, y, z), 1, normal);
  close(p(7.5, 6, 9), 0.5);
  assert.deepEqual(normal.toArray(), [1, 0, 0]);
  close(p(3, 13.25, 9), 0.75);
  close(normal.y, 1);
  close(p(5, 12, 9), 0.6);
  close(normal.x, 0.6);
  close(normal.y, 0.8);
  close(p(3, 12, 15.5), 0.5);
  close(normal.z, 1);
  close(p(7.6, 5, 15.6), 1 - Math.hypot(0.6, 0.6));
  assert.equal(p(7.8, 10, 15.8), 0);
  assert.equal(p(7.85, 10.77, 9), 0);
  b.axis = "z";
  close(p(3, 12, 12), 1 - 1 / Math.sqrt(5));
  close(normal.z, 1 / Math.sqrt(5));
  assert.equal(topAt(b, 3, 12), 11.5);
});

test("damage belongs to a single run, respects structural thresholds, and reaches the tether as well as the deck", () => {
  const a = new District(),
    other = new District();
  const hook = a.tether(launch, 0, 0, -1),
    b = hook.building;
  const top = surface(b.x, b.z);
  const strike = (load) => a.hit(b, hook, new V(0, 1, 0), load);
  assert.equal(strike(4), 0);
  assert.equal(a.version, 0);
  assert.equal(strike(12), 1);
  close(a.surface(b.x, b.z), top);
  assert.equal(strike(33), 2);
  close(a.surface(b.x, b.z), b.h);
  const next = a.tether(launch, 0, 0, -1);
  close(next.y, a.surface(next.x, next.z) + 0.14);
  assert.ok(next.building !== b || next.y < hook.y - 2);
  assert.equal(strike(60), 3);
  assert.equal(strike(900), 0);
  close(a.surface(b.x, b.z), b.h * 0.64);
  close(other.surface(b.x, b.z), top);
  close(surface(b.x, b.z), top);
  assert.equal(a.version, 3);
  for (const original of blocks.filter((b) => b.platform)) {
    assert.equal(a.hit(original, hook, normal, 9999), 0);
  }
  const arena = new District(true);
  assert.equal(arena.surface(b.x, b.z), 0);
  assert.equal(arena.tether(launch, 0, 0, -1), null);
  for (const pier of arcade) close(arena.surface(pier.x, pier.z), pier.h + pier.rise);
});

test("chimneys and dormers support a scout, shear under load, and disappear with the roof", () => {
  const d = new District(),
    next = new District();
  const {
    chimney: c,
    dormers: [window],
  } = [...roofs.values()].find(
    ({ dormers, chimney }) =>
      dormers.length && Math.hypot(chimney.x - dormers[0].x, chimney.z - dormers[0].z) > 3,
  );
  const at = new V(c.x, c.h, c.z),
    up = new V(0, 1, 0),
    found = new Set();
  close(d.surface(c.x, c.z, 0), c.h);
  close(houseContact(c, at, 0.15, normal), 0.15);
  close(houseContact(c, new V(c.x, c.base - 0.5, c.z), 0.2, normal), 0);
  close(houseContact(c, new V(c.x, c.base - 0.1, c.z), 0.2, normal), 0.1);
  close(normal.y, -1);
  assert.equal(d.hit(c, at, up, 2), 0);
  assert.equal(d.hit(c, at, up, 4), 1);
  assert.equal(d.hit(c, at, up, 99), 0);
  assert.ok(d.surface(c.x, c.z, 0) < c.h - 0.5);
  assert.ok(d.intact(window));
  nearby(c.x - 10, c.z - 10, c.x + 10, c.z + 10, found, d);
  assert.ok(!found.has(c) && found.has(window));
  assert.equal(d.hit(c.owner, at, up, 40), 2);
  assert.ok(!d.intact(window));
  assert.ok(next.intact(c) && next.intact(window));
  close(next.surface(c.x, c.z, 0), c.h);
});

test("a collapsing ridge releases an existing cable and a grounded pilot falls to the new surface", () => {
  const g = new Run(),
    p = g.p,
    b = g.district.tether(launch, 0, 0, 1).building;
  const hook = g.district.tether(launch, 0, 0, 1);
  p.roof[1] = hook;
  g.district.hit(b, hook, new V(0, 1, 0), 100);
  fly(g, { right: true, x: 0, z: 0 }, 1 / 120);
  assert.notEqual(p.roof[1], hook);
  const h = b.h + b.rise;
  p.pos.set(b.x, h, b.z);
  p.floor = h;
  p.ground = true;
  p.vel.set(0, 0, 0);
  fly(g, { x: 0, z: 0 }, 1 / 120);
  assert.ok(!p.ground && p.vel.y < 0 && p.pos.y > h - 0.1);
  for (let i = 0; i < 124; i++) fly(g, { x: 0, z: 0 }, 1 / 120);
  assert.ok(p.ground);
  close(p.pos.y, g.district.surface(b.x, b.z));
});

test("a moving rig keeps the pose of the release frame and inherits its velocity and the game's gravity", () => {
  const g = new Run({ mode: "clash" }),
    e = giant(0, 0, 0, 0.41);
  e.walk = 1;
  e.phase = 2.2;
  e.pos.y = 35;
  e.vel.set(4, 0, -3);
  poseGiant(e, 0.4);
  advanceGiant(e, 0.4 + 1 / 120, 1 / 120);
  const old = e.model.list.map((b) => b.matrixWorld.clone());
  const b = startFall(g, e, new V());
  for (const [i, bone] of e.model.list.entries()) assert.ok(bone.matrixWorld.equals(old[i]));
  assert.ok(b.nodes.some((a) => a.v.distanceTo(e.vel) > 1));
  const c = new Run({ mode: "clash" }),
    a = giant(1, 0, 0);
  a.pos.y = 26;
  poseGiant(a, 0);
  a.vel.set(5, 0, 0);
  const body = startFall(c, a, new V());
  const before = body.hip.p.clone();
  advanceFalls(c, 1 / 120);
  close(body.hip.p.x - before.x, 5 / 120);
  close(body.hip.p.y - before.y, -23 / 120 ** 2);
  assert.equal(c.district.changed.size, 0);
});

test("the same release lands in the same place at 30, 60 and 144 frames per second", () => {
  function run(hz) {
    const g = new Run(),
      e = giant(0, 1.2, 24, 0.1),
      b = startFall(g, e, new V(18, 4, 0));
    for (let i = 0; i < hz * 3; i++) advanceFalls(g, 1 / hz);
    return {
      p: b.nodes.map((n) => n.p.toArray()),
      events: g.take().map((k) => [k.type, k.data?.stage, k.point?.toArray()]),
      damage: [...g.district.changed.values()].map((d) => d.stage),
    };
  }
  const base = run(30);
  assert.ok(base.damage.some((s) => s >= 2));
  assert.deepEqual(run(60), base);
  assert.deepEqual(run(144), base);
});

test("one release can settle on a broken roof, break a bell tower, or lie in an intact open street", () => {
  const [roof, tower, street] = [0, 1, 2].map((site) => fallStudy(stage(0, site, 5.26)));
  const b = roof.falls[0];
  const damaged = [...roof.district.changed.values()][0];
  assert.equal(damaged.stage, 3);
  assert.ok(b.chest.p.y > damaged.h && b.hip.p.y > damaged.h);
  assert.ok(b.legs.every((s) => s.toe.p.y - s.toe.r < 0.05));
  const wall = tower.falls[0];
  assert.ok([...wall.supports].some((s) => s.tower));
  const [belfry] = tower.district.changed.values();
  assert.ok(belfry.tower && belfry.stage === 3 && belfry.course === 2);
  assert.equal(belfry.rise, 0);
  assert.ok(wall.head.p.y > wall.hip.p.y + 4);
  assert.ok(street.falls[0].chest.p.y < 3);
  assert.equal(street.district.changed.size, 0);
  const atRest = b.chest.p.clone(),
    count = roof.events.length;
  advanceFalls(roof, 1, true);
  assert.ok(b.chest.p.distanceTo(atRest) < 0.15);
  assert.equal(roof.events.length, count);
});

test("the scout's actual finishing pass damages the house on its path, carries across targets and clears without sinking", () => {
  for (const x of [-1, 1]) {
    const g = new Run(),
      e = g.e;
    e.maxHp = e.hp = 1; // Place the finishing blow on this particular roof.
    for (let i = 0; i < 480 && e.hp; i++)
      g.step(1 / 60, { hook: true, strike: g.p.ready && g.p.contact > 0.09, x });
    assert.ok(!e.hp && e.fall);
    const start = e.heart.clone();
    g.step(0.03);
    assert.ok(e.heart.equals(start), "hit stop must also stop the fall");
    for (let i = 0; i < 256; i++) g.step(1 / 60);
    assert.notEqual(g.e, e);
    assert.ok(g.falls.some((b) => b.e === e));
    const hits = g.take().filter((k) => k.type === "impact" && k.data.stage);
    assert.ok(hits.length > 0 && hits.length < 5);
    assert.ok(hits.every((k) => k.data.home.x * x < 0));
    assert.ok(e.heart.y > 1 && e.heart.y < start.y - 3);
    const revision = g.district.version;
    for (let i = 0; i < 170; i++) g.step(1 / 60);
    assert.equal(e.fall, null);
    assert.ok(e.dead >= clearAt);
    assert.ok(e.heart.y > 1);
    assert.equal(g.district.version, revision);
    assert.ok(revision > 0);
  }
});

test("a sleeping body wakes when a second load removes its support", () => {
  const g = fallStudy(stage(1, 0, 5.31)),
    b = g.falls[0];
  advanceFalls(g, 1.52, true);
  assert.ok(b.still);
  const before = b.chest.p.y;
  const home = [...b.supports].find((s) => !s.tower && g.district.block(s).stage !== 3);
  assert.ok(home);
  assert.equal(g.district.hit(home, b.chest.p, new V(0, 1, 0), 1000), 3);
  advanceFalls(g, 1.26, true);
  assert.ok(b.chest.p.y < before - 0.66);
});

test("two simultaneous falls exchange contact impulses and the lighter body cannot pass through the heavier one", () => {
  const g = new Run({ mode: "clash" });
  const a = startFall(g, giant(0, -7, 0), new V(12, 0, 0)),
    b = startFall(g, giant(1, 8, 0), new V(-14, 0, 0));
  let worst = Infinity,
    touch = false;
  for (let i = 0; i < 196; i++) {
    advanceFalls(g, 1 / 60);
    for (const c of a.contacts)
      for (const d of b.contacts) worst = Math.min(worst, c.at.distanceTo(d.at) - c.r - d.r);
    if (a.supports.has(b) || b.supports.has(a)) touch = true;
  }
  assert.ok(touch && worst > -0.08, "deepest contact " + worst);
  assert.ok(a.chest.p.distanceTo(b.chest.p) > a.chest.r + b.chest.r - 0.04);
  assert.equal(g.district.changed.size, 0);
});

test("a standing Titan yields to a falling one in proportion to its mass without losing health", () => {
  function check(i) {
    const g = new Run({ mode: "swarm" }),
      walker = giant(i, 4, 108),
      struck = giant(0, -8, 108);
    g.swarm.units = [walker];
    const hp = walker.hp;
    struck.hp = 0;
    const b = startFall(g, struck, new V(17, 0, 0));
    for (let tick = 0; tick < 245; tick++) {
      const before = walker.pos.clone();
      advanceFalls(g, 1 / 120);
      poseGiant(walker, tick / 120);
      assert.ok(before.distanceTo(walker.pos) < 0.094, "sudden displacement");
      for (const c of b.contacts) assert.ok(c.at.distanceTo(walker.heart) >= c.r + walker.h * 0.09 - 0.04);
    }
    assert.equal(walker.hp, hp);
    close(walker.pos.y, 0);
    return walker.pos.x - 4;
  }
  const light = check(1),
    heavy = check(6);
  assert.ok(heavy > 0 && light > 0.6 && light > heavy * 2.3);
});

test("a walking Titan redirects around a fallen trunk and plants a foot or paw above a low limb", () => {
  const g = fallStudy(stage(10, 2, 4.5)),
    body = g.falls[0];
  for (const unit of [buildGiant(streetTitans[1], 8, 0, 98), giant(2, 0, 98)]) {
    unit.pos.set(body.waist.p.x, 0, body.waist.p.z - 4.2);
    unit.vel.set(0, 0, 4);
    skirtFalls(g, unit);
    assert.ok(Math.abs(unit.vel.x) > 1 && unit.vel.z < 1 && unit.vel.length() <= 4);
    const side = unit.model.sides[0];
    for (const bone of unit.low ? [side.foot, side.hand] : [side.foot]) {
      const ankle = body.legs[0].ankle;
      unit.pos.set(0, 0, 0);
      unit.pose.groundBodies = null;
      poseGiant(unit, 1);
      const rest = new V().setFromMatrixPosition(bone.matrixWorld);
      unit.pos.set(ankle.p.x - rest.x, 0, ankle.p.z - rest.z);
      unit.pose.groundBodies = g.falls;
      poseGiant(unit, 1);
      const at = new V().setFromMatrixPosition(bone.matrixWorld);
      assert.ok(at.y - rest.y > ankle.p.y + ankle.r - 0.09);
      assert.ok(Math.hypot(ankle.p.x - at.x, ankle.p.z - at.z) < 0.18);
    }
  }
});

test("a scout can come to rest on a fallen torso and drops again as it disperses", () => {
  const street = fallStudy(stage(0, 2, 5.18));
  const g = new Run(),
    p = g.p,
    b = street.falls[0];
  g.falls.push(b);
  p.pos.copy(b.chest.p).add(new V(0, 4, 0));
  p.ground = false;
  for (let i = 0; i < 100; i++) fly(g, { x: 0, z: 0 }, 1 / 120);
  assert.ok(p.ground && p.pos.y >= b.chest.p.y + b.chest.r - 0.03);
  const top = p.pos.y;
  advanceFalls(g, 2);
  assert.equal(g.falls.length, 0);
  for (let i = 0; i < 10; i++) fly(g, { x: 0, z: 0 }, 1 / 120);
  assert.ok(!p.ground && p.pos.y < top);
  assert.equal(p.health, 100);
});

test("a struck tree tips away from contact and the district survives a swarm resupply", () => {
  const g = new Run({ mode: "swarm" });
  const e = giant(0, -10, 0, 0.1);
  startFall(g, e, new V(15, 0, 0));
  advanceFalls(g, 3.8);
  assert.ok(g.district.timber.size > 0);
  for (const { angle, dir } of g.district.timber.values()) {
    assert.ok(angle > 0 && angle <= Math.PI * 0.5);
    close(dir.length(), 1);
  }
  const b = g.district.tether(launch, 0, 0, -1).building;
  g.district.hit(b, new V(b.x, b.h, b.z), normal, 120);
  const count = g.district.timber.size;
  g.swarm.interlude = true;
  assert.ok(resupply(g, 1));
  assert.equal(g.falls.length, 0);
  assert.equal(g.district.timber.size, count);
  assert.equal(g.district.block(b).stage, 3);
  const restart = new Run({ mode: "swarm" });
  assert.equal(restart.district.timber.size, 0);
  assert.equal(restart.district.block(b), b);
});

test("a near miss leaves a cart intact, while a direct hit scatters the cart and neighbouring stall once", () => {
  const miss = fallStudy(stage(0, 0, 2.6));
  assert.ok(market.stock.some((o) => o.kind === "cart" && o.box.intersectsBox(miss.falls[0].box)));
  assert.equal(miss.district.wrecks.size, 0);

  const g = new Run({ mode: "swarm" });
  const d = g.district;
  startFall(g, giant(0, -10, 32, 0.1), new V(-14, 0, 0));
  advanceFalls(g, 0.48);
  const cart = [...d.wrecks.keys()].find((o) => o.kind === "cart");
  assert.ok(cart);
  const wheels = d.wrecks.get(cart).filter((b) => b.part.type === "wheel");
  assert.equal(wheels.length, 2);
  assert.ok(wheels.every((b) => b.part.pieces.length === 7 && b.pos.distanceTo(b.part.start) > 0.1));
  assert.ok(d.loose.length);
  advanceFalls(g, 3.5);
  const events = g.take().filter((e) => e.data?.shop);
  assert.deepEqual(
    events.map((e) => e.data.shop),
    ["cart", "stall"],
  );
  assert.equal(d.loose.length, 0);
  for (const pieces of d.wrecks.values())
    for (const b of pieces) {
      const m = new Matrix4().makeRotationFromQuaternion(b.rotation).elements;
      const { size } = b.part;
      close(b.pos.y, Math.abs(m[1]) * size.x + Math.abs(m[5]) * size.y + Math.abs(m[9]) * size.z, 0.002);
      close(b.vel.length(), 0);
    }
  g.swarm.interlude = true;
  assert.ok(resupply(g, 1));
  assert.equal(d.wrecks.size, 2);
  assert.equal(new Run({ mode: "swarm" }).district.wrecks.size, 0);
});

test("all 16 rigs respect their link lengths and the live roof sections at all three replay locations", () => {
  const camera = new PerspectiveCamera(50, 16 / 9, 0.065, 800),
    key = new DirectionalLight();
  const available = new Set();
  let deepest = 0,
    stretch = 0;
  for (let i = 0; i < 16; i++)
    for (let site = 0; site < 3; site++) {
      const view = stage(i, site);
      for (let frame = 0; frame < 166; frame++) {
        view.clock = frame / 30;
        const g = fallStudy(view),
          b = g.falls[0];
        for (const aspect of [16 / 9, 390 / 844]) {
          camera.aspect = aspect;
          frameFall(g, view, camera, key);
          for (const at of [g.e.face, g.e.heart]) {
            const screen = at.clone().project(camera);
            assert.ok(
              Math.abs(screen.x) < 0.94 && Math.abs(screen.y) < 0.94 && screen.z < 1,
              [i, site, frame, aspect, screen.x, screen.y].join(" "),
            );
          }
        }
        if (!b) continue;
        for (const c of b.contacts) {
          deepest = Math.max(deepest, c.r - c.at.y);
          nearby(c.at.x - c.r, c.at.z - c.r, c.at.x + c.r, c.at.z + c.r, available, g.district);
          for (const house of available)
            deepest = Math.max(deepest, houseContact(g.district.block(house), c.at, c.r, normal));
        }
        for (const row of b.links)
          stretch = Math.max(stretch, Math.abs(row.a.p.distanceTo(row.b.p) / row.max - 1));
      }
    }
  assert.ok(deepest < 0.062, "maximum overlap " + deepest);
  assert.ok(stretch < 0.048, "relative stretch " + stretch);
});

test("Inspect eases into the catch and follows the resting body without an abrupt reframe", () => {
  const key = new DirectionalLight();
  for (const [id, site] of [
    [0, 1],
    [2, 0],
    [5, 0],
    [5, 2],
    [6, 1],
  ]) {
    const view = stage(id, site);
    const shots = [16 / 9, 390 / 844].map((aspect) => ({
      camera: new PerspectiveCamera(42, aspect, 0.065, 800),
    }));
    for (let frame = 0; frame < 330; frame++) {
      view.clock = frame / 60;
      const g = fallStudy(view);
      for (const shot of shots) {
        const { camera } = shot;
        frameFall(g, view, camera, key);
        const screen = g.e.face.clone().project(camera);
        if (shot.face) {
          const label = [g.e.id, site, frame, camera.aspect].join(" ");
          assert.ok(shot.angle.angleTo(camera.quaternion) < 0.0524, label + " camera cut");
          assert.ok(
            Math.hypot(screen.x - shot.face.x, screen.y - shot.face.y) < 0.08,
            label + " screen jump",
          );
        }
        if (id === 5 && site === 0 && g.e.fall) {
          const palm = g.e.fall.arms[0].palm.p.clone().project(camera);
          assert.ok(Math.abs(palm.x) < 0.9 && Math.abs(palm.y) < 0.9, "counterarm lost from view");
        }
        shot.angle = camera.quaternion.clone();
        shot.face = screen;
      }
    }
  }
});

test("planted toes cannot suspend an unsupported trunk after the belfry gives way", () => {
  const view = stage(6, 1, 1.95);
  const g = fallStudy(view);
  const b = g.e.fall;
  assert.ok(b.sheared);
  const start = b.chest.p.y;
  view.clock = 2.87;
  fallStudy(view);
  assert.ok(b.chest.p.y < start - 4);
  assert.ok(b.chest.v.y < -6);
  view.clock = 5.26;
  fallStudy(view);
  assert.ok(b.hip.p.y < g.e.h * 0.14);
  assert.ok([...b.supports].some((home) => home.tower));
});
test("Injured palms can't brace a fall or push off to stand. A slide only sheds grit along the surface", () => {
  const sites = [];
  for (const [disabled, hand] of [
    [[], 1],
    [[3], -1],
    [[4], 1],
    [[3, 4], 0],
  ]) {
    const g = Run.play({ start: 3, intro: true }),
      { e } = g;
    e.refractory = new Float32Array(6);
    for (const zone of disabled) e.refractory[zone] = 5;
    const body = startFall(g, e, new V(16, -4, 6));
    body.temporary = true;
    body.response.buckle = body.response.lead;
    let last = -1,
      spray = 0;
    for (let i = 0; i < 630 && e.fall; i++) {
      advanceFalls(g, 1 / 120);
      for (const a of body.arms) {
        if (disabled.includes(a.side > 0 ? 3 : 4)) {
          assert.equal(a.brace.weight, 0);
          assert.ok(a.extend <= 0.121);
          assert.ok(a.palm.traction < 0.5);
        } else assert.equal(a.palm.traction, 1);
      }
      for (const k of g.take()) {
        if (k.type !== "scuff" || !k.data.heel) continue;
        const { normal, drift } = k.data;
        assert.ok(Math.abs(normal.dot(drift)) < 1e-5);
        assert.ok(drift.length() > 4 && drift.length() <= 12.001);
        assert.ok(body.age - last >= 0.139);
        last = body.age;
        spray++;
      }
    }
    assert.ok(spray > 0);
    assert.equal(e.pose.rise.handSide, hand);
    assert.equal(g.district.changed.size, 0);
    sites.push(body.head.p.clone());
  }
  assert.ok(sites[0].distanceTo(sites[1]) > 1, "an injured palm must change the physical landing");
});
