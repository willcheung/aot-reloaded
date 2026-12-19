import { test } from "node:test";
import assert from "node:assert/strict";
import { MeshStandardMaterial, ShaderLib } from "three";
import { V } from "../../src/shared.mjs";
import { giant } from "../../src/characters/giant.mjs";
import { crowdVeil, passCrowd } from "../../src/render/crowd-frame.mjs";
import { targetLight } from "../../src/render/lens.js";

test("Only a body between the camera and pilot fades on a crossing", () => {
  const unit = giant(0, 4, 2);
  const hip = new V().setFromMatrixPosition(unit.model.bones.hips.matrixWorld);
  const from = hip.clone().add(new V(0, 0, 4));
  const to = hip.clone().add(new V(0, 0, -5));
  const before = unit.model.bones.hips.matrixWorld.clone();
  assert.equal(crowdVeil(unit, from, to), 1);
  assert.equal(crowdVeil(unit, to, from), 1);
  assert.equal(crowdVeil(unit, from, from), 0);
  assert.equal(crowdVeil(unit, from, from.clone().add(new V(0, 0, 3))), 0);
  assert.equal(crowdVeil(unit, from, from.clone().add(new V(0, 0, -1))), 0);
  let last = 1;
  for (let i = 0; i < 100; i++) {
    from.x += 0.06;
    to.x += 0.06;
    const veil = crowdVeil(unit, from, to);
    assert.ok(veil <= last && last - veil < 0.065);
    last = veil;
  }
  assert.equal(last, 0);
  assert.ok(before.equals(unit.model.bones.hips.matrixWorld));
});

test("Each neighbour has its own visibility while all share the marked opening", () => {
  const pilot = new V(0, 0, -5),
    aim = new V(0.5, -1, -8);
  const materials = [0, 1].map((v) => {
    const material = new MeshStandardMaterial();
    const veil = { value: v };
    const rim = targetLight(material, pilot, aim, veil);
    const skin = { ...ShaderLib.standard, uniforms: {} };
    material.onBeforeCompile(skin);
    assert.equal(skin.uniforms.scoutVeil, veil);
    assert.equal(skin.uniforms.scoutSight.value, pilot);
    assert.equal(skin.uniforms.scoutOpening.value, aim);
    assert.equal(skin.uniforms.scoutRim.value, rim);
    return skin.uniforms;
  });
  assert.notEqual(materials[0].scoutVeil, materials[1].scoutVeil);
  assert.notEqual(materials[0].scoutRim.value, materials[1].scoutRim.value);
});

test("The guided view steps around the oncoming chest and gives the orbit back", () => {
  const unit = giant(0, 0, 0);
  const g = { p: { vel: new V() }, swarm: { units: [unit] }, e: null };
  const pilot = unit.heart.clone().add(new V(1.42, 0, -2)),
    ideal = pilot.clone().add(new V(0, 0, 4));
  const offset = new V(),
    eye = new V();
  const frame = (enabled) => passCrowd(g, pilot, eye.copy(ideal), offset, 1 / 60, enabled, 16 / 9);
  assert.equal(frame(false), 0);
  g.e = unit;
  assert.equal(frame(true), 0);
  g.e = null;
  for (let i = 0; i < 15; i++) {
    const last = offset.clone();
    assert.ok(frame(true) > 0);
    assert.ok(offset.distanceTo(last) < 0.37);
  }
  assert.ok(offset.x > 1 && offset.length() <= 1.82);
  const line = eye.clone().sub(pilot).normalize();
  const gap = unit.heart.clone().sub(pilot).cross(line).length();
  assert.ok(gap > unit.h * 0.1);
  for (let i = 0; i < 65; i++) frame(false);
  assert.ok(eye.equals(ideal));
});
