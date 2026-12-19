import { sole, solePoint } from "./scout-sole.mjs";
import { Quaternion } from "three";
import { V, clamp, decay, lerp, smooth, pi } from "../shared.mjs";
import { roofFrame } from "../world/shingles.mjs";
import { reach } from "./reach.mjs";

// Capture the roof that actually stopped the scout on this tick. Both
// boots can be on different pitches of that roof. Never use the building
// across a gap just because a toe projects past the eave.
const surfaceHit = { support: null };

// During a stationary turn the gaze leads. Let one sole stay planted
// until the other has swung around and taken the weight. These headings
// live on the physics clock, independently of the render frame rate.
function turnInPlace(g, f, still, dt) {
  const yaw = f.yaw;
  const turn = (g.turn ??= { angle: [yaw, yaw], weight: 0, age: 0, step: -1, lift: 0 });
  turn.weight = lerp(turn.weight, still ? 1 : 0, decay(still ? (f.gatherStep ? 28 : 14) : 24, dt));
  if (!still && turn.weight < 0.005) {
    turn.angle.fill(yaw);
    turn.step = -1;
    turn.lift = 0;
    return;
  }
  const angle = turn.angle;
  if (turn.step < 0 && still) {
    const left = yaw - angle[1],
      right = yaw - angle[0];
    const side =
      Math.abs(left - right) < 0.025 ? (left < 0 ? 1 : 0) : Math.abs(left) > Math.abs(right) ? 1 : 0;
    if (Math.abs(yaw - angle[side]) > (Math.abs(left - right) > 0.16 ? 0.13 : 0.31)) {
      turn.step = side;
      turn.start = angle[side];
      turn.age = 0;
      turn.duration = lerp(0.216, 0.128, smooth(Math.abs(f.turn) / (f.gatherStep ? 3.4 : 7.5)));
    }
  }
  if (turn.step >= 0) {
    const s = turn.step;
    const t = (turn.age = Math.min(1, turn.age + dt / turn.duration));
    angle[s] = lerp(turn.start, yaw, smooth(t));
    turn.lift = Math.sin(pi * t) ** 2;
    if (t >= 1) turn.step = -1;
  }
  // A very fast mouse turn can outrun the second step. Release the
  // heel and pivot on the toe before the planted knee can twist.
  for (let i = 0; i < 2; i++) angle[i] = yaw + clamp(angle[i] - yaw, -0.91, 0.91);
}
export function sampleFooting(p, district, dt, input) {
  const ground = (p.flightState.footing ??= { dx: 0, dz: 0, pitchX: 0, pitchZ: 0, support: 0 });
  const { x, y, z } = p.pos;
  // Keep a low contact plane through a quick skid or lift-off. The
  // planted solver below controls alignment on stable pitched roofs.
  // The lower bound also follows flat streets and the forest floor.
  const approach =
    !p.ground &&
    !p.cable &&
    !p.pass &&
    !p.stun &&
    p.vel.y < -1.5 &&
    y >= p.surface &&
    y - p.surface < 0.34 - 0.095 * p.vel.y;
  const contact = p.ground && !p.pass && !p.stun && !p.flightState.skim;

  if (ground.previous) {
    const transition = ground.previous;
    transition.age += dt;
    if (transition.age >= 0.068) ground.previous = null;
  }
  const planted =
    p.ground && !p.pass && !p.skate && !p.stun && Math.abs(y - p.surface) < 0.11 && !district.trunks;
  ground.stack = null;
  let tileLift = 0,
    tileSlope = 0;
  if (planted || (!district.trunks && (approach || (contact && p.skate)))) {
    surfaceHit.support = null;
    if (p.surface > 0.01) district.surface(x, z, 0.29, surfaceHit);
    const b = surfaceHit.support;
    if (planted && b?.fixture === "chimney") ground.stack = b;
    if (b?.rise) {
      const cx = x - b.x,
        cz = z - b.z;
      // Two adjacent roofs may have opposite normals even where the
      // collision surfaces meet exactly. Transfer load across both soles.
      if (
        (ground.pitchX || ground.pitchZ) &&
        ground.support > 0.45 &&
        (Math.abs(ground.dx - cx) > 0.86 || Math.abs(ground.dz - cz) > 0.86)
      ) {
        const { dx, dz, cap, pitchX, pitchZ, tileSlope } = ground;
        ground.previous = { dx, dz, cap, pitchX, pitchZ, tileSlope, age: 0 };
      }
      ground.dx = cx;
      ground.dz = cz;
      // Limit the first change in pitch when one foot steps from a
      // flat patch onto a steep face of a damaged roof.
      const rate = (approach ? 32 : 21) * dt;
      const dx = b.tower || b.axis === "x" ? Math.min(1.1, (2 * b.rise) / b.w) : 0;
      const dz = b.tower || b.axis === "z" ? Math.min(1.1, (2 * b.rise) / b.d) : 0;
      ground.pitchX += clamp(dx - ground.pitchX, -rate, rate);
      ground.pitchZ += clamp(dz - ground.pitchZ, -rate, rate);
      ground.cap = b.rise;
      // Only an intact clay pitch carries this shell. Its overhang spreads
      // the same rise over a longer run than the collision prism. Sample
      // the actual supporting house even inside the capsule's edge margin.
      if (b.axis && !b.rubble && !(b.stage >= 2)) {
        const { half, width, ridge, swap, angle } = roofFrame(b);
        const across = Math.abs(b.axis === "x" ? cx : cz);
        // city.js centres the 144 mm slab 25 mm below the roof plane.
        ground.tileFace = 0.072 / Math.cos(angle) - 0.025;
        const skin = b.h + b.rise * (1 - across / half) + ground.tileFace;
        tileLift = Math.max(0, skin - p.surface);
        tileSlope = 1 - width / (2 * half);
        ground.tileX = swap ? half : ridge * 0.5;
        ground.tileZ = swap ? ridge * 0.5 : half;
      }
    } else {
      // Roll off the old pitch for a few frames when the downhill boot
      // reaches a level deck. The upper body is still carrying its load.
      const settle = Math.exp(-dt * 23);
      ground.pitchX *= settle;
      ground.pitchZ *= settle;
      if (ground.pitchX + ground.pitchZ < 0.001) ground.pitchX = ground.pitchZ = 0;
    }
  }
  // Start loading the airborne foot as this face approaches. An
  // uphill crossing can close the gap faster than a vertical drop.
  let target = contact ? 1 : 0;
  if (approach && !p.flightState.skim) {
    const speed =
      -p.vel.y +
      Math.max(
        0,
        -p.vel.x * Math.sign(ground.dx) * ground.pitchX,
        -p.vel.z * Math.sign(ground.dz) * ground.pitchZ,
      );
    target = 1 - smooth((y - p.surface) / (0.084 * speed));
  }
  ground.load ??= target;
  ground.load += clamp(target - ground.load, -15 * dt, 24 * dt);
  // Track the visual offset on the simulation clock. A takeoff, a new
  // supporting roof or a section breaking loose must not snap the rig.
  ground.tileLift ??= 0;
  ground.tileSlope ??= 0;
  ground.tileLift += clamp(tileLift * ground.load - ground.tileLift, -3.2 * dt, 4 * dt);
  ground.tileSlope += clamp(tileSlope * ground.load - ground.tileSlope, -1.4 * dt, 1.4 * dt);

  turnInPlace(
    ground,
    p.flightState,
    (planted || (district.trunks && p.ground && !p.pass && !p.skate && !p.stun)) &&
      (!p.land || (ground.stack && p.land >= 0.72 * p.impactDuration)) &&
      !p.flightState.action &&
      !p.recoil &&
      p.flightState.weight < 0.04 &&
      p.flightState.run < (p.flightState.gatherStep ? 0.19 : 0.07) &&
      Math.hypot(p.vel.x, p.vel.z) < 0.45,
    dt,
  );
  const mark = ground.stack || p.flightState.aimStack;
  // Read the pot before contact. A fresh hook or a broken cap drops
  // the target immediately, while the knee blends back into travel.
  if (mark) ground.landingSite = mark;
  const peak = mark && !p.swing && !p.cable && !p.kick && !input?.x && !input?.z;
  if (ground.stack) ground.seat = p.land ? p.land / p.impactDuration : 1;
  else if (p.flightState.aimStack || !ground.balance) ground.seat = 0;
  ground.balance = clamp((ground.balance || 0) + (peak ? 10 : -12) * dt, 0, 1);
  if (!ground.balance) ground.landingSite = null;
  const release = p.flightState.push?.release ?? 1;
  ground.support = lerp(ground.support, planted ? 1 : 0, decay(planted ? 31 : 23 * release, dt));
}

