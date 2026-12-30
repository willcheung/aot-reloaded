import { test } from "node:test";
import assert from "node:assert/strict";
import { roofs } from "../../src/world/ward.mjs";
import { Run } from "../../src/simulation.mjs";
import { V, pi } from "../../src/shared.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { suit } from "../../src/characters/costume.js";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { scoutPose } from "../../src/animation/scout-pose.mjs";
import { sole, solePoint } from "../../src/animation/scout-sole.mjs";

const dt = 1 / 120;

function observer() {
  const m = suit(rig("rider", 0, true));
  m.root.add(m.bones.hips);
  m.root.scale.setScalar(m.profile.height / 1.8);
  const at = new V();
  return ({ p, time }, cap) => {
    m.root.position.copy(p.pos);
    m.root.rotation.set(0, pi - p.yaw, 0);
    scoutPose(m, time, pilotMotion(p));
    // Use the visible pots, not the wide box that stops the capsule.
    const alongX = cap.owner.axis === "x";
    const footprints = m.sides.map(({ foot, toeFlex }) => {
      let load = 0;
      for (const sample of sole) {
        foot.localToWorld(solePoint(at, sample, toeFlex));
        const x = at.x - cap.x,
          z = at.z - cap.z;
        const long = alongX ? x : z,
          across = alongX ? z : x;
        const r = Math.hypot(Math.abs(long) - 0.23, across);
        if (r < 0.21 && Math.abs(at.y - cap.h) < 0.04) load++;
      }
      return load;
    });
    return { footprints, height: m.bones.hips.getWorldPosition(at).y - p.pos.y };
  };
}

function overCap(axis, yaw) {
  const { chimney } = [...roofs.values()].find(
    ({ chimney: b }) =>
      Math.abs(b.x) < 70 && Math.abs(b.z) < 32 && Math.abs(b.x) > 23 && b.owner.axis === axis,
  );
  const g = new Run({ start: 1 }),
    p = g.p;
  p.pos.set(chimney.x + 0.25, chimney.h + 1.6, chimney.z - 0.25);
  p.yaw = p.view = p.flightState.yaw = yaw;
  p.perch = p.ground = false;
  p.free = true;
  p.air = 1;
  p.vel.set(0, -4, 0);
  return { g, chimney };
}

test("A precision landing loads both pots and transfers weight through an about-face", () => {
  const read = observer();
  for (const axis of ["x", "z"]) {
    for (const yaw of [0, 0.25 * pi, 0.5 * pi, 1.25 * pi]) {
      const { g, chimney } = overCap(axis, yaw);
      let lift = 0;
      for (let i = 0; i < 220; i++) {
        g.step(dt, { dx: i > 103 && i < 132 ? 0.103 : 0 });
        if (i < 43) continue;
        assert.equal(g.p.flightState.footing.stack, chimney);
        const { footprints } = read(g, chimney);
        assert.ok(Math.max(...footprints) >= 4, axis + " " + yaw + " unsupported at " + i);
        if (i === 100 || i === 218) assert.ok(Math.min(...footprints) >= 4, "stand over both openings");
        if (i > 103 && Math.min(...footprints) === 0) lift++;
      }
      assert.ok(lift > 5, "step through the turn");
    }
  }
});

test("The double cut can skim a rooftop, cushion a narrow landing and turn back to face the target", () => {
  const g = new Run({ start: 1, scout: "Levi" });
  const read = observer();
  let landed = 0,
    hip = Infinity,
    top = 0;
  for (let i = 0; i < 600; i++) {
    g.step(dt, { skill: i ? 0 : 2 });
    const cap = g.p.flightState.footing.stack;
    if (!cap) continue;
    landed++;
    const { footprints, height } = read(g, cap);
    if (landed > 3) assert.ok(Math.max(...footprints) >= 4, "missed the pot at " + i);
    hip = Math.min(hip, height);
    top = Math.max(top, height);
  }
  assert.equal(g.hits, 2);
  assert.ok(landed > 120 && top - hip > 0.28, "stiff landing");
});

test("A new step, jump or broken cap releases precision balance immediately", () => {
  for (const input of [{ z: 1 }, { jump: true }, {}]) {
    const { g, chimney } = overCap("z", 0);
    for (let i = 0; i < 110; i++) g.step(dt);
    assert.equal(g.p.flightState.footing.stack, chimney);
    if (!input.z && !input.jump) g.district.hit(chimney, g.p.pos, new V(0, 1, 0), 18);
    for (let i = 0; i < 24; i++) g.step(dt, input);
    assert.equal(g.p.flightState.footing.stack, null);
    assert.equal(g.p.flightState.footing.balance, 0);
    if (input.z) assert.ok(g.p.pos.z < chimney.z - 0.95);
    else if (input.jump) assert.ok(g.p.pos.y > chimney.h + 0.65);
    else assert.ok(g.p.pos.y < chimney.h - 0.2);
  }
});
