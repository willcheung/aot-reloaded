import * as T from "three";
import {
  V,
  pi,
  clamp,
  scene,
  group,
  mesh,
  orb,
  cyl,
  ring,
  box,
  rod,
  glow,
  light,
  shadow,
  stone,
  slate,
} from "./stage.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
// Swept elliptical sections for tailored clothing and layered cast armor.
function shell(g, mat, rows, n = 24, fold = 0.012) {
  let v = [],
    uv = [],
    ix = [];
  rows.forEach(([y, w, d, z = 0], i) => {
    for (let k = 0; k <= n; k++) {
      let a = (k * pi * 2) / n,
        r = 1 + fold * (Math.sin(7 * a + i * 0.9) + Math.cos(12 * a - i * 0.44));
      v.push(Math.sin(a) * w * r, y, z + Math.cos(a) * d * r);
      uv.push(k / n, i / (rows.length - 1));
      let j = i * (n + 1) + k;
      if (i && k) ix.push(j - n - 2, j - n - 1, j, j - n - 2, j, j - 1);
    }
  });
  let geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(v, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(ix);
  geo.computeVertexNormals();
  return mesh(g, geo, mat);
}
function merge(g) {
  let sets = new Map();
  for (let m of [...g.children]) {
    if (!m.isMesh) continue;
    m.updateMatrix();
    if (!sets.has(m.material)) sets.set(m.material, []);
    sets
      .get(m.material)
      .push((m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix));
    g.remove(m);
  }
  for (let [c, list] of sets) mesh(g, mergeGeometries(list), c);
}
function metal(c, m = 0.46) {
  return new T.MeshStandardMaterial({
    color: c,
    roughness: 0.39,
    metalness: m,
    bumpMap: slate.map,
    bumpScale: 0.024,
  });
}
const gold = metal(0xd39a50),
  iron = metal(0x414d54),
  silver = metal(0xbecac9),
  leather = metal(0x45291d, 0.06),
  coat = metal(0x24313a, 0.05),
  red = metal(0xad1220, 0.04),
  pants = metal(0x343137, 0.02),
  black = metal(0x17181d, 0.08),
  fire = light(0xffd581),
  ice = light(0x8dffff);
const sides = [-1, 1];
function band(g, c, y, w, h, d = w) {
  return cyl(g, c, 0, y, 0, w, h, d);
}
export function pilot() {
  let root = group(scene),
    hip = group(root, 0, 0.96),
    body = group(hip),
    head = group(body, 0, 0.619),
    limbs = [];
  shell(
    body,
    coat,
    [
      [-0.26, 0.06, 0.04],
      [-0.232, 0.264, 0.181],
      [-0.215, 0.264, 0.18],
      [-0.142, 0.24, 0.157],
      [0.01, 0.192, 0.13],
      [0.12, 0.16, 0.115],
      [0.16, 0.197, 0.142],
      [0.18, 0.183, 0.14],
      [0.33, 0.222, 0.151],
      [0.437, 0.247, 0.142],
      [0.494, 0.247, 0.12],
      [0.533, 0.127, 0.096],
      [0.54, 0.072, 0.068],
    ],
    36,
    0.028,
  );
  band(body, leather, 0.061, 0.199, 0.106, 0.152);
  band(body, gold, 0.019, 0.201, 0.012, 0.154);
  orb(body, black, 0, 0.547, 0, 0.107, 0.1, 0.102);
  for (let s of sides) {
    let thigh = group(hip, s * 0.108, -0.023),
      shin = group(thigh, 0, -0.439),
      arm = group(body, s * 0.236, 0.442),
      fore = group(arm, 0, -0.32);
    shell(
      thigh,
      pants,
      [
        [-0.495, 0.01, 0.01],
        [-0.447, 0.074, 0.075],
        [-0.362, 0.083, 0.084],
        [-0.335, 0.09, 0.096],
        [-0.291, 0.087, 0.088],
        [-0.138, 0.107, 0.117],
        [-0.056, 0.108, 0.115],
        [0.025, 0.083, 0.1],
        [0.06, 0.03, 0.02],
      ],
      24,
      0.035,
    );
    band(thigh, leather, -0.235, 0.105, 0.048, 0.111);
    band(thigh, black, -0.31, 0.095, 0.026, 0.1);
    box(thigh, leather, 0.093 * s, -0.22, 0.01, 0.088, 0.157, 0.133);
    box(thigh, gold, 0.14 * s, -0.21, 0.01, 0.01, 0.025, 0.045);
    shell(
      shin,
      black,
      [
        [-0.434, 0.066, 0.09],
        [-0.34, 0.07, 0.087],
        [-0.27, 0.06, 0.073],
        [-0.18, 0.078, 0.081, 0.016],
        [-0.113, 0.082, 0.089, 0.014],
        [-0.05, 0.075, 0.074],
        [0.025, 0.056, 0.058],
      ],
      20,
      0.028,
    );
    for (let y of [-0.332, -0.126, -0.083]) band(shin, leather, y, 0.086, 0.027, 0.105);
    orb(shin, iron, 0, -0.01, -0.058, 0.077, 0.099, 0.056);
    orb(shin, leather, 0, -0.4, -0.052, 0.083, 0.079, 0.158);
    box(shin, black, 0, -0.463, -0.053, 0.156, 0.04, 0.269);
    shell(
      arm,
      coat,
      [
        [-0.366, 0.02, 0.02],
        [-0.316, 0.064, 0.064],
        [-0.29, 0.077, 0.075],
        [-0.226, 0.069, 0.072],
        [-0.15, 0.082, 0.082],
        [-0.07, 0.091, 0.088],
        [0.006, 0.093, 0.09],
        [0.056, 0.07, 0.07],
        [0.081, 0.01, 0.01],
      ],
      24,
      0.043,
    );
    orb(arm, iron, 0, 0, 0, 0.108, 0.095, 0.116);
    for (let j = 0; j < 7; j++)
      orb(arm, gold, 0.104 * Math.sin(j * 0.85), -0.024, 0.111 * Math.cos(j * 0.85), 0.008, 0.008, 0.008);
    band(arm, gold, -0.043, 0.105, 0.018, 0.112);
    band(arm, leather, -0.203, 0.087, 0.06);
    shell(fore, leather, [
      [-0.303, 0.035, 0.036],
      [-0.253, 0.057, 0.053],
      [-0.19, 0.058, 0.063],
      [-0.097, 0.079, 0.074],
      [-0.067, 0.079, 0.077],
      [0.012, 0.063, 0.06],
      [0.03, 0.038, 0.04],
    ]);
    for (let y of [-0.089, -0.22]) band(fore, gold, y, y === -0.089 ? 0.082 : 0.065, 0.018);
    box(fore, iron, s * 0.057, -0.146, 0.007, 0.065, 0.228, 0.093);
    box(fore, ice, s * 0.09, -0.13, 0.007, 0.006, 0.096, 0.018);
    orb(fore, black, 0, -0.313, 0, 0.061, 0.095, 0.066);
    for (let j = 0; j < 4; j++)
      orb(fore, leather, -s * 0.036, -0.292 - 0.019 * j, -0.034, 0.032, 0.017, 0.042);
    let blade = group(fore, 0, -0.32, -0.065);
    cyl(blade, black, 0, 0, 0.055, 0.021, 0.289, 0.021).rotation.x = pi / 2;
    box(blade, gold, 0, 0, -0.064, 0.049, 0.196, 0.041);
    let edge = shell(
      blade,
      silver,
      [
        [0, 0.014, 0.029],
        [0.056, 0.014, 0.045],
        [0.78, 0.008, 0.023],
        [0.93, 0.001, 0.001],
      ],
      8,
      0,
    );
    edge.rotation.x = -pi / 2;
    edge.position.z = -0.066;
    rod(blade, ice, [0, -0.03, -0.134], [0, -0.022, -0.854], 0.005);
    blade.rotation.x = -0.92;
    blade.rotation.y = -s * 0.36;
    for (let k of [0, 1])
      rod(body, leather, [s * 0.2, 0.49, 0.074 - k * 0.16], [-s * 0.112, 0.096, 0.149 - k * 0.289], 0.028);
    let engine = group(body, s * 0.116, 0.257, 0.16);
    engine.rotation.z = -s * 0.24;
    cyl(engine, iron, 0, 0, 0, 0.071, 0.337, 0.071);
    for (let y of [-0.156, -0.104, 0.111, 0.157]) band(engine, gold, y, 0.075, 0.019);
    band(engine, black, -0.184, 0.054, 0.047);
    band(engine, ice, -0.211, 0.043, 0.009);
    box(engine, ice, 0, 0.012, 0.071, 0.015, 0.145, 0.004);
    for (let j of [engine, thigh, shin, arm, fore, blade]) merge(j);
    limbs.push({ s, thigh, shin, arm, fore, blade, jet: glow(engine, 0x52faff, 0, -0.23, 0, 0.44) });
  }
  cyl(body, iron, 0, 0.343, 0.215, 0.106, 0.07, 0.106).rotation.x = pi / 2;
  ring(body, gold, 0, 0.343, 0.25, 0.095, 0.01);
  ring(body, ice, 0, 0.343, 0.252, 0.062, 0.006);
  box(body, gold, 0, 0.343, 0.255, 0.048, 0.048, 0.016).rotation.z = pi / 4;
  shell(head, black, [
    [-0.088, 0.035, 0.054],
    [-0.043, 0.097, 0.116],
    [0.06, 0.104, 0.129],
    [0.162, 0.088, 0.102],
    [0.192, 0.015, 0.024],
  ]);
  shell(
    head,
    coat,
    [
      [-0.12, 0.172, 0.139, 0.033],
      [-0.06, 0.152, 0.174, 0.021],
      [-0.007, 0.139, 0.166, 0.018],
      [0.062, 0.133, 0.164, 0.009],
      [0.13, 0.127, 0.161, -0.006],
      [0.174, 0.103, 0.135, -0.015],
      [0.21, 0.05, 0.072, -0.021],
      [0.22, 0.003, 0.003],
    ],
    36,
    0.031,
  );
  for (let i = 0; i < 4; i++) {
    let scarf = orb(body, red, 0, 0.493 + i * 0.034, 0.012, 0.242 - i * 0.015, 0.062, 0.185 - i * 0.009);
    scarf.rotation.z = (i % 2 ? 1 : -1) * 0.12;
  }
  for (let s of sides) {
    for (let j = 0; j < 8; j++) orb(body, gold, s * 0.171, -0.192 + j * 0.029, 0.103, 0.005, 0.005, 0.005);
    rod(body, leather, [s * 0.18, -0.22, 0.119], [s * 0.113, 0.012, 0.106], 0.012);
    for (let j = 0; j < 4; j++)
      orb(body, gold, s * (0.036 + 0.039 * j), 0.055, 0.151 - 0.004 * j * j, 0.009, 0.009, 0.009);
  }
  for (let i = 0; i < 10; i++)
    orb(
      body,
      gold,
      Math.cos((i * pi) / 5) * 0.082,
      0.343 + Math.sin((i * pi) / 5) * 0.082,
      0.254,
      0.006,
      0.006,
      0.006,
    );
  merge(body);
  merge(head);
  let tails = sides.map((s) => {
    let g = new T.PlaneGeometry(1, 1, 22, 4),
      m = mesh(body, g, red);
    m.material.side = T.DoubleSide;
    m.frustumCulled = false;
    return { s, g };
  });
  return {
    root,
    pose(t, speed, air, hook, slash, lean, boost) {
      let f = clamp(speed / 10, 0, 1),
        run = Math.sin(t * 13) * f;
      hip.position.y = 0.963 + (air ? 0 : Math.abs(run) * 0.058);
      hip.rotation.x = air ? -0.24 - 0.68 * f : -0.09 * f;
      hip.rotation.z = lean * 0.37;
      hip.rotation.y = slash ? Math.sin(slash * pi) * 2.25 : 0;
      body.rotation.y = air ? 0.12 : run * 0.24 + 0.12 * (1 - f);
      head.rotation.x = air ? 0.52 * f : 0.045 * Math.sin(t * 2);
      body.position.y = Math.sin(t * 2.7) * 0.006;
      for (let { s, arm, fore, thigh, shin, blade, jet } of limbs) {
        thigh.rotation.x = air ? 0.54 * s - 0.15 : run * s * 0.83 + 0.09;
        thigh.rotation.z = s * (0.135 + (air ? 0.17 : 0));
        shin.rotation.x = air ? -0.85 + s * 0.23 : -0.155 - Math.max(0, run * s) * 0.98;
        arm.rotation.z = s * (air ? 0.97 : 0.19);
        arm.rotation.x = air ? -0.6 : -0.26 - run * s * 0.53;
        if (hook && s === 1) {
          arm.rotation.x = 1.74;
          arm.rotation.z = 0.16;
        }
        fore.rotation.x = hook && s === 1 ? 0.1 : 0.39;
        blade.rotation.x = air ? -1.7 : -0.92;
        blade.rotation.y = -s * (air ? 0.86 : 0.35);
        if (slash) {
          arm.rotation.x = 2.23 - slash * 2.1;
          arm.rotation.z = s * 1.32;
          blade.rotation.x = -0.15;
          blade.rotation.y = -s * 1.15;
        }
        jet.material.opacity = boost ? 1 : air ? 0.54 : 0.12;
        jet.scale.y = boost ? 1.4 : 0.44;
      }
      for (let { g, s } of tails) {
        let pos = g.attributes.position;
        for (let j = 0; j < pos.count; j++) {
          let u = (j % 23) / 22,
            v = Math.floor(j / 23) / 4 - 0.5,
            k = u * (s > 0 ? 0.85 : 1.23),
            wave = Math.sin(k * 6 - t * 6 + s);
          pos.setXYZ(
            j,
            -0.06 - k * (1 - 0.68 * f) + v * k * 0.049,
            0.56 +
              v * (0.147 - u * 0.057) +
              k * (0.12 + wave * 0.096 - 0.48 * u + f * 0.29) +
              0.02 * Math.cos(v * 5 + k * 9),
            0.15 + k * (0.35 + f) + wave * k * 0.112 + v * 0.041,
          );
        }
        pos.needsUpdate = true;
        g.computeVertexNormals();
      }
    },
  };
}
const basalt = stone.clone(),
  bronze = stone.clone(),
  shellMat = slate.clone();
basalt.color.set(0x615654);
bronze.color.set(0xf3bf7c);
shellMat.color.set(0x88969b);
export function colossus(rank) {
  let root = group(scene),
    body = group(root, 0, 11),
    head = group(body, 0, 10.55),
    arms = [],
    legs = [];
  let trim = rank === 2 ? gold : bronze;
  shadow(root, 24);
  shell(
    body,
    basalt,
    [
      [-2, 1.5, 1.5],
      [0, 2.62, 2],
      [2, 2, 1.66],
      [4, 2.6, 1.85],
      [7, 4.64, 2.59],
      [8.5, 4.89, 2.54],
      [9.4, 3.66, 2],
      [10.1, 1.46, 1.53],
    ],
    16,
    0.044,
  );
  for (let i = 0; i < 6; i++)
    band(body, i % 2 ? trim : shellMat, i * 0.61 - 0.42, 2.91 - i * 0.099, 0.52, 2.17 - i * 0.066);
  for (let s of sides) {
    let leg = group(root, 1.57 * s, 11),
      shin = group(leg, 0, -5.2),
      arm = group(body, 4.75 * s, 8.15),
      fore = group(arm, 0, -5.53);
    shell(
      leg,
      shellMat,
      [
        [-5.8, 0.75, 0.72],
        [-4.62, 1.16, 1.2],
        [-1.71, 1.4, 1.66],
        [0.26, 1.26, 1.25],
      ],
      12,
      0.052,
    );
    orb(shin, bronze, 0, -0.2, 1, 1.12, 1.39, 0.81);
    shell(
      shin,
      basalt,
      [
        [-5.27, 1.29, 1.53],
        [-3.65, 1.08, 1.13],
        [-0.97, 1.46, 1.42],
        [0, 1.11, 1.16],
      ],
      12,
      0.04,
    );
    orb(shin, basalt, 0, -5.12, 0.53, 1.52, 0.97, 2.31);
    for (let i = 0; i < 4; i++) {
      let plate = box(
        body,
        i % 2 ? trim : shellMat,
        s * (2.3 + i * 0.33),
        4.2 + i * 1.06,
        1.57,
        2.6 + i * 0.32,
        0.84,
        1.18,
      );
      plate.rotation.z = s * 0.52;
      plate.rotation.y = s * 0.43;
    }
    orb(arm, basalt, 0, 0, 0, 2.32, 2.25, 2.52);
    for (let i = 0; i < 3; i++) {
      let r = 2.65 - 0.36 * i;
      shell(
        arm,
        i === 1 ? trim : shellMat,
        [
          [-0.4 + i * 0.66, r, r],
          [0.28 + i * 0.66, r * 0.93, r * 0.93],
          [1.03 + i * 0.66, r * 0.61, r * 0.61],
        ],
        12,
        0.04,
      );
    }
    for (let i = 0; i <= rank; i++) {
      let sp = mesh(
        arm,
        new T.ConeGeometry(0.57, 3.2 + i * 0.67, 6),
        trim,
        s * (1.32 - i * 0.74),
        2.36 + i * 0.6,
        0,
      );
      sp.rotation.z = -s * (0.53 - i * 0.13);
    }
    cyl(arm, basalt, 0, -3.1, 0, 1.32, 4.77, 1.32);
    orb(fore, gold, 0, 0, 0, 1.24, 1.24, 1.24);
    shell(
      fore,
      shellMat,
      [
        [-5.36, 1.05, 1.14],
        [-4.61, 1.42, 1.22],
        [-1.43, 1.85, 1.74],
        [-0.51, 1.37, 1.52],
      ],
      10,
      0.048,
    );
    for (let i of [1.42, 1.9, 4.63]) band(fore, trim, -i, i > 2 ? 1.53 : 1.93, 0.25);
    orb(fore, basalt, 0, -5.91, 0, 1.35, 1.59, 1.26);
    for (let j = 0; j < 4; j++) orb(fore, trim, -s * 0.48, -7, j * 0.6 - 0.91, 0.53, 1.12, 0.36);
    for (let m of [leg, shin, arm, fore]) merge(m);
    arms.push({ s, arm, fore });
    legs.push({ s, leg, shin });
  }
  shell(
    head,
    shellMat,
    [
      [-1.28, 0.81, 0.97],
      [-0.76, 1.54, 1.49],
      [1.86, 1.69, 1.63],
      [2.77, 1.29, 1.24],
      [3.27, 0.19, 0.36],
    ],
    12,
    0.026,
  );
  for (let i = -3; i <= 3; i++) {
    let bar = box(
      head,
      trim,
      i * 0.366,
      0.22,
      1.57 - Math.abs(i) * 0.12,
      0.24,
      1.96 - Math.abs(i) * 0.25,
      0.46,
    );
    bar.rotation.x = 0.23;
    mesh(
      head,
      new T.ConeGeometry(0.32, 2.1 + rank * 0.35, 5),
      trim,
      i * 0.51,
      2.79 - Math.abs(i) * 0.16,
      0.28,
    ).rotation.z = -i * 0.16;
  }
  for (let s of sides) {
    box(head, fire, s * 0.72, 1.32, 1.47, 1.31, 0.18, 0.3).rotation.z = s * 0.17;
    box(head, trim, s * 0.76, 1.78, 1.49, 1.75, 0.62, 0.67).rotation.z = s * 0.21;
    glow(head, 0xff4309, s * 0.65, 1.38, 1.84, 3.4);
  }
  ring(head, gold, 0, 0.85, -1.81, 3.58, 0.14, 48);
  for (let i = 0; i < 28; i++) {
    let a = (i * pi) / 14;
    box(
      head,
      trim,
      Math.sin(a) * 3.62,
      0.85 + Math.cos(a) * 3.62,
      -1.81,
      0.16,
      i % 2 ? 0.57 : 1.42,
      0.22,
    ).rotation.z = -a;
  }
  orb(body, black, 0, 6.33, 2.44, 2.32, 2.32, 0.96);
  ring(body, gold, 0, 6.33, 3.13, 2.13, 0.25);
  ring(body, fire, 0, 6.33, 3.47, 1.56, 0.079);
  let core = group(body, 0, 6.33, 3.54);
  mesh(core, new T.OctahedronGeometry(1.15), fire).scale.y = 1.29;
  let guard = mesh(
    body,
    new T.SphereGeometry(2.53, 16, 12),
    new T.MeshBasicMaterial({ color: 0xff3517, transparent: true, wireframe: true, opacity: 0.66 }),
    0,
    6.33,
    3.54,
  );
  body.remove(guard);
  let aura = glow(core, 0xff5011, 0, 0, 0.75, 11);
  for (let i = 0; i < 12; i++) {
    let a = (i * pi) / 6;
    box(body, gold, Math.sin(a) * 1.84, 6.33 + Math.cos(a) * 1.84, 3.46, 0.17, 0.49, 0.25).rotation.z = -a;
  }
  merge(body);
  merge(head);
  let scale = [1, 1.15, 1.38][rank];
  root.scale.setScalar(scale);
  body.add(guard);
  return {
    root,
    core,
    guard,
    scale,
    pose(t, walk, charge, hit) {
      let f = Math.sin(t * 2.42);
      body.position.y = 11 + Math.sin(t * 1.8) * 0.18 + walk * Math.abs(f) * 0.28;
      body.rotation.x = 0.045 + hit * 0.36 - charge * 0.13;
      head.rotation.x = 0.13 * Math.sin(t);
      core.rotation.y = t * 2;
      aura.material.opacity = 0.74 + 0.22 * Math.cos(t * 6);
      for (let { s, arm, fore } of arms) {
        arm.rotation.z = s * (0.28 + charge * 1.28 + 0.058 * Math.sin(t * 1.8));
        arm.rotation.x = walk * f * s * 0.23 + 0.16 - charge * 0.9;
        fore.rotation.x = -0.38 - 0.12 * Math.sin(t * 2) - charge * 0.64;
      }
      for (let { leg, shin, s } of legs) {
        leg.rotation.x = -0.08 - walk * f * s * 0.27;
        shin.rotation.x = 0.13 + walk * Math.max(f * s, 0) * 0.41;
        leg.rotation.z = s * 0.1;
      }
    },
  };
}
