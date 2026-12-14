// Build a single seeded street plan for the renderer and the simulation.
// A cart breaks into its parts. Wheel spokes, barrel hoops and crate braces
// stay attached to the same assembly while it moves.
import { Box3, Euler, Matrix4, Quaternion } from "three";
import { surface, blocks } from "./ward.mjs";
import { random, tau, pi, V } from "../shared.mjs";

export function furnish(arena = false) {
  const rng = random(arena ? 4118 : 4066);
  const unit = "unit",
    iron = "iron",
    cloth = "cloth",
    keg = "keg",
    stone = "stone",
    wheel = "wheel",
    band = "band",
    plank = "plank",
    wall = "wall";
  const fixed = [],
    stock = [];
  let shop = null,
    bundle = null,
    facade = null;
  function group(kind) {
    shop = { kind, box: new Box3(), chunks: [], id: stock.length };
    stock.push(shop);
  }
  const timber = 0x947254,
    coal = 0x514139,
    ironTint = 0xc9b9a3;
  function pile(geo, k, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    const node = { geo, values: [k, x, y, z, w, h, d, rx, ry, rz] };
    if (!shop) {
      fixed.push({ ...node, facade });
      return;
    }
    const chunk = bundle || { type: geo };
    if (!chunk.pieces) {
      const size = new V(w, h, d).multiplyScalar(0.5);
      if (geo === keg) size.set(w, h * 0.5, d);
      if (geo === wheel) size.set(w * 1.11, h * 1.11, d * 0.13);
      if (geo === stone) size.multiplyScalar(2);
      const start = new V(x, y, z);
      const rot = new Quaternion().setFromEuler(new Euler(rx, ry, rz, "YXZ"));
      const box = new Box3(size.clone().negate(), size.clone()).applyMatrix4(
        new Matrix4().makeRotationFromQuaternion(rot).setPosition(start),
      );
      Object.assign(chunk, { geo, size, start, rot, box, yaw: ry, pieces: [] });
      shop.box.union(box);
      shop.chunks.push(chunk);
    }
    chunk.pieces.push(node);
  }
  const palette = [0x862624, 0x305155, 0xcabc91, 0xd49754, 0x6c392b];
  function place(x, z, yaw) {
    let co = Math.cos(yaw),
      si = Math.sin(yaw);
    return (g, k, u, y, v, w, h, d, rx = 0, ry = 0, rz = 0) =>
      pile(g, k, x + co * u + si * v, y, z - si * u + co * v, w, h, d, rx, ry + yaw, rz);
  }
  function cask(put, u, v, y = 0, s = 1) {
    bundle = { type: "cask" };
    put(keg, 0xf1d5c0, u, y + 0.45 * s, v, 0.351 * s, 0.9 * s, 0.351 * s);
    for (let h of [0.129, 0.49, 0.877])
      put(
        band,
        ironTint,
        u,
        y + h * 0.9 * s,
        v,
        (h === 0.49 ? 0.366 : 0.338) * s,
        0.065 * s,
        (h === 0.49 ? 0.366 : 0.338) * s,
      );
    bundle = null;
  }
  function crate(put, u, v, y, s) {
    bundle = { type: "crate" };
    put(plank, 0xf4decf, u, y + 0.44 * s, v, s, s * 0.88, s * 0.89);
    for (let k of [-1, 1]) {
      put(unit, timber, u + s * 0.398 * k, y + 0.449 * s, v, s * 0.072, s * 0.918, s * 0.938);
      put(unit, coal, u, y + s * (0.44 + 0.339 * k), v + 0.454 * s, s * 1.036, s * 0.071, s * 0.06);
    }
    put(unit, timber, u, y + 0.449 * s, v + 0.503 * s, 1.12 * s, 0.059 * s, 0.06 * s, 0, 0, 0.67);
    bundle = null;
  }
  function cart(put) {
    put(plank, 0xc19973, 0, 0.81, 0, 2.49, 0.18, 1.37, 0, pi / 2, 0);
    put(unit, coal, 0, 0.706, 0, 0.13, 0.13, 2.12);
    for (let side of [-1, 1]) {
      for (let i = 0; i < 3; i++)
        put(unit, i === 0 ? coal : timber, 0, 0.88 + i * 0.186, side * 0.858, 2.614, 0.139, 0.074);
      for (let s of [-1, 1]) put(unit, coal, s * 1.07, 1.1, side * 0.914, 0.072, 0.674, 0.061);
      bundle = { type: "wheel" };
      put(wheel, 0x906d53, 0, 0.68, side * 1.06, 0.607, 0.607, 0.85);
      put(band, 0x807973, 0, 0.68, side * 1.08, 0.148, 0.27, 0.148, pi * 0.5);
      for (let k = 0; k < 5; k++)
        put(unit, timber, 0, 0.68, side * 1.042, 0.067, 1.166, 0.061, 0, 0, (k * pi) / 5);
      bundle = null;
      put(unit, timber, 2.02, 0.78, side * 0.63, 2.45, 0.087, 0.08, 0, 0, 0.091);
    }
    cask(put, 0.496, 0, 0.85, 0.9);
    crate(put, -0.499, 0.017, 0.87, 0.92);
  }
  function market(put, id) {
    let color = palette[id % palette.length];
    let w = 4.62;
    for (let k = 0; k < 9; k++) {
      let x = ((k - 4) * w) / 9,
        c = k % 3 ? color : 0xf3e7cd;
      put(cloth, c, x, 2.74, 1.065, w / 9 + 0.003, 0.064, 2.31, 0.307);
      put(cloth, c, x, 2.249, 2.141, w / 9 + 0.003, 0.244 + (k % 3) * 0.035, 0.061);
    }
    for (let side of [-1, 1]) {
      put(unit, timber, 2.21 * side, 1.245, 1.99, 0.092, 2.49, 0.092);
      put(unit, timber, 2.21 * side, 2.68, 1.061, 0.107, 0.095, 2.26, 0.307);
      put(unit, coal, 2.21 * side, 1.99, 1.63, 0.07, 0.071, 1.07, -0.88);
    }
    put(unit, timber, 0, 2.33, 2, 4.64, 0.078, 0.082);
    put(plank, 0xcdaf93, -0.2, 0.54, 1.39, 3.343, 1.012, 0.87);
    put(cloth, color, -0.23, 1.06, 1.44, 2.68, 0.063, 1.01);
    for (let i = 0; i < 19; i++) {
      let color = i < 6 ? 0xba582f : i < 12 ? 0x9c9c50 : 0xc4a65f;
      put(
        stone,
        color,
        -1.45 + i * 0.133,
        1.161 + rng() * 0.096,
        1.143 + rng() * 0.57,
        0.16,
        0.125,
        0.164,
        rng(),
        rng(),
        rng(),
      );
    }
    cask(put, 1.88, 1.41);
    crate(put, -2.44, 1.27, 0, 0.852);
  }
  // Most clutter sits at the outside of a building block, with clear lanes
  // through the intersection so speed and line of sight remain predictable.
  let choices = 0;
  for (let b of blocks) {
    if (b.tower || b.platform || Math.max(Math.abs(b.x), Math.abs(b.z)) > 111) continue;
    if (arena && Math.hypot(b.x, b.z) < 87) continue;
    for (let i = 0; i < 4; i++) {
      let a = (i * pi) / 2,
        s = Math.sin(a),
        c = Math.cos(a),
        len = i % 2 ? b.w : b.d,
        width = i % 2 ? b.d : b.w;
      let x = b.x + s * (len * 0.5 + 0.04),
        z = b.z + c * (len * 0.5 + 0.04);
      if (surface(x + s * 0.48, z + c * 0.48, 0.1)) continue;
      let put = place(x, z, a);
      for (let k = 0; k < 4; k++) {
        put(wall, 0xbab1a6, ((k - 1.5) * width) / 4, 0.045, 0.587, width / 4 - 0.016, 0.12, 1.192);
      }
      put(unit, 0x72685b, 0, 0.068, 1.202, width, 0.112, 0.085);
      const q = rng();
      let featured = Math.abs(x) < 13 && z > 24 && z < 58 && i % 2;
      if (choices++ % 17 === 4 || (featured && z < 44)) {
        group("stall");
        market(put, choices);
        shop = null;
      } else if (q < 0.124 || (featured && x > 0)) {
        group("cart");
        cart(place(x + s * 2.09, z + c * 2.09, a + 0.21 * (rng() - 0.5)));
        shop = null;
      } else if (q < 0.42) {
        group("crates");
        crate(put, 1.84, 0.61, 0.064, 1.01);
        if (q < 0.265) crate(put, 2.87, 0.61, 0.075, 0.819);
        group("barrel");
        cask(put, -2.06, 0.62, 0.071, 0.913 + rng() * 0.18);
        shop = null;
      } else if (q < 0.71) {
        facade = b;
        let y = b.h * 0.5;
        put(iron, 0xc3bbae, -2.39, y + 0.76, 0.7, 0.081, 0.069, 1.43);
        put(plank, 0xc3bbae, -2.36, y + 0.19, 0.83, 0.099, 0.754, 1.1);
        put(band, 0xe0b06f, -2.36, y + 0.19, 0.83, 0.211, 0.149, 0.211, 0, 0, pi / 2);
      }
      if (q > 0.81) {
        facade = b;
        let style = palette[choices % palette.length];
        put(cloth, style, 0, b.h * 0.737, 0.153, 0.81, b.h * 0.389, 0.13);
        for (let side of [-1, 1])
          put(unit, 0xba8956, 0.304 * side, b.h * 0.737, 0.228, 0.03, b.h * 0.376, 0.013);
      }
      facade = null;
    }
  }
  // Weathered edges of the old arena and small rubble piles along the streets.
  for (let i = 0; i < (arena ? 254 : 423); i++) {
    let ang = tau * rng(),
      r = 55 + 19 * rng();
    let x = arena
      ? Math.sin(ang) * r
      : Math.floor(rng() * 7 - 3) * 36 + (rng() < 0.5 ? -1 : 1) * (4 + 5 * rng());
    let z = arena ? Math.cos(ang) * r : rng() * 223 - 111;
    if (!arena && surface(x, z, 0.06)) continue;
    let size = rng() * 0.55 + 0.05;
    for (let j = 0; j < 6; j++) {
      let s = size * (0.55 + rng() * 0.42);
      pile(
        stone,
        j % 2 ? 0x84796c : 0x6e6150,
        x + rng() * 2,
        s * 0.28,
        z + rng() * 2,
        s,
        0.36 * s,
        s * 0.66,
        rng(),
        rng(),
        rng(),
      );
    }
  }

  return { fixed, stock };
}
export const market = furnish();
