import * as T from "three";
import { roofTaper } from "../world/tower.mjs";
import { textures } from "./assets.js";
import { pi } from "../shared.mjs";

// All models have unit bounds and a central pivot. The city and the
// fracture renderer scale them to the exact same dimensions.
export function towerArt() {
  const map = textures.masonry;
  function dress(shape, isTrim = false) {
    const uv = shape.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, 0.503 + uv.getX(i) * 0.494, (isTrim ? 0.503 : 0.003) + uv.getY(i) * 0.494);
    }
    shape.userData.paint = new T.MeshStandardMaterial({
      map,
      bumpMap: map,
      bumpScale: 0.064,
      roughness: 0.93,
    });
    return shape;
  }
  const arch = new T.Shape();
  arch.moveTo(-0.5, -0.5);
  arch.lineTo(-0.323, -0.5);
  arch.absellipse(0, -0.5, 0.323, 0.77, pi, 0, true);
  arch.lineTo(0.5, -0.5);
  arch.lineTo(0.5, 0.5);
  arch.lineTo(-0.5, 0.5);
  arch.closePath();
  const lintel = new T.ExtrudeGeometry(arch, { depth: 1, bevelEnabled: false, curveSegments: 8 }).translate(
    0,
    0,
    -0.5,
  );
  const { uv, position, normal } = lintel.attributes;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(
      i,
      0.5 + (Math.abs(normal.getZ(i)) > 0.5 ? position.getX(i) : position.getZ(i)),
      0.5 + position.getY(i),
    );
  }
  const profile = [
    [0, 0.5],
    [0.11, 0.5],
    [0.11, 0.42],
    [0.25, 0.35],
    [0.29, 0.26],
    [0.31, 0.21],
    [0.29, 0.19],
    [0.31, -0.04],
    [0.35, -0.15],
    [0.46, -0.24],
    [0.5, -0.27],
    [0.49, -0.32],
    [0.43, -0.31],
    [0.32, -0.2],
    [0.24, 0.12],
    [0.21, 0.27],
    [0.05, 0.34],
    [0.023, 0.29],
    [0.023, -0.37],
    [0.064, -0.41],
    [0.05, -0.47],
    [0, -0.5],
  ];
  const bell = new T.LatheGeometry(
    profile.reverse().map(([x, y]) => new T.Vector2(x, y)),
    28,
  );
  bell.userData.paint = new T.MeshStandardMaterial({ metalness: 0.39, roughness: 0.49, side: T.DoubleSide });
  const kit = {
    ashlar: dress(new T.BoxGeometry()),
    trim: dress(new T.BoxGeometry(), true),
    arch: dress(lintel, true),
    timber: new T.BoxGeometry(),
    bell,
    finial: new T.CylinderGeometry(0.36, 0.5, 1, 8),
  };
  for (const [kind, taper] of Object.entries(roofTaper)) {
    const radius = Math.SQRT1_2;
    kit[kind] = new T.CylinderGeometry(taper * radius, radius, 1, 4).rotateY(pi / 4);
    const tex = kit[kind].attributes.uv;
    for (let j = 0; j < tex.count; j++) tex.setXY(j, 0.505 + tex.getX(j) * 0.49, 0.511 + tex.getY(j) * 0.39);
    kit[kind].userData.paint = new T.MeshStandardMaterial({
      color: 0xffffff,
      flatShading: true,
      roughness: 0.68,
      bumpScale: 0.059,
      map,
      bumpMap: map,
    });
  }
  return kit;
}
