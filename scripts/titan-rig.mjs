// Send the live render rig to a Blender session without exporting any artwork.
import { titanJoints } from "../src/characters/titan-model.mjs";
import { roster } from "../src/characters/blueprints.mjs";

const id = process.argv[2];
if (!roster.some((titan) => titan.id === id)) {
  throw Error("Choose a Titan from " + roster.map((titan) => titan.id).join(", "));
}
const bones = titanJoints(id).map(({ name, parent, head: { x, y, z } }) => ({
  name,
  parent,
  head: [x, -z, y], // Blender Z up, looking down -Y
}));
process.stdout.write(JSON.stringify({ id, bones }, null, 2) + "\n");
