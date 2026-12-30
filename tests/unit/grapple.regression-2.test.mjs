// Regression: ISSUE-002 — the primary hook used to reel to the selected
// enemy regardless of distance, aim, or a solid object in the way.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { moves } from "../../src/game/skills.mjs";
import { V } from "../../src/shared.mjs";
import { poseGiant } from "../../src/characters/giant.mjs";
import { PerspectiveCamera } from "three";
import { cameraRig } from "../../src/render/camera.mjs";
import { sightline, turnNeedle, aimGuide, showBearing } from "../../src/ui/sightline.mjs";
import { trees } from "../../src/world/grove.mjs";
import { blocks, topAt } from "../../src/world/ward.mjs";

const tick = 1 / 60;
function setup(options = {}) {
  const g = new Run(options);
  g.toggleLook();
  g.take();
  return g;
}
function aim(p, point) {
  const d = point.clone().sub(p.pos);
  p.view = Math.atan2(d.x, -d.z);
  p.pitch = Math.atan2(d.y - 1.05, Math.hypot(d.x, d.z));
}
function place(g, x, y, z) {
  g.p.pos.set(x, y, z);
  g.p.floor = g.district.surface(x, z);
  g.p.ground = y === g.p.floor;
}
function enemy(g, x, z) {
  g.e.pos.set(x, 0, z);
  poseGiant(g.e, 0);
}
test("looking up on the launch roof keeps moving the sight up even when the camera meets the tiles", () => {
  for (const aspect of [16 / 9, 960 / 936, 390 / 844]) {
    const g = setup(),
      cam = new PerspectiveCamera(60, aspect, 0.065, 800),
      rig = cameraRig(cam);
    const direction = new V();
    let elevation = -1;
    for (let i = 0; i < 48; i++) {
      g.step(tick, { dy: 0.032 });
      rig.update(g);
      sightline(g, cam);
      const angle = Math.asin(cam.getWorldDirection(direction).y);
      assert.ok(angle >= elevation - 0.002, "roof pushed free look down at " + aspect + " on frame " + i);
      assert.ok(cam.position.y > g.district.surface(cam.position.x, cam.position.z));
      elevation = angle;
    }
    assert.ok(elevation > 1);
    assert.ok(!g.p.preview?.anchor && !g.p.preview?.titan);
    g.step(tick, { hook: true });
    assert.equal(g.p.cable, "");
  }
});

test("Free aim still follows the stick with the camera pressed against the back street wall", () => {
  for (const aspect of [1.6, 390 / 844]) {
    const g = Run.play({ mode: "swarm", night: true, start: 5 });
    place(g, -20.57, 0, 85.32);
    g.p.view = 0.59;
    g.p.pitch = 0;
    const cam = new PerspectiveCamera(60, aspect, 0.065, 800);
    const rig = cameraRig(cam);
    for (let i = 0; i < 26; i++) {
      g.step(tick, { dy: 0.031 });
      rig.update(g);
      const pitch = Math.asin(cam.getWorldDirection(new V()).y);
      assert.ok(Math.abs(pitch - g.p.pitch) < 0.16);
    }
  }
});

