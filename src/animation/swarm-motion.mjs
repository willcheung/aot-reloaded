import { Quaternion } from "three";
import { V, smooth, clamp, tau, lerp } from "../shared.mjs";
import { curve } from "./tracks.mjs";
import { articulateArms } from "./anatomy.mjs";
import { follow } from "./limbs.mjs";
import { reach } from "./reach.mjs";
import { streetWeight } from "./street-stride.mjs";

const { sin, cos } = Math;
// Bend forward, bank, head pitch, head roll, body yaw, side sway, jaw flex.
// These are keyed to the individual, including in the model viewer.
const postures = {
  Pout: [0.26, 0, -0.06, -0.05, 0.18, 0.043, 0.012],
  Sway: [0.01, 0.12, -0.09, 0.26, -0.16, 0.17, 0.095],
  Howl: [0.13, -0.04, -0.15, -0.09, 0.13, 0.095, 0.17],
  Prance: [-0.14, 0, -0.93, -0.104, -0.08, 0.12, 0.137],
  Drift: [0.15, 0.07, 0.04, -0.17, -0.12, 0.102, 0.038],
  Trudge: [-0.094, -0.03, 0.02, 0.03, 0.06, 0.042, 0.007],
  Waddle: [0.16, 0.04, -0.09, -0.13, 0.24, 0.15, 0.018],
  Scuttle: [0.42, -0.02, -0.02, 0.2, 0.26, 0.11, 0.073],
  Bank: [0.28, -0.27, -0.12, -0.18, -0.13, 0.192, 0.115],
};

export function streetPosture(m, t, p, effort) {
  const { hips, spine, chest, neck, head, mandible, locks, belly } = m.bones;
  const { gait, face } = m.profile;
  const { walk = 0, phase = 0, aim = 0 } = p;
  const [lean, bank, nod, tilt, twist, rock, open] = postures[gait];
  const step = sin(phase),
    shift = cos(phase);
  const idle = sin(t * 1.48 + face * 1.831);
  const skip = gait === "Prance" || gait === "Scuttle";
  const mix = (1 - effort) * (1 - (p.portrait || 0) * 0.9);
  const move = mix * (0.51 + 0.49 * walk);
  const bow = lean * move;
  // Weight passes from the planted foot to the chest. A heavy, slack
  // gait follows the pelvis later than the short, high-stepping ones.
  const lag = skip ? 0.14 : gait === "Trudge" || gait === "Waddle" ? 0.39 : 0.26;
  const roll = (bank + shift * rock * walk + 0.033 * idle) * move;
  const followRoll = (Math.cos(phase - lag) - shift) * rock * walk * move;
  const swing = sin(phase - lag);
  const shrug = cos(phase * 2 - 0.42) * walk * mix;
  hips.position.y += (skip ? 0.034 : 0.014) * shrug - 0.012 * walk;
  hips.position.x += 0.013 * shift * walk;
  if (belly) {
    // Soft follow-through lags the hip, once per footfall. Rebuild from
    // rest each frame so the same time always gives the same silhouette.
    const weight = m.profile.belly * m.scale;
    const bounce = weight * walk * mix;
    belly.position.copy(belly.userData.rest);
    belly.position.x += bounce * 0.091 * sin(phase - 0.18);
    belly.position.y += bounce * 0.187 * cos(2 * phase - 1.43);
    belly.position.z += weight * 0.038 * idle - bounce * 0.085 * cos(2 * phase - 0.79);
  }
  spine.rotation.x += bow * 0.48;
  chest.rotation.x += bow * 0.52;
  spine.rotation.z += roll * 0.61;
  chest.rotation.z += roll * 0.39 + followRoll;
  chest.rotation.y += twist * swing * walk * mix;
  neck.rotation.z -= 0.54 * followRoll;
  neck.rotation.x += 0.32 * (nod * move - bow);
  head.rotation.x +=
    0.68 * (nod * move - bow) + mix * (0.056 * idle + 0.054 * walk * cos(phase * 2 - 0.42 - 2 * lag));
  head.rotation.y += mix * (0.11 * sin(0.87 * t + face * 4.2) - 0.43 * sin(phase - 2 * lag) * walk * twist);
  head.rotation.z += mix * (tilt + 0.075 * idle + 0.042 * step) - roll * 0.27;
  if (gait === "Prance") {
    // The chin leads the skip. A strike brings the face back down to the target.
    head.rotation.x -= mix * (0.22 + aim * 0.87 + 0.125 * step);
    neck.rotation.z += mix * shift * 0.11;
  }
  if (locks)
    locks.rotation.set(
      0.22 * walk + 0.08 * idle,
      -0.12 * step * walk,
      -head.rotation.z * 0.68 + 0.113 * sin(phase - 0.74),
    );
  const breath = 0.5 + 0.5 * sin(t * (gait === "Prance" ? 6.7 : 3.1) + face + 0.18 * step);
  mandible.rotation.x = open * ((breath - 0.47) * 0.93 + 0.69 * effort + 0.15 * walk * step);
  streetWeight(m, p, mix);
}

