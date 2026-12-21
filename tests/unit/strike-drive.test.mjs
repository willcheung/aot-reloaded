import { test } from "node:test";
import assert from "node:assert/strict";
import { Line3, Matrix4, PerspectiveCamera, Quaternion } from "three";
import { Run } from "../../src/simulation.mjs";
import { V } from "../../src/shared.mjs";
import { launchStyle, strikeGas } from "../../src/game/strike-drive.mjs";
import { releasePose } from "../../src/game/pass.mjs";
import { followNape } from "../../src/game/zones.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { scoutPose } from "../../src/animation/scout-pose.mjs";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { propPoint } from "../../src/animation/articulation.mjs";
import { cameraRig } from "../../src/render/camera.mjs";
import { placeScout } from "../../src/render/scout-placement.mjs";

test("A loaded finish steers around a rolling shoulder without extending blade reach", () => {
  const shoulder = new V(0, 1.5, 0);
  const e = {
    nape: new V(0.92, 0, -0.915),
    fall: { contacts: [{ at: shoulder, r: 1.72 }] },
    model: { bones: { neck: { matrixWorld: new Matrix4().makeRotationX(Math.PI / 2) } } },
  };
  const start = -0.59;
  const approach = () => ({
    heading: start,
    axis: new V(-Math.sin(start), 0, Math.cos(start)),
    drive: { name: "finish" },
  });
  const pass = approach();
  const wall = approach();
  for (let i = 0; i < 24; i++) {
    const previous = pass.heading;
    followNape(e, pass, { surface: () => -2 }, 1 / 120);
    followNape(e, wall, { surface: () => 2 }, 1 / 120);
    assert.ok(Math.abs(pass.heading - previous) <= 7 / 120 + 1e-9);
  }
  const stance = e.nape.clone().addScaledVector(pass.axis, 1.04);
  assert.ok(Math.abs(stance.distanceTo(e.nape) - 1.04) < 1e-9);
  assert.ok(stance.setY(shoulder.y).distanceTo(shoulder) >= 1.72 + 0.33);
  assert.equal(wall.heading, start, "never turn through a building to reach the nape");
});

test("A retreating neck can roll past the short opening without pulling the blade through the shoulder", () => {
  const shoulder = { at: new V(0, 1.1, 1.1), r: 1 };
  const e = {
    nape: new V(),
    fall: { contacts: [shoulder] },
    model: { bones: { neck: { matrixWorld: new Matrix4().makeRotationX(Math.PI / 2) } } },
  };
  for (const side of [-1, 1]) {
    const district = { surface: (x) => (x * side < 0 ? 2 : -2) };
    const pass = {
      heading: 0,
      axis: new V(0, 0, 1),
      drive: { name: "finish", rollLead: new V(side, 0, -1) },
    };
    for (let i = 0; i < 32; i++) {
      const before = pass.heading;
      followNape(e, pass, district, 1 / 120);
      assert.ok(Math.abs(pass.heading - before) <= 7 / 120 + 1e-9);
      assert.ok(pass.axis.x * side >= 0);
    }
    const at = pass.axis.clone().multiplyScalar(1.04);
    assert.ok(Math.abs(at.length() - 1.04) < 1e-9);
    assert.ok(at.setY(1.1).distanceTo(shoulder.at) >= shoulder.r + 0.33);
  }
});

function pass({ hz = 120, start = 0, wait = 0, reserve, observe, strikes } = {}) {
  const g = Run.play({ intro: true, start, strikes }),
    { p } = g;
  const launches = [],
    beats = [];
  let open = 0,
    press,
    cost,
    hit,
    apex = 0;
  for (let frame = 0; frame < 6 * hz; frame++) {
    const strike = p.ready && open++ === wait;
    if (strike && reserve != null) p.gas = reserve;
    const before = p.gas;
    g.step(1 / hz, { hook: frame / hz >= 0.267, z: strike && start === 0 ? 1 : 0, strike });
    if (strike) {
      press = frame;
      cost = before - p.gas;
    }
    for (const k of g.take()) {
      if (["draw", "propel", "slash", "hit"].includes(k.type)) beats.push([k.type, frame - press]);
      if (k.type === "slash" && k.data?.launch) launches.push(k.data.launch);
      if (k.data?.cut) {
        const { launch, exit, duration, drive } = p.flightState.action;
        hit = { launch, exit, duration, drive, tick: frame - press, y: p.pos.y, paired: !!k.data.cut.second };
      }
    }
    observe?.(g, press == null ? -1 : frame - press);
    if (hit) apex = Math.max(apex, p.pos.y - hit.y);
    if (hit && frame - press - hit.tick > hz) break;
  }
  assert.equal(g.hits, 1);
  assert.ok(hit, "expected a real blade contact");
  return { hit, cost, launches, apex, beats, score: g.score };
}

