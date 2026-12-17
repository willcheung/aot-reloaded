// Jaw's paws compress at takeoff and touchdown. The same arc feeds the
// leap, the line attached to the moving neck, and the strike cue.
import { clamp, pi, sat } from "../shared.mjs";

export const pounceTime = 0.83;
export function pounceHeight(e, ahead = 0, duel = false) {
  const phase = sat(e.smash + ahead / pounceTime);
  if (phase >= 1 || phase <= 0) return 0;
  // The claws reach about half a body length at full extension.
  const lift = duel ? clamp(e.target.y - e.h * 0.528, 2.4, 15.6) : clamp(e.target.y - e.h * 0.34, 3.71, 14);
  const arc = Math.sin(pi * phase);
  return arc * lift * (1 - Math.max(0, 1 - arc / 0.34) ** 2);
}
export function neckLead(e, seconds) {
  return e.low && e.smash > 0 ? pounceHeight(e, seconds) - e.pos.y : 0;
}
