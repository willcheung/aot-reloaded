import { V, clamp, decay, smooth } from "../shared.mjs";

const { cos, sin } = Math;

// Both the swivelling hip guides and the drawn wires target these
// sockets. Physics tracks a single centre of pull between them.
export function pinPair(pair, p, e) {
  const k = smooth((Math.abs(p.angle) - 1.32) / 1.32);
  for (let i = 0; i < 2; i++) {
    if (p.zone) pair[i].copy(p.zonePoint);
    else if (e.fall || e.pose?.rise || !e.collar || !e.pins) pair[i].copy(e.nape);
    else pair[i].lerpVectors(e.collar[i], e.pins[i], k);
  }
  return pair;
}

const harness = new V(),
  span = new V();

// The harness turns under the two grapple pins. Choose the pairing
// that keeps the strands uncrossed. Hold the previous assignment
// when looking edge on, so the two pins cannot trade every frame.
export function swapPins(starts, sockets, previous) {
  const alignment = harness.subVectors(starts[1], starts[0]).dot(span.subVectors(sockets[1], sockets[0]));
  return Math.abs(alignment) > 0.065 ? alignment < 0 : previous;
}

// Side and aimed hooks share a pressure regulator, but each spool
// pays out separately. A new hook cannot inherit the other side's load.
export function rigLine(p, anchor, side) {
  const bearing = anchor.clone().sub(p.pos);
  bearing.y -= 0.91;
  const range = bearing.length();
  bearing.y = 0;
  if (bearing.lengthSq() < 1) bearing.setScalar(0);
  else bearing.normalize();
  const muzzle = p.pos.clone();
  muzzle.x += 0.16 * sin(p.yaw) - 0.26 * side * cos(p.yaw);
  muzzle.z -= 0.16 * cos(p.yaw) + 0.26 * side * sin(p.yaw);
  muzzle.y += 0.91;
  anchor.line = {
    bearing,
    muzzle,
    axis: new V(),
    closest: range,
    age: 0,
    stalled: 0,
    duration: 0.52 + range / 22,
    flight: clamp(0.014 + range / 810, 0.026, 0.083),
    catch: 0,
    load: 0,
    length: range,
    slack: 0,
  };
  return anchor;
}

// Solve along a strand only. The clutch pays out under a sharp reversal,
// then the reel takes up slack before it can pull. The solver cannot
// brake a faster inward pass or change its tangential momentum.
export function drawLine(line, velocity, range, speed, dt, rate = 9.5) {
  if (!(dt > 0)) return 0;
  const t = line.age - line.flight;
  line.catch = smooth(t / 0.05);
  if (t <= 0) {
    line.length = range;
    line.slack = line.load = 0;
    return 0;
  }
  const extension = range - line.length;
  line.length = clamp(line.length - speed * Math.min(t, dt), range - 0.83, range + 1.15);
  line.slack = Math.max(0, line.length - range);
  const along = velocity.dot(line.axis);
  const correction = speed - along + 2.6 * Math.max(0, extension);
  const impulse =
    line.slack > 0 || along >= speed ? 0 : clamp(correction * decay(rate, dt), 0, 320 * dt) * line.catch;
  line.load = impulse / (320 * dt);
  return impulse;
}

// A hook has a flight clock of its own. Titan pins and gate posts
// follow moving sockets and use the pilot's shared launch clock.
export function hookTravel(anchor, p) {
  const line = anchor.line;
  return line?.flight ? Math.min(1, line.age / line.flight) : smooth(p.hookTime / 0.132);
}

// Distance along the rope where it touches a roof edge or trunk.
// Compute once per rendered strand. The pilot can sample it directly
// for close-range socket clearance, even in a physics-only simulation.
export function guideFraction(start, guide, anchor) {
  if (!guide) return 1;
  const a = start.distanceTo(guide);
  return a / Math.max(1e-6, a + guide.distanceTo(anchor));
}

