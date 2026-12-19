import * as T from "three";
import { textures } from "../render/assets.js";
import { pickupStone, stonePose, stoneFlight, releasePhase } from "../animation/boulder.mjs";
import { smooth } from "../shared.mjs";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
export function fieldstone(chip = false) {
  const geo = new T.IcosahedronGeometry(1, chip ? 1 : 4);
  const verts = geo.attributes.position;
  const tex = textures.masonry;
  for (let i = 0; i < verts.count; i++) {
    const x = verts.getX(i),
      y = verts.getY(i),
      z = verts.getZ(i);
    const s = 0.962 + 0.043 * Math.sin(x * 20 + y * 12 + z * 8) + 0.035 * Math.cos(4 * y - x * 5 + 3 * z);
    const edge = chip ? 1 + 0.24 * Math.sin(6 * x + 7 * y - 9 * z) : 1;
    verts.setXYZ(i, x * s * edge, y * s * edge, (chip ? Math.max(-0.36, z) : z) * s * edge);
    // Use a single broken stone surface, keeping straight mortar lines off the boulder.
    geo.attributes.uv.setXY(i, 0.69 + (x + z * 0.31) * 0.053, 0.795 + (y - z * 0.27) * 0.041);
  }
  geo.computeVertexNormals();
  return {
    geo,
    material: new T.MeshStandardMaterial({
      map: tex,
      bumpMap: tex,
      bumpScale: 0.27,
      color: 0x928b83,
      roughness: 0.97,
      flatShading: true,
    }),
  };
}
export function roost(parent) {
  let pieces = [];
  function course(x, y, z, w, h, d) {
    let b = new T.BoxGeometry(w, h, d);
    let uv = b.attributes.uv;
    const ox = 0.524 + 0.069 * Math.cos(5 * x + z) ** 2,
      oy = 0.522 + 0.095 * Math.cos(x + y) ** 2;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, ox + uv.getX(i) * 0.355, oy + uv.getY(i) * 0.341);
    pieces.push(b.translate(x, y, z));
  }
  for (let i = 0; i < 5; i++)
    for (let j = -3; j <= 3; j++) course(j * 1.69, -1.64 - 2.27 * i, -0.29, 1.662, 2.24, 9.92);
  course(0, -0.43, 0, 12.46, 0.41, 10.36);
  for (let j = -4; j <= 4; j++) {
    for (let k = -3; k <= 3; k++) course(j * 1.42, -0.117, k * 1.48, 1.398, 0.225, 1.459);
  }
  const map = textures.masonry;
  const roof = new T.Mesh(
    mergeGeometries(pieces),
    new T.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.118, color: 0xbcae9d, roughness: 0.79 }),
  );
  const { geo, material } = fieldstone(),
    stone = new T.Mesh(geo, material);
  parent.add(roof, stone);
  roof.receiveShadow = roof.castShadow = stone.castShadow = stone.receiveShadow = true;
  return (m, motion) => {
    roof.visible = !motion && m?.id === "jaw";
    if (roof.visible) {
      roof.position.copy(m.root.position);
      // Support the forward reach of the lead claws, including the nail tips.
      roof.position.z += 1.37;
      roof.position.y += 0.0045;
    }
    stone.visible = m?.id === "beast" && (!motion || (motion.wind > 0 && motion.smash < 0.94));
    if (!stone.visible) return;
    if (!motion?.release) return motion ? pickupStone(m, stone, motion.wind) : stonePose(m, stone);
    const age = (motion.smash - releasePhase) * 1.04;
    stoneFlight(motion.release, stone, age);
    stone.position.copy(motion.release.position);
    stone.position.z += age * 39;
    stone.position.y -= age * (6 + age * 9.8);
    stone.scale.multiplyScalar(1 - smooth((motion.smash - 0.82) / 0.12));
  };
}
