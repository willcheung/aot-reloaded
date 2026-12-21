import { V, lerp, smooth } from "../shared.mjs";
import { reachArc } from "./limbs.mjs";
import { motionTrack } from "./tracks.mjs";
import { forwardGait } from "./titan-run.mjs";
import { boxingGuard } from "./boxing.mjs";

const goal = new V(),
  pole = new V(),
  offset = new V();

// All three contacts still happen at 43% of the input window. Drive
// through the floor first, open the pelvis, then the ribs, then extend
// the elbow. A hook coasts beyond the hit before it folds back in.
const combination = motionTrack({
  sink: [
    [0, 0],
    [0.16, 1],
    [0.4, 0.17],
    [0.61, 0.7],
    [1, 0],
  ],
  pelvis: [
    [0, 0],
    [0.12, -0.28],
    [0.37, 1],
    [0.53, 0.8],
    [0.85, -0.08],
    [1, 0],
  ],
  chest: [
    [0, 0],
    [0.17, -0.21],
    [0.46, 1],
    [0.63, 0.71],
    [0.91, -0.06],
    [1, 0],
  ],
  hand: [
    [0, 0],
    [0.105, 0.03],
    [0.25, 0.42],
    [0.394, 1],
    [0.454, 1],
    [0.61, 0.78],
    [0.85, 0.1],
    [1, 0],
  ],
  wind: [
    [0, 0],
    [0.172, 1],
    [0.375, 0],
    [1, 0],
  ],
  follow: [
    [0, 0],
    [0.45, 0],
    [0.649, 1],
    [0.88, 0],
    [1, 0],
  ],
  flare: [
    [0, 0],
    [0.09, 0],
    [0.308, 1],
    [0.45, 0.89],
    [0.6, 0.54],
    [0.81, 0],
    [1, 0],
  ],
  pronate: [
    [0, 0],
    [0.207, 0],
    [0.3, 0.31],
    [0.429, 1],
    [0.515, 0.94],
    [0.769, 0],
    [1, 0],
  ],
});
const phase = {};

// A straight drives along the line of the forearm. A hook arrives
// tangent to its arc with the elbow still folded. The sign changes at
// the live hit test, so neither fist stops short at a keyframe.
const delivery = motionTrack({
  release: [
    [0, 0],
    [0.163, 0],
    [0.263, 0.02],
    [0.329, 0.189],
    [0.391, 0.794],
    [0.435, 1],
    [0.465, 1],
    [0.59, 0.775],
    [0.811, 0.084],
    [1, 0],
  ],
  coil: [
    [0, 0],
    [0.134, 0.412],
    [0.288, 1],
    [0.362, 0.934],
    [0.495, 0],
    [0.724, 0.28],
    [1, 0],
  ],
  arc: [
    [0, 0],
    [0.16, 0.042],
    [0.327, 0.14],
    [0.43, 0],
    [0.584, -0.166],
    [0.744, -0.069],
    [1, 0],
  ],
  thrust: [
    [0, 0],
    [0.193, -0.09],
    [0.345, -0.086],
    [0.43, 0],
    [0.51, 0.029],
    [0.817, -0.056],
    [1, 0],
  ],
  sit: [
    [0, 0],
    [0.151, 1],
    [0.321, 0.08],
    [0.465, 0],
    [0.674, 0.48],
    [1, 0],
  ],
  push: [
    [0, 0],
    [0.078, -0.147],
    [0.323, 1],
    [0.472, 0.68],
    [0.781, 0],
    [1, 0],
  ],
  slip: [
    [0, 0],
    [0.154, -0.61],
    [0.382, 0.59],
    [0.51, 1],
    [0.763, -0.23],
    [1, 0],
  ],
});
const action = {};
const cheek = new V();

function closeCombat(m, p) {
  return (m.id === "attack" || m.id === "armored") && p.punch && !p.kick;
}

