// Hand space is measured in palm units from the wrist. +Y points
// down the fingers. The folds in the swept skin and the three pivots
// that unfold it use exactly the same landmarks, including at rest.
function shape(width, root, base, mid, last, pad) {
  const points = [root];
  for (const b of [base, mid, last, pad]) {
    const a = points.at(-1);
    points.push(
      a.map((v, i) => 0.5 * (v + b[i])),
      b,
    );
  }
  const angle = (a, b) => Math.atan2(a[0] - b[0], b[1] - a[1]);
  const a = angle(base, mid),
    b = angle(mid, last),
    c = angle(last, pad);
  // A fingertip pressed against the palm can turn past 180 degrees.
  // Measure local flexion on the short arc through the joint.
  const arc = (r) => Math.atan2(Math.sin(r), Math.cos(r));
  return { points, width, extend: [a, arc(b - a), arc(c - b)] };
}
const four = (fn) => Array.from({ length: 4 }, (_, j) => fn(j, 0.06 + (1.5 - j) * 0.527));
export const foldedDigits = four((j, z) => {
  // The middle knuckle stands proud. Shorten the outside pair and
  // turn their tips farther in to follow the palm's transverse arch.
  const taper = [-0.029, 0, -0.087, -0.21][j];
  const arch = z * z;
  return shape(
    [0.26, 0.268, 0.256, 0.233][j],
    [0.235, 0.709, z * 0.742],
    [0.508 - 0.059 * arch, 1.376 + taper * 0.65, z * 0.945],
    [0.123 - 0.052 * arch, 1.965 + taper, z * 0.979],
    [-0.524 + 0.052 * arch, 1.594 + taper * 0.66, z - 0.032],
    [-0.549 + 0.225 * arch, 1.049 + taper * 0.34, z - 0.079],
  );
});

// The free hand hangs in a loose curve. The little finger curls
// first. Leave the base of the thumb clear of the opening index.
const relaxed = four((j, z) => {
  const tip = [2.987, 3.104, 2.96, 2.641][j];
  return shape(
    [0.258, 0.261, 0.247, 0.222][j],
    [0.12, 0.71, z * 0.61],
    [0.358, 1.327 - j * 0.033, z * 0.951],
    [0.19, tip * 0.734, z * 1.05],
    [-0.197, tip * 0.92, z * 1.109],
    [-0.613 - 0.061 * j, tip, z * 1.152],
  );
});

const long = four((j, z) => {
  const tip = [4.69, 5.06, 4.84, 4.29][j];
  const bend = 3.25 - 0.079 * j;
  return shape(
    [0.271, 0.274, 0.259, 0.226][j],
    [0.161, 0.789, z * 0.73],
    [0.315, 1.298, z * 0.91],
    [0.166, bend, z * 1.171],
    [-0.063, bend + 0.62 * (tip - bend), z * 1.319],
    [-0.493, tip, z * 1.437],
  );
});

const pointing = four((j, z) =>
  j === 0
    ? shape(
        0.254,
        [0.155, 0.779, 0.57],
        [0.309, 1.297, 0.823],
        [0.248, 2.274, 0.937],
        [0.169, 2.857, 0.969],
        [0.102, 3.291, 0.994],
      )
    : foldedDigits[j],
);

export function pointsWithIndex(profile, s) {
  return profile.gait === "Prance" || (profile.gait === "Waddle" && s > 0);
}

export function fingerShapes(profile, id, s, tight) {
  if (tight) return foldedDigits;
  if (id === "beast") return long;
  if (pointsWithIndex(profile, s)) return pointing;
  return relaxed;
}
