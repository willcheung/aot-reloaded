import { scoutWeapon } from "./scout-weapon.mjs";
import { scoutFitting } from "./scout-fitting.mjs";
import { scoutGear } from "../animation/scout-gear.mjs";
import { gripCenter, ivoryTurn, crestZ, crest } from "../animation/ivory.mjs";
import { laySilk, silkPoint } from "../animation/drape.mjs";
import { gripOffset, tipDistance } from "../animation/articulation.mjs";
import { houseContact } from "../animation/contact.mjs";
import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { V, pi, tau, lerp, smooth } from "../shared.mjs";
const gun = 0x41454a,
  edge = 0xb8b4a3,
  steel = 0x828888,
  bronze = 0xb48651,
  grip = 0x31231e,
  charcoal = 0x222020;
const tmp = new T.Color();
const metal = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.48 });
const silk = new T.MeshStandardMaterial({ color: 0x891725, side: T.DoubleSide, roughness: 0.82 });
// The hem and warp travel with the draped scarf. Once a thread is below
// one pixel its contribution fades to the regional average.
silk.onBeforeCompile = (shader) => {
  shader.vertexShader =
    "varying vec2 clothUV;\n" +
    shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n clothUV=uv;");
  shader.fragmentShader =
    "varying vec2 clothUV;\n" +
    shader.fragmentShader
      .replace(
        "#include <map_fragment>",
        `
      float fold=min(clothUV.y,1.-clothUV.y);
      vec2 aa=max(fwidth(clothUV),vec2(.0001));
      float seam=1.-smoothstep(.006,.018+aa.y*.34,abs(fold-.077));
      float hem=1.-smoothstep(.048,.081+aa.y*.31,fold);
      float stitch=.72+.28*cos(237.*clothUV.x)*(1.-smoothstep(.008,.016,aa.x));
      float warp=sin(154.*clothUV.y+sin(25.*clothUV.x))*(1.-smoothstep(.015,.038,aa.y));
      diffuseColor.rgb*=1.+.14*warp-.33*hem;
      diffuseColor.rgb+=vec3(.27,.046,.028)*seam*stitch*(1.-smoothstep(.06,.21,aa.y));
    `,
      )
      .replace(
        "#include <opaque_fragment>",
        `
      float nap=1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
      outgoingLight+=vec3(.019,.0005,.002)+vec3(.08,.018,.009)*pow(nap,2.4);
      #include <opaque_fragment>
    `,
      );
};
function detail(parent, x = 0, y = 0, z = 0) {
  let g = new T.Group(),
    parts = [];
  g.position.set(x, y, z);
  parent.add(g);
  function add(geo, c, a, b, d, rx = 0, ry = 0, rz = 0) {
    let m = geo.index ? geo.toNonIndexed() : geo;
    m.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, ry, rz))).translate(a, b, d);
    let rgb = new Float32Array(m.attributes.position.count * 3);
    tmp.set(c);
    for (let i = 0; i < rgb.length; i += 3) tmp.toArray(rgb, i);
    m.setAttribute("color", new T.BufferAttribute(rgb, 3));
    parts.push(m);
    return m;
  }
  return {
    g,
    add,
    box: (c, x, y, z, w, h, d, ...r) => add(new T.BoxGeometry(w, h, d), c, x, y, z, ...r),
    ball: (c, x, y, z, w, h, d, ...r) => add(new T.SphereGeometry(1, 12, 8).scale(w, h, d), c, x, y, z, ...r),
    cylinder: (c, x, y, z, r, l, ...rot) => add(new T.CylinderGeometry(r, r, l, 20), c, x, y, z, ...rot),
    cable: (c, r, ...points) =>
      add(
        new T.TubeGeometry(
          new T.CatmullRomCurve3(points.map((p) => new V(...p))),
          points.length * 3,
          r,
          6,
          false,
        ),
        c,
        0,
        0,
        0,
      ),
    ring: (c, x, y, z, r, w, ...rot) => add(new T.TorusGeometry(r, w, 6, 22), c, x, y, z, ...rot),
    build(material = metal) {
      let gMerged = mergeGeometries(parts);
      let m = new T.Mesh(gMerged, material);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
      return g;
    },
  };
}
// A captive swivel on each hip. The pressure bottle and the scabbard
// hang from the thigh, so folding a knee cannot rotate the firing axis.
function launcher(belt, hips, limb) {
  const { s } = limb;
  const x = s * 0.18,
    y = 0.137,
    z = 0.016;
  belt.box(grip, 0.143 * s, 0.006, 0.114, 0.032, 0.063, 0.147, 0, 0, 0.07 * s);
  belt.box(gun, 0.153 * s, 0.018, 0.137, 0.046, 0.049, 0.081);
  belt.cylinder(steel, x - s * 0.025, y - 0.082, z + 0.11, 0.033, 0.048, 0, 0, pi / 2);
  belt.cylinder(bronze, x - s * 0.023, y - 0.082, z + 0.11, 0.036, 0.009, 0, 0, pi / 2);
  const unit = detail(hips, x, y, z);
  unit.ball(gun, 0, 0, 0, 0.035, 0.035, 0.035);
  for (const [metal, r, l, at] of [
    [steel, 0.027, 0.042, 0.041],
    [gun, 0.03, 0.012, 0.034],
    [edge, 0.03, 0.004, 0.043],
    [bronze, 0.031, 0.011, 0.061],
    [gun, 0.024, 0.017, 0.073],
    [edge, 0.026, 0.006, 0.08],
    [charcoal, 0.016, 0.002, 0.083],
  ])
    unit.cylinder(metal, 0, 0, at, r, l, pi / 2);
  limb.swivel = unit.build();
  limb.swivel.name = s > 0 ? "Left hip launcher" : "Right hip launcher";
  limb.port = new T.Object3D();
  limb.port.position.z = 0.084;
  limb.swivel.add(limb.port);
}
function belt({ bones, sides }) {
  let a = detail(bones.hips, 0, 0.082, -0.11);
  for (const limb of sides) launcher(a, bones.hips, limb);
  a.box(grip, 0, -0.018, -0.005, 0.265, 0.092, 0.074);
  for (let s of [-1, 1]) {
    a.box(gun, 0.099 * s, 0.005, -0.043, 0.071, 0.062, 0.06);
    for (let j = 0; j < 3; j++)
      a.box(j % 2 ? gun : steel, 0.108 * s, 0.028 - j * 0.025, -0.078, 0.068, 0.009, 0.012);
    a.cable(
      grip,
      0.011,
      [0.074 * s, 0, -0.05],
      [0.146 * s, -0.105, -0.058],
      [0.212 * s, -0.115, 0.041],
      [0.235 * s, -0.023, 0.043],
    );
    a.cable(
      steel,
      0.004,
      [0.06 * s, 0.022, -0.06],
      [0.125 * s, -0.069, -0.064],
      [0.18 * s, -0.116, 0.023],
      [0.218 * s, -0.02, 0.05],
    );
  }
  for (let [r, l, c, z] of [
    [0.087, 0.074, gun, -0.044],
    [0.075, 0.015, edge, -0.086],
    [0.065, 0.019, charcoal, -0.091],
    [0.051, 0.021, steel, -0.097],
    [0.04, 0.023, gun, -0.1],
    [0.016, 0.036, bronze, -0.108],
  ])
    a.cylinder(c, 0, 0, z, r, l, pi / 2);
  for (let j = 0; j < 9; j++) {
    let u = (j * tau) / 9;
    a.ball(edge, 0.057 * Math.sin(u), 0.057 * Math.cos(u), -0.108, 0.004, 0.004, 0.006);
  }
  a.build();
}
function mechanism({ hand, thigh, s }, out) {
  let a = detail(thigh, s * 0.144, -0.086, 0);
  // Outboard cable reel and the two pressure bottles.
  a.box(charcoal, 0, 0, 0.003, 0.071, 0.139, 0.421);
  a.box(steel, 0.035 * s, -0.001, 0.003, 0.023, 0.113, 0.442);
  for (let j = 0; j < 5; j++) {
    a.box(j % 2 ? gun : charcoal, 0.05 * s, -0.05 + j * 0.024, -0.027, 0.014, 0.017, 0.35);
    a.box(j % 2 ? edge : steel, 0.053 * s, -0.046 + j * 0.024, -0.024, 0.013, 0.003, 0.333);
  }
  for (let z of [-0.206, 0.184]) a.box(gun, 0.009 * s, -0.004, z, 0.098, 0.15, 0.03);
  for (let z of [-0.146, 0.122]) {
    a.box(grip, 0, 0, z, 0.115, 0.154, 0.024);
    a.box(bronze, 0.06 * s, -0.023, z, 0.009, 0.033, 0.03);
  }
  for (let y of [0.102, -0.105]) {
    a.cylinder(steel, 0.018 * s, y, 0, 0.036, 0.334, pi / 2);
    for (let d of [-1, 1]) {
      a.ball(steel, 0.018 * s, y, 0.167 * d, 0.036, 0.036, 0.038);
      a.cylinder(charcoal, 0.018 * s, y, 0.206 * d, 0.015, 0.018, pi / 2);
      a.cylinder(bronze, 0.018 * s, y, 0.19 * d, 0.026, 0.014, pi / 2);
      a.cylinder(gun, 0.018 * s, y, 0.133 * d, 0.038, 0.026, pi / 2);
      a.cylinder(edge, 0.018 * s, y, 0.118 * d, 0.039, 0.005, pi / 2);
    }
  }
  for (let [r, w, x, c] of [
    [0.067, 0.026, 0.069, gun],
    [0.056, 0.017, 0.087, edge],
    [0.048, 0.011, 0.1, gun],
    [0.031, 0.012, 0.11, steel],
    [0.018, 0.014, 0.118, bronze],
  ])
    a.cylinder(c, s * x, 0, 0.12, r, w, 0, 0, pi / 2);
  a.cable(gun, 0.008, [s * 0.097, 0, 0.105], [s * 0.073, -0.062, 0.15], [s * 0.04, -0.096, 0.134]);
  a.cylinder(bronze, s * 0.127, 0, 0.12, 0.012, 0.015, 0, 0, pi / 2);
  const carrier = (out.carrier = a.build());
  carrier.scale.setScalar(0.83);
  carrier.rotation.set(0.32, 0, s * 0.04);
  out.vent = new T.Object3D();
  out.vent.position.set(s * 0.018, 0.106, -0.22);
  carrier.add(out.vent);
  const mount = gripOffset(s);
  let sword = detail(hand, mount.x, mount.y, mount.z);
  scoutWeapon(sword, out);
  out.blade = sword.build();
  out.tip = new T.Object3D();
  out.tip.position.z = tipDistance;
  out.blade.add(out.tip);
}
// Draped wool. Two diagonal laps pinch together under one cheek,
// then open around the back of the neck to meet the loose ends.
function collar(color = 0x871425) {
  const cols = 72,
    rows = 48;
  const fabric = new T.PlaneGeometry(1, 1, cols, rows);
  const pos = fabric.attributes.position;
  const tint = new T.BufferAttribute(new Float32Array(pos.count * 3), 3);
  const dye = new T.Color(color);
  const bell = (q, width) => Math.exp(-(q * q) / (width * width));
  for (let i = 0; i <= cols; i++) {
    const a = (i / cols) * tau,
      x = Math.sin(a),
      z = Math.cos(a);
    const front = (z + 1) * 0.5,
      cheek = Math.sin(a - 0.24);
    const knot = bell(x - 0.44, 0.36) * smooth(-z);
    const nape = smooth(-z);
    const top = 0.077 - 0.024 * front + 0.016 * cheek - 0.005 * Math.sin(3 * a) - 0.01 * nape;
    const drop = 0.13 + 0.046 * front * front + 0.009 * x - 0.021 * knot;
    const upper = 0.258 - 0.147 * cheek + 0.052 * Math.cos(2 * a);
    const lower = 0.651 + 0.126 * x - 0.056 * Math.sin(3 * a + 0.74);
    for (let j = 0; j <= rows; j++) {
      const t = j / rows,
        k = j * (cols + 1) + i;
      const seam = t - upper,
        fold = t - lower;
      const tuck = bell(seam, 0.039) + bell(fold, 0.047);
      const ease = Math.sin(pi * t);
      const flank = ease * Math.cos(a + 3.7 * t);
      const ripple = Math.sin(6.3 * x + 2.7 * z + 5.8 * t) * ease;
      const edge = smooth(t / 0.076) * smooth((1 - t) / 0.095);
      // A ledge on one side of a crease catches light. A smaller curl
      // turns underneath the other side. Terminate both edges inside.
      const r =
        0.077 +
        0.026 * t +
        0.003 * flank +
        0.0025 * ripple -
        0.009 * tuck +
        0.01 * bell(seam + 0.108, 0.106) +
        0.011 * bell(fold + 0.14, 0.133) +
        0.007 * bell(fold - 0.077, 0.089) +
        knot * (0.009 + 0.005 * Math.sin(24 * t)) -
        0.036 * (1 - edge) -
        0.009 * nape * (1 - smooth((t - 0.075) / 0.28));
      const y =
        top -
        t * drop -
        0.005 * (1 - smooth(t / 0.06)) +
        0.01 * smooth((t - 0.918) / 0.082) +
        0.003 * ripple -
        0.004 * flank;
      pos.setXYZ(k, r * x * (1 + 0.287 * t * t), y, r * z + 0.029 * t * front - 0.004);
      const shadow =
        (0.94 - 0.49 * tuck - 0.15 * bell(fold - 0.035, 0.084) + 0.075 * flank + 0.04 * ripple) *
        (0.63 + 0.37 * edge) *
        (1 - 0.22 * front * (1 - t));
      tint.setXYZ(k, dye.r * shadow, dye.g * shadow, dye.b * shadow);
    }
  }
  fabric.setAttribute("color", tint);
  fabric.computeVertexNormals();
  // The last column only splits the UVs. Share the same lighting across
  // the two coincident columns on the front edge.
  const n = fabric.attributes.normal,
    a = new V(),
    b = new V();
  for (let i = 0; i < pos.count; i += cols + 1) {
    a.fromBufferAttribute(n, i)
      .add(b.fromBufferAttribute(n, i + cols))
      .normalize();
    for (const k of [i, i + cols]) n.setXYZ(k, a.x, a.y, a.z);
  }
  const wool = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, side: T.DoubleSide });
  if (color === 0x871425) wool.onBeforeCompile = silk.onBeforeCompile;
  const wrap = new T.Mesh(fabric, wool);
  wrap.castShadow = wrap.receiveShadow = true;
  return wrap;
}
// The glasses follow the skull, independent of blinking and cheek motion.
// Build the rims, nose bridge and folding arms into one small draw.
function spectacles(m) {
  const { head } = m.bones;
  const frames = detail(head);
  const at = (x, y, z) =>
    new V(x * m.scale, (m.profile.bottom - y) * m.scale, z * m.scale).sub(head.userData.ref).toArray();
  for (const side of [-1, 1]) {
    const rim = [
      [6, 91],
      [9, 83],
      [25, 81],
      [40, 81],
      [44, 83],
      [44, 93],
      [42, 102],
      [35, 105],
      [19, 106],
      [10, 104],
      [7, 100],
      [6, 91],
      [9, 83],
    ];
    frames.cable(0x343038, 0.00192, ...rim.map(([x, y]) => at(side * x, y, 73 - x * x * 0.0058)));
    frames.cable(0xb49c7b, 0.00082, at(side * 10, 83, 74), at(side * 26, 81, 70.5), at(side * 42, 82, 64));
    frames.cable(
      0x342c28,
      0.0023,
      at(side * 44, 89, 62),
      at(side * 51, 89, 49),
      at(side * 57, 85, 11),
      at(side * 56, 90, -10),
    );
    frames.ball(bronze, ...at(side * 45, 88, 63), 0.0028, 0.0038, 0.0028);
  }
  frames.cable(0x39363a, 0.0024, at(-7, 92, 73), at(0, 90, 75), at(7, 92, 73));
  frames.build();
}

