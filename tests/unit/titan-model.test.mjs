import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Skeleton, SkinnedMesh, Vector3, Vector4 } from "three";
import { figureRig } from "../../src/animation/rig.mjs";
import { titanPose } from "../../src/animation/motion.mjs";
import { titanHinges } from "../../src/characters/titan-hinges.mjs";
import { loadTitanModel } from "../../src/characters/titan-model.mjs";
import { titanPigment } from "../../src/characters/titan-pigment.js";

const bytes = await readFile(new URL("../../assets/titans/attack.glb", import.meta.url));
const geometry = await loadTitanModel("attack", bytes);
const { position, skinIndex, skinWeight, portrait } = geometry.attributes;

function driver() {
  const m = figureRig("attack");
  titanHinges(m);
  m.skinLoad = { value: new Vector4() };
  const mesh = new SkinnedMesh(geometry, titanPigment(m.id, m.skinLoad, null));
  mesh.add(m.bones.hips);
  mesh.bind(new Skeleton(m.list));
  m.root.add(mesh);
  m.mesh = mesh;
  return m;
}

test("the packed Attack surface fits one 16-bit draw with no collapsed blade targets", () => {
  assert.ok(geometry.index.array instanceof Uint16Array);
  assert.ok(position.count <= 65535);
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3();
  const indices = geometry.index.array;
  for (let i = 0; i < indices.length; i += 3) {
    a.fromBufferAttribute(position, indices[i]);
    b.fromBufferAttribute(position, indices[i + 1]);
    c.fromBufferAttribute(position, indices[i + 2]);
    // Packing used to collapse some narrow tips. An ill-defined triangle
    // can produce NaN during the closest-point test for an entire pass.
    const areaSquared = b.sub(a).cross(c.sub(a)).lengthSq();
    assert.ok(Number.isFinite(areaSquared) && areaSquared > 0, "triangle " + i / 3);
  }
});

test("the packed bind shape retains the fitted head and torso at the original height", () => {
  // Catch a dropped Blender shape mix when joining the parts. Sample
  // the result in the game's bind axes, independent of the animated pose.
  const m = driver();
  const skull = new Set();
  m.bones.head.traverse((bone) => skull.add(m.ids.get(bone)));
  const torso = new Set([m.bones.chest, m.bones.spine, m.bones.hips]);
  let crown = -Infinity,
    chin = Infinity,
    sole = Infinity,
    ribs = 0,
    waist = 0;
  for (let i = 0; i < position.count; i++) {
    const joint = skinIndex.getX(i);
    const y = position.getY(i);
    sole = Math.min(sole, y);
    if (skull.has(joint)) {
      crown = Math.max(crown, y);
      if (portrait.getX(i) === 0) chin = Math.min(chin, y);
    } else if (portrait.getX(i) === 0 && torso.has(m.list[joint])) {
      const span = 2 * Math.abs(position.getX(i));
      if (Math.abs(y - m.bones.chest.userData.ref.y) < 0.006) ribs = Math.max(ribs, span);
      if (Math.abs(y - m.bones.spine.userData.ref.y) < 0.006) waist = Math.max(waist, span);
    }
  }
  const head = crown - chin;
  const height = crown - sole;
  assert.ok(Math.abs(height - 1.818) < 0.002);
  assert.ok(height / head > 7 && height / head < 7.25);
  assert.ok(ribs / head > 1.3 && ribs / head < 1.45);
  assert.ok(waist / head > 1.02 && waist / head < 1.17);
  assert.deepEqual(geometry.morphAttributes, {});
});