const up = new V(0, 1, 0),
  forward = new V(),
  pole = new V(),
  hip = new V();
const normal = new V(),
  align = new Quaternion(),
  flat = new Quaternion(),
  parent = new Quaternion();
const point = new V(),
  axis = new V(),
  direction = new Quaternion();
const oldHip = new Quaternion(),
  oldKnee = new Quaternion();
function slopeDepth(g, x, z) {
  return Math.min(g.cap, Math.max(Math.abs(x + g.dx) * g.pitchX, Math.abs(z + g.dz) * g.pitchZ));
}
export function groundHeight(g, x, z) {
  if (!g || !(g.pitchX || g.pitchZ)) return 0;
  const level = clamp(slopeDepth(g, 0, 0) - slopeDepth(g, x, z), -0.46, 0.61);
  if (!g.previous) return level;
  const last = clamp(slopeDepth(g.previous, 0, 0) - slopeDepth(g.previous, x, z), -0.46, 0.61);
  return lerp(last, level, smooth(g.previous.age / 0.068));
}
function endHeight(z, q, scale, g, x, v) {
  point.set(0, -0.127, z).applyQuaternion(q).multiplyScalar(scale);
  return groundHeight(g, x + point.x, v + point.z) - point.y;
}
const boots = [-1, 1].map(() => ({ goal: new V(), q: new Quaternion(), weight: 0 }));

