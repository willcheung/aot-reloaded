import { strokeTime, strokeWeight } from "../game/flight.mjs";
import { V, smooth } from "../shared.mjs";

const armLine = new V(),
  foreLine = new V();

// Key poses and reach constraints start from the same rest sockets.
// Never accumulate a shrug between redraws or carry it into a seek.
export function resetSockets({ sides }) {
  for (const { arm } of sides) arm.position.copy(arm.userData.rest);
}

// Follow the humerus in chest space. A high elbow lifts the clavicle
// and pulls the blade slightly back. A forward reach rolls the socket
// around the ribcage, even if the wrist has already turned the sword.
// Keep clavicle length fixed and leave the elbow and wrist angles alone.
export function shoulderGirdle({ sides }, f) {
  // Brace across the ribcage before the wrists meet the target plane.
  // Both sockets recover their reach as the edge clears the skin. Keep
  // free swings and the unloaded part of a reach fully articulated.
  const a = f?.action;
  const set =
    a?.locked && a.move === "strike"
      ? strokeWeight(a) * (1 - smooth((Math.abs(strokeTime(a)) - 0.032) / 0.092))
      : 0;
  const travel = 1 - 0.68 * set;
  for (const { s, arm, fore, humerus, radius } of sides) {
    armLine.copy(humerus.axis).applyQuaternion(arm.quaternion);
    foreLine.copy(radius.axis).applyQuaternion(fore.quaternion).applyQuaternion(arm.quaternion);
    const lift = smooth((armLine.y + 0.88) / 1.81);
    const reach = armLine.z * 0.81 + foreLine.z * 0.19;
    const across = smooth((-s * armLine.x + 0.08) / 0.84);
    const elevation = travel * (0.237 * lift - 0.019 * reach);
    // Near full abduction the arm can wind across the side of the
    // body while the scapula stays close to the back of the ribcage.
    const wide = smooth((s * armLine.x - 0.26) / 0.61);
    const sweep = travel * (0.24 * reach * (1 - 0.68 * wide) + 0.112 * across - 0.139 * lift * lift);
    const rest = arm.userData.rest;
    const pivot = 0.029;
    const lever = s * rest.x - pivot;
    const horizontal = lever * Math.cos(elevation);
    arm.position.set(
      s * (pivot + horizontal * Math.cos(sweep)),
      rest.y + lever * Math.sin(elevation),
      rest.z + horizontal * Math.sin(sweep),
    );
  }
}

// These joints bend only the skin. The collision skeleton and old
// recordings still drive the jacket from the same body rotations.
export function shapeJacket({ bones, sides }) {
  if (!bones.lumbar) return;
  bones.lumbar.quaternion.identity().slerp(bones.spine.quaternion, 0.5);
  bones.thoracic.quaternion.identity().slerp(bones.chest.quaternion, 0.5);
  for (const { s, arm, humerus } of sides) {
    armLine.copy(humerus.axis).applyQuaternion(arm.quaternion);
    const cap = bones["scapula" + s];
    cap.position.copy(arm.position);
    const raise = smooth((armLine.y + 0.84) / 1.73);
    cap.rotation.set(
      -0.287 * armLine.z,
      -s * (0.24 * armLine.z - 0.091 * raise),
      0.284 * (armLine.x - humerus.axis.x) + s * 0.39 * raise,
      "YXZ",
    );
  }
}
