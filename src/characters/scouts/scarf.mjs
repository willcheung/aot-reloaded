// Read the actual controller's wind deformation.
// Keep the folded cowl and replace just the front ends for this look.
import {
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from "three";

// The GLBs batch by material. Separate the authored ends from
// the wrap without relying on generated mesh names or a fixed vertex order.
function cowlIndex(o) {
  const g = o.geometry,
    idx = g.index;
  const { skinIndex: bone, skinWeight: weight } = g.attributes;
  if (!idx || !bone || !weight) throw Error("An indexed scarf with its binding is required");
  const n = bone.count;
  const parent = Int32Array.from({ length: n }, (_, i) => i);
  function root(i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  for (let i = 0; i < idx.count; i += 3) {
    const a = root(idx.getX(i));
    parent[root(idx.getX(i + 1))] = a;
    parent[root(idx.getX(i + 2))] = a;
  }
  const ends = new Set();
  const links = o.skeleton.bones.map((b) => /^(knot|tail)[LR]$/.test(b.name));
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 4; c++)
      if (weight.getComponent(i, c) > 0 && links[bone.getComponent(i, c)]) {
        ends.add(root(i));
        break;
      }
  }
  const keep = [];
  for (let i = 0; i < idx.count; i += 3) {
    if (!ends.has(root(idx.getX(i)))) keep.push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
  }
  return keep;
}

const dims = [35, 9],
  [cols, rows] = dims,
  count = cols * rows;
const smooth = (t) => {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
};
function ribbon(normal) {
  const g = new BufferGeometry(),
    uv = [],
    colors = [],
    indices = [];
  const red = new Color(0x8e2031);
  for (let s = 0; s < 2; s++) {
    for (let j = 0; j < rows; j++) {
      const v = j / (rows - 1);
      for (let i = 0; i < cols; i++) {
        const u = i / (cols - 1);
        const a = count * s + j * cols + i;
        const shade =
          (0.82 + 0.098 * Math.cos(12 * v + 5 * u + s) + 0.045 * Math.sin(10 * u - 27 * v)) *
          (i === cols - 1 || j === 0 || j === rows - 1 ? 0.72 : 1);
        uv.push(u * (s ? 6 : 8), v);
        colors.push(red.r * shade, red.g * shade, red.b * shade);
        if (i && j) indices.push(a - cols - 1, a - cols, a, a - cols - 1, a, a - 1);
      }
    }
  }
  g.setAttribute(
    "position",
    new Float32BufferAttribute(new Float32Array(2 * count * 3), 3).setUsage(DynamicDrawUsage),
  );
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  const m = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.89,
    normalMap: normal || null,
    side: DoubleSide,
  });
  m.name = "Scarf weave";
  const mesh = new Mesh(g, m);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.name = "Flight scarf";
  mesh.visible = false;
  return mesh;
}

export function flightScarf(root, rig, meshes, profile) {
  if (!profile.scarf || !rig.bones.muffler) return null;
  const wool = meshes.filter((q) => q.mat.name === "Wool");
  if (!wool.length) return null;
  const hinge = rig.bones.chest;
  root.updateMatrixWorld(true);
  const rest = hinge.matrixWorld.clone().invert().multiply(root.matrixWorld);
  const node = ribbon(wool[0].mat.normalMap);
  root.add(node);
  const surface = node.geometry.attributes.position;
  const basis = new Matrix4(),
    toPattern = new Matrix4(),
    flow = new Matrix4(),
    turn = new Matrix4();
  const p = new Vector3(),
    pose = new Vector3(),
    start = new Vector3();
  const h = profile.origin * 0.001;
  let pilot, sheets;
  const patches = prepare();
  function prepare() {
    const pieces = wool.map(({ o }) => {
      const g = o.geometry,
        ids = cowlIndex(o);
      const short = ids.length === g.index.count ? g : g.clone().setIndex(ids);
      return { o, g, short };
    });
    const total = pieces.reduce((a, q) => a + q.g.index.count, 0);
    const cropped = pieces.reduce((a, q) => a + q.short.index.count, 0);
    if (!cropped || cropped >= total) throw Error("The flight scarf needs both a wrap and two ends");
    return pieces;
  }
  function hide() {
    if (!node.visible) return;
    for (const { o, g } of patches) o.geometry = g;
    node.visible = false;
  }
  function sync(actor) {
    if (!actor || !wool[0].o.visible) {
      hide();
      return false;
    }
    if (pilot !== actor) {
      sheets = actor.bones.neck.children.filter(
        (q) =>
          q.isMesh &&
          q.geometry.type === "PlaneGeometry" &&
          q.geometry.parameters?.widthSegments === cols - 1 &&
          q.geometry.parameters?.heightSegments === rows - 1,
      );
      pilot = actor;
    }
    if (sheets.length !== 2) {
      hide();
      return false;
    }
    for (const { o, short } of patches) o.geometry = short;
    node.visible = true;
    // The controller is only read. Its own cloth stays with the masked actor.
    hinge.updateWorldMatrix(true, false);
    actor.bones.neck.updateWorldMatrix(true, false);
    basis.copy(root.matrixWorld).invert().multiply(hinge.matrixWorld).multiply(rest);
    toPattern.copy(basis).invert();
    turn.copy(actor.root.matrixWorld).invert().multiply(actor.bones.neck.matrixWorld);
    flow.multiplyMatrices(toPattern, turn);
    for (let s = 0; s < 2; s++) {
      const field = sheets[s].geometry.attributes.position;
      for (let j = 0; j < rows; j++) {
        const v = j / (rows - 1) - 0.5;
        for (let i = 0; i < cols; i++) {
          const u = i / (cols - 1);
          const index = j * cols + i;
          p.fromBufferAttribute(field, index);
          // Convert directions, keeping the fabric in character units. The
          // first stations gather just below the bob, above the rear collar.
          p.x -= 0.038;
          p.z += 0.046;
          const e = flow.elements,
            x = p.x,
            y = p.y,
            z = p.z;
          p.set(
            e[0] * x + e[4] * y + e[8] * z,
            e[1] * x + e[5] * y + e[9] * z,
            e[2] * x + e[6] * y + e[10] * z,
          );
          p.multiplyScalar(0.918);
          const length = (s ? 0.735 : 1.04) * u;
          const splay = smooth((length - 0.081) / 0.166);
          start.set(0.005 + 0.009 * s + 0.008 * v, h - 0.0105 - 0.00075 * s, -0.056);
          // Pin a narrow fold over the rear leather stand, then let it
          // open on the far side. The height drop clears the moving nape.
          const lengthwise = i === 0 ? 0 : i === 1 ? 0.021 : i === 2 ? 0.039 : Math.max(0.064, length);
          const gather = smooth((lengthwise - 0.021) / 0.018);
          const arc =
            0.003 * smooth(lengthwise / 0.021) +
            0.025 * gather +
            0.008 * smooth((lengthwise - 0.039) / 0.031);
          pose.set(
            0.081 * length,
            -arc + v * (0.004 + 0.004 * gather + 0.019 * smooth((lengthwise - 0.06) / 0.078)),
            -lengthwise,
          );
          pose.lerp(p, splay).add(start);
          pose.z = Math.min(
            pose.z,
            -0.056 - Math.min(0.118, lengthwise) + 0.015 * smooth((length - 0.17) / 0.2),
          );
          pose.applyMatrix4(basis);
          surface.setXYZ(s * count + index, pose.x, pose.y, pose.z);
        }
      }
    }
    surface.needsUpdate = true;
    node.geometry.computeVertexNormals();
    return true;
  }
  return { node, sync };
}
