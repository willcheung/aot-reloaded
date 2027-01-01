import { BackSide, FrontSide, Material, Object3D, Quaternion, Vector3, Matrix3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { bindScout, gearScale } from "./retarget.mjs";
import { flightScarf } from "./scarf.mjs";

// These dimensions describe the neutral chin height and head length in millimetres.
// The exports share the standard gear and controller but keep their own proportions.
const profiles = {
  Armin: { origin: 1395, headHeight: 236 },
  Mikasa: { origin: 1466, headHeight: 233, scarf: true },
};

export async function loadScoutSkin(bytes, name) {
  if (!(bytes instanceof ArrayBuffer || ArrayBuffer.isView(bytes))) throw TypeError("Expected GLB bytes");
  const buffer =
    bytes instanceof ArrayBuffer
      ? bytes
      : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const { scene: root } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, "");
  return prepareScoutSkin(root, profiles[name]);
}

// Accumulate strand density in a temporary grid in head space.
function hairField() {
  const side = 64,
    slab = side * side;
  const grid = new Uint8Array(side * slab);
  const taps = [];
  for (let z = -3; z <= 3; z++)
    for (let y = -3; y <= 3; y++)
      for (let x = -3; x <= 3; x++) {
        const k = 1 - (x * x + y * y + z * z) / 16;
        if (k > 0) taps.push([x + side * y + slab * z, Math.round(255 * k * k)]);
      }
  function assign(p) {
    const x = Math.round(32 + 40 * p.x),
      y = Math.round(12 + 40 * p.y),
      z = Math.round(32 + 40 * p.z);
    if (Math.min(x, y, z) < 4 || Math.max(x, y, z) > 59) return;
    const i = x + side * y + slab * z;
    if (grid[i] === 255) return;
    for (const [d, v] of taps) if (v > grid[i + d]) grid[i + d] = v;
  }
  function shade(p) {
    const x = 32 + 40 * p.x,
      y = 12 + 40 * p.y + 0.75,
      z = 32 + 40 * p.z;
    if (Math.min(x, y, z) < 0 || Math.max(x, y, z) >= 63) return 0;
    const a = x % 1,
      b = y % 1,
      c = z % 1;
    const pos = Math.floor(x) + side * Math.floor(y) + slab * Math.floor(z);
    // Interpolate the eight corners for smooth gradients on fine skin.
    const row = (i) => grid[i] * (1 - a) + grid[i + 1] * a;
    const plane = (i) => row(i) * (1 - b) + row(i + side) * b;
    return ((1 - c) * plane(pos) + c * plane(pos + slab)) / 255;
  }
  return { assign, shade };
}

function skinContact(entry, local, field, amount) {
  const { o } = entry;
  const { position, color } = o.geometry.attributes;
  if (!color || !position) return;
  for (let i = 0; i < position.count; i++) {
    const p = local(o, i);
    const contact = field.shade(p);
    if (contact < 0.002) continue;
    const shade = amount * contact * (0.68 + 0.32 * Math.max(0, Math.min(1, (p.y - 0.25) / 0.2)));
    const gain = 1 - shade;
    color.setXYZ(i, color.getX(i) * gain, color.getY(i) * gain, color.getZ(i) * gain);
  }
  color.needsUpdate = true;
}

/** Bake contact and lock-edge falloff once, in the unposed GLB's own units.
 * Both effects follow the vertices across poses and changes of orientation. */