// Shift the load from thigh to thigh before extending the elbow.
// The hook carries across the body. A straight returns to the
// cheek. The heavier fighter loads his legs more deeply.
function drivePunch(m, p, side, extension, turnChest) {
  const { hips, spine, chest, neck, head } = m.bones;
  const { push, slip, sit } = delivery(p.punch, action);
  const plated = m.id === "armored";
  const hook = p.link === 3,
    quick = p.link === 1;
  const turn = (quick ? 0.57 : hook ? 1 : 0.82) * side;
  const load = turn * (plated ? 0.76 : 1);
  const shift = 0.057 * sit - 0.041 * push;
  hips.position.x += load * shift;
  hips.position.y -= (plated ? 0.047 : 0.021) * sit;
  hips.position.z += (plated ? 0.029 : 0.013) * push - 0.036 * sit;
  hips.rotation.z += 0.076 * load * (sit - push);
  hips.rotation.y += load * (0.067 * sit - 0.147 * push);
  spine.rotation.y += load * (0.176 * push - 0.047 * slip);
  spine.rotation.z += 0.111 * load * (sit - slip);
  spine.rotation.x += (plated ? 0.102 : 0.051) * sit;
  chest.rotation.y -= load * (hook ? 0.228 : quick ? 0.041 : -0.074) * slip;
  chest.rotation.z += turn * (0.097 * slip - 0.063 * sit);
  neck.rotation.x -= (plated ? 0.098 : 0.051) * sit;
  head.rotation.y += load * ((hook ? 0.217 : 0.045) * slip - 0.121 * sit);
  head.rotation.z -= 0.076 * turn * slip;
  if (!hook && p.contact) {
    // Leave room at the shoulder for a straight forearm. A close target
    // loads the back leg. At full range the rear foot drives through.
    const depth = contactDepth(m.root, p.contact);
    const space = (1 - smooth((depth - (quick ? 0.61 : 0.698)) / 0.146)) * extension;
    const settle = space * (quick ? (plated ? 0.082 : 0.059) : plated ? 0.109 : 0.081);
    hips.position.z -= settle * 0.68;
    spine.rotation.x -= settle * 0.62;
    neck.rotation.x += settle * 0.51;
    if (!quick) {
      const square = turnChest * (plated ? 0.233 : 0.315);
      hips.rotation.y -= square * 0.21;
      chest.rotation.y -= square * 0.79;
      head.rotation.y += square * 0.64;
    }
  }
}

// Idle guard is deliberately different from the C block. Keep space
// between the wrists and cheeks when moving in, tuck both elbows when
// defending. Jaw keeps the forepaws loaded, War carries the hammer.
const styles = {
  attack: { depth: 0.123, sink: 0.093, angle: 0.21, elbow: 0.67, turn: 1.12 },
  armored: { depth: 0.108, sink: 0.091, angle: 0.11, elbow: 0.76, turn: 0.91 },
  female: { depth: 0.14, sink: 0.067, angle: 0.31, elbow: 0.42, turn: 0.97 },
  war: { depth: 0.087, sink: 0.051, angle: 0.14, fist: -0.28, reach: 0.69, elbow: 0.49, turn: 0.76 },
  colossal: { depth: 0.059, sink: 0.043, angle: 0.06, fist: -0.67, reach: 0.48, elbow: 0.53, turn: 0.64 },
  beast: { depth: 0.118, sink: 0.052, angle: 0.08, fist: -0.66, reach: 0.5, elbow: 0.42, turn: 0.79 },
};

// Even at a run, a boxer can advance behind a posted hand. A narrow
// guard keeps both hands high. The charger leads with his shoulder and
// loads the other arm against his ribs. Offsets are fractions of reach.
const guards = {
  attack: { swing: 0.31, lead: 0.098, rear: 0.272, probe: 0.834, post: 0.477, turn: 0.89 },
  female: { swing: 0.085, lead: 0.24, rear: 0.299, probe: 0.642, post: 0.463, turn: 1 },
  armored: { swing: 0.41, lead: 0.145, rear: -0.236, probe: 0.516, post: 0.552, turn: 0.7 },
};

export function stanceDepth(m, p) {
  if (p.link === undefined) return 0.032;
  return -(styles[m.id]?.depth || 0);
}

function contactDepth({ position, rotation, scale }, contact) {
  return (
    ((contact.x - position.x) * Math.sin(rotation.y) + (contact.z - position.z) * Math.cos(rotation.y)) /
    scale.y
  );
}

function freeToFight(p) {
  return (
    (1 - (p.emerge || 0)) * (1 - smooth((p.wind || 0) / 0.43) * (1 - smooth(((p.smash || 0) - 0.61) / 0.39)))
  );
}

