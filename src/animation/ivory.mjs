import { poseArm } from "./anatomy.mjs";
import { Matrix4, Quaternion, Ray } from "three";
import { V, smooth, tau, random, rad, clamp } from "../shared.mjs";

// The thumb and index side of the left hand face the lower end of the
// diagonal. The hand, the rigid prop and the finger arcs use one frame.
export const socket = { x: -0.525, y: 1.557, z: 0.06, slant: -1.006 };
const oblique = new Quaternion().setFromAxisAngle(new V(1, 0, 0), socket.slant);
export function gripCenter(m, dest) {
  return dest.set(socket.x, -socket.y, socket.z).multiplyScalar(m.profile.hand * m.scale);
}
// Sculpt in the socket frame, in hand units. Mesh coordinates use +Y down.
const cs = Math.cos(socket.slant),
  sn = Math.sin(socket.slant);
function around(x, pad, row) {
  return [socket.x + x, socket.y + cs * pad - sn * row, socket.z + sn * pad + cs * row];
}
export function palmSurface(x, y, z) {
  const pad = cs * (y - socket.y) + sn * (z - socket.z);
  const floor = socket.x + 0.348 * Math.exp(-5 * pad * pad) - 0.46 * pad * pad;
  return 0.5 * (x + floor + Math.hypot(x - floor, 0.04));
}
// A rounded finger pad flattens against the ribbed surface. Apply only
// to inward-facing skin in the closed pose. Opening the joints moves
// those same vertices with the hand, with no per-frame rescaling.
export function seatPad(p) {
  const pad = cs * (p.y - socket.y) + sn * (p.z - socket.z);
  const x = p.x - socket.x;
  const r = Math.hypot(x, pad);
  // In hand units the ridges reach .325. Blend the edge so a flattened
  // pad meets the round finger without a crease.
  const floor = 0.329,
    softness = 0.047;
  if (r >= floor + softness || !r) return;
  const d = Math.max(0, softness - Math.abs(r - floor));
  const push = (Math.max(0, floor - r) + (d * d) / (4 * softness)) / r;
  p.x += push * x;
  p.y += push * cs * pad;
  p.z += push * sn * pad;
}
// Curl from the outside knuckles across the rear, leaving the index
// lowest. The knuckle, first bend, last bend and tip occupy alternating
// samples of the same spline the skeleton uses when opening.
const arcs = [
  [
    [0.602, 0.109],
    [0.414, 0.424],
    [0.191, 0.511],
    [-0.088, 0.513],
    [-0.215, 0.461],
    [-0.314, 0.401],
  ],
  [
    [0.614, 0.323],
    [0.153, 0.528],
    [-0.197, 0.486],
    [-0.392, 0.355],
    [-0.483, 0.195],
    [-0.49, -0.034],
  ],
  [
    [0.602, 0.417],
    [0.099, 0.565],
    [-0.263, 0.447],
    [-0.424, 0.297],
    [-0.496, 0.003],
    [-0.423, -0.245],
  ],
  [
    [0.591, 0.493],
    [0.162, 0.521],
    [-0.244, 0.442],
    [-0.414, 0.249],
    [-0.475, -0.023],
    [-0.349, -0.342],
  ],
];
export const gripDigits = arcs.map((arc, i) => {
  const row = [0.755, 0.245, -0.263, -0.739][i];
  const z = socket.z + row;
  const knuckle = [1.748, 1.724, 1.464, 1.241][i];
  const ridge = [0.218, 0.414, 0.366, 0.32][i];
  return [
    [0.195, 0.423, z * 0.63],
    [0.261, knuckle * 0.796, z * 0.975],
    [ridge, knuckle, z],
    ...arc.map(([x, pad]) => around(x, pad, row)),
  ];
});

// On the front the thumb leaves the wrist on the radial side. It
// opposes the curled fingertips, crossing the near side diagonally.
gripDigits.push([
  [-0.09, 0.135, 0.248],
  [-0.319, 0.488, 0.389],
  [-0.591, 0.906, 0.519],
  [-0.615, 1.29, 0.566],
  [-0.764, 1.677, 0.685],
  [-0.962, 1.963, 0.658],
  [-1.126, 2.292, 0.521],
]);

