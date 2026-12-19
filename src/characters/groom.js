import { jawMane } from "./jaw-mane.js";
import { beastCoat } from "./beast-coat.js";
import { blondeBob, partedMane, silverCrop } from "./fighter-hair.js";
import { V, pi, random, smooth } from "../shared.mjs";
// Volumetric locks follow independent cubic paths. All control points are in
// the corresponding projection sheet's coordinates, with Y increasing downward.
export function groom({ sweep, push, head, H, top, front, back, id, sides, chest, mandible, locks }) {
  const rng = random(476124);
  let gold = id === "jaw",
    ape = id === "beast",
    crop = id === "armored",
    bob = id === "female";
  const start = new V(),
    tangent = new V(),
    across = new V(),
    normal = new V(),
    last = new V(),
    pt = new V();
  function lock(a, b, c, d, w, h, attach = head, tint = 1, quality = 1, tip) {
    let A = new V(...a),
      B = new V(...b),
      C = new V(...c),
      D = new V(...d);
    const shade = (0.75 + rng() * 0.44) * tint,
      tx = bob ? 491 + 62 * rng() : gold ? 979 + rng() * 154 : ape ? 1585 + rng() * 91 : 145 + rng() * 51;
    const ty = bob ? 23 + rng() * 47 : gold ? 604 + rng() * 13 : ape ? 518 + rng() * 38 : 66 + rng() * 110;
    // A comb or a close-cropped root stays on the head. Companion locks
    // share a weighted hinge, so the ends can swing without exposing seams.
    const loose = !crop && !gold && attach === head && D.y > 111;
    const beard = ape && loose && locks?.beard;
    const mantle = ape && attach === chest && locks?.["mantle" + Math.sign(D.x)];
    const hinge =
      tip ||
      beard ||
      mantle ||
      (loose && locks
        ? D.z < -36 && (!locks.endsLeft || Math.abs(D.x) < 44)
          ? locks.hairBack
          : D.z > 56 && (!locks.endsFront || Math.abs(D.x) < 35)
            ? locks.hairFront
            : D.x < 0
              ? locks.hairLeft
              : locks.hairRight
        : null);
    let tail;
    if (hinge && locks.endsLeft) {
      if (hinge === locks.hairFront) tail = locks.endsFront;
      else if (hinge === locks.hairBack) tail = locks.endsBack;
      else tail = D.x < 0 ? locks.endsLeft : locks.endsRight;
    }
    let startNormal = Math.abs(d[0] - a[0]) > Math.abs(d[1] - a[1]) ? new V(0, 1, 0) : new V(1, 0, 0);
    let steps = quality === 2 ? 16 : quality ? 11 : 6;
    if (bob) steps = quality === 2 ? 19 : 16;
    if (gold && !quality) steps = 9;
    if (ape && !quality) {
      // Reserve the extra rings for features which can fill the
      // portrait view. Arm and leg tufts bend much more gradually.
      if (attach === head) steps = beard ? 8 : 10;
      else if (attach === chest || typeof attach === "function") steps = 7;
      else steps = 5;
    }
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
        if (bob) bulge = (0.024 + 0.976 * Math.sin(pi * t) ** 0.56) * (1.074 - 0.381 * t);
        let ridge = 1 + 0.033 * Math.sin(angle * 7 + 0.85 * t) + 0.042 * Math.sin(angle * 3 - 0.39 * t);
        pt.copy(start)
          .addScaledVector(across, w * bulge * u)
          .addScaledVector(normal, h * bulge * v * ridge);
        if (bob) {
          const crown = 1 - smooth((pt.y - 6) / 78);
          const dome = (pt.x / 67) ** 2 + ((pt.z + 6) / 85) ** 2;
          const trim = smooth((pt.y - 87) / 91);
          pt.y += crown * (23 * dome - 13);
          pt.x *= 1 - 0.072 * trim;
          pt.z += (8 - 12 * smooth((pt.z + 33) / 64)) * trim;
          pt.addScaledVector(across, 0.25 * w * t * Math.sin(7.3 * t + tx));
        }
        if (ape) {
          const curl = Math.sin(t * 8.2 + tx) + 0.39 * Math.sin(t * 15 + ty);
          pt.addScaledVector(across, w * 0.19 * t * curl);
          pt.addScaledVector(normal, h * 0.13 * t * Math.cos(t * 9.34 + ty));
        }
        if (gold) {
          const tuft = Math.sin(6.7 * t + tx) + 0.41 * Math.sin(13.63 * t + ty);
          pt.addScaledVector(across, w * 0.31 * t * tuft);
          pt.addScaledVector(normal, h * 0.233 * t * Math.sin(9.1 * t + ty));
        }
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
        if (crop) {
          x = 1088 + 0.857 * (tx - 167) + w * (u + 0.272 * v) + 2 * t;
          y = 4 + 52 * t;
          ambient *= 0.92 + 0.134 * Math.sin(angle * 2.26 - 2 * t);
        }
        if (bob) {
          // Stay on the painted sweep all the way from part to tip.
          // Sampling a fixed column runs out into the dark background.
          x = 502 + 69 * (1 - t) ** 3 + 24 * t ** 4 + (tx - 522) * 0.383 + (u + v * 0.17) * w * 1.38;
          y = 39 + 294 * t + (ty - 23) * 0.53;
          ambient *= 0.938 + 0.161 * Math.sin(4.8 * u + tx + 2 * t);
        }
        const skin =
          typeof attach === "function"
            ? attach(pt.y)
            : hinge
              ? [beard ? locks.jawFlex : attach, hinge, smooth((t - 0.31) / 0.58)]
              : [attach];
        if (mantle) skin[2] *= smooth((Math.abs(D.x) - 88) / 109);
        if (tail) {
          skin[3] = tail;
          skin[4] = smooth((t - 0.55) / 0.39) * (0.927 - 0.51 * smooth((w - 2.5) / 5.8));
        }
        if (gold) {
          const fibre = 0.97 + 0.117 * Math.sin(9.74 * u + 1.5 * t + tx);
          ambient *= fibre * (0.69 + 0.058 * Math.sin(tx)) * (0.61 + 0.54 * smooth(t * 2.4));
        }
        if (dark || ape) {
          // Across and along the actual locks. Strands should never run
          // sideways across a curved clump or stretch over its ends.
          const fibre = tx + (u * 0.89 + 0.32 * v) * w;
          if (ape) {
            // Sample the painted beard below the chin where the flow
            // is longitudinal. It can then turn with each shoulder lock.
            const patch = front + (tx - 1630) * 0.68 + (u + 0.27 * v) * w * 1.91;
            const row = 109 + 0.56 * (ty - 518) + 73 * t;
            push(pt.x, pt.y, pt.z, patch, row, patch, row, v, fibre, t, 4, ambient, skin);
          } else push(pt.x, pt.y, pt.z, front, top + 26, back, top + 26, v, fibre, t, 2, ambient, skin);
        } else push(pt.x, pt.y, pt.z, front, top + 26, back, top + 26, v, x, y, 1, ambient, skin);
      },
    );
  }
  if (crop) {
    silverCrop(lock, head, rng);
  } else if (bob) {
    blondeBob(lock, head, rng, sweep, push, front, back);
  } else if (gold) {
    jawMane(lock, head, mandible, locks, rng);
  } else if (ape) {
    beastCoat(lock, rng, head, chest, sides);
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
        // The roots turn under the hairline before the brow.
        const fringe = 1 - 0.594 * Math.max(0, v) * smooth((y - 5) / 22);
        push(
          u * w - 6 * (1 - t),
          y,
          v * d * fringe + z,
          front,
          top,
          back,
          top,
          v,
          400 + u * w * 4.23,
          10 + 131 * t,
          1,
          0.911,
          [head],
        );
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
    partedMane(lock, head, rng);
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
