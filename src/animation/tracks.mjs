// Compile nonuniform, shape-preserving cubic Hermite keys once. Sampling is
// stateless so a 120 Hz simulation, a reverse seek and a render agree.
// Keys are [time, value, optionalVelocity]. Units belong to the caller.
export function curve(keys, { loop = false } = {}) {
  if (!Array.isArray(keys) || keys.length < 2) throw new RangeError("A curve needs at least two keys");
  const n = keys.length - 1;
  const times = new Float64Array(n + 1);
  const values = new Float64Array(n + 1);
  const widths = new Float64Array(n);
  const slopes = new Float64Array(n);
  for (let i = 0; i <= n; i++) {
    const [time, value, speed] = keys[i];
    if (!Number.isFinite(time) || !Number.isFinite(value) || (speed !== undefined && !Number.isFinite(speed)))
      throw new TypeError("Keys must contain finite numbers");
    times[i] = time;
    values[i] = value;
    if (!i) continue;
    if (time <= times[i - 1]) throw new RangeError("Key times must increase");
    widths[i - 1] = time - times[i - 1];
    slopes[i - 1] = (value - values[i - 1]) / widths[i - 1];
  }
  const start = times[0],
    end = times[n],
    duration = end - start;
  const first = keys[0][2],
    last = keys[n][2];
  if (loop && (values[0] !== values[n] || (first !== undefined && last !== undefined && first !== last)))
    throw new RangeError("Loop endpoints must agree");
  function tangent(i) {
    const seam = !i || i === n;
    if (seam && loop && (first ?? last) !== undefined) return first ?? last;
    if (keys[i][2] !== undefined) return keys[i][2];
    if (seam && !loop) return 0;
    const a = i ? i - 1 : n - 1;
    const b = i === n ? 0 : i;
    if (slopes[a] * slopes[b] <= 0) return 0;
    // Weighted harmonic mean prevents overshoot near a short hold or
    // reversal, including across the seam of a looping stride.
    const u = 2 * widths[b] + widths[a],
      v = widths[b] + 2 * widths[a];
    return (u + v) / (u / slopes[a] + v / slopes[b]);
  }
  const coefficients = new Float64Array(3 * n);
  let prev = tangent(0);
  for (let i = 0; i < n; i++) {
    const next = tangent(i + 1),
      delta = values[i + 1] - values[i];
    const left = widths[i] * prev,
      right = widths[i] * next;
    coefficients[i * 3] = left;
    coefficients[i * 3 + 1] = 3 * delta - 2 * left - right;
    coefficients[i * 3 + 2] = left + right - 2 * delta;
    prev = next;
  }
  return function sample(t) {
    if (loop && (t < start || t >= end)) t -= duration * Math.floor((t - start) / duration);
    if (t <= start) return values[0];
    if (t >= end) return values[n];
    let lo = 0,
      hi = n;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (t < times[mid]) hi = mid;
      else lo = mid;
    }
    const k = lo * 3,
      x = (t - times[lo]) / widths[lo];
    return values[lo] + x * (coefficients[k] + x * (coefficients[k + 1] + x * coefficients[k + 2]));
  };
}

// Supply a scratch object to sample without any per-frame allocation.
export function motionTrack(channels, options) {
  const names = Object.keys(channels);
  const samplers = names.map((name) => curve(channels[name], options));
  return function sample(t, out = {}) {
    for (let i = 0; i < names.length; i++) out[names[i]] = samplers[i](t);
    return out;
  };
}