// The sculpt starts in a closed grip. Derive three local hinge
// rotations per digit from the same points that define the skin.
// Each segment inherits the rotation of the preceding joint.
export const openingGrip = gripDigits.map((curve, i) => {
  const thumb = i === 4;
  const row = 1.5 - i;
  const marks = thumb ? [1, 3, 5, 6] : [2, 4, 6, 8];
  const direction = thumb
    ? [
        [-0.49, -0.48, 0.74],
        [-0.34, -0.83, 0.48],
        [-0.12, -1, 0.16],
      ]
    : [
        [-0.09, -1, row * 0.14],
        [-0.37, -1, row * 0.106],
        [-0.74, -1, row * 0.062],
      ];
  if (i === 2 || i === 3) {
    const fold = i === 2 ? 0.014 : 0.045;
    direction.forEach(([x, y, z], n) => {
      const a = fold * (1 + n * 0.38);
      direction[n] = [x * Math.cos(a) + y * Math.sin(a), y * Math.cos(a) - x * Math.sin(a), z];
    });
  }
  const parent = new Quaternion();
  const joints = marks.slice(0, 3).map((index, k) => {
    const [x, y, z] = curve[index];
    const [a, b, c] = curve[marks[k + 1]];
    const from = new V(a - x, y - b, c - z).normalize();
    const to = new V(...direction[k]).normalize().applyQuaternion(parent.clone().invert());
    const open = new Quaternion().setFromUnitVectors(from, to);
    parent.multiply(open);
    return { point: curve[index], at: index / (curve.length - 1), open };
  });
  return joints;
});

// The long handle sits behind the shoulder, clear of the shoulder blade.
// Align one transverse ridge with the floor and bank the hand around it.
const lean = 0.429,
  pitch = 0.322;
const outside = new V(Math.cos(lean), Math.sin(lean), 0);
const downShaft = new V(Math.sin(lean) * Math.cos(pitch), -Math.cos(lean) * Math.cos(pitch), Math.sin(pitch));
const rear = new V().crossVectors(outside, downShaft);
const channel = new Quaternion().setFromAxisAngle(new V(0, 0, 1), 1.045).multiply(oblique);
export const restHand = new Quaternion()
  .setFromRotationMatrix(new Matrix4().makeBasis(rear, outside, downShaft))
  .multiply(channel);
export const ivoryTurn = channel.clone().invert();
// The pose and the mesh share the very same crest. Find the lowest
// tooth after the two fixed turns, including the asymmetric outer ridge.
export const crestZ = 0.836;
function makeCrest() {
  const rows = [],
    rng = random(4409);
  for (const [count, radius, girth] of [
    [20, 0.077, 0.0134],
    [13, 0.049, 0.0137],
    [6, 0.024, 0.014],
    [1, 0, 0.013],
  ]) {
    for (let j = 0; j < count; j++) {
      const t = (tau * j) / count;
      rows.push({
        x: radius * Math.sin(t),
        d: radius * Math.cos(t),
        t,
        j,
        girth,
        fluted: count === 20,
        tips: [-1, 1].map((sign) => ({ sign, height: 0.051 + rng() * 0.016 })),
      });
    }
  }
  return rows;
}
export const crest = makeCrest();
export const plantHeight = Math.max(
  ...crest.map(
    ({ x, d, tips }) =>
      -new V(x, -0.166 - tips[0].height, crestZ + d).applyQuaternion(ivoryTurn).applyQuaternion(restHand).y,
  ),
);
export function restCenter(dest) {
  return dest.set(0.278, plantHeight, -0.126);
}

// The prop is rigidly attached. Animate the elbow plane through the
// arc, not the direction of the prop from a guessed wrist position.
// This also gives a unique roll when the arm points along the handle.
function key(direction, flex, bend, roll, tilt) {
  const up = new V(...direction).normalize().negate();
  const side = up
    .clone()
    .cross(new V(...flex))
    .normalize();
  const inner = side.clone().cross(up);
  const q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(side, up, inner));
  return { q, bend: bend * rad, roll: roll * rad, tilt: tilt * rad };
}
const carry = key([0.007, -0.99, 0.16], [-0.505, 0.134, 0.852], 46, 79, -5);
// In a duel the heavy end rests above and behind the shoulder. The
// pointed end stays out ahead of both knees, even on a low kick.
const guard = key([0.601, 0.783, 0.168], [-0.535, 0.547, -0.644], 108, 51, -14);
const lift = key([0.68, 0.71, 0.115], [0.586, -0.641, 0.496], 24, 75, -8);
const cast = key([0.393, -0.807, 0.449], [-0.753, -0.559, -0.346], 17, 60, 5);
const wheel = key([0.45, -0.33, 0.806], [-0.882, -0.283, 0.377], 23, 65, -2);
const frame = new Quaternion(),
  sway = new Quaternion();