// Animate wrists in shoulder-relative space, using actual arm lengths. Each
// reach is solved before combat IK takes over, so a silly walk can still grab.
// Keep the hand high for a beat as the shoulder changes direction. Pull
// sharply through the passing pose, then let the weight of the hand lead.
const pendulum = curve(
  [
    [0, 0],
    [0.12, 0.74],
    [0.233, 1],
    [0.367, 0.84],
    [0.53, -0.19],
    [0.677, -0.95],
    [0.794, -1],
    [0.886, -0.83],
    [1, 0],
  ],
  { loop: true },
);
const socket = new V(),
  goal = new V(),
  pole = new V(),
  rot = new Quaternion(),
  parent = new Quaternion();
const down = new V(0, -1, 0),
  desired = new V();
function point(m, side, x, y, z) {
  // Swing from the moving forearm. Using world down as the start of
  // this rotation made overhead palms flip as they passed vertical.
  const { hand, radius } = side;
  hand.parent.getWorldQuaternion(parent).multiply(radius.align);
  desired.set(x, y, z).normalize().applyQuaternion(m.root.quaternion).applyQuaternion(parent.invert());
  rot.setFromUnitVectors(down, desired).premultiply(radius.align);
  hand.quaternion.copy(rot);
}
export function streetArms(m, t, p, effort) {
  const { walk = 0, phase = 0, loose = 1 } = p;
  const { gait, face } = m.profile;
  // Reaching from a raised hand to a lowered arm can put the wrist
  // right through the elbow. Solve both poses before blending the arcs.
  if (effort >= 1) {
    p.streetFrames = null;
    return;
  }
  const frames = effort > 0 ? (p.streetFrames ??= {}) : null;
  if (!frames) p.streetFrames = null;
  for (const { arm, fore, hand } of m.sides) {
    if (!frames) break;
    for (const b of [arm, fore, hand]) {
      const frame = (frames[b.name] ??= { q: new Quaternion(), moving: true });
      frame.q.copy(b.quaternion);
    }
  }
  for (const limb of m.sides) {
    const { s, arm, fore, hand } = limb;
    // Let the hands trail the shoulders, including on the two uneven runs.
    const lag = gait === "Trudge" ? 0.46 + 0.15 * loose : 0.24 + 0.01 * loose;
    const arc = phase - lag - (0.05 + 0.054 * loose) * s;
    const u = lerp(s * sin(arc), pendulum(arc / tau + (s < 0 ? 0.5 : 0)), loose) * walk,
      v = s * cos(arc) * walk;
    // When the line tightens, cut off the wide arm arcs at the shoulder.
    // Losing the extra wrist lag keeps the scout clear on the way out.
    const drive = walk * loose;
    const swing = u * loose;
    const across = v * loose;
    const drag = s * drive * sin(arc - 0.84);
    const lift = cos(phase * 2 - 1.35) * drive;
    const float = sin(t * 2.1 + s * 0.41 + face) + 0.6 * walk * cos(arc * 2 + s * 0.36);
    const side = s === 1;
    let x,
      y,
      z,
      elbow = 0,
      back = -0.52,
      out = 0.75;
    switch (gait) {
      case "Pout": // Pump bent elbows, fists close to the ribs.
        x = -0.049 + 0.085 * v + 0.187 * swing;
        y = -0.45 - 0.28 * u - 0.065 * swing - 0.078 * drag - 0.031 * drive;
        z = 0.59 - 0.32 * u - 0.179 * swing - 0.233 * drive;
        elbow = -0.39 + 0.179 * swing;
        back = -1;
        out = 0.84;
        break;
      case "Sway": // One hand reaches the horizon while the other drops.
        x = 0.84 + 0.081 * v - 0.03 * across;
        y = 0.12 + s * 0.32 + 0.28 * u + 0.04 * swing + 0.15 * across;
        z = 0.1 - 0.23 * v - 0.05 * across + 0.136 * drag;
        elbow = 0.08;
        back = -0.84;
        out = 0.24;
        break;
      case "Howl": // Both hands overhead, deliberately different heights.
        x = 0.54 - 0.145 * v - 0.081 * across - 0.091 * swing;
        y = 0.58 + 0.147 * u + 0.057 * swing + 0.113 * s + 0.025 * lift;
        z = 0.14 - 0.26 * v - 0.127 * across - 0.118 * swing;
        elbow = -0.59;
        back = -0.72;
        out = 0.82;
        break;
      case "Prance": // Two pointing hands, elbows in, loose wrists.
        x = 0.563 + 0.089 * v + 0.054 * across + 0.03 * lift;
        y = 0.067 - 0.064 * s - 0.114 * u - 0.108 * swing + 0.109 * drive;
        z = 0.392 - 0.134 * u - 0.068 * swing;
        elbow = -1;
        out = 0.21;
        back = -0.22;
        break;
      case "Drift":
        x = 0.22 + 0.14 * v + 0.044 * across + 0.17 * drag;
        y = side ? -0.8 + 0.16 * v + 0.08 * across : -0.14 - 0.28 * u - 0.128 * swing;
        z = side ? 0.22 - 0.41 * u - 0.16 * swing : 0.81 - 0.08 * v - 0.116 * across - 0.14 * drive;
        elbow = -0.8;
        break;
      case "Trudge":
        x = 0.18 + 0.073 * across;
        y = -0.974 + 0.035 * u - 0.016 * swing;
        z = 0.021 - 0.224 * u - 0.112 * swing + 0.082 * drag;
        elbow = -0.96;
        back = -0.73;
        break;
      case "Waddle":
        x = side ? 0.27 - 0.089 * across : 0.64 + 0.147 * drag;
        y = (side ? 0.65 : -0.23) + 0.177 * u + 0.03 * swing + 0.066 * lift;
        z = 0.28 - 0.25 * v - 0.061 * across - 0.137 * swing;
        elbow = side ? -0.33 : 0.52;
        back = -0.85;
        out = 0.91;
        break;
      case "Scuttle":
        x = 0.58 - 0.185 * v - 0.027 * across;
        y = -0.19 + 0.18 * u + 0.134 * swing - 0.14 * drive;
        z = -0.61 + 0.24 * u - 0.596 * swing + 0.314 * drive;
        elbow = 0.8;
        back = -0.7;
        out = 0.92;
        break;
      case "Bank":
        x = 0.9 - 0.084 * v - 0.007 * across;
        y = 0.125 * s + 0.25 * u + 0.086 * swing + 0.103 * drag;
        z = -0.21 - 0.28 * v - 0.051 * across;
        elbow = 0.19;
        back = -1;
        out = 0.21;
        break;
    }
    const length = fore.userData.rest.length() + hand.userData.rest.length();
    m.root.worldToLocal(arm.getWorldPosition(socket));
    goal
      .set(s * x, y + 0.052 * float, z)
      .multiplyScalar(length)
      .add(socket);
    m.root.localToWorld(goal);
    pole.set(s * out, elbow, back).applyQuaternion(m.root.quaternion);
    reach(arm, fore, hand, goal, 1, pole, 0.105);
    if (gait === "Prance") {
      point(m, limb, s * (0.32 + 0.15 * v), 1, 0.21 + 0.144 * u);
      hand.rotateY(s * (0.61 + 0.17 * u));
    } else if (gait === "Howl" || (gait === "Waddle" && side)) {
      point(m, limb, s * (0.23 + 0.34 * v), 1, 0.28 + 0.22 * u);
      hand.rotateY(s * (gait === "Waddle" ? 0.51 + 0.15 * u : 0.68));
    } else if (gait === "Bank" || gait === "Sway")
      point(m, limb, s * 0.87, -0.51 + 0.56 * drag + 0.38 * (u - swing), -0.25 - 0.26 * across);
    else if (gait === "Pout") point(m, limb, -s * 0.43, 0.18 - 0.36 * u - 0.07 * swing, 1);
    else {
      hand.rotateZ(s * (0.16 * float + 0.26 * v - 0.221 * drag));
      hand.rotateX(0.288 * drag - 0.228 * lift);
    }
  }
  articulateArms(m);
  if (frames)
    for (const { arm, fore, hand } of m.sides)
      for (const b of [arm, fore, hand]) follow(b, frames[b.name], effort);
}
export function postureWeight(load, smash, hit) {
  return clamp(
    Math.max(smooth(load * 1.29), smooth(smash / 0.38) * (1 - smooth((smash - 0.64) / 0.36)), hit),
    0,
    1,
  );
}
