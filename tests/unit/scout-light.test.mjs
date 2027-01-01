import { test } from "node:test";
import assert from "node:assert/strict";
import { MeshStandardMaterial, ShaderLib } from "three";
import { scoutLight } from "../../src/render/lens.js";

function prepare(name) {
  const material = new MeshStandardMaterial();
  material.name = name;
  const edge = scoutLight(material);
  const shader = { ...ShaderLib.standard, uniforms: {} };
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.scoutEdge, edge);
  assert.equal(shader.fragmentShader.split("#include <opaque_fragment>").length, 2);
  return { key: material.customProgramCacheKey(), source: shader.fragmentShader };
}

test("Scout finishes keep distinct shader programs regardless of draw order", () => {
  // Three shares a program between otherwise identical standard materials.
  const finishes = ["Hair", "Complexion", "Iris", "Hide", "Mantle", "Sword"].map(prepare);
  assert.equal(new Set(finishes.map((f) => f.key)).size, finishes.length);
  assert.equal(new Set(finishes.map((f) => f.source)).size, finishes.length);
  assert.deepEqual(prepare("Hair"), finishes[0]);
  assert.deepEqual(prepare("Equipment"), prepare("Sword"));
});