const side = new V(1, 0, 0),
  forward = new V(0, 0, 1);
const teeth = crest.flatMap(({ x, d, tips }) =>
  tips.map(({ sign, height }) => new V(x, sign * (0.166 + height), crestZ + d).applyQuaternion(ivoryTurn)),
);
const socketAt = new V(),
  vertical = new V(),
  shoulder = new V(),
  contact = new V(),
  normal = new V();

// Find the lowest actual tooth in the palm's frame. Let the entire arm
// yield around the shoulder on pavement contact. The shaft, all three
// phalanges and the palm stay in their shared socket the whole time.
function checkSwing(m) {
  const { arm, hand } = m.sides[1];
  hand.getWorldQuaternion(frame);
  vertical.set(0, 1, 0).applyQuaternion(sway.copy(frame).invert());
  const tip = teeth.reduce((low, v) => (v.dot(vertical) < low.dot(vertical) ? v : low));
  hand.localToWorld(gripCenter(m, socketAt).add(tip));
  const depth = m.root.position.y - socketAt.y;
  const span = m.root.scale.y;
  if (depth <= -0.012 * span) return;
  arm.getWorldPosition(shoulder);
  contact.subVectors(socketAt, shoulder);
  normal.set(-contact.z, 0, contact.x);
  const radius = contact.length();
  if (normal.lengthSq() < 1e-8 || radius < 1e-6) return;
  const lift = depth >= 0.012 * span ? depth : (depth + 0.012 * span) ** 2 / (0.048 * span);
  const angle = Math.asin(Math.min(1, (contact.y + lift) / radius)) - Math.asin(contact.y / radius);
  arm.parent.getWorldQuaternion(frame);
  normal.normalize().applyQuaternion(frame.invert());
  arm.quaternion.premultiply(sway.setFromAxisAngle(normal, angle));
}

// Measure from the cone tip through the grip. The simulation rig runs
// without a costume, so reconstruct the same rigid transform here.
const point = new V(0, 0, -1.103 - 0.109 / 2).applyQuaternion(ivoryTurn);
const shaftLength = point.length() + crestZ;
const handle = new Ray(),
  kneeAt = new V();
function clearStride(m) {
  const { arm, hand } = m.sides[1];
  const scale = m.root.scale.y;
  hand.localToWorld(gripCenter(m, handle.origin).add(point));
  hand.getWorldQuaternion(frame);
  handle.direction.copy(point).negate().normalize().applyQuaternion(frame);
  arm.getWorldPosition(shoulder);
  let yieldAngle = 0;
  for (const { thigh, shin, foot } of m.sides) {
    shin.getWorldPosition(kneeAt);
    for (let i = 0; i < 2; i++) {
      (i ? foot : thigh).getWorldPosition(socketAt);
      const radius = m.scale * (i ? m.profile.leg[5] : 0.91 * m.profile.leg[1]);
      const distance = Math.sqrt(handle.distanceSqToSegment(kneeAt, socketAt, contact)) / scale;
      if (contact.distanceToSquared(handle.origin) > (shaftLength * scale) ** 2) continue;
      // Use the same thigh and calf radii as contactHull. Tip the
      // entire arm forward as the shaft approaches a moving knee.
      // Ease into contact so rolling off never snaps the wrist.
      const margin = radius + 0.037 - distance;
      const reach = (shoulder.y - contact.y) / scale;
      if (margin > 0 && reach > 0.25)
        yieldAngle = Math.max(yieldAngle, (margin * margin) / ((margin + 0.023) * reach));
    }
  }
  if (!yieldAngle) return;
  arm.parent.getWorldQuaternion(frame);
  normal.copy(side).applyQuaternion(m.root.quaternion).applyQuaternion(frame.invert());
  arm.quaternion.premultiply(sway.setFromAxisAngle(normal, -Math.min(0.1, yieldAngle)));
}

