const { min, max } = Math;
// A short track through the measured positions, with continuous tangents
// even when a render frame covers several simulation ticks.
export function through(out, hist, i, field, t) {
  const a = hist[max(i - 1, 0)],
    b = hist[i],
    c = hist[i + 1],
    d = hist[min(hist.length - 1, i + 2)];
  const span = b.t - c.t;
  const s = 1 - t,
    left = (t * s * s * span) / max(0.001, a.t - c.t),
    right = (s * t * t * span) / max(0.001, b.t - d.t);
  return out
    .lerpVectors(b[field], c[field], t * t * (3 - 2 * t))
    .addScaledVector(c[field], left)
    .addScaledVector(a[field], -left)
    .addScaledVector(d[field], -right)
    .addScaledVector(b[field], right);
}