function shadeScoutHair(meshes, { origin, headHeight, hairOcclusion = 0.68 } = {}) {
  if (!Number.isFinite(origin) || !Number.isFinite(headHeight) || headHeight <= 0) return;
  if (!Number.isFinite(hairOcclusion) || hairOcclusion < 0 || hairOcclusion > 1)
    throw RangeError("hairOcclusion must be between 0 and 1");
  if (!hairOcclusion || !meshes.some(({ mat }) => mat.name === "Hair")) return;
  const field = hairField();
  const point = new Vector3(),
    outward = new Vector3(),
    normal = new Vector3(),
    normalMatrix = new Matrix3();
  const chin = new Vector3(0, origin * 0.001, 0);
  function local(o, i) {
    return point
      .fromBufferAttribute(o.geometry.attributes.position, i)
      .applyMatrix4(o.matrixWorld)
      .sub(chin)
      .multiplyScalar(1000 / headHeight);
  }
  const shaded = new Set(),
    materials = new Set();
  for (const { o, mat } of meshes) {
    if (mat.name !== "Hair") continue;
    const { position: p, color: c, normal: n } = o.geometry.attributes;
    if (!p || !c || shaded.has(c)) continue;
    shaded.add(c);
    if (!materials.has(mat)) {
      materials.add(mat);
      // Compensate for the darker lock sides. Sharpen the broken highlights
      // lost to normal-map filtering without adding another render pass.
      mat.color.r *= 1 + 0.115 * hairOcclusion;
      mat.color.g *= 1 + 0.173 * hairOcclusion;
      mat.color.b *= 1 + 0.295 * hairOcclusion;
      if (mat.roughness != null) mat.roughness *= 1 - 0.18 * hairOcclusion;
      mat.normalScale?.multiplyScalar(1 + 0.5 * hairOcclusion);
    }
    normalMatrix.getNormalMatrix(o.matrixWorld);
    for (let i = 0; i < p.count; i++) {
      const v = local(o, i);
      field.assign(v);
      const q = Math.max(0, Math.min(1, v.y / 0.59));
      let gain = 1 - hairOcclusion * (1 - q * q * (3 - 2 * q));
      if (n) {
        // Use the cap's outward direction, independent of camera and pose.
        outward.set(v.x, (v.y - 0.51) * 0.81, v.z + 0.04).normalize();
        const d = normal.fromBufferAttribute(n, i).applyNormalMatrix(normalMatrix).dot(outward);
        gain *= 1 - 0.62 * hairOcclusion * (1 - d * d);
      }
      c.setXYZ(i, c.getX(i) * gain, c.getY(i) * gain, c.getZ(i) * gain);
    }
    c.needsUpdate = true;
  }
  for (const entry of meshes)
    if (entry.mat.name === "Complexion") skinContact(entry, local, field, hairOcclusion * 0.87);
}

// A multisampled pixel can be covered by a narrow fibre even when its
// centre lies outside the triangle. Interpolate inside the covered part
// to avoid extrapolating colour, normals and UVs beyond the edge. Three
// r180 aliases varying to out/in in the built-in WebGL 2 shader preamble.
function hairInterpolation(shader) {
  shader.vertexShader = "#undef varying\n#define varying centroid out\n" + shader.vertexShader;
  shader.fragmentShader = "#undef varying\n#define varying centroid in\n" + shader.fragmentShader;
}

/** Bind an already decoded GLTF scene once, while at its unmodified rest pose. */
function prepareScoutSkin(root, profile) {
  const rig = bindScout(root);
  const meshes = [];
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    // Rest-pose boxes do not include flips or the full swept sword arc.
    o.frustumCulled = false;
    o.castShadow = true;
    o.receiveShadow = true;
    const mat = o.material;
    mat.shadowSide = BackSide;
    // Cotton is the alternate shirt-only sleeve under the leather.
    if (mat.name === "Cotton") o.visible = false;
    if (
      mat.name === "Hair" &&
      mat.isMeshStandardMaterial &&
      mat.onBeforeCompile === Material.prototype.onBeforeCompile
    ) {
      mat.onBeforeCompile = hairInterpolation;
      mat.needsUpdate = true;
    }
    if (["Poplin", "Hide", "Cotton"].includes(mat.name)) mat.side = FrontSide;
    meshes.push({ o, mat });
    if (mat.map) mat.map.anisotropy = 4;
    if (mat.normalMap) mat.normalMap.anisotropy = 2;
  });
  if (!meshes.length) throw Error("The asset contains no skinned geometry");
  shadeScoutHair(meshes, profile);
  const sides = rig.lines.map(({ s, blade, links }) => {
    const bone = (name) => rig.bones[name + s];
    // clearStrand uses propPoint in the controller's Y-up wrist frame. The
    // Blender hand bone points down. Rebase only the cosmetic grip socket.
    const hand = new Object3D();
    hand.name = "hand" + s + "-grip";
    hand.quaternion.copy(bone("hand").getWorldQuaternion(new Quaternion()).invert());
    hand.scale.setScalar(gearScale);
    bone("hand").add(hand);
    return {
      s,
      blade,
      hand,
      vent: links[0],
      port: bone("port"),
      tip: bone("tip"),
      fore: bone("fore"),
      thigh: bone("thigh"),
      shin: bone("shin"),
      foot: bone("foot"),
    };
  });
  const trail = flightScarf(root, rig, meshes, profile);
  function pose(source, time, player, portrait = false) {
    rig.place(source, time, player);
    // At rest the authored scarf hangs down the front of the uniform.
    trail?.sync(portrait ? null : source);
  }
  return { root, bones: rig.bones, sides, pose };
}