// Compute both sole contacts first. Lower the pelvis enough to reach
// the downhill boot, then solve both knees without scaling either leg.
export function conformFeet(m, p, action) {
  const f = p.flightState;
  const g = f?.footing;
  if (!g || Math.max(g.support, g.turn?.weight || 0) < 0.001) return;
  const slope = Math.max(g.pitchX, g.pitchZ);
  const stand =
    (1 - (f.cadence?.weight || 0)) *
    (1 - smooth(f.run / 0.79)) *
    (1 - smooth(action / 0.39)) *
    (1 - smooth(f.weight / 0.42)) *
    (1 - f.unplant);
  const strength =
    smooth(Math.max(g.support, g.turn?.weight || 0)) * (1 - (p.slide || 0)) * (1 - smooth(f.weight / 0.74));
  const stepping = f.gatherStep?.weight || (f.setoff ? f.setoff.fade : 0);
  const blend = strength * Math.max(stand * (1 - stepping), smooth(slope / 0.17));
  if (blend < 0.001) return;
  const root = m.root;
  const scale = root.scale.y;
  const running = smooth(f.run);
  const fast = running * smooth((Math.hypot(p.vel.x, p.vel.z) - 11) / 14);
  const ridge = running * smooth((slope - 0.29) / 0.69);
  // A facade can stop one axis immediately. Keep the raised knee on
  // its incoming arc until the boot has rolled back down the slope.
  const drift = f.wind?.[0] ?? p.vel;
  const cross = Math.max(Math.abs(g.pitchX * drift.x), Math.abs(g.pitchZ * drift.z));
  const crest = cross > 4 ? running * smooth((cross - 4) / 8) * (1 - smooth(slopeDepth(g, 0, 0) / 0.86)) : 0;
  let drop = 0;
  const turn = g.turn;
  const pivot = turn ? smooth(turn.weight) * stand : 0;
  const load = pivot && turn.step >= 0 ? (turn.step ? 1 : -1) * turn.lift * pivot : 0;
  m.bones.hips.position.x -= 0.047 * load;
  m.bones.hips.position.y -= 0.03 * Math.abs(load);
  for (const side of m.sides) {
    const { foot, shin, thigh, s } = side;
    const sample = boots[s === 1 ? 1 : 0],
      { goal, q } = sample;
    foot.getWorldPosition(goal);
    foot.getWorldQuaternion(q);
    let lift = 0;
    if (pivot) {
      const index = s === 1 ? 1 : 0;
      const heading = pi - turn.angle[index];
      if (index === turn.step) lift = turn.lift * pivot;
      forward.set(s * (0.148 + 0.046 * lift), 0, s * 0.025).applyAxisAngle(up, heading);
      goal.x = lerp(goal.x, p.pos.x + forward.x * scale + (g.insetX || 0), pivot);
      goal.z = lerp(goal.z, p.pos.z + forward.z * scale + (g.insetZ || 0), pivot);
      q.slerp(flat.setFromAxisAngle(up, heading + s * 0.14), pivot);
    }
    const x = goal.x - p.pos.x,
      z = goal.z - p.pos.z;
    const rise = groundHeight(g, x, z);
    // Average over one sole width, so the ankle rolls over a ridge
    // instead of snapping when its centre crosses the peak.
    const radius = 0.148 + 0.15 * ridge + 0.21 * fast;
    const spanX = groundHeight(g, x - radius, z) - groundHeight(g, x + radius, z);
    const spanZ = groundHeight(g, x, z - radius) - groundHeight(g, x, z + radius);
    normal.set(spanX, 2 * radius, spanZ).normalize();
    forward.set(0, 0, 1).applyQuaternion(q);
    flat.setFromAxisAngle(up, Math.atan2(forward.x, forward.z));
    q.slerp(flat, stand);
    align.setFromUnitVectors(up, normal);
    q.premultiply(align);
    // At toe-off the pivot moves from heel to forefoot. Use the lower
    // end of the real boot instead of forcing the ankle to a fixed Y.
    const contact = Math.max(
      endHeight(-0.04, q, scale, g, x, z),
      endHeight(0.117, q, scale, g, x, z),
      endHeight(0.038, q, scale, g, x, z),
    );
    const swing = Math.max(0, goal.y - p.pos.y - 0.128 * scale);
    const low = p.pos.y + contact + lift * 0.106;
    const free = smooth(swing / 0.31) * (1 - stand);
    const height = lerp(low, Math.max(low, goal.y + Math.max(0, rise) * 0.66), free);
    const weight =
      blend *
      (1 - 0.51 * crest) *
      (1 - free * 0.86 * smooth((goal.y - low) / (0.13 + 0.16 * ridge + 0.23 * fast)));
    sample.weight = weight;
    goal.y += clamp(height - goal.y, -0.267 + 0.13 * ridge, 0.51 - 0.31 * free * ridge);
    thigh.getWorldPosition(hip);
    const span = (shin.position.length() + foot.position.length()) * scale - 0.013;
    const horizontal = (hip.x - goal.x) ** 2 + (hip.z - goal.z) ** 2;
    const vertical = Math.sqrt(Math.max(0.001, span * span - horizontal));
    // At speed the lower tiles can drop away almost a shin length in
    // three ticks. Start yielding before the leg reaches full extension
    // so the moving knee never has to yank the pelvis down to meet it.
    const demand = hip.y - goal.y - vertical;
    const band = 0.28 * ridge;
    const ease = band > 0 ? Math.max(0, band - Math.abs(demand)) ** 2 / (4 * band) : 0;
    drop = Math.max(drop, (Math.max(0, demand) + ease) * weight);
  }
  // At speed the supporting knee yields over the ridge. Lowering
  // the pelvis the entire unreachable distance in a tick jolts the head.
  const give = 0.105 * Math.tanh(drop / 0.156);
  m.bones.hips.position.y += (crest * 0.064 - lerp(Math.min(0.164, drop), give, ridge)) / scale;
  for (const leg of m.sides) {
    const { goal, q, weight } = boots[leg.s === 1 ? 1 : 0];
    pinBoot(leg, goal, q, weight, 0.021 + 0.058 * ridge + 0.08 * crest, 0.123);
  }
}