// At clinch distance the end of the hammer is farther from its grip
// than the rival is from our shoulder. Strike with the haft instead.
// Match the plane through the shoulder and shaft to the contact line
// while keeping the socket and each finger in their original frames.
const basis = new Matrix4(),
  across = new V(),
  radial = new V(),
  shaft = new V();
const local = new Quaternion(),
  handFrame = new Quaternion(),
  up = new V(0, 1, 0);
const staff = { q: new Quaternion(), bend: 0, roll: 0, tilt: 0 };
function shaftBasis(point, axis, out) {
  radial.copy(point).addScaledVector(axis, -point.dot(axis));
  const radius = radial.length();
  radial.normalize();
  across.crossVectors(radial, axis);
  out.setFromRotationMatrix(basis.makeBasis(across, radial, axis));
  return radius;
}
function checkRadius(m, k) {
  const { fore, hand } = m.sides[1];
  staff.bend = (132 - 94 * k) * rad;
  staff.roll = (74 - 15 * k * k) * rad;
  staff.tilt = (19 - 47 * k) * rad;
  handFrame.setFromAxisAngle(up, staff.roll).multiply(sway.setFromAxisAngle(side, staff.tilt));
  shaft.copy(forward).applyQuaternion(ivoryTurn).applyQuaternion(handFrame);
  gripCenter(m, socketAt).applyQuaternion(handFrame);
  socketAt.y -= hand.position.length() + fore.position.length() * Math.cos(staff.bend);
  socketAt.z -= fore.position.length() * Math.sin(staff.bend);
  return shaftBasis(socketAt, shaft, local);
}
function haftStrike(m, p, high, knee, peer) {
  const { arm } = m.sides[1],
    { root } = m;
  const hook = p.link === 3;
  arm.getWorldPosition(shoulder);
  contact
    .subVectors(p.contact, shoulder)
    .applyQuaternion(sway.copy(root.quaternion).invert())
    .divideScalar(root.scale.y);
  // Keep the approach in front of the chest, especially if a high
  // target steps inside the horizontal grip while it is still rising.
  // Aim at the near surface of a broad chest or knee. The grip can
  // sit well inside a large opponent if we align it with their joint.
  const inset = hook ? 0.04 * high + 0.115 * knee + 0.034 * peer : 0.085 * high + 0.14 * knee + 0.013 * peer;
  contact.z = Math.max(hook ? 0.181 : 0.232, contact.z - inset);
  if (!hook) contact.y = Math.min(contact.y, 0.47 * contact.z);
  contact.x = clamp(contact.x, -0.235, 0.328);
  // A low cross-check starts the combination, a rising near-vertical
  // blow finishes it. The shaft follows through to the opposite side.
  const through = smooth((p.punch - 0.41) / 0.23);
  // Keep the hook upright between long arms. On a knee check, cant
  // the head outside the hanging forearm and draw the heel back past
  // the other shin on the return.
  const angle = hook
    ? 1.32 - 0.2 * knee + 0.52 * through * (1 - high - knee)
    : 0.443 - 0.117 * through - 0.15 * high;
  const rake = hook
    ? 0.085 * high - 0.1 * knee + 0.056 * peer
    : (0.12 + 0.37 * through) * knee - 0.28 * high + 0.11 * peer;
  shaft.set(Math.cos(angle), Math.sin(angle), 0.042 + rake).normalize();
  const radius = shaftBasis(contact, shaft, staff.q);
  // Opening the elbow and wrist together grows the shoulder-to-haft
  // distance monotonically, from the folded check to full extension.
  let lo = 0,
    hi = 1,
    near = checkRadius(m, lo),
    far = checkRadius(m, hi);
  for (let i = 0; i < 4; i++) {
    const k = lo + (hi - lo) * clamp((radius - near) / (far - near), 0, 1);
    const span = checkRadius(m, k);
    if (Math.abs(span - radius) < 1e-5 || k === lo || k === hi) break;
    if (span < radius) {
      lo = k;
      near = span;
    } else {
      hi = k;
      far = span;
    }
  }
  staff.q.multiply(local.invert());
  return staff;
}

