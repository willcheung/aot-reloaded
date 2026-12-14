import * as T from "three";
import atlas from "./textures/atlas.png";
import modern from "./textures/modern.png";
import sky from "./textures/sky.png";
import tree from "../../assets/textures/tree.png";
export const scene = new T.Scene(),
  cam = new T.PerspectiveCamera(60, 1, 0.065, 760),
  renderer = makeRenderer();
function makeRenderer() {
  try {
    return new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  } catch (error) {
    document.getElementById("result").textContent =
      "WebGL 2 is unavailable. Open in Chrome with hardware acceleration enabled.";
    document.querySelector(".choices").hidden = true;
    throw error;
  }
}
document.body.prepend(renderer.domElement);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.16;
export function size(quality = 1) {
  renderer.setPixelRatio(
    Math.min(devicePixelRatio, Math.sqrt(2200000 / (innerWidth * innerHeight))) * quality,
  );
  renderer.setSize(innerWidth, innerHeight);
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
}
size();
export const V = T.Vector3,
  pi = Math.PI,
  clamp = T.MathUtils.clamp;
let seed = 458;
export function rng() {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return seed / 4294967296;
}
export function group(parent, x = 0, y = 0, z = 0) {
  let g = new T.Group();
  parent.add(g);
  g.position.set(x, y, z);
  return g;
}
const loader = new T.TextureLoader();
function load(url) {
  let t = loader.load(url);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
let skytex = load(sky),
  atlastex = load(atlas),
  bricktex = load(modern),
  trees = load(tree);
export const ready = () => [skytex, atlastex, bricktex, trees].every((t) => t.image);
const dome = new T.Mesh(
  new T.SphereGeometry(600, 64, 40),
  new T.MeshBasicMaterial({ map: skytex, side: T.BackSide, fog: false, toneMapped: false }),
);
// Center the sunset over the western roofs.
dome.geometry.scale(-1, 1, 1);
dome.material.side = T.FrontSide;
// Crossfade the panorama seam in shader space.
dome.material.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <map_fragment>",
    `
vec2 uvSky=vMapUv;
float u=uvSky.x;
float weight=0.5*smoothstep(0.0,0.07,max(0.07-u,u-0.93));
diffuseColor*=mix(texture2D(map,uvSky),texture2D(map,vec2(1.0-u,uvSky.y)),weight);
`,
  );
};
dome.rotation.y = 2.12;
dome.scale.y = 0.7;
scene.add(dome);
scene.fog = new T.FogExp2(0xe9c3a3, 0.0093);
const sun = new T.DirectionalLight(0xffd098, 4.15);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { near: 1, far: 290, left: -63, right: 63, top: 63, bottom: -63 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.bias = -0.00028;
sun.shadow.normalBias = 0.038;
let hemi = new T.HemisphereLight(0xc4d9ff, 0xd9a182, 1.21);
scene.add(sun, sun.target, hemi);
let fill = new T.DirectionalLight(0xffe7cd, 1.06);
fill.position.set(3, 4, 5);
scene.add(fill);
export function night(on) {
  dome.material.color.set(on ? 0x576ca0 : 0xffffff);
  scene.fog.color.set(on ? 0x30466e : 0xe9c3a3);
  sun.color.set(on ? 0xacceff : 0xffd098);
  sun.intensity = on ? 2.1 : 4.15;
  hemi.intensity = on ? 0.61 : 1.21;
  fill.color.set(on ? 0x9ab3f6 : 0xffe7cd);
  fill.intensity = on ? 0.77 : 1.06;
}
export function lighting(pos) {
  dome.position.copy(cam.position);
  sun.target.position.copy(pos);
  sun.position.copy(pos).add(new V(-76, 66, -89));
}
const mats = new Map();
export function mat(c) {
  if (c.isMaterial) return c;
  if (!mats.has(c)) mats.set(c, new T.MeshStandardMaterial({ color: c }));
  return mats.get(c);
}
export function mesh(g, geo, c, x = 0, y = 0, z = 0, w = 1, h = 1, d = 1) {
  let o = new T.Mesh(geo, mat(c));
  o.position.set(x, y, z);
  o.scale.set(w, h, d);
  o.castShadow = o.receiveShadow = true;
  g.add(o);
  return o;
}
const cube = new T.BoxGeometry(),
  sphere = new T.SphereGeometry(1, 20, 14),
  pole = new T.CylinderGeometry(1, 1, 1, 12),
  spire = new T.ConeGeometry(1, 1, 8);
export const box = (g, ...a) => mesh(g, cube, ...a),
  orb = (g, ...a) => mesh(g, sphere, ...a),
  cyl = (g, ...a) => mesh(g, pole, ...a);
const up = new V(0, 1, 0);
export function rod(g, c, a, b, w) {
  let v = new V(...a),
    u = new V(...b).sub(v),
    o = cyl(g, c, ...v.addScaledVector(u, 0.5).toArray(), w, u.length(), w);
  o.quaternion.setFromUnitVectors(up, u.normalize());
  return o;
}
export function ring(g, c, x, y, z, r, w, n = 36) {
  return mesh(g, new T.TorusGeometry(r, w, 7, n), c, x, y, z);
}
export function light(c) {
  return new T.MeshBasicMaterial({ color: c, toneMapped: false });
}
function gradient() {
  let b = document.createElement("canvas");
  b.width = b.height = 128;
  let ctx = b.getContext("2d"),
    grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let [s, a] of [
    [0, 1],
    [0.12, 0.62],
    [0.35, 0.21],
    [0.7, 0.048],
    [1, 0],
  ])
    grad.addColorStop(s, "rgba(255,255,255," + a + ")");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(b);
}
const flare = gradient();
export function glow(g, c, x, y, z, r, opacity = 1) {
  let s = new T.Sprite(
    new T.SpriteMaterial({
      map: flare,
      color: c,
      opacity,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      toneMapped: false,
    }),
  );
  s.position.set(x, y, z);
  s.scale.setScalar(r);
  g.add(s);
  return s;
}
export function shadow(g, r) {
  let s = mesh(
    g,
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({
      color: 0x15101a,
      map: flare,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    }),
    0,
    0.06,
    0,
    r,
    r,
  );
  s.rotation.x = -pi / 2;
  s.castShadow = false;
  return s;
}
function tile(tex, x, y) {
  let t = tex.clone();
  t.repeat.set(0.488, 0.488);
  t.offset.set(x * 0.5 + 0.006, y * 0.5 + 0.006);
  return new T.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: 0.068, roughness: 0.85 });
}
export const stone = tile(atlastex, 0, 1),
  slate = tile(bricktex, 1, 0),
  brass = 0xb28851;
