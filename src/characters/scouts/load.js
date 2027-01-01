import levi from "../../../assets/scouts/levi.glb";
import armin from "../../../assets/scouts/armin.glb";
import mikasa from "../../../assets/scouts/mikasa.glb";
import { loadScoutSkin } from "./skin.mjs";

async function read(asset) {
  if (!import.meta.webBuild) return asset;
  const response = await fetch(asset, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw Error("Model HTTP " + response.status);
  return response.arrayBuffer();
}

export async function loadScoutSkins() {
  const skins = new Map();
  await Promise.all(
    Object.entries({ Mikasa: mikasa, Armin: armin, Levi: levi }).map(async ([name, asset]) => {
      try {
        skins.set(name, await loadScoutSkin(await read(asset), name));
      } catch (error) {
        // Keep the procedural actor for this Scout if its download or decode fails.
        console.warn("Using the standard " + name + " model", error);
      }
    }),
  );
  return skins;
}