test("A Scout can change the gather without changing another pilot or an attack in flight", () => {
  const strikes = { cross: { load: 0.075 } };
  const modified = pass({
    strikes,
    observe(g, age) {
      if (age === 0) strikes.cross.load = 0.16;
    },
  });
  const normal = pass();
  assert.equal(modified.hit.drive.burst, 0.075);
  assert.equal(normal.hit.drive.burst, 0.12);
  assert.ok(modified.beats[1][1] < normal.beats[1][1]);
  assert.equal(modified.hit.tick, normal.hit.tick);
});

test("Release with Strike spends the visible tension. An earlier release needs a fresh hook", () => {
  for (const hz of [30, 60, 120, 144]) {
    for (const delay of [0, 1]) {
      const g = Run.play({ intro: true });
      const { p } = g;
      let frame = 0;
      while (!p.ready && frame < hz * 3) g.step(1 / hz, { hook: frame++ >= hz / 4 });
      assert.ok(p.ready && p.dist > 8 && p.cable === "titan");
      if (delay) {
        g.step(1 / hz);
        assert.equal(p.hooked, null);
      }
      g.take();
      g.step(1 / hz, { strike: true });
      assert.equal(!!p.pass?.drive, !delay);
      for (let i = 0; i < 1.6 * hz; i++) g.step(1 / hz);
      assert.equal(g.hits, 1);
      const events = g.take();
      assert.equal(events.filter((e) => e.type === "grapple").length, delay);
      assert.equal(events.filter((e) => e.type === "propel").length, 1);
      assert.equal(p.hooked, null);
    }
  }
});

test("The jet opens once on a live line. A near-empty tank still gets the same hit and score", () => {
  for (const hz of [30, 60, 120, 144]) {
    const powered = pass({ hz });
    const dry = pass({ hz, reserve: strikeGas / 2 });
    assert.deepEqual(powered.launches, ["flip"]);
    assert.deepEqual(dry.launches, []);
    assert.ok(Math.abs(powered.cost - dry.cost - strikeGas) < 1e-6);
    assert.equal(powered.score, dry.score);
    assert.equal(powered.hit.tick, dry.hit.tick);
    assert.ok(Math.abs(powered.hit.tick / hz - powered.hit.duration) <= 1 / hz);
    assert.ok(powered.hit.duration > 0.55 && powered.hit.duration < 0.7);
    assert.deepEqual(
      powered.beats.map(([event]) => event),
      ["draw", "propel", "slash", "hit"],
    );
    assert.deepEqual(
      dry.beats.map(([event]) => event),
      ["draw", "slash", "hit"],
    );
    assert.ok(Math.abs(powered.beats[1][1] / hz - powered.hit.drive.burst) <= 1 / hz);
    assert.ok(Math.abs((powered.hit.tick - powered.beats[2][1]) / hz - 0.105) <= 1 / hz);
    assert.ok(powered.apex > dry.apex + 1.5);
  }
});

test("Driving forward on the first click crosses the swords, folds head below belt and opens upright without a second input", () => {
  const m = rig("rider");
  m.root.add(m.bones.hips);
  m.root.scale.setScalar(m.profile.height / 1.8);
  let crossed = 0,
    inverted = 0,
    recovered = false;
  const { hit } = pass({
    observe({ p, time }, age) {
      const at = (b) => b.getWorldPosition(new V());
      m.root.position.copy(p.pos);
      m.root.rotation.set(0, Math.PI - p.yaw, 0);
      scoutPose(m, time, pilotMotion(p));
      m.root.updateMatrixWorld(true);
      const head = at(m.bones.head);
      if (p.cable && age < 0) {
        const [l, r] = m.sides.map((b) =>
          propPoint(b, new V())
            .sub(p.pos)
            .applyAxisAngle(new V(0, 1, 0), p.yaw - Math.PI),
        );
        if (l.x > 0.1 && r.x < -0.05 && p.pos.y + Math.min(l.y, r.y) > head.y) crossed++;
      }
      if (p.flightState.action?.exit) {
        const up = head.clone().sub(at(m.bones.hips)).normalize().y;
        if (up < -0.55 && m.sides.every((b) => at(b.foot).y > head.y)) inverted++;
        if (inverted && up > 0.7) recovered = true;
      }
    },
  });
  assert.equal(hit.drive.name, "cross");
  assert.equal(hit.tick, Math.round(120 * hit.duration));
  assert.ok(crossed > 12 && inverted > 5 && recovered, JSON.stringify({ crossed, inverted, recovered }));
});

