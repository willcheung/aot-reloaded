import { test } from "node:test";
import assert from "node:assert/strict";
import { huntInput } from "../helpers/hunt-input.mjs";
import { Run } from "../../src/simulation.mjs";
import { giant, poseGiant, horizontal } from "../../src/characters/giant.mjs";
import { V, pi } from "../../src/shared.mjs";
import { launch, blocks, tether, surface, topAt, limit } from "../../src/world/ward.mjs";
import { hurt } from "../../src/game/scout.mjs";
import { cast, roster } from "../../src/characters/blueprints.mjs";
import { cameraRig } from "../../src/render/camera.mjs";
import { PerspectiveCamera, Scene, DirectionalLight } from "three";
import { suit } from "../../src/characters/costume.js";
import { study } from "../../src/ui/gallery.js";
import { creations, drawingForm, equip } from "../../src/game/forge.mjs";
import { startWind, cancel } from "../../src/game/rival.mjs";
import { rig as skeleton } from "../../src/animation/rig.mjs";
import { titanPose } from "../../src/animation/motion.mjs";
import { manifestations } from "../../src/render/hardening.js";
const tick = (g, n, keys = {}) => {
  for (let i = 0; i < n && !g.result; i++) g.step(1 / 60, keys);
};
const intact = (v) => assert.ok(v.toArray().every(Number.isFinite));
test("free look persists across targets and can be released during hit stop", () => {
  const g = new Run();
  g.step(1 / 60, { look: true, dy: 0.3 });
  g.e.hp = 1; // Last bar of the first encounter.
  g.critical(true, 32);
  tick(g, 160);
  assert.equal(g.e.id, "female");
  assert.equal(g.p.free, true);
  assert.ok(Math.abs(g.p.pitch - 0.3) < 1e-6);
  g.freeze = 0.1;
  g.step(1 / 60, { look: true });
  assert.equal(g.p.free, false);
});
const stats = new Map();
function flight(start, night, fps = 60) {
  let tag = [start, night, fps].join();
  if (stats.has(tag)) return stats.get(tag);
  const game = new Run({ start, night });
  let totals = new Set();
  for (let i = 0; !game.result && i < fps * 180; i++) {
    const p = game.p;
    const gas = p.gas;
    game.step(1 / fps, huntInput(game));
    assert.ok(p.gas <= gas, "Hunt tank increased during an encounter or spawn");
    const events = game.take();
    for (let ev of events) totals.add(ev.type);
    if (i % 8 === 0) {
      intact(p.pos);
      intact(game.e.nape);
      assert.ok(p.gas >= 0 && p.gas <= 100);
      assert.ok(p.pos.y >= -0.01 && p.pos.y <= 68);
      assert.ok(Math.hypot(p.pos.x, p.pos.z) < limit + 1.1);
    }
  }
  const v = { game, totals };
  stats.set(tag, v);
  return v;
}
test("roofs, towers and terrace have matching collision heights", () => {
  assert.equal(surface(launch.x, launch.z), launch.y);
  for (let b of blocks) {
    assert.ok(surface(b.x, b.z) >= topAt(b, b.x, b.z) - 1e-8);
    assert.equal(topAt(b, b.x, b.z), b.h + b.rise);
  }
  assert.equal(surface(0, 0), 0);
});
test("left and right roof hooks choose different real rooftops", () => {
  let a = tether(launch, 0, 0, -1),
    b = tether(launch, 0, 0, 1);
  assert.ok(a.x < 0 && b.x > 0);
  for (let pt of [a, b]) {
    assert.ok(pt.z < launch.z);
    assert.ok(Math.abs(surface(pt.x, pt.z) + 0.14 - pt.y) < 0.001);
  }
  for (let k of ["left", "right"]) {
    let g = new Run();
    tick(g, 33, { [k]: true });
    assert.equal(g.p.cable, "roof");
    assert.ok(g.p.pos.y > launch.y);
    assert.ok(g.p.pos.x * (k === "left" ? -1 : 1) > 1);
    let gas = g.p.gas;
    g.step(1 / 60);
    assert.equal(g.p.cable, "");
    assert.ok(g.p.vel.length() > 8 && g.p.gas === gas);
  }
});
test("walking, jumping, landing and free look", () => {
  let g = new Run();
  tick(g, 21, { z: 1 });
  assert.ok(g.p.pos.z < launch.z - 1);
  let h = new Run();
  h.step(1 / 60, { jump: true, look: true, dx: 0.4, dy: 0.5 });
  tick(h, 18);
  assert.ok(h.p.pos.y > launch.y + 0.8);
  assert.ok(h.p.free && h.p.pitch > 0.4);
  tick(h, 99);
  assert.ok(h.p.ground);
  h.step(1 / 60, { look: true });
  assert.equal(h.p.free, false);
});
test("all seven neck markers follow the articulated neck in a wind-up", () => {
  assert.equal(new Set(roster.map((e) => cast[e.id].face)).size, 7);
  for (let i = 0; i < roster.length; i++) {
    let a = giant(i, 0, 0);
    let rest = a.nape.clone();
    a.wind = 1;
    a.turn = 0.44;
    a.aim = 0.43;
    poseGiant(a, 1.2);
    intact(a.nape);
    intact(a.pins[0]);
    intact(a.pins[1]);
    assert.ok(a.nape.distanceTo(rest) > 0.04, a.id);
    assert.ok(a.pins[0].distanceTo(a.pins[1]) > 0.44);
    // A crouching Titan can duck below its own neck. Its face remains in front.
    assert.ok(a.face.z > a.nape.z);
    assert.ok(a.nape.distanceTo(a.heart) < a.h * 0.31);
  }
});
test("a swing outside the window misses and a contact completes before damage", () => {
  let g = new Run();
  g.e.hp = 1;
  g.step(1 / 60, { strike: true });
  assert.ok(g.p.swing > 0);
  assert.equal(g.e.hp, 1);
  for (let i = 0; !g.p.ready && i < 240; i++) g.step(1 / 60, { hook: true });
  assert.ok(g.p.ready);
  g.step(1 / 60, { hook: true, strike: true });
  assert.equal(g.e.hp, 1);
  assert.ok(g.p.pass);
  tick(g, 11, { hook: true });
  assert.equal(g.e.hp, 0);
  assert.equal(g.defeated, 1);
  assert.ok(g.p.pos.distanceTo(g.e.nape) < 2.15);
  assert.ok(g.score > 0 && g.next > 0);
  tick(g, 150, { hook: true });
  assert.equal(g.e.id, "female");
});
test("gas exhaustion disconnects the cable and a new press stays dry", () => {
  let g = new Run();
  g.p.gas = 0.01;
  g.step(1 / 60, { hook: true });
  assert.equal(g.p.gas, 0);
  assert.equal(g.p.cable, "");
  tick(g, 90);
  assert.equal(g.p.gas, 0);
  g.step(1 / 60, { hook: true });
  assert.equal(g.p.cable, "");
  assert.equal(g.take().filter((e) => e.type === "empty").length, 1);
});
test("a dodge rejects an impact for a limited time and has a cooldown", () => {
  let g = new Run();
  g.step(1 / 60, { dash: true, x: 1 });
  assert.ok(g.p.cd > 0);
  assert.equal(hurt(g, 27, new V(9, 0, 0)), false);
  tick(g, 25);
  assert.ok(hurt(g, 27, new V(9, 0, 0)));
  assert.equal(g.p.health, 73);
  g.step(1 / 60, { dash: true });
  assert.equal(g.p.dash, 0);
});
test("inclined rooftop departure works even at high frame rates", () => {
  for (let fps of [15, 20, 24, 30, 60, 90, 120, 144, 180, 240, 300]) {
    let { game } = flight(0, false, fps);
    assert.equal(game.result, "won", fps + " Hz at " + game.e.id);
    assert.equal(game.hits, 29);
  }
});
test("every starting Titan can complete a daylight and timed nightfall hunt", () => {
  for (let i = 0; i < roster.length; i++)
    for (let night of [false, true]) {
      let { game, totals } = flight(i, night);
      assert.equal(game.result, "won", game.e.id + " " + i + " " + night);
      assert.equal(game.defeated, 7);
      assert.equal(game.hits, night ? 36 : 29);
      if (night) assert.ok(game.remaining > 0);
      for (let name of ["spawn", "grapple", "warn", "slash", "break", "won"]) assert.ok(totals.has(name));
    }
});
test("a retreating player is still pursued around the launch terrace", () => {
  for (let i = 0; i < roster.length; i++) {
    let g = new Run({ start: i });
    tick(g, 6000);
    assert.equal(g.result, "lost", g.e.id);
    assert.equal(g.p.health, 0);
  }
});
test("ending a run by timeout freezes score and position", () => {
  let g = new Run({ night: true });
  g.remaining = 0.01;
  tick(g, 3, { hook: true });
  assert.equal(g.result, "timeout");
  let pos = g.p.pos.clone(),
    t = g.time;
  tick(g, 96, { strike: true });
  assert.equal(g.time, t);
  assert.deepEqual(g.p.pos, pos);
});
test("both flanks enter a strike window, with visible targets in the camera", () => {
  for (let x of [-1, 1])
    for (let start = 0; start < roster.length; start++) {
      const g = new Run({ start });
      let cam = new PerspectiveCamera(60, 16 / 9, 0.065, 800),
        rig = cameraRig(cam);
      for (let i = 0; !g.p.ready && i < 720; i++) {
        g.step(1 / 60, { hook: true, x });
        rig.update(g);
        intact(cam.position);
      }
      assert.ok(g.p.ready, g.e.id + " " + x);
      let v = g.e.nape.clone().project(cam);
      assert.ok(Math.abs(v.x) < 0.91 && Math.abs(v.y) < 0.93 && v.z < 1, g.e.id + " " + v.toArray());
    }
});
test("all 42 daytime matchups can win with a responsive punch and skill sequence", () => {
  for (let start = 0; start < roster.length; start++)
    for (let rival = 0; rival < roster.length; rival++) {
      if (start === rival) continue;
      let g = new Run({ mode: "clash", start, rival });
      for (let i = 0; !g.result && i < 2400; i++) {
        const u = g.you,
          b = g.e,
          range = horizontal(u.pos, b.pos);
        const dodge = b.wind === 1 && !b.resolved && b.smash > 0.22 && u.special > 0;
        g.step(1 / 60, { z: 1, hook: u.special === 0 && range < 17, strike: i % 24 === 0, dash: dodge });
        if (i % 8 === 0) {
          intact(g.you.pos);
          intact(g.e.pos);
          assert.ok(g.you.stamina >= 0 && g.you.stamina <= 100);
        }
      }
      assert.equal(g.result, "won", g.you.id + " vs " + g.e.id);
      assert.ok(g.hits > 0 && g.e.hp === 0);
    }
});
test("night clashes can be won and lost, and guarding mitigates hits", () => {
  const play = (keys) => {
    let g = new Run({ mode: "clash", night: true, start: 3, rival: 0 });
    for (let i = 0; i < 3000 && !g.result; i++) {
      g.step(1 / 60, keys(i));
      if (i === 359) g.atSix = g.you.hp;
    }
    return g;
  };
  const idle = play(() => ({})),
    guard = play(() => ({ jump: true })),
    active = play((i) => ({ z: 1, hook: true, strike: i % 24 === 0 }));
  assert.equal(idle.result, "lost");
  assert.equal(active.result, "won");
  assert.ok(guard.atSix > idle.atSix);
});
test("the boulder, crystal and steam skills produce distinct events", () => {
  for (let [index, event] of [
    [5, "throw"],
    [4, "ice"],
    [6, "steam"],
  ]) {
    const g = new Run({ start: index, mode: "clash", rival: 1 });
    tick(g, 150, { hook: true });
    let effects = g.take().map((e) => e.type);
    assert.ok(effects.includes(event), event);
    if (index === 5) assert.ok(effects.includes("rock"));
  }
});
test("a held line carries the scout above the next street and a released one permits a dive", () => {
  let heights = [];
  for (let keep of [true, false]) {
    let g = new Run();
    while (!g.p.ready && g.time < 10) g.step(1 / 60, { hook: true });
    g.step(1 / 60, { hook: true, strike: true });
    tick(g, 129, { hook: keep });
    heights.push(g.p.pos.y);
  }
  assert.ok(heights[0] > 16);
  assert.ok(heights[0] > heights[1] + 3);
});
test("transformation does not consume duel time, has one burst and accepts early movement", () => {
  let g = new Run({ mode: "clash", intro: true });
  tick(g, 75);
  assert.ok(g.arrival > 0 && g.elapsed === 0);
  assert.equal(g.take().filter((ev) => ev.type === "shift").length, 1);
  tick(g, 60);
  assert.ok(g.arrival < 0 && g.elapsed > 0.04);
  let fast = new Run({ mode: "clash", intro: true });
  fast.step(1 / 60, { z: 1 });
  assert.ok(fast.arrival < 0 && fast.you.vel.length() > 0);
  assert.ok(fast.take().every((ev) => ev.type !== "shift"));
});

