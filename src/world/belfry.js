import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { bell } from "../game/swarm.mjs";
import { textures } from "../render/assets.js";
import { pi } from "../shared.mjs";

// A swinging bronze bell gives the defense point a silhouette above the roofs.
export function belfry(scene) {
  const stand = new T.Group(),
    chime = new T.Group();
  stand.position.copy(bell);
  stand.add(chime);
  stand.visible = false;
  scene.add(stand);
  const wood = [],
    iron = [],
    bronze = [];
  const timber = (bucket, x, y, z, w, h, d, angle = 0, tilt = 0) => {
    const box = new T.BoxGeometry(w, h, d);
    if (bucket === wood) {
      const uv = box.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.53 + uv.getX(i) * 0.41, 0.07 + uv.getY(i) * 0.34);
    }
    bucket.push(box.rotateX(tilt).rotateZ(angle).translate(x, y, z));
  };
  for (const i of [-1, 1]) {
    timber(wood, i * 2.52, -0.19, 0, 0.61, 5.33, 0.68);
    timber(wood, i * 2.52, -2.65, 0, 0.86, 0.41, 4.65);
    timber(wood, i * 2, 1.45, 0, 0.33, 1.93, 0.35, i * 0.71);
    for (const y of [-2.21, 0.24, 1.91]) timber(iron, i * 2.52, y, 0, 0.679, 0.14, 0.716);
    for (const d of [-1, 1]) {
      timber(wood, i * 2.52, -0.78, d, 0.38, 4.18, 0.4, 0, -d * 0.52);
      timber(iron, i * 2.52, -2.64, d * 1.72, 0.91, 0.44, 0.16);
      for (const y of [-2.21, 0.24, 1.91]) {
        iron.push(new T.SphereGeometry(0.091, 8, 6).translate(i * 2.52, y, d * 0.39));
      }
    }
  }
  timber(wood, 0, 2.21, 0, 6.55, 0.66, 0.73);
  timber(iron, 0, 1.76, 0, 5, 0.22, 0.26);
  // Both sides of the lip are profiled so it reads correctly from the street.
  const profile = [
    [0, 1.57],
    [0.6, 1.57],
    [0.98, 1.35],
    [1.06, 1.02],
    [1.09, 0.32],
    [1.24, -0.46],
    [1.41, -0.73],
    [1.72, -1.04],
    [1.73, -1.15],
    [1.59, -1.22],
    [1.49, -1.11],
    [1.15, -0.77],
    [0.91, 0.23],
    [0.79, 1.13],
    [0.47, 1.32],
    [0, 1.29],
  ];
  bronze.push(
    new T.LatheGeometry(
      profile.map(([x, y]) => new T.Vector2(x, y)),
      64,
    ).toNonIndexed(),
  );
  for (const [r, y, w] of [
    [1.11, 0.82, 0.05],
    [1.1, 0.63, 0.029],
    [1.28, -0.51, 0.035],
    [1.37, -0.639, 0.046],
    [1.68, -1.025, 0.068],
    [0.91, 1.39, 0.064],
  ]) {
    bronze.push(
      new T.TorusGeometry(r, w, 7, 64)
        .rotateX(pi / 2)
        .translate(0, y, 0)
        .toNonIndexed(),
    );
  }
  for (let i = 0; i < 18; i++) {
    const a = (i * pi) / 9;
    bronze.push(new T.OctahedronGeometry(0.146).scale(0.71, 1.9, 0.71).translate(0, 0.06, 1.13).rotateY(a));
  }
  bronze.push(new T.CylinderGeometry(0.09, 0.11, 2.89, 16).toNonIndexed());
  bronze.push(new T.SphereGeometry(0.261, 16, 12).translate(0, -1.42, 0).toNonIndexed());
  const clapper = new T.MeshStandardMaterial({
    color: 0xbf8844,
    roughness: 0.44,
    metalness: 0.48,
    bumpMap: textures.masonry,
    bumpScale: 0.026,
    emissive: 0xa83a0c,
  });
  for (const [group, parts, material] of [
    [stand, wood, new T.MeshStandardMaterial({ map: textures.masonry, color: 0x75543d, roughness: 0.92 })],
    [stand, iron, new T.MeshStandardMaterial({ color: 0x302e29, metalness: 0.46, roughness: 0.59 })],
    [chime, bronze, clapper],
  ]) {
    const mesh = new T.Mesh(mergeGeometries(parts), material);
    mesh.receiveShadow = mesh.castShadow = true;
    group.add(mesh);
  }
  return (g, still) => {
    stand.visible = !!g?.swarm;
    if (!stand.visible) return;
    const s = g.swarm;
    const heat = Math.min(1, 0.67 * s.alarm + 0.32 * (1 - s.strength * 0.01));
    chime.rotation.x = still ? 0 : (0.07 + 0.6 * heat) * Math.sin(g.time * 4.41);
    clapper.emissiveIntensity = 0.14 + heat * 0.97;
  };
}
