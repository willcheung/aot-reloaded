import { follow } from "./limbs.mjs";
import { Matrix4, Quaternion } from "three";
import { gripCenter, restCenter, restHand } from "./ivory.mjs";
import { V, smooth } from "../shared.mjs";
import { reach, flatten } from "./reach.mjs";
import { padHeight } from "./anatomy.mjs";
const a = new V(),
  b = new V(),
  pole = new V();

export const stances = {
  attack: attackStance,
  female: femaleStance,
  jaw: jawStance,
  war: warStance,
};

// Start from the same pose the player picked, including the pelvis. The
// root is already at the spawn point, so these contacts are in the arena.
export function openHunt(e, time) {
  const m = e.model,
    stance = stances[e.id];
  if (!stance) return;
  stance(m, time, e.aim);
  const { hips, spine, chest, neck, head, mandible } = m.bones;
  const keep = (bone, delay, duration = 0.61) => ({ bone, delay, duration, q: bone.quaternion.clone() });
  const frames = [keep(hips, 0), keep(spine, 0.06), keep(chest, 0.12), keep(neck, 0.13), keep(head, 0.18)];
  if (mandible) frames.push(keep(mandible, 0.12));
  const contacts = [];
  function planted(end, delay, duration, lift) {
    contacts.push({
      end,
      delay,
      duration,
      lift: lift * m.root.scale.y,
      at: end.getWorldPosition(new V()),
      q: end.getWorldQuaternion(new Quaternion()),
      goal: new V(),
      rotation: new Quaternion(),
    });
  }
  for (const { s, arm, fore, hand, thigh, shin, foot, toes } of m.sides) {
    const delay = s === 1 ? 0.23 : 0.16;
    frames.push(
      keep(thigh, 0.026),
      keep(shin, 0.069),
      keep(arm, delay),
      keep(fore, delay + 0.045),
      keep(hand, delay + 0.08),
    );
    if (e.low) {
      // Push off in opposite pairs. Lead with the folded rear leg.
      planted(foot, s === -1 ? 0.041 : 0.226, 0.574, 0.064);
      frames.push(keep(toes, s === -1 ? 0.041 : 0.226, 0.574));
      planted(hand, s === 1 ? 0.052 : 0.213, 0.576, 0.058);
    } else {
      if (e.id === "war" && s === 1) planted(hand, 0.144, 0.69, 0.032);
      planted(foot, s === 1 ? 0.084 : 0.348, 0.521, s === 1 ? 0.014 : 0.038);
    }
  }
  e.pose.opening = { time, frames, contacts, hips: hips.position.clone() };
}

const joint = new V(),
  bendAxis = new V(),
  inverseJoint = new Quaternion();
export function releaseOpening(m, p, t) {
  const { time, frames, contacts, hips } = p.opening;
  const age = t - time;
  if (age >= 0.92) {
    p.opening = null;
    return;
  }
  // Record the current gait before applying any part of the opening.
  for (const { end, goal, rotation } of contacts) {
    end.getWorldPosition(goal);
    end.getWorldQuaternion(rotation);
  }
  m.bones.hips.position.lerp(hips, 1 - smooth(age / 0.61));
  for (const frame of frames) {
    follow(frame.bone, frame, 1 - smooth((age - frame.delay) / frame.duration));
  }

  for (const { end, at, q, goal, rotation, delay, duration, lift } of contacts) {
    const step = smooth((age - delay) / duration);
    const hinge = end.parent,
      socket = hinge.parent;
    // Keep the interpolated knee or elbow plane. Pin the end until its
    // own lift-off time, then arc into the moving stride without sliding.
    socket.getWorldPosition(a);
    end.getWorldPosition(bendAxis).sub(a).normalize();
    hinge.getWorldPosition(joint).sub(a);
    pole.copy(joint).addScaledVector(bendAxis, -joint.dot(bendAxis)).normalize();
    goal.lerp(at, 1 - step);
    goal.y += 4 * step * (1 - step) * lift;
    reach(socket, hinge, end, goal, 1, pole);
    hinge.getWorldQuaternion(inverseJoint);
    end.quaternion.copy(inverseJoint.invert()).multiply(rotation.slerp(q, 1 - step));
  }
}

