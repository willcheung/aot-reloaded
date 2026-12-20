import { strokeWeight, turnPhase } from "../game/flight.mjs";
import { Euler, Quaternion } from "three";
import { V, clamp, deltaAngle, lerp, decay, smooth } from "../shared.mjs";

const { sin, cos, abs, atan2, hypot, tanh } = Math;
const sight = new V();
const bearing = (v) => atan2(v.x, -v.z);
const elevation = (v) => atan2(v.y, hypot(v.x, v.z));

// A moving landmark, independent of the camera. The eyes take it first.
// Unless she is watching a target, look ahead along the flight tangent
// and lower the gaze in time to pick out the next foothold.
export function spotStep(p, e, input, dt) {
  const f = p.flightState;
  if (!f || !dt) return;
  const s = (f.spot ??= {
    yaw: f.yaw,
    pitch: 0,
    rate: 0,
    nod: 0,
    eye: f.yaw,
    lift: 0,
    lock: 0,
    weight: 0,
    steer: 0,
  });
  const { vel: v } = p;
  const speed = hypot(v.x, v.z);
  s.root = Math.PI - p.yaw;
  s.steer = lerp(s.steer, input.x || 0, decay(14, dt));
  const drift = smooth((speed - 2) / 14);
  let yaw = f.yaw + 0.86 * drift * clamp(deltaAngle(f.yaw, bearing(v)), -1, 1);
  const scan = deltaAngle(yaw, p.view);
  // Don't turn all the way back towards the enemy just because a lock
  // camera is following it over the shoulder.
  const reach = p.free ? 0.53 : lerp(0.31, 0.13, drift);
  yaw += clamp(scan, -1.37, 1.37) * reach * (1 - smooth((abs(scan) - 2.13) / 0.86));
  yaw += 0.32 * s.steer * f.weight;
  let pitch = clamp(atan2(v.y, Math.max(8, speed)) * 0.57, -0.52, 0.24);
  if (p.free) pitch = lerp(pitch, p.pitch, 0.33);
  const ground = Math.max(f.preparation || 0, f.brake || 0, f.descent || 0);
  pitch = lerp(pitch, -0.48, ground);
  let lock = 0;
  const shot = p.cable === "roof";
  const [left, right] = p.roof;
  if (shot && (left || right)) {
    let age = p.hookTime;
    if (left && right) {
      sight.lerpVectors(left.line?.guide ?? left, right.line?.guide ?? right, 0.5);
    } else {
      const a = left || right;
      age = a.line?.age ?? age;
      sight.copy(a.line?.guide ?? a);
    }
    sight.sub(p.pos);
    sight.y -= 1.49;
    // Spot the new hold. Once the arc is carrying her past it, spot
    // the exit before the shoulders finish coming around.
    lock = (1 - smooth((age - 0.21) / 0.24)) * smooth((sight.length() - 1) / 4);
  } else if (e?.hp && (p.cable === "titan" || p.ready || p.pass || (!p.free && p.ground))) {
    sight.copy(p.zone ? p.zonePoint : e.nape).sub(p.pos);
    sight.y -= 1.53;
    lock = smooth((sight.length() - 0.62) / 1.86);
    if (p.ground && !p.ready && !p.cable) lock *= 0.65;
    // An orbit can carry her across a shoulder faster than she can
    // look back. Follow the body's chosen side of the turn until
    // the neck appears on that side again.
    const rear = smooth((abs(deltaAngle(f.yaw, bearing(sight))) - 1.24) / 1.03);
    yaw += rear * deltaAngle(yaw, f.yaw + 0.068 * f.turn);
    lock *= 1 - rear;
  }
  if (lock) {
    let aim = deltaAngle(yaw, bearing(sight));
    if (shot && abs(aim) > 2.7 && !!left !== !!right) aim = abs(aim) * (right ? 1 : -1);
    yaw += lock * aim;
    pitch = lerp(pitch, clamp(elevation(sight), -0.68, 0.46), lock);
  }
  // Spot the exit before the loaded leg has finished turning. A live
  // target and an interrupted step keep their own gaze timing.
  const pivot = f.cutback || f.setoff;
  const lead = pivot && !pivot.cancel && !lock ? smooth(pivot.age / 0.044) * pivot.lock : 0;
  if (lead) yaw += lead * deltaAngle(yaw, pivot.spot);
  s.lock = lerp(s.lock, lock, decay(15, dt));
  // Continuous acceleration with bounded speed. Integrate on simulation
  // ticks, so a look-ahead or a backward seek has no render history.
  const yawGap = deltaAngle(s.yaw, yaw);
  s.rate = lerp(s.rate, clamp(26 * yawGap, -12.1, 12.1), decay(35, dt));
  if (lead) {
    const speed = pivot.start ? 31 : 22;
    s.rate = lerp(s.rate, clamp(yawGap / dt, -speed, speed), lead);
  }
  s.nod = lerp(s.nod, clamp(21 * (pitch - s.pitch), -5, 5), decay(36, dt));
  s.yaw += dt * s.rate;
  s.pitch += dt * s.nod;
  const sweep = (17 + 15 * lead) * dt;
  s.eye += clamp(deltaAngle(s.eye, yaw) * decay(66, dt), -sweep, sweep);
  s.lift = lerp(s.lift, pitch, decay(52, dt));
  const gap = abs(deltaAngle(f.yaw, s.yaw));
  s.front = lerp(s.front ?? 1, shot ? 1 : 1 - smooth((gap - 1.27) / 1.22), decay(21, dt));
  s.weight = lerp(s.weight, p.stun ? 0 : 1, decay(20, dt));
}

