import { pi, smooth } from "../shared.mjs";

// Short overlapping layers conform to the rounded skull. The front row
// gathers over the forehead notch and the back grows down to the nape.
export function silverCrop(lock, head, rng) {
  function cap(a, t, lift) {
    const r = Math.sin(t);
    const nape = smooth((t - 1.097) / 0.92);
    const side = Math.sin(a);
    const forward = Math.cos(a);
    return [
      side * r * (59.4 + lift) * (1 - 0.064 * nape),
      73 - Math.cos(t) * (70 + lift),
      -3 +
        forward * r * (70.8 + lift) +
        nape * (10 - 8 * forward) -
        7.7 * smooth((t - 0.79) / 0.602) * smooth((forward - 0.39) / 0.533),
    ];
  }
  for (let i = 0; i < 7; i++) {
    const n = [21, 36, 48, 61, 68, 72, 71][i];
    for (let j = 0; j < n; j++) {
      const a = (pi * 2 * (j + 0.65 * rng())) / n;
      const q = rng() - 0.5;
      const side = Math.sin(a);
      const front = Math.cos(a);
      const peak = Math.exp(-8 * side ** 2);
      const back = 0.5 - 0.5 * front;
      const lower = 1.12 + 0.544 * back + 0.197 * peak + 0.137 * q;
      const t = (i / 6) ** 0.85 * (lower - 0.424);
      const end = t + (i === 6 ? lower - t : 0.437 + 0.118 * q);
      const bias = side * (0.24 * back - 0.13 * peak);
      const angle = a - 0.14 * side - bias + 0.121 * q;
      const fine = j % 4 === 1;
      const width = (fine ? 1.97 : 3.91) + rng() * 2.28;
      lock(
        cap(a, t, -4.9),
        cap(a + 0.07 * side, t + 0.12, 5.47 + 3 * q),
        cap(angle - 0.051 * front, end - 0.151, 6.71 + 4 * q),
        cap(angle, end + (fine ? 0.04 : 0.006), 1.51 + 8 * q + (fine ? 5 : 0)),
        width,
        width * 0.824,
        head,
        1.18 + 0.12 * q,
        0,
      );
    }
  }
  // Narrow tapered pieces at the temple catch the light in profile.
  for (const sign of [-1, 1]) {
    for (let j = 0; j < 52; j++) {
      const a = sign * (0.741 + j * 0.046);
      const q = rng() - 0.5;
      const fall = smooth((Math.abs(a) - 0.73) / 0.65);
      const end = 1.209 + 0.32 * fall + 0.28 * (1 - Math.cos(a)) + 0.233 * q;
      const w = 2.16 + rng() * 1.88;
      lock(
        cap(a, end - 0.539, -8),
        cap(a, end - 0.338, 1.61),
        cap(a + 0.043 * sign, end - 0.164, 3.54),
        cap(a + sign * (0.061 + 0.1 * q), end, -3 + 4 * q),
        w,
        w * 0.77,
        head,
        0.847,
        0,
      );
    }
    for (let j = 0; j < 29; j++) {
      const a = sign * (1.688 + j * 0.049);
      const q = rng() - 0.5;
      const end = 2.113 - 0.29 * Math.cos(a) + 0.16 * q;
      const w = 2.89 + rng() * 1.96;
      lock(
        cap(a, end - 0.61, -8),
        cap(a, end - 0.408, 4.68),
        cap(a + 0.062 * sign, end - 0.194, 4.43),
        cap(a + sign * 0.106, end, 1 + 5 * q),
        w,
        w * 0.7,
        head,
        0.8,
        0,
      );
    }
  }
}

