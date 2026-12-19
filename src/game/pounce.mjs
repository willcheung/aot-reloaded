// Jaw's paws compress at takeoff and touchdown. The same arc feeds the
// leap, the line attached to the moving neck, and the strike cue.
import { clamp, pi, sat, smooth } from "../shared.mjs";

export const pounceTime = 0.83;
export function pounceHeight(e, ahead = 0, duel = false) {
  const phase = sat(e.smash + ahead / pounceTime);
  if (phase >= 1 || phase <= 0) return 0;
  // The claws reach about half a body length at full extension.
  const lift = duel ? clamp(e.target.y - e.h * 0.528, 2.4, 15.6) : clamp(e.target.y - e.h * 0.34, 3.71, 14);
  const arc = Math.sin(pi * phase);
  return arc * lift * (1 - Math.max(0, 1 - arc / 0.34) ** 2);
}
// Keep the neck forecast and the two forelimbs on the same clock.
// The pelvis lands at t = 0. The shoulders continue down briefly.
export function landingTime(p) {
  return p.smash ? (p.smash - 1) * pounceTime : p.pounceRest;
}
export function pounceLoad(t) {
  return t < 0.024 ? smooth((t + 0.14) / 0.164) : 1 - smooth((t - 0.024) / 0.216);
}
export function neckLead(e, seconds) {
  if (!e.low) return 0;
  const t = e.smash ? landingTime(e) : e.pose?.pounceRest;
  if (t == null) return 0;
  const arc = e.smash ? pounceHeight(e, seconds) - e.pos.y : 0;
  // The vertical projection of the hip-to-neck chain shortens by
  // 7.4% of standing height when both elbows carry the landing.
  return arc + 0.074 * e.h * (pounceLoad(t) - pounceLoad(t + seconds));
}
