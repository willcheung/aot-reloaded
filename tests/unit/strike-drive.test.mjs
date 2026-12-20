import { test } from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { V } from "../../src/shared.mjs";
import { launchStyle, strikeGas } from "../../src/game/strike-drive.mjs";
import { releasePose } from "../../src/game/pass.mjs";
import { strikeDuration } from "../../src/game/flight.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { scoutPose } from "../../src/animation/scout-pose.mjs";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { propPoint } from "../../src/animation/articulation.mjs";

function pass({ hz = 120, start = 0, wait = 0, reserve, observe } = {}) {
  const g = Run.play({ intro: true, start }),
    { p } = g;
  const launches = [];
  let open = 0,
    press,
    cost,
    hit,
    apex = 0;
  for (let frame = 0; frame < 6 * hz; frame++) {
    const strike = p.ready && open++ === wait;
    if (strike && reserve != null) p.gas = reserve;
    const before = p.gas;
    g.step(1 / hz, { hook: frame / hz >= 0.267, strike });
    if (strike) {
      press = frame;
      cost = before - p.gas;
    }
    for (const k of g.take()) {
      if (k.type === "slash" && k.data?.launch) launches.push(k.data.launch);
      if (k.data?.cut) {
        const { launch, exit } = p.flightState.action;
        hit = { launch, exit, tick: frame - press, y: p.pos.y, paired: !!k.data.cut.second };
      }
    }
    observe?.(g, press == null ? -1 : frame - press);
    if (hit) apex = Math.max(apex, p.pos.y - hit.y);
    if (press != null && frame - press > hz) break;
  }
  assert.equal(g.hits, 1);
  assert.ok(hit, "expected a real blade contact");
  return { hit, cost, launches, apex, score: g.score };
}

test("The jet opens once on a live line. A near-empty tank still gets the same hit and score", () => {
  for (const hz of [30, 60, 120]) {
    const powered = pass({ hz });
    const dry = pass({ hz, reserve: strikeGas / 2 });
    assert.deepEqual(powered.launches, ["flip"]);
    assert.deepEqual(dry.launches, []);
    assert.ok(Math.abs(powered.cost - dry.cost - strikeGas) < 1e-6);
    assert.equal(powered.score, dry.score);
    assert.equal(powered.hit.tick, dry.hit.tick);
    assert.ok(Math.abs(powered.hit.tick / hz - strikeDuration) <= 1 / hz);
    assert.ok(powered.apex > dry.apex + 1.5);
  }
});

test("The first click crosses the swords, folds head below belt and opens upright without a second input", () => {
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
      if (age > 19) {
        const up = head.clone().sub(at(m.bones.hips)).normalize().y;
        if (up < -0.55 && m.sides.every((b) => at(b.foot).y > head.y)) inverted++;
        if (inverted && up > 0.7) recovered = true;
      }
    },
  });
  assert.equal(hit.tick, 19);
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
