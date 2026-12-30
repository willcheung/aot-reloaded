import { V, decay, deltaAngle, lerp, smooth, clamp } from "../shared.mjs";
import { Woodland, gates, startPoint, featherRadius } from "../world/woodland.mjs";
import { resetBalance } from "../animation/acrobatics.mjs";
import { alarmGate } from "./campaign.mjs";
import { breakLine } from "./traversal.mjs";

export const goals = [18, 22, 30];
export function flightTime(s) {
  const centis = Math.round(100 * s);
  return (
    Math.floor(centis / 6000) +
    ":" +
    String(Math.floor(centis / 100) % 60).padStart(2, "0") +
    "." +
    String(centis % 100).padStart(2, "0")
  );
}
export const medal = (seconds) =>
  ["Gold", "Silver", "Bronze"][goals.findIndex((time) => seconds <= time)] || "Complete";
export function recordFor(data) {
  if (!Array.isArray(data) || data.length !== gates.length) return null;
  return data.every((s, i) => Number.isFinite(s) && s > (data[i - 1] || 0)) ? data : null;
}
export function activeGate(t) {
  return gates[Math.min(t.index, gates.length - 1)];
}
export function setupTrial(g, splits) {
  g.district = new Woodland();
  g.remaining = 0;
  const t = (g.trial = {
    index: 0,
    finishAt: g.story?.rematch ? alarmGate : gates.length,
    clock: 0,
    started: false,
    splits: [],
    record: recordFor(splits),
    previous: new V(),
    contact: new V(),
    axis: new V(),
    reach: new V(),
    distance: 0,
    ready: false,
    slings: 0,
    night: g.night,
    feathers: 0,
    draft: 0,
    burst: 0,
    armed: 0,
    late: 0,
    cooldown: 0,
    last: -5,
    hit: false,
    manual: 0,
    resets: 0,
    top: 0,
    radius: g.night ? 4.04 : 5.32,
    nodes: [new V(), new V()],
  });
  g.p.pos.copy(startPoint);
  g.p.surface = g.p.floor = startPoint.y;
  aim(g);
  t.previous.copy(g.p.pos);
  t.previous.y += 0.99;
}
function aim(g) {
  const { trial: t, p } = g,
    a = activeGate(t);
  const d = t.reach.subVectors(a.center, p.pos);
  d.y -= 0.99;
  t.distance = d.length();
  p.dist = t.distance;
  t.axis.copy(d).normalize();
  for (let j = 0; j < 2; j++) t.nodes[j].copy(a.center).addScaledVector(a.right, (j ? 1 : -1) * t.radius);
}
function recover(g) {
  const { trial: t, p } = g;
  breakLine(p);
  resetBalance(p);
  p.pos.copy(t.index ? gates[t.index - 1].center : startPoint);
  if (t.index) p.pos.y -= 0.99;
  p.ground = !t.index;
  p.air = t.index ? 1 : 0;
  p.surface = p.floor = g.district.surface(p.pos.x, p.pos.z, 0.29);
  p.vel.setScalar(0);
  p.dash = p.boost = p.cd = p.grip = p.lean = 0;
  t.manual = t.burst = t.armed = t.late = t.cooldown = t.draft = g.combo = 0;
  t.ready = t.hit = false;
  t.last = -5;
  if (t.started) {
    if (!g.practice) t.clock += 1.5;
    t.resets++;
    g.emit("rewind", p.pos);
  }
  aim(g);
  p.view = p.yaw = Math.atan2(t.axis.x, -t.axis.z);
  p.pitch = 0;
}
export function beginTrialStep(g, input, dt) {
  const { trial: t, p } = g;
  if (input.rewind) recover(g);
  if (
    !t.started &&
    (input.hook ||
      input.left ||
      input.right ||
      input.pin ||
      input.jump ||
      input.dash ||
      Math.hypot(input.x, input.z) > 0)
  )
    t.started = true;
  t.burst = Math.max(0, t.burst - dt);
  t.draft = Math.max(0, t.draft - dt);
  t.cooldown = Math.max(0, t.cooldown - dt);
  t.armed = Math.max(0, t.armed - dt);
  t.late = Math.max(0, t.late - dt);
  if (t.started && p.gas > 0 && input.strike && !t.cooldown) {
    if (t.late) sling(g);
    else if (t.ready) t.armed = 0.405;
    t.cooldown = 0.415;
  }
  t.previous.copy(p.pos);
  t.previous.y += 0.99;
  // The two anchors frame each approach. Looking away overrides the
  // follow assist until the player has left the mouse still on a held line.
  if (p.free && (input.dx || input.dy)) t.manual = 1.45;
  else t.manual = Math.max(0, t.manual - dt);
  const moving = p.vel.length();
  const lead = smooth((11 - t.distance) / 11);
  const a = activeGate(t);
  const direction = t.axis
    .clone()
    .lerp(a.dir, lead * 0.85)
    .normalize();
  if (moving > 5) direction.lerp(p.vel.clone().normalize(), 0.28);
  const yaw = Math.atan2(direction.x, -direction.z);
  const pitch = clamp(Math.atan2(direction.y, Math.hypot(direction.x, direction.z)) * 0.73, -0.78, 0.86);
  if (!p.free || (p.hookAssist && p.gas > 0 && input.hook && !t.manual)) {
    const slew = decay(6.9, dt);
    p.view += deltaAngle(p.view, yaw) * slew;
    p.pitch = lerp(p.pitch, pitch, slew);
  }
}
export function gateReel(g, p, input, dt) {
  const t = g.trial,
    gate = activeGate(t);
  if (p.roof[0] !== t.nodes[0]) {
    p.cable = "roof";
    p.hookTime = 0;
    p.roof[0] = t.nodes[0];
    p.roof[1] = t.nodes[1];
    g.emit("grapple", gate.center);
  }
  p.hookTime += dt;
  const speed =
    p.scout.speed *
    (20.5 +
      input.z * 5.7 +
      Math.min(5, g.combo * 0.92) +
      (t.burst ? 10.8 : p.boost ? 8.2 : 0) +
      10 * smooth(t.draft * 3));
  // Approach under tension, preserving sideways velocity. Releasing at
  // the rim lets momentum carry through the centre into the next arc.
  const dir = t.axis.clone();
  const exit = smooth((5.1 - t.distance) / 5.1);
  if (dir.dot(gate.dir) > 0.06) dir.lerp(gate.dir, exit * 0.68).normalize();
  const wish = dir.multiplyScalar(speed).addScaledVector(gate.right, 13 * input.x * p.scout.agility);
  // Give a requested turn clearance above the launch lane. Redirect the
  // existing pull upward, never add speed or skip the gate's crossing test.
  if (p.flightState.bankRequest && p.pos.y - p.floor < 3.15) {
    wish.y = Math.max(wish.y, 18);
    wish.setLength(speed);
  }
  const pull = decay(7.45 + Math.min(4.2, 16 / Math.max(t.distance, 0.1)), dt);
  const side = p.vel.dot(gate.right);
  p.vel.lerp(wish, pull);
  p.lean = lerp(p.lean, clamp(0.09 * side + input.x, -1, 1), decay(8, dt));
}
function sling(g) {
  const { p, trial: t } = g;
  t.slings++;
  t.late = t.armed = 0;
  t.hit = true;
  t.burst = 0.64;
  g.combo++;
  g.bestCombo = Math.max(g.bestCombo, g.combo);
  p.boost = 0.35;
  if (p.vel.length() > 1) p.vel.setLength(Math.min(47, p.vel.length() + 7.5));
  g.emit("sling", p.pos, g.combo);
}
// Intersect the swept harness path with the actual tilted aperture.
// A glancing near miss, a gate behind this one or sitting on the rim never scores.
const offset = new V();
export function crosses(gate, from, to, radius, contact = new V()) {
  const a = offset.subVectors(from, gate.center).dot(gate.dir);
  const b = offset.subVectors(to, gate.center).dot(gate.dir);
  if ((a > 0 && b > 0) || (a < 0 && b < 0) || a === b) return -1;
  const u = a / (a - b);
  return contact.lerpVectors(from, to, u).distanceToSquared(gate.center) <= radius * radius ? u : -1;
}
export function endTrialStep(g, dt) {
  const { trial: t, p } = g,
    gate = activeGate(t);
  if (!t.started) return;
  t.clock += dt;
  t.top = Math.max(t.top, p.vel.length());
  const now = t.reach.copy(p.pos);
  now.y += 0.99;
  const fraction = crosses(gate, t.previous, now, t.radius, t.contact);
  if (fraction >= 0) {
    const instant = t.clock - dt * (1 - fraction);
    t.last = g.time;
    t.hit = false;
    t.splits.push(instant);
    t.index++;
    // Collect exactly at the intersection, not when the camera passes it.
    // These give a tailwind, so the stopwatch still shows real flight time.
    if (t.night && gate.feather && t.contact.distanceToSquared(gate.feather) < featherRadius ** 2) {
      t.feathers++;
      t.draft = 1.24;
      p.vel.lerp(gate.dir.clone().multiplyScalar(Math.min(51, p.vel.length() + 14)), 0.76);
      g.emit("feather", gate.feather, t.feathers);
    }
    if (t.armed && p.gas > 0) sling(g);
    else {
      t.late = 0.114;
      g.emit("gate", gate.center, t.index);
    }
    breakLine(p);
    if (t.index === t.finishAt) {
      t.clock = instant;
      g.result = "finished";
      g.emit("won", gate.center);
      return;
    }
  }
  if (t.late === 0 && !t.hit && t.index) g.combo = 0;
  aim(g);
  t.ready =
    p.gas > 0 && t.distance < Math.max(4.5, p.vel.length() * 0.285) && p.vel.dot(t.axis) > 1 && !t.cooldown;
}