// The shoulders need a different drape from the flying hem. Keep the
// folds around the clasp on the chest and weld them into the hood draw.
function cloakYoke(color, pleats) {
  const hood = collar(color);
  const parts = [hood.geometry.scale(1.04, 0.73, 1.06).translate(0, 0.001, 0)];
  function panel(cols, rows, tone, shape) {
    const cloth = new T.PlaneGeometry(1, 1, cols, rows);
    const pos = cloth.attributes.position;
    const tint = new T.BufferAttribute(new Float32Array(pos.count * 3), 3);
    const dye = new T.Color(tone);
    for (let i = 0; i < pos.count; i++) {
      const [x, y, z, light] = shape((i % (cols + 1)) / cols, Math.floor(i / (cols + 1)) / rows);
      pos.setXYZ(i, x, y, z);
      tint.setXYZ(i, dye.r * light, dye.g * light, dye.b * light);
    }
    cloth.setAttribute("color", tint);
    cloth.computeVertexNormals();
    parts.push(cloth);
  }
  panel(80, 27, color, (u, v) => {
    const a = (u - 0.5) * tau;
    const side = Math.sin(a),
      front = Math.cos(a);
    const flare = 1 - Math.pow(1 - v, 2.1);
    const pinch = Math.pow(Math.max(front, 0), 11);
    const fold = Math.cos(4.6 * pi * v + 3.5 * Math.abs(side) + 0.4 * side);
    const crease = Math.sin(12 * a - 1.6 * v);
    const depth = 0.01 * fold + 0.006 * crease;
    const x = side * (0.073 + 0.176 * flare + depth * v);
    const y =
      0.015 -
      0.162 * v +
      (0.042 * side * side + 0.033 * pinch) * Math.sin(pi * v * 0.84) +
      0.015 * pinch * v +
      0.014 * crease * v * v +
      0.005 * fold;
    const z = front * (0.073 + (0.071 + 0.023 * side * side) * flare + depth - 0.016 * pinch);
    const hem = 1 - smooth((v - 0.935) / 0.065);
    return [x, y, z, (0.84 + 0.23 * fold + 0.06 * crease) * (0.56 + 0.44 * hem)];
  });
  if (pleats) {
    // Two layers of ivory linen tucked behind the pin.
    for (const inset of [0, 1])
      panel(42, 12, 0xfff8e5, (u, v) => {
        const s = u * 2 - 1;
        const pleat = Math.cos(s * 3 * pi - 0.26 * v);
        const x = s * (0.014 + v * (inset ? 0.046 : 0.056));
        const y = -0.078 - v * ((inset ? 0.077 : 0.147) - 0.038 * Math.abs(s) + 0.006 * pleat);
        const z = 0.143 + v * (0.013 * inset - 0.022 * s * s) + (0.003 + 0.006 * v) * pleat;
        return [x, y, z, (0.87 + 0.12 * pleat) * (inset ? 1 : 0.64 + 0.34 * smooth((v - 0.44) / 0.22))];
      });
  }
  hood.geometry = mergeGeometries(parts);
  return hood;
}

