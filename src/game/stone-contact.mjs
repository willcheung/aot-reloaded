import { V, clamp } from "../shared.mjs";
import { contactHull } from "../world/checks.mjs";
import { stonePosition, stoneVelocity } from "../world/strikes.mjs";

// The stone and the receiving guard both move during the release tick.
// Keep the preceding bone endpoints separate from the live, reusable hull.
export function trackDefender(shot, target) {
  shot.target = target;
  shot.previous = contactHull(target).map(({ at, line }) => ({ at: at.clone(), end: at.clone().add(line) }));
}

const at = new V(),
  end = new V(),
  line = new V(),
  delta = new V(),
  center = new V();

// The distance to a moving capsule can shrink no faster than the stone
// plus its fastest endpoint. Reject impossible intervals and search the
// left half first, including grazes that enter and exit inside one tick.
function firstContact(gap, speed, lo, hi, left, right, depth) {
  if (left <= 0) return lo;
  if (left + right > speed * (hi - lo)) return Infinity;
  if (!depth) return right <= 0 ? hi : Infinity;
  const mid = (lo + hi) / 2;
  const middle = gap(mid);
  const first = firstContact(gap, speed, lo, mid, left, middle, depth - 1);
  return first < Infinity ? first : firstContact(gap, speed, mid, hi, middle, right, depth - 1);
}

export function advanceThrow(shot, dt) {
  const { age, duration } = shot;
  const step = Math.min(dt, duration - age);
  // Match the physical radius used for roofs and trees.
  const radius = shot.launch.scale.x * 0.96;
  const speed = Math.max(
    stoneVelocity(shot, age / duration, center).length(),
    stoneVelocity(shot, (age + step) / duration, center).length(),
  );
  const hull = contactHull(shot.target);
  let earliest = step,
    site = null;
  for (let i = 0; i < hull.length; i++) {
    const body = hull[i],
      last = shot.previous[i];
    end.addVectors(body.at, body.line);
    const relative = speed + Math.max(last.at.distanceTo(body.at), last.end.distanceTo(end)) / dt;
    function gap(t) {
      stonePosition(shot, (age + t) / duration, center);
      at.lerpVectors(last.at, body.at, t / dt);
      line.lerpVectors(last.end, end, t / dt).sub(at);
      delta.subVectors(center, at);
      const u = clamp(delta.dot(line) / Math.max(1e-8, line.lengthSq()), 0, 1);
      at.addScaledVector(line, u);
      return delta.subVectors(center, at).length() - body.r - radius;
    }
    const left = gap(0);
    if (left <= relative * earliest) {
      const t = firstContact(gap, relative, 0, earliest, left, gap(earliest), 12);
      if (t < Infinity) {
        earliest = t;
        gap(t);
        site = at.clone().addScaledVector(delta.normalize(), body.r);
        if (!t) break;
      }
    }
    last.at.copy(body.at);
    last.end.copy(end);
  }
  shot.age = age + earliest;
  stonePosition(shot, shot.age / duration);
  return site;
}
