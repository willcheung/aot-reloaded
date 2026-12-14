import { Matrix4, Quaternion } from "three";
import { V, smooth, sat } from "../shared.mjs";

const local = new Matrix4(),
  inverse = new Quaternion();
const direction = new V(),
  target = new V(),
  across = new V(),
  delta = new V(),
  gust = new V();
const air = [new V(), new V(), new V()],
  sky = new V();
const samples = 34;
const points = () => Array.from({ length: samples + 1 }, () => ({ p: new V(), edge: new V() }));

function newSilk(m) {
  const { head, chest, spine, neck } = m.bones;
  return {
    paths: [points(), points()],
    bounds: [
      [head, 0.15],
      [neck, 0.111],
      [chest, 0.194],
      [spine, 0.155],
      ...m.sides.map((s) => [s.arm, 0.088]),
    ].map(([bone, r]) => ({ bone, r, center: new V() })),
    weight: 0,
  };
}

// Sweep two inextensible ribbons through the recent air velocities.
// Work in the moving neck frame so an inversion doesn't invert the wind.
// No previous rendered pose is required when pausing or replaying.
export function streamers(m, f, t) {
  if (!f) return;
  const strength = smooth((f.wind[1].length() - 0.75) / 9.8);
  if (strength <= 0) return;
  const cloth = (m.silk ??= newSilk(m));
  cloth.weight = strength;
  const { neck } = m.bones;
  m.bones.hips.updateWorldMatrix(true, true);
  local.copy(neck.matrixWorld).invert();
  neck.getWorldQuaternion(inverse).invert();
  for (const { bone, center } of cloth.bounds)
    center.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(local);
  for (let i = 0; i < 3; i++) air[i].copy(f.wind[i]).negate().applyQuaternion(inverse);
  sky.set(0, 1, 0).applyQuaternion(inverse);
  for (const [s, path] of cloth.paths.entries()) {
    const length = s ? 0.745 : 1.045;
    const step = length / samples;
    path[0].p.set(0.046, 0.012 - 0.019 * s, -0.091);
    path[0].edge.set(0, 1, 0);
    direction.set(0.55 - 0.27 * s, 0.18, -0.83).normalize();
    for (let i = 1; i <= samples; i++) {
      const u = i / samples,
        prev = path[i - 1],
        q = path[i];
      const phase = u * length * 1.65;
      const j = Math.floor(phase);
      gust.lerpVectors(air[j], air[j + 1], phase - j);
      const speed = gust.length();
      const wave = 11.7 * u - 11 * t + 2.74 * s;
      target
        .copy(gust)
        .addScaledVector(sky, Math.min(6.8, speed * 0.19) - 1.6 + speed * 0.39 * Math.sin(wave));
      target.normalize();
      target.x += 0.17 * Math.cos(wave * 0.62) + 0.21 * (1 - u);
      target.z -= (0.36 + 0.73 * smooth(target.z + 0.36)) * (1 - smooth(u * 1.76));
      // A few segments leave the collar tangentially before they can
      // blow around the shoulders. Bend away from the head and jacket.
      direction.lerp(target, 0.11 + 0.38 * smooth(u * 3.7)).normalize();
      for (const b of cloth.bounds) {
        delta.subVectors(prev.p, b.center);
        const r = delta.length();
        if (r > b.r + 0.103 || r < 0.00001) continue;
        delta.multiplyScalar(1 / r);
        const k = smooth((b.r + 0.078 - r) / 0.09);
        direction.addScaledVector(delta, k * (Math.max(0, -delta.dot(direction)) + 0.14));
      }
      if (direction.lengthSq() < 0.0001) direction.set(0.77, 0, -0.56);
      direction.normalize();
      q.p.copy(prev.p).addScaledVector(direction, step);
      // Parallel transport across the centre line. A fixed world up
      // vector flips the fabric by 180 degrees at the top of a roll.
      across.copy(prev.edge).addScaledVector(direction, -direction.dot(prev.edge));
      if (across.lengthSq() < 0.001) across.set(1, 0, 0).cross(direction);
      q.edge
        .copy(across)
        .normalize()
        .applyAxisAngle(direction, (s ? 0.064 : -0.051) * Math.sin(5 * u - 6.4 * t));
    }
  }
  return cloth;
}
const fabric = new V(),
  height = new V();
export function weave(out, cloth, s, u, v, t) {
  const f = sat(u) * samples,
    j = Math.min(samples - 1, Math.floor(f));
  const prev = cloth.paths[s][j],
    next = cloth.paths[s][j + 1];
  height.lerpVectors(prev.edge, next.edge, f - j);
  const w = (s ? 0.098 : 0.143) * (1 - 0.24 * u);
  fabric
    .lerpVectors(prev.p, next.p, f - j)
    .addScaledVector(height, w * v + 0.006 * Math.sin(8 * v + 6 * u - 5 * t));
  fabric.addScaledVector(delta.subVectors(prev.p, next.p).normalize(), 0.047 * Math.cos(7 * v) * u ** 8);
  return out.lerp(fabric, cloth.weight);
}
