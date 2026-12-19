import { test } from "node:test";
import assert from "node:assert/strict";
import { MeshStandardMaterial } from "three";
import { V } from "../../src/shared.mjs";
import { giant, poseGiant } from "../../src/characters/giant.mjs";
import { Run } from "../../src/simulation.mjs";
import { bruise, maxBruises } from "../../src/world/bruise.mjs";
import { skinCuts } from "../../src/render/cuts.js";

test("a guard and subsequent clean impacts leave independent skin marks without spending blade slots", () => {
  const g = new Run({ mode: "clash", start: 0, rival: 1 });
  let guard, clean;
  for (let i = 0; i < 350; i++) {
    g.step(1 / 60, { z: 1, x: 0, strike: i >= 60 && i % 20 === 0 });
    for (const hit of g.take()) {
      if (hit.type === "block" && !guard) guard = g.e.bruises?.at(-1);
      if (hit.type === "hit" && !clean) clean = g.e.bruises?.at(-1);
    }
  }
  assert.ok(guard && clean);
  assert.ok(guard.strength < clean.strength);
  assert.equal(g.e.cuts, undefined);
  assert.ok(g.e.bruises.length <= maxBruises);
  assert.ok(g.e.bruises.every((m) => Number.isFinite(m.radius) && Math.abs(m.normal.length() - 1) < 1e-6));
});

test("a material shared across poses follows the struck forearm and clears every stain on reset", () => {
  const a = giant(3, 0, 0),
    limb = a.model.sides[0];
  const material = new MeshStandardMaterial();
  const update = skinCuts(material, false);
  const shader = { uniforms: {}, fragmentShader: "#include <opaque_fragment>" };
  material.onBeforeCompile(shader);
  const { bruiseCount, bruiseOrigin, bruiseAxis, cutCount } = shader.uniforms;
  for (const step of [0, 1]) {
    a.yaw = -step * 1.32;
    a.pos.set(3 * step, 0, 4 * step);
    poseGiant(a, step);
    const width = a.model.profile.arm[5] * a.model.scale;
    const offset = new V(0, 0, width);
    const site = limb.hand.position
      .clone()
      .multiplyScalar(0.45)
      .add(offset)
      .applyMatrix4(limb.fore.matrixWorld);
    const outward = offset.clone().transformDirection(limb.fore.matrixWorld);
    bruise(a, step, site, outward, 0.81, limb.fore.name);
    update(a.cuts, step + 0.3, a.bruises);
    assert.equal(bruiseCount.value, 1);
    assert.equal(cutCount.value, 0);
    assert.ok(bruiseAxis.value[0].w < 0, "an armored plate takes a surface scuff");
    const attached = new V()
      .copy(bruiseOrigin.value[0])
      .sub(limb.fore.userData.ref)
      .applyMatrix4(limb.fore.matrixWorld);
    assert.ok(attached.distanceTo(site) < 0.1);
  }
  update(null, 16, a.bruises);
  assert.equal(bruiseCount.value, 0);
  update(null, 1.4, a.bruises);
  assert.equal(bruiseCount.value, 1);
  update();
  assert.equal(bruiseCount.value, 0);
});
