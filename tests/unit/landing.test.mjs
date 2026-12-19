import { test } from "node:test";
import assert from "node:assert/strict";
import { Quaternion } from "three";
import { V } from "../../src/shared.mjs";
import { Run } from "../../src/simulation.mjs";
import { fallStudy } from "../../src/animation/fall-study.mjs";
import { nearby } from "../../src/world/ward.mjs";
import { houseContact } from "../../src/animation/contact.mjs";
import { approachInput } from "../helpers/hunt-input.mjs";

test("Jaw unloads the hind paws before pointing the ankles into the fall", () => {
  const stage = { index: 2, site: 2, clock: 0.38 };
  const { sides } = fallStudy(stage).e.model;
  const previous = sides.map(({ foot }) => foot.getWorldQuaternion(new Quaternion()));
  const current = new Quaternion();
  for (let frame = 1; frame <= 12; frame++) {
    stage.clock = 0.38 + frame / 60;
    fallStudy(stage);
    for (const [i, { foot }] of sides.entries()) {
      foot.getWorldQuaternion(current);
      const angle = previous[i].angleTo(current);
      assert.ok(angle < (frame === 1 ? 0.12 : 0.34), foot.name + " snapped at frame " + frame);
      previous[i].copy(current);
    }
  }
});

// Play through the actual leg cuts. Keep the cable attached as the Titan
// falls, bears on the buildings and transfers back to the walking rig.
function watchRise({ mode = "hunt", start = 0, zone = 2, delay = 52 }, inspect) {
  const g = new Run({ mode, start, intro: true });
  if (mode === "hunt") g.toggleLook();
  let ready = 0,
    target,
    checked = 0,
    broken = false;
  for (let i = 0; i < 1080 && !g.result; i++) {
    let input = {};
    if (target) input = { hook: true };
    else if (i >= delay) {
      ready = g.p.ready ? ready + 1 : 0;
      input = { ...approachInput(g), part: i - delay < zone ? 1 : 0, strike: ready === 8 };
    }
    g.step(1 / 60, input);
    g.take();
    if (!target) target = g.falls.find((body) => body.temporary)?.e;
    if (target?.fall) {
      for (const house of target.fall.supports) {
        if (g.district.block(house).stage === 3) broken = true;
      }
    }
    const rise = target?.pose.rise;
    if (rise) {
      inspect(g, target, rise.age / rise.duration);
      checked++;
    } else if (checked) break;
  }
  assert.ok(checked > 70, "the recovery completed");
  return broken;
}

const normal = new V(),
  walls = new Set();
function overlap(g, at, radius) {
  const { x, z } = at;
  nearby(x - radius, z - radius, x + radius, z + radius, walls, g.district);
  let worst = 0;
  for (const house of walls) {
    if (house.rubble) continue;
    worst = Math.max(worst, houseContact(g.district.block(house), at, radius, normal));
  }
  return worst;
}

test("a recovering Titan rolls off the wall and has room to plant its forward foot", () => {
  for (const options of [{ start: 1 }, { start: 3 }, { mode: "swarm", zone: 1, delay: 120 }]) {
    let heel;
    watchRise(options, (g, e, u) => {
      const m = e.model;
      const r = m.profile.head * m.scale;
      const at = m.bones.head.localToWorld(new V(0, r * 0.55, r * 0.1));
      assert.ok(overlap(g, at, r * m.root.scale.y) < e.h * 0.012, e.id + " rolls through a wall");
      if (u < 0.39 || u > 0.68 || g.swarm) return;
      const side = m.sides.find((l) => l.s !== e.pose.rise.side);
      const pad = side.foot.localToWorld(new V(0, -side.foot.userData.ref.y, 0));
      heel ??= pad;
      assert.ok(
        Math.abs(pad.y) < e.h * 0.002 && pad.distanceTo(heel) < e.h * 0.002,
        e.id + " heel slipped near the wall",
      );
    });
  }
});

test("Beast carries the free hand over a broken roof before dropping it to street level", () => {
  let last;
  const broken = watchRise({ start: 5 }, (g, e) => {
    const { model: m } = e;
    const r = m.profile.hand * m.scale;
    const side = m.sides.find((l) => l.s !== e.pose.rise.side);
    const palm = side.hand.localToWorld(new V(0, -r * 1.44, 0));
    if (last) assert.ok(palm.distanceTo(last) < e.h * 0.104, "palm whipped across the shoulder");
    assert.ok(palm.y > 0, "palm below paving");
    assert.ok(overlap(g, palm, m.root.scale.y * r * 0.78) < e.h * 0.046, "palm through roof");
    last = palm;
  });
  assert.ok(broken, "the torso or a limb actually rested on a partially collapsed house");
});

test("Colossal swings the trailing toe around the corner without lifting the opposite heel", () => {
  watchRise({ start: 6, zone: 2, delay: 85 }, (g, e, u) => {
    const m = e.model;
    const { foot } = m.sides.find((l) => l.s === e.pose.rise.side);
    const ball = foot.localToWorld(new V(0, -0.125, 0.102));
    assert.ok(overlap(g, ball, e.h * 0.03) < e.h * 0.055, "trailing foot entered the house");
    if (u > 0.4 && u < 0.68) {
      const lead = m.sides.find((l) => l.s !== e.pose.rise.side).foot;
      const pad = lead.localToWorld(new V(0, -lead.userData.ref.y, 0));
      assert.ok(Math.abs(pad.y) < e.h * 0.002);
    }
  });
});
