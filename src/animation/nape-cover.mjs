import { V, smooth } from "../shared.mjs";
import { reachArc } from "./limbs.mjs";

// The hand on the neck is constrained by coverNape. The rest of the
// body can still fight. One pulse checks the initial stumble. A second,
// delayed load pushes against the ground before the backhand unwinds.
export function guardBeats(p, a) {
  const t = a.age;
  const rest = a.strikeAt - t;
  const charge = (p.brace ??= {});
  charge.catch = smooth((t - 0.09) / (a.rise * 0.76)) * (1 - smooth((t - a.rise * 0.84) / 0.41));
  charge.turn = a.swat ? smooth((0.98 - rest) / 0.65) * (1 - smooth((0.29 - rest) / 0.31)) : 0;
  charge.peek = a.swat ? smooth((1.12 - rest) / 0.58) * (1 - smooth((0.11 - rest) / 0.49)) : 0;
  charge.push = a.swat ? smooth((0.38 - rest) / 0.38) * (1 - smooth((-rest - 0.08) / 0.53)) : 0;
}

// Keep the root and the selected attack target under gameplay control.
// Lower the pelvis onto the free side, close the rib cage, then turn the
// eyes over the loaded shoulder before committing to the sweep.
export function braceGuard(m, p) {
  const beat = p.brace;
  if (!beat || !p.tuck || m.id === "jaw") return;
  const { hips, spine, chest, head, neck } = m.bones;
  const { turn, peek, push } = beat;
  const s = p.guardSide;
  const scale = m.id === "colossal" ? 0.51 : m.id === "war" || m.id === "beast" ? 0.71 : 1;
  const shelter = scale * (0.44 * p.tuck + 0.56 * beat.catch + 0.52 * turn);
  const cast = push * scale;
  hips.position.y -= 0.091 * shelter - 0.011 * cast;
  hips.position.x -= s * (0.046 * shelter - 0.041 * cast);
  hips.rotation.y += s * (0.093 * shelter - 0.124 * cast);
  spine.rotation.x += 0.176 * shelter - 0.049 * cast;
  spine.rotation.z += s * (0.115 * shelter - 0.113 * cast);
  chest.rotation.z += s * (0.14 * shelter - 0.08 * cast);
  chest.rotation.y += s * (0.137 * shelter - 0.27 * cast);
  if (m.id === "armored") {
    // Brace behind the plate. Push up from both knees to break the hold.
    hips.position.y -= 0.056 * shelter;
    chest.rotation.x += 0.165 * shelter - 0.09 * cast;
    spine.rotation.x += 0.092 * shelter;
    head.rotation.x -= 0.238 * shelter;
  } else if (m.id === "female") {
    // A narrower, side-on cover leaves room for the checking hand.
    hips.rotation.y += s * 0.148 * shelter;
    spine.rotation.y += s * 0.136 * shelter;
    chest.rotation.x -= 0.119 * shelter;
    head.rotation.y -= s * 0.228 * shelter;
  } else if (m.id === "attack") {
    // Slip the head below the raised fist and rebound into the sweep.
    spine.rotation.z -= s * 0.235 * beat.catch;
    chest.rotation.x += 0.105 * beat.catch;
    hips.position.x -= s * 0.036 * turn;
  }
  neck.rotation.x += 0.225 * p.cover - 0.068 * shelter;
  neck.rotation.y -= s * 0.29 * p.cover;
  head.rotation.x -= 0.167 * shelter - 0.091 * cast + 0.077 * p.cover;
  head.rotation.z -= s * 0.16 * shelter;
  head.rotation.y += s * scale * (0.31 * p.cover + 0.48 * peek + 0.16 * push);
}

const target = new V(),
  offset = new V(),
  pole = new V();

// The unarmed side checks the slip before guarding the face. Throw it
// forward against the sweeping shoulder, keeping elbow and wrist separate
// from the moving ribs. Leave held items and planted paws with their IK.
export function braceArm(m, p) {
  const beat = p.brace;
  if (!beat || !p.cover || m.id === "jaw" || m.id === "war" || m.id === "beast") return;
  const { turn, push } = beat;
  const { root, id } = m;
  const limb = m.sides[p.guardSide === 1 ? 0 : 1];
  const { arm, fore, hand, s } = limb;
  const span = (fore.position.length() + hand.position.length()) * root.scale.y;
  const check = beat.catch;
  if (id === "female")
    offset.set(
      s * (-0.28 + 0.13 * check + 0.21 * push),
      0.26 - 0.17 * check - 0.18 * push,
      0.55 + 0.192 * check - 0.065 * turn + 0.21 * push,
    );
  else if (id === "attack")
    offset.set(
      s * (-0.082 + 0.14 * check + 0.183 * push),
      0.062 - 0.29 * check + 0.134 * turn - 0.38 * push,
      0.49 + 0.21 * check + 0.39 * push,
    );
  else if (id === "armored")
    offset.set(
      s * (0.115 + 0.13 * check - 0.118 * push),
      -0.235 - 0.29 * check + 0.25 * turn - 0.16 * push,
      0.56 + 0.12 * check + 0.17 * push,
    );
  else
    offset.set(
      s * (0.285 + 0.194 * check - 0.125 * push),
      -0.69 - 0.16 * check + 0.13 * turn,
      0.245 + 0.12 * turn + 0.364 * push,
    );
  offset.applyQuaternion(root.quaternion);
  arm.getWorldPosition(target).addScaledVector(offset, span);
  pole.set(0.64 * s, -1, -0.22).applyQuaternion(root.quaternion);
  reachArc(root, limb, target, pole, p.cover, (beat.hand ??= {}), { soft: 0.16, roll: 0.38, tilt: -0.061 });
}