test("Holding a long approach fans the swords apart before the precision click", () => {
  const scout = rig("rider");
  scout.root.add(scout.bones.hips);
  scout.root.scale.setScalar(scout.profile.height / 1.8);
  let open = 0;
  pass({
    start: 1,
    wait: 68,
    observe({ p, time }, age) {
      if (age >= 0 || !p.ready) return;
      scout.root.position.copy(p.pos);
      scout.root.rotation.set(0, Math.PI - p.yaw, 0);
      scoutPose(scout, time, pilotMotion(p));
      const [outside, overhead] = scout.sides.map((side) =>
        propPoint(side, new V())
          .sub(p.pos)
          .applyAxisAngle(new V(0, 1, 0), p.yaw - Math.PI),
      );
      const brow = scout.bones.head.getWorldPosition(new V()).y - p.pos.y;
      if (outside.x < -0.82 && overhead.y > brow + 0.5 && outside.y < brow) open++;
    },
  });
  assert.ok(open > 4, "each sword must be visible on its own line");
});

test("A later opening rolls sideways, a wide shoulder takes both blades, a roof suppresses inversion", () => {
  const late = pass({ start: 1, wait: 68 });
  const wide = pass({ start: 5 });
  assert.deepEqual(late.launches, ["wheel"]);
  assert.deepEqual(wide.launches, ["split"]);
  assert.ok(wide.hit.paired && wide.hit.exit.roll && late.hit.exit.roll);
  const g = {
    p: { pos: new V(0, 5, 0), vel: new V(0, 11, 22) },
    e: { yaw: 0 },
    district: { surface: () => 0 },
  };
  const cut = { launch: "flip", dir: 1 };
  assert.ok(releasePose(g, cut).roll);
  g.district.surface = (x, z) => (z >= 8 ? 14 : 0);
  assert.equal(releasePose(g, cut).roll, false);
});

test("Steering out of a high approach keeps the lens on the original shoulder", () => {
  for (const x of [-1, 1]) {
    const g = Run.play({ start: 1, intro: true });
    const cam = new PerspectiveCamera(60, 16 / 9, 0.065, 800);
    const lens = cameraRig(cam);
    for (let frame = 0; frame < 102; frame++) {
      const before = cam.position.clone();
      const view = cam.quaternion.clone();
      g.step(1 / 60, { strike: frame === 42, x: frame >= 84 ? x : 0 });
      lens.update(g);
      if (frame === 83) assert.ok(g.p.order?.high);
      if (frame < 84) continue;
      assert.equal(g.p.dir, x);
      assert.ok(before.distanceTo(cam.position) < 1.1, "camera crossed the wire at " + frame);
      assert.ok(view.angleTo(cam.quaternion) < 0.15, "snap turn at " + frame);
    }
  }
});

