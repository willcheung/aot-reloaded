import { test } from "node:test";
import assert from "node:assert/strict";
import { Scene, ShaderLib } from "three";
import { V } from "../../src/shared.mjs";
import { creations } from "../../src/game/forge.mjs";
import { manifestations } from "../../src/render/hardening.js";

test("crystal impacts follow the strand roots and tip lights follow the revealed length", () => {
  const scene = new Scene(),
    sight = new V(0, 0, -2),
    forge = manifestations(scene, sight);
  for (const form of creations) {
    const roots = [];
    forge.event({ point: new V(), data: { form, height: 16, yaw: 0.31 } }, 0, (root, delay) => {
      assert.ok(root.y < 0 && delay >= 0 && delay < 1);
      roots.push(Math.hypot(root.x, root.z));
    });
    assert.ok(roots.length >= 10 && roots.length <= 48);
    if (form.type === "bind") assert.ok(Math.min(...roots) > 6, "cage dust must stay off the target");
    if (form.type === "spire") assert.ok(roots.some((distance) => distance === 0));
    const mesh = scene.children[0];
    const surface = { ...ShaderLib.standard, uniforms: {} },
      depth = { ...ShaderLib.depth, uniforms: {} };
    mesh.material.onBeforeCompile(surface);
    mesh.customDepthMaterial.onBeforeCompile(depth);
    assert.equal(surface.uniforms.scoutSight.value, sight);
    assert.equal(depth.uniforms.scoutSight, undefined);
    assert.equal(surface.uniforms.reveal, depth.uniforms.reveal);
    const tips = [];
    forge.draw(0.08, { add: (p) => tips.push(p.clone()) });
    assert.ok(tips.length > 0);
    const { strand, growth } = mesh.geometry.attributes;
    const q = new V();
    for (const p of tips) {
      mesh.worldToLocal(p);
      let visible = false;
      for (let i = 0; i < strand.count; i++) {
        if (
          growth.getX(i) <= surface.uniforms.reveal.value &&
          q.fromBufferAttribute(strand, i).distanceTo(p) < 1e-5
        ) {
          visible = true;
          break;
        }
      }
      assert.ok(visible, "a flash must not hover above the growing crystal");
    }
    forge.clear();
    assert.equal(scene.children.length, 0);
  }
});
