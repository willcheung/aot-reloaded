import { Color, Matrix4 } from "three";
import { clamp, smooth } from "../shared.mjs";
import { moveInstance } from "./instances.js";

// Only loose material yields. Lower a projecting timber around its
// untouched end, and press individual tiles down to the sloping sole.
// The supporting deck and the height field stay exactly where the foot
// solver found them. Work on the existing instanced meshes.
const ink = new Color(),
  transform = new Matrix4();
function sample(pad, piece, end) {
  const { a, b, radius } = pad;
  const v = piece.base.elements;
  const x = v[12] + end * v[0] - a.x,
    z = v[14] + end * v[2] - a.z;
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const s = clamp((x * dx + z * dz) / Math.max(1e-6, dx * dx + dz * dz), 0, 1);
  const r = Math.hypot(x - s * dx, z - s * dz);
  const height = a.y + s * (b.y - a.y);
  const gap = v[13] + v[1] * end + 0.5 * (Math.abs(v[5]) + Math.abs(v[9])) - height;
  if (r > radius * 1.7 + 0.43 || gap < -0.56 || gap > 1.6) return;
  const across = smooth((radius + 0.24 - r) / 0.35);
  const drop = across * clamp(gap - 0.056, 0, piece.beam ? 1.25 : 0.34);
  const shade = 0.7 * smooth((radius * 1.7 + 0.43 - r) / (radius + 0.49)) * smooth((gap + 0.56) / 0.44);
  if (end <= 0) piece.left = Math.max(piece.left, drop);
  if (end >= 0) piece.right = Math.max(piece.right, drop);
  piece.shade = Math.max(piece.shade, shade);
}

function imprint(pad, pieces) {
  const { a, b, radius } = pad;
  const result = [];
  const margin = radius * 1.7 + 3.1;
  const minX = Math.min(a.x, b.x) - margin,
    maxX = Math.max(a.x, b.x) + margin;
  const minZ = Math.min(a.z, b.z) - margin,
    maxZ = Math.max(a.z, b.z) + margin;
  for (const p of pieces) {
    const { x, z } = p;
    if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
    if (!p.base) {
      p.base = new Matrix4();
      p.mesh.getMatrixAt(p.id, p.base);
    }
    p.left = p.right = p.shade = 0;
    sample(pad, p, 0);
    if (p.beam) {
      sample(pad, p, -0.5);
      sample(pad, p, 0.5);
    }
    if (p.shade || p.left || p.right) result.push({ piece: p, left: p.left, right: p.right, shade: p.shade });
  }
  return result;
}

export function settledDebris() {
  const pieces = [],
    changed = new Set();
  let cache = new WeakMap();
  return {
    reset() {
      pieces.length = 0;
      cache = new WeakMap();
      changed.clear();
    },
    add(mesh, id, matrix, beam, paint) {
      const { elements: v } = matrix;
      pieces.push({
        mesh,
        id,
        beam,
        x: v[12],
        z: v[14],
        paint: paint.getHex(),
        depression: 0,
        tilt: 0,
        last: 0,
        dark: 0,
      });
    },
    apply(district) {
      if (!district?.footprints?.size) return;
      for (const pad of district.footprints.values()) {
        let entries = cache.get(pad);
        if (!entries) {
          entries = imprint(pad, pieces);
          cache.set(pad, entries);
        }
        const weight = smooth((district.clock - pad.at) / 0.068);
        const contact = 1 - smooth((district.clock - pad.last) / 0.14);
        if (!contact && entries.finished) continue;
        for (const { piece: p, left, right, shade } of entries) {
          const a = Math.max(p.depression - 0.5 * p.tilt, left * weight);
          const b = Math.max(p.depression + 0.5 * p.tilt, right * weight);
          const depth = 0.5 * (a + b),
            tilt = b - a;
          if (Math.abs(depth - p.depression) > 0.0005 || Math.abs(tilt - p.tilt) > 0.0005) {
            transform.copy(p.base);
            transform.elements[13] -= depth;
            transform.elements[1] -= tilt;
            moveInstance(p.mesh, p.id, transform);
            p.depression = depth;
            p.tilt = tilt;
          }
          p.dark = Math.max(p.dark, weight * shade * contact);
          changed.add(p);
        }
        entries.finished = !contact;
      }
      for (const p of changed) {
        if (Math.abs(p.dark - p.last) > 0.002) {
          p.mesh.setColorAt(p.id, ink.setHex(p.paint).multiplyScalar(1 - p.dark));
          p.mesh.instanceColor.needsUpdate = true;
          p.last = p.dark;
        }
        // Two pads may cross the same cell. Keep the previous
        // shade in the work set until it has been lifted completely.
        if (!p.last) changed.delete(p);
        p.dark = 0;
      }
    },
  };
}
