import { poseArm } from "./anatomy.mjs";
import { Matrix4, Quaternion } from "three";
import { V, smooth, tau, random, rad } from "../shared.mjs";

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
const lift = key([0.68, 0.71, 0.115], [0.586, -0.641, 0.496], 24, 75, -8);
const cast = key([0.393, -0.807, 0.449], [-0.753, -0.559, -0.346], 17, 60, 5);
const wheel = key([0.45, -0.33, 0.806], [-0.882, -0.283, 0.377], 23, 65, -2);
const frame = new Quaternion(),
  sway = new Quaternion();
const side = new V(1, 0, 0),
  forward = new V(0, 0, 1);

export function carryIvory(m, p, t) {
  const { wind = 0, smash = 0, walk = 0, phase = 0, hit = 0, punch = 0, block = 0 } = p;
  const quick = p.link === 2 || p.kick ? 0 : smooth(punch / 0.41) * (1 - smooth((punch - 0.46) / 0.51));
  const peak = smash > 0 ? 1 : smooth(wind);
  const sweep = smooth(smash / 0.415);
  const drop = smooth((smash - 0.44) / 0.56);
  const rest = (1 - peak + peak * drop) * (1 - quick);
  const step = walk * Math.sin(phase - 0.35);
  const load = rest * (block * 0.18 + 0.127 * hit);
  const raise = peak * (1 - sweep) + load;
  const drive = peak * sweep * (1 - drop);
  const blend = (field) =>
    carry[field] * (rest - load) + lift[field] * raise + cast[field] * drive + wheel[field] * quick;
  frame
    .slerpQuaternions(carry.q, lift.q, peak + load)
    .slerp(cast.q, sweep)
    .slerp(carry.q, drop)
    .slerp(wheel.q, quick);
  frame.premultiply(sway.setFromAxisAngle(side, rest * (step * 0.089 + 0.017 * Math.sin(t * 1.83))));
  frame.premultiply(sway.setFromAxisAngle(forward, rest * (0.047 * walk - 0.018 * step)));
  poseArm(
    m.root,
    m.sides[1],
    frame,
    blend("bend") + rest * (0.059 * step + 0.028 * walk),
    blend("roll"),
    blend("tilt") + 0.058 * step * rest,
  );
}
