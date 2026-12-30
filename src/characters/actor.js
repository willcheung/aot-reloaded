// Browser entry point for the game, animation tools and standalone
// Three.js scenes. Load the shared atlases once before creating actors.
// This module owns no camera, renderer, game clock or input handlers.
import { makeFigure } from "./forms.js";
import { suit } from "./costume.js";
import { scoutPose, titanPose } from "../animation/motion.mjs";
export { loadTextures } from "../render/assets.js";

export function createActor(id, slot = 0, scout) {
  const actor = suit(makeFigure(id, slot, scout));
  const pose = id === "rider" ? scoutPose : titanPose;
  // The owner supplies time and optional motion controls. Advance neither
  // the game nor the other actors, including duplicates of this profile.
  actor.poseAt = (seconds, controls = {}) => {
    pose(actor, seconds, controls);
    actor.root.updateMatrixWorld(true);
    return actor;
  };
  return actor;
}