test("A high click automatically folds, opens on the wire and sweeps down through one blade contact", () => {
  const g = Run.play({ start: 1, intro: true, assisted: true });
  const { p } = g;
  const m = rig("rider");
  m.root.add(m.bones.hips);
  m.root.scale.setScalar(m.profile.height / 1.8);
  const cam = new PerspectiveCamera(58, 16 / 9, 0.065, 800);
  const lens = cameraRig(cam);
  const beats = [];
  let ready = 0,
    previous,
    folded = false,
    open = false,
    hit,
    exit = false;
  for (let tick = 0; tick < 490; tick++) {
    const strike = p.ready && ready++ === 10;
    g.step(1 / 120, { hook: tick >= 32 && (!hit || tick < hit + 11), strike });
    lens.update(g);
    const events = g.take();
    for (const e of events) if (["draw", "propel", "slash", "hit"].includes(e.type)) beats.push(e.type);
    const a = p.flightState.action;
    if (!a) continue;
    assert.ok(a.drive.overhead);
    placeScout(m, p, g.time);
    const at = (b) => b.getWorldPosition(new V());
    const hips = at(m.bones.hips);
    const head = at(m.bones.head);
    const feet = m.sides.map((s) => at(s.foot));
    const lead = m.sides.find((s) => s.s === a.dir);
    const tip = propPoint(lead, new V());
    const t = a.age - a.duration;
    if (p.pass) {
      for (const point of [head, hips, ...feet, ...m.sides.map((s) => propPoint(s, new V()))]) {
        const v = point.clone().project(cam);
        assert.ok(
          v.z < 1 && Math.max(Math.abs(v.x), Math.abs(v.y)) < 1,
          "lost a blade or boot during the dive",
        );
      }
      if (head.y < hips.y && m.sides.every((s) => at(s.shin).distanceTo(head) < 0.55)) folded = true;
      if (events.some((e) => e.type === "propel")) {
        const belt = hips.clone().project(cam),
          nape = g.e.nape.clone().project(cam);
        assert.equal(p.cable, "titan");
        assert.ok(folded && feet[0].distanceTo(feet[1]) > 1);
        assert.ok(belt.x < -0.25 && nape.x > 0 && nape.y - belt.y > 0.36);
        open = true;
      }
    }
    if (Math.abs(t) < 0.064) {
      assert.ok(head.y < hips.y);
      if (previous != null) assert.ok(tip.y < previous + 0.012, "the blade scooped back up during contact");
      previous = tip.y;
    }
    const cut = events.find((e) => e.data?.cut);
    if (cut) {
      hit = tick;
      assert.equal(p.cable, "");
      assert.ok(p.vel.y < -8 && feet.every((foot) => foot.y > hips.y));
      const edge = new Line3(propPoint(lead, new V(), 0), tip);
      assert.ok(edge.closestPointToPoint(cut.point, true, new V()).distanceTo(cut.point) < 0.08);
    }
    if (hit && t > 0.455) {
      exit = head.y > hips.y && !p.ground;
      break;
    }
  }
  assert.ok(open && hit && exit);
  assert.deepEqual(beats, ["draw", "propel", "slash", "hit"]);
});

test("A diving return outside the eave can open the knee after a two-blade sweep", () => {
  for (const hz of [30, 48, 60, 75, 120, 144]) {
    const g = Run.play({ start: 3, intro: true });
    const { p, e } = g;
    const contacts = [];
    let presses = 0;
    for (let i = 0; i < 8 * hz && contacts.length < 4; i++) {
      const strike = p.ready;
      if (strike) presses++;
      g.step(1 / hz, { hook: i >= Math.round((32 * hz) / 120), strike });
      if (p.pass?.zone === 1) {
        assert.ok(!p.ground && p.vel.length() < 55, "roof blocked descent at " + hz);
      }
      for (const event of g.take()) {
        const cut = event.data?.cut;
        if (!cut) continue;
        if (!contacts.length) {
          assert.ok(p.flightState.action.drive.overhead && cut.second);
          assert.equal(event.data.damage, 0.5);
        }
        contacts.push(cut.zone);
      }
    }
    assert.equal(presses, 4, "one press per contact at " + hz);
    assert.deepEqual(contacts, [0, 3, 1, 0]);
    assert.equal(e.hp, 3.5);
  }
});

test("The hips continue through a turning, sloped collar without a one-tick reversal", () => {
  const g = Run.play({ start: 3, intro: true, assisted: true });
  const m = rig("rider");
  m.root.add(m.bones.hips);
  const { p } = g;
  let previous,
    hit = false;
  for (let tick = 0; tick < 430; tick++) {
    const strike = p.ready && !p.pass;
    g.step(1 / 120, { hook: tick >= 32, strike, dive: strike });
    const events = g.take();
    const a = p.flightState.action;
    if (!a?.drive?.overhead || a.age < a.duration - 0.08) continue;
    placeScout(m, p, g.time);
    const q = m.bones.hips.getWorldQuaternion(new Quaternion());
    if (previous) assert.ok(previous.angleTo(q) < 0.32, "the roll switched axes at the hit");
    previous = q;
    if (events.some((e) => e.data?.cut)) hit = a.slope > 0.3;
    if (a.age > a.duration + 0.04) break;
  }
  assert.ok(hit);
});

test("Untethered cuts stay unpowered. Limb hits, diving and hard steering preserve the chosen line", () => {
  const p = { cable: "titan", gas: strikeGas };
  const cut = { form: "cross", quick: true };
  assert.equal(launchStyle(p, cut, {}), "flip");
  assert.equal(launchStyle({ ...p, cable: "roof" }, cut, {}), null);
  assert.equal(launchStyle({ ...p, ground: true }, cut, {}), null);
  assert.equal(launchStyle(p, { form: "sweep" }, {}), "drive");
  assert.equal(launchStyle(p, cut, { x: -1 }), "drive");
  assert.equal(launchStyle(p, cut, { dive: true }), "drive");
});
