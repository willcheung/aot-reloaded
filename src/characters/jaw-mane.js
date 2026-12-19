import { pi, smooth } from "../shared.mjs";

export function jawMane(lock, head, mandible, locks, rng) {
  // A single swept crest curves from the centre of the hairline over
  // both temples. The slimmer surface locks end at different depths.
  for (let j = 0; j < 45; j++) {
    const u = (j % 23) / 11 - 1,
      k = Math.abs(u),
      q = rng() - 0.5,
      x = u * 64,
      y = 124 - Math.pow(k, 0.77) * 19,
      z = 93 - k * k * 35;
    const thin = j >= 23;
    const wave = 11 * (1 - k) + Math.sin(u * 7) * 3.5;
    const w = thin ? 3 + rng() * 4.5 : 10 + 7 * rng();
    lock(
      [x * 0.93 + q * 4, y + q * 6, z - 2],
      [x * 1.22 + q * 9 + wave, 13 + k * 19, z + 49 - k * 18 + (thin ? 7 : 0)],
      [x * 1.69 + q * 13 - wave, -83 + k * k * 51 + q * 21 - (thin ? 23 : 0), -81],
      [x * 1.21 + q * 24, 78 + rng() * 65, -112 + q * 36],
      w,
      w * 0.87,
      head,
      thin ? 1.24 : 1.07,
      thin ? 1 : 2,
      locks?.crest,
    );
  }
  for (const side of [-1, 1]) {
    const tip = side < 0 ? locks?.hairLeft : locks?.hairRight;
    // The mane fans out at the cheek and narrows again below the ears.
    // Each band turns into a different arc, breaking up parallel rows.
    for (let j = 0; j < 34; j++) {
      const t = j / 33,
        k = rng() - 0.5,
        y = 81 + 143 * t;
      const cheek = Math.sin(t * pi);
      const flow = Math.sin(t * 18 + side * 0.87);
      const low = smooth((t - 0.54) / 0.46);
      lock(
        [side * (51 + 7 * k + 5 * cheek), y, 51 - 18 * t],
        [side * (78 + 22 * cheek - 8 * t + 7 * flow), y - 25 + 47 * low + k * 12, 73 - 19 * t],
        [side * (111 + 24 * k + 12 * flow - 17 * low), y - 51 + 88 * t + 16 * flow, -36 - 26 * t],
        [side * (89 + 45 * k + 10 * flow), y - 42 + 91 * t + k * 33 - 19 * flow, -89 + k * 62],
        9 + rng() * 8,
        11 + rng() * 8,
        head,
        1.06,
        1,
        tip,
      );
    }
    // Lighter strands curl outward and peel away from the darker roots.
    for (let j = 0; j < 31; j++) {
      const t = j / 30,
        k = rng() - 0.5,
        y = 70 + 148 * t;
      const arc = Math.sin(17 * t + side * 0.91);
      const up = smooth((0.85 - t) / 0.48);
      const fan = Math.sin(pi * t);
      lock(
        [side * (55 + 3 * k), y, 63 - 22 * t],
        [side * (88 + 19 * k + 14 * fan), y + 14 - 42 * up, 71 - 13 * t],
        [side * (103 + 32 * k + 19 * fan + 5 * arc), y + 38 - 92 * up - 21 * arc, 2],
        [side * (76 + 29 * fan + 36 * k - 8 * arc), y + 53 - 91 * up + 41 * k + 16 * arc, -43 - rng() * 62],
        2.4 + rng() * 4.7,
        4.3 + rng() * 3,
        head,
        1.24,
        0,
        tip,
      );
    }
    for (let j = 0; j < 17; j++) {
      const t = j / 16;
      lock(
        [side * (58 - 21 * t), 205 + 22 * rng(), 31 - t * 97],
        [side * (72 + rng() * 18), 231, 32 - 126 * t],
        [side * (85 + rng() * 21), 249, -16 - 133 * t],
        [side * (67 + 34 * rng()), 247 + rng() * 42, -74 - 67 * t],
        8 + rng() * 8,
        12,
        head,
        0.94,
        1,
        tip,
      );
    }
  }
  // Hinge below the ivory rim so the chin moves with the bite. The
  // outer ends split and fan back from the lower canines.
  for (let j = 0; j < 51; j++) {
    const u = j / 25 - 1,
      q = rng() - 0.5,
      x = u * 68,
      y = 232 - 27 * u * u;
    lock(
      [x * 0.81, y, 52],
      [x * 1.14, y + 21, 96 - u * u * 53],
      [x * 1.26 + 9 * q, 270 - 17 * u * u, 86 - u * u * 58],
      [x * 0.82 + 18 * q, 290 - 22 * u * u + 27 * q, 11 - 32 * u * u],
      5 + rng() * 7,
      7 + rng() * 6,
      mandible,
      1.07,
      j % 3 ? 1 : 0,
      locks?.ruff,
    );
  }
  for (let j = 0; j < 39; j++) {
    const u = j / 19 - 1;
    const q = rng() - 0.5;
    lock(
      [u * 51, 66, -50],
      [u * 87 + 23 * q, 110, -113],
      [u * 101 + 28 * q, 219 + q * 32, -144 + 31 * q],
      [u * 91 - 61 * q, 257 - 41 * u * u + 86 * rng(), -68 + q * 33],
      10 + 11 * rng(),
      18,
      head,
      0.81,
      1,
      locks?.hairBack,
    );
  }
  // Overlap the comb and the nape. These locks travel down the back
  // of the skull and close the exposed band when Jaw lowers his head.
  for (let j = 0; j < 31; j++) {
    const u = j / 15 - 1,
      q = rng() - 0.5;
    const fan = Math.sin(u * 11) * 11;
    lock(
      [u * 51, 29 + u * u * 37, -8],
      [u * 84 + 14 * q + fan, -58 + 71 * u * u, -111],
      [u * 97 + q * 22 + fan, 118 + 79 * q, -152 + 21 * u * u],
      [u * 81 + q * 49 - fan, 195 + 111 * q, -98 + 15 * u * u],
      10 + 6 * rng(),
      11 + 7 * rng(),
      head,
      0.89,
      j % 3 ? 1 : 2,
      locks?.hairBack,
    );
  }
  // The narrow top layer follows the crest through takeoff and flares
  // around the longer locks as the neck drops toward the ground.
  for (let j = 0; j < 29; j++) {
    const u = j / 14 - 1;
    const q = rng() - 0.5;
    const turn = 19 * Math.sin(13 * u);
    lock(
      [u * 57, 17 + 30 * u * u, -26],
      [u * 78 + 11 * q + turn, -11 + 27 * u * u, -108],
      [u * 96 + q * 39 + turn, 119, -173 + u * u * 35],
      [u * 76 - turn + q * 46, 216 + q * 126, -105 - q * 38],
      5 + rng() * 7,
      6 + rng() * 4,
      head,
      0.83,
      0,
      locks?.crest,
    );
  }
}
