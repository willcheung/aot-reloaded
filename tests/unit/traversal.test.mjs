import assert from "node:assert/strict";
import { test } from "node:test";
import { PerspectiveCamera } from "three";
import { Run } from "../../src/simulation.mjs";
import { V } from "../../src/shared.mjs";
import { cameraRig } from "../../src/render/camera.mjs";
import { blocks, topAt } from "../../src/world/ward.mjs";
import { castLine } from "../../src/world/anchors.mjs";
import { sightline } from "../../src/ui/sightline.mjs";
import { releaseGear } from "../../src/game/traversal.mjs";

const dt = 1 / 120;
test("An open swing distinguishes a tap, a feet-first hold and a warning dodge", () => {
  for (const hz of [30, 60, 120]) {
    for (const kind of ["tap", "hold", "warning", "cancel"]) {
      const g = Run.play({ intro: true });
      const { p } = g;
      const start = Math.round((38 * hz) / 60);
      for (let i = 0; i < start; i++) g.step(1 / hz, { hook: i >= Math.round((16 * hz) / 60) });
      assert.ok(p.cable && !p.ground);
      if (kind === "warning") g.e.guard = { warned: true, age: 0, strikeAt: 0.3 };
      g.step(1 / hz, { hook: true, dash: true, dashHeld: true });
      assert.equal(p.dash > 0, kind === "warning");
      if (kind === "warning") continue;
      if (kind === "tap") {
        g.step(1 / hz, { hook: true });
        assert.ok(p.dash && !p.braking);
        continue;
      }
      for (let i = 0; i < Math.round(hz * 0.29); i++)
        g.step(1 / hz, { hook: true, dashHeld: true, strike: kind === "cancel" && i === 0 });
      assert.equal(p.braking, kind === "hold");
      assert.equal(p.cd, 0);
      assert.equal(p.invuln, 0);
      g.step(1 / hz, { hook: true });
      assert.ok(!p.braking && !p.dash);
      assert.equal(g.take().filter((e) => e.type === "dash").length, 0);
    }
  }
});

test("Sliding on a roof line carries through the first boot contact without a dash", () => {
  const g = Run.play({ intro: true });
  let slid = false;
  for (let i = 0; i < 125; i++) {
    g.step(1 / 60, { left: i >= 16 && i < 104, dash: i === 38, dashHeld: i >= 38 && i < 121 });
    if (g.p.braking && g.p.ground && g.p.skate) slid = true;
  }
  assert.ok(slid);
  assert.equal(g.p.braking, false);
  assert.equal(g.p.cd, 0);
});

test("An intentional release trades speed for height once, preserving dives and high arcs", () => {
  for (const [height, held, input, lift] of [
    [9, 0.55, {}, true],
    [9, 0.55, { dive: true }, false],
    [9, 0.55, { right: true }, false],
    [9, 0.06, {}, false],
    [50, 0.55, {}, false],
  ]) {
    const { p } = Run.play();
    Object.assign(p, { cable: "roof", ground: false, hookTime: held });
    p.pos.y = height;
    p.vel.set(12, 1, -16);
    const speed = p.vel.length();
    releaseGear(p, input);
    assert.equal(p.vel.y > 1, lift);
    assert.ok(Math.abs(speed - p.vel.length()) < 1e-8);
    const once = p.vel.clone();
    releaseGear(p, input);
    assert.ok(once.equals(p.vel));
  }
});

