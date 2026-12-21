import { Ray, Vector3 } from "three";
import { clearShot } from "../world/anchors.mjs";
import { bodySegments, targetRange, titanReach } from "../game/grapple.mjs";
import { downed } from "../game/zones.mjs";

const ray = new Ray();
const contact = new Vector3(),
  shoulder = new Vector3(),
  front = new Vector3(),
  gear = new Vector3();

// Use the last displayed lens, including the over-the-shoulder offset. Rank by
// entry depth, not nearest bone. A hidden arm cannot steal a chest hit.
export function pickBody(g, cam, input, height) {
  const { p } = g;
  if (
    !g.e?.hp ||
    g.down ||
    g.next ||
    p.stun ||
    p.pass ||
    p.queue ||
    p.assist ||
    input.part ||
    input.nape ||
    input.skill
  )
    return null;
  ray.origin.copy(cam.position);
  cam.getWorldDirection(ray.direction);
  gear.copy(g.p.pos);
  gear.y += 1.05;
  const pixel = 2 / (cam.projectionMatrix.elements[5] * height);
  let best = null,
    depth = Infinity;
  function hit(unit, a, b, radius, zone = -1) {
    const d2 = ray.distanceSqToSegment(a, b, null, contact);
    const d = shoulder.subVectors(contact, ray.origin).dot(ray.direction);
    if (d < 0.1 || d > targetRange + unit.h + 18) return;
    const range = gear.distanceTo(contact) - radius;
    if (range > targetRange) return;
    const miss = Math.sqrt(d2) - radius;
    if (miss > Math.min(0.57, pixel * d * (zone < 0 ? 1 : 7))) return;
    const entry = d - Math.sqrt(Math.max(0, radius * radius - d2));
    const rank = entry + (miss > 0 ? 2 + miss * 10 : 0);
    if (rank >= depth) return;
    const surface = ray.at(Math.max(0.01, entry), shoulder);
    if (!clearShot(g.district, ray.origin, surface)) return;
    let part = zone;
    if (zone === 5) {
      front.set(0, 0, 1).transformDirection(unit.model.bones.head.matrixWorld);
      if (ray.direction.dot(front) > 0.1) part = 0;
    }
    if (downed(unit)) part = 0;
    const reachable = range <= titanReach && clearShot(g.district, gear, contact);
    depth = rank;
    best = { unit, zone: part, reachable };
  }
  function visit(e) {
    if (!e?.hp || e.heart.distanceToSquared(gear) > (targetRange + e.h) ** 2) return;
    bodySegments(e, hit);
  }
  if (g.swarm && !g.p.hooked && g.p.cable !== "titan") {
    for (const unit of g.swarm.units) visit(unit);
  } else visit(g.e);
  return best;
}