function mantle(m) {
  const { neck } = m.bones;
  const hange = m.scout === "Hange",
    levi = m.scout === "Levi";
  if (hange) spectacles(m);
  const color = levi ? 0x224638 : hange ? 0x2a4f44 : 0x355040;
  // Anchor the coat at the shoulders. Looking over one shoulder mustn't
  // drag the other half of the coat through the sleeve.
  const shoulders = new T.Group();
  neck.parent.add(shoulders);
  shoulders.position.copy(neck.position);
  shoulders.add(cloakYoke(color, levi));
  const pin = detail(shoulders);
  pin.ball(bronze, 0, -0.074, 0.143, 0.018, 0.02, 0.009);
  pin.ball(hange ? 0x168a79 : 0xe1c688, 0, -0.074, 0.15, 0.012, 0.014, 0.005);
  pin.build();
  const cols = 32,
    rows = 24;
  const geometry = new T.PlaneGeometry(1, 1, cols, rows);
  const pos = geometry.attributes.position;
  pos.setUsage(T.DynamicDrawUsage);
  const tint = new T.BufferAttribute(new Float32Array(pos.count * 3), 3);
  const dye = new T.Color(color);
  for (let i = 0; i < pos.count; i++) {
    const u = (i % (cols + 1)) / cols,
      v = Math.floor(i / (cols + 1)) / rows;
    const edge = u === 0 || u === 1 || v === 1;
    const shade = (edge ? 0.46 : 0.92) + 0.19 * Math.sin(10 * pi * u + 1.4 * v);
    tint.setXYZ(i, dye.r * shade, dye.g * shade, dye.b * shade);
  }
  geometry.setAttribute("color", tint);
  const cloth = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      side: T.DoubleSide,
      vertexColors: true,
      roughness: 0.91,
    }),
  );
  // Reuse the embroidered shield from the back of the jacket. Mapping
  // the shield in cloth space makes it fold with the same vertices and
  // light as the wool, including on a banking turn. Ghosts have no map.
  if (m.mesh) {
    cloth.material.map = m.mesh.material.map;
    cloth.material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", "").replace(
        "#include <color_fragment>",
        `
          #include <color_fragment>
          vec2 stitch = vec2((.5 - vMapUv.x) * 4.94, (.518 - vMapUv.y) * 4.06);
          float seam = max(max(abs(stitch.x), -stitch.y), stitch.y + .473 * abs(stitch.x));
          vec2 atlas = (vec2(933., 296.) + vec2(50., 60.) * clamp(stitch, -1., 1.)) / 1254.;
          vec3 crest = texture2D(map, vec2(atlas.x, 1. - atlas.y)).rgb;
          float weave = .83 + .13 * sin(61. * vMapUv.x + vMapUv.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, crest * weave, 1. - smoothstep(.979, 1.018, seam));
        `,
      );
    };
  }
  cloth.frustumCulled = false;
  cloth.castShadow = cloth.receiveShadow = true;
  shoulders.add(cloth);
  // Expose this frame's cloth grid in shoulder space for the fitted cape.
  // The controller already accounts for the drum, turns and ground contact.
  if (levi) m.cape = geometry;
  const hem = new V(),
    reel = new V(),
    ground = new V(),
    inverse = new T.Matrix4(),
    fromNeck = new T.Matrix4();
  return (t, speed, turn, tilt, menu, wind, down) => {
    // Follow the already integrated wind field. Keep the shoulders pinned
    // while the tip carries the bank through release and into recovery.
    shoulders.position.copy(neck.position);
    neck.updateWorldMatrix(true, false);
    shoulders.updateWorldMatrix(false, false);
    inverse.copy(shoulders.matrixWorld).invert();
    fromNeck.multiplyMatrices(inverse, neck.matrixWorld);
    // Centre the clearance envelope on the pressure drum in this pose,
    // since the waist and the shoulders can rotate independently.
    reel.set(0, 0.082, -0.168).applyMatrix4(m.bones.hips.matrixWorld).applyMatrix4(inverse);
    const load = wind?.weight ?? speed;
    for (let j = 0; j <= rows; j++) {
      const v = j / rows;
      // Sample the short streamer in its own frame. A fallen Scout has
      // world-space cloth points instead of the wind pose in neck space.
      const path = down ? down.cloth[1].points : wind?.paths[1];
      if (path) {
        const at = v * (path.length - 1);
        const k = Math.min(path.length - 2, Math.floor(at));
        hem.lerpVectors(path[k].p, path[k + 1].p, at - k).applyMatrix4(down ? inverse : fromNeck);
      } else hem.set(-v * 0.2, -v * 0.51, -0.075 - 0.19 * v);
      const shift = Math.sin(8 * v - 5 * t);
      const weight = smooth(v * 2.75);
      // At rest the hem hangs between the sleeves. Spread it only once
      // the gas jets and slipstream have lifted it clear of the elbows.
      const width = 0.11 + 0.092 * smooth(v * 4) + (0.026 + 0.119 * load) * v;
      // The streamer's free end can fly over the head in a tumble.
      // A full cape stays pinned across both shoulders and over the kit.
      if (down) hem.y = Math.min(hem.y, -0.18 * v);
      const drift = down ? reel.x * 0.4 + hem.x * 0.26 : lerp(reel.x * 0.18, hem.x * 0.5, load);
      for (let i = 0; i <= cols; i++) {
        const u = (i / cols) * 2 - 1;
        const crease = (0.011 + v * 0.009) * Math.cos(5 * pi * u + v * 1.4 + 0.23 * shift);
        const x = u * width + weight * (drift + v * 0.024 * turn);
        const y = -0.027 - 0.55 * v - 0.042 * u * u;
        const z = -0.075 - 0.113 * smooth(v * 4) + (0.052 - 0.041 * weight) * u * u;
        const flutter = down ? 0 : v * v * (0.036 + 0.04 * load) * Math.sin(9 * v - 6 * t + 3 * u);
        const fall = weight * (down ? 0.42 : 0.18 + load * 0.79);
        const vertical = lerp(y, hem.y - 0.051 * (1 + u * u), fall) + flutter;
        const depth = lerp(z, Math.min(-0.156, hem.z - 0.034), fall) + crease + 0.017 * shift * v;
        const radius = ((x - reel.x) / 0.247) ** 2 + ((vertical - reel.y) / 0.222) ** 2;
        const clearance = reel.z - 0.113 + 0.09 * radius + crease * 0.38;
        const lift = Math.max(0, depth - clearance) * smooth(2.22 - radius) * weight;
        const index = j * (cols + 1) + i;
        if (down) {
          ground.set(x, vertical, depth - lift).applyMatrix4(shoulders.matrixWorld);
          ground.y = Math.max(ground.y, 0.009);
          ground.applyMatrix4(inverse);
          pos.setXYZ(index, ground.x, ground.y, ground.z);
        } else pos.setXYZ(index, x, vertical, depth - lift);
      }
    }
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
  };
}

