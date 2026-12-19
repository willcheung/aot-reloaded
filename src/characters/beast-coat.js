import { pi, tau, smooth } from "../shared.mjs";

export function beastCoat(lock, rng, head, chest, sides) {
  crown(lock, rng, head);
  for (let s of [-1, 1]) {
    // The long irregular pelage traces the shoulder, reaching partway down the side.
    for (let j = 0; j < 122; j++) {
      let a = rng(),
        x = a * 176 + 41,
        y = 46 + a * 76 + 18 * rng(),
        z = (rng() * 2 - 1) * (0.94 - Math.pow(a, 3) * 0.2);
      let d = 55 + 45 * a;
      // Clear the cheek as the head rotates across the throwing arm.
      const taper = smooth((103 - x) / 59) * smooth((z + 0.13) / 0.62);
      x += 19 * taper;
      y += 19 * taper;
      const fine = j % 5 === 0;
      lock(
        [s * (x - 37), y + 24, z * 31],
        [s * (x - 15), y - (fine ? 17 : 5), z * d],
        [s * (x + 36), y + 21, z * d * (fine ? 1.48 : 1.24)],
        [s * (x + 46 + Math.sin(j) * 13), y + 47 + rng() * 47, z * d * 1.04],
        (7 + 8 * rng()) * (fine ? 0.39 : 1),
        fine ? 3.1 : 8,
        chest,
        1.12,
        0,
      );
    }
  }
  for (let { s, arm, fore, thigh } of sides) {
    for (let j = 0; j < 176; j++) {
      const a = rng() * tau,
        u = Math.cos(a),
        z = Math.sin(a),
        t = rng(),
        y = 196 + t * 515;
      const r = y < 452 ? 51 - 18 * t : 32 - 8 * t;
      const x = s * (y < 452 ? 220 + (y - 192) * 0.254 : 284 + (y - 451) * 0.059);
      let end = 42 + rng() * 57;
      lock(
        [x + u * r * 0.71, y, z * r * 0.71],
        [x + s * 5 + u * r * 1.11, y + 17, z * r * 1.1],
        [x + s * 10 + u * r * 1.19, y + 32, z * r * 1.19],
        [x + s * 9 + u * r * 1.14, y + end, z * r * 1.19],
        3 + rng() * 6,
        4 + rng() * 6,
        y < 414 ? arm : fore,
        1.04,
        0,
      );
    }
    for (let j = 0; j < 84; j++) {
      let a = rng() * tau,
        u = Math.sin(a),
        v = Math.cos(a),
        x = s * (96 + 28 * rng()),
        y = 500 + rng() * 161;
      lock(
        [x + u * 55, y, v * 58],
        [x + u * 75, y + 17, v * 79],
        [x + u * 84, y + 27, v * 78],
        [x + s * 5 + u * 72, y + 72, v * 68],
        9,
        6,
        thigh,
        1.08,
        0,
      );
    }
  }
  for (let j = 0; j < 78; j++) {
    let u = rng() * 2 - 1,
      x = u * 34;
    const drift = Math.sin(13.9 * j) * 6;
    lock(
      [x, 82, 51 - u * u * 17],
      [x * 1.19, 103, 78 - u * u * 26],
      [x * 1.21 + drift, 133 + drift, 102 - u * u * 27 + drift],
      [x * 1.07 - drift, 151 - 36 * u * u + 21 * rng(), 112 - u * u * 26 + drift],
      4.1 + 1.33 * Math.cos(6.1 * j),
      5.5,
      head,
      0.92,
      0,
    );
  }

  for (const side of sides) shoulder(lock, rng, chest, side);
  sideburns(lock, rng, head);
}

// Part the short crown either side of the furrow in the painted brow.
// Lock tips sweep out to the temples and stop above the exposed ear.
function crown(lock, rng, head) {
  for (const s of [-1, 1]) {
    for (let i = 0; i < 52; i++) {
      const f = i / 51;
      const a = 0.598 + 2.54 * f;
      const x = s * Math.sin(a),
        z = Math.cos(a);
      const q = rng() - 0.5,
        fine = i % 3 === 2;
      const lift = 4 * q;
      const curl = Math.cos(14 * a) + 3 * q;
      const width = (fine ? 0.94 : 2.97) + rng() * 1.41;
      lock(
        [s * (1 + 5 * q) - 2, 17 + lift, 38 - 42 * f],
        [x * 25 - 1, 0.6 + lift, 20 + 46 * z],
        [x * (49 + 2.67 * curl), 23 + lift + 8 * f, 22 + 54 * z],
        [x * (39.7 + 2 * curl), 47 + 13 * f + 9 * Math.sin(a * 7) + 18 * q, 17 + 49 * z],
        width,
        width * 0.932,
        head,
        1.19,
        0,
      );
    }
    for (let i = 0; i < 18; i++) {
      const u = i / 17;
      const k = rng() - 0.5;
      const wide = 1.09 + 2 * rng();
      lock(
        [s * (1 + 2 * k) - 2, 15, 30 + 9 * u],
        [s * (3 + 5 * u) - 3, 10 + 5 * k, 50 + 5 * u],
        [s * (11 + 15 * u), 18 + 13 * u + 7 * k, 65 - 7 * u],
        [s * (13 + 19 * u + 6 * k), 33 + 17 * u + 14 * k, 64 - 13 * u + 3 * k],
        wide,
        2.39,
        head,
        1.29,
        0,
      );
    }
    for (let i = 0; i < 21; i++) {
      const u = i / 20;
      const q = rng() - 0.5;
      const wide = 1.51 + 2 * rng();
      lock(
        [s * 32, 34 + 6 * q, 24 + u * 15],
        [s * (48 - 9 * u), 42, 25 + 21 * u],
        [s * (47 - 8 * u + 4 * q), 83, 29 + 21 * u],
        [s * (40 - 14 * u + 6 * q), 93 + 11 * q, 36 + 27 * u],
        wide,
        2.44,
        head,
        1.05,
        0,
      );
    }
  }
  for (let j = 0; j < 15; j++) {
    const q = rng() - 0.5;
    const u = j / 14;
    lock(
      [-1 + 6 * q, 16, 31 - 23 * u],
      [8 * q, 4 + 5 * q, 65 - 12 * u],
      [7 + 8 * q, 25 + 5 * q, 62 - u * 5],
      [8 + 11 * u + 6 * q, 33 + 13 * u + 7 * q, 64 - 4 * u],
      1.39 + rng(),
      1.78,
      head,
      1.22,
      0,
    );
  }
}

