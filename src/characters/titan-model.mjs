import { BufferAttribute, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { figureRig } from "../animation/rig.mjs";
import { titanHinges } from "./titan-hinges.mjs";

// The authoring tool and the runtime must agree on names and on the
// lower render pivots used by the feet. Include the cosmetic hinges.
export function titanJoints(id) {
  const rig = figureRig(id);
  titanHinges(rig);
  return rig.list.map((bone) => ({
    name: bone.name.replaceAll(".", "_"),
    parent: rig.ids.get(bone.parent) ?? null,
    head: bone.userData.ref,
  }));
}

// Blender's edit-bone axes differ from the game's translation-only rest rig.
// Keep the surface in bind space. Resolve its weights by name once and let
// makeFigure bind it to each live actor's own bones and inverse matrices.
export async function loadTitanModel(id, bytes) {
  if (!(bytes instanceof ArrayBuffer || ArrayBuffer.isView(bytes))) throw TypeError("Expected GLB bytes");
  const buffer = ArrayBuffer.isView(bytes)
    ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
    : bytes;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(({ json }) => ({
    name: "TitanSurface",
    beforeRoot() {
      // A bad export must fall back before the loader requests any sidecars.
      if (json.buffers?.some((b) => b.uri) || json.images?.length || json.animations?.length)
        throw Error("Expected a self-contained Titan surface without clips or textures");
    },
  }));
  const { scene } = await loader.parseAsync(buffer, "");
  const meshes = [];
  scene.traverse((o) => {
    if (o.isMesh) meshes.push(o);
  });
  const [mesh] = meshes;
  if (meshes.length !== 1 || !mesh.isSkinnedMesh) throw Error("Expected one bound Titan surface");
  const rig = titanJoints(id);
  const byName = new Map(rig.map((b, i) => [b.name, i]));
  const joints = mesh.skeleton.bones.map((bone) => {
    const index = byName.get(bone.name);
    if (index == null) throw Error("Unmatched Titan joint " + bone.name);
    const delta = bone.getWorldPosition(new Vector3()).distanceTo(rig[index].head);
    if (!Number.isFinite(delta) || delta >= 0.0001) throw Error("Wrong bind position for joint " + bone.name);
    return index;
  });
  if (joints.length !== rig.length || new Set(joints).size !== rig.length)
    throw Error("Incomplete Titan rig");

  const geo = mesh.geometry;
  const { position, normal, uv, color, skinIndex, skinWeight } = geo.attributes;
  if (
    !geo.index?.count ||
    !position?.count ||
    position.itemSize !== 3 ||
    (color?.itemSize !== 3 && color?.itemSize !== 4) ||
    skinIndex?.itemSize !== 4 ||
    skinWeight?.itemSize !== 4 ||
    // The chase camera reads four contiguous weights per vertex in lens.js.
    skinWeight.isInterleavedBufferAttribute ||
    uv?.itemSize !== 2 ||
    normal?.itemSize !== 3 ||
    ![normal, color, uv, skinIndex, skinWeight].every((a) => a?.count === position.count)
  )
    throw Error("Incomplete Titan surface");

  // The Response UV layer stores pigment class and hardening coverage.
  // Hair uses the fractional class and the second coordinate along each lock.
  // Keep the existing signed portrait channel for wounds and contact tests.
  const Indices = rig.length <= 256 ? Uint8Array : Uint16Array;
  const indices = new Indices(position.count * 4);
  const portrait = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    for (let j = 0; j < 4; j++) {
      const index = joints[skinIndex.getComponent(i, j)];
      if (index == null) throw Error("Invalid Titan skin weight");
      indices[4 * i + j] = index;
    }
    const role = uv.getX(i) * 8;
    const hair = role >= 4 && role < 5;
    portrait[3 * i] = role;
    portrait[3 * i + 1] = uv.getY(i);
    portrait[3 * i + 2] = hair ? 2 : role === 0 || role === 5 ? -uv.getY(i) : 1;
  }
  geo.setAttribute("skinIndex", new BufferAttribute(indices, 4));
  geo.setAttribute("portrait", new BufferAttribute(portrait, 3));
  geo.deleteAttribute("uv");
  return geo;
}
