import { Quaternion } from "three";
import { V, smooth, lerp } from "../shared.mjs";

// When a locked finish separates the scout and the body across a
// rooftop, climb over the near tiles so the wall can still be seen
// taking the hit. Nothing here changes the player's aim or heading.
export function finishFrame() {
  const boom = new V(),
    temp = new V(),
    bearing = new V();
  const rotate = new Quaternion(),
    arc = new Quaternion();
  let distance = 0,
    limit = 1;
  let overRoof = 0,
    weight = 0,
    remaining = 0,
    release = 0;
  function reset() {
    overRoof = weight = remaining = release = 0;
    limit = 1;
  }

  function place(cam, g, anchor, right, torso, portrait, dt, still, lastLens, lastAnchor) {
    if (still || g.swarm || g.forest || !g.e?.fall || g.e.hp) {
      reset();
      return;
    }
    const eye = cam.position;
    limit = 1;
    if (torso) {
      remaining = release = 0;
      // If the scout is dropping into an open street, stay on the
      // ordinary boom. A high shot there can strand the eye on the
      // wrong side of a parapet when the next target comes in.
      const { pos, vel, surface } = g.p;
      const roof = surface > 3 || g.district.surface(pos.x + vel.x * 0.39, pos.z + vel.z * 0.39, 0.3) > 3;
      // A prone finish can carry the Scout off the far side of a roof.
      // Keep the high angle while the two are still separating, then
      // ease back to the chase view before the next grapple.
      const span = Math.hypot(anchor.x - torso.x, anchor.z - torso.z);
      const held = g.e.fall.finishedAt == null ? 0 : smooth((span - 11) / 9) * smooth((g.next - 0.44) / 0.63);
      overRoof = Math.min(1, Math.max(0, overRoof + (roof ? 4 : -2.6) * dt));
      const rise = smooth((g.e.fall.age - 0.29) / 0.73) * smooth((anchor.y - torso.y - 1) / 5);
      // A fast exit from a tall Titan can leave the lens more than 30 m
      // behind the Scout. Start returning sooner as they separate so the
      // boom can catch up before the next target replaces the fallen one.
      const returnTime = 0.448 + smooth((span - 20) / 20);
      weight = Math.max(smooth(overRoof) * rise, held) * smooth(g.next / returnTime);
      if (!weight) return;
      temp.lerpVectors(anchor, torso, 0.457).addScaledVector(right, 4.93 - 3.91 * portrait);
      const height = Math.min(17, g.e.h * (0.455 + 0.232 * portrait));
      temp.y = anchor.y + lerp(height, Math.max(height, Math.min(29, span * 1.08)), held);
      eye.lerp(temp, weight);
    } else if (!remaining && weight < 0.01) {
      // Natural fade at the next spawn has already completed.
      reset();
    } else {
      // On a manual look or a fresh cable the pilot is in control
      // immediately. Run out only the previous camera offset, relative
      // to the moving harness, before the usual wall and roof checks.
      if (!remaining) {
        remaining = 1;
        release = weight;
        boom.subVectors(lastLens, lastAnchor);
        distance = boom.length();
        boom.normalize();
        cam.getWorldDirection(bearing);
      }
      remaining = Math.max(0, remaining - dt / 0.338);
      const blend = smooth(remaining);
      weight = release * blend;
      // The longer portrait boom can hit a ridge as it levels.
      // Draw it back while there is still room above the tiles.
      limit = 1 - 0.385 * release * portrait * smooth((0.66 - remaining) / 0.49);
      const range = eye.sub(anchor).length();
      eye.normalize();
      arc.setFromUnitVectors(eye, boom);
      eye
        .applyQuaternion(rotate.identity().slerp(arc, blend))
        .setLength(lerp(range, distance, blend))
        .add(anchor);
    }
  }

  function aim(eye, focus, anchor, torso, watch, overlook) {
    if (torso) {
      const pilot = temp.subVectors(anchor, eye).normalize();
      const target = bearing.subVectors(torso, eye).normalize();
      // Back off the bias toward the impact when a wide pass would
      // otherwise crop the pilot. Use the angle subtended at the actual eye.
      const room = smooth((pilot.dot(target) - 0.17) / 0.44);
      const bias = 0.47 + 0.08 * overlook + weight * lerp(-0.05, 0.193, room);
      pilot.lerp(target, bias).normalize().multiplyScalar(focus.distanceTo(eye)).add(eye);
      focus.lerp(pilot, watch);
    } else if (remaining) {
      const reach = focus.distanceTo(eye);
      focus.sub(eye).normalize().lerp(bearing, smooth(remaining)).setLength(reach).add(eye);
    }
  }
  function orient(cam, yaw) {
    if (!weight) return;
    // Stabilise the screen horizon as the view passes over vertical.
    const angle = yaw - 0.316 * weight * (0.1 + 0.9 * smooth((cam.aspect - 0.48) / 0.93));
    cam.up.set(Math.sin(angle) * weight * 1.75, 1, -Math.cos(angle) * weight * 1.75).normalize();
  }
  return {
    reset,
    place,
    aim,
    orient,
    get releasing() {
      return remaining > 0;
    },
    get limit() {
      return limit;
    },
  };
}
