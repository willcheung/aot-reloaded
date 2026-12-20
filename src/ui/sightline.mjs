import { Ray, Vector3 } from "three";
import { castLine, clearShot } from "../world/anchors.mjs";
import { aimHook, titanReach } from "../game/grapple.mjs";
import { guidedPoint } from "../game/zones.mjs";

const gear = new Vector3();
// Show one reachable aim point until the gold reticle takes over. Check
// the path from both the lens and the belt, as in the actual grapple.
export function aimGuide(g) {
  const { p, e, district } = g;
  if (
    !p.aimRay ||
    !p.free ||
    !p.grappleAssist ||
    p.preview?.titan ||
    !e?.hp ||
    p.cable ||
    p.pass ||
    p.ready ||
    g.trial
  )
    return null;
  gear.copy(p.pos);
  gear.y += 1.05;
  const clear = (point) =>
    gear.distanceToSquared(point) <= titanReach * titanReach &&
    clearShot(district, gear, point) &&
    clearShot(district, p.aimRay.origin, point);
  if (p.zone && clear(p.zonePoint)) return p.zonePoint;
  return clear(e.pivot) ? e.pivot : clear(e.face) ? e.face : clear(e.heart) ? e.heart : null;
}

// Point in the direction the player needs to turn the camera. Projecting a
// point behind the lens loses that direction, especially while looking up.
// Keep the last side across a narrow band at the 180-degree seam.
export function turnNeedle() {
  let side = 1;
  return (cam, target) => {
    const { position, matrixWorld } = cam;
    const m = matrixWorld.elements;
    const x = target.x - position.x,
      y = target.y - position.y,
      z = target.z - position.z;
    const distance = Math.hypot(x, z);
    const horizontal = distance < 1e-6 ? 0 : Math.atan2(x * m[10] - z * m[8], -x * m[8] - z * m[10]);
    const vertical = Math.atan2(y, distance) + Math.atan2(m[9], Math.hypot(m[8], m[10]));
    if (Math.abs(horizontal) < Math.PI - 0.06 && horizontal) side = Math.sign(horizontal);
    return Math.atan2(side * Math.abs(horizontal), vertical);
  };
}

// Judge the projected contact in the same frame as the visible reticle.
// An untouched assisted camera passing across the mark isn't a manual aim.
const projected = new Vector3();
export function bladeSight(p, e, cam) {
  if (!p.ready || !e?.hp || !p.free || !(p.handSteered || p.lookHold)) return false;
  const v = projected.copy(guidedPoint(p, e)).project(cam);
  const radius = (p.aligned ? 0.096 : 0.072) * Math.max(1, 0.8 / cam.aspect);
  return v.z > 0 && v.z < 1 && (v.x * cam.aspect) ** 2 + v.y ** 2 <= radius ** 2;
}

export function sightline(g, cam) {
  const { p } = g;
  p.aligned = !g.you && !g.trial && bladeSight(p, g.e, cam);
  p.sight = p.preview = null;
  const ready = !(g.you || p.pin || g.down || p.stun || p.grip || !p.gas || p.cable || g.swarm?.shift);
  if (ready && (p.free || !p.grappleAssist)) {
    const lens = (p.aimRay ??= new Ray());
    lens.origin.copy(cam.position);
    cam.getWorldDirection(lens.direction);
    p.sight = castLine(g.district, lens.origin, lens.direction, p.pos);
  } else p.aimRay = null;
  if (ready && !g.trial) p.preview = aimHook(g);
}
