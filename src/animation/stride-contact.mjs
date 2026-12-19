import { V, clamp, lerp } from "../shared.mjs";
const a = new V(),
  b = new V(),
  tip = new V(),
  d = new V();

// A vertical scout capsule against a moving, tapered link. Find the
// nearest horizontal point first, then clamp to either end cap when
// the two segments don't overlap in height. Keep tangential speed.
function repel(p, next, low, high, from, to, r0, r1) {
  d.subVectors(to, from);
  const x = next.x - from.x,
    z = next.z - from.z;
  const along = x * d.x + z * d.z;
  const planar = d.x * d.x + d.z * d.z;
  let t = clamp(along / Math.max(planar, 1e-7), 0, 1);
  let level = from.y + t * d.y;
  if (level < low || level > high) {
    t = clamp((along + (clamp(level, low, high) - from.y) * d.y) / Math.max(1e-7, d.lengthSq()), 0, 1);
    level = from.y + t * d.y;
  }
  const dy = level - clamp(level, low, high);
  const dist = lerp(r0, r1, t) + 0.312;
  const dx = x - t * d.x,
    dz = z - t * d.z;
  const across = dx * dx + dz * dz;
  if (across + dy * dy >= dist * dist) return;
  const l = Math.sqrt(across);
  const nx = l > 1e-6 ? dx / l : 1,
    nz = l > 1e-6 ? dz / l : 0;
  const push = Math.min(0.34, Math.sqrt(dist * dist - dy * dy) - l);
  next.x += nx * push;
  next.z += nz * push;
  const into = p.vel.x * nx + p.vel.z * nz;
  if (into < 0) {
    p.vel.x -= nx * into;
    p.vel.z -= nz * into;
  }
}

export function livingLegs(p, e, next) {
  const { h, model: m } = e;
  if (
    next.y + 1.78 < e.pos.y ||
    next.y > e.pos.y + h * 0.61 ||
    (next.x - e.pos.x) ** 2 + (next.z - e.pos.z) ** 2 > (h * 0.72 + 1.56) ** 2
  )
    return;
  const low = next.y + 0.312,
    high = next.y + 1.45 - 0.68 * (p.slide || 0) - 0.34 * (p.diving || 0);
  const profile = m.profile;
  const k = h / (profile.bottom - profile.top);
  const [, thigh, kneeX, knee, calfX, calf, , heel] = profile.leg;
  const [, , , , , , , , , kneeY, ankleY] = profile.joints;
  for (const side of m.sides) {
    a.setFromMatrixPosition(side.thigh.matrixWorld);
    b.setFromMatrixPosition(side.shin.matrixWorld);
    repel(p, next, low, high, a, b, thigh * k * 0.96, knee * k);
    a.setFromMatrixPosition(side.foot.matrixWorld);
    // Both the boss and street meshes swell a third of the way down
    // the shin. Follow that section in knee space, including the
    // outward shift of the muscle on a bent or airborne leg.
    tip
      .set(side.s * (calfX - kneeX), (kneeY - ankleY) * 0.32, -9)
      .multiplyScalar(m.scale)
      .applyMatrix4(side.shin.matrixWorld);
    repel(p, next, low, high, b, tip, knee * k, calf * k);
    repel(p, next, low, high, tip, a, calf * k, heel * k * 1.21);
    tip
      .set(0, -Math.max(0, profile.bottom - profile.joints[10] - heel * 1.18), heel * 2.23)
      .multiplyScalar(m.scale)
      .applyMatrix4(side.foot.matrixWorld);
    repel(p, next, low, high, a, tip, heel * k * 1.29, heel * k * 1.18);
  }
}