// One low side part, a round crown, and a graduated cut that clears the
// shoulders at the back. Leave a few thin points trailing the main locks.
export function blondeBob(lock, head, rng, sweep, push, front, back) {
  sweep(
    34,
    15,
    [
      [2, 0.001, 0.001, -6],
      [9, 32, 34, -5],
      [27, 48, 57, -6],
      [48, 52, 59, -3],
      [69, 47, 49, -2],
    ],
    ([y, w, d, z], u, v, t) => {
      push(u * w - 3, y, v * d + z, front, 26, back, 26, v, 660 + u * w * 2.84, 5 + 105 * t, 1, 0.934, [
        head,
      ]);
    },
  );
  for (const s of [-1, 1]) {
    for (let j = 0; j < 55; j++) {
      const u = j / 54;
      const q = rng() - 0.5;
      const theta = 0.969 + 2.17 * u + 0.019 * q;
      const x = s * Math.sin(theta);
      const z = Math.cos(theta);
      const lift = (s < 0 ? 7 : 1) + 12 * q;
      const tip = 177 + 22 * q - 23 * u;
      const fine = j % 4 === 2;
      const curl = 0.43 * Math.sin(7 * theta) + q;
      lock(
        [-4 + s * 3, 13 + 4 * q, 41 - 89 * u],
        [x * (88 + 12 * q), -9 - lift, z * 121 - 11],
        [x * (94 + 10 * curl), 91 + 15 * q, z * 122 - 5],
        [x * (51 + 11 * q) + 5, tip + (fine ? 11 : 0), z * 78 + 14],
        fine ? 1.9 + 1.3 * rng() : 5.1 + 3.1 * rng(),
        fine ? 2.4 + 1.5 * rng() : 5.1 + 2.9 * rng(),
        head,
        1.24 + 0.24 * q,
      );
    }
    // Draw a diagonal from the part to each cheek. The leading taper
    // brushes the cheek below the iris instead of hanging across it.
    for (let j = 0; j < 17; j++) {
      const u = j / 16;
      const q = rng() - 0.5;
      const root = -5 + 6 * q;
      const side = s * (1 + 0.071 * q);
      lock(
        [root, 14 + 6 * q, 29 + 12 * u],
        [side * (25 + 27 * u), 8 + 7 * q, 102 - 18 * u],
        [side * (59 + 22 * u), 89 + 27 * q, 81 - 36 * u],
        [side * (44 + 23 * u) + 4, 168 + 26 * q - 5 * u, 55 - 34 * u],
        2.1 + 4.4 * rng(),
        3.5 + 1.9 * rng(),
        head,
        1.31,
        2,
      );
    }
    for (let j = 0; j < 10; j++) {
      const u = j / 9,
        q = rng() - 0.5;
      lock(
        [-4 + q * 7, 13, 24],
        [s * (6 + 14 * u), 10 + 8 * q, 64 + 4 * u],
        [s * (26 + 17 * u), 51 + 17 * q, 78 - 7 * u],
        [s * (40 + 16 * u), 89 + 19 * q + 14 * u, 52 - 17 * u],
        2.38 + 1.15 * rng(),
        3.5,
        head,
        1.36,
        2,
      );
    }
    for (let j = 0; j < 8; j++) {
      const u = j / 7,
        q = rng() - 0.5;
      lock(
        [s * 43, 39, 39 - 66 * u],
        [s * (84 + 6 * q), 37, 43 - 85 * u],
        [s * (78 + 8 * q), 119 + 25 * q, 31 - 92 * u],
        [s * (61 + 9 * q), 175 - 19 * u + 14 * q, 22 - 81 * u],
        1.45 + 1.07 * rng(),
        1.97,
        head,
        1.19,
      );
    }
  }
  for (let j = 0; j < 12; j++) {
    const u = j / 11 - 0.5,
      q = rng() - 0.5;
    lock(
      [-7 + 7 * u, 15 + 3 * q, 34],
      [-14 + 23 * u, 18 + 11 * q, 93 + 4 * q],
      [-5 + 16 * u, 102 + 15 * q, 94 - 4 * q],
      [20 + 14 * u, 129 + 22 * q + 11 * u, 76 + 5 * q],
      1.4 + 2.4 * rng(),
      2.5 + 0.7 * rng(),
      head,
      1.37,
      2,
    );
  }
}

// Attack's long front layers follow the two different sweeps in the
// existing portrait. The longest strand descends over the bridge.
export function partedMane(lock, head, rng) {
  for (const s of [-1, 1]) {
    for (let j = 0; j < 9; j++) {
      const u = j / 8,
        q = rng() - 0.5;
      lock(
        [6 + 4 * q, 15 + 5 * q, 11],
        [s * (11 + 14 * u) + 4, 6 + 12 * q, 55 + 6 * u],
        [s * (28 + 19 * u) + 5, 39 + 17 * q, 66 - 5 * u],
        [s * (39 + 13 * u), 74 + 22 * u + 14 * q, 54 - 12 * u],
        3.2 + 1.7 * rng(),
        3.7,
        head,
        1.61,
        2,
      );
    }
    for (let j = 0; j < 16; j++) {
      const u = j / 15,
        q = rng() - 0.5;
      const curl = Math.sin(pi * u + 0.31 * s);
      lock(
        [7 + 4 * q + 3 * s, 19 + 3 * q, 23 + 12 * u],
        [s * (32 + 24 * u), 6 + 13 * q, 87 - 23 * u],
        [s * (52 + 31 * u), 78 + 18 * q, 68 - 48 * u],
        [s * (48 + 26 * u) + 7 * q, 128 + 52 * q + 21 * curl, 51 - 54 * u],
        2.1 + 3.6 * rng(),
        3.3 + 2.6 * rng(),
        head,
        1.48 + 0.39 * u,
        2,
      );
    }
    for (let j = 0; j < 8; j++) {
      const u = j / 7,
        q = rng() - 0.5;
      lock(
        [14 + 12 * s, 24, 8],
        [s * (52 + 11 * q), -6 + 18 * u, 55 - 63 * u],
        [s * (78 + 16 * q), 43 + 19 * u, 50 - 56 * u],
        [s * (65 + 17 * q), 96 + 23 * u + 21 * q, 17 - 57 * u],
        2.3 + 2.8 * rng(),
        4.1 + 2.3 * rng(),
        head,
        1.74,
        2,
      );
    }
  }
  for (let j = 0; j < 9; j++) {
    const u = j / 8 - 0.5,
      q = rng() - 0.5;
    lock(
      [10 + 4 * u, 11 + 7 * q, 19],
      [8 + 12 * u, 29 + 4 * q, 84 + 5 * q],
      [10 + 12 * u, 91 + 11 * q, 86 + 6 * q],
      [-25 + 11 * u, 133 + 19 * q + 7 * u, 68 - 7 * q],
      0.93 + 1.69 * rng(),
      1.69 + 1.93 * rng(),
      head,
      1.81,
      2,
    );
  }
}
