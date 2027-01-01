import * as T from "three";
import { loadTitanModel } from "../characters/titan-model.mjs";
import attackModel from "../../assets/titans/attack.glb";
import armored from "../../assets/textures/revised/armored.png";
import female from "../../assets/textures/revised/female.png";
import war from "../../assets/textures/revised/war.png";
import colossal from "../../assets/textures/revised/colossal.png";
import jaw from "../../assets/textures/revised/jaw.png";
import beast from "../../assets/textures/revised/beast.png";
import attack from "../../assets/textures/revised/attack.png";
import revised from "../../assets/textures/revised/faces.png";
import mikasa from "../../assets/textures/cast/mikasa.png";
import mikasaFace from "../../assets/textures/cast/mikasa-face.png";
import scouts from "../../assets/textures/cast/scouts.png";
import faces from "../../assets/textures/cast/portraits.png";
import horizon from "../../assets/textures/ward/horizon.png";
import facade from "../../assets/textures/ward/stonework.png";
import masonry from "../../assets/textures/ward/materials.png";
import market from "../../assets/textures/ward/market.png";
import tree from "../../assets/textures/tree.png";
import swarmFaces from "../../assets/textures/swarm/dazed.png";
import woodland from "../../assets/textures/ward/woodland.png";
import foliage from "../../assets/textures/ward/foliage.png";

export const textures = {};
export const titanModels = new Map();
const models = { attack: attackModel };
async function readModel(asset) {
  if (!import.meta.webBuild) return asset;
  const response = await fetch(asset, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw Error("Model HTTP " + response.status);
  return response.arrayBuffer();
}

const sources = {
  woodland,
  foliage,
  swarmFaces,
  armored,
  female,
  war,
  colossal,
  jaw,
  beast,
  attack,
  revised,
  mikasa,
  mikasaFace,
  scouts,
  faces,
  horizon,
  facade,
  masonry,
  tree,
  market,
};
// The menu and the 3D models share both portrait sheets. Drawing from the
// decoded image also works offline and avoids a second CSS image request.
export function portraitTile({ face, revised: column }) {
  const original = column == null;
  const image = (original ? textures.faces : textures.revised).image;
  const size = image.width / (original ? 4 : 3);
  const width = size * 0.79;
  const x = (column ?? face % 4) * size + (size - width) / 2;
  const y = original ? Math.floor(face / 4) * size : 0;
  const tile = document.createElement("canvas");
  tile.width = 158;
  tile.height = 200;
  tile.setAttribute("aria-hidden", "true");
  const ctx = tile.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, x, y, width, size, 0, 0, tile.width, tile.height);
  return tile;
}

export async function loadTextures(progress = () => {}) {
  let n = 0;
  const loader = new T.TextureLoader();
  const entries = Object.entries(sources);
  await Promise.all(
    entries.map(async ([name, url]) => {
      // Skip the procedural body atlas when its replacement is ready.
      // The shared portrait sheet still supplies the menu and other Titans.
      if (models[name] && !titanModels.has(name)) {
        try {
          titanModels.set(name, await loadTitanModel(name, await readModel(models[name])));
        } catch (error) {
          console.warn("Using the standard " + name + " model", error);
        }
      }
      if (!titanModels.has(name)) {
        const t = await loader.loadAsync(url);
        t.anisotropy = 4;
        t.colorSpace = T.SRGBColorSpace;
        textures[name] = t;
      }
      progress(++n / entries.length);
    }),
  );
}
// Sample a scalar relief channel from the game material at mesh construction time.
const heights = new WeakMap();
export function relief(map) {
  if (heights.has(map)) return heights.get(map);
  let { width: w, height: h } = map.image,
    c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const context = c.getContext("2d", { willReadFrequently: true });
  context.drawImage(map.image, 0, 0);
  let src = context.getImageData(0, 0, w, h).data;
  let pixels = new Uint8Array(w * h),
    opaque = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < pixels.length; i++, j += 4) {
    opaque[i] =
      Math.max(src[j], src[j + 1], src[j + 2]) - Math.min(src[j], src[j + 1], src[j + 2]) > 7 ||
      src[j] < 67 ||
      src[j] > 170;
    pixels[i] = src[j] * 0.35 + src[j + 1] * 0.51 + src[j + 2] * 0.14;
  }
  let sample = (x, y) =>
    pixels[Math.max(0, Math.min(w - 1, Math.round(x))) + w * Math.max(0, Math.min(h - 1, Math.round(y)))] /
    255;
  // Constrain UVs to the painted surface on each horizontal scanline.
  sample.inset = (x, y, origin) => {
    let i = Math.round(x),
      row = Math.round(y) * w,
      toward = x > origin ? -1 : 1;
    if (opaque[row + i] && opaque[row + i - 3 * toward]) return x;
    let start = i;
    while (Math.abs(i - start) < 36 && opaque[row + i] === 0) i += toward;
    return i + 3 * toward;
  };
  heights.set(map, sample);
  return sample;
}
