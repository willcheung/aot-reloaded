// The blade is rigid in the fist. Turn the forearm over the cut, let the
// wrist trail the shoulder and stop the edge with the last two fingers.
import { firstContact, strokeTime, strokeWeight } from "../game/flight.mjs";
import { motionTrack } from "./tracks.mjs";
import { defaultGrip, gripOffset } from "./articulation.mjs";
import { V, sat, smooth } from "../shared.mjs";

const counter = motionTrack({
  // Seconds relative to contact. The rolling hand opens first, the
  // cutting hand turns over as the arm finishes its extension.
  twist: [
    [-0.24, 0],
    [-0.096, -0.31],
    [-0.033, -0.09],
    [0.009, 0],
    [0.106, 0.36],
    [0.191, 0.17],
    [0.311, 0],
  ],
  bend: [
    [-0.23, 0],
    [-0.119, -0.082],
    [-0.014, 0],
    [0.106, 0.106],
    [0.21, -0.044],
    [0.315, 0],
  ],
  pressure: [
    [-0.21, 0],
    [-0.107, 0.44],
    [-0.017, 1],
    [0.039, 0.96],
    [0.15, 0.23],
    [0.245, 0],
  ],
});
const sample = {};
// Rotate close to the axis through the palm and the middle of the
// cutting edge. The flexion component then sets the tip trajectory.
const axes = [-1, 1].map((s) =>
  new V(0, 0, 0.68).applyQuaternion(defaultGrip(s)).add(gripOffset(s)).normalize().negate(),
);
function shape(hand, side, a, weight) {
  if (!a || !weight) return 0;
  const between = a.double ? a.age - 2 * firstContact(a) : 0;
  const reverse = between > 0;
  if (a.double) weight *= smooth(Math.abs(between) / 0.072);
  const lead = (reverse ? -a.dir : a.dir) === side;
  const time = strokeTime(a);
  const delay = lead ? 0 : a.paired ? 0.023 : 0.046;
  const { twist, bend, pressure } = counter(time - delay, sample);
  const edge = a.locked ? smooth((Math.abs(time) - 0.025) / 0.065) : 1;
  // Let the contact solver have full control in the narrow strike window.
  const power = weight * edge * (lead ? 1 : a.paired ? 0.86 : 0.56);
  hand.rotateOnAxis(axes[side > 0 ? 1 : 0], side * twist * power);
  hand.rotateX((lead ? 1 : -0.64) * bend * power);
  return pressure * weight;
}

function squeeze(glove, s, trigger, load, release) {
  // Close the little finger before the index. The index can pull the
  // lever independently. The thumb rolls over the release plunger.
  for (const [i, { base, end }] of glove.entries()) {
    if (i === 4) {
      base.rotation.set(-0.19 * trigger, 0.13 * s * load, 0.09 * s * (1 - load));
      end.rotation.set(-0.22 * trigger, 0.074 * s * trigger, -0.15 * s * load);
    } else {
      const relaxed = (1 - smooth(load * (1 + 0.128 * i))) * (i === 0 ? 1 - 0.96 * trigger : 1);
      const open = relaxed * (i === 0 ? 0.167 : 0.055 + release * 0.058);
      base.rotation.set(-0.054 * relaxed * (1.5 - i), 0, s * (open - 0.024 * load));
      end.rotation.set(0, 0, s * (1.31 * open - 0.041 * load));
    }
  }
}

// Apply before the joint limits. The elbow solver distributes pronation
// along the forearm. Both the simulation and the mesh use these wrists.
export function scoutHands(m, f) {
  const active = strokeWeight(f?.action);
  const outgoing = strokeWeight(f?.outgoing) * (1 - active);
  for (const side of m.sides) {
    const { hand, s, glove } = side;
    if (!f) {
      if (glove) squeeze(glove, s, 0, 0.27, 0);
      continue;
    }
    const grip = shape(hand, s, f.outgoing, outgoing) + shape(hand, s, f.action, active);
    const free = 1 - active - outgoing;
    const lag = f.sleeve - f.glove;
    const near = 0.5 + 0.5 * f.reach * s;
    const turn = 0.21 * f.recoil + 0.44 * lag + 0.12 * (f.sidePull - f.follow) * s;
    hand.rotateY(s * free * (turn + 0.104 * f.prep * s));
    hand.rotateX(free * (0.127 * f.catchLoad * near - 0.11 * lag));
    if (glove) {
      const reel = s === 1 ? f.reels?.left : f.reels?.right;
      const pressure = f.glove * (0.56 + 0.44 * near);
      const input = reel ? pressure + (reel.trigger - pressure) * f.reels.manual : pressure;
      const trigger = sat(input + 0.32 * f.catchLoad + 0.65 * f.burst);
      const release = smooth((0.48 - f.releaseAge) / 0.28) * f.releaseDrive;
      const load = sat(
        0.22 +
          0.25 * f.tension +
          0.21 * (reel?.strain || 0) +
          0.14 * f.run +
          0.36 * f.burst +
          0.82 * grip -
          0.18 * release,
      );
      squeeze(glove, s, trigger, load, release);
    }
  }
}