function sideburns(lock, rng, head) {
  for (let s of [-1, 1]) {
    // The ear sits in front of the undercoat. Fine strands continue
    // the sweep of the brow into the sideburn without hiding the eye.
    for (let i = 0; i < 17; i++) {
      const u = i / 16;
      const q = rng() - 0.5;
      lock(
        [s * 31, 31 + 5 * q, 30 - 29 * u],
        [s * (43 - 3 * u), 34 + 7 * q, 31 - 34 * u],
        [s * (49 + 5 * q), 59 + 11 * q, 20 - 28 * u],
        [s * (38 + 5 * q), 80 - 11 * u + 8 * q, 17 - 21 * u],
        2.14 + rng(),
        2.2,
        head,
        1.1,
        0,
      );
      lock(
        [s * (4 + 8 * u), 14, 33 + 4 * q],
        [s * (23 + 9 * u), 8 + 7 * q, 53 - 11 * u],
        [s * (32 + 9 * u), 37 + 12 * q, 58 - 18 * u],
        [s * (33 + 8 * u), 57 + 14 * q, 53 - 14 * u],
        0.97 + 1.51 * rng(),
        1.76,
        head,
        1.2,
        0,
      );
      const y = 143 - 14 * u + 23 * q;
      lock(
        [s * (18 + 14 * u), 86, 52 - 17 * u],
        [s * (37 + 2 * u), 96, 62 - 14 * u],
        [s * (32 + 13 * u + 7 * q), y - 29, 98 - 13 * u],
        [s * (27 + 16 * u + 9 * q), y, 102 - 13 * u],
        1.61 + 1.39 * rng(),
        2.89,
        head,
        1.12,
        0,
      );
    }
    for (let j = 0; j < 9; j++) {
      const q = rng() - 0.5;
      const u = j / 8;
      lock(
        [3 * q, 14, 38 + 7 * q],
        [s * (5 * u) + 5 * q, 8 + 3 * q, 61 + 3 * u],
        [s * (8 + 11 * u), 25 - 3 * q, 62 - 4 * u],
        [s * (19 + 6 * u + 7 * q), 41 + 13 * q, 61 + 3 * q - 6 * u],
        0.92 + 1.54 * rng(),
        1.58,
        head,
        1.26,
        0,
      );
    }
  }
}

// A short coat covers the deltoid when the throwing arm comes forward.
// Blend the roots by the same shoulder band as the skin beneath them.
function shoulder(lock, rng, chest, { s, arm }) {
  const bind = (y) => [chest, arm, smooth((y - (193 - 1.84 * 62)) / (1.8 * 62))];
  for (let i = 0; i < 71; i++) {
    const a = -0.58 + (((i % 36) + 0.48 * rng()) / 35) * (pi + 1.16);
    const side = Math.sin(a),
      front = Math.cos(a);
    const q = rng() - 0.5;
    const layer = i < 36;
    const wave = Math.sin(7.1 * a) + 1.5 * q;
    const top = layer ? 141 + 26 * q : 179 + 24 * q;
    const wide = 6.02 + 5 * (rng() - 0.5);
    const end = layer ? 214 + 53 * q : 254 + 62 * q;
    lock(
      [s * (221 + 17 * side), Math.max(163 + 13 * q, top), 14 * front],
      [s * (219 + 65 * side), top - (layer ? 21 : 5), 67 * front - 7 * wave],
      [s * (229 + (87 + 6 * wave) * side), end - 49, front * (88 + 7 * q) + 7 * wave],
      [s * (233 + 7 * wave + (62 + 14 * q) * side), end, front * (68 + 13 * q) + 7 * wave],
      wide,
      wide * 0.873,
      bind,
      1.16,
      0,
    );
  }
  for (let i = 0; i < 23; i++) {
    const u = i / 22;
    const q = rng() - 0.5;
    const x = 56 + 38 * q;
    const z = 16 - 62 * u;
    const y = 75 + 12 * q;
    const w = 2.51 + rng() * 2.56;
    const drift = 16 * Math.sin(11 * u) + 14 * q;
    lock(
      [s * (x - 21), y + 17, z * 0.32],
      [s * (x - 13), y - 13, z * 0.94],
      [s * (x + 37), y - 9, z * 1.31 + 0.71 * drift],
      [s * (x + 60), y + 33 + 22 * q, z * 1.48 + drift],
      w,
      w * 0.779,
      chest,
      1.09,
      0,
    );
  }
}