// Pose the hand in figure space. The long axis points from the wrist to
// the knuckle row. Its roll comes from the index side of the palm, so a
// turn at the shoulder cannot accidentally reverse a fist.
const across = new V(),
  along = new V(),
  radial = new V(),
  basis = new Matrix4();
const parent = new Quaternion(),
  desired = new Quaternion(),
  turn = new Quaternion(),
  axis = new V();
function palm(m, hand, dx, dy, dz, tx, ty, tz) {
  along.set(-dx, -dy, -dz).normalize();
  radial.set(tx, ty, tz);
  across.crossVectors(along, radial).normalize();
  radial.crossVectors(across, along);
  setPalm(m, hand, desired.setFromRotationMatrix(basis.makeBasis(across, along, radial)));
}
function setPalm(m, hand, rotation) {
  desired.copy(rotation).premultiply(m.root.quaternion);
  const fore = hand.parent;
  fore.getWorldQuaternion(parent);
  hand.quaternion.copy(parent.invert()).multiply(desired);
  // Share pronation along the forearm. Rotating about its actual bone
  // axis keeps the end of the radius at the wrist target.
  axis.copy(hand.position).normalize();
  const q = hand.quaternion;
  let angle = 2 * Math.atan2(axis.x * q.x + axis.y * q.y + axis.z * q.z, q.w);
  angle = Math.atan2(Math.sin(angle), Math.cos(angle));
  turn.setFromAxisAngle(axis, angle * 0.61);
  fore.quaternion.multiply(turn);
  q.premultiply(turn.invert());
}

export function warStance(m, t, aim) {
  const {
    root,
    bones: { hips, spine, chest, neck, head },
  } = m;
  const breath = Math.sin(1.58 * t),
    shift = Math.sin(0.72 * t);
  hips.position.copy(hips.userData.rest);
  hips.position.x -= 0.018 + 0.005 * shift;
  hips.position.y -= 0.028 - 0.003 * breath;
  hips.rotation.set(0.04, 0.084, 0.031, "YXZ");
  spine.rotation.set(-0.017 - 0.007 * breath, 0.015, -0.026, "YXZ");
  chest.rotation.set(-0.057 - 0.014 * breath, 0.046 + 0.021 * shift, -0.022, "YXZ");
  neck.rotation.set(0.097 + 0.36 * aim, 0.093, 0.013, "YXZ");
  head.rotation.set(0.023 + 0.38 * aim + 0.011 * breath, 0.16 + 0.041 * shift, -0.044, "YXZ");
  for (const side of m.sides) {
    const { s, arm, fore, hand } = side;
    const loaded = s === 1;
    if (loaded) leg(m, side, 0.269, -0.099, 0.368, 0.57, 0, 1);
    else leg(m, side, -0.257, 0.141, -0.362, -0.42, 0, 1);
    arm.rotation.set(0.09, 0, s * 0.053, "YXZ");
    fore.rotation.set(-0.265, 0, -0.091 * s, "YXZ");
    if (loaded) {
      // Work back from the planted head through the grip to the wrist.
      // The elbow yields to the breath, keeping the entire handle still.
      restCenter(a).sub(gripCenter(m, b).applyQuaternion(restHand));
      root.localToWorld(a);
      pole.set(0.586, 0, -0.811).applyQuaternion(root.quaternion);
      reach(arm, fore, hand, a, 1, pole);
      setPalm(m, hand, restHand);
    } else {
      arm.getWorldPosition(a);
      b.set(-0.128, -0.468, 0.048 + 0.01 * breath).applyQuaternion(root.quaternion);
      a.addScaledVector(b, root.scale.y);
      pole.set(-0.58, -0.31, -0.81).applyQuaternion(root.quaternion);
      reach(arm, fore, hand, a, 1, pole);
      palm(m, hand, -0.087, -1, 0.035, 0.51, 0.053, 0.848);
    }
  }
}

