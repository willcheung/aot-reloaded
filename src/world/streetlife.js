import * as T from "three";
import { market, furnish } from "./market.mjs";
import { pi } from "../shared.mjs";
import { textures } from "../render/assets.js";
import { moveInstance } from "../render/instances.js";

// The masonry is continuous across each front. The jambs step inward and the
// lintels sit proud so the windows catch real, moving light even from the side.
export function frontage(type) {
  const windows = type === 0 ? [0.181, 0.53, 0.881] : [0.168, 0.506, 0.831];
  const levels = type === 0 ? [0.203, 0.557, 0.878] : [0.193, 0.547, 0.867];
  let xs = [0, 1],
    ys = [0, 1];
  for (let u of windows) xs.push(u - 0.081, u - 0.061, u + 0.061, u + 0.081);
  for (let v of levels) ys.push(v - 0.101, v - 0.083, v + 0.084, v + 0.1);
  xs.sort((a, b) => a - b);
  ys.sort((a, b) => a - b);
  let vertices = [],
    elevations = [],
    uv = [],
    index = [];
  for (let side = 0; side < 4; side++) {
    const yaw = (side * pi) / 2,
      co = Math.cos(yaw),
      si = Math.sin(yaw),
      base = vertices.length / 3;
    for (let i = 0; i < ys.length; i++)
      for (let j = 0; j < xs.length; j++) {
        let u = xs[j],
          v = ys[i];
        let x = u - 0.5,
          y = v - 0.5;
        let window = windows.findIndex((n) => Math.abs(n - u) < 0.071),
          floor = levels.findIndex((n) => Math.abs(n - v) < 0.091);
        let height = window >= 0 && floor >= 0 ? -0.0215 : 0;
        if (u >= 0.416 && u < 0.59 && v < 0.28) height = -0.016;
        if (levels.find((n) => Math.abs(v - n + 0.101) < 0.002) && window >= 0) height = 0.009;
        let z = 0.5 + height;
        vertices.push(x * co + z * si, y, -x * si + z * co);
        elevations.push(side);
        uv.push(u, v);
        let a = base + i * xs.length + j,
          b = a - xs.length;
        if (i && j) index.push(b - 1, b, a - 1, b, a, a - 1);
      }
  }
  let geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geo.setAttribute("elevation", new T.Float32BufferAttribute(elevations, 1));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}
export function streetlife(instance, tile, unit, stone, wall, arena, tag) {
  const plank = tile(0, textures.market),
    iron = tile(1, textures.market);
  const cloth = tile(2, textures.market);
  const keg = tile(0, textures.market, new T.CylinderGeometry(0.91, 0.91, 1, 12, 4));
  keg.attributes.position.array.forEach((v, i, a) => {
    if (i % 3 !== 1) a[i] *= 1.11 - Math.abs(a[i - (i % 3) + 1]) * 0.22;
  });
  keg.computeVertexNormals();
  const band = tile(1, textures.market, new T.CylinderGeometry(1, 1, 1, 12));
  const wheel = tile(0, textures.market, new T.TorusGeometry(1, 0.113, 5, 16));

  const atlas = { plank, iron, cloth, keg, band, wheel, unit, wall, stone };
  const plan = arena ? furnish(true) : market;
  for (const { geo, values, facade } of plan.fixed) {
    tag(!arena && facade, "upper");
    instance(atlas[geo], ...values);
  }
  for (const shop of plan.stock)
    for (const chunk of shop.chunks) {
      tag(!arena && chunk, "market");
      for (const { geo, values } of chunk.pieces) instance(atlas[geo], ...values);
    }
  tag(null, "");
}

// Reuse the intact batches. Every piece carries a rigid transform relative
// to the source placement, including details like the spokes of a wheel.
export function moveCargo(pieces) {
  const applied = new Map(),
    turn = new T.Quaternion(),
    world = new T.Matrix4(),
    relative = new T.Matrix4(),
    base = new T.Matrix4(),
    transformed = new T.Matrix4();
  let current,
    settled = -1;
  function apply(part, delta) {
    for (const { mesh, index, matrix } of pieces.get(part)) {
      moveInstance(mesh, index, delta ? transformed.multiplyMatrices(delta, matrix) : matrix);
    }
  }
  return (district) => {
    if (current !== district) {
      for (const part of applied.keys()) apply(part, null);
      applied.clear();
      current = district;
      settled = -1;
    }
    if (!district?.wrecks.size) return;
    // The last revision still needs uploading when the last item
    // settles. Skip the entire map on subsequent idle frames.
    if (!district.loose.length && settled === district.wrecks.size) return;
    settled = district.loose.length ? -1 : district.wrecks.size;
    for (const shards of district.wrecks.values())
      for (const { part, revision, rotation, pos } of shards) {
        if (applied.get(part) === revision) continue;
        applied.set(part, revision);
        turn.copy(part.rot).invert().premultiply(rotation);
        relative.makeRotationFromQuaternion(turn).setPosition(pos);
        base.makeTranslation(-part.start.x, -part.start.y, -part.start.z);
        apply(part, world.multiplyMatrices(relative, base));
      }
  };
}
