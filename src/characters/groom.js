import { V, pi, tau, random, smooth } from "../shared.mjs";
// Volumetric locks follow independent cubic paths. All control points are in
// the corresponding projection sheet's coordinates, with Y increasing downward.
export function groom({ sweep, push, head, H, top, front, back, id, sides, chest, spine, mandible }) {
  const rng = random(476124);
  let gold = id === "jaw",
    ape = id === "beast",
    bob = id === "female";
  const start = new V(),
    tangent = new V(),
    across = new V(),
    normal = new V(),
    last = new V(),
    pt = new V();
  function lock(a, b, c, d, w, h, attach = head, tint = 1, quality = 1) {
    let A = new V(...a),
      B = new V(...b),
      C = new V(...c),
      D = new V(...d);
    const shade = (0.75 + rng() * 0.44) * tint,
      tx = bob ? 491 + 62 * rng() : gold ? 979 + rng() * 154 : ape ? 1585 + rng() * 91 : 145 + rng() * 51;
    const ty = bob ? 23 + rng() * 47 : gold ? 604 + rng() * 13 : ape ? 518 + rng() * 38 : 66 + rng() * 110;
    let startNormal = Math.abs(d[0] - a[0]) > Math.abs(d[1] - a[1]) ? new V(0, 1, 0) : new V(1, 0, 0);
    let steps = quality === 2 ? 16 : quality ? 11 : 6;
    sweep(
      quality === 2 ? 11 : quality ? 8 : 6,
      steps,
      [
        [0, 0],
        [1, 0],
      ],
      (_, u, v, t, angle) => {
        if (angle === 0) {
          let j = 1 - t;
          start
            .copy(A)
            .multiplyScalar(j * j * j)
            .addScaledVector(B, 3 * t * j * j)
            .addScaledVector(C, 3 * t * t * j)
            .addScaledVector(D, t * t * t);
          tangent
            .copy(A)
            .multiplyScalar(-j * j)
            .addScaledVector(B, j * j - 2 * t * j)
            .addScaledVector(C, 2 * t * j - t * t)
            .addScaledVector(D, t * t)
            .normalize();
          if (t === 0) last.copy(startNormal);
          across.copy(last).addScaledVector(tangent, -last.dot(tangent)).normalize();
          last.copy(across);
          normal.crossVectors(across, tangent).normalize();
        }
        let bulge = (0.024 + 0.976 * Math.sin(pi * t) ** 0.71) * (1.1 - 0.48 * t);
        let ridge = 1 + 0.033 * Math.sin(angle * 7 + 0.85 * t) + 0.042 * Math.sin(angle * 3 - 0.39 * t);
        pt.copy(start)
          .addScaledVector(across, w * bulge * u)
          .addScaledVector(normal, h * bulge * v * ridge);
        const dark = id === "attack";
        if (dark) {
          // Round the crown behind the part. Bend the heavier layers back in
          // at the neck, leaving a few tips to sweep past the shoulders.
          const rear = smooth((30 - pt.z) / 105);
          const ends = smooth((pt.y - 97) / 109);
          const wave = Math.sin(5.5 * t + 0.042 * D.x);
          const crown = smooth((68 - pt.y) / 72);
          pt.y += 12 * smooth((39 - pt.y) / 56) * rear + crown * (22 * ((pt.x + 7) / 59) ** 2 - 7);
          pt.z += rear * (5 + 22 * ends) + ends * 5 * wave;
          pt.x += ends * (16 * wave - 0.069 * pt.x) + 5 * Math.sin(t * 5.8) * (1 - crown);
        }
        let x = tx + (u * 0.93 + v * 0.26) * w * 0.91 + (gold ? 8 : ape ? -7 : bob ? -9 : 11) * t;
        let y = ty + t * (gold ? 94 : ape ? 117 : bob ? 239 : 219);
        let ambient = shade * (0.74 + 0.29 * Math.sin(t * pi)) * (0.94 + 0.12 * Math.sin(2 * angle));
        if (dark) {
          // Across and along the actual locks. Strands should never run
          // sideways across a curved clump or stretch over its ends.
          const fibre = tx + (u * 0.89 + 0.32 * v) * w;
          push(pt.x, pt.y, pt.z, front, top + 26, back, top + 26, v, fibre, t, 2, ambient, [attach]);
        } else push(pt.x, pt.y, pt.z, front, top + 26, back, top + 26, v, x, y, 1, ambient, [attach]);
      },
    );
  }
  if (bob) {
    // A chin-length wedge swept into an offset part. Start the fringe over
    // the brow and taper it past the cheek so both eyes remain readable.
    for (let side of [-1, 1]) {
      for (let i = 0; i < 48; i++) {
        let t = i / 47,
          q = rng() - 0.5,
          x = side * (58 + 12 * q);
        let a = 1.14 + t * 1.92,
          dx = Math.sin(a),
          dz = Math.cos(a);
        lock(
          [-4 + side * 3, 16 + q * 6, 37 - t * 84],
          [x * dx * 1.29, 2 + q * 11, 101 * dz - 16],
          [x * dx * 1.68, 96 + q * 19, 117 * dz - 8],
          [x * dx * (0.93 + q * 0.31) + 8, 193 + 32 * q - 27 * t, dz * 79 + 12],
          6 + rng() * 8,
          7 + rng() * 9,
          head,
          1.39,
        );
      }
      for (let i = 0; i < 16; i++) {
        let q = rng() - 0.5,
          d = side * 55,
          k = i / 15;
        lock(
          [-6, 19, 19],
          [d * (0.37 + 0.54 * k), 9 + q * 6, 109 - 33 * k],
          [d * (0.89 + 0.51 * k), 95 + q * 42, 79 - 47 * k],
          [d * (0.86 + 0.42 * k) + 11, 177 + 29 * q - 10 * k, 47 - 34 * k],
          3 + 5 * rng(),
          6,
          head,
          1.31,
          2,
        );
      }
    }
    for (let i = 0; i < 10; i++) {
      let q = rng() - 0.5,
        h = 42 * q;
      lock(
        [-7 + q * 7, 26, 27],
        [-19 + h * 0.82, 39, 100],
        [5 + h * 0.41, 99, 88],
        [21 + h, 138 + 84 * q, 83 + h * 0.27],
        1.4 + 3.6 * rng(),
        3.3,
        head,
        1.34,
        2,
      );
    }
    for (let i = 0; i < 8; i++) {
      let q = rng() - 0.5;
      lock(
        [7, 17, 17],
        [73, 24, 66],
        [67 + q * 41, 82, 59],
        [109 + q * 44, 110 + 54 * q, 11 + q * 31],
        2 + rng() * 3,
        3.6,
        head,
        1.45,
      );
    }
  } else if (gold) {
    // Fan away from the skull along the brow into the high comb.
    for (let j = 0; j < 41; j++) {
      let u = (j % 21) / 10 - 1,
        k = Math.abs(u),
        q = rng() - 0.5,
        x = u * 65,
        y = 133 - k * 29,
        z = 96 - k * k * 37;
      let w = j < 21 ? 10 + 9 * rng() : 5 + rng() * 5;
      lock(
        [x * 0.93, y + q * 7, z - 6],
        [x * 1.11 + q * 9, 17 + k * 44, z + 54 - k * 35],
        [x * 1.29 + q * 13, -56 + k * k * 92, -86],
        [x * 1.36 + q * 11, 43 + rng() * 39, -116],
        w,
        w * 0.87,
        head,
        1.1,
        2,
      );
    }
    for (let side of [-1, 1]) {
      for (let j = 0; j < 28; j++) {
        let t = j / 27,
          k = rng() - 0.5,
          y = 91 + 139 * t;
        lock(
          [side * (42 + 5 * k), y, 75 - 11 * t],
          [side * (90 - 13 * t), y - 22, 79],
          [side * (107 + 23 * k - 14 * t), y - 66 + 102 * t, -54],
          [side * (83 + 26 * k), y - 32 + 88 * t, -105],
          10 + rng() * 8,
          12 + rng() * 9,
          head,
          1.11,
        );
      }
      for (let j = 0; j < 26; j++) {
        let t = j / 25,
          d = 1 - Math.abs(t - 0.47),
          y = 205 + 22 * rng();
        lock(
          [side * (68 - 22 * t), y, 41 - t * 109],
          [side * (78 + rng() * 9), 241, 64 - 149 * t],
          [side * (86 + rng() * 16), 263, 12 - 145 * t],
          [side * (81 + 25 * rng()), 249 + rng() * 44, -45 - 116 * t],
          11 + rng() * 15,
          18,
          head,
          0.93,
        );
      }
    }
    // The beard is set under the ivory rim, clear of the tooth line.
    for (let j = 0; j < 45; j++) {
      let u = rng() * 2 - 1,
        x = u * 67,
        y = 231 - 40 * u * u;
      lock(
        [x * 0.77, y, 52],
        [x * 1.23, y + 27, 120 - u * u * 63],
        [x * 1.12, 281, 109 - u * u * 40],
        [x * 0.92, 314 - 62 * u * u + 12 * rng(), 41],
        6 + rng() * 6,
        9 + rng() * 4,
        mandible,
        1.02,
      );
    }
    for (let j = 0; j < 58; j++) {
      let u = rng() * 2 - 1;
      lock(
        [u * 51, 66, -50],
        [u * 87, 110, -119],
        [u * 99, 219, -143],
        [u * 99, 273 - 58 * u * u + 32 * rng(), -67],
        12 + 15 * rng(),
        21,
        head,
        0.93,
      );
    }
    // Overlap the comb and the nape. These locks travel down the back
    // of the skull and close the exposed band when Jaw lowers his head.
    for (let j = 0; j < 31; j++) {
      const u = j / 15 - 1,
        q = rng() - 0.5;
      lock(
        [u * 51, 40 + u * u * 39, -17],
        [u * 84 + 14 * q, -19 + 84 * u * u, -106],
        [u * 104 + q * 20, 99 + 33 * q, -150 + 21 * u * u],
        [u * 84 + q * 25, 171 + 46 * q, -111 + 15 * u * u],
        10 + 5 * rng(),
        11 + 7 * rng(),
        head,
        0.97,
        2,
      );
    }
  } else if (ape) {
    for (let j = 0; j < 97; j++) {
      let a = rng() * tau,
        u = Math.sin(a),
        v = Math.cos(a),
        w = rng() * 5;
      lock(
        [u * 6, 23, 18 + v * 4],
        [u * 21, 3 + w, 22 + v * 30],
        [u * 44, 21 + w + 6 * u * u, 14 + v * 49],
        [u * 44, 46 + 17 * rng() - 4 * v, 1 + v * 35],
        3 + rng() * 5,
        4,
        head,
        1.16,
      );
    }
    for (let s of [-1, 1]) {
      // The long irregular pelage traces the shoulder, reaching partway down the side.
      for (let j = 0; j < 135; j++) {
        let a = rng(),
          x = a * 176 + 41,
          y = 46 + a * 76 + 18 * rng(),
          z = (rng() * 2 - 1) * (0.94 - Math.pow(a, 3) * 0.2);
        let d = 55 + 45 * a;
        lock(
          [s * (x - 24), y + 12, z * 46],
          [s * (x - 18), y - 5, z * d],
          [s * (x + 37), y + 23, z * d * 1.3],
          [s * (x + 55), y + 61 + rng() * 42, z * d * 0.92],
          8 + 9 * rng(),
          10,
          chest,
          1.12,
          0,
        );
      }
    }
    for (let { s, arm, fore, thigh } of sides) {
      for (let j = 0; j < 188; j++) {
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
        x = u * 38;
      lock(
        [x, 81, 39],
        [x * 1.46, 105, 74 - u * u * 27],
        [x * 1.38, 133, 101 - u * u * 18],
        [x * 1.22, 181 - 51 * u * u + 12 * rng(), 96],
        5,
        6,
        head,
        0.92,
        0,
      );
    }
  } else {
    // A close layer below the part keeps bright sky from showing through
    // the roots when the camera tilts up from street level.
    sweep(
      32,
      12,
      [
        [6, 0.2, 0.2, 14],
        [13, 25, 36, 11],
        [31, 45, 62, 2],
        [54, 56, 68, -3],
        [67, 48, 59, -4],
      ],
      ([y, w, d, z], u, v, t) => {
        push(u * w - 6 * (1 - t), y, v * d + z, front, top, back, top, v, 146 + u * w, t, 2, 0.67, [head]);
      },
    );
    // Fill in the crown from the offset part, with layered tips curving
    // back under the ears. The back follows the skull during a head turn.
    for (let j = 0; j < 44; j++) {
      const u = (j / 43) * 2 - 1,
        q = rng() - 0.5;
      lock(
        [-17 + u * 5, 24 + 4 * q, 31],
        [-4 + u * 48, -16 + 19 * u * u + q * 7, -26],
        [u * 88 - 3, 65 + 19 * u * u, -102 + 38 * u * u],
        [u * 66 + 7 + q * 11, 149 + 36 * rng(), -64 + 35 * u * u],
        8 + rng() * 6,
        6 + 6 * rng(),
        head,
        1.56,
        2,
      );
    }
    // Keep the original offset part. The roots curve over the temples,
    // then the locks drop under their own weight, close to the jaw.
    for (let side of [-1, 1]) {
      for (let j = 0; j < 52; j++) {
        let u = rng(),
          q = rng() - 0.5,
          x = side * H;
        const swing = (i) => Math.sin(i * 22);
        lock(
          [u * 22 - 6, 22, 11],
          [x * (0.705 + q * 0.193), -11 + 29 * u, 80 - u * 108],
          [x * (1.224 + q * 0.235), 94, 69 - u * 156],
          [x * (0.923 + q * 0.46) + 1, 132 + 65 * rng() + 14 * swing(u), 48 - u * 106],
          2 + rng() * 6,
          3 + rng() * 7,
          head,
          1.42,
        );
      }
    }
    for (let j = 0; j < 73; j++) {
      let u = rng() * 2 - 1;
      lock(
        [u * 13, 15, 9],
        [u * 53, -10, -63],
        [u * 84, 83, -92],
        [u * 53 + 1, 171 + 44 * rng() - 24 * u * u, -49 - 23 * rng() + 27 * u * u],
        3 + rng() * 8,
        6 + rng() * 7,
        head,
        1.37,
      );
    }
    // Fill the parietal ridge under the longer locks. This is particularly
    // visible when the head leans forward and is viewed in profile.
    for (const s of [-1, 1]) {
      for (let j = 0; j < 19; j++) {
        const u = j / 18,
          z = 41 - 99 * u,
          q = Math.sin(27 * u);
        lock(
          [-9 + s * 12, 19, 0.55 * z],
          [s * 59, 11 + 9 * u, z + 6 * q],
          [s * (74 - 12 * u * u), 69, z - 5],
          [s * (61 - 26 * u ** 3 + 6 * q), 118 + 22 * u, z - 15],
          8.3,
          8.7,
          head,
          1.07,
          2,
        );
      }
    }
    // Let the longer layer fan out from behind the jaw and curl back
    // toward the clavicle. Keep the part and both eyes clear.
    for (const s of [-1, 1]) {
      for (let j = 0; j < 18; j++) {
        const u = j / 17,
          k = rng() - 0.5;
        lock(
          [s * 47, 57 + k * 24, 48 - u * 84],
          [s * (80 + 14 * k), 127, 49 - u * 99],
          [s * (57 + 21 * k), 172, -14 - u * 92],
          [s * (89 + 29 * k - 21 * u), 198 + 26 * k - 14 * u, -7 - u * 73],
          4 + rng() * 6,
          4 + rng() * 5,
          head,
          1.28,
          2,
        );
      }
    }
    // One long sweep away from the part. Only the tips arc out past the cheek.
    for (let j = 0; j < 14; j++) {
      const u = j / 13,
        q = rng() - 0.5;
      lock(
        [-37 + q * 6, 35, 39],
        [-21 + 22 * u, 20 - 20 * u, 96 + 9 * q],
        [35 + 24 * u, 85 - 18 * u, 106 - u * 34],
        [67 + 12 * u + 7 * q, 82 + 13 * u + 21 * q, 22 + 31 * u],
        3.4 + rng() * 4,
        4 + rng() * 3,
        head,
        1.73,
        2,
      );
    }
    for (let j = 0; j < 8; j++) {
      let x = 19 + rng() * 8;
      lock(
        [x, 31, 23],
        [x - 17, 8, 85],
        [-52, 53, 84],
        [-64 + 27 * rng(), 89 + rng() * 59, 59],
        1 + rng() * 5,
        2 + rng() * 4,
        head,
        1.34,
        2,
      );
    }
    for (let j = 0; j < 20; j++) {
      let s = j % 2 ? 1 : -1,
        k = rng();
      lock(
        [11, 27, 13],
        [s * 20, -2, 93],
        [s * (49 + 33 * k), 42, 78],
        [s * (58 + 29 * k), 82 + 84 * rng(), 32 - 36 * k],
        1.6 + rng() * 4,
        3.7,
        head,
        1.31,
      );
    }
    // A top layer from the left temple wraps around the silhouette,
    // with soft ends trailing behind the pointed ear.
    for (let j = 0; j < 13; j++) {
      const u = j / 12,
        q = rng() - 0.5;
      lock(
        [-45 + 9 * q, 48 - 8 * u, 29 + 15 * u],
        [-37 + 20 * u, -25 + 13 * u, 76 - 17 * u],
        [46 + 11 * q, 63 + 32 * u, 94 - 13 * u],
        [85 + 15 * q, 78 + 23 * u, -32 + 67 * u],
        2.4 + 2.8 * rng(),
        4 + 2.5 * rng(),
        head,
        1.79,
        2,
      );
    }
    // Carry the part down the occiput. The ends sit on the two sides of
    // the neck and separate as the head tilts forward.
    for (let j = 0; j < 24; j++) {
      const u = j / 11.5 - 1,
        q = rng() - 0.5;
      lock(
        [u * 23 - 6, 14 + q * 6, -12],
        [u * 49 - 7, -12 + 27 * u * u, -101 + 19 * u * u],
        [u * 83 - 12, 101 + 47 * q, -95 + 19 * u * u],
        [u * 69 + 9 + 21 * q, 198 + 34 * q - 17 * u * u, -62 - 22 * q + 31 * u * u],
        5 + 6 * rng(),
        6 + 5 * rng(),
        head,
        1.34,
        2,
      );
    }
    for (const s of [-1, 1]) {
      for (let j = 0; j < 8; j++) {
        const t = j / 7,
          q = rng() - 0.5;
        lock(
          [s * 51, 76, 24 - 69 * t],
          [s * (65 + 9 * q), 113 + 21 * q, 43 - 74 * t],
          [s * (94 + 12 * q), 165, 23 - 63 * t],
          [s * (68 + 29 * q + 25 * t), 207 + 18 * q - 27 * t, -11 - 56 * t],
          2 + 4.5 * rng(),
          3 + 3.3 * rng(),
          head,
          1.67,
          2,
        );
      }
    }
  }
}
