import { Ray } from "three";
import { castLine } from "../world/anchors.mjs";
import { aimHook } from "../game/grapple.mjs";

export function sightline(g, cam) {
  const { p } = g;
  p.sight = p.preview = null;
  const ready = !(g.you || p.pin || g.down || p.stun || p.grip || p.tired || p.cable || g.swarm?.shift);
  if (ready && (p.free || !p.grappleAssist)) {
    const lens = (p.aimRay ??= new Ray());
    lens.origin.copy(cam.position);
    cam.getWorldDirection(lens.direction);
    p.sight = castLine(g.district, lens.origin, lens.direction, p.pos);
  } else p.aimRay = null;
  if (ready && !g.trial) p.preview = aimHook(g);
}
