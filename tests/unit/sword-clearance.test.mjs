import { test } from "node:test";
import assert from "node:assert/strict";
import { replayScoutInput } from "../helpers/scout-input.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { scoutPose } from "../../src/animation/scout-pose.mjs";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { propPoint } from "../../src/animation/articulation.mjs";
import { groundHeight } from "../../src/animation/terrain.mjs";
import { V, pi } from "../../src/shared.mjs";

// Reproduce the approach with legal inputs for a single Scout. The
// street approach in 654 needs an ordinary strike before the final cut.
const inputs = new Map([
  [552, ["Levi", 2]],
  [275, ["Mikasa", 4]],
  [506, ["Mikasa", 4]],
  [654, ["Mikasa", 0]],
  [555, ["Mikasa", 4]],
  [366, ["Hange", 3]],
  [519, ["Armin", 1]],
]);

// Isolate limb motion from the controller carrying the scout across
// the eave. A velocity reversal can look like a pop even if neither
// step alone is unusually long, so check the second difference too.
function crossing(seed, tick, side, sample, powered = true) {
  const m = rig("rider");
  m.root.add(m.bones.hips);
  m.root.scale.setScalar(m.profile.height / 1.8);
  const b = m.sides.find((b) => b.s === side);
  let last;
  function frame(g, i) {
    if (i < tick - 12) return;
    const { p } = g;
    m.root.rotation.set(0, pi - p.yaw, 0);
    m.root.position.copy(p.pos);
    scoutPose(m, g.time, pilotMotion(p));
    const hand = b.hand.getWorldPosition(new V()).sub(p.pos);
    const tip = propPoint(b, new V()).sub(p.pos);
    const wall = p.flightState.facade;
    const velocity = last && hand.clone().sub(last.hand);
    if (i >= tick - 10)
      sample(g, i - tick, {
        hand: velocity.length(),
        reversal: velocity.distanceTo(last.velocity),
        tip: tip.distanceTo(last.tip),
        shoulder: b.arm.quaternion.angleTo(last.shoulder),
        wrist: b.hand.quaternion.angleTo(last.wrist),
        above: tip.y - groundHeight(p.flightState.footing, tip.x, tip.z),
        clearance: wall && tip.dot(wall.n) + p.pos.dot(wall.n) - wall.plane,
      });
    last = { hand, tip, velocity, shoulder: b.arm.quaternion.clone(), wrist: b.hand.quaternion.clone() };
  }
  const [scout, powerKey] = inputs.get(seed) ?? [];
  replayScoutInput(seed, powered, tick + 11, frame, scout, powerKey);
}

test("the trailing blade sweeps around the hip as a sprint becomes an aimed cut", () => {
  // Opposite hands, both roof axes and a level approach. These start
  // from live controls, including a change of target zone before the cut.
  for (const [seed, tick, side] of [
    [552, 551, 1],
    [275, 371, 1],
    [549, 296, -1],
    // A part change supersedes the queued special. Check both strokes
    // of the resulting alternating pair over the eave.
    [506, 635, -1],
    [506, 680, 1],
    [640, 43, -1],
    [654, 578, -1],
    [555, 335, -1],
    [394, 383, 1],
  ]) {
    crossing(seed, tick, side, ({ p }, dt, d) => {
      if (dt < -5 || dt > 6) return;
      if (!dt) {
        const a = p.flightState.action;
        assert.ok(a?.ground && a.zone && a.move === "strike");
        assert.equal(a.dir, -side);
      }
      const where = seed + "/" + (tick + dt);
      assert.ok(d.hand < 0.23 && d.reversal < 0.1, "hand snapped at " + where);
      assert.ok(d.shoulder < 0.35 && d.tip < 0.64, "trailing blade flipped at " + where);
      assert.ok(d.above > 0.02, "trailing blade struck the slope at " + where);
    });
  }
});

test("a free cut returning over an eave keeps the shoulder on one arc", () => {
  for (const [seed, tick, side] of [
    [506, 480, -1],
    [134, 285, 1],
  ]) {
    crossing(seed, tick, side, ({ p }, dt, d) => {
      if (!dt) {
        assert.equal(p.flightState.action?.move, "strike");
        assert.ok(p.flightState.bladeGuard > 0.5);
      }
      const where = seed + "/" + (tick + dt);
      assert.ok(d.hand < 0.18 && d.reversal < 0.14, "hand snapped at " + where);
      assert.ok(d.shoulder < 0.34 && d.tip < 0.42, "blade swept across the body at " + where);
    });
  }
});

test("the wrist releases smoothly as the scout springs away from a wall", () => {
  crossing(163, 637, 1, (_, dt, d) => {
    assert.ok(d.wrist < 0.3 && d.tip < 0.4, "blade flipped at " + (637 + dt));
  });
});

test("A street dive past a pitched roof releases the high side before the blades fall below the eave", () => {
  for (const [seed, tick, side] of [
    [729, 648, -1],
    [740, 463, -1],
    [267, 406, 1],
  ]) {
    crossing(seed, tick, side, ({ p }, dt, d) => {
      if (Math.abs(dt) > 4) return;
      assert.ok(
        d.tip < 0.32 && d.hand < 0.14 && d.reversal < 0.09,
        "sword snapped below roof at " + seed + "/" + (tick + dt),
      );
    });
  }
});

test("A repeated uphill cut keeps the elbow on one arc when the wrist passes the ridge", () => {
  for (const [seed, tick] of [
    [519, 451],
    [580, 236],
  ]) {
    crossing(
      seed,
      tick,
      1,
      (_, dt, d) => {
        if (Math.abs(dt) > 5) return;
        assert.ok(d.tip < 0.45 && d.reversal < 0.1, "shoulder reversed at " + seed + "/" + (tick + dt));
      },
      false,
    );
  }
});

test("a glancing cut clears the wall at speed, on landing and uphill", () => {
  for (const [seed, tick, side, powered] of [
    [366, 355, 1, true],
    [115, 218, -1, true],
    [122, 218, 1, false],
    [519, 446, 1, false],
  ]) {
    crossing(
      seed,
      tick,
      side,
      ({ p }, dt, d) => {
        const a = p.flightState.facade;
        if (!dt) assert.ok(a?.blend > 0.64);
        if (a?.blend > 0.64)
          assert.ok(d.clearance > 0.025, "point inside wall at " + seed + "/" + (tick + dt));
        if (seed === 519) assert.ok(d.tip < 0.42, "point reversed against the slope at " + (tick + dt));
        assert.ok(d.hand < 0.31 && d.wrist < 0.34, "grip snapped at " + seed + "/" + (tick + dt));
      },
      powered,
    );
  }
});
