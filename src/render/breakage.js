import * as T from "three";
import { towerArt } from "./tower-art.js";
import { stoneColors } from "../world/tower.mjs";
import { Fractures, pieceLimit } from "../world/fracture.mjs";
import { roofs } from "../world/ward.mjs";
import { isSlate } from "../world/shingles.mjs";
import { textures } from "./assets.js";
import { fragmentShapes } from "./fragments.js";
import { updateBatch } from "./instances.js";
import { smooth } from "../shared.mjs";

// Keep each course of tiles and each window in its original region of
// the atlas, including as it rotates. The cut faces reveal the inner brick.
function panels(map, roof) {
  const geometry = roof ? new T.BoxGeometry(1, 1, 1, 6, 1, 6) : new T.BoxGeometry(1, 1, 1, 6, 6, 1);
  const { position, uv, normal } = geometry.attributes;
  // Chipped edges. A position shared by two faces must always receive the
  // same displacement so no daylight shows through the corner.
  for (let j = 0; j < uv.count; j++) {
    const x = position.getX(j),
      y = position.getY(j),
      z = position.getZ(j);
    const t = roof ? z : y;
    const edge = roof ? 0.038 : 0.086;
    const a = x * (0.985 + edge * Math.sin(41 * t + x * 13 + z * 5));
    const b = t * (0.969 + edge * Math.cos(x * 58 + t * 10));
    position.setXYZ(j, a, roof ? y : b, roof ? b : z);
    if ((roof ? normal.getY(j) : normal.getZ(j)) < 0.9) {
      // A section rolls over to reveal the boards under the tiles.
      // Keep the grain along the ridge, like the surrounding joists.
      const u = uv.getX(j),
        v = uv.getY(j);
      if (roof) uv.setXY(j, 0.014 + 0.116 * v, 0.526 + 0.431 * u);
      else uv.setXY(j, 0.54 + 0.24 * u, 0.56 + 0.27 * v);
    }
  }
  const face = geometry.groups[roof ? 2 : 4];
  const indices = geometry.index.array;
  const outside = indices.slice(face.start, face.start + face.count);
  indices.copyWithin(face.count, 0, face.start);
  indices.set(outside, 0);
  geometry.clearGroups();
  geometry.addGroup(0, face.count, 0);
  geometry.addGroup(face.count, indices.length - face.count, 1);
  geometry.computeVertexNormals();
  const inner = roof ? textures.market : textures.masonry;
  const backing = new T.MeshStandardMaterial({
    map: inner,
    bumpMap: inner,
    bumpScale: 0.086,
    roughness: 1,
    color: roof ? 0xfce5cb : 0xdbbea3,
    flatShading: true,
  });
  const attr = new T.InstancedBufferAttribute(new Float32Array(pieceLimit * 4), 4);
  geometry.setAttribute("panel", attr);
  const material = new T.MeshStandardMaterial({ map, roughness: 0.96, bumpMap: map, bumpScale: 0.053 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "attribute vec4 panel;\n" +
      shader.vertexShader.replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>
      vMapUv=panel.xy+panel.zw*vMapUv;
      vBumpMapUv=vMapUv;`,
      );
  };
  return [geometry, [material, backing]];
}

export function breakage(scene) {
  const { beam } = fragmentShapes();
  const matrix = new T.Matrix4(),
    size = new T.Vector3(),
    rotation = new T.Quaternion();
  const tint = new T.Color(),
    broken = new Map();
  let current = null,
    revision = 0,
    field = null,
    last = 0,
    batches;
  function batch([geo, mat]) {
    const mesh = new T.InstancedMesh(geo, mat, pieceLimit);
    mesh.visible = false;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.setColorAt(0, tint);
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
  }
  function init() {
    batches = {
      wall: batch(panels(textures.facade, false)),
      tile: batch(panels(textures.masonry, true)),
      beam: batch([beam, beam.userData.paint]),
    };
  }
  function addTowerBatches() {
    const fallback = new T.MeshStandardMaterial({ roughness: 0.88 });
    for (const [kind, geometry] of Object.entries(towerArt()))
      batches[kind] = batch([geometry, geometry.userData.paint || fallback]);
  }
  function draw(p) {
    const mesh = batches[p.kind] || batches.tile;
    const i = mesh.count++,
      body = p.body;
    size.copy(p.size).multiplyScalar(smooth((p.life - p.age) / 0.19));
    rotation.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
    matrix.compose(body.position, rotation, size);
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, p.color);
    if (p.uv) mesh.geometry.attributes.panel.setXYZW(i, ...p.uv);
  }
  function frame(g, burst) {
    const district = g?.district;
    if (current !== district) {
      current = district;
      broken.clear();
      last = district?.clock || 0;
      field = null;
      revision = 0;
      if (batches) for (const mesh of Object.values(batches)) mesh.visible = false;
    }
    if (!district) return;
    if (revision !== district.version) {
      revision = district.version;
      for (const [original, damage] of district.changed) {
        const prev = broken.get(original) ?? 4;
        if (damage.stage < 2 || damage.course >= prev) continue;
        broken.set(original, damage.course);
        // Re-entering an arena or seeking back to an old wreck should
        // show the settled pile without replaying the original explosion.
        if (damage.detachedAt == null || district.clock - damage.detachedAt > 0.32) continue;
        field ??= new Fractures();
        field.split(district, original, damage, prev);
        for (const p of field.pieces) {
          if (p.color) continue;
          if (original.tower) tint.set(stoneColors[p.kind]);
          else if (p.kind === "tile") {
            const [r, g, b, f] = roofs.get(original).tint;
            tint.setRGB(r, g, b).multiplyScalar(f);
            if (isSlate(original)) tint.multiply(new T.Color(0.32, 0.55, 0.76));
          } else if (p.kind === "wall") tint.setRGB(1, 0.97, 0.94).multiplyScalar(original.tone);
          else tint.set(0xc5aca3);
          p.color = tint.clone();
        }
      }
    }
    const elapsed = district.clock - last;
    last = district.clock;
    if (!field) return;
    if (!batches) init();
    if (!batches.bell && field.pieces.some((p) => stoneColors[p.kind])) addTowerBatches();
    field.advance(elapsed, g.falls, burst);
    for (const mesh of Object.values(batches)) mesh.count = 0;
    for (const p of field.pieces) draw(p);
    for (const mesh of Object.values(batches)) {
      mesh.visible = !!mesh.count;
      if (!mesh.visible) continue;
      updateBatch(mesh, mesh.geometry.attributes.panel);
    }
    if (!field.pieces.length) field = null;
  }
  frame.prepare = () => {
    if (!batches) init();
  };
  return frame;
}