// Sample a strand between the moving hip socket and the flying hook.
// u follows the visible cable, so 1 is always the bolt, even before
// contact. No accumulated simulation state is needed when seeking.
export function cablePoint(out, start, anchor, p, u, time, side, fraction) {
  const q = hookTravel(anchor, p),
    line = anchor.line;
  const bend = line?.guide;
  if (bend) {
    const f = fraction ?? guideFraction(start, bend, anchor);
    if (u >= f) return out.lerpVectors(bend, anchor, (u - f) / Math.max(1e-7, 1 - f));
    u /= f;
    anchor = bend;
  }
  const source = line?.muzzle ?? start;
  // Leave from the animated barrel, even in a full tuck. Once the bolt
  // is clear, its world path is independent of further body rotation.
  const release = (1 - q) * smooth(2 * q);
  const x = (anchor.x - start.x) * q + (source.x - start.x) * release;
  const y = (anchor.y - start.y) * q + (source.y - start.y) * release;
  const z = (anchor.z - start.z) * q + (source.z - start.z) * release;
  out.set(start.x + x * u, start.y + y * u, start.z + z * u);
  if (u <= 0 || u >= 1) return out;
  const length = Math.hypot(x, y, z);
  // Approximate the sag of a shallow parabola from paid-out length.
  const slack = bend ? 0 : (line?.slack ?? 0);
  const bow = Math.min(0.6 + 0.025 * length, Math.sqrt(0.375 * length * slack));
  const load = line?.load ?? q;
  const arc = 4 * u * (1 - u);
  const elapsed = line?.age ?? p.hookTime;
  const ring = Math.max(0, elapsed - (line?.flight ?? 0.132));
  const pulse = bend ? 0.004 : 0.006 + 0.095 * Math.exp(-14 * ring);
  const drift = (0.15 + 0.09 * (1 - load)) * (1 - q) * q;
  const wave = pulse * sin(46 * time - 11 * u + side) + drift;
  const xy = arc * (0.7 * wave + 0.14 * bow);
  out.x -= side * cos(p.yaw) * xy;
  out.z -= side * sin(p.yaw) * xy;
  out.y += arc * (0.33 * wave - 0.018 - bow - 0.014 * length * (1 - q));
  return out;
}

// Keep the end of each departing line on the simulation clock. The
// same data drives the returning hook and the guide in the harness.
// A renderer starting halfway through a release needs no earlier draw.
const launch = new V();
export function followHooks(f, p, dt) {
  const titan = p.cable === "titan" && f.sockets;
  const manual = p.cable === "roof";
  if (!manual && !titan && !f.takeup) return;
  const pair = (f.takeup ??= [null, null]);
  if (titan) {
    const span = launch.subVectors(titan[1], titan[0]);
    const alignment = -cos(f.yaw) * span.x - sin(f.yaw) * span.z;
    if (Math.abs(alignment) > 0.16) f.reversePins = alignment < 0;
  }
  for (let i = 0; i < 2; ++i) {
    const anchor = manual ? p.roof[1 - i] : titan ? titan[f.reversePins ? 1 - i : i] : null;
    if (!anchor) {
      const spool = pair[i];
      if (!spool) continue;
      spool.age += dt;
      if (spool.age >= spool.duration + 0.12) pair[i] = null;
      continue;
    }
    const spool = (pair[i] ??= { tip: new V(), guide: new V() });
    const s = 2 * i - 1;
    const guide = anchor.line?.guide;
    spool.bent = !!guide;
    if (guide) spool.guide.copy(guide);
    spool.age = 0;
    // For a tap, start retraction where the dart actually got to.
    // Its launch point is independent of any subsequent turn.
    launch.copy(p.pos);
    launch.x -= 0.18 * s * cos(f.yaw);
    launch.z -= 0.18 * s * sin(f.yaw);
    launch.y += 1.04;
    cablePoint(spool.tip, launch, anchor, p, 1, 0, s);
    const length = guide
      ? launch.distanceTo(guide) + guide.distanceTo(spool.tip)
      : launch.distanceTo(spool.tip);
    spool.duration = rewindTime(length);
  }
}

export const rewindTime = (length) => clamp(0.048 + 0.002 * length, 0.055, 0.132);
