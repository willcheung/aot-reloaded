import { V, clamp, smooth } from "../shared.mjs";

// At handoff from the ragdoll, keep the same collision samples on their
// animated bones. Discard the particles, constraints and scenery lists.
// Legs already have continuously swept links in livingLegs.
export function bindUpperBody(body) {
  const { bones, sides } = body.e.model;
  const lower = new Set(sides.flatMap(({ thigh, shin, foot }) => [thigh.name, shin.name, foot.name]));
  const samples = [];
  for (const { a, b, r, t } of body.contacts) {
    if (lower.has(a.name) || lower.has(b.name)) continue;
    samples.push({
      bone: bones[a.name],
      local: a.local,
      r,
      t,
      other: a !== b ? bones[b.name] : null,
      end: b.local,
      at: new V(),
    });
  }
  return samples;
}
const work = new V();
export function upperBody(e) {
  const samples = e.pose.rise.contacts;
  for (const c of samples) {
    c.at.copy(c.local).applyMatrix4(c.bone.matrixWorld);
    if (c.other) c.at.lerp(work.copy(c.end).applyMatrix4(c.other.matrixWorld), c.t);
  }
  return samples;
}

// Transfer velocity from the nape under tension. This lets the pilot
// follow a rising shoulder without adding energy when the line is slack.
export function carryFromNeck(p, e) {
  const dt = e.interval;
  const { rise } = e.pose;
  if (!rise || !(dt > 0) || p.dist >= 10.4) return;
  const neck = e.model.bones.neck,
    prev = neck.userData.previous;
  if (!prev) return;
  work.copy(e.nape);
  neck.worldToLocal(work);
  work
    .applyMatrix4(prev)
    .sub(e.nape)
    .multiplyScalar(-1 / dt)
    .clampLength(0, 39);
  const age = smooth(rise.age / 0.144);
  const tension = 1 - smooth((p.dist - 4.4) / 6);
  return work.multiplyScalar(age * tension);
}

// Push out along the shortest normal of each contact. Work on the belt
// capsule from the boots to the shoulders. The scenery sweep limits
// the correction near a wall or tree.
export function clearRising(e, point, dt) {
  const start = e.pose.rise;
  if (!start) return;
  const strength = smooth(start.age / 0.137) * (1 - smooth((start.age / start.duration - 0.87) / 0.13));
  if (!strength) return;
  const limit = dt * 45;
  const list = upperBody(e);
  const x = point.x,
    y = point.y,
    z = point.z;
  for (let i = 0; i < 2; i++)
    for (const { at, r } of list) {
      const dx = point.x - at.x,
        dz = point.z - at.z;
      const dy = clamp(at.y, point.y + 0.29, point.y + 1.51) - at.y;
      const d2 = dx * dx + dy * dy + dz * dz;
      const pad = r + 0.29;
      if (d2 >= pad * pad || d2 < 0.000001) continue;
      const scale = strength * (pad / Math.sqrt(d2) - 1);
      point.x += dx * scale;
      point.z += dz * scale;
      point.y += dy * scale;
    }
  work.set(point.x - x, point.y - y, point.z - z).clampLength(0, limit);
  point.set(x + work.x, Math.max(0, y + work.y), z + work.z);
}

// Above a shoulder, lift the trailing boot before the knee reaches
// the plate. Only a contact can change the path. Use the moving
// shoulder's normal velocity, leaving the tangent free for a cut.
const arm = new V(),
  carry = new V();
export function slideShoulder(p, e, next, dt) {
  if (e.low || p.cable === "titan" || p.ground || p.glide || p.pass || p.stun) return;
  const { vel } = p;
  const speed2 = vel.x * vel.x + vel.z * vel.z;
  if (speed2 < 100 && !(p.flightState.travel?.skim > 0.08)) return;
  const m = e.model;
  const r = m.profile.arm[1] * m.scale * m.root.scale.y + 0.435;
  for (const side of m.sides) {
    arm.setFromMatrixPosition(side.arm.matrixWorld);
    const x = next.x - arm.x,
      z = next.z - arm.z;
    const y = next.y + 0.962 - arm.y;
    if (Math.abs(x) > 13 + r || Math.abs(z) > 13 + r || y < -r * 0.39) continue;
    const prev = side.arm.userData.previous;
    if (e.interval > 1e-5 && prev) {
      carry
        .setFromMatrixPosition(prev)
        .sub(arm)
        .multiplyScalar(-1 / e.interval)
        .clampLength(0, 14);
    } else carry.setScalar(0);
    const vx = vel.x - carry.x,
      vz = vel.z - carry.z;
    const t = -(x * vx + z * vz) / Math.max(1, vx * vx + vz * vz);
    if (t > -0.066 && t < 0.237 && y > 0 && speed2 > 121) {
      const across = Math.hypot(x + t * vx, z + t * vz);
      const above = y + t * (vel.y - carry.y - 11.5 * t);
      const below = smooth((r + 0.87 - above) / 0.64);
      const lateral = smooth((r + 0.56 - across) / 0.79);
      p.brush = Math.max(p.brush, smooth((0.237 - t) / 0.132) * lateral * below);
    }
    if (y >= r) continue;
    // The chest leads the buckle in a fast, horizontal dive. Resolve
    // the forward end first when its profile protrudes past the belt.
    const reach = ((p.flightState.travel?.skim || 0) * 0.463) / Math.sqrt(Math.max(speed2, 1));
    const ahead = vel.x * reach,
      forward = vel.z * reach;
    for (let lead = reach ? 1 : 0; lead >= 0; --lead) {
      const margin = r - lead * 0.154;
      work.set(
        next.x - arm.x + ahead * lead,
        next.y + 0.962 - arm.y + lead * 0.162,
        next.z - arm.z + forward * lead,
      );
      const d = work.length();
      if (d >= margin || d < 1e-5) continue;
      work.divideScalar(d);
      next.addScaledVector(work, Math.min(margin - d, dt * 41));
      vel.addScaledVector(work, Math.max(0, work.dot(carry) - work.dot(vel)));
    }
  }
}

// A taut high line can carry a scout onto a Titan's chest. Spend
// part of the inward speed on the step up the breastplate instead
// of holding the belt against the chest at full forward speed.
export function runUp(p, e, nx, nz, height) {
  const v = p.vel;
  if (p.cable !== "roof" || p.ground || p.stun || v.y < 2 || e.low || p.pass) return;
  const climb = smooth((height - e.pos.y - e.h * 0.43) / (e.h * 0.13));
  const inward = -(nx * v.x + nz * v.z);
  if (!climb || inward < 0.01) return;
  const press = Math.min(1, (height - e.heart.y + 3.9) * 0.68);
  // Below the chest there's no lift to redirect. A square impact
  // also has no lateral speed, which makes the ratio below undefined.
  if (press <= 0) return;
  const loading = climb * press;
  const change = inward * 0.31 * loading;
  const side = nz * v.x - nx * v.z;
  // A shallow brush spends most of that energy turning the corner.
  // The gain in lateral speed must never cost more than we removed.
  const available = change * (2 * inward - change);
  const lateral = available / (Math.hypot(side, Math.sqrt(available)) + Math.abs(side));
  const around = Math.min(0.073 * change, lateral) * clamp(side / 3, -1, 1);
  v.x += nx * change + nz * around;
  v.z += nz * change - nx * around;
  const lift = available - around * (2 * side + around);
  v.y = Math.hypot(v.y, Math.sqrt(Math.max(0, lift)) * 0.545);
  p.brush = Math.max(p.brush, loading * smooth((height - e.heart.y + 2.9) / 1.8));
}
