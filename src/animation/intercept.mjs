import { Quaternion } from "three";
import { V, smooth, clamp } from "../shared.mjs";
import { reachArc } from "./limbs.mjs";

// Shoulder-relative wrist offsets, given in arm lengths. The chamber,
// curve through the strike and exit belong to each fighting style.
const arcs = {
  attack: {
    load: [0.34, -0.61, 0.23],
    arc: [0.15, -0.29, 0.07],
    exit: [-0.24, 0.32, 0.11],
    twist: 0.57,
    sink: 0.102,
    roll: 0.82,
  },
  female: {
    load: [-0.23, 0.026, 0.38],
    arc: [0.026, 0.033, 0.01],
    exit: [-0.064, 0.056, 0.17],
    twist: 0.31,
    sink: 0.044,
    roll: 0.19,
  },
  armored: {
    load: [0.28, 0.59, 0.24],
    arc: [0.07, 0.25, 0.077],
    exit: [-0.07, -0.36, 0.073],
    twist: 0.41,
    sink: 0.13,
    roll: 0.33,
  },
  beast: {
    load: [0.72, -0.24, -0.32],
    arc: [0.24, 0.094, 0.453],
    exit: [-0.48, -0.165, 0.12],
    twist: 0.68,
    sink: 0.111,
    roll: 0.49,
  },
  colossal: {
    load: [0.64, 0.34, 0.19],
    arc: [0.25, 0.18, 0.077],
    exit: [-0.315, -0.42, 0.052],
    twist: 0.29,
    sink: 0.096,
    roll: 0.13,
  },
};

export function coilIntercept(m, a) {
  const { check, side: s, strikeAt, age } = a;
  const { hips, spine, chest, neck, head } = m.bones;
  const { twist, sink } = arcs[m.id];
  const dt = age - strikeAt;
  const release = dt / check.recovery;
  // Let the pelvis lead before the shoulder. Catch the weight on the
  // other leg after the hand crosses, then straighten out of the miss.
  const load = smooth(age / (strikeAt - check.lock)) * (1 - smooth((dt + check.lock) / check.lock));
  const drive =
    smooth((dt + check.lock + 0.089) / (check.lock + 0.047)) * (1 - smooth((release - 0.14) / 0.81));
  const throwArm = smooth((dt + check.lock * 0.79) / check.lock) * (1 - smooth((release - 0.31) / 0.69));
  const settle = smooth((release + 0.03) / 0.39) * (1 - smooth((release - 0.39) / 0.61));
  const down = clamp((0.64 - (a.target.y - m.root.position.y) / (m.root.scale.y * 1.8)) * 3.4, 0, 1);
  const rising = m.id === "attack";
  const hammer = m.id === "armored" || m.id === "colossal";
  const bend = down * (0.105 * load + 0.384 * drive) + (hammer ? -0.132 * load + 0.193 * throwArm : 0);
  hips.position.y -= sink * ((hammer ? 0.31 : 1) * load + 0.56 * settle + down * 1.35 * drive);
  hips.position.x += s * (0.056 * load - 0.043 * drive);
  hips.position.z += 0.068 * drive - 0.047 * load;
  hips.rotation.y += s * twist * (0.36 * load - 0.33 * drive);
  spine.rotation.y += s * twist * (0.28 * load - 0.21 * drive);
  spine.rotation.x += 0.61 * bend + (rising ? 0.141 * load - 0.09 * throwArm : 0.067 * settle);
  chest.rotation.y += s * twist * (0.42 * load - 0.53 * throwArm);
  chest.rotation.x += 0.52 * bend + 0.086 * settle;
  chest.rotation.z += s * (rising ? -0.196 * load + 0.188 * throwArm : 0.089 * load - 0.123 * throwArm);
  neck.rotation.x -= 0.57 * bend;
  head.rotation.y -= s * twist * (0.88 * load - 0.36 * drive - 0.49 * throwArm);
  head.rotation.x -= 0.35 * bend;
  a.load = load;
  a.drive = drive;
  a.follow = throwArm;
}

const goal = new V(),
  offset = new V(),
  pole = new V();
const shoulder = new V(),
  line = new V(),
  turn = new Quaternion();

// A close mark can cross the shoulder socket. Limit angular velocity,
// not wrist position, so the hand goes around the socket and the elbow
// retains its length. Re-evaluating the same tick uses the same heading.
function guideHand(a, arm) {
  arm.getWorldPosition(shoulder);
  line.subVectors(goal, shoulder);
  const d = line.length();
  const last = a.frames.direction;
  if (last && a.age >= last.age) {
    const angle = last.axis.angleTo(line);
    const arc = (a.age - last.age) * 13;
    if (angle > arc && d > 1e-7) {
      turn.identity().rotateTowards(rotation.setFromUnitVectors(last.axis, line.normalize()), arc);
      line.copy(last.axis).applyQuaternion(turn);
      goal.copy(shoulder).addScaledVector(line, d);
    }
    last.age = a.age;
    if (d > 1e-7) last.axis.copy(line).normalize();
  } else if (d > 1e-7) {
    a.frames.direction = { age: a.age, axis: line.clone().normalize() };
  }
}
const rotation = new Quaternion();
export function reachIntercept(m, a) {
  const { root, id } = m;
  const { side: s, check, frames, age, strikeAt } = a;
  const { load, arc, exit, roll } = arcs[id];
  const dt = age - strikeAt;
  const drive = smooth((dt + check.lock) / check.lock);
  const through = smooth(dt / (check.recovery * 0.43));
  const power = smooth(age / (strikeAt - check.lock)) * (1 - smooth((dt / check.recovery - 0.26) / 0.74));
  for (const limb of m.sides) {
    const { arm, fore, hand } = limb;
    const span = (fore.position.length() + hand.position.length()) * root.scale.y;
    const active = s === limb.s;
    arm.getWorldPosition(goal);
    if (active) {
      offset.set(s * load[0], load[1], load[2]).applyQuaternion(root.quaternion);
      goal.addScaledVector(offset, span).lerp(a.target, drive);
      const curve = 4 * drive * (1 - drive);
      offset
        .set(
          s * (arc[0] * curve + exit[0] * through),
          arc[1] * curve + exit[1] * through,
          arc[2] * curve + exit[2] * through,
        )
        .applyQuaternion(root.quaternion);
      goal.addScaledVector(offset, span);
      guideHand(a, arm);
      pole.set(s * 0.89, -0.64 + (id === "armored" ? 0.47 : 0), -0.73);
    } else {
      // The free hand shields the jaw or swings back as a counterweight.
      const free = id === "beast" || id === "colossal";
      if (free) offset.set(-s * (0.18 + 0.34 * a.drive), -0.61, 0.29 * a.load - 0.27 * a.follow);
      else offset.set(s * 0.24, -0.07 - 0.14 * a.follow, 0.406 + 0.102 * a.load);
      goal.addScaledVector(offset.applyQuaternion(root.quaternion), span);
      pole.set(-s * 0.42, -1, -0.33);
    }
    pole.applyQuaternion(root.quaternion);
    reachArc(root, limb, goal, pole, power, frames, {
      clearance: active ? -0.43 : -0.34,
      soft: 0.128,
      roll: active ? roll : 0.15,
      tilt: active && id === "female" ? -0.48 : 0.032,
      sweepTime: active ? (age / strikeAt) * 0.44 : undefined,
    });
  }
}
