// Free fall is an active shape. Reach down the incoming tangent, roll
// the pelvis over the extended knee, pull the heels up in sequence,
// then spread the arms to bleed rotation before the landing.
import { motionTrack } from "./tracks.mjs";
import { armPose, joint, legs } from "./articulation.mjs";
import { clamp, lerp, smooth } from "../shared.mjs";
const high = motionTrack({
  pitch: [
    [0, 0.92],
    [0.145, 1.19],
    [0.35, 0.42],
    [0.534, -0.26],
    [0.742, 0.34],
    [0.941, 1.41],
    [1.24, 0.06],
    [1.51, -0.1],
  ],
  roll: [
    [0, -0.21],
    [0.198, -0.63],
    [0.418, 0.82],
    [0.59, 0.47],
    [0.767, -0.83],
    [1.018, 0.61],
    [1.34, -0.17],
    [1.51, 0.17],
  ],
  arch: [
    [0, -0.22],
    [0.186, -0.07],
    [0.33, 0.49],
    [0.571, 0.28],
    [0.811, -0.34],
    [1.073, 0.19],
    [1.28, 0.46],
    [1.51, 0.23],
  ],
  // Fold the leading leg first. The ankle points when it clears the belt.
  knee: [
    [0, 0.68],
    [0.242, 1.36],
    [0.421, 2.02],
    [0.636, 0.72],
    [0.832, 0.23],
    [1.065, 1.47],
    [1.332, 1.61],
    [1.51, 1.07],
  ],
  heel: [
    [0, 0.58],
    [0.163, 1.17],
    [0.419, 2.21],
    [0.567, 1.91],
    [0.845, 0.59],
    [1.143, 1.19],
    [1.31, 1.9],
    [1.51, 1.28],
  ],
  trail: [
    [0, 0.32],
    [0.206, -0.24],
    [0.43, 0.69],
    [0.541, 1.33],
    [0.798, -0.18],
    [1.016, 0.51],
    [1.396, -0.26],
    [1.51, 0.13],
  ],
  boot: [
    [0, 0.57],
    [0.219, 0.41],
    [0.366, 1.62],
    [0.55, 1.8],
    [0.76, 0.86],
    [0.977, 0.31],
    [1.26, 1.39],
    [1.51, 0.68],
  ],
  point: [
    [0, 0.22],
    [0.2, 0.63],
    [0.457, 0.11],
    [0.573, 0.54],
    [0.873, 0.26],
    [1.217, 0.69],
    [1.51, 0.36],
  ],
  // One sword comes up and across while the other sits behind the hip.
  reach: [
    [0, -0.32],
    [0.231, -0.83],
    [0.456, 0.54],
    [0.674, 2.39],
    [0.891, 0.1],
    [1.13, -1.03],
    [1.51, -0.31],
  ],
  turn: [
    [0, 1.09],
    [0.207, 1.54],
    [0.459, 0.68],
    [0.735, 0.39],
    [0.963, 0.87],
    [1.226, 0.84],
    [1.51, 1.28],
  ],
  fan: [
    [0, 1.47],
    [0.187, 1.83],
    [0.373, 0.64],
    [0.515, 1.39],
    [0.74, 0.54],
    [1.029, 1.22],
    [1.357, 0.63],
    [1.51, 1.46],
  ],
  free: [
    [0, 1.36],
    [0.164, 1.94],
    [0.363, 2.18],
    [0.612, -0.21],
    [0.778, -0.91],
    [0.96, 0.82],
    [1.203, 2.07],
    [1.51, 0.71],
  ],
});
const sample = {};
// A successful cut often removes most of the horizontal speed while
// leaving a long fall. Airflow then comes up under the boots. Keep the
// belt nearer vertical and open the limbs to check the descent.
function downflow(f) {
  const wind = f.wind[1];
  return (
    smooth((-wind.y - 5) / 12) * smooth((f.descentAge - 0.23) / 0.31) * smooth((f.clearance - 0.08) / 0.57)
  );
}
export function fallWeight(f, ready) {
  if (!f) return 0;
  const along = smooth(f.stretch / 0.72) * smooth((Math.hypot(f.wind[1].x, f.wind[1].z) - 7) / 16);
  const speed = lerp(along, 1, 0.86 * downflow(f));
  return (
    speed * (1 - (f.travel?.weight || 0)) * (1 - smooth(f.dive / 0.4)) * (1 - smooth(ready / 0.74)) * 0.98
  );
}
export function fallArc(m, f, side, age, w) {
  if (w < 0.001) return;
  const { hips, spine, chest, neck, head } = m.bones;
  // A very tall fall keeps moving after the first controlled spread.
  // Never replay the initial catch or freeze at a terminal key.
  const t = age + 0.026;
  const arc = t < 1.51 ? t : 1.08 + 0.43 * Math.cos((t - 1.51) * 3.57);
  const { roll, arch, knee, heel, trail, boot, point, reach, turn, fan, free } = high(arc, sample);
  const steep = downflow(f) * smooth((22 - Math.hypot(f.wind[1].x, f.wind[1].z)) / 13);
  const pitch = lerp(sample.pitch, 0.12, 0.48 * steep);
  const lean = side * roll * (1 - 0.22 * steep) - 0.19 * f.counter;
  const twist = side * (-0.41 - 0.25 * roll) + 0.23 * f.bank;
  joint(hips, w, pitch, twist, lean);
  joint(spine, w, 0.61 * arch, -0.5 * twist, -0.42 * lean);
  joint(chest, w, 0.39 * arch, -0.47 * twist + 0.17 * side * arch, -0.21 * lean);
  joint(neck, w, -0.23 * pitch + 0.11 * arch - 0.06, 0.17 * side, -0.16 * lean);
  joint(head, w, 0.167 - 0.14 * pitch - 0.25 * arch, -0.19 * side, -0.16 * lean);
  for (const limb of m.sides) {
    const lead = limb.s === side;
    const lift = lead ? knee : trail;
    legs(
      limb,
      w,
      lift,
      lead ? heel : boot,
      0.17 + 0.093 * Math.abs(lift) + 0.095 * Math.abs(roll),
      lead ? point : 0.72 - 0.56 * point,
      lead ? -0.21 : -0.12,
    );
    const high = lead ? reach : free;
    const turnOver = smooth((high - 0.62) / 1.27);
    const open = lead ? turn : fan;
    const bend = clamp(0.24 + 0.49 * arch + 0.34 * (1 - point) + 0.21 * (1.3 - open), 0.21, 1.23);
    // The entering blade stands up alongside the shoulder. Leave the
    // opposite arm trailing as a counterweight, then exchange places
    // before the free wrist can meet the outside of the cartridge.
    const catchTime = lead ? 0.419 : 0.736;
    const hold = 1 - smooth(Math.abs(arc - catchTime) / (lead ? 0.215 : 0.273));
    armPose(
      limb,
      w,
      lerp(high, lead ? 0.64 : 0.4, hold),
      lerp(open, 0.61, hold),
      lerp(bend, lead ? 1.82 : 1.72, hold),
      lerp(0.15 - 0.21 * arch, 0.09, hold),
      lerp(0.09 - 0.47 * turnOver, -0.26, hold),
      lerp(lerp(1.37, 0.61, turnOver), 0.81, hold),
      lerp(0.12 - 0.21 * arch + 0.21 * turnOver, -0.07, hold),
      0.14 - 0.22 * turnOver - 0.25 * hold,
    );
  }
}
