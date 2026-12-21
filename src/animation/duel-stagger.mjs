import { staggerHeavy } from "./imported-motion.mjs";
import { Quaternion } from "three";
import { V, clamp, deltaAngle, smooth } from "../shared.mjs";
import { pawFloor } from "../characters/claw-shape.mjs";
import { ballDistance, raisedHeel } from "../characters/foot-shape.mjs";
import { setElbow, setKnees } from "./anatomy.mjs";
import { clearKick, reach } from "./reach.mjs";

const goal = new V(),
  base = new V(),
  pole = new V(),
  local = new V();
const world = new Quaternion(),
  parent = new Quaternion(),
  ankle = new Quaternion();
const up = new V(0, 1, 0),
  xAxis = new V(1, 0, 0),
  heel = {};

// Even a large shove at the ring boundary must leave the hip over a
// reachable footprint. Let the loaded heel scrape when it runs out of leg.
function limitReach(upper, lower, end, scale) {
  upper.getWorldPosition(base);
  const length = (lower.position.length() + end.position.length()) * scale - 0.008;
  const dy = goal.y - base.y;
  const span = Math.sqrt(Math.max(0, length * length - dy * dy));
  const distance = Math.hypot(goal.x - base.x, goal.z - base.z);
  if (distance <= span * 0.82) return;
  const edge = Math.max(0.001, 0.18 * span);
  const ratio = Math.max(0, span - edge * Math.exp((span * 0.82 - distance) / edge)) / distance;
  goal.x = base.x + (goal.x - base.x) * ratio;
  goal.z = base.z + (goal.z - base.z) * ratio;
}