export function clashBody(m, p, t) {
  if (p.link === undefined) return;
  const { hips, spine, chest, neck, head } = m.bones;
  const { block = 0, punch = 0, link = 0, walk = 0, phase: step = 0, hit = 0 } = p;
  const style = styles[m.id];
  const k = freeToFight(p);
  const jab = link === 1,
    hook = link === 3;
  const side = link === 2 ? -1 : 1;
  const { sink, pelvis, chest: turn, hand, follow } = combination(punch, phase);
  if (!style) {
    // Jaw strikes from his four-point base. Roll off the striking paw
    // into the opposite shoulder instead of standing up to box.
    if (m.id === "jaw") {
      hips.position.y -= 0.045 * k * block + 0.036 * sink;
      chest.rotation.y -= 0.16 * side * turn;
      chest.rotation.z -= 0.135 * side * pelvis;
      neck.rotation.x += 0.23 * block - 0.16 * turn;
      head.rotation.x -= 0.175 * block - 0.104 * follow;
    }
    return;
  }
  const power = style.turn * (jab ? 0.65 : hook ? 1.17 : 1) * (p.kick ? 0.62 : 1);
  const ready = k * (1 - 0.66 * walk) * (1 - 0.44 * hit);
  const rock = Math.sin(t * 3.7 + 0.67 * step) * ready;
  const shift = side * power * pelvis;
  const shoulder = side * power * turn;
  // The leading shoulder already points toward the opponent. Square
  // the hips on the cross so the chin can stay inside the guard.
  const square = link === 2 && !p.kick ? style.angle * ready : 0;
  const push = style.sink * (0.48 * block + 0.69 * sink);
  // Keep the knees loaded even between blows. The hip and shoulder
  // accelerate in sequence. One side catches, the other drives.
  hips.position.y -= style.sink * (ready - 0.098 * rock) + push;
  hips.position.x += 0.024 * rock - 0.067 * shift;
  hips.position.z += 0.084 * power * pelvis - 0.032 * sink;
  hips.rotation.y += style.angle * ready - 0.37 * shift - 0.74 * square * pelvis;
  hips.rotation.x += 0.067 * k + 0.06 * block + 0.108 * sink;
  spine.rotation.y += 0.058 * rock - 0.29 * shoulder;
  spine.rotation.x += 0.053 * k + 0.09 * turn - 0.065 * hit;
  spine.rotation.z -= 0.052 * rock + 0.076 * shift;
  chest.rotation.y += 0.075 * ready - 0.395 * shoulder - 0.38 * square * turn;
  chest.rotation.z += 0.07 * rock + side * (0.138 * turn - 0.11 * sink);
  chest.rotation.x += 0.045 * turn + 0.06 * follow;
  neck.rotation.x += 0.097 * k + 0.067 * block - 0.078 * turn;
  head.rotation.x -= 0.091 * k + 0.062 * turn;
  head.rotation.y -= 0.83 * style.angle * ready - 0.57 * shoulder;
  head.rotation.z -= side * 0.044 * turn;
  if (closeCombat(m, p)) drivePunch(m, p, side, hand, turn);
  if (p.kick && punch) {
    // Stack the trunk over the planted hip as the opposite knee rises.
    // Open the ribs away from the kick, then fold forward to recover.
    const balance = 0.64 * hand + 0.36 * turn;
    hips.position.x -= 0.081 * side * balance;
    spine.rotation.x -= 0.242 * balance;
    spine.rotation.z += 0.156 * side * balance;
    chest.rotation.x -= 0.086 * hand - 0.104 * follow;
    neck.rotation.x += 0.17 * balance;
  }
  if (guards[m.id] && !p.kick && punch && p.contact) {
    // At inside range the leading shoulder can overtake the target.
    // Settle onto the back thigh so a cross still unfolds and a hook
    // has room to travel horizontally beyond the cheek.
    const depth = contactDepth(m.root, p.contact);
    const inside = smooth((0.664 - depth) / 0.216);
    const settle = inside * (jab ? 0.56 : hook ? 1 : 0.91) * (0.48 * pelvis + 0.52 * turn);
    hips.position.z -= 0.099 * settle;
    hips.rotation.x -= 0.104 * settle;
    spine.rotation.x -= 0.082 * settle;
    chest.rotation.y += side * 0.102 * settle;
    neck.rotation.x += 0.094 * settle;
    head.rotation.x += 0.084 * settle;
  }
  if (m.id === "beast" && !p.kick) {
    // A long radius leaves no room to fold an elbow immediately in
    // front of the shoulder. Sit on the rear thigh as the hook rises.
    const post = (jab ? 0.47 : hook ? 1 : 0.91) * (0.34 * pelvis + 0.66 * turn);
    hips.position.z -= 0.239 * post;
    hips.position.y -= 0.032 * post;
    hips.rotation.x -= 0.097 * post;
    spine.rotation.x -= 0.178 * post;
    chest.rotation.x -= 0.151 * post;
    neck.rotation.x += 0.188 * post;
    head.rotation.x += 0.177 * post;
  }
  if (m.id === "war" && !p.kick && side === 1 && p.contact) {
    // Make room for the transverse shaft up close and follow an
    // opponent stepping out of the reach of an ordinary cross-check.
    const depth = contactDepth(m.root, p.contact);
    const post = ((hook ? 1 : 0.62) - 1.26 * smooth((depth - 0.398) / 0.241)) * (0.43 * pelvis + 0.57 * turn);
    hips.position.z -= 0.097 * post;
    spine.rotation.x -= 0.108 * post;
    chest.rotation.x -= 0.114 * post;
    head.rotation.x += 0.17 * post;
  }
  if (guards[m.id] && p.focus) {
    const free = k * (1 - hit) * (1 - smooth(punch / 0.3) * (1 - smooth((punch - 0.63) / 0.36)));
    return boxingGuard(m, p, t, contactDepth(m.root, p.focus), free);
  }
}

