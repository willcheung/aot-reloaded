import { cast } from "../characters/blueprints.mjs";

// The render skin is fitted in atlas pixels. IK works in the rig's
// 1.8 metre rest frame, before the character scale and world transform.
export const bootHinge = { forward: 44, lift: 10 };
const { top, bottom, joints } = cast.rider;
const scale = 1.8 / (bottom - top);
const back = bootHinge.forward * scale,
  down = (bottom - joints[10] - bootHinge.lift) * scale,
  tread = bootHinge.lift * scale,
  front = 35 * scale;

export const soleLength = back + front;

// Move the ankle forward as the heel rises. The toe stays in the same
// spot while pressure transfers from the heel to the front sole.
export function rollOverToe(boot, flex, contact) {
  const a = boot.pitch;
  if (!contact || a <= 0) return;
  const toe = a - flex;
  const rise = down * Math.sin(a) + tread * Math.sin(toe);
  const roll = back * (1 - Math.cos(a)) + front * (1 - Math.cos(toe));
  boot.z += contact * (rise + roll);
  const support = down * Math.cos(a) + back * Math.sin(a) + tread * Math.cos(toe) + front * Math.sin(toe);
  boot.y = Math.max(boot.y - front * (Math.sin(a) - Math.sin(toe)), support);
}

// Points slightly inside the tread to allow a millimetre of compression.
const y = 0.001 - down - tread;
export const sole = [
  [-0.032, y, -0.026],
  [0.032, y, -0.026],
  [-0.023, y, -0.038],
  [0.023, y, -0.038],
  [0, y, -0.042],
  [-0.047, y, 0.065],
  [0.047, y, 0.065],
  [-0.041, y, 0.091],
  [0.041, y, 0.091],
  [-0.036, y, 0.113],
  [0.036, y, 0.113],
  [0, y, soleLength],
  [0, y + 0.006, 0.137],
];
export function solePoint(point, [x, h, z], bend) {
  if (!bend || z <= back) return point.set(x, h, z);
  return point.set(
    x,
    -down + (h + down) * Math.cos(bend) + (z - back) * Math.sin(bend),
    back + (z - back) * Math.cos(bend) - (h + down) * Math.sin(bend),
  );
}
