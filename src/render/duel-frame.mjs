import { smooth } from "../shared.mjs";

// Reserve the height of the raised guard for the entire exchange.
// Following the actual crest pumps the lens with every punch.
// Shift the focus in camera space and return extra boom length.
export function frameHammer(center, dir, aspect, smith, player, height, d) {
  const extra = Math.max(0, 1.41 * smith.h - height);
  const close = 1 - smooth((d / smith.h - 0.54) / 0.63);
  const edge = 1 - smooth((aspect - 0.64) / 0.72);
  const phone = 1 - smooth((aspect - 0.45) / 0.33);
  // The point sweeps past the elbow on a lift. Shift toward the
  // outside of the arc while keeping the rival in the other third.
  const lift = smooth(smith.wind / 0.72) * (1 - smooth(smith.smash / 0.62));
  const sweep = lift * (1 - smooth((aspect - 1.15) / 0.48));
  const margin = edge * (0.285 - (0.244 - 0.117 * phone) * close) + 0.104 * sweep;
  const shift = smith.h * margin * (player ? -1 : 1);
  center.x -= dir.z * shift;
  center.z += dir.x * shift;
  center.y += extra * (0.29 + close * (0.238 + 0.034 * edge));
  const span = edge * (0.255 + close * 0.154 + 0.068 * phone) + 0.11 * sweep;
  return Math.max(extra * (player ? 0.398 : 0.458), span * smith.h);
}