function leg(m, side, x, z, yaw, px, py, pz, y = side.foot.userData.ref.y) {
  const { thigh, shin, foot, s } = side;
  // Reset twist as well as position. Otherwise the initial stance depends
  // on which replay was just playing in the viewer.
  thigh.rotation.set(-0.18, yaw, 0.12 * s, "YXZ");
  shin.rotation.set(0.36, 0, 0, "YXZ");
  m.root.localToWorld(a.set(x, y, z));
  pole.set(px, py, pz).applyQuaternion(m.root.quaternion);
  reach(thigh, shin, foot, a, 1, pole);
  flatten(m.root, foot, yaw, 1);
}

// The pelvis sits over the folded leg. The shoulder girdle reaches
// diagonally across it and the eyes turn back to the scout. The two
// claw arcs are independent of the oscillation at the shoulders.
export function jawStance(m, t, aim) {
  const {
    root,
    bones: { hips, spine, chest, neck, head, mandible },
  } = m;
  const breath = Math.sin(2.68 * t),
    shift = Math.sin(1.08 * t);
  hips.position.set(0.142 + 0.006 * shift, 0.339 + 0.004 * breath, -0.037);
  hips.rotation.set(0.985, -0.623, 0.015, "YXZ");
  spine.rotation.set(0.156 - 0.016 * breath, 0.051, 0.037, "YXZ");
  chest.rotation.set(0.139 + 0.015 * shift, 0.124, -0.18, "YXZ");
  const high = smooth(-aim / 0.32);
  neck.rotation.set(-0.676 - 0.15 * high, 0.275, -0.338, "YXZ");
  head.rotation.set(-0.181 - 0.32 * high + 0.29 * aim + 0.021 * breath, 0.089 + 0.031 * shift, -0.018, "YXZ");
  mandible.rotation.set(0.007 + 0.019 * (1 + breath) + 0.079 * high, 0, 0, "YXZ");
  for (const side of m.sides) {
    const { s, thigh, shin, foot, arm, fore, hand } = side;
    const near = s === 1;
    thigh.rotation.set(-2.51, near ? 0.29 : -0.43, 0.24 * s, "YXZ");
    shin.rotation.set(1.85, 0, 0, "YXZ");
    const pitch = near ? 0.54 : 0.955;
    const height = padHeight(m, pitch);
    root.localToWorld(near ? a.set(0.551, height, -0.126) : a.set(0.052, height, -0.327));
    pole
      .set(near ? 0.336 : -0.275, near ? 0.145 : 0.007, near ? 0.38 : 0.31)
      .applyQuaternion(root.quaternion);
    reach(thigh, shin, foot, a, 1, pole);
    flatten(root, foot, near ? 0.605 : -0.968, 1);
    foot.rotateX(pitch);
    side.toes.rotation.set(-pitch, 0, 0);
    arm.rotation.set(-1.212, 0.17 * s, 0.313 * s, "YXZ");
    fore.rotation.set(-0.379, 0, -0.09 * s, "YXZ");
    root.localToWorld(near ? a.set(0.319, m.scale * 110, 0.521) : a.set(-0.419, m.scale * 110, 0.34));
    pole.set(near ? 1.14 : -0.45, 0.16, near ? -0.39 : -0.95).applyQuaternion(root.quaternion);
    reach(arm, fore, hand, a, 1, pole);
    flatten(root, hand, near ? 0.075 : -0.172, 1);
  }
}

