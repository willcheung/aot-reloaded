import * as T from "three";
import { textures } from "./assets.js";

let shared;
// Sample small regions of the same market and masonry atlases as the
// intact city. Grain runs the length of a board. The chipped edges of the
// clay fragments meet in a shallow barrel curve like the intact roof.
export function fragmentShapes() {
  if (shared) return shared;
  function surface(geo, atlas, remap, distort) {
    const { uv, position } = geo.attributes;
    for (let j = 0; j < position.count; j++) {
      const x = position.getX(j),
        y = position.getY(j),
        z = position.getZ(j);
      uv.setXY(j, ...remap(uv.getX(j), uv.getY(j)));
      if (distort) position.setXYZ(j, ...distort(x, y, z));
    }
    geo.computeVertexNormals();
    geo.userData.paint = new T.MeshStandardMaterial({
      map: atlas,
      bumpMap: atlas,
      bumpScale: 0.056,
      roughness: 0.94,
      flatShading: true,
    });
    return geo;
  }
  const timber = () => new T.BoxGeometry(1, 1, 1, 3, 1, 2);
  const split = (x, y, z) => [
    x * (0.97 + 0.13 * Math.sin(x * 12 + y * 8 + z * 17)),
    y * (0.97 + 0.041 * Math.cos(x * 22 - z * 17)),
    z * (0.978 + 0.025 * Math.cos(x * 34 + y * 8)),
  ];
  const beam = surface(timber(), textures.market, (u, v) => [0.014 + v * 0.116, 0.526 + u * 0.431], split);
  const joist = surface(timber(), textures.market, (u, v) => [0.193 + u * 0.091, 0.54 + v * 0.393], split);
  const clay = surface(
    new T.BoxGeometry(1, 1, 1, 4, 1, 2),
    textures.masonry,
    (u, v) => [0.181 + u * 0.054, 0.742 + v * 0.061],
    (x, y, z) => [
      x * (0.98 + 0.13 * Math.sin(7 * z + 3 * x)),
      y + 0.41 - 2.31 * x * x,
      z * (0.95 + 0.267 * Math.cos(x * 10 + z)),
    ],
  );
  const brick = surface(
    new T.BoxGeometry(1, 1, 1, 2, 1, 2),
    textures.masonry,
    (u, v) => [0.528 + u * 0.183, 0.619 + v * 0.14],
    (x, y, z) => [
      x * (0.96 + 0.092 * Math.cos(y * 4 + x + z * 12)),
      y * (0.87 + 0.21 * Math.sin(x * 11 + z * 7)),
      z * (0.91 + 0.11 * Math.sin(x * 13 + y * 5)),
    ],
  );
  const stone = surface(
    new T.DodecahedronGeometry(0.5),
    textures.masonry,
    (u, v) => [0.59 + u * 0.254, 0.61 + v * 0.25],
    (x, y, z) => [
      x * (1 + 0.24 * Math.cos(z * 9 + x * 7)),
      y * (1 + 0.13 * Math.sin(10 * z)),
      z * (1 + 0.2 * Math.cos(17 * y)),
    ],
  );
  shared = { beam, joist, clay, brick, stone };
  return shared;
}
