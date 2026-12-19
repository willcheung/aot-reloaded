import { test } from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { V } from "../../src/shared.mjs";
import { hitPart } from "../../src/animation/injury.mjs";
import { startWind } from "../../src/game/rival.mjs";
import { integrity, locatePart } from "../../src/game/zones.mjs";

const dt = 1 / 120;

function interrupt(zone) {
  const g = new Run({ start: 2, forest: true });
  const { e, p } = g;
  startWind(g, e, e.pos.clone().add(new V(0, 1, 16)), e.delay);
  for (let i = 0; i < 400 && e.smash < 0.18; i++) g.step(dt);
  assert.ok(e.pos.y > 1 && e.pos.y > e.previousOrigin.y);
  p.zone = zone;
  locatePart(p, e);
  e.wounds = new Uint8Array(6);
  e.wounds[zone] = integrity(e, zone) - 1;
  assert.ok(hitPart(g, { zone, speed: 33, dir: 1, heading: e.yaw }));
  return g;
}

test("a knee break during a pounce never replays the leap as Jaw stands up", () => {
  const g = interrupt(1);
  const { e } = g;
  assert.ok(e.fall.temporary);
  let rose = false;
  for (let i = 0; i < 640; i++) {
    g.step(dt);
    if (e.pose.rise) {
      rose = true;
      assert.equal(e.model.root.position.y, 0, "the get-up pose already supplies the hip lift");
    } else if (rose) break;
  }
  assert.ok(rose && !e.pose.rise && !e.fall);
  assert.equal(e.pos.y, 0);
});

test("a simple arm interruption still carries Jaw up and back down under gravity", () => {
  const g = interrupt(3);
  const { e } = g;
  assert.ok(!e.fall && e.pose.release);
  const start = e.pos.y;
  let peak = start;
  for (let i = 0; i < 120; i++) {
    g.step(dt);
    peak = Math.max(peak, e.pos.y);
  }
  assert.ok(peak > start + 0.5);
  assert.equal(e.pos.y, 0);
  assert.equal(e.dropSpeed, null);
});

test("a spire catches a leaping Jaw at its current height and lands it exactly once", () => {
  const g = new Run({ mode: "clash", start: 4, rival: 2 });
  const { e } = g;
  let caught = false,
    landings = 0;
  for (let i = 0; i < 495; i++) {
    const prior = e.pos.y;
    // Time the opening spire against the opponent's first pounce.
    g.step(dt, { heavy: i === 136 });
    if (!caught && e.loft) {
      assert.ok(prior > 3, "spire should meet Jaw in mid-air");
      assert.ok(e.pos.y >= prior && e.pos.y - prior < 0.4, "continuous ascent through contact");
      caught = true;
    }
    for (const event of g.take()) if (event.type === "land" && event.id === e.id) landings++;
    if (landings) assert.equal(e.pos.y, 0, "interrupted pounce relaunched after touchdown");
  }
  assert.ok(caught);
  assert.equal(landings, 1);
});
