import { test } from "node:test";
import assert from "node:assert/strict";
import { V } from "../../src/shared.mjs";
import { Run } from "../../src/simulation.mjs";
import { advanceGiant, giant, horizontal } from "../../src/characters/giant.mjs";
import { advanceFalls, startFall } from "../../src/animation/fall.mjs";
import { approachInput } from "../helpers/hunt-input.mjs";

function interruptedGrab(delay, side, zone, until) {
  const g = new Run({ mode: "swarm", intro: true });
  const previous = new Map();
  let peak = 0,
    frames = 0,
    ready = 0,
    age = 0,
    caught = false;
  for (let tick = 0; tick < 790 && !g.result; tick++) {
    let keys = {};
    if (g.falls.length) keys = { hook: true };
    else if (tick >= delay) {
      ready = g.p.ready ? ready + 1 : 0;
      keys = { ...approachInput(g, side), part: tick - delay < zone ? 1 : 0, strike: ready === 16 };
    }
    g.step(1 / 120, keys);
    g.take();
    const b = g.falls[0];
    if (!b || (previous.size && b.age === age)) continue;
    if (b.age > until) break;
    if (b.arms.some((a) => a.elbow.caught || a.wrist.caught)) caught = true;
    for (const { arm, fore, hand } of b.e.model.sides) {
      for (const bone of [arm, fore, hand]) {
        const q = previous.get(bone);
        if (q) peak = Math.max(peak, q.angleTo(bone.quaternion));
        previous.set(bone, bone.quaternion.clone());
      }
    }
    frames++;
    age = b.age;
  }
  return { frames, peak, caught };
}

test("a folded arm gives over several steps as a Swarm grab is interrupted", () => {
  const { frames, peak } = interruptedGrab(120, -1, 0, 0.085);
  assert.ok(frames >= 9);
  assert.ok(peak < 0.26, `A released arm snapped through ${(peak * 180) / Math.PI} degrees`);
});

test("a second Swarm Titan can catch a falling elbow without flinging it past extension", () => {
  const { frames, peak, caught } = interruptedGrab(480, 0, 1, 0.55);
  assert.ok(caught && frames > 60);
  assert.ok(peak < 0.25, `A caught arm snapped through ${(peak * 180) / Math.PI} degrees`);
});

function finishWithKick(rival, observe) {
  const g = new Run({ mode: "clash", start: 6, rival });
  const { you, e } = g;
  for (let tick = 0; tick < 2400 && !g.result; tick++) {
    const dash = e.wind === 1 && !e.resolved && e.smash > 0.22 && you.special > 0;
    const hook = !you.special && horizontal(you.pos, e.pos) < 17;
    g.step(1 / 120, { z: 1, hook, strike: tick % 48 === 0, dash });
    g.take();
    if (!e.fall) continue;
    observe(e.fall, e.model.sides);
    if (e.fall.age > 1.2) break;
  }
}

test("a planted hand stays braced through the first rebound in a Clash knockout", () => {
  let previous,
    peak = 0,
    contact = false;
  finishWithKick(1, (body, [{ hand }]) => {
    previous ??= hand.quaternion.clone();
    if (body.arms[0].palm.lastTouch === body.age) contact = true;
    if (contact) peak = Math.max(peak, previous.angleTo(hand.quaternion));
    previous.copy(hand.quaternion);
  });
  assert.ok(contact, "the left hand must take load");
  assert.ok(peak < 0.35, `A braced wrist spun through ${(peak * 180) / Math.PI} degrees`);
});

test("a knockout kick releases a pinned shoulder without launching the elbow", () => {
  let previous,
    frames = 0,
    peak = 0;
  finishWithKick(2, (body, [, { fore }]) => {
    if (body.age > 0.15) return;
    previous ??= fore.quaternion.clone();
    peak = Math.max(peak, previous.angleTo(fore.quaternion));
    previous.copy(fore.quaternion);
    frames++;
  });
  assert.ok(frames >= 17);
  assert.ok(peak < 0.34, `A pinned elbow spun through ${(peak * 180) / Math.PI} degrees`);
});

test("a forward knockout keeps the finish visible after the body comes to rest on bent limbs", () => {
  const g = new Run({ mode: "clash", start: 2, rival: 0 });
  const { you, e } = g;
  for (let i = 0; i < 900 && !g.result; i++) {
    g.step(1 / 30, {
      z: 1,
      x: 0.39 * Math.sin(i * 0.055),
      hook: !you.special && horizontal(you.pos, e.pos) < 17,
      strike: i % 12 === 0,
      dash: e.wind === 1 && !e.resolved && e.smash > 0.22 && you.special > 0,
    });
    g.take();
  }
  const body = g.falls[0];
  assert.ok(g.result && body?.landedAt, "show the load transfer before the results");
  assert.ok(body.still || body.age - body.landedAt >= 0.37);
});

test("a falling hand clips the near thigh, then the head hits the upper body and the supporting foot skids", () => {
  const g = new Run({ mode: "swarm" });
  const standing = giant(1, 4, 108),
    falling = giant(0, -8, 108);
  const hp = standing.hp;
  g.swarm.units = [standing];
  falling.hp = 0;
  startFall(g, falling, new V(17, 0, 0));
  const dt = 1 / 120,
    scuffs = [];
  let twist = 0;
  for (let i = 0; i < 285; i++) {
    g.time += dt;
    advanceFalls(g, dt);
    advanceGiant(standing, g.time, dt, g);
    for (const blow of standing.pose.blows || [])
      twist = Math.max(twist, Math.abs(blow.twist * blow.phase.ribs));
    for (const event of g.take()) if (event.type === "scuff" && event.data?.slide) scuffs.push(event);
  }
  assert.equal(standing.hp, hp);
  assert.ok(!standing.cuts?.length && !falling.cuts?.length);
  assert.equal(standing.bruises.length, 2);
  assert.equal(standing.bruises[0].bone, "thigh-1");
  assert.match(standing.bruises[1].bone, /^(arm-1|chest)$/);
  assert.deepEqual(
    falling.bruises.map((m) => m.bone),
    ["hand1", "head"],
  );
  assert.ok(twist > 0.4, "the ribs must turn away from the impact");
  assert.ok(scuffs.length && scuffs.length <= 2);
  assert.ok(scuffs.every((it) => it.point.y < 0.06 && it.data.drift.x > 1));
});

test("opposing falls share each contact on the two surfaces and stop marking at rest", () => {
  const g = new Run({ mode: "clash" });
  const a = startFall(g, giant(0, -7, 0), new V(12, 0, 0)),
    b = startFall(g, giant(1, 8, 0), new V(-14, 0, 0));
  for (let i = 0; i < 196; i++) {
    g.time += 1 / 60;
    advanceFalls(g, 1 / 60);
  }
  assert.equal(a.e.bruises[0].bone, "fore1");
  assert.equal(b.e.bruises[0].bone, "fore-1");
  const strikes = (e) => e.bruises.map(({ time, strength }) => [time, strength]);
  assert.deepEqual(strikes(a.e), strikes(b.e));
  assert.ok(a.e.bruises[0].strength > 0.4);
  assert.ok(a.e.bruises.at(-1).time < g.time - 1);
  for (let i = 1; i < a.e.bruises.length; i++) {
    assert.ok(a.e.bruises[i].time - a.e.bruises[i - 1].time > 0.5);
  }
});
