import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { bell, framePieces } from "./gantry.mjs";
import { foregroundClearance } from "../render/lens.js";
import { textures } from "../render/assets.js";
import { pi } from "../shared.mjs";

// A swinging bronze bell gives the defense point a silhouette above the roofs.
export function belfry(scene, sight) {
  const stand = new T.Group();
  stand.position.copy(bell);
  stand.visible = false;
  scene.add(stand);
  const wood = new T.MeshStandardMaterial({
    map: textures.market,
    bumpMap: textures.market,
    bumpScale: 0.044,
    color: 0xe2ceb6,
    roughness: 0.91,
  });
  const iron = new T.MeshStandardMaterial({ color: 0x37352f, metalness: 0.45, roughness: 0.54 });
  const bronze = [];
  // Each beam has its own pivot. Plates, ties and bolts stay fastened
  // when its physics body comes loose.
  const pieces = framePieces.map(({ id, w, h, d }) => {
    const group = new T.Group();
    stand.add(group);
    if (id === "bell") return group;
    const block = new T.BoxGeometry(w, h, d);
    const uv = block.attributes.uv;
    const horizontal = id === "lintel" || id === "foot";
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i),
        v = uv.getY(i);
      uv.setXY(i, 0.073 + (horizontal ? v : u) * 0.056, 0.516 + (horizontal ? u : v) * 0.462);
    }
    const bar = new T.Mesh(block, wood);
    bar.castShadow = bar.receiveShadow = true;
    group.add(bar);
    if (id === "stump") {
      const splinters = [];
      for (let j = 0; j < 13; j++) {
        const split = new T.ConeGeometry(0.07, 0.16 + 0.38 * Math.sin(13 * j) ** 2, 4).toNonIndexed();
        split
          .rotateX(Math.sin(j) * 0.32)
          .translate(0.19 * Math.cos(11 * j), h * 0.5, 0.23 * Math.sin(11 * j));
        splinters.push(split);
      }
      const exposed = new T.Mesh(
        mergeGeometries(splinters),
        new T.MeshStandardMaterial({ color: 0xd3a572, roughness: 1, flatShading: true }),
      );
      exposed.name = "splinters";
      group.add(exposed);
    }
    const fittings = [];
    if (id === "foot") {
      for (const side of [-1, 1])
        fittings.push(new T.BoxGeometry(0.91, 0.45, 0.16).translate(0, 0, side * 1.72));
    } else if (id === "lintel") {
      fittings.push(new T.BoxGeometry(5, 0.23, 0.26).translate(0, -0.44, 0));
      for (const side of [-1, 1])
        fittings.push(new T.BoxGeometry(0.28, 0.72, 0.78).translate(2.51 * side, 0, 0));
    } else {
      for (const y of id === "post" ? [-1.74, 0.265, 1.81] : id === "stump" ? [0] : [-h * 0.37, h * 0.37]) {
        fittings.push(new T.BoxGeometry(w + 0.05, 0.14, d + 0.04).translate(0, y, 0));
        for (const s of [-1, 1])
          fittings.push(new T.SphereGeometry(0.073, 6, 4).translate(0, y, s * (d / 2 + 0.04)));
      }
    }
    const ties = new T.Mesh(mergeGeometries(fittings), iron);
    ties.castShadow = ties.receiveShadow = true;
    group.add(ties);
    return group;
  });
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
      profile.reverse().map(([x, y]) => new T.Vector2(x, y)),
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
  // Trunnion and crown straps fill the suspension gap. They rotate
  // with the bell and separate cleanly from the beam on release.
  bronze.push(
    new T.CylinderGeometry(0.14, 0.18, 0.94, 12)
      .rotateZ(pi / 2)
      .translate(0, 1.65, 0)
      .toNonIndexed(),
  );
  for (const side of [-1, 1])
    bronze.push(new T.BoxGeometry(0.13, 0.27, 0.18).translate(side * 0.29, 1.6, 0).toNonIndexed());
  for (const material of [wood, iron, clapper]) foregroundClearance(material, sight, 2.7);
  const instrument = new T.Mesh(mergeGeometries(bronze), clapper);
  instrument.castShadow = instrument.receiveShadow = true;
  pieces.at(-1).add(instrument);
  return (g, still) => {
    stand.visible = !!g?.swarm;
    if (!stand.visible) return;
    const s = g.swarm;
    const heat = Math.min(1, 0.67 * s.alarm + 0.32 * (1 - s.strength * 0.01));
    clapper.emissiveIntensity = s.failure ? 0.03 : 0.14 + heat * 0.97;
    for (const [i, object] of pieces.entries()) {
      const body = s.gantry.bodies[i];
      if (framePieces[i].id === "stump")
        object.getObjectByName("splinters").visible = !!s.gantry.bodies.at(-1).mass;
      if (still && !body.mass && framePieces[i].id === "bell") {
        object.position.set(0, 0, 0);
        object.quaternion.identity();
      } else {
        object.position.copy(body.position);
        object.quaternion.copy(body.quaternion);
      }
    }
  };
}
