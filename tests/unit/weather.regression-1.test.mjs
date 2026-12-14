// Regression: ISSUE-001 — an idle target must not vent shoulder or wrist steam.
import test from "node:test";
import assert from "node:assert/strict";
import { Object3D, Scene, Vector3 } from "three";
import { Run } from "../../src/simulation.mjs";
import { haze } from "../../src/render/weather.js";
import { hitPart } from "../../src/animation/injury.mjs";
import { advanceInjury } from "../../src/animation/recovery.mjs";
import { locatePart } from "../../src/game/zones.mjs";

function fixture() {
  const scene = new Scene();
  const tick = haze(scene, []);
  const mist = scene.children.find((o) => o.geometry?.hasAttribute("tint")).geometry;
  const tint = mist.getAttribute("tint"),
    location = mist.getAttribute("offset");
  const scout = { id: "rider", root: new Object3D() };
  return (target, { hero = scout, flow = 0, study = false, defense, forest = false } = {}) => {
    tick(1.37, hero, target, 0, flow, flow, study, defense, forest);
    const vapor = [];
    // Ignore brown foot dust and the district's chimneys. Sample only live,
    // bright particles actually submitted to the GPU, including stale slots.
    for (let i = 0; i < mist.instanceCount; i++) {
      if (tint.getX(i) >= 0.9 && tint.getW(i) > 0) vapor.push(new Vector3().fromBufferAttribute(location, i));
    }
    return vapor;
  };
}

test("only Colossal emits body steam in the opening, viewer, forest, and on either side of Clash", () => {
  const draw = fixture();
  const bosses = Array.from({ length: 7 }, (_, start) => new Run({ start }).e.model);
  const colossal = bosses.find((m) => m.id === "colossal");
  for (const target of bosses) {
    for (const options of [
      {},
      { study: true },
      { forest: true },
      { flow: 1 },
      { hero: bosses[1], flow: 1 },
    ]) {
      assert.equal(draw(target, options).length > 0, target === colossal, target.id);
    }
    assert.equal(draw(bosses[0], { hero: target, flow: 1 }).length > 0, target === colossal, target.id);
  }
  assert.ok(draw(colossal).length);
  assert.equal(draw(bosses[0]).length, 0);
});

test("real swarm wounds steam at the injured part through a target change, then clear on recovery", () => {
  const draw = fixture();
  for (const zone of [1, 2, 3, 4, 5]) {
    const g = new Run({ mode: "swarm" });
    const { e, p } = g;
    const particles = () => draw(g.e.model, { defense: g });
    e.hit = e.walk = e.stun = 1;
    assert.equal(particles().length, 0, "a reaction or stun is not a wound");
    p.zone = zone;
    locatePart(p, e);
    hitPart(g, { zone, speed: 17 });
    g.e = g.swarm.units[2];
    const wisps = particles();
    assert.ok(wisps.length > 0);
    for (const at of wisps)
      assert.ok(at.distanceTo(p.zonePoint) < e.h * 0.25, "steam follows the injured limb");
    advanceInjury(e, 10);
    assert.equal(particles().length, 0, "healed");
  }
});

test("Colossal still vents while a healthy street Titan is selected", () => {
  const draw = fixture();
  const g = new Run({ mode: "swarm" });
  const boss = new Run({ start: 6 }).e;
  boss.pos.x = 44;
  boss.model.root.position.x = 44;
  g.swarm.captain = boss;
  g.swarm.units.push(boss);
  const wisps = draw(g.e.model, { defense: g });
  assert.ok(wisps.length > 0);
  assert.ok(wisps.every((at) => at.x > 20));
});
