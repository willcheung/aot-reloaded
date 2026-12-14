import { CatmullRomCurve3 } from "three";
import { V, pi, smooth, clamp, lerp } from "../shared.mjs";

import { socket, gripDigits, seatPad } from "../animation/ivory.mjs";
import { gripPalm, gripRadii } from "./palm.js";

const bell = (d, w) => Math.exp(-((d / w) ** 2));
const padY = Math.cos(socket.slant),
  padZ = Math.sin(socket.slant);

export function fist({ s, hand, fingers, h, id, D, wrist, G, bodyPoint, sweep, wristStart = 0 }) {
  const grip = id === "war" && s === 1,
    open = id === "war" && s === -1,
    crystal = id === "female";
  const paint = (
    x,
    y,
    z,
    shade,
    bind,
    ice,
    u = 0,
    c = 0,
    cuff = 0,
    along = 0.59 * z + 0.077 * x,
    across = 0.148 * y,
  ) => {
    const tx = s * (D + h * (0.27 * x + 0.13 * z + 0.028));
    const ty = wrist + h * (0.084 + 0.63 * y + 0.065 * z);
    const edge = s * D + (u * 0.51 + ((2 * Math.asin(clamp(u, -1, 1))) / pi) * 0.49) * G * 0.913;
    return bodyPoint(
      s * (D + h * x),
      wrist + h * y,
      3 + h * z,
      lerp(clamp(0.58 * z + 0.23 * x, -1, 1), c, cuff),
      bind,
      lerp(shade, 0.99, cuff),
      lerp(tx, edge, cuff),
      lerp(ty, wrist + h * y, cuff),
      lerp(0.09, 1.34, cuff),
      0,
      s * D,
      grip ? 1 - cuff : crystal ? ice : id === "attack" ? 1 : 0,
      along,
      across,
    );
  };
  const seams = grip && gripPalm(wristStart, hand, G / h, sweep, paint);
  if (!grip) {
    const pad = 0.08;
    const closed = !open;
    // Model the hollow below the first knuckle, the pad at the base of
    // the thumb, and four fine tendons that disappear into the wrist.
    const palm = [
      [0, 0, G / h, (1.11 * G) / h],
      [0.18, 0.012, (1.005 * G) / h, (1.15 * G) / h],
      [0.44, 0.049, 0.62, 0.858],
      [0.72, 0.09, 0.62, 0.949],
      [1.02, pad, 0.609, closed ? 0.97 : 1.033],
      [1.27, pad, 0.611, closed ? 0.908 : 1.047],
      // On a closed fist the palm ends behind the first row of knuckles.
      // Leave the curled index and little finger on the silhouette.
      ...(closed
        ? [
            [1.46, 0.109, 0.491, 0.792],
            [1.59, 0.15, 0.319, 0.564],
            [1.67, 0.153, 0.01, 0.01],
          ]
        : [
            [1.52, pad, 0.515, 1.025],
            [1.73, pad, 0.29, 0.76],
            [1.82, pad, 0.01, 0.01],
          ]),
    ];
    sweep(
      36,
      27,
      palm,
      ([y, center, rx, rz], u, c) => {
        const z = rz * c + socket.z;
        const tendons = smooth((y - 0.1) / 0.67) * smooth((1.69 - y) / 0.42) * smooth(u * s);
        const groove = 0.5 + 0.5 * Math.cos(((z - 0.06) * 2 * pi) / 0.532);
        const base = bell(y - 0.702, 0.34) * bell(c - 0.56, 0.5) * smooth(-s * u);
        const x = center + rx * u * s * (1 + 0.125 * c * c) - 0.039 * groove * tendons - 0.185 * base;
        const shade =
          0.935 - 0.123 * tendons * groove - 0.16 * smooth((y - 0.73) / 0.58) * smooth(-s * u) + 0.14 * base;
        const weight = smooth((y * h + G) / (2 * G));
        paint(
          x,
          y,
          z,
          shade,
          [hand.parent, hand, weight],
          smooth((y - 1.19 + 0.12 * u * s) / 0.36) * smooth(s * u + 0.44),
          u,
          c,
          1 - smooth(y / 0.48),
        );
      },
      true,
    );
  }
  const radial = new V(),
    binormal = new V(),
    tangent = new V(),
    vertex = new V(),
    q = new V();
  function finger(j, points, width) {
    const thumb = j === 4,
      bone = fingers[j];
    const curve = new CatmullRomCurve3(points.map(([x, y, z]) => new V(x * s, y, z)));
    // Parallel transport round sections over the bent finger joints.
    // The long, flatter faces and shorter corners keep each knuckle readable.
    const last = curve.points.length - 1;
    const endLength = grip ? curve.points[last].distanceTo(curve.points[last - 1]) * last : 0;
    const seam = grip ? seams[j] : null;
    radial.set(1, 0, 0);
    sweep(
      seam?.ids.length ?? 18,
      seam ? 42 : 34,
      [[0], [1]],
      (_, u, c, t, angle) => {
        if (seam) t = 0.25 + 0.75 * t;
        if (grip && t > 0.8) t = 1 - 5 * (1 - t) ** 2;
        if (angle === 0) {
          curve.getPoint(t, q);
          curve.getTangent(t, tangent);
          radial.addScaledVector(tangent, -radial.dot(tangent)).normalize();
          binormal.crossVectors(radial, tangent).normalize();
        }
        const mcp = bell(t - 0.268, 0.088),
          pip = bell(t - 0.566, 0.074),
          joint = bell(t - 0.8, 0.065);
        const fold = bell(t - 0.382, 0.023) + bell(t - 0.649, 0.024) + bell(t - 0.86, 0.021);
        // A rounded pad ends perpendicular to the distal joint. Increase
        // tessellation at the tip so oblique views do not turn it into a point.
        const dome = grip ? Math.max(0, 1 - ((1 - t) * endLength) / (width * 0.94)) : 0;
        const cap =
          (grip ? Math.sqrt(1 - dome * dome) : Math.sqrt(1 - smooth((t - 0.857) / 0.143))) *
          smooth((t + 0.046) / 0.153);
        const squarish = 1 + 0.258 * u * u * c * c;
        let radius =
          width *
          cap *
          squarish *
          (0.982 - 0.193 * t + 0.142 * mcp + 0.141 * pip + 0.091 * joint - 0.044 * fold);
        const rx = (radial.x * u + binormal.x * c) * s,
          ry = radial.y * u + binormal.y * c,
          rz = radial.z * u + binormal.z * c;
        if (grip) {
          // Blend the broad pad of the thumb into the wrist and preserve
          // the plane changes at the two joints under the skin.
          const pad = padY * ry + padZ * rz;
          const back = (q.x - socket.x) * rx + (padY * (q.y - socket.y) + padZ * (q.z - socket.z)) * pad;
          const padSide = smooth((back + 0.15) / 0.52);
          if (thumb) {
            const muscle = (1 - smooth((t - 0.22) / 0.314)) * (0.122 + 0.21 * rz + 0.205 * rx);
            radius *=
              1 + muscle * padSide - 0.046 * smooth((t - 0.58) / 0.34) - 0.048 * bell(t - 0.757, 0.024);
          } else {
            const ridges = 0.067 * bell(t - 0.503, 0.056) + 0.082 * bell(t - 0.747, 0.059);
            radius *=
              1 -
              0.103 * mcp +
              (ridges - 0.057 * fold) * padSide -
              (0.061 + 0.112 * padSide) * smooth((t - 0.601) / 0.237);
          }
        }
        const nailFace = thumb ? (grip ? rz * 0.83 - rx * 0.43 - ry * 0.36 : -rx) : open ? ry : 0;
        const nail =
          smooth((nailFace - 0.66) / 0.126) * smooth((t - 0.705) / 0.053) * smooth((0.957 - t) / 0.045);
        if (grip && thumb) radius += 0.011 * nail;
        const x = q.x * s + radius * rx - (thumb && !grip ? 0.018 * nail : 0),
          y = q.y + radius * ry,
          z = q.z + 0.988 * radius * rz;
        let shade = thumb
          ? 0.855 + 0.13 * bell(t - 0.55, 0.3) + nail * 0.24 - 0.16 * fold
          : (0.955 +
              0.112 * mcp +
              0.073 * pip -
              0.123 * fold -
              0.176 * smooth((t - 0.608) / 0.29) +
              0.198 * nail) *
            (1 - 0.76 * rz ** 4);
        if (grip) {
          // Shade the contact between neighbouring fingers in the bind pose.
          const along = -padZ * ry + padY * rz;
          const crease = Math.abs(along) ** 3 * smooth((t - 0.13) / 0.26);
          const touch = smooth((t - 0.3) / 0.4);
          shade = thumb
            ? 0.711 +
              0.1 * mcp +
              0.1 * pip -
              0.182 * fold +
              nail * 0.242 +
              0.115 * rz -
              0.103 * Math.abs(rx) -
              0.18 * bell(t - 0.756, 0.024)
            : (0.805 + 0.106 * pip + 0.102 * joint - 0.31 * fold - 0.269 * touch) * (1 - 0.804 * crease);
        }
        let bind;
        if (grip) {
          const [, mid, end] = bone.release;
          const mix = (at) => smooth((t - at + 0.09) / 0.18);
          if (t < mid.at - 0.09) bind = [hand, bone.knuckle, smooth((t - 0.25) / (thumb ? 0.153 : 0.095))];
          else if (t < end.at - 0.09) bind = [bone.knuckle, bone.middle, mix(mid.at)];
          else bind = [bone.middle, bone.tip, mix(end.at)];
        } else
          bind =
            t < 0.26 || thumb
              ? [hand, bone.knuckle, smooth(t / 0.235)]
              : [bone.knuckle, bone.tip, smooth((t - 0.405) / 0.228)];
        const ice = smooth((t - (thumb ? 0.37 : 0.109)) / 0.136) * (1 - 0.32 * fold);
        vertex.set(x, y, z);
        if (seam && t < 0.38) {
          const n = seam.roots.length;
          const root = seam.roots[Math.round((angle * n) / (2 * pi)) % n];
          const f = (t - 0.25) / 0.13;
          const bank = smooth(f);
          const arc = 4 * f * (1 - f);
          vertex.x = lerp(root.x, vertex.x, bank) + (thumb ? -0.076 : 0.039 * u) * arc;
          vertex.y = lerp(root.y, vertex.y, bank) + (thumb ? 0.034 : 0.097) * arc;
          vertex.z = lerp(root.z, vertex.z, bank) + (thumb ? 0.041 : 0.014) * c * arc;
        }
        if (!grip) return paint(x, y, z, shade, bind, ice);
        seatPad(vertex);
        const join = smooth((t - 0.25) / 0.178);
        const knuckle = points[2];
        const along = lerp(
          0.59 * vertex.z + 0.077 * vertex.x,
          0.59 * knuckle[2] + 0.077 * knuckle[0] + width * (0.57 * c + 0.206 * u),
          join,
        );
        const across = lerp(0.148 * vertex.y, 0.825 * t, join);
        return paint(vertex.x, vertex.y, vertex.z, shade, bind, ice, 0, 0, 0, along, across);
      },
      seam?.ids,
    );
  }

  if (grip) {
    gripDigits.forEach((points, j) => finger(j, points, gripRadii[j]));
    return;
  }
  if (open) {
    // The free hand hangs in a loose curve. The little finger curls
    // first and the thumb rests apart from the row of fingertips.
    for (let j = 0; j < 4; j++) {
      const z = socket.z + (1.5 - j) * 0.515;
      const tip = [2.962, 3.048, 2.878, 2.557][j];
      const curl = 0.648 + j * 0.081;
      finger(
        j,
        [
          [0.132, 0.95, z * 0.71],
          [0.317, 1.295, z * 0.89],
          [0.364, 1.602 - j * 0.043, z],
          [0.311, tip * 0.68, z * 1.031],
          [0.14, tip * 0.818, z * 1.05],
          [-0.104, tip * 0.92, z * 1.112],
          [-curl * 0.622, tip * 0.976, z * 1.151],
          [-curl * 0.816, tip, z * 1.165],
          [-curl, tip - 0.008, z * 1.181],
        ],
        [0.258, 0.261, 0.247, 0.222][j],
      );
    }
    finger(
      4,
      [
        [-0.09, 0.412, 0.245],
        [-0.32, 0.592, 0.656],
        [-0.57, 0.876, 0.865],
        [-0.812, 1.21, 1.032],
        [-0.941, 1.524, 1.162],
        [-0.953, 1.778, 1.144],
        [-0.916, 2.037, 1.073],
      ],
      0.311,
    );
    return;
  }
  for (let j = 0; j < 4; j++) {
    const z = socket.z + (1.5 - j) * 0.527;
    const taper = [0.018, 0, -0.073, -0.172][j];
    const tip = -0.619;
    const spread = 0.075;
    finger(
      j,
      [
        [0.389, 0.643, z * 0.76],
        [0.514, 1.11 + taper, z * 0.97],
        [0.497, 1.536 + taper, z],
        [0.357, 1.79 + taper, z],
        [-0.133, 1.869 + taper, z],
        [tip + 0.14, 1.82 + taper * 0.71, z],
        [tip, 1.557 + taper * 0.46, z - spread * 0.5],
        [tip + 0.021, 1.149 + taper * 0.28, z - spread],
        [tip + 0.268, 1.041, z - spread],
      ],
      [0.261, 0.268, 0.261, 0.239][j],
    );
  }
  finger(
    4,
    [
      [-0.117, 0.373, 0.255],
      [-0.429, 0.608, 0.685],
      [-0.565, 0.737, 0.927],
      [-0.741, 0.957, 0.916],
      [-0.907, 1.239, 0.671],
      [-0.993, 1.41, 0.156],
      [-0.951, 1.46, -0.124],
    ],
    0.308,
  );
}