const red = tile(atlastex, 1, 1),
  stucco = tile(atlastex, 0, 0),
  facade = tile(bricktex, 1, 1),
  street = tile(atlastex, 1, 0);
const world = group(scene);
export const blocks = [];
const wood = 0x403133,
  ledge = 0x907c68,
  copper = 0x31565a;
function house(x, z, w, d, h, style) {
  let roof = style % 2 ? slate : red,
    side = style % 3 ? stucco : facade,
    g = group(world, x, 0, z);
  let floors = Math.ceil(h / 8);
  for (let i = 0; i < floors; i++) {
    box(g, side, 0, ((i + 0.5) * h) / floors, 0, w, h / floors, d);
    box(g, wood, 0, ((i + 1) * h) / floors - 0.23, 0, w + 0.25, 0.23, d + 0.25);
  }
  box(g, stone, 0, 0.65, 0, w + 0.12, 1.3, d + 0.12);
  let rise = style % 4 === 0 ? 0 : 3.25;
  if (rise) {
    let rot = w < d;
    let top = group(g, 0, h, 0);
    top.rotation.y = rot ? pi / 2 : 0;
    let a = rot ? d : w,
      b = rot ? w : d;
    for (let s of [-1, 1]) {
      let panel = box(
        top,
        roof,
        0,
        rise * 0.5,
        s * (b * 0.25 + 0.16),
        a + 0.72,
        0.28,
        Math.hypot(b * 0.5 + 0.5, rise),
      );
      panel.rotation.x = s * Math.atan2(rise, b * 0.5 + 0.5);
      let tri = mesh(
        top,
        new T.CylinderGeometry(1, 1, a + 0.02, 3).rotateY(pi / 2).rotateZ(pi / 2),
        stone,
        0,
        rise / 3,
        0,
        1,
        (2 * rise) / 3,
        b / Math.sqrt(3),
      );

      if (s === 1) top.remove(tri);
      for (let j = -1; j <= 1; j++) {
        let u = j * a * 0.295;
        box(top, stone, u, 1.36, s * b * 0.302, 1.55, 1.67, 1.4);
        box(top, wood, u, 1.51, s * (b * 0.302 + 0.72), 0.82, 1, 0.09);
        box(top, slate, u, 2.24, s * b * 0.302, 1.83, 0.23, 1.83).rotation.x = 0.17 * s;
      }
    }
    box(top, wood, 0, rise, 0, a + 0.9, 0.22, 0.23);
  } else {
    if (w > 20) {
      for (let a = -3; a <= 3; a++)
        for (let b = -2; b <= 2; b++) box(g, street, a * 3.2, h, b * 3.46, 3.2, 0.24, 3.46);
    } else box(g, street, 0, h, 0, w + 0.4, 0.24, d + 0.4);
  }
  for (let s of [-1, 1]) {
    let cx = s * w * 0.36,
      cz = d * (rng() - 0.5) * 0.72;
    box(g, stone, cx, h + 1.75, cz, 0.87, 4.2, 1.2);
    box(g, wood, cx, h + 3.92, cz, 1.12, 0.22, 1.4);
    for (let u of [-1, 1]) cyl(g, wood, cx, h + 4.32, cz + 0.32 * u, 0.18, 0.7, 0.18);
  }
  blocks.push({ x, z, w, d, h, rise, axis: w < d ? "x" : "z" });
}
function tower(x, z, h) {
  let g = group(world, x, 0, z);
  for (let i = 0; i < 4; i++) {
    box(g, stone, 0, ((i + 0.5) * h) / 4, 0, 6.6, h / 4, 6.6);
    box(g, ledge, 0, ((i + 1) * h) / 4, 0, 7, 0.45, 7);
  }
  for (let i = 0; i < 4; i++) {
    let edge = group(g);
    edge.rotation.y = (i * pi) / 2;
    box(edge, ledge, 3, h * 0.5, 3, 1, h, 1);
    for (let j = -1; j < 2; j++) {
      box(edge, wood, j * 1.65, h - 3.4, 3.34, 1.06, 4.3, 0.12);
      orb(edge, wood, j * 1.65, h - 1.26, 3.34, 0.52, 0.7, 0.07);
    }
    mesh(edge, spire, copper, 3, h + 2.2, 3, 0.97, 4.6, 0.97);
    box(edge, 0x871f22, 1.7, h * 0.54, 3.38, 1.5, 8, 0.1);
    box(edge, brass, 1.7, h * 0.54 - 2.94, 3.45, 1.46, 0.16, 0.04);
  }
  mesh(g, spire, copper, 0, h + 6.8, 0, 4.5, 14, 4.5);
  cyl(g, brass, 0, h + 14, 0, 0.1, 5, 0.1);
  orb(g, brass, 0, h + 14, 0, 0.48, 0.59, 0.48);
  blocks.push({ x, z, w: 6.8, d: 6.8, h, rise: 0 });
}
for (let i = -6; i <= 6; i++)
  for (let j = -6; j <= 6; j++) {
    let x = i * 26 + 13,
      z = j * 26 + 13;
    if ((i === -1 && j === 2) || (i === 0 && j === 2)) continue;
    if ((i === -2 && j === 0) || (i === 1 && j === -1) || rng() < 0.08) tower(x, z, 26 + rng() * 14);
    else house(x, z, 13 + rng() * 4, 12 + rng() * 5, 7 + Math.floor(rng() * 4) * 3, Math.floor(rng() * 7));
  }
