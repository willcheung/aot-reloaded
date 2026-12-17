import { fragmentShapes } from "../render/fragments.js";
import * as T from "three";
import { random, clamp, pi } from "../shared.mjs";
import { topAt, floorLevels } from "./ward.mjs";

const shale = [0xc4ac93, 0xeddbb9, 0xa8988a, 0x947d74, 0xe4d8c7, 0xc6b5a4],
  tile = [0xde9f92, 0xf4dac0, 0xfdf5e8, 0xead3bc, 0xcda9ae],
  timber = [0xa18b79, 0xffefcc, 0xbfa085, 0xe4baa3, 0x998477];

// Clamp only the top course of vertices. The windows and lintels below
// the break retain exactly their original size and texture coordinates.
function lowerFloors(facade, fraction) {
  const cap = fraction - 0.5;
  const geo = facade.clone();
  const { position, uv } = geo.attributes;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    if (y > cap) {
      position.setY(i, cap);
      uv.setY(i, uv.getY(i) - 0.494 * (y - cap));
    }
  }
  return geo;
}

export function damagedStreets(scene, parts, facades) {
  const none = new T.Matrix4().makeTranslation(0, -900, 0),
    post = new T.Matrix4(),
    d = new T.Object3D(),
    color = new T.Color();
  const fixed = new Set();
  const paint = new T.MeshStandardMaterial({ roughness: 0.98 });
  const { stone: rubble, beam, joist, clay, brick } = fragmentShapes();
  const decks = new T.BoxGeometry(),
    fronts = new Map();
  function front(type, ratio) {
    const key = type + ":" + ratio;
    if (!fronts.has(key)) {
      const geometry = lowerFloors(facades[type], ratio);
      geometry.userData.paint = facades[type].userData.paint;
      fronts.set(key, geometry);
    }
    return fronts.get(key);
  }
  const pools = new Map();
  function stamp(geometry, matrix, c) {
    let pool = pools.get(geometry);
    if (!pool) {
      pool = { meshes: [], count: 0, size: geometry === decks ? 256 : geometry.userData.paint ? 256 : 16 };
      pools.set(geometry, pool);
    }
    const index = Math.floor(pool.count / pool.size),
      id = pool.count++ % pool.size;
    if (!pool.meshes[index]) {
      const m = new T.InstancedMesh(geometry, geometry.userData.paint || paint, pool.size);
      m.receiveShadow = m.castShadow = true;
      m.count = 0;
      pool.meshes.push(m);
      scene.add(m);
    }
    const m = pool.meshes[index];
    m.visible = true;
    m.count = id + 1;
    m.setMatrixAt(id, matrix);
    m.setColorAt(id, color.set(c));
  }
  function piece(geo, c, x, y, z, w, h, l, rx = 0, ry = 0, rz = 0) {
    d.position.set(x, y, z);
    d.scale.set(w, h, l);
    d.rotation.set(rx, ry, rz, "YXZ");
    d.updateMatrix();
    stamp(geo, d.matrix, c);
  }
  function alter(b, damage) {
    const stage = damage?.stage || 0;
    for (const { mesh, index, matrix, part } of parts.get(b) || []) {
      let mat = matrix;
      if (b.tower) {
        if (stage >= 2 && part > damage.course) mat = none;
      } else if ((stage >= 2 && (part === "roof" || part?.fixture)) || last?.broken.has(part)) mat = none;
      if (!b.tower && damage?.course < 3) {
        if (
          part === "base" ||
          (part === "lamps" && damage.course > 0) ||
          ((part === "middle" || part === "balcony") && damage.course > 1)
        )
          mat = matrix;
        else if (part === "post") {
          mat = post.copy(matrix);
          mat.elements[5] *= floorLevels[damage.course];
          mat.elements[13] = floorLevels[damage.course] * b.h * 0.5;
        } else mat = none;
      }
      mesh.setMatrixAt(index, mat);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  function dressTower(original, b, h, rand, pick, face) {
    const { x, z, course, stage } = b;
    // Crushed pale courses and dark mortar on the actual contact face.
    const extent = (b.w - 1.8) * 0.5;
    const center = clamp(
      Math.abs(b.normal.x) > Math.abs(b.normal.z)
        ? (b.point.z - z) * -Math.sign(b.point.x - x)
        : (b.point.x - x) * Math.sign(b.point.z - z),
      -extent,
      extent,
    );
    const impact = clamp(b.point.y, 0.9, Math.min(h, original.h * floorLevels[2]) - 0.6);
    for (let i = 0; i < 14 + stage * 5; i++) {
      const phi = rand() * pi * 2;
      const width = 0.15 + rand() * 0.34;
      const radius = rand() * (0.52 + stage * 0.31);
      const offset = clamp(center + Math.sin(phi) * radius, -extent, extent);
      const y = impact + Math.cos(phi) * radius * 0.8;
      if (y < 0.22 || y > Math.min(h, original.h * floorLevels[2]) - 0.12) continue;
      face(
        rubble,
        radius < 0.37 ? 0x3a302c : pick(shale),
        offset,
        y,
        0.04,
        width,
        width * 0.64,
        0.12 + rand() * 0.27,
        rand(),
        rand(),
        rand(),
      );
    }
    if (stage >= 2) {
      // A ragged rim with a dark exposed deck. Broken column ends stay
      // attached to the surviving course, with slate among the stone.
      piece(decks, 0x433632, x, h - 0.27, z, b.w - 0.83, 0.48, b.d - 0.83);
      for (let side = 0; side < 4; side++) {
        const yaw = (side * pi) / 2;
        const v = Math.sin(yaw),
          u = Math.cos(yaw);
        for (let j = 0; j < 10; j++) {
          const off = (j - 4.5) * 0.78;
          const height = 0.16 + Math.pow(rand(), 2) * 1.09;
          piece(
            brick,
            pick(shale),
            x + off * u + 3.83 * v,
            h + height * 0.39,
            z - off * v + 3.83 * u,
            0.85,
            height,
            0.79,
            rand() * 0.21,
            yaw,
            rand() * 0.29,
          );
        }
      }
      for (let i = 0; i < 54; i++) {
        const size = 0.21 + rand() ** 1.6 * 0.92;
        piece(
          i % 4 ? rubble : clay,
          i % 4 ? pick(shale) : 0x576474,
          x + (rand() - 0.5) * 7.41,
          h + size * 0.15,
          z + (rand() - 0.5) * 7.41,
          size,
          size * 0.67,
          size * 0.81,
          rand(),
          rand() * pi,
          rand() * 0.74,
        );
      }
      for (let i = 0; i < 5; i++) {
        const angle = (rand() - 0.5) * 0.39,
          length = 1.95 + rand() * 3.1;
        piece(
          beam,
          pick(timber),
          x + (rand() - 0.5) * 5.32,
          h + 0.15 + Math.abs(angle) * length * 0.49,
          z + (rand() - 0.5) * 5,
          length,
          0.22,
          0.25,
          rand(),
          rand() * pi,
          angle,
        );
      }
    }
    for (const pile of b.spill || []) {
      for (let i = 0; i < 36; i++) {
        const px = pile.x + pile.w * (rand() - 0.5),
          pz = pile.z + pile.d * (rand() - 0.5);
        const size = 0.18 + rand() ** 2 * (1.11 - 0.18 * course);
        piece(
          i % 4 ? rubble : brick,
          pick(shale),
          px,
          topAt(pile, px, pz) * 0.83,
          pz,
          size,
          size * 0.88,
          size * 0.81,
          rand(),
          rand() * pi,
          rand(),
        );
      }
    }
  }
  function dress(original, b) {
    const { x, z, w, d: depth, point, normal, stage } = b;
    const h = original.h * floorLevels[b.course];
    const rand = random(Math.floor(x * 57831 + z * 137 + 40));
    const pick = (arr) => arr[Math.floor(rand() * arr.length)];
    const sideX = Math.abs(point.x - x) / w > Math.abs(point.z - z) / depth;
    const side = Math.sign((sideX ? point.x - x : point.z - z) || 1);
    const yaw = sideX ? (pi / 2) * side : side < 0 ? pi : 0;
    const u = Math.cos(yaw),
      v = Math.sin(yaw);
    const half = (sideX ? depth : w) * 0.5,
      edge = (sideX ? w : depth) * 0.5 - (b.tower ? 0.21 : 0);
    const center = clamp((point.x - x) * u - (point.z - z) * v, 0.8 - half, half - 0.8);
    const face = (geo, c, l, y, f, a, t, b, rx = 0, ry = 0, rz = 0) =>
      piece(geo, c, x + u * l + v * (edge + f), y, z - v * l + u * (edge + f), a, t, b, rx, yaw + ry, rz);

    // Splits fan out from the contact. Stay on the struck wall even when
    // the hit is high on its gable. A few pale chips expose broken plaster.
    const faceTop = b.tower ? Math.min(h, original.h * floorLevels[2]) : h;
    const height = clamp(point.y, Math.min(h * 0.72, 2.4), faceTop - 0.14);
    for (let arm = 0; arm < 3 + stage; arm++) {
      let l = center,
        y = height;
      const direction = (arm % 2 ? 1 : -1) * (0.16 + rand() * 0.9),
        sense = arm === 2 && height < h - 1 ? 1 : -1;
      for (let j = 0; j < 6; j++) {
        const dl = direction * (0.24 + rand() * 0.5) + (rand() - 0.5) * 0.38,
          dy = sense * (0.23 + rand() * 0.55);
        if (Math.abs(l + dl) > half || y + dy < 0.26 || y + dy > faceTop) break;
        const width = (1 - j / 7) * (0.1 + rand() * 0.075);
        face(
          decks,
          0x291f1a,
          l + dl * 0.5,
          y + dy * 0.5,
          0.029,
          width,
          Math.hypot(dl, dy) + 0.05,
          0.051,
          0,
          0,
          Math.atan2(-dl, dy),
        );
        if (j === 0 || rand() < 0.26)
          face(rubble, pick(shale), l, y, 0.013, width * 2.1, width * 2.7, 0.15, rand(), 0, rand());
        l += dl;
        y += dy;
      }
    }
    if (b.tower) {
      dressTower(original, b, h, rand, pick, face);
      return;
    }
    if (stage === 1) {
      if (normal.y > 0.12) {
        const cross = b.axis === "x",
          slope = Math.atan((2 * b.rise) / (cross ? w : depth));
        for (let j = 0; j < 13; j++) {
          const a = clamp(point.x + (rand() - 0.5) * 2.5, x - w * 0.48, x + w * 0.48),
            c = clamp(point.z + (rand() - 0.5) * 2.5, z - depth * 0.48, z + depth * 0.48);
          const rot = Math.sign(cross ? a - x : c - z) * slope;
          piece(
            clay,
            j % 4 ? 0x402b22 : pick(tile),
            a,
            topAt(b, a, c) + 0.17,
            c,
            0.27 + rand() * 0.32,
            0.151,
            0.38 + rand() * 0.38,
            cross ? 0 : rot,
            0.14 * rand(),
            cross ? -rot : 0,
          );
        }
      }
    } else {
      if (b.course < 3) {
        const mat = parts.get(original).find((part) => part.part === "face").matrix;
        stamp(
          front(b.type, floorLevels[b.course]),
          mat,
          new T.Color(1, 0.97, 0.94).multiplyScalar(b.tone * 0.83),
        );
      }
      // The dark ceiling below the snapped joists closes the cut section.
      piece(decks, 0x2e211c, x, h - 0.26, z, w, 0.37, depth);
      for (let j = 0; j < 13; j++) {
        const off = ((j - 6) * w) / 13;
        piece(
          joist,
          pick(timber),
          x + off,
          h - 0.055,
          z,
          0.19,
          0.185,
          depth + rand() * 0.49,
          0,
          0,
          (rand() - 0.5) * 0.067,
        );
      }
      for (let j = 0; j < 17; j++) {
        const size = (0.21 + rand() * 0.73) * w;
        piece(
          beam,
          pick(timber),
          x + (w - size) * (rand() - 0.5),
          h + 0.043,
          z + ((j - 8) * depth) / 17,
          size,
          0.08,
          depth / 17 - 0.029,
          (rand() - 0.5) * 0.09,
          (rand() - 0.5) * 0.047,
        );
      }
      for (let s of [-1, 1]) {
        piece(decks, 0x433027, x, h - 0.147, z + s * depth * 0.5, w + 0.35, 0.28, 0.18);
        piece(decks, 0x433027, x + s * w * 0.5, h - 0.147, z, 0.18, 0.28, depth + 0.1);
        if (b.crush) continue;
        // Distinct fragments of masonry, deepest on the unstruck side.
        for (let i = 0; i < 24; i++) {
          const end = i < 12,
            t = ((i % 12) - 5.5) / 12;
          const a = x + (end ? t * w : s * (w * 0.5 - 0.22)),
            c = z + (end ? s * (depth * 0.5 - 0.22) : t * depth);
          const dist = clamp(Math.hypot(a - point.x, c - point.z) / 8, 0.06, 1);
          const tall = 0.15 + dist * rand() * (stage === 3 ? 1.4 : 0.83);
          piece(
            brick,
            pick(shale),
            a,
            h + tall * 0.39 - 0.09,
            c,
            end ? w / 11.94 : 0.48,
            tall,
            end ? 0.48 : depth / 11.94,
            rand() * 0.18,
            rand() * 0.13,
            rand() * 0.14,
          );
        }
      }
      if (b.crush) return;
      for (const r of b.spill || []) {
        const turn = r.axis === "x" ? pi / 2 : 0;
        const len = turn ? r.d : r.w;
        const span = turn ? r.w : r.d;
        // Interlock larger blocks under a broken layer of plaster and
        // joists. The width and crest match District's walkable ridge.
        for (let i = 0; i < 68; i++) {
          const u = (((i % 11) - 5) * len) / 11 + (rand() - 0.5) * 0.23;
          const v = (((Math.floor(i / 11) % 6) - 2.5) * span) / 6 + (rand() - 0.5) * 0.16;
          const a = r.x + (turn ? v : u),
            c = r.z + (turn ? u : v);
          const high = topAt(r, a, c);
          piece(
            i % 3 ? brick : rubble,
            pick(shale),
            a,
            high * 0.46,
            c,
            0.64 + rand() * 0.36,
            high * 1.15,
            0.49 + rand() * 0.25,
            (rand() - 0.5) * 0.37,
            turn + rand() * 0.65,
            (rand() - 0.5) * 0.42,
          );
          if (i % 2 === 0)
            piece(
              clay,
              pick(tile),
              a,
              high,
              c,
              0.23 + rand() * 0.33,
              0.071,
              0.24 + rand() * 0.22,
              (rand() - 0.5) * 0.64,
              rand() * pi,
              (rand() - 0.5) * 0.73,
            );
        }
        for (let i = -1; i <= 1; i++) {
          const u = i * len * 0.31;
          const v = (rand() - 0.5) * 0.54;
          piece(
            beam,
            pick(timber),
            r.x + (turn ? v : u),
            r.rise + 0.079,
            r.z + (turn ? u : v),
            1.62 + rand() * 1.28,
            0.19,
            0.23,
            rand() * 0.45,
            turn + (rand() - 0.5) * 0.8,
            (rand() - 0.5) * 0.26,
          );
        }
      }
      for (let j = 0; j < 128; j++) {
        const a = x + (rand() - 0.5) * (w - 1),
          c = z + (rand() - 0.5) * (depth - 1);
        const size = 0.12 + rand() ** 2 * 0.76;
        if (j % 4 === 0)
          piece(
            rubble,
            pick(shale),
            a,
            h + 0.11,
            c,
            size * 1.3,
            size * 0.78,
            size * 0.93,
            rand(),
            rand() * pi,
            rand(),
          );
        else
          piece(
            clay,
            pick(tile),
            a,
            h + 0.134 + rand() * 0.127,
            c,
            0.26 + rand() * 0.44,
            0.072 + rand() * 0.054,
            0.23 + rand() * 0.387,
            rand() * 0.86,
            rand() * pi,
            (rand() - 0.5) * 0.67,
          );
      }
      for (let j = 0; j < 9; j++) {
        const a = x + (rand() - 0.5) * (w - 2),
          c = z + (rand() - 0.5) * (depth - 1.8),
          length = 1.35 + rand() * 3.5,
          angle = (rand() - 0.5) * 0.63;
        piece(
          beam,
          pick(timber),
          a,
          h + 0.17 + Math.abs(Math.sin(angle)) * length * 0.5,
          c,
          length,
          0.16 + rand() * 0.14,
          0.23,
          rand(),
          rand() * pi,
          angle,
        );
      }
    }
    for (let i = 0; i < stage * 16; i++) {
      const size = 0.12 + rand() ** 2 * 0.27 * stage;
      const base = 0.21 + Math.abs(rand() - 0.5) ** 2 * 2.61 * stage;
      face(
        i % 3 ? rubble : clay,
        pick(i % 3 ? shale : tile),
        clamp(center + (rand() - 0.5) * stage * 3, -half, half),
        size * 0.18 + 0.1,
        base,
        size,
        size * 0.6,
        size * 0.86,
        rand(),
        rand() * pi,
        rand() * 0.67,
      );
    }
  }
  let last = null,
    revision = 0;
  return function update(district = null) {
    const version = district?.version || 0;
    if (last === district && revision === version) return false;
    last = district;
    revision = version;
    const affected = new Set(district?.changed.keys());
    if (district) for (const f of district.broken) affected.add(f.owner);
    for (const b of fixed) if (!affected.has(b)) alter(b, null);
    fixed.clear();
    for (const b of affected) {
      alter(b, district.changed.get(b));
      fixed.add(b);
    }
    for (const pool of pools.values()) {
      pool.count = 0;
      for (const m of pool.meshes) m.visible = false;
    }
    if (district) {
      for (const [b, damage] of district.changed) dress(b, damage);
      for (const cap of district.broken) {
        if (district.changed.get(cap.owner)?.stage >= 2) continue;
        // Broken courses remain embedded in the pitch, not suspended at the
        // former height of the chimney pots.
        const { x, z, owner } = cap;
        for (let i = -1; i <= 1; i++) {
          const u = x + i * 0.19,
            v = z - i * 0.16;
          piece(
            cap.fixture === "chimney" ? brick : clay,
            shale[i + 2],
            u,
            topAt(owner, u, v),
            v,
            0.39,
            0.23 + 0.11 * (1 - i),
            0.36,
            0,
            i * 0.34,
            0.22,
          );
        }
      }
    }
    for (const pool of pools.values())
      for (const m of pool.meshes)
        if (m.visible) {
          m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
          m.computeBoundingSphere();
        }
    return true;
  };
}
