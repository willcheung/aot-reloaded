import { smooth } from "../shared.mjs";

// Loading, leg drive, contact and checking the follow-through overlap.
// The strike solver still has the final say on hand or foot position.
// Work in model units (standing height 1.8) so this applies at every size.
function beat(t, start, peak, end) {
  return t < peak ? smooth((t - start) / (peak - start)) : 1 - smooth((t - peak) / (end - peak));
}

export function transferWeight(model, pose) {
  const { wind = 0, smash = 0 } = pose;
  if (!(wind || smash)) return;
  const { hips, spine, chest, neck, head } = model.bones;
  const { id } = model;
  const { arm, fore } = model.sides[0];
  // One clock through the transition to release. At maximum windup
  // the planted leg has already begun to push out of the crouch.
  const t = smash > 0 ? smash : wind - 1;
  const sit = beat(t, -0.92, -0.21, 0.23);
  const drive = beat(t, -0.19, 0.3, 0.77);
  const through = beat(t, 0.06, 0.49, 0.91);
  const settle = beat(t, 0.49, 0.72, 1);
  const lag = beat(t, 0.27, 0.6, 0.97);
  if (id === "jaw") {
    // Crouch between the planted paws before leaving the street. At
    // touchdown let the forequarters absorb the weight before the chin.
    const land = beat(t, 0.68, 0.91, 1);
    hips.position.z += 0.044 * (drive - sit);
    chest.rotation.x += 0.067 * sit - 0.079 * drive + 0.108 * land;
    neck.rotation.x -= 0.079 * sit - 0.061 * drive + 0.068 * land;
    head.rotation.x += 0.094 * through - 0.082 * lag;
    return;
  }
  if (id === "female") {
    // Settle over the supporting leg, then let the countering shoulder
    // open away from the hip. The guard and foot are solved afterwards.
    hips.position.x -= 0.076 * sit + 0.052 * settle;
    hips.position.y -= 0.044 * sit + 0.038 * settle;
    hips.rotation.y += 0.21 * (drive - through);
    spine.rotation.z += 0.132 * sit - 0.104 * lag;
    chest.rotation.y += 0.178 * (through - drive) + 0.068 * lag;
    neck.rotation.z -= 0.115 * sit - 0.089 * lag;
    head.rotation.y -= 0.11 * through;
    return;
  }
  if (id === "colossal" || id === "armored") {
    // Brace on both legs. The larger body settles late. The charging
    // shoulder of the Armored leads into the rush.
    const charge = id === "armored";
    // The Colossal is tall enough for a few degrees of trunk motion
    // to shift the head by metres. Keep the early windup over the feet.
    // Let the spine follow the planted hips through the steam pulse.
    // An early combined thrust displaces the Colossal's nape by metres
    // in a few ticks before the scout can finish the approach.
    const push = charge ? drive : beat(t, 0.33, 0.64, 1);
    const shoulders = charge ? through : beat(t, 0.31, 0.71, 1);
    hips.position.y -= (charge ? 0.076 : 0.017) * sit + (charge ? 0.043 : 0.078) * settle;
    hips.position.z += (charge ? 0.065 : 0.034) * push - (charge ? 0.053 : 0.009) * sit;
    hips.rotation.x += (charge ? 0.082 : 0.055) * push - (charge ? 0.082 : 0.014) * sit;
    chest.rotation.x += (charge ? 0.126 : 0.084) * shoulders - 0.105 * settle;
    chest.rotation.y += charge ? 0.153 * sit - 0.178 * drive : 0;
    neck.rotation.x -= 0.087 * push + 0.057 * lag;
    head.rotation.x += 0.079 * sit - 0.063 * through;
    arm.rotation.x += 0.185 * push - 0.182 * lag;
    fore.rotation.x -= 0.184 * lag;
    return;
  }
  const cast = id === "war",
    rock = id === "beast";
  const w = cast ? 0.51 : rock ? 0.72 : pose.normal ? 0.79 : 1;
  const back = w * sit,
    hip = w * drive,
    shoulder = w * through,
    brake = w * settle;
  // Set the rear hip under the drawing arm. Translate onto the opposite
  // leg before reaching. During recovery the ribs overtake the pelvis.
  hips.position.x += 0.085 * back - 0.088 * hip + 0.031 * brake;
  hips.position.z += 0.107 * hip - 0.064 * back + 0.025 * brake;
  hips.position.y -= 0.064 * back + 0.021 * hip + 0.051 * brake;
  hips.rotation.y += 0.181 * back - 0.196 * hip + 0.102 * brake;
  hips.rotation.z += 0.069 * back - 0.046 * hip;
  spine.rotation.x += 0.095 * shoulder - 0.072 * back;
  spine.rotation.y += 0.111 * (hip - shoulder);
  chest.rotation.z += 0.131 * shoulder - 0.127 * back;
  chest.rotation.y += 0.145 * hip - 0.191 * shoulder + 0.097 * w * lag;
  // Keep the face directed towards the contact as the chest turns.
  neck.rotation.z += 0.079 * (back - shoulder);
  head.rotation.x += 0.08 * back - 0.103 * shoulder + 0.066 * brake;
  head.rotation.y += 0.127 * hip - 0.15 * back + 0.109 * shoulder;
  // The free elbow sweeps back and then floats past neutral. Leave
  // the throwing and casting side to the existing attachment solver.
  // The Beast's long arm already carries more momentum at its wrist.
  // Let the elbow fold during the turn, then open as the chest slows.
  if (rock) {
    arm.rotation.x -= 0.265 * hip - 0.106 * brake;
    fore.rotation.x -= 0.32 * back + 0.26 * hip;
    return;
  }
  arm.rotation.x += 0.213 * hip + 0.18 * shoulder - 0.25 * brake;
  arm.rotation.z -= 0.148 * hip + 0.155 * w * lag;
  fore.rotation.x -= 0.23 * shoulder + 0.104 * w * lag;
}