function plant(m, pad, t, force, weight) {
  const { root } = m;
  const size = root.scale.y;
  const { i, front, lead, from, through, landing, high } = pad;
  const side = m.sides[i];
  const s = side.s;
  const upper = front ? side.arm : side.thigh;
  const lower = front ? side.fore : side.shin;
  const end = front ? side.hand : side.foot;
  const jaw = m.id === "jaw";
  // An interrupted high kick has to unwind around the hip. Keep that
  // joint-space recovery and wait for it to land before the other step.
  if (high && lead) return clearKick(m, side);
  const last = through && t > 0.21;
  const start = jaw ? (last ? 0.21 : lead ? 0 : 0.105) : high ? 0.247 : lead ? 0 : 0.154;
  const phase = clamp((t - start) / (jaw ? 0.11 : high ? 0.123 : 0.16), 0, 1);
  const arc = Math.sin(Math.PI * phase) ** 2;
  const lift = arc * force * (jaw ? 0.073 : lead ? 0.165 : 0.125);
  const pass = smooth(phase);
  if (last) goal.lerpVectors(through, landing, pass);
  else goal.lerpVectors(from, through || landing, pass);
  end.getWorldQuaternion(world);
  if (jaw) {
    // Preserve the flexed wrist and claw angle on both diagonal pairs.
    const floor = pawFloor(m, side, front);
    // A paw already on its way up cannot plant again on the hit frame.
    const carry = pad.clearance * (1 - smooth(t / (lead ? 0.11 : 0.057)));
    goal.y = end.matrixWorld.elements[13] - floor + Math.hypot(lift * size, carry);
    if (front) pole.set(s * 0.78, 0.19, -0.82);
    else pole.set(s * 0.81, 0.094, 0.74);
    pole.applyQuaternion(root.quaternion);
  } else {
    // Send the toes back first. Roll the heel down as the pad takes load.
    const roll = pad.pivot === undefined ? 0 : pad.pitch * (1 - smooth(t / start));
    const pitch = (lead ? 0.53 : 0.39) * force * arc + roll;
    const rest = (end.userData.ref.y + 0.001) * size;
    goal.y = rest + Math.max(lift, raisedHeel(m, pitch, heel).rise) * size;
    if (pad.pivot === undefined)
      goal.y += Math.max(0, from.y - rest) * (1 - (lead ? pass : smooth(t / 0.042)));
    const turnout = s * (0.144 + 0.18 * arc);
    let heading = root.rotation.y + turnout;
    if (pad.pivot !== undefined) {
      // Unwind on the ball over the whole catch. A linear pole blend
      // across opposed directions can reverse the knee in one frame.
      const angle = deltaAngle(pad.pivot, heading);
      heading = pad.pivot + angle * smooth(t / start);
      const ball = ballDistance(m);
      const oldRadius = ball - raisedHeel(m, pad.pitch, heel).forward;
      const radius = ball - raisedHeel(m, roll, heel).forward;
      goal.x += (1 - pass) * size * (oldRadius * Math.sin(pad.pivot) - radius * Math.sin(heading));
      goal.z += (1 - pass) * size * (oldRadius * Math.cos(pad.pivot) - radius * Math.cos(heading));
      ankle.setFromAxisAngle(up, heading);
    } else ankle.copy(root.quaternion).multiply(parent.setFromAxisAngle(up, turnout));
    ankle.multiply(parent.setFromAxisAngle(xAxis, pitch));
    world.slerp(ankle, weight * (pad.pivot === undefined ? smooth(t / 0.057) : 1));
    if (t < 0.057) {
      // The interrupted stance can still pitch the ball below the new heel.
      local.copy(up).applyQuaternion(parent.copy(world).invert());
      const sole = end.userData.ref.y * local.y - Math.min(0, ballDistance(m) * local.z);
      goal.y = Math.max(goal.y, (sole + 0.001) * size);
    }
    if (pad.pivot !== undefined) {
      const bearing = heading + 0.137 * s;
      pole.set(Math.sin(bearing), 0.08, Math.cos(bearing));
    } else pole.set(s * 0.288, 0.08, 1).applyQuaternion(root.quaternion);
  }
  // Keep each pad on its side of the midline through a lateral hit.
  local.copy(goal).sub(root.position).applyQuaternion(parent.copy(root.quaternion).invert());
  local.x = s * clamp(local.x * s, 0.095 * size, 0.414 * size);
  if (jaw) {
    const neutral = (front ? 0.39 : -0.19) * size;
    const delta = local.z - neutral;
    const edge = 0.11 * size;
    if (Math.abs(delta) > edge) {
      local.z = neutral + Math.sign(delta) * edge * (2 - Math.exp(1 - Math.abs(delta) / edge));
    }
  }
  goal.copy(local).applyQuaternion(root.quaternion).add(root.position);
  limitReach(upper, lower, end, size);
  if (t < 0.058 && pad.pivot === undefined) {
    lower.getWorldPosition(local).sub(base).normalize();
    pole.lerp(local, 1 - smooth(t / 0.058));
  }
  reach(upper, lower, end, goal, weight, pole);
  lower.getWorldQuaternion(parent);
  end.quaternion.copy(parent.invert()).multiply(world);
  if (front) setElbow(side);
}

// Run after the cancellation blend. That pose contains the old feet,
// which would otherwise slide with the root during the whole first step.
export function stagger(m, p) {
  if (p.loft || p.rise || m.root.position.y > 0.01) return;
  // A tap during the catch should fade the old step with its recoil.
  // A new heavy hit, including a pin or lift, takes over immediately.
  const blow = p.blows.findLast((a) => a.heavy && !a.blocked);
  if (!blow?.stagger) return;
  const { rate, force, contacts, direction, side } = blow.stagger;
  const t = blow.age * rate;
  const fade = blow.strength === undefined ? 1 : blow.strength / blow.force;
  const weight = fade * (1 - smooth((t - 0.307) / 0.128));
  if (!weight) return;
  staggerHeavy(m, t, weight * force, side);
  const hips = m.bones.hips;
  const shift = smooth((t - 0.062) / 0.132);
  const sink = smooth(t / 0.086) * (1 - smooth((t - 0.205) / 0.155));
  const load = weight * smooth(t / 0.057) * force * (m.id === "jaw" ? 0.49 : 1);
  // The pelvis lags the first shove until the rear heel catches.
  hips.position.addScaledVector(direction, -0.081 * load * (1 - smooth((t - 0.111) / 0.096)));
  hips.position.x += side * (shift * 0.131 - 0.063) * load;
  hips.position.y -= (0.069 * sink + 0.023 * Math.sin(Math.PI * shift)) * load;
  for (const pad of contacts) plant(m, pad, t, force, weight);
  setKnees(m);
}
