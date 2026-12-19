import { smooth, V } from "../shared.mjs";
import { landingTime, pounceLoad, pounceTime } from "../game/pounce.mjs";

// The bite finishes before the fall. Carry the last beat on the pose
// clock only, so the player can move or be interrupted throughout.
export function advancePounceLanding(e, dt) {
  const p = e.pose;
  if (e.smash > 0.715) {
    // Aim a little ahead of the moving hips. By the time they reach
    // the ground the lead palm has already taken several ticks of load.
    const reach = Math.max(0, (1 - e.smash) * pounceTime - dt / 2);
    (p.pounceStep ??= new V())
      .copy(e.vel)
      .setY(0)
      .multiplyScalar(reach)
      .clampLength(0, e.h * 0.036);
  }
  if (e.smash > 0.94) p.pounceRest = landingTime(e);
  else if (p.pounceRest != null) {
    p.pounceRest += dt;
    if (p.pounceRest >= 0.29 || p.release || p.rise || e.loft || e.dropSpeed != null) p.pounceRest = null;
  }
}

function beat(t, start, peak, finish) {
  return t < peak ? smooth((t - start) / (peak - start)) : 1 - smooth((t - peak) / (finish - peak));
}

// First post on the raking hand. Then give at the elbow and pass the
// weight over both palms. The chin continues down as the ribs rise.
export function catchPounce(m, p) {
  const t = landingTime(p);
  if (t == null || t <= -0.237 || t >= 0.29) return;
  const { hips, spine, chest, neck, head } = m.bones;
  const roll = beat(t, -0.237, -0.082, 0.065);
  const load = pounceLoad(t);
  const nod = beat(t, -0.038, 0.088, 0.29);
  hips.position.x += 0.047 * roll;
  hips.position.z += 0.044 * load;
  hips.position.y -= 0.049 * load;
  hips.rotation.x += 0.188 * load;
  spine.rotation.x += 0.109 * load;
  spine.rotation.y -= 0.087 * roll;
  chest.rotation.y -= 0.136 * roll;
  chest.rotation.x += 0.33 * nod - 0.241 * load;
  neck.rotation.x -= 0.11 * load - 0.087 * nod;
  head.rotation.x -= 0.093 * load - 0.188 * nod;
}

// The forepaws meet the street while the pelvis is still in flight.
// Limit the reach on a high arc and let the elbow solver handle the
// last part of extension. The other palm follows on a shorter reach.
export function postPalm(root, target, { smash, pounceStep }, s, leap) {
  if (!(smash > 0.715)) return leap;
  const post = smooth((smash - 0.715) / (s > 0 ? 0.145 : 0.207));
  const reach = (s > 0 ? 0.102 : 0.044) * root.scale.y;
  const above = Math.max(0, root.position.y - reach);
  const give = reach * 0.39;
  target.y -= (root.position.y - above + give * Math.tanh(above / give)) * post;
  if (pounceStep) target.addScaledVector(pounceStep, post);
  return leap * (1 - post);
}

// Scissor the rear pads into the landing, opposite the leading arm.
export function gatherHind(root, target, smash, s, leap) {
  if (!(smash > 0.715)) return leap;
  if (s < 0) target.y -= Math.min(root.position.y, 0.035 * root.scale.y) * smooth((smash - 0.89) / 0.079);
  const tuck = beat(smash, 0.715, 0.837, s > 0 ? 1 : 0.969);
  return leap + (1 - leap) * 0.39 * tuck;
}
