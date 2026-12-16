import { trees, plant, stemRadius, parapets, scatterStones } from "./grove.mjs";
import { damagedStreets } from "./ruins.js";
import { frontage, streetlife, moveCargo } from "./streetlife.js";
import * as T from "three";
import { blocks, launch, arcade, roofs, designRoof, outskirts, fortification } from "./ward.mjs";
import { lerp, V, pi, tau, random } from "../shared.mjs";
import { textures } from "../render/assets.js";
import { windowlight } from "../render/windowlight.js";

const wood = 0x584541,
  dark = 0x3e3533,
  limestone = 0xc4b6a2,
  lead = 0x586269,
  brick = 0x914c36,
  bronze = 0xb88850;
// Street canopies use crossing cards. Treat branches between the lens
// and the scout as foreground, retaining the silhouette at the edges.
// The trunk, physical contacts and the shadow pass are unchanged.
function canopyClearance(material, sight) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.scoutSight = { value: sight };
    shader.fragmentShader =
      "uniform vec3 scoutSight;\n" +
      shader.fragmentShader.replace(
        "#include <alphatest_fragment>",
        `#include <alphatest_fragment>
       float reach = -scoutSight.z;
       if (reach > 0. && vViewPosition.z < reach) {
         float z = vViewPosition.z;
         float t = z/reach;
         vec3 separation = vViewPosition + t*scoutSight;
         float r = length(separation.xy * vec2(1.,.69));
         float aperture = 1.-smoothstep(.52+.35*t,1.14+1.3*t,r);
         float nearBranch = 1.-smoothstep(.92,3.84,z);
         float cut = max(nearBranch,aperture)*(1.-smoothstep(.95,1.,t));
         float pattern = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
         if (cut>pattern) discard;
       }`,
      );
  };
}
export function buildCity(scene, arena = false, dusk = { value: 0 }, sight = new V()) {
  let rand = random(arena ? 131113 : 173548418);
  const list = new Map(),
    white = new T.MeshStandardMaterial({ roughness: 0.96 }),
    unit = new T.BoxGeometry(),
    cyl = new T.CylinderGeometry(1, 1, 1, 8),
    spire = new T.ConeGeometry(1, 1, 8),
    stone = new T.DodecahedronGeometry(1, 0);
  const dummy = new T.Object3D(),
    col = new T.Color();
  // Only the changing pieces need saved transforms. Plinths, lamps and
  // the distant skyline never leave the original batches.
  const pieces = new Map();
  let owner = null,
    part = "";
  function instance(geo, color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    let batch = list.get(geo);
    if (!batch) {
      batch = [];
      list.set(geo, batch);
    }
    dummy.position.set(x, y, z);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(rx, ry, rz, "YXZ");
    dummy.updateMatrix();
    batch.push({ m: dummy.matrix.clone(), c: col.set(color).clone(), owner, part });
  }
  const box = (...args) => instance(unit, ...args);
  const atlas = textures.masonry;
  function tile(index, map = atlas, geo = new T.BoxGeometry()) {
    let uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      let u = uv.getX(i),
        v = uv.getY(i);
      uv.setXY(i, (index % 2) * 0.5 + 0.003 + u * 0.494, (index < 2 ? 0.5 : 0) + 0.003 + v * 0.494);
    }
    geo.userData.paint = new T.MeshStandardMaterial({ map, roughness: 0.95, bumpMap: map, bumpScale: 0.052 });
    return geo;
  }
  const facades = [0, 1, 2, 3].map((i) => tile(i, textures.facade, frontage(i)));
  facades.forEach((wall, type) => windowlight(wall.userData.paint, type, dusk));
  const roof = tile(0),
    wall = tile(1),
    paving = tile(2),
    spireBase = tile(3),
    top = tile(1, atlas, new T.CylinderGeometry(1, 1, 1, 16));
  const ledge = (...a) => instance(wall, ...a),
    road = (...a) => instance(paving, ...a);
  const wedge = new T.BufferGeometry();
  let wedges = new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0, 1, 0]);
  wedge.setAttribute("position", new T.BufferAttribute(wedges, 3));
  wedge.setAttribute("uv", new T.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
  wedge.computeVertexNormals();
  tile(1, atlas, wedge);
  let chimneys = [],
    flags = [];
  const lights = new T.BoxGeometry();
  lights.userData.paint = new T.MeshBasicMaterial({ color: 0xffac52 });
  function home(b, far = false) {
    let { x, z, w, d, h, rise, axis, type, tone } = b,
      swap = axis === "x",
      len = swap ? d : w,
      width = swap ? w : d;
    let yaw = swap ? pi * 0.5 : 0,
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    let color = new T.Color(1, 0.97, 0.94).multiplyScalar(tone);
    part = "face";
    instance(facades[type], color, x, h / 2, z, w, h, d);
    part = "";
    // Joined plinths and deep eaves cast contact shadows over each facade.
    if (!far) {
      part = "base";
      ledge(0xa7a4a0, x, 0.18, z, w + 0.29, 0.36, d + 0.29);
      for (let floor of [0.365, 0.69, 1]) {
        part = floor === 1 ? "roof" : floor > 0.62 ? "upper" : "middle";
        box(floor === 1 ? wood : 0x8e7965, x, h * floor - 0.09, z, w + 0.145, 0.138, d + 0.145);
      }
    }
    part = "roof";
    let local = (u, v, y, gw, gh, gd, g, k, rx = 0, ry = 0, rz = 0) =>
      instance(g, k, x + c * u + s * v, y, z - s * u + c * v, gw, gh, gd, rx, yaw + ry, rz);
    const detail = far ? null : arena ? designRoof(b, rand) : roofs.get(b);
    const tint = detail?.tint ?? [1, 0.87 + rand() * 0.13, 0.8 + rand() * 0.2, 0.63 + rand() * 0.44];
    let rcol = new T.Color(tint[0], tint[1], tint[2]).multiplyScalar(tint[3]);
    if (b.type === 3 && Math.sin(x * z) > 0.13) rcol.multiply(new T.Color(0.32, 0.55, 0.76));
    let half = width / 2 + 0.32,
      angle = Math.atan(rise / half),
      span = Math.hypot(half, rise);
    let n = far ? 1 : 2;
    for (let side of [-1, 1]) {
      local(0, side * (width * 0.5 + 0.19), h - 0.086, len + 0.47, 0.19, 0.23, unit, dark);
      local(side * len * 0.5, 0, h, width, rise, 1, wedge, 0xddd0b9, 0, (side * pi) / 2);
      for (let j = 0; j < n; j++) {
        let length = (len + 0.73) / n;
        local(
          (j - (n - 1) * 0.5) * length,
          side * half * 0.5,
          h + rise * 0.5 - 0.025,
          length + 0.012,
          0.144,
          span + 0.04,
          roof,
          rcol,
          angle * side,
        );
      }
      if (far) continue;
      local(side * len * 0.5, 0, h + rise * 0.45, 0.15, rise * 0.96, 0.14, unit, wood);
      for (let f of [-1, 1]) {
        local(
          side * (len * 0.5 + 0.048),
          width * 0.25 * f,
          h + rise * 0.46,
          0.18,
          0.195,
          span + 0.08,
          unit,
          dark,
          angle * f,
        );
        part = "post";
        local(side * len * 0.486, width * 0.486 * f, h * 0.5, 0.16, h, 0.16, unit, wood);
        part = "roof";
      }
      const dormer = detail.dormers.find((window) => window.side === side);
      if (dormer) {
        part = dormer;
        const { u, v } = dormer;
        local(u, v, h + rise * 0.43, 1.6, 1.44, 1.19, wall, 0xf2eada);
        local(u, v + side * 0.605, h + rise * 0.48, 0.84, 0.91, 0.062, unit, 0x302829);
        local(u, v + side * 0.653, h + rise * 0.48, 0.064, 1, 0.051, unit, wood);
        local(u, v, h + rise * 0.43 + 0.816, 1.84, 0.177, 1.78, roof, rcol, side * 0.2);
        part = "roof";
      }
    }
    local(0, 0, h + rise + 0.055, 0.158, len + 0.859, 0.158, cyl, brick, 0, 0, pi / 2);
    if (far) return;
    const { u, v } = detail.chimney,
      cy = detail.chimney.h - 0.555;
    part = detail.chimney;
    local(u, v, (cy + h) * 0.5, 0.67, cy - h, 0.88, wall, 0xb6a898);
    local(u, v, cy, 0.82, 0.28, 1.021, unit, wood);
    for (let s of [-1, 1]) {
      local(u, v + 0.23 * s, cy + 0.29, 0.168, 0.52, 0.168, cyl, brick);
      local(u, v + 0.23 * s, cy + 0.5, 0.21, 0.107, 0.21, cyl, dark);
    }
    if (detail.smoke)
      chimneys.push(
        Object.assign(new V(detail.chimney.x, cy + 0.65, detail.chimney.z), { cap: detail.chimney }),
      );
    part = "lamps";
    if (Math.abs(x) < 117 && Math.abs(z) < 117) {
      for (let side of [-1, 1]) {
        if (Math.cos(x * z + side) > -0.41) {
          let offset = Math.sin(z + x * 7) > 0 ? 1 : -1,
            px = x + offset * w * 0.244;
          let face = z + side * (d * 0.5 + 0.18);
          box(wood, px, h * 0.26, face, 0.095, 0.12, 0.63);
          let zy = face + 0.29 * side;
          box(dark, px, h * 0.26 - 0.14, zy, 0.31, 0.11, 0.31);
          instance(lights, 0xffcc95, px, h * 0.26 - 0.336, zy, 0.217, 0.361, 0.208);
          box(wood, px, h * 0.26 - 0.514, zy, 0.26, 0.079, 0.245);
        }
      }
    }
    part = "balcony";
    if (detail.balcony) {
      let e = z + d * 0.5 + 0.53;
      ledge(0xcdb69a, x, h * 0.394, e, 3.82, 0.28, 1.2);
      for (let l = 0; l <= 8; l++) box(dark, x + (l - 4) * 0.45, h * 0.394 + 0.53, e + 0.51, 0.041, 1, 0.041);
      box(dark, x, h * 0.394 + 1.02, e + 0.51, 3.74, 0.057, 0.061);
    }
    part = "";
  }
  function church({ x, z, h, rise }) {
    for (let i = 0; i < 3; i++)
      instance(i === 1 ? wall : spireBase, 0xe6ded0, x, (h * (i + 0.5)) / 3, z, 8.2, h / 3, 8.2);
    for (let i of [0.05, 0.32, 0.67, 0.985]) {
      ledge(0xcebbb4, x, h * i, z, 8.9, 0.61, 8.9);
      box(dark, x, h * i - 0.42, z, 8.79, 0.24, 8.79);
    }
    for (let a of [-1, 1])
      for (let b of [-1, 1]) {
        let u = x + 4.04 * a,
          v = z + 4.04 * b;
        ledge(0xe5d6c3, u, h * 0.5, v, 0.88, h, 0.88);
        ledge(0xe5d6c3, u, h + 1.25, v, 1.15, 2.5, 1.15);
        instance(spire, lead, u, h + 4.5, v, 1.07, 4.6, 1.07);
      }
    instance(top, 0xbeab97, x, h + 0.54, z, 4.3, 1.12, 4.3);
    instance(spire, 0x43575e, x, h + rise / 2 + 1, z, 4.75, rise, 4.75);
    instance(cyl, bronze, x, h + rise + 0.99, z, 0.099, 4.61, 0.099);
    instance(stone, bronze, x, h + rise + 0.9, z, 0.48, 0.49, 0.48);
    for (let side of [-1, 1]) {
      let y = h * 0.75;
      box(wood, x, y, z + side * 4.52, 6.34, 0.143, 0.159);
      for (let s of [-1, 1]) flags.push({ x: x + s * 2.65, z: z + side * 4.51, y, w: 1.16, h: 8.2 });
    }
  }
  function terrace() {
    let x = 0,
      z = 65.5,
      h = launch.y;
    instance(facades[3], 0xf7efe8, x, h * 0.5 - 0.15, z, 13.45, h - 0.3, 12.4);
    ledge(0xffffff, x, h - 0.38, z, 13.92, 0.43, 12.83);
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++) road(0xf9eddd, i * 2.7, h - 0.12, z + 2.48 * j, 2.701, 0.24, 2.481);
    parapets(h, ledge);
    // Chips along the broken edge.
    for (let i = 0; i < 64; i++) {
      let x = (rand() > 0.5 ? -1 : 1) * (1.43 + rand() * 4.6),
        r = 0.021 + rand() * 0.054;
      instance(stone, 0x776558, x, h + 0.011, 60 + rand() * 1.2, r, r * 0.49, r * 0.75, rand(), rand() * pi);
    }
  }
  function ramparts() {
    const { segments, radius, height, depth } = fortification;
    for (let i = 0; i < segments; i++) {
      let yaw = (i * tau) / segments,
        ca = Math.cos(yaw),
        sa = Math.sin(yaw);
      let h = height + Math.floor(rand() * 2);
      let at = (u, v, y, w, d, l, geo, c) =>
        instance(geo, c, ca * u + sa * v, y, -sa * u + ca * v, w, d, l, 0, yaw);
      let col = 0xcec9b8;
      for (let k = 0; k < 3; k++) at(0, -radius, ((k + 0.5) * h) / 3, 13.13, h / 3, depth, wall, col);
      at(6, -180, 24.56, 1.13, 49.12, 3.46, wall, 0xacaa99);
      at(0, -183, 49.97, 13.12, 1.05, 9.41, wall, 0xaba69c);
      at(0, -183, 48.93, 13.12, 0.37, 8.74, unit, 0x605550);
      for (let j = -2; j <= 2; j++) at(j * 2.55, -180, h + 0.65, 1.65, 1.3, 1.21, wall, col);
      if (i % 9 === 0) {
        at(0, -178, 27.1, 10.8, 54, 10.9, wall, 0xded2bc);
        at(0, -178, 54, 12, 0.61, 12, wall, 0xfce8cc);
        at(0, -178, 55.42, 8.8, 3.1, 8.8, spireBase, 0xc2b39a);
        at(0, -178, 59, 7.21, 5, 7.21, spire, lead);
      }
    }
  }
  for (let b of blocks) {
    if (arena && Math.hypot(b.x, b.z) < 87) continue;
    if (b.tower) church(b);
    else if (!b.platform) {
      owner = arena ? null : b;
      home(b);
      owner = null;
    }
  }
  if (!arena) terrace();
  else {
    // The old square is large enough for two giants to fight at full scale.
    for (const pier of arcade) {
      const { x, z } = pier;
      if (!pier.pier) church(pier);
      else {
        for (let j = 0; j < 7; j++)
          ledge(
            j === 6 ? 0xbabaad : 0xb5a592,
            x,
            2.75 * j + 1.375,
            z,
            j === 6 ? 6 : 4,
            2.75,
            j === 6 ? 6 : 4,
          );
        instance(spire, lead, x, 22.26, z, 3.25, 6.4, 3.25);
      }
    }
    for (let ring = 0; ring < 2; ring++) {
      const r = ring ? 56.1 : 23.6,
        n = ring ? 196 : 98;
      for (let j = 0; j < n; j++) {
        let a = (j * tau) / n;
        road(
          0x7a6a5b,
          Math.sin(a) * r,
          -0.103,
          Math.cos(a) * r,
          ((r * tau) / n) * 0.986,
          0.222,
          ring ? 1.92 : 0.74,
          0,
          a,
        );
      }
    }
    for (let i = 0; i < 480; i++) {
      let a = rand() * tau,
        r = rand() * 24 + 57,
        h = 0.49 + rand() ** 2 * 5;
      ledge(
        rand() < 0.6 ? 0x99806b : 0xa8a299,
        r * Math.sin(a),
        h * 0.21,
        r * Math.cos(a),
        1.3 + rand() * 2.7,
        h,
        1 + rand() * 2,
        rand(),
        a,
      );
    }
  }
  for (const b of outskirts) home(b, true);
  for (let j = -11; j <= 11; j++)
    for (let i = -11; i <= 11; i++) {
      let x = i * 15.4,
        z = j * 15.4;
      if (Math.hypot(x, z) > 177) continue;
      for (let sx of [-1, 1])
        for (let sz of [-1, 1]) road(0xc9c5bb, x + sx * 3.85, -0.175, z + sz * 3.85, 7.702, 0.345, 7.702);
    }
  box(0x837567, 0, -0.91, 0, 378, 1, 378);
  ramparts();
  const grove = arena ? plant(rand, true) : trees;
  if (!arena) rand = random(1048366257);
  const stems = new Map();
  for (let t of [0, 1, 2]) {
    const l = [0.01, 0.4, 0.65][t],
      r = [0.386, 0.63, 0.994][t],
      g = new T.PlaneGeometry();
    let uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, lerp(l, r, uv.getX(i)));
    g.userData.paint = new T.MeshStandardMaterial({
      map: textures.tree,
      alphaTest: 0.52,
      side: T.DoubleSide,
      roughness: 1,
    });
    if (!arena) canopyClearance(g.userData.paint, sight);
    for (const tree of grove) {
      if (tree.t !== t) continue;
      const { x, z, h } = tree;
      if (!arena) {
        owner = tree;
        part = "stem";
      }
      const radius = stemRadius(tree);
      instance(cyl, 0x49352a, x, h * 0.255, z, radius, h * 0.51, radius);
      for (const yaw of tree.turns)
        instance(g, 0xbfc897, x, h * 0.5, z, h * (t === 1 ? 0.48 : 0.86), h, 1, 0, yaw);
    }
    owner = null;
    part = "";
  }
  scatterStones(
    rand,
    arena,
    (...args) => instance(stone, ...args),
    (...args) => box(dark, ...args),
  );
  streetlife(instance, tile, unit, stone, wall, arena, (o, p) => {
    owner = o;
    part = p;
  });
  // Instancing keeps the skyline, masonry and foliage below a few dozen draw calls.
  // Pull back the front edge of the scenery on long lenses. Only the stands
  // in front of the camera are cut away, leaving paving and combatants intact.
  const sightLine = arena ? new T.Plane(new V(0, 0, -1), 56.5) : null;
  for (let [geo, objects] of list) {
    let m = new T.InstancedMesh(geo, geo.userData.paint || white, objects.length);
    if (sightLine && geo !== paving) m.material.clippingPlanes = [sightLine];
    objects.forEach(({ m: matrix, c, owner, part }, j) => {
      if (part === "stem") {
        if (!stems.has(owner)) stems.set(owner, []);
        stems.get(owner).push({ mesh: m, index: j, matrix });
      } else if (owner && part) {
        if (!pieces.has(owner)) pieces.set(owner, []);
        pieces.get(owner).push({ mesh: m, index: j, matrix, part });
      }
      m.setMatrixAt(j, matrix);
      m.setColorAt(j, c);
    });
    m.castShadow = geo !== paving;
    m.receiveShadow = true;
    scene.add(m);
  }
  const repair = arena ? null : damagedStreets(scene, pieces, facades);
  const stemMatrix = new T.Matrix4(),
    shift = new T.Matrix4(),
    hinge = new T.Matrix4(),
    axis = new V();
  const bent = new Map();
  function lean(district) {
    for (const [tree] of bent)
      if (!district?.timber.has(tree)) {
        for (const { mesh, index, matrix } of stems.get(tree)) {
          mesh.setMatrixAt(index, matrix);
          mesh.instanceMatrix.needsUpdate = true;
        }
        bent.delete(tree);
      }
    if (!district) return;
    for (const [tree, { angle, dir }] of district.timber) {
      if (bent.get(tree) === angle) continue;
      bent.set(tree, angle);
      axis.set(dir.z, 0, -dir.x);
      hinge.makeRotationAxis(axis, angle);
      hinge.premultiply(shift.makeTranslation(tree.x, 0, tree.z));
      hinge.multiply(shift.makeTranslation(-tree.x, 0, -tree.z));
      for (const { mesh, index, matrix } of stems.get(tree)) {
        stemMatrix.multiplyMatrices(hinge, matrix);
        mesh.setMatrixAt(index, stemMatrix);
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }
  return {
    lean,
    repair,
    cargo: moveCargo(pieces),
    chimneys,
    flags,
    grove,
    lamps: lights.userData.paint,
    sightLine,
  };
}
