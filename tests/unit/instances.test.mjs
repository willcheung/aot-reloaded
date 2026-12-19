import test from "node:test";
import assert from "node:assert/strict";
import {
  BoxGeometry,
  Color,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
} from "three";
import { moveInstance, updateBatch } from "../../src/render/instances.js";

test("a tilted tree updates its own matrix and neighboring branches without uploading the whole street", () => {
  const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 4096);
  const pose = new Matrix4().makeTranslation(3, 5, 11);
  const buffer = mesh.instanceMatrix;
  moveInstance(mesh, 171, pose);
  assert.deepEqual(buffer.updateRanges, [{ start: 171 * 16, count: 16 }]);
  moveInstance(mesh, 172, pose);
  moveInstance(mesh, 17, pose);
  assert.deepEqual(buffer.updateRanges, [
    { start: 171 * 16, count: 32 },
    { start: 17 * 16, count: 16 },
  ]);
  assert.equal(buffer.version, 3);
  // An off-camera street may accrue many changes before its next draw.
  for (let i = 1; i < 4096; i += 29) moveInstance(mesh, i, pose);
  assert.ok(buffer.updateRanges.length <= 12);
  const current = new Matrix4();
  for (let i = 1; i < 4096; i += 29) {
    mesh.getMatrixAt(i, current);
    assert.deepEqual(current, pose);
    assert.ok(buffer.updateRanges.some((r) => r.start <= 16 * i && r.start + r.count >= 16 * (i + 1)));
  }
  buffer.clearUpdateRanges();
  moveInstance(mesh, 0, pose);
  assert.deepEqual(buffer.updateRanges, [{ start: 0, count: 16 }]);
});

test("falling masonry refreshes only live transforms, pigments and facade UVs", () => {
  const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 128);
  mesh.count = 12;
  updateBatch(mesh);
  assert.deepEqual(mesh.instanceMatrix.updateRanges, [{ start: 0, count: 192 }]);
  const panel = new InstancedBufferAttribute(new Float32Array(512), 4);
  mesh.setColorAt(0, new Color());
  mesh.count = 3;
  updateBatch(mesh, panel);
  assert.deepEqual(mesh.instanceMatrix.updateRanges, [{ start: 0, count: 48 }]);
  assert.deepEqual(mesh.instanceColor.updateRanges, [{ start: 0, count: 9 }]);
  assert.deepEqual(panel.updateRanges, [{ start: 0, count: 12 }]);
});
