import { V, smooth, lerp, deltaAngle, decay } from "../shared.mjs";

// Compose the two silhouettes on a diagonal. Shift the camera alongside
// the wire instead of rotating the horizon with the somersault. Place
// before the normal boom collision checks, reframe afterwards.
export function diveFrame() {
  const forward = new V(),
    right = new V(),
    up = new V(),
    eye = new V(),
    look = new V(),
    lane = new V();
  let weight = 0,
    heading = 0,
    side = 1,
    approach = 0;
  // Open the sight line during the ascent. Compose the pilot and neck
  // separately before the roll starts, while the player can still steer.
  function lineUp(cam, anchor, point, p, guided, fov, dt) {
    const joining = p.pass?.drive?.high && p.pass.age <= 0.55;
    const follow = guided && point && (p.order?.high || joining);
    // A hard bank changes the reel direction immediately. Keep the
    // lens on the original shoulder as this shot blends away.
    if (!approach) side = p.dir;
    const target = follow ? smooth(p.hookTime / 0.52) : 0;
    approach = point ? Math.max(Math.min(target, approach + dt * 4), approach - 6 * dt) : 0;
    if (!approach || !point) return;
    const portrait = smooth((1.62 - cam.aspect) / 1.08);
    const x = point.x - anchor.x,
      z = point.z - anchor.z;
    const angle = Math.atan2(x, -z) - side * (0.57 - 0.39 * portrait);
    const pitch = Math.atan2(anchor.y - point.y, Math.hypot(x, z)) + 0.19;
    orient(angle, pitch);
    const depth = 5.55 + portrait * 2.18;
    const half = depth * Math.tan((Math.PI * fov) / 360);
    eye
      .copy(anchor)
      .addScaledVector(forward, -depth)
      .addScaledVector(right, side * half * (0.41 - 0.25 * portrait) * Math.min(cam.aspect, 1.85))
      .addScaledVector(up, half * 0.21);
    cam.position.lerp(eye, approach);
    eye.copy(cam.position);
  }
  function orient(angle, pitch) {
    forward.set(Math.sin(angle) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(angle) * Math.cos(pitch));
    right.set(Math.cos(angle), 0, Math.sin(angle));
    up.crossVectors(right, forward);
  }
  function place(cam, anchor, action, guided, yaw, fov, dt, manual) {
    const a = action?.drive?.overhead && action.cancel == null ? action : null;
    const left = a ? a.duration - a.age : 0;
    // Continue only a shot that began while guided. A manual look or
    // a new command gets the ordinary camera back within a few frames.
    const followOut = weight > 0 && a?.exit && !manual;
    const goal =
      a && (guided || followOut)
        ? smooth(a.age / (a.drive.high ? 0.52 : 0.38)) * smooth((left + 0.36) / 0.4)
        : 0;
    weight = Math.max(goal, weight - dt * (manual ? 12 : 4.6));
    if (!a) weight = 0;
    if (!weight) return;
    const portrait = smooth((1.62 - cam.aspect) / 1.08);
    const high = smooth((a.age - 0.08) / 0.48) * smooth((left + 0.056) / 0.49);
    const tuck = smooth((a.age - 0.12) / 0.25) * smooth((0.75 - a.age) / 0.2);
    const open = smooth((a.age - 0.61) / 0.195) * smooth((1.15 - a.age) / 0.174);
    // When both heels travel together the pilot presents a very
    // narrow silhouette. Move in along the cable during the roll,
    // then give the outstretched blades room as the gas fires.
    const reach =
      a.drive.high && a.drive.style === "long"
        ? smooth((cam.aspect - 1.14) / 0.51) * smooth((a.age - 0.03) / 0.35) * smooth((left - 0.18) / 0.47)
        : 0;
    const pitch =
      0.61 +
      0.66 * high -
      0.206 * tuck -
      0.086 * open -
      0.115 * reach * smooth((a.age - 0.32) / 0.34) +
      0.075 * (1 - high) * smooth((a.age - 0.78) / 0.37);
    const pan = yaw - a.dir * (0.19 + 0.45 * high) * (1 - 0.84 * portrait);
    // Let the shoulder turn under the lens without chasing every
    // change of bearing as the nape passes close to the belt.
    const follow = smooth((a.age - 0.76) / 0.29);
    heading = follow ? heading + deltaAngle(heading, pan) * decay(lerp(26, 2.35, follow), dt) : pan;
    const strike = smooth((0.315 - left) / 0.337);
    const angle = heading + a.dir * (0.077 * open - 0.022 * tuck);
    const from = approach && a.drive.high ? 1 - weight : 0;
    if (from) lane.copy(forward);
    orient(angle, pitch);
    const fall = smooth((a.age / a.duration - 0.52) / 0.34);
    const long = a.drive.style === "long" ? 1 - portrait : 0;
    const depth = a.drive.high
      ? 6.62 - 2.05 * reach + 2.62 * portrait - 0.78 * fall - (1.66 - 0.71 * portrait - 0.5 * long) * strike
      : 3.18 +
        long * 0.64 * strike +
        portrait * 0.65 * tuck +
        2.72 * fall +
        portrait * 2.64 +
        1.66 * tuck -
        strike * (2.09 - 0.78 * portrait) +
        0.62 * smooth((0.012 - left) / 0.087);
    const half = depth * Math.tan((Math.PI * fov) / 360);
    const pass = smooth((0.19 - left) / 0.215);
    const x =
      a.dir *
      (lerp(a.drive.high ? 0.44 : 0.54, 0.43, fall) +
        (0.088 - 0.081 * long) * tuck -
        0.32 * pass -
        0.082 * reach) *
      (1 - portrait * 0.72);
    // The long dive extends both feet below the belt and reaches
    // down with the trailing blade. Leave room under that diagonal.
    const low = (0.135 + 0.068 * tuck) * long;
    const y =
      0.22 + 0.16 * high + 0.16 * tuck - 0.168 * open - 0.18 * pass - low - (a.drive.high ? 0.1 * tuck : 0);
    eye
      .copy(anchor)
      .addScaledVector(forward, -depth)
      .addScaledVector(right, half * x * Math.min(cam.aspect, 1.85))
      .addScaledVector(up, half * y);
    cam.position.lerp(eye, weight);
    if (from) {
      eye.copy(cam.position);
      forward.lerp(lane, from).normalize();
    }
  }
  function aim(cam, focus) {
    if (!weight && !approach) return;
    const scale = focus.distanceTo(cam.position);
    look.subVectors(cam.position, eye);
    const clear = 1 - smooth(look.length() / 1.9);
    look.copy(cam.position).addScaledVector(forward, scale);
    focus.lerp(look, Math.max(weight, approach) * clear);
  }
  return {
    lineUp,
    place,
    aim,
    get weight() {
      return weight;
    },
    reset() {
      weight = approach = 0;
    },
  };
}