// A cross passes in front of the wielder's leading knee on approach
// and behind the rival's shin on the way back. Use committed reach so
// the elbow doesn't chase a recoiling opponent during recovery.
function crossTuck(reach, guardHeight, peer, punch, step) {
  const extension = (0.35 - 0.14 * peer) * smooth((reach - 0.55) / 0.28);
  const room = smooth((reach - 0.53) / 0.12);
  const close = 1 - smooth((reach - 0.48) / 0.08);
  const lead = smooth(step / 0.58) * (1 - room) * (1 - smooth((punch - 0.2) / 0.22));
  const retract = smooth((punch - 0.46) / 0.32) * smooth((guardHeight - 1.31) / 0.13) * room;
  return 1 - extension + peer * (0.19 * retract - 0.32 * lead - 0.03 * close);
}

export function carryIvory(m, p, t) {
  const { wind = 0, smash = 0, walk = 0, phase = 0, hit = 0, punch = 0, block = 0 } = p;
  const duel = p.link !== undefined;
  const restPose = duel ? guard : carry;
  const ready = duel ? guard : wheel;
  // Read the rival's eye line in rig units. A tall opponent's guard
  // reaches over the shoulder. On a giant we are checking a knee.
  const { position, scale } = m.root;
  const height = duel && p.focus && !p.kick ? (p.focus.y - position.y) / scale.y : 0;
  const knee = smooth((height - 2.1) / 0.68);
  // A long arm still sweeps over our staff when the head drops,
  // for example while scooping a rock. Only the guard needs that
  // reach. A knee strike and the gaze keep the live target height.
  const guardHeight = duel && !p.kick ? (p.guardHeight || 0) / scale.y : 0;
  const high = smooth((Math.max(height, guardHeight) - 1.45) / 0.26) - knee;
  // Upright opponents of similar scale can step into the low end
  // of a check. A crawling opponent leaves this lane to a kick.
  const peer = guardHeight ? 1 - high - knee : 0;
  // Clear the shoulder on the way in and out, before the shaft turns
  // across the body. Sweeping it straight through can hit the ribs.
  const hook = p.link === 3 ? peer : 0;
  const chamber =
    p.link === 2 || p.kick
      ? 0
      : smooth(punch / (0.246 - 0.067 * hook)) * (1 - smooth((punch - 0.69) / 0.307));
  // Give the longer rotation into an upright hook more of the approach.
  const start = 0.089 - 0.079 * hook;
  const quick =
    chamber *
    (duel
      ? smooth((punch - start) / (0.324 + 0.096 * hook)) * (1 - smooth((punch - 0.457) / 0.412))
      : smooth((punch - 0.157) / 0.255) * (1 - smooth((punch - 0.457) / 0.344)));
  const strike = quick && p.contact ? haftStrike(m, p, high, knee, peer) : wheel;
  const peak = smash > 0 ? 1 : smooth(wind);
  const sweep = smooth(smash / 0.415);
  const drop = smooth((smash - 0.44) / 0.56);
  const rest = (1 - peak + peak * drop) * (1 - chamber);
  const step = walk * Math.sin(phase - 0.35);
  const load = rest * (block * 0.18 + (duel ? 0.1 : 0.127) * hit);
  const raise = peak * (1 - sweep) + load;
  const drive = peak * sweep * (1 - drop);
  const blend = (field) =>
    restPose[field] * (rest - load) +
    lift[field] * raise +
    cast[field] * drive +
    ready[field] * (chamber - quick) +
    strike[field] * quick;
  frame
    .slerpQuaternions(restPose.q, lift.q, peak + load)
    .slerp(cast.q, sweep)
    .slerp(restPose.q, drop)
    .slerp(ready.q, chamber)
    .slerp(strike.q, quick);
  frame.premultiply(sway.setFromAxisAngle(side, rest * (step * 0.089 + 0.017 * Math.sin(t * 1.83))));
  // Let the heavy end swing away from the loaded knee. A nape guard
  // lowers the hips farther than an ordinary step, so carry the head
  // wider through the initial catch and let it settle after the sweep.
  const brace = p.brace;
  const clearance = duel
    ? 0
    : 0.174 * walk * (p.run || 0) +
      (brace ? 0.159 * p.tuck + 0.118 * brace.catch + 0.077 * brace.turn - 0.084 * brace.push : 0);
  frame.premultiply(sway.setFromAxisAngle(forward, rest * (0.047 * walk - 0.018 * step + clearance)));
  let unroll = 0,
    fold = 0;
  if (duel) {
    // Tip the far end up before crossing the crown, then release the
    // elbow. During the off-hand jab give its fingers a clear lane.
    const clearHead = 4 * peak * (1 - peak);
    const jab = p.link === 2 && !p.kick ? 0.5 - 0.5 * Math.cos(tau * punch) : 0;
    // Counter the turn of the chest as the free fist meets a guard.
    const braceJab = jab ? peer * smooth((punch - 0.38) / 0.235) * (1 - smooth((punch - 0.62) / 0.34)) : 0;
    frame.premultiply(sway.setFromAxisAngle(forward, -0.43 * clearHead + 0.14 * jab));
    frame.premultiply(sway.setFromAxisAngle(side, -0.07 * jab));
    // Open the guard before the point reaches the opponent. Roll the
    // forearm out with the shoulder so the long end stays outside
    // the rival even when the other hand punches.
    const range = p.focus ? Math.hypot(p.focus.x - position.x, p.focus.z - position.z) / scale.y : Infinity;
    const close = smooth((1.82 + 0.2 * high - range) / 0.58) * (1 - peak + peak * drop);
    const check = p.link === 2 || p.kick ? 0 : smooth(punch / 0.41) * (1 - smooth((punch - 0.46) / 0.54));
    const open = close * (1 - check);
    // Fold the elbow to bring the point through the gap between the
    // knees. A long reach or an upright hook needs less tuck. Return
    // the full arm to haftStrike before the contact marker.
    const arc = 4 * check * open;
    let dip = 0,
      rollIn = 0;
    if (arc && p.contact) {
      if (p.link === 3) dip = arc * (0.64 - 0.25 * knee + 0.01 * hook);
      else {
        const reach = Math.hypot(p.contact.x - position.x, p.contact.z - position.z) / scale.y;
        const chest = smooth(((p.contact.y - position.y) / scale.y - 0.98) / 0.1);
        dip = arc * crossTuck(reach, guardHeight, peer, punch, step);
        rollIn = 0.2 * chest * arc * peer * (1 - smooth((punch - 0.35) / 0.2));
      }
    }
    // A cancelled check still has to clear the knee. As the frozen
    // pose blends out, fold the elbow before returning to guard.
    const interrupted = p.release?.gesture;
    if (peer && interrupted?.punch && interrupted.link !== 2 && !interrupted.kick) {
      dip += peer * smooth(interrupted.punch / 0.36) * (1 - smooth(p.release.age / p.release.duration));
    }
    // A long forearm can reach around an open guard. Tuck the grip
    // inside that sweep, then open the elbow under it for the check.
    const inside = high * open;
    const extend = high * arc;
    fold = 0.3 * dip + 0.2 * inside - 0.44 * extend;
    unroll = 0.56 * open - 0.81 * inside;
    frame.premultiply(sway.setFromAxisAngle(side, 0.54 * dip + 0.2 * inside - 0.3 * extend));
    frame.premultiply(sway.setFromAxisAngle(forward, 0.5 * inside + rollIn));
    let turn = 0.82 * open - 1.12 * inside + 0.16 * knee * open * open;
    if (p.kick && p.link !== 2) {
      // Pull the heavy end back against the forward drive of the
      // same-side knee. The short end swings outside the rising shin.
      const balance = smooth(punch / 0.438) * (1 - smooth((punch - 0.54) / 0.422));
      turn += 0.74 * balance * (1 - open);
    }
    frame.premultiply(sway.setFromAxisAngle(up, turn + 0.158 * braceJab + 0.13 * hook * check));
    // At close range the advancing shoulder carries the point into a
    // long guard and then the leading thigh. Draw it back under the
    // returning hand and toward the space between the knees. The
    // inside guard releases this correction at the haft strike.
    const draw = 0.17 * inside * smooth((0.96 - range) / 0.16) * smooth(0.73 - step);
    frame.premultiply(sway.setFromAxisAngle(side, draw - 0.1 * extend + 0.117 * braceJab));
    if (draw) frame.premultiply(sway.setFromAxisAngle(forward, draw));
  }
  poseArm(
    m.root,
    m.sides[1],
    frame,
    blend("bend") + rest * (0.059 * step + 0.028 * walk) + fold,
    blend("roll") - unroll,
    blend("tilt") + 0.058 * step * rest,
  );
  if (peer && chamber) clearStride(m);
  if (smash > 0 || p.link !== undefined || p.pursuit || brace || walk) checkSwing(m);
}