// Transport the existing bend plane as the boot moves, with a small
// outward bias near full extension. Neither leg changes length.
export function pinBoot({ s, thigh, shin, foot }, goal, q, weight, soft, bias) {
  thigh.getWorldPosition(hip);
  shin.getWorldPosition(pole).sub(hip);
  axis.subVectors(goal, hip).normalize();
  foot.getWorldPosition(point).sub(hip).normalize();
  pole.addScaledVector(point, -pole.dot(point)).applyQuaternion(direction.setFromUnitVectors(point, axis));
  forward.set(s * 0.16, 0, 1).applyQuaternion(q);
  pole.addScaledVector(forward, bias).normalize();
  oldHip.copy(thigh.quaternion);
  oldKnee.copy(shin.quaternion);
  reach(thigh, shin, foot, goal, 1, pole, soft);
  thigh.quaternion.slerp(oldHip, 1 - weight);
  shin.quaternion.slerp(oldKnee, 1 - weight);
  shin.getWorldQuaternion(parent);
  foot.quaternion.slerp(direction.copy(parent).invert().multiply(q), weight);
}

// A roof can cross from one pitch to the other in a few ticks.
// Raise the trailing boot early and let the leading heel settle gradually.
// On one pitched face height = pitch * (abs(dx) - abs(dx + offset)).
// The peak is at dx + offset = 0. Allow 5 metres of lift per second.
function crestHeight(base, dx, offset, pitch, speed) {
  const rate = Math.abs(speed * pitch);
  if ((dx + offset) * offset <= 0 || rate <= 5) return base;
  const until = Math.abs((dx + offset) / speed);
  const peak = Math.min(0.61, Math.abs(offset) * pitch) - 5 * until;
  return lerp(base, Math.max(base, peak), smooth((rate - 5) / 5));
}