house(0, 67, 22, 17, 15, 4);
for (let s of [-1, 1]) {
  box(world, stone, 5.9 * s, 15.52, 58.6, 6, 0.85, 0.64);
  box(world, ledge, 5.9 * s, 16, 58.6, 6.24, 0.17, 0.87);
}
for (let i = -10; i <= 10; i++)
  for (let j = -10; j <= 10; j++) box(world, street, i * 16, -0.21, j * 16, 16, 0.4, 16);
for (let i = 0; i < 64; i++) {
  let edge = group(world);
  edge.rotation.y = (i * pi) / 32;
  box(edge, stone, 0, 14, -184, 18.5, 28, 5);
  box(edge, ledge, 0, 28, -184, 18.6, 1, 6);
  if (i % 3 === 0) box(edge, stone, 0, 17, -181, 8, 34, 8);
}
for (let idx of [0, 1, 2]) {
  let tex = trees.clone(),
    lo = [0, 0.396, 0.64][idx],
    hi = [0.394, 0.633, 1][idx];
  tex.offset.x = lo;
  tex.repeat.x = hi - lo;
  let m = new T.MeshStandardMaterial({ map: tex, side: T.DoubleSide, alphaTest: 0.5, roughness: 1 });
  let plane = new T.PlaneGeometry();
  for (let i = 0; i < 80; i++) {
    let x = Math.floor(rng() * 12 - 6) * 26 + 4.3,
      z = rng() * 286 - 143,
      h = 6 + rng() * 8;
    if (Math.abs(x) < 7 && z > 50) continue;
    for (let j = 0; j < 3; j++)
      mesh(world, plane, m, x, h / 2, z, h * (idx === 1 ? 0.49 : 0.84), h, 1).rotation.y =
        (j * pi) / 3 + rng() * 0.25;
  }
}
export function batch(g) {
  g.updateWorldMatrix(true, true);
  let inv = g.matrixWorld.clone().invert(),
    sets = new Map();
  g.traverse((o) => {
    if (!o.isMesh) return;
    let key = o.geometry.id + "-" + o.material.id;
    if (!sets.has(key)) sets.set(key, []);
    sets.get(key).push(o);
  });
  g.clear();
  for (let list of sets.values()) {
    let m = new T.InstancedMesh(list[0].geometry, list[0].material, list.length);
    list.forEach((o, i) => m.setMatrixAt(i, inv.clone().multiply(o.matrixWorld)));
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
}
batch(world);
const smoke = [];
for (let i = 0; i < 16; i++) {
  let x = (Math.floor(rng() * 9) - 4) * 26 + 9,
    z = (Math.floor(rng() * 8) - 5) * 26 + 9;
  for (let j = 0; j < 9; j++) {
    let s = new T.Sprite(
      new T.SpriteMaterial({
        map: flare,
        color: 0x534644,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    );
    scene.add(s);
    smoke.push({ s, x, z, phase: j / 9 });
  }
}
const dust = new T.BufferGeometry(),
  points = [];
for (let i = 0; i < 1500; i++) points.push(rng() * 170 - 85, rng() * 52, rng() * 170 - 85);
dust.setAttribute("position", new T.Float32BufferAttribute(points, 3));
let ash = new T.Points(
  dust,
  new T.PointsMaterial({
    color: 0xffce81,
    map: flare,
    size: 0.24,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: T.AdditiveBlending,
  }),
);
scene.add(ash);
export function atmosphere(t) {
  ash.position.set(6 * Math.sin(t * 0.43), 3 * Math.sin(t * 0.81), 3 * Math.cos(t * 0.3));
  for (let { s, x, z, phase } of smoke) {
    let q = (phase + t * 0.064) % 1;
    s.position.set(x + q * q * 16 + Math.sin(6 * q + x + t) * 1.4, 11 + q * 38, z + q * 5);
    s.scale.setScalar(9 + q * 25);
    s.material.opacity = 0.36 * (1 - q);
  }
}
