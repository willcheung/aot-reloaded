import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Vector2, Vector3 } from "three";
import { figureRig } from "../../src/animation/rig.mjs";
import { scoutFitting } from "../../src/characters/scout-fitting.mjs";
import { suit } from "../../src/characters/costume.js";
import { loadScoutSkin } from "../../src/characters/scouts/skin.mjs";
import { placeScout } from "../../src/render/scout-placement.mjs";
import { clearStrand } from "../../src/render/cable-clearance.mjs";
import { approachInput } from "../helpers/hunt-input.mjs";
import { Run } from "../../src/simulation.mjs";

function driver(scout) {
  const actor = figureRig("rider");
  scoutFitting(actor);
  actor.scout = scout;
  actor.root.add(actor.bones.hips);
  actor.root.scale.setScalar(actor.profile.height / 1.8);
  const userData = { eyelid: { value: 0 }, partLips: { value: 0 }, gaze: { value: new Vector2() } };
  actor.mesh = { material: { userData } };
  return suit(actor);
}

// Node has no bitmap decoder. Only stub the bitmap surface. Browser QA loads
// the same embedded PNGs, compressed geometry, joints and morph targets.
globalThis.self = globalThis;
globalThis.createImageBitmap = async (blob) => {
  assert.equal(blob.type, "image/png");
  return { width: 1, height: 1 };
};

for (const name of ["Armin", "Mikasa"]) {
  test(name + " keeps the hip cables, blades and jacket fitted through a grapple", async () => {
    const file = new URL("../../assets/scouts/" + name.toLowerCase() + ".glb", import.meta.url);
    const skin = await loadScoutSkin(await readFile(file), name);
    const actor = driver(name);
    const run = new Run({ mode: "hunt", start: 0, scout: name });
    const jackets = [];
    skin.root.traverse((o) => {
      if (o.morphTargetDictionary?.FlightA !== undefined) jackets.push(o);
    });
    assert.ok(jackets.length);
    const load = () =>
      jackets.map((o) =>
        ["FlightA", "FlightB", "FlightC"].reduce(
          (sum, key) => sum + o.morphTargetInfluences[o.morphTargetDictionary[key]],
          0,
        ),
      );
    function draw(player) {
      placeScout(actor, run.p, run.time);
      const hips = actor.bones.hips.matrixWorld.clone();
      skin.pose(actor, run.time, player);
      assert.ok(skin.root.position.equals(actor.root.position));
      assert.ok(actor.bones.hips.matrixWorld.equals(hips));
      assert.equal(skin.sides.length, 2);
      for (const side of skin.sides) {
        const hip = side.port.getWorldPosition(new Vector3());
        const tip = side.tip.getWorldPosition(new Vector3());
        const path = Array.from({ length: 25 }, (_, i) => hip.clone().lerp(tip, i / 24));
        clearStrand(path, side);
        assert.ok(path[0].equals(hip) && path.at(-1).distanceTo(tip) < 1e-6);
        assert.ok(path.every((point) => Number.isFinite(point.length())));
        const reach = tip.distanceTo(side.blade.getWorldPosition(new Vector3()));
        assert.ok(reach > 0.75 && reach < 1, "blade length " + reach);
        assert.ok(side.vent && side.foot);
      }
    }
    draw(run.p);
    assert.ok(load().every((weight) => weight === 0));
    let lifted = false;
    for (let frame = 0; frame < 144; frame++) {
      run.step(1 / 120, { hook: true });
      if (frame % 12) continue;
      draw(run.p);
      if (load().every((weight) => weight > 0.1)) lifted = true;
    }
    assert.ok(lifted, "the leather responds to flight");
    draw(null);
    assert.ok(load().every((weight) => weight === 0));
    const scarf = skin.root.getObjectByName("Flight scarf");
    assert.equal(!!scarf?.visible, name === "Mikasa");
    if (scarf) {
      skin.pose(actor, run.time, null, true);
      assert.equal(scarf.visible, false);
      draw(run.p);
      assert.equal(scarf.visible, true);
    }
  });

  test(name + " brings the rendered blade through the scored aerial cut", async () => {
    const file = new URL("../../assets/scouts/" + name.toLowerCase() + ".glb", import.meta.url);
    const skin = await loadScoutSkin(await readFile(file), name);
    const actor = driver(name);
    for (const direction of [-1, 1]) {
      const game = new Run({ start: 0, intro: true, scout: name });
      let hit;
      for (let frame = 0; frame < 740 && !hit; frame++) {
        game.step(1 / 120, { ...approachInput(game, direction), strike: game.p.ready && game.p.precision });
        hit = game.take().find((event) => event.data?.cut);
      }
      assert.ok(hit);
      placeScout(actor, game.p, game.time);
      const original = actor.root.position.clone();
      skin.pose(actor, game.time, game.p);
      const action = game.p.flightState.action;
      for (const [i, side] of actor.sides.entries()) {
        if (!action.paired && side.s !== action.dir) continue;
        const tip = (limb) => limb.tip.getWorldPosition(new Vector3());
        const distance = tip(skin.sides[i]).distanceTo(tip(side));
        assert.ok(distance < 0.05, "tip offset " + distance);
      }
      assert.ok(actor.root.position.equals(original));
      const atHit = skin.root.position.clone();
      skin.pose(actor, game.time, game.p);
      assert.ok(skin.root.position.equals(atHit), "seeking must not accumulate correction");
    }
  });
}