function forgeTrial(index, draw, options = {}) {
  const g = new Run({ mode: "clash", start: 4, rival: 3 });
  if (draw) assert.ok(equip(g.you, 4, drawingForm(draw)));
  g.e.timeout = 150;
  g.e.pos.z = options.far ? -15 : 3;
  g.you.pos.z = 14;
  poseGiant(g.e, 0);
  g.step(1 / 60, { heavy: true, recipe: index });
  const item = g.you.casting;
  if (options.switch) g.step(1 / 60, { recipe: 3 });
  if (options.evade) g.e.invuln = 4;
  if (options.miss) {
    // The first half of the tell tracks motion. Leave after the circle locks.
    for (let i = 0; i < 80 && g.you.wind < 0.61; i++) g.step(1 / 60);
    g.e.pos.z = -45;
  }
  let ice;
  for (let i = 0; i < 130 && !ice; i++) {
    g.step(1 / 60);
    ice = g.take().find((e) => e.type === "ice");
  }
  assert.ok(ice, "creation did not materialize");
  assert.equal(ice.data.form, item);
  assert.ok(g.you.special > 0);
  return { g, ice };
}

test("War Hammer locks the cast, charges once and keeps the next selection", () => {
  const { g, ice } = forgeTrial(0, null, { switch: true });
  assert.equal(ice.data.form.type, "spire");
  assert.equal(g.you.equipped.type, "rain");
  assert.ok(g.e.loft > 0);
  assert.equal(g.swings, 1);
  tick(g, 22);
  assert.ok(g.e.pos.y > 4, "spire should launch");
  tick(g, 80);
  assert.equal(g.e.pos.y, 0);
  assert.equal(g.take().filter((e) => e.type === "ice").length, 0);
});
test("a briar pins, a rampart guards and repels, starfall covers an area", () => {
  const bind = forgeTrial(1).g,
    wall = forgeTrial(2).g,
    rain = forgeTrial(3).g;
  assert.ok(bind.e.stun >= 1.2);
  assert.equal(bind.e.knock.length(), 0);
  assert.ok(wall.you.ward > 2);
  assert.ok(wall.e.knock.length() > 58);
  assert.ok(rain.e.hp < bind.e.hp);
  const away = forgeTrial(2, null, { far: true }).g;
  assert.equal(away.e.hp, 100);
  assert.ok(away.you.ward > 2);
  tick(away, 160);
  assert.equal(away.you.ward, 0);
});
test("a dodged or out-of-range creation never applies launch or snare", () => {
  for (let i = 0; i < 4; i++) {
    for (let options of [{ evade: true }, { miss: true }]) {
      const { g } = forgeTrial(i, null, options);
      assert.equal(g.e.hp, 100);
      assert.ok(!g.e.loft && !g.e.stun);
    }
  }
});
test("a custom drawing keeps its strokes, respects aspect and determines the effect", () => {
  const shapes = [
    [
      "lift",
      [
        [
          [0.4, 0],
          [0.41, 0.87],
        ],
      ],
    ],
    [
      "push",
      [
        [
          [0, 0.22],
          [0.44, 0.23],
          [0.8, 0.22],
        ],
      ],
    ],
    [
      "pin",
      [
        [
          [0.1, 0.1],
          [0.49, 0.6],
        ],
        [
          [0.1, 0.6],
          [0.49, 0.1],
        ],
      ],
    ],
  ];
  for (const [effect, points] of shapes) {
    const { g, ice } = forgeTrial(4, points);
    assert.equal(ice.data.form.style, effect);
    assert.deepEqual(ice.data.form.strokes, points);
    assert.ok(g.e.hp < 100);
    if (effect === "lift") assert.ok(g.e.loft > 0);
    if (effect === "push") assert.ok(g.e.knock.length() > 55);
    if (effect === "pin") assert.ok(g.e.stun > 1.2);
  }
});
test("bad or oversize drawing saves are contained and cannot replace other skills", () => {
  for (const input of [
    false,
    {},
    null,
    [],
    [
      [
        [0.2, 0.3],
        [0.2, 0.3],
      ],
    ],
    [
      [
        [NaN, Infinity],
        [1, 2],
      ],
    ],
  ])
    assert.equal(drawingForm(input), null);
  const large = Array.from({ length: 63 }, (_, i) =>
    Array.from({ length: 1100 }, (_, j) => [j % 2 ? 1.79 : -3.4, i * 0.01]),
  );
  const data = drawingForm(large);
  assert.ok(data.strokes.flat().length <= 540);
  assert.ok(data.strokes.flat(2).every((n) => n >= 0 && n <= 1));
  const g = new Run({ mode: "clash", start: 4, rival: 0 });
  assert.equal(equip(g.e, 4, data), false);
  assert.equal(equip(g.you, 4, null), false);
  assert.ok(equip(g.you, 4, data));
  g.step(0.067, { cycle: 1 });
  assert.equal(g.you.recipe, 0);
  g.step(0.067, { cycle: -1 });
  assert.equal(g.you.recipe, 4);
});
test("the enemy uses different creations and announces the chosen form in both modes", () => {
  for (const mode of ["hunt", "clash"]) {
    const g = new Run({ mode, start: mode === "hunt" ? 4 : 0, rival: 4 });
    const e = g.e,
      target = e.pos.clone().add(new V(4, 8, 4)),
      seen = new Set();
    for (let j = 0; j < 4; j++) {
      startWind(g, e, target, e.delay);
      assert.equal(e.move, e.casting.name);
      seen.add(e.casting.type);
      cancel(e, 0);
    }
    assert.deepEqual(seen, new Set(creations.map((c) => c.type)));
  }
});
test("the mouth opens on a pounce and the four claws settle at ground height", () => {
  const jaw = skeleton("jaw");
  jaw.root.add(jaw.bones.hips);
  titanPose(jaw, 1, { wind: 0.77 });
  for (let limb of jaw.sides) {
    // Check the actual contact pads. The ankle lifts as Jaw shifts
    // toward the forelimbs, but the ball of the foot stays planted.
    const palm = limb.hand.localToWorld(new V(0, -110, 133).multiplyScalar(jaw.scale));
    const pad = limb.toes.localToWorld(new V(0, -23, 72).multiplyScalar(jaw.scale));
    assert.ok(Math.abs(palm.y) < 1e-5);
    assert.ok(Math.abs(pad.y) < 1e-5);
  }
  const old = jaw.bones.mandible.rotation.x;
  titanPose(jaw, 1, { smash: 0.5, wind: 1 });
  assert.ok(jaw.bones.mandible.rotation.x > old + 0.24);
});
test("Jaw reaches the torso of each rival and returns to the ground", () => {
  for (let rival = 0; rival < roster.length; rival++) {
    if (rival === 2) continue;
    const g = new Run({ start: 2, rival, mode: "clash" });
    let caught = false;
    for (let i = 0; i < 90; i++) {
      g.step(1 / 30, { z: i < 62 ? 1 : 0, heavy: i === 28 });
      if (!caught && g.you.resolved) {
        caught = true;
        assert.ok(g.you.palm.y > g.e.h * 0.456, g.e.id + " target too high");
        assert.ok(g.you.palm.y < g.e.h * 0.942, g.e.id + " target too low");
      }
    }
    assert.ok(caught && g.hits === 1);
    assert.equal(g.you.pos.y, 0);
  }
});
test("Female Titan chambers the knee and kicks above her chest at extension", () => {
  const m = skeleton("female");
  m.root.add(m.bones.hips);
  titanPose(m, 1, { wind: 1 });
  const knee = m.sides[1].shin.getWorldPosition(new V());
  assert.ok(knee.y > 0.87);
  titanPose(m, 1, { wind: 1, smash: 0.39 });
  const ankle = m.sides[1].foot.getWorldPosition(new V());
  const chest = m.bones.chest.getWorldPosition(new V());
  assert.ok(ankle.y > chest.y + 0.11);
});