function scarf(bones) {
  const cloth = [];
  const wrap = collar();
  bones.neck.add(wrap);
  for (let s of [0, 1]) {
    let plane = new T.PlaneGeometry(1, 1, 34, 8);
    let tail = new T.Mesh(plane, silk);
    tail.castShadow = tail.receiveShadow = true;
    tail.frustumCulled = false;
    bones.neck.add(tail);
    cloth.push(plane);
  }
  const sample = new V(),
    inverse = new T.Matrix4();
  return (t, speed, turn, tilt, menu, airflow, body) => {
    const load = airflow?.weight ?? speed;
    const nod = Math.sin(bones.head.rotation.x);
    wrap.rotation.set(
      -0.127 * nod + load * (0.023 + 0.009 * Math.sin(t * 14)),
      0.136 * Math.sin(bones.head.rotation.y),
      -0.118 * Math.sin(bones.neck.rotation.z),
    );
    wrap.scale.y = 1 - 0.079 * nod - 0.042 * load + 0.008 * Math.sin(3.2 * t);
    if (body) {
      bones.neck.updateWorldMatrix(true, false);
      inverse.copy(bones.neck.matrixWorld).invert();
    }
    for (let s = 0; s < 2; s++) {
      let g = cloth[s],
        att = g.attributes.position;
      if (body) laySilk(att, inverse, bones.neck, body, s, t);
      else
        for (let i = 0; i < att.count; i++) {
          const u = (i % 35) / 34,
            v = Math.floor(i / 35) / 8 - 0.5;
          silkPoint(sample, s, u, v, t, speed, turn, tilt, menu, airflow);
          att.setXYZ(i, sample.x, sample.y, sample.z);
        }
      // Both strands emerge from the folds at the back. Keep the seam
      // inside the cowl through menu gusts, flight and a ragdoll fall.
      for (let row = 0; row <= 8; row++) {
        const k = row * 35;
        const y = (row / 8 - 0.5) * 0.098;
        const x = menu ? -0.038 : 0.038;
        att.setXYZ(k, x, y, -0.046);
        att.setXYZ(
          k + 1,
          lerp(x, att.getX(k + 1), 0.76),
          lerp(y, att.getY(k + 1), 0.8),
          lerp(-0.046, att.getZ(k + 1), 0.73),
        );
      }
      att.needsUpdate = true;
      g.computeVertexNormals();
    }
  };
}
// Grow the fluted ivory shell from the same ridges used to find contact.
function ivoryCrest(m) {
  const wrist = m.sides[1].hand;
  const shell = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.57, metalness: 0.039 });
  const a = detail(wrist),
    z = crestZ;
  const length = z + 0.988,
    middle = z - 0.5 * length;
  // A few extra rings only at the hand let the contact shadow soften
  // where the long ridges emerge from under the fingers.
  function rib(color, x, y, radius, span, sides) {
    const rings = [middle + span / 2, 0.155, 0.084, 0.038, -0.038, -0.084, -0.155, middle - span / 2];
    const tube = new T.CylinderGeometry(radius, radius, span, sides, rings.length - 1);
    const pos = tube.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const row = Math.round((1 - tube.attributes.uv.getY(i)) * (rings.length - 1));
      if (Math.abs(pos.getY(i)) < span * 0.49) pos.setY(i, rings[row] - middle);
    }
    const { position, color: tint } = a.add(tube, color, x, y, middle, pi / 2).attributes;
    for (let i = 0; i < position.count; i++) {
      const shade = 0.22 + 0.78 * smooth((Math.abs(position.getZ(i)) - 0.035) / 0.122);
      tint.setXYZ(i, tint.getX(i) * shade, tint.getY(i) * shade, tint.getZ(i) * shade);
    }
  }

  rib(0xb5b6b5, 0, 0, 0.0139, length, 20);
  for (let j = 0; j < 11; j++) {
    const t = (tau * j) / 11;
    rib(j % 3 ? 0xd8d7d1 : 0x929394, 0.0123 * Math.sin(t), 0.0123 * Math.cos(t), 0.0021, length - 0.01, 7);
  }

  a.add(new T.CylinderGeometry(0.0145, 0.025, 0.096, 8), 0xe9e7df, 0, 0, -1.001, pi / 2);
  a.add(new T.ConeGeometry(0.025, 0.109, 8), 0xd1d0cb, 0, 0, -1.103, -pi / 2);
  a.add(new T.CylinderGeometry(0.045, 0.013, 0.129, 18), 0xe5e4dc, 0, 0, z - 0.116, pi / 2);
  a.cylinder(0x98938a, 0, 0, z, 0.073, 0.332);
  for (const { x, d, t, j, fluted, girth, tips } of crest) {
    const color = [0xe1ded5, 0xf3f1ea, 0xd7d5cf, 0xb6b3ad][j % 4];
    a.cylinder(color, x, 0, z + d, girth, 0.335);
    if (fluted) a.cylinder(0xf4f3ef, x * 1.137, 0, z + d * 1.137, 0.0036, 0.337);
    for (const { sign, height } of tips)
      a.add(
        new T.ConeGeometry(girth, height, 6),
        color,
        x,
        sign * (0.166 + height / 2),
        z + d,
        0,
        t,
        sign < 0 ? pi : 0,
      );
  }
  m.relic = a.build(shell);
  gripCenter(m, m.relic.position);
  m.relic.quaternion.copy(ivoryTurn);
}
// Follow the wrist through a tumble. On impact let the prop turn at
// the palm until the exposed length clears the pavement and roof slope.
const start = new V(),
  end = new V(),
  axis = new V(),
  normal = new V(),
  zAxis = new V(0, 0, 1),
  wrist = new T.Quaternion();
