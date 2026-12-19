import { Quaternion } from "three";
import { V, clamp, smooth } from "../shared.mjs";
import { clearLane } from "../game/zones.mjs";
import { spring3, stepSpring } from "../animation/spring.mjs";

// A line fixed beyond a shoulder can put the trailing lens on a
// collision course with the head, even as the scout skims clear.
// Start beside the cheek and arc over the shoulder. Keep the passing
// side through a change of lock and the reversal after a nape strike.
export function skimFrame() {
  const travel = spring3(6.6, 1);
  const head = new V(),
    away = new V(),
    side = new V();
  const goal = new V(),
    origin = new V(),
    pilot = new V(),
    candidate = new V();
  const turn = new Quaternion();
  function reset() {
    side.setScalar(0);
    travel.value.setScalar(0);
    travel.rate.setScalar(0);
  }
  function adjust(e, p, eye, focus, anchor, right, lens, dt, active) {
    goal.setScalar(0);
    if (active && e && e.face.distanceToSquared(eye) < (e.h * 0.28 + 8) ** 2) {
      const { profile, scale, bones } = e.model;
      const r = (e.h * profile.head) / (profile.bottom - profile.top);
      head.set(0, (profile.joints[0] - profile.top) * scale * 0.39, 0).applyMatrix4(bones.head.matrixWorld);
      away.subVectors(eye, head);
      const near = smooth((3.78 * r + 0.37 - away.length()) / (2.17 * r + 0.16));
      // Test the entire boom. If the head is behind the scout the
      // closest point is the anchor itself, so there's no need to turn.
      pilot.subVectors(anchor, eye);
      const u = clamp(-away.dot(pilot) / Math.max(0.01, pilot.lengthSq()), 0, 1);
      const sight = candidate.copy(away).addScaledVector(pilot, u).length();
      const risk = smooth((2.69 * r - sight) / (1.05 * r));
      const danger = Math.max(near, risk * smooth((1 - u) / 0.32));
      if (danger > 0.001) {
        if (side.lengthSq() === 0) {
          pilot.subVectors(anchor, head);
          side.copy(right).multiplyScalar(pilot.dot(right) < 0 ? -1 : 1);
        }
        // Clear the side first. On reaching brow level let the pilot
        // cross below the eye, carrying the turn over the crown.
        const high = smooth((away.y + 1.58 * r) / (2.54 * r));
        goal.copy(side).multiplyScalar(1 - 0.55 * high);
        goal.y = 0.61 + high;
        goal.setLength((2.55 * r + 0.38) * danger);
      }
    }
    if (!goal.lengthSq() && travel.value.lengthSq() < 0.00001) return reset();
    const delta = stepSpring(travel, goal, dt);
    origin.copy(eye);
    // This is a correction to a boom that already passed its wall test.
    // Check each new line and keep the nearest clear path to the pilot.
    for (let i = 1; i > 0; i -= 0.25) {
      candidate.copy(origin).addScaledVector(delta, i);
      if (
        candidate.distanceToSquared(anchor) < 1.72 ** 2 ||
        candidate.y < lens.surface(candidate.x, candidate.z, 0.18) + 0.16 ||
        !clearLane(lens, candidate, anchor, 0.12) ||
        (p.ready && !clearLane(lens, candidate, p.zone ? p.zonePoint : e.nape, 0.15))
      )
        continue;
      // Transport the composition around the scout, without steering
      // the gameplay heading or moving the selected grapple.
      turn.setFromUnitVectors(
        pilot.subVectors(anchor, origin).normalize(),
        away.subVectors(anchor, candidate).normalize(),
      );
      focus.sub(origin).applyQuaternion(turn).add(candidate);
      eye.copy(candidate);
      break;
    }
  }
  return { reset, adjust };
}
