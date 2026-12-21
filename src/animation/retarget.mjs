import { Quaternion } from "three";
import { clamp } from "../shared.mjs";

// The game rig is built in common rest axes with identity local rotations.
// Sample by normalized action progress, even after a rewind or interruption.
export function rotationLayer(clip) {
  const tracks = Object.entries(clip.tracks).map(([name, values]) => {
    if (!/^(spine|chest|neck|head|(?:arm|fore|hand|thigh|shin|foot)-?1)$/.test(name))
      throw Error("Unknown or protected target: " + name);
    if (values.length < 8 || values.length % 4) throw Error("Incomplete rotation: " + name);
    const keys = [];
    for (let i = 0; i < values.length; i += 4) {
      const q = new Quaternion().fromArray(values, i);
      if (!(Math.abs(q.lengthSq() - 1) < 0.001)) throw Error("Invalid rotation: " + name);
      keys.push(q.normalize());
    }
    return { name, keys };
  });
  const delta = new Quaternion(),
    weighted = new Quaternion();
  return (model, phase, weight, mirror = false) => {
    if (!(weight > 0)) return;
    for (const { name, keys } of tracks) {
      const t = clamp(phase, 0, 1) * (keys.length - 1);
      const i = Math.min(Math.floor(t), keys.length - 2);
      delta.slerpQuaternions(keys[i], keys[i + 1], t - i);
      // Reflect a central joint about the sagittal plane for the opposite lead.
      if (mirror) delta.set(delta.x, -delta.y, -delta.z, delta.w);
      weighted.identity().slerp(delta, Math.min(weight, 1));
      model.bones[name].quaternion.premultiply(weighted);
    }
  };
}
