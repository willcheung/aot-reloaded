import { Line3, Ray } from "three";
import { V } from "../shared.mjs";
import { propPoint } from "../animation/articulation.mjs";

// The hip unit, blade and elbow are moving on different arcs as the
// Scout reels around a prone target. Deflect the first span at the
// actual contact, keeping the muzzle and the dart fixed.
const ray = new Ray(),
  segment = new Line3();
const strand = new V(),
  contact = new V(),
  push = new V();
const thigh = new V(),
  knee = new V(),
  fore = new V(),
  hand = new V(),
  grip = new V(),
  tip = new V();

function avoid(path, from, to, radius) {
  const end = path.length - 1;
  let changed = false;
  for (let i = 0; i < end; i++) {
    const a = path[i],
      b = path[i + 1];
    if (a.distanceToSquared(path[0]) > 4) break;
    const length = ray.direction.subVectors(b, a).length();
    if (length < 1e-5) continue;
    ray.origin.copy(a);
    ray.direction.multiplyScalar(1 / length);
    if (ray.distanceSqToSegment(from, to, strand, contact) >= radius * radius) continue;
    if (strand.distanceToSquared(a) > length * length) {
      strand.copy(b);
      segment.set(from, to).closestPointToPoint(b, true, contact);
    }
    const distance = push.subVectors(strand, contact).length();
    if (distance >= radius) continue;
    const u = strand.distanceTo(a) / length;
    const left = i ? 1 - u : 0;
    const right = i + 1 < end ? u : 0;
    if (distance < 1e-6) push.crossVectors(ray.direction, contact.subVectors(to, from));
    // Inverse weights share the correction between the adjacent
    // vertices. Limit displacement beside a fixed socket.
    const step = (radius - distance) / Math.max(0.08, left * left + right * right);
    push.setLength(Math.min(0.105, step));
    a.addScaledVector(push, left);
    b.addScaledVector(push, right);
    changed = true;
  }
  return changed;
}

export function clearStrand(path, limb) {
  limb.thigh.getWorldPosition(thigh);
  limb.shin.getWorldPosition(knee);
  limb.fore.getWorldPosition(fore);
  limb.hand.getWorldPosition(hand);
  propPoint(limb, grip, 0.08);
  propPoint(limb, tip);
  for (let pass = 0; pass < 4; pass++) {
    const leg = avoid(path, thigh, knee, 0.082);
    const arm = avoid(path, fore, hand, 0.058);
    const hilt = avoid(path, hand, grip, 0.055);
    const edge = avoid(path, grip, tip, 0.026);
    if (!leg && !arm && !hilt && !edge) break;
  }
}
