// The wrist sweeps down across the committed target. Use the same span
// and orientation as strikePose, including the change in depth at each end.
// A close scout can be inside the attack radius but well outside this arc.
import { clamp } from "../shared.mjs";

export function inSwipeLane(e, p) {
  const scale = e.model.root.scale.y;
  const dx = p.pos.x - e.target.x,
    dz = p.pos.z - e.target.z;
  const c = Math.cos(e.yaw),
    s = Math.sin(e.yaw);
  const x = dx * c - dz * s,
    z = dx * s + dz * c;
  const u = clamp(x / (0.44 * scale), -1, 1);
  const offset = x - 0.44 * u * scale;
  const depth = z + 0.087 * u * u * scale;
  const vertical = p.pos.y + 0.85 - e.target.y - 0.17 * u * scale;
  const extent = 0.105 * e.h + 0.58;
  if (offset * offset + depth * depth + vertical * vertical <= extent * extent) return true;
  // A constrained wrist can still catch the body before full extension.
  return e.smash > 0.22 && e.palm.distanceToSquared(p.pos) < extent * extent;
}
