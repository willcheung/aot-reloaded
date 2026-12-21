import { Quaternion } from "three";
import { smooth } from "../shared.mjs";
import { rotationLayer } from "./retarget.mjs";

// A torso accent on an existing strike. The live hit clock has priority.
// Keep the hand orientations while the shoulders follow the rib cage.
export function strikeLayer(clip, { hold, fade, weight, contact }) {
  if (Object.keys(clip.tracks).length !== 1 || !clip.tracks.chest)
    throw Error("Expected a single chest track");
  if (
    ![hold, fade, weight, contact].every(Number.isFinite) ||
    hold < 0 ||
    fade <= 0 ||
    weight < 0 ||
    weight > 1 ||
    contact <= 0 ||
    contact >= 1
  )
    throw Error("Invalid strike timing or weight");
  const play = rotationLayer(clip);
  const before = new Quaternion(),
    back = new Quaternion();
  // All three times are seconds. Negative offsets precede the hit.
  return (model, offset, windup, recovery, influence, mirror = false) => {
    if (
      !Number.isFinite(offset) ||
      !Number.isFinite(influence) ||
      !(windup > 0 && recovery > 0) ||
      influence <= 0 ||
      offset <= -windup ||
      offset >= recovery ||
      Math.abs(offset) <= hold
    )
      return;
    const phase = contact + offset * (offset < 0 ? contact / windup : (1 - contact) / recovery);
    const edge = Math.min(offset + windup, recovery - offset, Math.abs(offset) - hold);
    const chest = model.bones.chest.quaternion;
    before.copy(chest);
    play(model, phase, weight * Math.min(1, influence) * smooth(edge / fade), mirror);
    back.copy(chest).invert().multiply(before);
    for (const { arm } of model.sides) arm.quaternion.premultiply(back);
  };
}