// Pose a wrist relative to its own shoulder. The natural reach scales
// with the two real bone lengths so the Beast keeps a low, long guard.
function guard(m, p, weight, frames, strike, pressure) {
  const { root, id } = m;
  const style = styles[id];
  const stance = guards[id];
  if (!style || !weight) return;
  const { phase: step = 0, walk = 0, link, block = 0, punch = 0 } = p;
  const { wind, hand, follow } = strike;
  for (const limb of m.sides) {
    const { s, arm, fore, hand: wrist } = limb;
    if (id === "war" && s > 0) continue;
    const length = (fore.position.length() + wrist.position.length()) * root.scale.y;
    const firing = link === 2 ? s < 0 : s > 0;
    const box = closeCombat(m, p);
    const draw = firing && !p.kick ? (box ? strike.coil * (link === 1 ? 0.37 : 0.69) : wind) : 0;
    const cover = firing ? block : Math.max(block, (p.kick ? 0.95 : 0.83) * hand);
    const lead = s < 0;
    const stepRock = s * Math.sin(step - 0.24) * walk;
    const height = stance ? (lead ? stance.lead : stance.rear) : style.fist + (lead ? -0.071 : 0.084);
    const distance = stance ? (lead ? stance.probe : stance.post) : style.reach + (lead ? 0.086 : -0.113);
    const withdraw = pressure ? (lead ? pressure.retract : pressure.rear) : 0;
    const lift = pressure ? (lead ? pressure.raise : -0.66 * pressure.raise) : 0;
    const splay = pressure ? pressure.splay + (lead ? 0 : pressure.outside) : 0;
    const targetX = s * lerp((lead ? -0.064 : -0.089) + 0.19 * draw + splay, -0.124, cover);
    const targetY = lerp(height - 0.104 * draw - 0.062 * stepRock + lift, 0.179, cover);
    const retract = box && firing ? draw * (lead && id === "attack" ? 0.444 : 0.215) : 0.163 * draw;
    const targetZ = lerp(distance - retract - 0.073 * stepRock - withdraw, 0.586, cover);
    arm.getWorldPosition(goal);
    // Sweep the arm on the kicking side backward to counter the leg.
    // Keep the glove on the standing side by the cheek.
    const trail = firing && p.kick ? 0.858 * smooth(punch / 0.438) * (1 - smooth((punch - 0.54) / 0.422)) : 0;
    const flare = 0.131 * Math.sin(Math.PI * trail);
    offset.set(
      lerp(targetX, s * 0.52, trail) + s * flare,
      lerp(targetY, -0.54, trail),
      lerp(targetZ, -0.34, trail),
    );
    goal.addScaledVector(offset.applyQuaternion(root.quaternion), length);
    if (box && !firing) {
      // As the rib cage rolls under the chin the far shoulder moves
      // backward. Keep its fist in front of the jaw through that turn.
      m.bones.head.getWorldPosition(cheek);
      offset.set(s * 0.32, -0.113, 0.3).applyQuaternion(root.quaternion);
      goal.lerp(cheek.addScaledVector(offset, length), 0.87 * hand);
    }
    pole.set(s * (style.elbow + 0.24 * draw), -1 + 0.73 * trail, -0.3 + 0.087 * follow - 0.78 * trail);
    const keep = id === "beast" && s > 0 && !p.smash ? 1 - smooth((p.wind || 0) / 0.244) : 1;
    reachArc(root, limb, goal, pole.applyQuaternion(root.quaternion), weight * keep, frames, {
      clearance: 0.24 - 0.79 * trail,
      roll: 0.48 - 0.23 * cover + (pressure?.rotate || 0) * (1 - cover),
      tilt: -0.03,
      soft: 0.12,
    });
  }
}

