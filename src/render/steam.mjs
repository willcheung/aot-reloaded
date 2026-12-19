// Four banks of heated air vent from the Colossal's sides. Use a stable
// time base for advection. Multiplying world time by a changing windup
// value used to make the whole cloud jump later in a match.
import { smooth, pi, V } from "../shared.mjs";

export function steamFlow(e) {
  if (e?.id !== "colossal" || !e.hp || !e.wind) return 0;
  const action = e.smash || 0;
  const charge = 0.45 * smooth(e.wind);
  const release = 0.55 * smooth(action / 0.36);
  return (charge + release) * (1 - smooth((action - 0.54) / 0.46));
}

export function ventColumns(owner, t, flow, start, count, clouds, position, tint, study, forest, eye) {
  const { root, fallen } = owner;
  const center = fallen?.heart ?? root.position;
  const r = root.scale.y * 1.8;
  const w = fallen ? 0 : flow;
  const base = (study ? 0.034 : 0.195) * (forest ? 0.45 : 1);
  const c = Math.cos(root.rotation.y),
    s = Math.sin(root.rotation.y);
  const cameraX = eye ? eye.x - center.x : 0;
  const cameraZ = eye ? eye.z - center.z : 0;
  const length = Math.max(0.001, Math.hypot(cameraX, cameraZ));
  for (let j = 0; j < count; j++) {
    const i = start + j;
    const { phase, shift, drift } = clouds[i];
    const high = (j & 2) !== 0;
    const side = j & 1 ? 1 : -1;
    const q = (phase + t * (high ? 0.48 : 0.34)) % 1;
    const curl = shift + q * 9 + 0.42 * t;
    const upper = high ? 0.56 : 0.045;
    const rise = q * (high ? 0.48 : 0.56) + w * 0.24 * q * q;
    const band = side * ((high ? 0.179 : 0.159) + q * 0.065 + w * (0.016 + q * 0.158));
    const dx = band + 0.04 * Math.sin(curl) + 0.04 * q * q;
    const dz = (high ? -0.048 : 0.011) + 0.049 * (drift - 3) + 0.064 * q * Math.cos(curl);
    const y = fallen ? 0.025 + q * 0.375 : upper + rise + 0.021 * (drift - 3);
    const size = r * (0.122 + 0.148 * q + w * (0.042 + 0.172 * q));
    position.setXYZW(
      i,
      center.x + r * (dx * c + dz * s),
      center.y + r * y,
      center.z + r * (dz * c - dx * s),
      size,
    );
    // Thin only foreground eddies in front of the mouth and chest.
    // Keep the full silhouette of the jets above and to either side.
    const x = dx * c + dz * s,
      z = dz * c - dx * s;
    const front = smooth((x * cameraX + z * cameraZ) / (0.19 * length));
    const off = Math.abs(x * cameraZ - z * cameraX) / length;
    const clear = smooth(off / 0.317);
    const mask = 1 - 0.82 * front * (1 - clear) * (1 - smooth((y - 0.93) / 0.19));
    const alpha = mask * (base + (high ? 0.76 : 0.62) * w) * Math.sin(pi * q);
    tint.setXYZW(i, 1.14 - 0.18 * q, 1.008 - 0.068 * q, 0.889 + 0.05 * q, alpha);
  }
}

const cloud = new V();

// A rising wall of condensation expands just behind the low pressure
// ring. Submit into the same instanced puff buffer as the ground dust.
export function vaporRing(origin, r, u, smoke, reduced) {
  if (u <= 0 || u >= 1) return;
  const count = reduced ? 16 : 48;
  const force = smooth(u / 0.07) * (1 - smooth((u - 0.29) / 0.71));
  for (let j = 0; j < count; j++) {
    const a = (2 * pi * j) / count;
    const drift = Math.sin(13.77 * j);
    const radius = r * (1 - (1 - u) ** 2) * (0.92 + 0.084 * drift);
    cloud.set(
      origin.x + radius * Math.sin(a),
      origin.y + r * (0.061 + u * (0.283 + 0.196 * drift)),
      origin.z + radius * Math.cos(a),
    );
    smoke.add(
      cloud,
      r * (0.165 + u * 0.44 + 0.081 * drift),
      1.07,
      1.012,
      0.899,
      force * (reduced ? 0.25 : 0.395) * (0.97 + 0.21 * drift),
    );
  }
}