test("The direction cue uses camera turns, including behind a tilted lens", () => {
  const cam = new PerspectiveCamera();
  for (const yaw of [-2, 0, 1.2]) {
    const dir = new V(Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new V(Math.cos(yaw), 0, Math.sin(yaw));
    const needle = turnNeedle();
    cam.position.set(5, 7, -10);
    const at = (x, y, d) =>
      cam.position
        .clone()
        .addScaledVector(right, x)
        .addScaledVector(dir, d)
        .add(new V(0, y, 0));
    cam.lookAt(at(0, 2, 1));
    cam.updateMatrixWorld();
    assert.ok(Math.cos(needle(cam, at(0, 1, 1))) < -0.99);
    assert.ok(Math.cos(needle(cam, at(0, 7, 1))) > 0.99);
    // Turn left for a target behind and just left of the camera.
    // A slight sway through dead centre shouldn't flip the sign.
    assert.ok(Math.sin(needle(cam, at(-2, 0, -10))) < -0.9);
    assert.ok(Math.sin(needle(cam, at(0.1, 0, -10))) < -0.9);
    assert.ok(Math.sin(needle(cam, at(2, 0, -10))) > 0.9);
    assert.ok(Math.sin(needle(cam, at(-0.1, 0, -10))) > 0.9);
  }
});

test("The aiming hint clears on gold, in precision mode, without gas and out of range", () => {
  const g = setup(),
    { p } = g;
  const cam = new PerspectiveCamera();
  cam.position.copy(p.pos);
  cam.position.y += 1.05;
  cam.lookAt(cam.position.clone().add(new V(1, 1, 0)));
  sightline(g, cam);
  const prior = p.view,
    dir = p.aimRay.direction.clone();
  const aim = aimGuide(g);
  assert.ok(aim);
  assert.ok(p.aimRay.direction.equals(dir));
  assert.equal(p.view, prior);
  assert.equal(p.cable, "");
  p.grappleAssist = false;
  sightline(g, cam);
  assert.equal(aimGuide(g), null);
  p.grappleAssist = true;
  cam.lookAt(aim);
  sightline(g, cam);
  assert.equal(p.preview?.titan, g.e);
  assert.equal(aimGuide(g), null);
  cam.lookAt(cam.position.clone().add(new V(1, 1, 0)));
  p.gas = 0;
  sightline(g, cam);
  assert.equal(aimGuide(g), null);
  p.gas = 100;
  enemy(g, 0, -72);
  sightline(g, cam);
  assert.equal(aimGuide(g), null);
});

test("A distant Swarm target keeps its bearing during an escape without granting a hook", () => {
  const g = setup({ assisted: true, mode: "swarm" });
  const { p } = g;
  const cam = new PerspectiveCamera(58, 1.6, 0.065, 800);
  place(g, 0, 18, 25);
  for (const unit of g.swarm.units) unit.hp = unit === g.e ? 1 : 0;
  for (const z of [-22, -46]) {
    enemy(g, 0, z);
    p.dist = p.pos.distanceTo(g.e.nape);
    cam.position.copy(p.pos);
    cam.lookAt(cam.position.clone().add(new V(-0.53, 0, -1)));
    cam.updateMatrixWorld();
    sightline(g, cam);
    const at = g.e.nape.clone().project(cam);
    assert.ok(Math.abs(at.x) < 0.93 && Math.abs(at.y) < 0.84);
    assert.ok(showBearing(g, cam, at));
    assert.equal(aimGuide(g), null);
    assert.ok(!p.preview?.titan && !p.cable);
    assert.equal(showBearing(g, cam, { x: 0 }), false);
  }
});

test("A flying approach can show a bearing before the line reaches, without steering or authorizing a hook", () => {
  const g = setup({ assisted: true });
  const { p } = g;
  const cam = new PerspectiveCamera(58, 1.6, 0.065, 800);
  place(g, 0, 18, 25);
  enemy(g, 0, -30);
  p.dist = p.pos.distanceTo(g.e.nape);
  cam.position.copy(p.pos);
  cam.lookAt(cam.position.clone().add(new V(-0.53, 0, -1)));
  cam.updateMatrixWorld();
  const yaw = p.view;
  sightline(g, cam);
  const edge = g.e.nape.clone().project(cam);
  assert.ok(Math.abs(edge.x) < 0.93 && Math.abs(edge.y) < 0.84);
  assert.equal(showBearing(g, cam, edge), true);
  assert.equal(aimGuide(g), null);
  assert.ok(!p.preview?.titan && !p.cable && p.view === yaw);
  cam.lookAt(g.e.nape);
  cam.updateMatrixWorld();
  assert.equal(showBearing(g, cam, g.e.nape.clone().project(cam)), false);
  p.grappleAssist = false;
  assert.equal(showBearing(g, cam, edge), false);
  p.grappleAssist = true;
  p.ground = true;
  assert.equal(showBearing(g, cam, edge), false);
});

test("The aiming hint respects obstructions at both the belt and camera", () => {
  for (const forest of [false, true]) {
    const g = setup({ forest }),
      { p, e } = g;
    const cam = new PerspectiveCamera();
    if (forest) {
      const tree = g.district.trunks.find((t) => Math.hypot(t.x, t.z) < 10);
      place(g, tree.x, 0, tree.z + tree.radius + 6);
      enemy(g, tree.x, tree.z - 15);
    } else {
      place(g, 0, 0, 49);
      enemy(g, 35, 49);
    }
    const near = e.pos.clone().lerp(p.pos, 0.14);
    const far = p.pos.clone();
    for (const [scout, lens] of [
      [near, far],
      [far, near],
    ]) {
      p.pos.copy(scout);
      cam.position.copy(lens);
      cam.position.y += 1.05;
      cam.lookAt(cam.position.clone().add(new V(1, 2, 0)));
      sightline(g, cam);
      assert.ok(p.aimRay && !p.preview?.titan);
      assert.equal(aimGuide(g), null);
    }
  }
});

test("tiny trigger-frame input uses the same shoulder ray as the preview", () => {
  for (const [view, pitch, type] of [
    [-0.18, -0.45, "roof"],
    [0, -0.5, "titan"],
    [-1.125, 0.25, ""],
  ]) {
    const g = setup(),
      { p } = g;
    p.pitch = pitch;
    p.view = view;
    const cam = new PerspectiveCamera(60, 1.77, 0.065, 800);
    cameraRig(cam).update(g);
    sightline(g, cam);
    assert.equal(p.preview?.titan ? "titan" : p.preview?.anchor ? "roof" : "", type);
    g.step(tick, { hook: true, dx: 0.00001 });
    assert.equal(p.cable, type);
  }
});
test("precision Space skips Titan snaps and nearby scenery even with a cached assisted preview", () => {
  for (const [yaw, pitch, target] of [
    [0, 0, "titan"],
    [-0.3, 0, "anchor"],
  ]) {
    const g = setup(),
      { p } = g;
    p.view = yaw;
    p.pitch = pitch;
    const cam = new PerspectiveCamera(60, 1.77, 0.065, 800);
    cameraRig(cam).update(g);
    sightline(g, cam);
    assert.ok(p.preview[target]);
    assert.equal(p.sight, null);
    p.grappleAssist = false;
    g.step(tick, { hook: true });
    assert.equal(p.cable, "");
    assert.equal(p.gas, 100);
    assert.equal(p.hooked, null);
    assert.equal(g.events.filter((e) => e.type === "miss").length, 1);
    p.grappleAssist = true;
    sightline(g, cam);
    g.step(tick, { hook: true });
    assert.equal(p.cable, "", "switching on while held must never retarget");
    g.step(tick);
    sightline(g, cam);
    g.step(tick, { hook: true });
    assert.equal(p.cable, target === "titan" ? "titan" : "roof");
  }
});
test("precision Space hits the exact spot under either camera and keeps it through a mode change", () => {
  for (const free of [true, false]) {
    const g = setup(),
      { p } = g;
    p.view = -0.22;
    p.pitch = -0.2;
    p.grappleAssist = false;
    const cam = new PerspectiveCamera(60, 1.77, 0.065, 800);
    cameraRig(cam).update(g);
    p.free = free;
    sightline(g, cam);
    const hit = p.sight;
    assert.ok(hit?.building);
    assert.equal(p.preview.anchor, hit);
    g.step(tick, { hook: true, dx: 0.00001 });
    assert.ok(p.pin?.distanceTo(hit) < 0.002);
    const anchor = p.pin;
    p.grappleAssist = true;
    g.step(tick, { hook: true });
    assert.equal(p.pin, anchor);
    g.step(tick);
    assert.equal(p.pin, null);
  }
});
test("precision uses the new aim if the camera flick and trigger land together", () => {
  const g = setup(),
    { p } = g;
  p.grappleAssist = false;
  const cam = new PerspectiveCamera(60, 1.77, 0.065, 800);
  cameraRig(cam).update(g);
  sightline(g, cam);
  assert.equal(p.preview, null);
  g.step(tick, { hook: true, dx: -0.22, dy: -0.2 });
  assert.ok(p.pin?.building);
  assert.equal(p.hooked, null);
});
test("precision Space does not disable a separately requested combat move", () => {
  const g = setup({ scout: "Armin" }),
    { p } = g;
  p.grappleAssist = false;
  g.step(tick, { skill: 1 });
  assert.equal(p.cable, "titan");
  assert.ok(p.queue);
});
test("a quick flick belongs to this shot and steering after launch stays manual", () => {
  const g = setup(),
    { p } = g;
  p.pitch = 1;
  g.step(tick, { hook: true, dy: -1 });
  assert.equal(p.cable, "titan");
  for (let i = 0; i < 34; i++) g.step(tick, { hook: true });
  assert.ok(p.guided);
  g.step(tick, { hook: true, dx: 0.18 });
  for (let i = 0; i < 34; i++) g.step(tick, { hook: true });
  assert.equal(p.guided, false);
  assert.equal(p.cable, "titan");
});

test("pressing E during a dash catches one line and preserves the dash", () => {
  const g = setup(),
    { p } = g;
  g.step(0.07, { dash: true });
  assert.ok(!p.ground && p.dash > 0);
  g.step(tick, { right: true });
  assert.ok(p.dash > 0);
  assert.ok(p.roof[1]);
  for (let i = 0; i < 5 * 60; i++) g.step(tick, { right: true });
  assert.equal(g.events.filter((k) => k.type === "roof").length, 1);
  assert.equal(p.cable, "");
  assert.ok(p.ground);
});
test("a missed side shot stays spent while looking back at a valid anchor", () => {
  const g = setup(),
    { p } = g;
  p.pitch = 1.1;
  g.step(0.12, { right: true });
  assert.equal(p.cable, "");
  p.pitch = 0;
  g.step(0.28, { right: true });
  assert.equal(p.cable, "");
  assert.equal(p.gas, 100);
  g.step(tick);
  g.step(0.08, { right: true });
  assert.equal(p.cable, "roof");
});

test("special moves cannot bypass an empty shot or an out-of-range Titan", () => {
  for (const skill of [1, 2, 3, 4])
    for (const far of [false, true]) {
      const g = setup({ scout: moves[skill - 1].owner }),
        { p } = g;
      if (far) {
        enemy(g, 0, -72);
        aim(p, g.e.heart);
      } else p.pitch = 1.08;
      g.step(0.17, { skill });
      assert.equal(p.cable, "");
      assert.equal(p.queue, null);
      assert.equal(p.gas, 100);
      assert.ok(g.events.some((k) => k.type === "unavailable"));
    }
});

test("a severed Vesper tree releases its line even with the trigger held", () => {
  const g = setup(),
    { p } = g;
  const tree = trees.find((t) => t.h >= 10 && t.x > 6 && t.x < 7 && t.z < -74 && t.z > -75);
  place(g, tree.x, 2.95, tree.z + 6);
  g.step(tick, { hook: true });
  assert.equal(p.pin?.tree, tree);
  g.district.timber.set(tree, { dir: new V(1, 0, 0), omega: 2, angle: 0, version: -1 });
  g.step(tick, { hook: true });
  assert.equal(p.cable, "");
  assert.equal(p.pin, null);
});

test("an empty shot consumes no gas, emits no line and cannot acquire while held", () => {
  const g = setup(),
    { p } = g;
  p.pitch = 1.08;
  g.step(0.13, { hook: true });
  assert.equal(p.cable, "");
  assert.equal(p.gas, 100);
  assert.equal(p.guided, false);
  assert.deepEqual(p.roof, [null, null]);
  assert.equal(p.vel.length(), 0);
  aim(p, g.e.heart);
  g.step(0.11, { hook: true });
  assert.equal(p.cable, "");
  assert.ok(!g.events.some((k) => k.type === "grapple" || k.type === "roof"));
  g.step(tick);
  g.step(tick, { hook: true });
  assert.equal(p.cable, "titan");
  g.step(tick, { hook: true, dx: 2.7, dy: 0.8 });
  assert.equal(p.cable, "titan");
  g.step(tick);
  assert.equal(p.cable, "");
});
test("a close near miss can snap to a moving Titan, but shooting past its side hits scenery instead", () => {
  const g = setup(),
    { p } = g;
  aim(p, g.e.heart.clone().add(new V(2, 0, 0)));
  g.step(tick, { hook: true });
  assert.equal(p.cable, "titan");
  g.step(tick);
  const b = blocks.find((b) => b.tower && b.x === 54 && b.z === 90);
  aim(p, new V(b.x, 27, b.z));
  g.step(tick, { hook: true });
  assert.equal(p.cable, "roof");
  assert.equal(p.pin.building, b);
  const anchor = p.pin;
  aim(p, g.e.pivot);
  g.step(0.12, { hook: true });
  assert.equal(p.pin, anchor);
  assert.equal(p.guided, false);
  g.step(tick);
  assert.equal(p.pin, null);
});
test("distant selected Titans never reel Mikasa across the district, even with tracking on", () => {
  for (const free of [true, false]) {
    const g = setup(),
      { p } = g;
    p.free = free;
    enemy(g, 0, -72);
    aim(p, g.e.pivot);
    g.step(0.11, { hook: true });
    assert.equal(p.cable, "roof");
    assert.ok(p.pin.building);
    assert.ok(p.pin.distanceTo(p.pos) < 78);
    assert.ok(p.pin.y <= topAt(g.district.block(p.pin.building), p.pin.x, p.pin.z) + 0.001);
    assert.ok(!g.events.some((k) => k.type === "grapple"));
  }
});
test("a wall between the gear and a nearby Titan catches the shot first", () => {
  const g = setup(),
    { p } = g;
  place(g, 0, 0, 49);
  enemy(g, 35, 49);
  aim(p, g.e.heart);
  g.step(tick, { hook: true });
  assert.equal(p.cable, "roof");
  assert.ok(p.pin.building);
  assert.ok(p.pin.x < 18);
});
test("trees stop primary hooks in Elderwood, even with a selected Titan behind them", () => {
  const g = setup({ forest: true }),
    { p } = g;
  const tree = g.district.trunks.find((t) => Math.hypot(t.x, t.z) < 10);
  place(g, tree.x, 0, tree.z + tree.radius + 6);
  enemy(g, tree.x, tree.z - 15);
  aim(p, g.e.heart);
  g.step(tick, { hook: true });
  assert.equal(p.cable, "roof");
  assert.equal(p.pin.tree, tree);
  assert.ok(Math.abs(p.pin.z - tree.z - tree.radius) < 0.01);
  g.step(tick);
  p.grappleAssist = false;
  aim(p, g.e.heart);
  g.step(tick, { hook: true });
  assert.equal(p.pin?.tree, tree);
});
test("a cast at the upper city wall reaches its visible face instead of a remote enemy", () => {
  const g = setup(),
    { p } = g;
  place(g, 0, 32, -128);
  enemy(g, 0, 0);
  aim(p, new V(0, 42, -181));
  g.step(tick, { hook: true });
  assert.equal(p.cable, "roof");
  assert.ok(p.pin.wall);
  assert.ok(-p.pin.z > 170 && -p.pin.z <= 182);
  g.step(tick);
  p.grappleAssist = false;
  aim(p, new V(0, 42, -181));
  g.step(tick, { hook: true });
  assert.ok(p.pin?.wall);
});
test("a press held through a kill never jumps to a newly selected Titan", () => {
  const g = setup({ mode: "swarm" }),
    { p } = g;
  aim(p, g.e.pivot);
  g.step(tick, { hook: true });
  const first = g.e;
  assert.equal(p.cable, "titan");
  g.critical(true, 33);
  for (let i = 0; i < 85; i++) g.step(tick, { hook: true });
  assert.notEqual(g.e, first);
  assert.equal(p.cable, "");
  assert.equal(g.events.filter((k) => k.type === "grapple").length, 1);
});

// Regression: ISSUE-003 — holding E used to fire at ridge after ridge.
// Jump, press once in midair and leave it down through the landing.
for (const forest of [false, true]) {
  for (const keys of [{ right: true }, { left: true }, { left: true, right: true }]) {
    test(
      (forest ? "Elderwood" : "Vesper") +
        " • one launch and a real landing for held " +
        Object.keys(keys).join("+"),
      () => {
        for (const hz of [20, 60, 144]) {
          const g = setup({ forest }),
            { p } = g;
          g.step(0.3, { jump: true });
          assert.ok(!p.ground);
          let coastGas;
          let attached = false,
            landed = false,
            release = false,
            coast = 0;
          const slots = [new Set(), new Set()];
          for (let i = 0; i < 5 * hz; i++) {
            g.step(1 / hz, keys);
            for (const [j, anchor] of p.roof.entries()) if (anchor) slots[j].add(anchor);
            if (p.cable) {
              assert.ok(!release, "a held key must not fire again");
              attached = true;
            } else if (attached && !release) {
              release = true;
              coastGas = p.gas;
              coast = Math.hypot(p.vel.x, p.vel.z);
            }
            if (release && p.ground) landed = true;
          }
          assert.ok(attached && release && landed, "the swing ends and she comes down");
          assert.ok(coast > 3, "retain momentum when the line lets go");
          assert.deepEqual(
            slots.map((s) => s.size),
            [+!!keys.left, +!!keys.right],
          );
          assert.equal(p.cable, "");
          assert.ok(coastGas < 100);
          assert.equal(p.gas, coastGas);
        }
      },
    );
  }
}
test("releasing and pressing again can chain side swings without a forced landing", () => {
  const g = setup();
  g.step(0.3, { right: true });
  assert.equal(g.p.cable, "roof");
  g.step(0.09);
  assert.ok(!g.p.ground && g.p.vel.length() > 5);
  assert.equal(g.p.cable, "");
  g.step(0.15, { right: true });
  assert.equal(g.events.filter((k) => k.type === "roof").length, 2);
});
