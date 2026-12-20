import { openFollowUp } from "../game/openings.mjs";
import { respond } from "./reaction.mjs";
import { registerCut, bladeStop } from "../game/blade.mjs";
import { V, clamp } from "../shared.mjs";
import { blocksWith, integrity, parts, regionOf, sideOf } from "../game/zones.mjs";
import { cancel } from "../characters/giant.mjs";
import { startFall } from "./fall.mjs";
import { armRecovery, braced, disabledArm } from "../game/vulnerability.mjs";

// A blow that takes away the footing leaves the same living body in play.
// Only a later cut at the neck converts its existing fall into a finish.
export function knockOver(g, e, impulse, side) {
  if (!e.hp || e.fall) return e.fall;
  const body = startFall(g, e, impulse);
  body.temporary = true;
  body.response.buckle = side ?? body.response.lead;
  e.vel.set(0, 0, 0);
  e.loft = 0;
  e.dropSpeed = null;
  e.sieging = false;
  cancel(e, 1);
  e.pose.release = null;
  return body;
}

// A strong side can arrest the fall on a palm. With the supporting
// arm out, the shoulder rolls through and the other arm has to save it.
function buckle(g, side, cut, speed) {
  const { e } = g;
  const force = Math.sqrt(e.h / 18);
  const forward = new V(Math.sin(e.yaw), 0, Math.cos(e.yaw));
  const right = new V(forward.z, 0, -forward.x);
  const rush = clamp(e.vel.dot(forward) / 8, 0, 1);
  const exposed = disabledArm(e, side);
  const across = side * cut.sweep.dot(right);
  const drive = 0.63 + 0.34 * cut.sweep.dot(forward) + 0.47 * rush;
  const impulse = right.clone().multiplyScalar(side * (1 + 0.16 * across));
  impulse.y = exposed ? -0.51 : -0.31;
  impulse.addScaledVector(forward, drive).multiplyScalar(force * clamp(8.4 + speed * 0.094, 8.4, 11.2));
  const body = knockOver(g, e, impulse, side);
  body.response.lead = side;
  body.response.exposed = exposed;
  body.response.rush = rush;
  const index = side > 0 ? 1 : 0;
  const weak = body.legs[index];
  weak.knee.v.addScaledVector(forward, (4.5 + 2 * rush) * force);
  weak.knee.v.y -= 3.9 * force;
  weak.leg.v.y -= 4.3 * force;
  weak.ankle.v.addScaledVector(forward, -2.7 * force);
  // Apply a couple around the ribs. No teleports to a canned landing
  // point and no change to the translation of the whole body.
  const drop = force * (exposed ? 6.4 : 2.8 + 1.5 * rush);
  body.arms[index].shoulder.v.y -= drop;
  body.arms[1 - index].shoulder.v.y += drop;
  if (exposed) {
    body.chest.v.addScaledVector(right, 2.4 * force * side);
    body.head.v.addScaledVector(forward, 2.1 * force);
  }
  return exposed;
}

// Limb hits have a separate resource. They never subtract nape bars,
// trigger wave advancement, grant a kill, or refill the scout's gas.
export function hitPart(g, pass) {
  const { p, e } = g,
    { zone } = pass;
  const point = p.zonePoint;
  p.contact = p.focus = p.intent = 0;
  p.ready = p.precision = false;
  if (!e.hp || e.fall || e.pose.rise || e.refractory?.[zone] > 0) {
    g.emit("resist", point, zone, parts[zone]);
    p.zone = 0;
    return;
  }
  const cut = registerCut(g, point, zone, pass.speed, pass);
  const kind = regionOf(zone);
  const side = sideOf(zone);
  const remaining = integrity(e, zone) - 1;
  const caught = blocksWith(e, zone);
  const strikes = (e.wounds ??= new Uint8Array(parts.length));
  const locks = (e.refractory ??= new Float32Array(parts.length));
  strikes[zone] = remaining ? strikes[zone] + 1 : 0;
  bladeStop(g, remaining ? 5 : 8);
  g.partHits++;
  // Both knees lock on a topple. Remember which one was actually hit.
  if (e.normal) e.injuryZone = zone;
  if (!remaining) {
    p.zone = 0;
    if (kind !== "leg" && !braced(e)) openFollowUp(g, zone);
    locks[zone] = kind === "face" ? 7.4 : armRecovery;
  }
  if (!remaining && kind === "leg") {
    e.stanceBroken = true;
    const exposed = buckle(g, side, cut, pass.speed);
    openFollowUp(g, zone, exposed);
    locks[1] = locks[2] = 6.8;
    g.topples++;
    g.emit("topple", point, zone, parts[zone], { cut, exposed });
    return true;
  }
  if (!remaining) {
    const hold = kind === "arm" ? (caught ? 2.43 : 1.55) : 1.94;
    if (!e.guard || caught || kind === "face") {
      cancel(e, hold);
      e.sieging = false;
    }
    // Losing the use of a guarding arm leaves one follow-up unprotected.
    if (kind === "arm" && !e.guard) e.openTime = hold + 1.52;
  }
  respond(e, cut, !remaining);
  g.emit(remaining ? "wound" : kind === "arm" ? "arm" : "daze", point, remaining, parts[zone], { cut });
  if (caught) g.emit("disarm", point, zone, e.id);
  return true;
}