const base = new Quaternion(),
  move = new Quaternion(),
  baseNeck = new Quaternion(),
  neckPart = new Quaternion(),
  orientation = new Euler(0, 0, 0, "YXZ");
const up = new V(0, 1, 0),
  target = new V(),
  across = new V();
const ray = (out, yaw, pitch) => out.set(sin(yaw) * cos(pitch), sin(pitch), -cos(yaw) * cos(pitch));

// Aim in rib-cage space so the shoulders can turn underneath a fixed
// gaze. Share the angle between the lower neck and the base of the skull.
// Folded and inverted phases keep the authored chin tuck. Blend back
// into visual tracking as the next surface comes into view.
export function spotPose(bones, f, eyes) {
  const s = f?.spot;
  if (!s) {
    eyes?.set(0, 0);
    return;
  }
  const { hips, spine, chest, neck, head } = bones;
  base
    .setFromAxisAngle(up, s.root)
    .multiply(hips.quaternion)
    .multiply(spine.quaternion)
    .multiply(chest.quaternion);
  const upright = across.copy(up).applyQuaternion(base).y;
  base.invert();
  across.copy(up).applyQuaternion(base);
  ray(target, s.yaw, s.pitch).applyQuaternion(base);
  const side = target.x * (1.38 - 0.34 * target.z);
  const pitch = -elevation(target);
  // Keep the chin with the tuck until the feet have gone over.
  // Looking back through a changing horizon fights the flip.
  const a = f.action;
  const tuck =
    a?.exit?.roll && a.launch === "flip"
      ? (1 - smooth((turnPhase(a) - 0.54) / 0.32)) *
        (a.cancel == null ? 1 : 1 - smooth((a.age - a.cancel) / 0.14))
      : 0;
  const arc = Math.max(tuck, strokeWeight(a), strokeWeight(f.outgoing));
  const flip = (f.travel?.tuck || 0) * (f.travel?.weight || 0);
  const facing =
    s.front *
    (1 - smooth(flip * 1.45)) *
    (1 - arc) *
    (0.72 + 0.28 * target.z) *
    smooth((upright + 0.6) / 1.21);
  const w = s.weight * facing * (0.53 + 0.23 * f.weight + 0.17 * s.lock);
  // Keep a portion of the bracing and impact pose even in a full turn.
  const yaw = 1.23 * tanh(side / 1.23);
  const nod = clamp(pitch, -0.97, 0.69);
  const lean = clamp(0.63 * atan2(-across.x, Math.max(0.33, across.y)), -0.29, 0.29);
  neckPart.setFromEuler(orientation.set(0.49 * nod, 0.42 * yaw, 0.39 * lean));
  move.setFromEuler(orientation.set(nod, yaw, lean)).premultiply(baseNeck.copy(neckPart).invert());
  neck.quaternion.slerp(neckPart, w);
  head.quaternion.slerp(move, w);
  // A fast runner looks out under the brow while the ribs drive
  // the stride. Resolve the remaining error in skull space: every
  // foot strike moves both the pelvis and the base of the neck.
  const sprint = Math.max(f.run, f.cutback?.drive || 0, f.cutback?.load || 0);
  const run = smooth((sprint - 0.61) / 0.37) * (1 - smooth(f.weight * 1.9)) * s.weight * facing;
  if (run > 0.001) {
    const sightline = clamp(0.74 * s.pitch - 0.196 + 0.14 * s.lock, -0.24, 0.31);
    ray(target, s.yaw, sightline)
      .applyQuaternion(base)
      .applyQuaternion(move.copy(neck.quaternion).invert())
      .applyQuaternion(move.copy(head.quaternion).invert());
    const settle = clamp(-elevation(target), -0.16, 0.21) * run;
    const align = clamp(target.x, -0.16, 0.16) * run;
    neck.rotateX(0.29 * settle);
    head.rotateX(0.58 * settle);
    head.rotateY(0.54 * align);
  }
  // Keep looking across the loaded hip as the shoulders bank under
  // a nape line. Solve the remaining angle in skull space. Leave the
  // final few degrees to the eyes and ease off before the blade draw.
  const swing = f.travel?.orbit?.value;
  if (swing) {
    const effort = Math.max(swing.x, swing.y, swing.z);
    const lock = effort * f.weight * s.weight * s.lock * (1 - arc) * (1 - flip);
    if (lock > 0.001) {
      ray(target, s.yaw, s.pitch)
        .applyQuaternion(base)
        .applyQuaternion(move.copy(neck.quaternion).invert())
        .applyQuaternion(move.copy(head.quaternion).invert());
      const turn = lock * clamp(target.x, -0.49, 0.49);
      const lift = lock * clamp(-elevation(target), -0.234, 0.201);
      neck.rotateY(0.33 * turn);
      head.rotateY(0.48 * turn);
      neck.rotateX(0.34 * lift);
      head.rotateX(0.45 * lift);
    }
  }
  if (!eyes) return;
  ray(target, s.eye, s.lift)
    .applyQuaternion(base)
    .applyQuaternion(move.copy(neck.quaternion).invert())
    .applyQuaternion(move.copy(head.quaternion).invert());
  eyes.set(facing * tanh(target.x * 3.4), facing * tanh(target.y * 4.5));
}
