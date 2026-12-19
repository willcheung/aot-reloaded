// A body pushes a shallow sheet of dust out ahead of the air trapped
// under it. The front moves faster than the rising plume. Gaps in the
// wave expose the actual contact point at normal play speed.
import { V, clamp, pi } from "../shared.mjs";

export function ejectDust(dust, rand, t, at, n, drift, load, radius, floor, quiet) {
  if (load < 0.38 && (!floor || radius < 0.76)) return;
  if (!floor && n.y < -0.12) return;
  const force = clamp(load + radius * 0.17, 0.52, 1.88);
  const width = Math.min(2.9, radius * 0.67);
  const angle = drift ? Math.atan2(drift.z, drift.x) : rand() * 2 * pi;
  const count = quiet ? 8 : floor ? 20 : 14;
  const yaw = Math.atan2(n.z, n.x);
  for (let i = 0; i < count; i++) {
    const a = (i + rand() * 0.83) / count;
    // On a wall, vent out of the facade instead of through the house.
    const theta = n.y > 0.45 ? angle + 2 * pi * a : yaw + (a - 0.5) * 2.75;
    const dir = new V(Math.cos(theta), 0, Math.sin(theta));
    const forward = drift ? clamp(dir.dot(drift) * 0.07, -0.5, 0.6) : 0;
    const speed = (3.42 + rand() * 3.4) * force * (1 + forward);
    const base = at.clone().addScaledVector(n, 0.21);
    base.addScaledVector(dir, width * 0.75);
    const v = dir.multiplyScalar(speed);
    if (!floor) v.y = n.y * 1.43 + rand() * 3.14 - 1.63;
    const highlight = rand();
    dust.push({
      origin: base,
      vel: v,
      start: t + rand() * 0.04,
      life: (floor ? 0.78 : 0.61) + 0.46 * rand(),
      size: (2.61 + rand() * 2.18) * Math.sqrt(force),
      factor: (floor ? 0.73 : 0.58) + rand() * 0.32,
      lift: 0.46 + rand() * (floor ? 0.78 : 1.57),
      shade: floor ? 0.52 + highlight * 0.71 : 0.83 + highlight * 0.56,
    });
  }
}

// A rolling panel chips at the advancing corner. Scatter over the
// tangent plane, deflect out of the struck face and inherit its slide.
export function skim(velocity, normal, drift, load, rand) {
  const bounce = (0.83 + rand() * 3.15) * (0.56 + load);
  velocity.addScaledVector(normal, -velocity.dot(normal));
  velocity.multiplyScalar(0.4 + 0.21 * rand()).addScaledVector(normal, bounce);
  if (drift) velocity.addScaledVector(drift, 0.39 + rand() * 0.52);
  return velocity.clampLength(0, 16);
}