// A low, braced guard. Turn the pelvis away from the clavicles and
// stagger the ankles slightly so the rear heel and front knee share load.
export function attackStance(m, t, aim) {
  const {
    root,
    bones: { hips, spine, chest, neck, head },
  } = m;
  const breath = Math.sin(1.82 * t),
    shift = Math.sin(0.93 * t);
  hips.position.copy(hips.userData.rest);
  hips.position.x += 0.013 + 0.005 * shift;
  hips.position.y -= 0.048 - 0.004 * breath;
  hips.position.z -= 0.028;
  hips.rotation.set(0.094, 0.121, 0.014, "YXZ");
  spine.rotation.set(-0.034 - 0.014 * breath, -0.058, -0.014, "YXZ");
  chest.rotation.set(-0.107 - 0.014 * breath, -0.151 + 0.025 * shift, 0.022, "YXZ");
  neck.rotation.set(0.247 + 0.28 * aim, -0.057, -0.038, "YXZ");
  head.rotation.set(0.021 + 0.31 * aim + 0.013 * shift, -0.081 + 0.025 * shift, -0.018, "YXZ");
  for (const side of m.sides) {
    const { s, arm, fore, hand } = side;
    const lead = s === -1;
    if (lead) leg(m, side, -0.283, 0.119, -0.305, -0.228, 0, 1);
    else leg(m, side, 0.274, -0.119, 0.359, 0.284, 0, 1);
    arm.rotation.set(0.23, 0.04 * s, 0.193 * s, "YXZ");
    fore.rotation.set(-0.58, 0, -0.34 * s, "YXZ");
    arm.getWorldPosition(a);
    b.set(s * (0.097 + 0.003 * breath), -0.416 + 0.003 * breath + 0.004 * s, 0.065 + 0.006 * s * shift);
    a.addScaledVector(b.applyQuaternion(root.quaternion), root.scale.y);
    pole.set(0.69 * s, -0.18, -0.82).applyQuaternion(root.quaternion);
    reach(arm, fore, hand, a, 1, pole);
    palm(m, hand, -0.202 * s, -0.956, 0.179, -0.611 * s, 0.21, 0.87);
  }
}

export function femaleStance(m, t, aim) {
  const {
    root,
    bones: { hips, spine, chest, neck, head },
  } = m;
  const breath = Math.sin(2.08 * t),
    shift = Math.sin(1.32 * t);
  hips.position.copy(hips.userData.rest);
  hips.position.x += 0.039 + 0.005 * shift;
  hips.position.y -= 0.058 - 0.004 * breath;
  hips.position.z -= 0.006;
  hips.rotation.set(0.071, -0.22, 0.036, "YXZ");
  spine.rotation.set(-0.012 - 0.013 * breath, 0.109, -0.011, "YXZ");
  chest.rotation.set(0.032 - 0.018 * breath, 0.081 + 0.014 * shift, -0.015, "YXZ");
  neck.rotation.set(0.05 + 0.16 * aim, 0.009, 0.003, "YXZ");
  head.rotation.set(-0.045 + 0.52 * aim + 0.009 * shift, 0.019 - 0.017 * shift, -0.016, "YXZ");
  for (const side of m.sides) {
    const { s, arm, fore, hand } = side;
    if (s === 1) leg(m, side, 0.116, 0.284, 0.023, 0.092, 0, 1);
    else {
      // The loaded front foot is flat. Roll the rear heel up around the
      // ball of the foot. At this angle the second toe is the support.
      const pitch = 0.301;
      const support = (114.6 * Math.cos(pitch) + 134.62 * Math.sin(pitch)) * m.scale;
      leg(m, side, -0.045, -0.169, -0.919, -1.73, 0, 0.91, support);
      side.foot.rotateX(pitch);
    }
    arm.rotation.set(-0.83, 0, 0.48 * s, "YXZ");
    fore.rotation.set(-2.08, 0.28 * s, 0.1 * s, "YXZ");
    head.getWorldPosition(a);
    b.set(s * (0.158 + 0.002 * shift), 0.044 + 0.007 * s + 0.003 * breath, 0.143);
    a.addScaledVector(b.applyQuaternion(root.quaternion), root.scale.y);
    pole.set(0.688 * s, -1, 0.39).applyQuaternion(root.quaternion);
    reach(arm, fore, hand, a, 1, pole);
    palm(m, hand, -0.565 * s, 0.538, 0.624, -0.85 * s, -0.7, -0.164);
  }
}