test("Beast leads a moving rival and the landing point stays locked after release", () => {
  for (let rival = 0; rival < roster.length; rival++) {
    if (rival === 5) continue;
    const g = new Run({ start: 5, rival, mode: "clash" });
    let aim = null,
      catcher = null;
    for (let j = 0; j < 85; j++) {
      g.step(1 / 30, { z: j < 4 ? 1 : 0, heavy: j === 4 });
      // Colossal can already meet the stone at release, before the next render.
      if (!aim && g.you.wind >= 0.55) aim = g.you.target.clone();
      if (g.stones.length) assert.deepEqual(g.stones[0].to, aim);
      if (g.take().some((e) => e.type === "rock")) catcher = g.e.pos.clone();
    }
    assert.ok(aim && catcher);
    assert.ok(horizontal(catcher, aim) < 10.5);
    // War moves clear of this locked trajectory despite finishing near the mark.
    assert.equal(g.hits, g.e.id === "war" ? 0 : 1, g.e.id);
  }
});
test("standing Titans plant heel and toes through forward, reverse and lateral steps", () => {
  for (const { id } of roster) {
    if (id === "jaw") continue;
    const rig = skeleton(id);
    rig.root.add(rig.bones.hips);
    for (const [stepX, stepZ] of [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ]) {
      for (let frame = 0; frame < 64; frame++) {
        const phase = (frame * pi) / 32;
        titanPose(rig, 0, { phase, walk: 1, stepX, stepZ });
        for (const { s, foot } of rig.sides) {
          if (Math.cos(phase) * s > 0) continue;
          for (const z of [-0.05, 0.19]) {
            const sole = foot.localToWorld(new V(0, -foot.userData.ref.y, z));
            assert.ok(Math.abs(sole.y) < 0.004, id + " planted foot lost contact");
          }
        }
      }
    }
  }
});
test("the support leg remains level throughout the Female Titan kick", () => {
  const m = skeleton("female");
  m.root.add(m.bones.hips);
  const foot = m.sides[0].foot;
  for (let t = 0; t < 90; t++) {
    titanPose(m, t / 60, { wind: Math.min(1, t / 30), smash: Math.max(0, (t - 30) / 60) });
    const sole = foot.localToWorld(new V(0, -foot.userData.ref.y, 0.2));
    assert.ok(Math.abs(sole.y) < 0.004, "kick lifted planted leg at frame " + t);
  }
});
test("a punch or skill press during the impact pause survives until play resumes", () => {
  for (const key of ["strike", "heavy"]) {
    const g = new Run({ mode: "clash", start: 4, rival: 3 });
    g.freeze = 0.07;
    g.step(1 / 60, { [key]: true });
    assert.equal(g.swings, 0);
    tick(g, 6);
    assert.equal(g.swings, 1);
    if (key === "strike") assert.ok(g.you.light > 0);
    else assert.equal(g.you.casting.name, "Spire");
  }
});
test("the Forge renders closed facets, leaves open strokes free and releases old meshes", () => {
  const scene = new Scene(),
    magic = manifestations(scene);
  for (let [closed, path] of [
    [
      true,
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
      ],
    ],
    [
      false,
      [
        [0, 0.2],
        [0.5, 0.8],
        [1, 0.25],
      ],
    ],
  ]) {
    const form = drawingForm([path]);
    magic.event({ point: new V(), data: { form, height: 18, yaw: 0.31 } }, 0);
    assert.equal(scene.children.length, 1);
    const root = scene.children[0];
    assert.equal(root.children.length, closed ? 1 : 0);
    assert.ok(root.castShadow && root.customDepthMaterial);
    let count = 0;
    for (const part of [root, ...root.children]) {
      assert.ok(part.geometry.attributes.position.array.every(Number.isFinite));
      for (let asset of [part.material, part.geometry]) asset.addEventListener("dispose", () => count++);
    }
    magic.draw(0.58);
    if (closed) assert.ok(root.children[0].material.opacity > 0);
    magic.draw(2);
    assert.equal(count, closed ? 4 : 2);
    assert.equal(scene.children.length, 0);
  }
});
test("War Hammer fits in Inspect throughout a full orbit in portrait and landscape", () => {
  const m = skeleton("war");
  m.root.add(m.bones.hips);
  m.root.scale.setScalar(cast.war.height / 1.8);
  suit(m);
  const key = new DirectionalLight(),
    object = m.relic.children[0];
  const positions = object.geometry.attributes.position;
  // Check the extreme points of the fluted ends at rest and throughout a cast.
  const outline = [];
  for (let i = 0; i < 32; i++) {
    const axis = new V(Math.sin((i * pi) / 16), i % 2 ? 1 : -1, Math.cos((i * pi) / 16));
    let best = -Infinity,
      extreme = new V(),
      pt = new V();
    for (let j = 0; j < positions.count; j++) {
      pt.fromBufferAttribute(positions, j);
      const d = pt.dot(axis);
      if (d > best) {
        best = d;
        extreme.copy(pt);
      }
    }
    outline.push(extreme);
  }
  const v = new V();
  for (const aspect of [360 / 844, 390 / 844, 3 / 4, 1, 16 / 9, 844 / 390]) {
    const cam = new PerspectiveCamera(55, aspect, 0.065, 800);
    for (const mode of [0, 2])
      for (let sample = 0; sample < 52; sample++)
        for (let i = 0; i < 24; i++) {
          const yaw = (mode === 2 ? 0.858 : 0.323) + (i * pi) / 12;
          study(m, cam, key, {
            yaw,
            clock: (sample * 3.65) / 52,
            mode,
            form: mode === 2,
            face: 0,
            pitch: 0.032,
            zoom: 1,
          });
          object.updateWorldMatrix(true, false);
          for (const p of outline) {
            v.copy(p).applyMatrix4(object.matrixWorld).project(cam);
            assert.ok(
              Math.abs(v.x) < 0.984 && Math.abs(v.y) < 0.965,
              "Inspect clipped at " + [aspect, mode, sample, i, v.x, v.y],
            );
          }
        }
  }
});
