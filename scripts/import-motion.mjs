// Offline only. Bake source rotations into the rig's common (+Y up, +Z forward)
// rest axes. Never bring source meshes, translation, or bone lengths into play.
import { readFile, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { AnimationMixer, LoopOnce, Quaternion } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { BVHLoader } from "three/addons/loaders/BVHLoader.js";

export async function readMotion(file) {
  if (/\.bvh$/i.test(file)) {
    const { skeleton, clip } = new BVHLoader().parse(await readFile(file, "utf8"));
    return { scene: skeleton.bones[0], animations: [clip] };
  }
  if (!/\.glb$/i.test(file)) throw Error("Expected a local GLB or BVH");
  const loader = new GLTFLoader();
  loader.register(({ json }) => ({
    name: "MotionOnly",
    beforeRoot() {
      if (json.buffers?.some((b) => b.uri)) throw Error("Use a self-contained GLB");
      for (const node of json.nodes) {
        delete node.mesh;
        delete node.skin;
      }
    },
  }));
  const buf = await readFile(file);
  return loader.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), "");
}

// A loop has no neutral first frame. Average one period (excluding the
// repeated endpoint) in a common quaternion hemisphere. Otherwise the
// torso keeps the bias of whichever shoulder led at frame zero.
function centerCycle(values, frames) {
  const last = new Quaternion().fromArray(values, frames * 4).normalize();
  if (last.angleTo(new Quaternion()) > 0.01) throw Error("Cycle must return to its first pose");
  const sum = [0, 0, 0, 0];
  for (let i = 0; i < frames * 4; i += 4) {
    const sign = values[i + 3] < 0 ? -1 : 1;
    for (let j = 0; j < 4; j++) sum[j] += sign * values[i + j];
  }
  const inverse = new Quaternion().fromArray(sum).normalize().invert();
  const q = new Quaternion();
  for (let i = 0; i < frames * 4; i += 4) {
    q.fromArray(values, i).normalize().multiply(inverse).toArray(values, i);
  }
  values.copyWithin(frames * 4, 0, 4);
}

export function bake({ scene, animations }, { clip, map, reference = "bind", frames = 30, range }) {
  const action =
    clip == null && animations.length === 1 ? animations[0] : animations.find((a) => a.name === clip);
  if (!action || !(action.duration > 0)) throw Error("Missing or empty clip: " + clip);
  if (!Number.isInteger(frames) || frames < 2 || frames > 7200) throw Error("Invalid frame count");
  const bounds = range === undefined ? [0, action.duration] : range;
  if (!Array.isArray(bounds) || bounds.length !== 2 || !bounds.every(Number.isFinite))
    throw Error("Expected a motion range in seconds");
  const [start, end] = bounds;
  if (start < 0 || end > action.duration || end <= start) throw Error("Invalid motion range");
  const duration = end - start;
  const bone = (name) => {
    const node = scene.getObjectByName(name);
    if (!node) throw Error("Missing source joint: " + name);
    return node;
  };
  // A pair [ancestor, end] collapses any intermediate spine or twist joints.
  // A single name takes the entire rotation from scene space.
  const tracks = Object.entries(map).map(([target, pair]) => {
    const [parent, end] = Array.isArray(pair) ? pair : [null, pair];
    const node = bone(end),
      base = parent ? bone(parent) : null;
    if (base && (base === node || !base.getObjectById(node.id))) throw Error("Invalid chain: " + pair);
    return { target, node, base, values: [] };
  });
  if (!tracks.length) throw Error("Empty joint map");
  const mixer = new AnimationMixer(scene);
  const world = (b) => (b ? b.getWorldQuaternion(new Quaternion()) : new Quaternion());
  const relative = (t) => world(t.base).invert().multiply(world(t.node));
  try {
    const player = mixer.clipAction(action).setLoop(LoopOnce, 1).play();
    player.clampWhenFinished = true;
    if (reference === "first" || reference === "cycle") mixer.setTime(start);
    else if (reference === "last") mixer.setTime(end);
    else if (reference !== "bind") throw Error("Expected bind, first, last or cycle reference");
    for (const t of tracks) {
      t.inverse = relative(t).invert();
      t.axes = world(t.base);
    }
    player.reset();
    for (let i = 0; i <= frames; i++) {
      mixer.setTime(start + (duration * i) / frames);
      for (const t of tracks) {
        const q = relative(t).multiply(t.inverse).premultiply(t.axes).multiply(t.axes.clone().invert());
        if (!(Math.abs(q.lengthSq() - 1) < 0.001)) throw Error("Invalid rotation: " + t.target);
        q.toArray(t.values, t.values.length);
      }
    }
    for (const { values } of tracks) {
      if (reference === "cycle") centerCycle(values, frames);
      for (let i = 0; i < values.length; i++) values[i] = Math.round(values[i] * 100000) / 100000;
    }
    return { duration, tracks: Object.fromEntries(tracks.map((t) => [t.target, t.values])) };
  } finally {
    mixer.stopAllAction();
    mixer.uncacheRoot(scene);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , file, out] = process.argv;
  if (!file) throw Error("Pass a GLB/BVH to list clips, or a recipe.json and output.json");
  if (!out) {
    const { animations } = await readMotion(file);
    for (const a of animations) console.log(a.name, a.duration);
  } else {
    const bank = {},
      sources = new Map();
    for (const [key, spec] of Object.entries(JSON.parse(await readFile(file, "utf8")))) {
      const path = resolve(process.argv[4] ?? dirname(file), spec.file);
      if (!sources.has(path)) sources.set(path, await readMotion(path));
      bank[key] = bake(sources.get(path), spec);
    }
    await writeFile(out, JSON.stringify(bank) + "\n");
  }
}