function camera() {
  const cam = new PerspectiveCamera(58, 16 / 9, 0.1, 500);
  const lens = cameraRig(cam);
  lens.reset();
  return { cam, lens };
}
function aim(yaw, pitch) {
  const g = new Run();
  Object.assign(g.p, { free: true, view: yaw, pitch });
  const { cam, lens } = camera();
  lens.update(g);
  sightline(g, cam);
  assert.ok(g.p.sight);
  const hit = g.p.sight.clone().project(cam);
  assert.ok(Math.hypot(hit.x, hit.y) < 1e-5, "exact reticle");
  return g;
}
test("Sightline • a roof pass carries momentum through the ridge, a second line needs a new press", () => {
  const g = aim(0.975, -0.206),
    { p } = g;
  const hit = p.sight.clone();
  const dir = hit.sub(p.pos).setY(0).normalize();
  let used = false;
  for (let i = 0; i < 155; i++) {
    g.step(dt, { pin: true });
    used ||= p.gas < 99.8;
    if (i === 59) assert.equal(p.pin, p.sight);
  }
  assert.ok(used);
  assert.equal(g.events.filter((x) => x.type === "roof").length, 1);
  assert.equal(p.pin, null);
  assert.equal(p.cable, "");
  assert.deepEqual(p.roof, [null, null]);
  assert.ok(p.vel.dot(dir) > 23);
});
test("Sightline • the player can reel up a tower and release into a clear flight path", () => {
  const g = aim(2.04, 0.21),
    { p } = g;
  assert.ok(p.sight.building.tower);
  assert.ok(p.sight.y > 29);
  let height = 0;
  for (let i = 0; i < 250; i++) {
    g.step(dt, { pin: true });
    height = Math.max(height, p.pos.y);
    assert.ok(p.pos.y >= g.district.surface(p.pos.x, p.pos.z, 0.29) - 1e-6);
  }
  assert.ok(height > 35);
  assert.equal(p.pin, null);
  assert.ok(p.vel.x > 25);
});
test("Sightline • exact gables follow damage and release a severed line on the next physics tick", () => {
  const g = new Run(),
    { p, district } = g;
  const b = blocks.find((b) => !b.tower && b.x > 12 && b.x < 20 && b.z > 40 && b.z < 57);
  p.pos.set(b.x + 0.9, 41, b.z);
  p.ground = false;
  p.free = true;
  const ray = new V(0, -1, 0);
  const o = castLine(district, p.pos, ray, p.pos);
  assert.equal(o.building, b);
  assert.ok(Math.abs(o.y - topAt(b, o.x, o.z)) < 1e-6);
  p.sight = o;
  g.step(dt, { pin: true });
  assert.equal(p.pin, o);
  district.hit(b, o, new V(0, 1, 0), 7);
  g.step(dt, { pin: true });
  assert.equal(p.pin, o, "a cosmetic crack is still load bearing");
  district.hit(b, o, new V(0, 1, 0), 85);
  g.step(dt, { pin: true });
  assert.equal(p.pin, null);
  assert.equal(p.cable, "");
  const next = castLine(district, p.pos, ray, p.pos);
  assert.ok(next.y < o.y - 2);
  assert.equal(castLine(district, p.pos, new V(0, 1, 0), p.pos), null);
});
test("Free flight • rooftop grace preserves a free jump, prolonged thrust consumes gas", () => {
  const g = new Run(),
    { p } = g;
  for (let i = 0; i < 23; i++) g.step(dt, { z: 1 });
  assert.equal(p.ground, false);
  g.step(dt, { z: 1, jump: true });
  assert.equal(p.gas, 100);
  assert.ok(p.vel.y > 10);
  assert.ok(g.events.some((k) => k.type === "jump"));
  for (let i = 0; i < 112; i++) g.step(dt, { rise: true });
  assert.ok(p.jet && p.vel.y > 13 && p.gas < 99);
  assert.ok(g.events.some((k) => k.type === "jet"));
  p.gas = 0.01;
  g.step(dt, { rise: true });
  assert.equal(p.gas, 0);
  assert.equal(p.jet, false);
  for (let i = 0; i < 16; i++) g.step(dt, {});
  assert.equal(p.gas, 0);
  assert.equal(p.jet, false);
});
test("Free flight • sustained lift at the ceiling uses gas continuously and ignites just once", () => {
  for (const hz of [24, 60, 120]) {
    const g = new Run({ mode: "trial" }),
      { p } = g;
    p.ground = false;
    p.pos.y = 59;
    let gas = p.gas;
    for (let i = 0; i < 4 * hz; i++) {
      g.step(1 / hz, { rise: true });
      assert.ok(p.gas < gas && p.pos.y <= 68);
      gas = p.gas;
    }
    assert.ok(p.pos.y > 67.98 && Math.abs(p.vel.y) < 0.01);
    assert.equal(g.events.filter((k) => k.type === "jet").length, 1);
    for (let i = 0; i < 14.5 * hz; i++) g.step(1 / hz, { rise: true });
    assert.ok(p.gas === 0 && p.vel.y < 0 && !p.jet);
    assert.equal(g.events.filter((x) => x.type === "empty").length, 1);
  }
});
test("Free flight • a wall plant redirects only the impact component of velocity", () => {
  const g = new Run(),
    { p } = g;
  p.pos.set(0, 6, 58.82);
  p.ground = false;
  p.vel.set(4, -3, 14);
  p.gas = 0;
  g.step(dt, { jump: true });
  assert.ok(p.kick && p.vel.z < -15 && p.vel.y > 13);
  assert.ok(Math.abs(p.vel.x - 4) < 0.05);
  for (let i = 0; i < 24; i++) g.step(dt, { jump: true });
  assert.equal(g.events.filter((x) => x.type === "spring").length, 1);
  const h = new Run();
  h.p.pos.set(0, 16, 58.82);
  h.p.ground = false;
  h.step(dt, { jump: true });
  assert.equal(h.p.kick, 0, "cleared lip");
});
test("Free flight • X banks into a dive, then decelerates along the ground at different refresh rates", () => {
  for (const hz of [30, 60, 120]) {
    const g = new Run(),
      { p } = g;
    p.free = true;
    p.pos.set(1, 15, 83);
    p.ground = false;
    p.vel.set(0, -3, 14);
    let peak = 0;
    for (let i = 0; i < hz; i++) {
      g.step(1 / hz, { dive: true });
      peak = Math.max(peak, p.diving);
    }
    assert.ok(peak > 0.7);
    assert.equal(g.events.filter((x) => x.type === "slide").length, 1);
    assert.ok(p.ground && p.slide > 0.9);
    assert.ok(p.vel.z > 13 && p.vel.z < 24);
    const speed = p.vel.length();
    for (let i = 0; i < Math.round(hz / 4); i++) g.step(1 / hz, { dive: true });
    assert.ok(p.vel.length() < speed - 1);
    g.step(1 / hz, { jump: true });
    assert.ok(!p.ground && p.vel.y > 10 && !p.skate);
  }
});
test("Free flight • pitch controls a neutral boost while a strafe still follows the stick", () => {
  for (const pitch of [-0.75, 0.75]) {
    const g = new Run(),
      { p } = g;
    Object.assign(p, { pitch, free: true, ground: false });
    p.pos.y = 32;
    g.step(dt, { dash: true });
    assert.ok(pitch * p.vel.y > 12 && p.vel.z < -20);
  }
});
test("Free look • an idle approach can see past the head, mouse input retains its heading", () => {
  const g = new Run({ mode: "swarm" }),
    { p } = g;
  p.free = true;
  const { cam, lens } = camera();
  for (let i = 0; i < 28; i++) {
    g.step(0.033);
    lens.update(g);
  }
  for (let i = 0; i < 46; i++) {
    g.step(0.04, { hook: true });
    lens.update(g);
  }
  const onApproach = p.view;
  assert.ok(p.guided);
  assert.ok(p.ready);
  const n = g.e.nape.clone().project(cam);
  assert.ok(Math.abs(n.x) < 0.92 && Math.abs(n.y) < 0.8 && n.z < 1, "target visible before strike");
  const dir = new V();
  for (let i = 0; i < 22; i++) {
    g.step(0.016, { dx: 0.034, hook: true });
    lens.update(g);
  }
  cam.getWorldDirection(dir);
  assert.ok(Math.abs(p.view - onApproach - 0.748) < 1e-5);
  assert.ok(!p.guided);
  assert.ok(Math.cos(Math.atan2(dir.x, -dir.z) - p.view) > Math.cos(0.18), "look takes precedence");
  const manual = p.view;
  g.step(0.72, { hook: true });
  assert.equal(p.view, manual, "the same grapple never takes the mouse back");
});