export function fallenGear(m, b, district) {
  for (const [i, { blade, hand }] of m.sides.entries()) {
    const pose = b.e.model.sides[i].blade.quaternion;
    hand.getWorldQuaternion(wrist);
    blade.getWorldPosition(start);
    axis.copy(zAxis).applyQuaternion(pose).applyQuaternion(wrist);
    for (let j = 0; j < 2; j++) {
      for (const reach of [0.46, 0.92]) {
        end.copy(start).addScaledVector(axis, reach);
        end.y = Math.max(end.y, 0.029);
        for (const block of b.bounds) {
          const depth = houseContact(district.block(block), end, 0.029, normal);
          if (depth > 0) end.addScaledVector(normal, depth);
        }
        axis.subVectors(end, start).normalize();
      }
    }
    blade.quaternion.setFromUnitVectors(zAxis, axis.applyQuaternion(wrist.invert()));
  }
  m.gear?.(b.age, null, (0.025 - m.root.position.y) / m.root.scale.y);
}
export function suit(m) {
  if (m.id === "rider") {
    scoutFitting(m);
    belt(m);
    for (let limb of m.sides) mechanism(limb, limb);
    m.scarf = m.scout && m.scout !== "Mikasa" ? mantle(m) : scarf(m.bones);
    m.gear = scoutGear(m);
  } else if (m.id === "war") {
    ivoryCrest(m);
  }
  return m;
}
