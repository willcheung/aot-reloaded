// Closest point against the house prism. In section, the roof joins the
// wall at the eave. Project onto the segment, clamping at the ridge and
// eave so a sphere can roll over either without a square invisible lip.
// The distance along the length of the house handles its gable ends.
import { clamp } from "../shared.mjs";
const { abs, max, sqrt } = Math;

export function houseContact(b, p, r, n) {
  const dx = p.x - b.x,
    dz = p.z - b.z,
    y = p.y - b.h;
  if (y >= b.rise + r || abs(dx) >= b.w * 0.5 + r || abs(dz) >= b.d * 0.5 + r) return 0;
  if (b.trunk) {
    // Distances along the cylindrical section, not a square bounding box.
    const distance = sqrt(dx * dx + dz * dz);
    if (distance >= b.radius + r) return 0;
    if (distance < 1e-7) n.set(1, 0, 0);
    else n.set(dx / distance, 0, dz / distance);
    return b.radius + r - distance;
  }
  if (b.fixture) {
    // Unlike a facade, an overhanging dormer stops above the ground.
    const bottom = b.base - p.y;
    if (bottom >= r) return 0;
    const sx = abs(dx) - b.w * 0.5,
      sz = abs(dz) - b.d * 0.5;
    if (bottom > 0) {
      n.set(Math.sign(dx) * max(0, sx), -bottom, Math.sign(dz) * max(0, sz));
      const dist = n.length();
      if (dist >= r) return 0;
      n.multiplyScalar(1 / dist);
      return r - dist;
    }
    if (bottom >= max(y, sx, sz)) {
      n.set(0, -1, 0);
      return r - bottom;
    }
  }
  let alongX = b.tower ? abs(dx) >= abs(dz) : b.axis === "x";
  const x = abs(alongX ? dx : dz),
    z = abs(alongX ? dz : dx);
  const w = (alongX ? b.w : b.d) * 0.5,
    d = (alongX ? b.d : b.w) * 0.5;
  const end = z - d,
    side = x - w;
  const incline = b.rise / w;
  const roof = y - b.rise + x * incline;
  let nx = 0,
    ny = 0,
    nz = 0,
    depth;
  if (end <= 0 && side <= 0 && roof <= 0) {
    // Inside the solid. Exit through the closest face, allowing a limb
    // which started against a wall to slide down its face.
    const inv = 1 / sqrt(1 + incline * incline);
    const plane = roof * inv;
    depth = r - max(plane, side, end);
    if (plane >= side && plane >= end) {
      nx = incline * inv;
      ny = inv;
    } else if (side > end) nx = 1;
    else nz = 1;
  } else {
    nz = max(0, end);
    if (y > 0 && roof > 0) {
      const at = clamp((x + (b.rise - y) * incline) / (1 + incline * incline), 0, w);
      nx = x - at;
      ny = y - b.rise + at * incline;
    } else nx = max(0, side);
    const dd = nx * nx + ny * ny + nz * nz;
    if (dd >= r * r || dd < 1e-17) return 0;
    const distance = sqrt(dd);
    depth = r - distance;
    nx /= distance;
    ny /= distance;
    nz /= distance;
  }
  n.set((dx < 0 ? -1 : 1) * (alongX ? nx : nz), ny, (dz < 0 ? -1 : 1) * (alongX ? nz : nx));
  return depth;
}
