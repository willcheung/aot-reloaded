import { openFollowUp } from "../game/openings.mjs";
import { respond } from "./reaction.mjs";
import { registerCut, bladeStop } from "../game/blade.mjs";
import { V, clamp } from "../shared.mjs";
import { blocksWith, integrity, parts, regionOf, sideOf } from "../game/zones.mjs";
import { cancel } from "../characters/giant.mjs";
import { startFall } from "./fall.mjs";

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
    openFollowUp(g, zone);
    locks[zone] = kind === "face" ? 7.4 : 5.2;
  }
  if (!remaining && kind === "leg") {
    // Transfer the moving rig into the same world solver used for a
    // finishing fall. The damaged knee yields, the opposite foot catches.
    const force = Math.sqrt(e.h / 18);
    const forward = new V(Math.sin(e.yaw), 0, Math.cos(e.yaw));
    const impulse = new V(forward.z, 0, -forward.x).multiplyScalar(side);
    impulse.y = -0.31;
    impulse.addScaledVector(forward, 0.63).multiplyScalar(force * clamp(8.4 + pass.speed * 0.094, 8.4, 11.2));
    const body = startFall(g, e, impulse);
    body.temporary = true;
    body.response.lead = side;
    body.response.buckle = side;
    const weak = body.legs[side > 0 ? 1 : 0];
    weak.knee.v.addScaledVector(forward, 3.4 * force);
    weak.knee.v.y -= 2.9 * force;
    weak.leg.v.y -= 3.3 * force;
    locks[1] = locks[2] = 6.8;
    e.vel.set(0, 0, 0);
    e.loft = 0;
    e.dropSpeed = null;
    e.sieging = false;
    cancel(e, 1);
    e.pose.release = null;
    g.topples++;
    g.emit("topple", point, zone, parts[zone], { cut });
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