// Both endpoints of a blend can be supported while the interpolated
// ankle arcs below the street. Test the heel, ball and cap after the
// final body transform and lift only the ankle that crosses the plane.
export function supportBoots(m, p) {
  const f = p.flightState;
  if (!f || !p.pos) return;
  const g = f.footing;
  const hold = g?.load ?? (p.ground ? 1 : 0);
  if (!hold) return;
  // A crest may pass below the scout without taking her weight.
  // Increase the uphill correction as soon as a boot bears on it.
  const grade = 1 - 0.48 * (1 - (g?.support || 0)) ** 2;
  const drift = f.wind?.[0] ?? p.vel;
  const scale = m.root.scale.y;
  for (const leg of m.sides) {
    const { foot, s, toeFlex } = leg;
    const { goal, q } = boots[s === 1 ? 1 : 0];
    foot.getWorldPosition(goal);
    if (goal.y > p.pos.y + 0.205 + (g?.pitchX || g?.pitchZ ? 0.62 : 0)) continue;
    foot.getWorldQuaternion(q);
    let load = 0;
    for (const sample of sole) {
      solePoint(point, sample, toeFlex);
      point.applyQuaternion(q).multiplyScalar(scale).add(goal).sub(p.pos);
      let h = groundHeight(g, point.x, point.z);
      if (g?.pitchX && !g.pitchZ) h = crestHeight(h, g.dx, point.x, g.pitchX, drift.x);
      if (g?.pitchZ && !g.pitchX) h = crestHeight(h, g.dz, point.z, g.pitchZ, drift.z);
      if (g?.ridge) h += g.ridge(g, point.x, point.z);
      load = Math.max(load, h * grade - point.y);
    }
    if (load < 0.0001) continue;
    // The edge can skim the roof before the whole sole takes weight.
    // Let it brush the surface without a full knee bend on that tick.
    const brush = Math.min(0.014, load) * smooth(hold / 0.2);
    const amount = lerp(brush, Math.min(0.32, load), hold) * smooth(load / 0.005);
    goal.y += amount;
    pinBoot(leg, goal, q, 1, 0, 0.001 * smooth(amount / 0.04));
  }
}
