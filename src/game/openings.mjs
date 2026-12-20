// One opportunity per disable. Use the same clock as the injury and
// the strike window, so hit stop and focus never run down a bonus.
import { regionOf } from "./zones.mjs";

const windowSeconds = { leg: 3.6, arm: 3.1, face: 2.7 };
export function openFollowUp(g, zone, exposed = false) {
  const part = regionOf(zone);
  const reach = part === "arm" ? Math.max(0, g.e.h - 26) / 20 : 0;
  const duration = windowSeconds[part] + reach + (part === "leg" && g.e.fall?.response.exposed ? 0.65 : 0);
  g.opening = { target: g.e, part, exposed, duration, until: g.time + duration };
}

export function timeLeft(g) {
  const offer = g.opening;
  if (!offer || offer.target !== g.e || !g.e.hp || g.result || g.down || g.swarm?.shift || g.swarm?.failure)
    return 0;
  return Math.max(0, offer.until - g.time);
}

// Consume the opportunity on the first damaging nape contact. In
// particular the second stroke of a Crosscut can't collect it twice.
export function takeFollowUp(g, perfect) {
  const opening = timeLeft(g) ? g.opening : null;
  g.opening = null;
  if (!opening) return null;
  const points = perfect ? 300 : 150;
  g.followUps++;
  g.followPoints += points;
  return { part: opening.part, points, exposed: opening.exposed };
}