test("the Attack surface keeps weights for every muscle, digit and facial hinge", () => {
  const m = driver();
  const influences = new Set();
  const hard = new Map();
  const teeth = new Set();
  const irises = new Set();
  for (let i = 0; i < position.count; i++) {
    let total = 0;
    for (let j = 0; j < 4; j++) {
      const weight = skinWeight.getComponent(i, j);
      if (weight === 0) continue;
      const name = m.list[skinIndex.getComponent(i, j)].name;
      total += weight;
      influences.add(name);
      if (portrait.getZ(i) < -0.5) {
        // The shader picks the fist from the sign of the bind position.
        const side = Math.sign(position.getX(i));
        assert.equal(hard.get(name) ?? side, side);
        hard.set(name, side);
      }
      if (portrait.getX(i) === 1) teeth.add(name);
      if (portrait.getX(i) === 3) irises.add(name);
    }
    assert.ok(Math.abs(total - 1) < 0.0001);
  }
  assert.deepEqual(influences, new Set(m.list.map((bone) => bone.name)));
  assert.deepEqual(teeth, new Set(["head", "jawFlex"]));
  assert.deepEqual(irises, new Set(["head"]));
  for (const { s, hand, fore, fingers } of m.sides) {
    const digits = fingers.flatMap(({ knuckle, tip, pad }) => [knuckle, tip, pad]).filter(Boolean);
    for (const bone of [hand, fore, ...digits])
      assert.equal(hard.get(bone.name), s, "Wrong diamond coverage for " + bone.name);
  }
  assert.ok(!hard.has("chest") && !hard.has("head"));
});

test("muscles deform the visible surface under the original sweeping grab", () => {
  const m = driver();
  titanPose(m, 2.02, { wind: 1, smash: 0.42 / 1.04, aim: 0.033 });
  m.root.updateMatrixWorld(true);
  const joints = [m.bones.jawFlex, m.bones.browLeft, m.bones.browRight];
  for (const { pectoral, scapula, brachium, quad, hamstring } of m.sides)
    joints.push(pectoral, scapula, brachium, quad, hamstring);
  for (const bone of joints) {
    // Compare a loaded area with just this hinge returned to rest.
    const samples = [];
    for (let i = 0; i < position.count; i++) {
      if (skinIndex.getX(i) === m.ids.get(bone)) samples.push(i);
    }
    const at = (i) => m.mesh.getVertexPosition(i, new Vector3());
    const loaded = samples.map(at);
    const posed = bone.matrix.clone();
    bone.position.copy(bone.userData.rest);
    bone.quaternion.identity();
    bone.scale.setScalar(1);
    m.root.updateMatrixWorld(true);
    assert.ok(
      samples.some((i, j) => loaded[j].distanceTo(at(i)) > 0.00001),
      bone.name,
    );
    posed.decompose(bone.position, bone.quaternion, bone.scale);
    m.root.updateMatrixWorld(true);
  }
});

test("Arcade hardens each striking fist independently, guards with both and releases", () => {
  const a = driver(),
    b = driver();
  const shader = { vertexShader: "", fragmentShader: "", uniforms: {} };
  a.mesh.material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.titanLoad, a.skinLoad);
  titanPose(a, 0.5, { punch: 0.5, link: 1 });
  titanPose(b, 0.5, { punch: 0.5, link: 2 });
  assert.deepEqual(a.skinLoad.value.toArray(), [0, 1, 0, 1]);
  assert.deepEqual(b.skinLoad.value.toArray(), [1, 0, 0, 1]);
  titanPose(a, 0.72, { block: 1 });
  assert.deepEqual(shader.uniforms.titanLoad.value.toArray(), [1, 1, 0, 1]);
  titanPose(a, 0.84, { block: 0.5 });
  assert.deepEqual(shader.uniforms.titanLoad.value.toArray(), [0.5, 0.5, 0, 0.5]);
  titanPose(a, 1, {});
  assert.deepEqual(a.skinLoad.value.toArray(), [0, 0, 0, 0]);
  assert.equal(b.skinLoad.value.x, 1);
});

test("an incompatible actor or corrupt buffer cannot install the replacement", async () => {
  await assert.rejects(loadTitanModel("armored", bytes), /joint|rig/);
  await assert.rejects(loadTitanModel("attack", bytes.subarray(0, 32)));
  const external = Buffer.from(JSON.stringify({ asset: { version: "2.0" }, buffers: [{ uri: "body.bin" }] }));
  await assert.rejects(loadTitanModel("attack", external), /self-contained/);
});
