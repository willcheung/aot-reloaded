import { test } from "node:test";
import assert from "node:assert/strict";
import { MeshStandardMaterial, PerspectiveCamera, Scene } from "three";
import { Run } from "../../src/simulation.mjs";
import { maxCuts, registerCut } from "../../src/game/blade.mjs";
import { bladeImpact } from "../../src/render/blade-impact.js";
import { skinCuts } from "../../src/render/cuts.js";

function hit(g, i) {
  g.time = g.total = (i + 1) * 0.003;
  const point = g.e.nape.clone();
  const cut = registerCut(g, point, 0, 10 + i * 2, { paired: true, dir: i % 2 ? -1 : 1 });
  return { point, time: g.time, data: { cut } };
}

test("Two wrists use separate pressure slots on a moving plate, including rewind and reset", () => {
  const g = new Run({ mode: "hunt", start: 3 });
  const material = new MeshStandardMaterial();
  const update = skinCuts(material, false);
  const shader = { uniforms: {}, fragmentShader: "#include <opaque_fragment>" };
  material.onBeforeCompile(shader);
  const { cutForce, cutCount, cutOrigin, cutEdge } = shader.uniforms;
  for (let i = 0; i < maxCuts + 2; i++) hit(g, i);
  const cuts = g.e.cuts;
  update(cuts, g.time + 0.2);
  assert.equal(cutCount.value, 2 * maxCuts);
  const slots = cutForce.value.flatMap((v) => v.toArray());
  for (let i = 0; i < cuts.length; i++) {
    const cut = cuts[i];
    assert.equal(slots[2 * i], cut.force);
    assert.equal(slots[2 * i + 1], -cut.force);
    assert.ok(cutOrigin.value[2 * i].equals(cutOrigin.value[2 * i + 1]));
    assert.ok(cutEdge.value[2 * i].w < 0 && cutEdge.value[2 * i + 1].w < 0);
  }
  update(cuts, cuts[1].time);
  assert.equal(cutCount.value, 4);
  update();
  assert.equal(cutCount.value, 0);
});

test("Overlapping nape flashes preserve the curved edges and tapered particles while paused", () => {
  const scene = new Scene(),
    camera = new PerspectiveCamera();
  const glow = bladeImpact(scene);
  const g = new Run({ mode: "hunt", start: 3 });
  camera.position.copy(g.e.nape);
  camera.position.z -= 7;
  for (let i = 0; i < 2; i++) glow.event(g, hit(g, i));
  g.time = g.total = 0.047;
  glow.draw(g, camera, false);
  assert.equal(scene.children.length, 2);
  const vertices = scene.children.map(({ geometry, visible }) => {
    assert.ok(visible);
    const { uv, position } = geometry.attributes;
    const n = (geometry.drawRange.count / 6) * 4;
    assert.ok(n > 32 && n < position.count);
    for (let j = 0; j < n; j++) {
      assert.equal(Math.abs(uv.getY(j)), 1, "an unnormalized side coordinate produces square chips");
      assert.ok(Math.abs(uv.getX(j)) <= 1);
    }
    const v = position.array.slice(0, n * 3);
    assert.ok(v.every(Number.isFinite));
    return v;
  });
  assert.ok(scene.children[0].geometry.attributes.uv.array.some((x) => x > 0.05 && x < 0.95));
  glow.draw(g, camera, false);
  scene.children.forEach(({ geometry }, i) => {
    assert.deepEqual(geometry.attributes.position.array.slice(0, vertices[i].length), vertices[i]);
  });
  g.time = g.total = 1;
  glow.draw(g, camera, false);
  assert.ok(scene.children.every((c) => !c.visible));
});
