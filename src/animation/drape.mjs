import { V, smooth, lerp } from "../shared.mjs";
import { weave } from "../game/slipstream.mjs";
import { houseContact } from "./contact.mjs";

// Use the same centre lines for the wind pose and the first loose frame.
// In a tumble the tails have their own momentum instead of spinning rigidly
// with the neck. They are light enough to ignore in the body's mass.
export function silkPoint(out, s, u, v, t, speed, turn, tilt, menu, cloth) {
  const q = u * (s ? 0.73 : 1.04) * (1 - 0.06 * Math.cos(7 * v) * u ** 8),
    w = (s ? 0.098 : 0.143) * (1 - 0.24 * u);
  const gust = Math.sin(8 * q - 6 * t + s * 1.5);
  const x = 0.046 + q * (0.81 - 0.59 * speed + 0.2 * turn + Math.sin(q * 4.4 - t * 2.5 + s) * 0.084);
  const y =
    0.012 +
    v * w +
    Math.sin(11 * v + 6 * q - 3 * t) * 0.014 +
    q * (gust * 0.095 - 0.25 + 0.54 * speed + 0.18 * s);
  const z =
    -q * (0.32 + 0.52 * speed + Math.cos(q * 7.2 - 5 * t + s) * 0.08) + Math.sin(v * 5 + u * 3) * 0.022;
  out.set(
    menu ? -x : x,
    y * Math.cos(tilt) + z * Math.sin(tilt),
    z * Math.cos(tilt) - y * Math.sin(tilt) - 0.091,
  );
  return cloth ? weave(out, cloth, s, u, v, t) : out;
}
const count = 10,
  d = new V(),
  normal = new V(),
  center = new V();
const dt = 1 / 120;
export function castSilk(b, wind, velocity) {
  const neck = b.e.model.bones.neck;
  b.cloth = [0, 1].map((s) => {
    const points = [];
    for (let j = 0; j <= count; j++) {
      const p = neck.localToWorld(silkPoint(new V(), s, j / count, 0, ...wind));
      const prev = p.clone().addScaledVector(velocity, -dt * (1 - (0.78 * j) / count));
      points.push({ p, prev, grounded: false });
    }
    return { points, step: (s ? 0.705 : 0.987) / count };
  });
  b.drapeTime = b.age;
}
function keepOut(node, b, district) {
  const p = node.p;
  for (const joint of [b.head, b.neck, b.chest, b.waist]) {
    d.subVectors(p, joint.p);
    const width = joint.r + 0.035;
    if (d.lengthSq() < width * width) p.copy(joint.p).add(d.setLength(width));
  }
  node.grounded = p.y <= 0.02;
  p.y = Math.max(p.y, 0.02);
  for (const block of b.bounds) {
    const depth = houseContact(district.block(block), p, 0.02, normal);
    if (depth > 0) {
      p.addScaledVector(normal, depth);
      if (normal.y > 0.33) node.grounded = true;
    }
  }
}
export function drape(b, district) {
  if (b.age - b.drapeTime < dt * 0.5) return;
  b.drapeTime = b.age;
  const neck = b.e.model.bones.neck;
  for (const [s, { points, step }] of b.cloth.entries()) {
    const anchor = points[0].p;
    neck.localToWorld(anchor.set(0.046, 0.011, -0.091));
    for (let j = 1; j <= count; j++) {
      const node = points[j],
        { p, prev } = node;
      d.subVectors(p, prev)
        .multiplyScalar(node.grounded ? 0.58 : 0.986)
        .clampLength(0, 0.46);
      prev.copy(p);
      p.add(d);
      p.y -= 23 * dt * dt;
      if (!node.grounded) p.x += dt * dt * (1.7 + 1.3 * Math.sin(12 * b.age + j * 0.4 + s));
    }
    for (let i = 0; i < 6; i++) {
      for (let j = 1; j <= count; j++) {
        const a = points[j - 1].p,
          c = points[j].p;
        d.subVectors(c, a);
        const len = d.length();
        if (len < 1e-7) continue;
        d.multiplyScalar((1 - step / len) * (j === 1 ? 1 : 0.5));
        if (j > 1) a.add(d);
        c.sub(d);
        if (j < count) c.lerp(center.lerpVectors(a, points[j + 1].p, 0.5), 0.095);
        keepOut(points[j], b, district);
      }
    }
    // A final outward pass caps stretch on a fast change of direction.
    for (let j = 1; j <= count; j++) {
      const c = points[j].p,
        a = points[j - 1].p;
      c.copy(d.subVectors(c, a).clampLength(0, 1.045 * step)).add(a);
      keepOut(points[j], b, district);
    }
  }
}

// Generate a narrow strip through the moving points. Flatten the weave at
// contact so that its outer edge does not cut through the paving stones.
const tangent = new V(),
  across = new V(),
  up = new V(0, 1, 0),
  lateral = new V();
export function laySilk(att, inverse, neck, b, s, t) {
  const { points } = b.cloth[s];
  across.set(0, 1, 0).transformDirection(neck.matrixWorld);
  for (let i = 0; i < 35; i++) {
    const u = i / 34,
      j = Math.min(count - 1, Math.floor(u * count)),
      r = u * count - j;
    const a = points[j],
      c = points[j + 1];
    center.lerpVectors(a.p, c.p, r);
    tangent.subVectors(c.p, a.p).normalize();
    across.addScaledVector(tangent, -tangent.dot(across)).normalize();
    lateral.crossVectors(tangent, up);
    if (lateral.lengthSq() > 0.005) {
      lateral.normalize();
      if (lateral.dot(across) < 0) lateral.negate();
      across.lerp(lateral, smooth(lerp(+a.grounded, +c.grounded, r)) * 0.98).normalize();
    }
    const width = (s ? 0.098 : 0.143) * (1 - 0.24 * u);
    for (let row = 0; row < 9; row++) {
      const v = row / 8 - 0.5;
      d.copy(center).addScaledVector(across, v * width + 0.004 * Math.sin(7 * v + 8 * u - 2 * t));
      d.addScaledVector(tangent, -0.026 * Math.cos(v * 7) * u ** 8);
      d.y = Math.max(d.y, 0.009);
      d.applyMatrix4(inverse);
      att.setXYZ(i + 35 * row, d.x, d.y, d.z);
    }
  }
}