// Block is effective on the input tick; the visible guard arrives over
// the next few ticks. Solve a second arc for the punch on top of it so
// an interrupted combo and a manually raised guard share the same pose.
export function clashPose(m, p, pressure) {
  const { root, id } = m,
    { block = 0, punch = 0, contact, kick, link, run = 0, hit = 0 } = p;
  const attack = smooth(punch / 0.246) * (1 - smooth((punch - 0.62) / 0.354));
  const stance = guards[id];
  let swingWeight = run * (stance?.swing ?? 0.84);
  if (link !== undefined && stance && p.focus && p.walk) {
    // Pump the elbows in open running. Post the guard as the gap
    // closes, before the opponent is inside punching distance.
    const gap = Math.hypot(p.focus.x - root.position.x, p.focus.z - root.position.z) / (root.scale.y * 1.8);
    const room = smooth((gap - 0.54) / 0.44) * (p.balance?.pump ?? run);
    const travel = smooth((gap - 1.02) / 0.54) * smooth((p.walk - 0.22) / 0.76);
    swingWeight = lerp(swingWeight, 1, Math.max(room * run, travel) * forwardGait(id, p));
  }
  const ready = link === undefined ? 0 : freeToFight(p) * (1 - swingWeight * (1 - attack)) * (1 - 0.39 * hit);
  const weight = Math.max(block, ready);
  const strike = combination(punch, phase);
  const fighter = closeCombat(m, p);
  if (fighter) delivery(punch, strike);
  if (weight && styles[id]) guard(m, p, weight, (p.blockFrames ??= {}), strike, pressure);
  else p.blockFrames = null;
  const { wind, follow } = strike;
  const w = fighter && link !== 3 ? strike.release : strike.hand;
  const side = m.sides[link === 2 ? 0 : 1];
  if (!w || !contact || (!kick && id === "war" && side.s === 1)) {
    p.strikeFrames = null;
    return;
  }
  // A leading straight, a return cross and a looping hook have
  // distinct paths to the same contact instead of changing damage time.
  const hook = link === 3;
  const swing = hook ? 0.42 : link === 2 ? 0.2 : 0.08;
  const forward = kick ? 0.212 : 0.106;
  if (fighter) {
    const { arc, thrust } = strike;
    const sweep = hook ? 1 : link === 2 ? 0.49 : 0.083;
    const radius = id === "armored" ? 0.85 : 1;
    offset.set(
      side.s * radius * sweep * arc,
      (hook ? 0.031 : -0.043) * wind - (hook ? 0.027 : 0.049) * follow,
      hook ? -0.15 * wind - 0.063 * follow : thrust,
    );
  } else {
    offset.set(
      side.s * (swing * wind - (hook ? 0.265 : 0.055) * follow),
      kick ? 0.32 * wind + 0.19 * follow : (hook ? 0.17 : -0.077) * wind - 0.082 * follow,
      -forward * wind + (kick ? -0.122 : hook ? 0.081 : 0.029) * follow,
    );
  }
  offset.applyQuaternion(root.quaternion);
  goal.copy(contact).addScaledVector(offset, root.scale.y);
  // Against a low opponent the ankle must still clear the ground.
  // Chamber the heel on the way back instead of dragging the toes.
  if (kick) goal.y = Math.max(goal.y, (side.foot.userData.ref.y + 0.046) * root.scale.y);
  if (id === "jaw") goal.y -= 0.42;
  // The hand crosses the shoulder on a hook. The target is kept in
  // front, so a pole in the coronal plane cannot align with that line.
  // Let the elbow lead the hand out of the chamber, then let the
  // radius turn over the ulna just before the knuckles make contact.
  const box = stance && !kick;
  const rise = fighter ? (id === "attack" ? 0.88 : 0.66) : 0.24;
  const lift = box ? strike.flare * (hook ? rise : link === 2 ? 0.49 : 0.12) : 0;
  const roll = box ? strike.pronate * stance.turn * (hook ? 0.23 : link === 2 ? 0.51 : 0.79) : 0;
  const outside = fighter && !hook ? (id === "armored" ? 0.6 : 0.39) + 0.69 * lift : 0.57 + lift;
  pole.set(side.s * (kick ? 0.65 : hook ? 1 : outside), (kick ? 0.96 : hook ? -0.27 : -0.9) + lift, 0);
  reachArc(root, side, goal, pole.applyQuaternion(root.quaternion), w, (p.strikeFrames ??= {}), {
    leg: kick,
    clearance: id === "beast" && !kick ? 0.195 : hook && !kick ? 0.307 : 0.24,
    roll: (kick ? 0 : hook ? 0.41 : 0.19) - roll,
    tilt: kick ? 0.22 : 0.02,
    soft: id === "jaw" ? 0.383 : fighter && !hook ? 0.063 : 0.11,
  });
}
