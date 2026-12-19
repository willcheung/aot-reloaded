import { test } from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { V } from "../../src/shared.mjs";
import { pawFloor } from "../../src/characters/claw-shape.mjs";
import { ballDistance } from "../../src/characters/foot-shape.mjs";
import { receiveBlow } from "../../src/animation/duel-impact.mjs";
import { advanceGiant, cancel } from "../../src/characters/giant.mjs";
import { act, startWind } from "../../src/game/rival.mjs";
import { equip } from "../../src/game/forge.mjs";

const dt = 1 / 120;

// Measure contact at the rendered heel and ball, or at the claw tips.
function clearance({ model: m, low }) {
  return m.sides.map((s) => {
    if (low) return pawFloor(m, s, false);
    const a = s.foot.matrixWorld.elements;
    return a[13] - s.foot.userData.ref.y * a[5] + Math.min(0, ballDistance(m) * a[9]);
  });
}

test("The live roundhouse sends Armored backwards through two supported steps", () => {
  const g = new Run({ mode: "clash", start: 1, rival: 3 });
  const b = g.e,
    plants = [],
    peaks = [0, 0];
  let origin;
  for (let frame = 0; frame <= 156; frame++) {
    g.step(1 / 60, { z: frame < 110 ? 1 : 0, heavy: frame === 60 });
    for (const event of g.take()) {
      if (event.type !== "hit") continue;
      assert.equal(frame, 129);
      origin = b.pos.clone();
    }
    if (frame < 137) continue;
    const floor = clearance(b);
    assert.ok(Math.abs(Math.min(...floor)) < 0.04, "unsupported at " + frame);
    const support = frame <= 143 ? 0 : frame >= 146 && frame <= 153 ? 1 : -1;
    if (support < 0) continue;
    const heel = b.model.sides[support].foot.getWorldPosition(new V());
    plants[support] ??= heel;
    assert.ok(heel.distanceTo(plants[support]) < 0.08, "sliding at " + frame);
    peaks[support] = Math.max(peaks[support], floor[1 - support]);
  }
  assert.ok(origin && b.pos.distanceTo(origin) > 6.85);
  assert.ok(Math.min(...peaks) > 0.65);
});

function ready(start) {
  const g = new Run({ mode: "clash", start, rival: start === 3 ? 0 : 3 });
  g.e.timeout = 6;
  for (let i = 0; i < 18; i++) g.step(dt);
  return g;
}

function shove(g, angle = 0, speed = 44) {
  const a = g.you;
  a.knock.set(Math.sin(angle) * speed, 0, Math.cos(angle) * speed);
  a.vel.set(0, 0, 0);
  receiveBlow(a, g.e, a.heart, true, false);
  cancel(a, 0.36);
  a.hit = 0.6;
  const bones = a.model.sides.flatMap((s) => [
    s.thigh,
    s.shin,
    s.foot,
    ...(a.low ? [s.arm, s.fore, s.hand] : []),
  ]);
  const previous = bones.map((b) => b.quaternion.clone());
  return () => {
    g.step(dt);
    for (const [i, bone] of bones.entries()) {
      assert.ok(bone.quaternion.angleTo(previous[i]) < 0.42, a.id + " snapped " + bone.name);
      previous[i].copy(bone.quaternion);
    }
    return clearance(a);
  };
}

test("Every weight class plants under a heavy hit without changing knockback or drifting into recovery", () => {
  for (let start = 0; start < 7; start++) {
    const g = ready(start),
      a = g.you,
      origin = a.pos.clone(),
      peaks = [0, 0];
    const advance = shove(g);
    const decay = Math.exp(-4.7 * dt);
    for (let i = 1; i <= 140; i++) {
      const floor = advance();
      const distance = (44 * dt * (1 - decay ** i)) / (1 - decay);
      assert.ok(Math.abs(a.pos.z - origin.z - distance) < 1e-6, a.id);
      assert.equal(a.pos.y, 0);
      assert.equal(a.pos.x, origin.x);
      if (i > 46) continue;
      assert.ok(Math.abs(Math.min(...floor)) < 0.055, a.id + " lost support at " + i);
      for (const k of [0, 1]) {
        peaks[k] = Math.max(peaks[k], floor[k]);
        if (a.low && floor[k] > 0.2) {
          // The front paw opposite the airborne rear foot travels with it.
          assert.ok(pawFloor(a.model, a.model.sides[1 - k], true) > 0.18);
          assert.ok(Math.abs(pawFloor(a.model, a.model.sides[k], true)) < 0.04);
        }
      }
    }
    assert.ok(Math.min(...peaks) > 0.45, a.id + " slid through impact");
    assert.equal(a.pose.blows, null);
  }
});

