import { Quaternion } from "three";
import { V, smooth } from "../shared.mjs";

const sight = new V(),
  gaze = new V(),
  turn = new Quaternion(),
  frame = new Quaternion(),
  alignment = new Quaternion(),
  aim = new Quaternion();
const upright = new Quaternion();
const low = new Quaternion().setFromAxisAngle(new V(1, 0, 0), -1.56);

// Preserve the head roll from the attack. Swing the line of sight back
// toward the other fighter, sharing the work between the two neck joints.
// Jaw's shoulders face the floor, so his limits use the raised muzzle.
export function watchRival(m, p) {
  if (!p.focus) return;
  const { chest, neck, head } = m.bones;
  const jaw = m.id === "jaw";
  const rest = jaw ? low : upright;
  const { smash = 0, hit = 0 } = p;
  const drive = smooth(smash / 0.38) * (1 - smooth((smash - 0.53) / 0.38));
  // Let the Colossal lift his face on the intake. As the steam rushes
  // out he folds back over the (usually far shorter) opposing fighter.
  const breath =
    m.id === "colossal" ? smooth(((p.wind || 0) - 0.37) / 0.63) * (1 - smooth((smash - 0.18) / 0.46)) : 0;
  const level = m.id === "armored" ? 0.33 : jaw ? 0.52 : 0.12;
  head.getWorldPosition(sight);
  sight.subVectors(p.focus, sight);
  if (p.contact) sight.y += drive * level * (p.contact.y - p.focus.y);
  // Limit the swing relative to the moving chest. A target right over
  // the crown (e.g. Colossal) has no defined azimuth. A cone keeps
  // the head from snapping left and right as the shoulders turn.
  chest.getWorldQuaternion(frame).multiply(rest);
  sight.normalize().applyQuaternion(frame.invert());
  const radius = Math.hypot(sight.x, sight.y);
  const spread = Math.max(0.001, radius, -sight.z);
  const limit = (jaw ? 1.06 : 0.93) + 0.41 * (sight.x / spread) ** 2;
  const angle = Math.min(Math.atan2(radius, sight.z), limit);
  const k = Math.sin(angle) / spread;
  sight
    .set(sight.x * k, sight.y * k, Math.cos(angle))
    .normalize()
    .applyQuaternion(rest);
  alignment.multiplyQuaternions(neck.quaternion, head.quaternion);
  gaze.set(0, 0, 1).applyQuaternion(alignment);
  turn.setFromUnitVectors(gaze, sight);
  const weight = (jaw ? 0.81 : 0.88 - 0.76 * breath) * (1 - smooth(hit / 0.78));
  alignment.premultiply(aim.identity().slerp(turn, weight));
  neck.quaternion.premultiply(aim.identity().slerp(turn, 0.42 * weight));
  head.quaternion.copy(neck.quaternion).invert().multiply(alignment);
  if (breath) head.rotateX(-0.22 * breath);
}