test("Interrupting a high kick unwinds the raised leg before moving the support foot", () => {
  const g = ready(1),
    a = g.you;
  startWind(g, a, g.e.heart, 0.66);
  for (let i = 0; i < 280 && a.wind + a.smash < 1.37; i++) {
    act(g, a, dt, () => {}, true);
    advanceGiant(a, 1 + i * dt, dt, g);
  }
  assert.ok(Math.max(...clearance(a)) > 0.55 * a.h);
  const advance = shove(g, -1.35, 46);
  for (let i = 0; i < 65; i++) {
    const floor = advance();
    assert.ok(Math.abs(Math.min(...floor)) < 0.045, "gap at " + i);
  }
  for (let i = 65; i < 120; i++) advance();
  assert.ok(Math.max(...clearance(a)) < 0.045);
});

test("War Hammer's launch and bind leave the legs to the special, while a rampart causes a catch", () => {
  for (const recipe of [0, 1, 2]) {
    const g = new Run({ mode: "clash", start: 4, rival: 0 });
    g.e.timeout = 4;
    g.e.pos.z = 0;
    equip(g.you, recipe);
    for (let i = 0; i < 200 && !g.hits; i++) g.step(dt, { heavy: i === 0 });
    assert.equal(g.hits, 1);
    assert.equal(!!g.e.pose.blows.at(-1).stagger, recipe === 2);
    if (recipe === 0) assert.ok(g.e.loft > 0);
    if (recipe === 1) assert.equal(g.e.knock.length(), 0);
    if (recipe === 2) assert.ok(g.e.knock.length() > 70);
  }
});

test("A rampart catching Jaw mid-stride preserves the airborne pair through hit stop", () => {
  const g = new Run({ mode: "clash", start: 4, rival: 2 });
  const b = g.e;
  b.timeout = 4;
  b.pos.z = 0;
  equip(g.you, 2);
  const heights = () =>
    b.model.sides.flatMap((s) => [pawFloor(b.model, s, true), pawFloor(b.model, s, false)]);
  let previous;
  for (let i = 0; i < 160 && !g.hits; i++) {
    previous = heights();
    g.step(dt, { heavy: i === 0 });
  }
  assert.equal(g.hits, 1);
  assert.equal(previous.filter((h) => h > 0.45).length, 2);
  for (const [i, h] of heights().entries()) assert.ok(Math.abs(previous[i] - h) < 0.1);
});

test("Guards, light taps and airborne reactions keep their existing footwork", () => {
  const g = ready(2),
    a = g.you;
  a.knock.set(0, 0, 44);
  for (const [heavy, blocked, height] of [
    [true, true, 0],
    [false, false, 0],
    [true, false, 2],
  ]) {
    a.pos.y = height;
    receiveBlow(a, g.e, a.heart, heavy, blocked);
    assert.ok(!a.pose.blows.at(-1).stagger);
  }
});

test("A follow-up tap fades the previous step without snapping the ankle", () => {
  const g = ready(0),
    a = g.you,
    advance = shove(g);
  for (let i = 0; i < 25; i++) advance();
  a.knock.z += 17;
  receiveBlow(a, g.e, a.heart, false, false);
  cancel(a, 0.2);
  a.hit = 0.37;
  for (let i = 0; i < 35; i++) advance();
  assert.equal(a.pose.blows.length, 1);
  assert.equal(a.pose.blows[0].heavy, false);
});
