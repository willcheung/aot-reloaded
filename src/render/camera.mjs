import { V, pi, sat, clamp, lerp, deltaAngle, decay, smooth } from "../shared.mjs";
import { horizontal, facing } from "../characters/giant.mjs";
import { riseTime } from "../animation/recovery.mjs";
import { bell } from "../world/gantry.mjs";
import { shiftTiming } from "../game/shift.mjs";
import { clearLane, downed } from "../game/zones.mjs";
const { sin, cos, min, max, abs, atan2 } = Math;
const UP = new V(0, 1, 0);
export function cameraRig(cam) {
  let detail = 0,
    yaw = 0,
    pitch = 0,
    roll = 0,
    fov = 60,
    range = 4,
    shoulder = 0.9,
    first = true,
    last = 0,
    focus = new V(),
    actual = new V(),
    previous = cam.quaternion.clone();
  let alarm = 0,
    watched,
    pan = 0,
    boom = 1,
    rise = 0,
    wide = 0;
  let assisting = false,
    rounding = false,
    squeeze = 0;
  const settle = (v, a, s, dt) => (first ? a : lerp(v, a, decay(s, dt)));
  // A prone Titan can roll right up to a wall. When the neck rises
  // the line turns much faster than the scout moves. Swing the boom
  // along that wall rather than collapsing it into the Titan's hair.
  const probe = new V(),
    lastLens = new V();
  function steerBoom(g, anchor, point, height, before, dt) {
    const { district, e } = g;
    const head = new V(0, e.model.profile.head * e.model.scale, 0).applyMatrix4(
      e.model.bones.head.matrixWorld,
    );
    const clearance = (e.h * e.model.profile.head) / (e.model.profile.bottom - e.model.profile.top);
    const sight = new V(),
      nearest = new V();
    const arm = range * cos(pitch) + height * sin(pitch);
    const lift = height * cos(pitch) - range * sin(pitch);
    // Rank the unmodified angle, the last clear angle, then a fan of
    // alternatives. The extra margin starts the turn before the corner.
    let best = Infinity,
      aim = 0;
    for (let i = 0; i <= 16; i++) {
      const offset = i === 1 ? before - yaw : (i % 2 ? -1 : 1) * Math.floor(i / 2) * 0.15;
      let cost = abs(offset);
      if (cost >= best) {
        if (i === 1) continue;
        break;
      }
      const a = yaw + offset;
      probe.set(
        anchor.x - sin(a) * arm + cos(a) * shoulder,
        max(0.65, anchor.y + lift),
        anchor.z + cos(a) * arm + sin(a) * shoulder,
      );
      if (
        district.surface(probe.x, probe.z, 0.57) + 0.32 > probe.y ||
        !clearLane(district, anchor, probe, 0.48)
      )
        continue;
      if (!clearLane(district, probe, point, 0.16)) cost += 1.38;
      // A clear lens can still be looking through the rising skull.
      // Favor the open shoulder before the head crosses the sightline.
      sight.subVectors(anchor, probe);
      const t = clamp(nearest.subVectors(head, probe).dot(sight) / max(1e-6, sight.lengthSq()), 0, 1);
      const path = nearest.copy(probe).addScaledVector(sight, t).distanceTo(head) / clearance;
      // Extra distance is useful only when the boom can clear the
      // silhouette. A very large head would otherwise pin it to a tree.
      const room = smooth((range / clearance - 6) / 0.98);
      cost += room * 1.4 * max(0, 2.4 - path) + max(0, 4 + 3.65 * room - probe.distanceTo(head) / clearance);
      if (cost < best) {
        best = cost;
        aim = offset;
      }
    }
    yaw = before + clamp(yaw + aim - before, -dt * 5.2, dt * 5.2);
  }
  function avoid(district, origin, desired, velocity, dt, grounded, subject) {
    let length = origin.distanceTo(desired);
    let n = Math.ceil(length / 0.19),
      height = 0,
      limit = 1;
    const ahead = velocity.lengthSq() > 16;
    for (let i = 1; i <= n; i++) {
      let u = i / n,
        pt = actual.lerpVectors(origin, desired, u);
      let ridge = district.surface(pt.x, pt.z, 0.22) + 0.28;
      if (ridge > pt.y) {
        if ((ridge - pt.y) / u < (subject ? 3.8 : 1.6)) height = max(height, (ridge - pt.y) / u);
        else {
          limit = Math.min(limit, max(0.015, (i - 1) / n));
          break;
        }
      }
      if (ahead && u < 0.7 && limit > 0.16) {
        for (let k of [0.052, 0.113]) {
          let h = district.surface(pt.x + velocity.x * k, pt.z + velocity.z * k, 0.28);
          // Walking up a roof raises the whole camera. Predict the same
          // step as the feet instead of retracting into the scout's back.
          const floor = grounded
            ? district.surface(origin.x + velocity.x * k, origin.z + velocity.z * k, 0.29)
            : 0;
          const lift =
            floor && floor - origin.y < 2 * Math.hypot(velocity.x, velocity.z) * k
              ? max(0, floor + 1.05 - origin.y)
              : 0;
          if (h > pt.y + velocity.y * k + 1.17 * u + lift) limit = min(limit, u + 3.4 * k);
        }
      }
    }
    // During a collapse, the line from the lens to the scout can be
    // clear while a tree or a gable is still hiding the moving target.
    if (subject && limit > 0.5) {
      if (district.trunks) {
        if (!clearLane(district, desired, subject, 0.16)) {
          // Move in only if a shorter boom can see around the trunk.
          for (let j = 1; j <= 7; j++) {
            const u = 1 - j * 0.095;
            if (clearLane(district, actual.lerpVectors(origin, desired, u), subject, 0.14)) {
              limit = min(limit, u);
              break;
            }
          }
        }
      } else {
        const count = Math.ceil(desired.distanceTo(subject) / 0.29);
        let lift = 0;
        for (let i = 1; i < count; i++) {
          const u = i / count;
          const pt = actual.lerpVectors(subject, desired, u);
          const roof = district.surface(pt.x, pt.z, 0.14);
          if (roof > pt.y) lift = max(lift, (roof + 0.28 - pt.y) / u);
        }
        height = max(height, min(3.8, lift, rise + dt * 19));
      }
    }
    // Predict the near corner, then ease back out once it has passed. Never
    // interpolate through a solid wall to get to a newly obstructed position.
    boom = min(limit, settle(boom, 1, subject ? 4.4 : 7.1, dt));
    rise = max(height, settle(rise, 0, 9, dt));
    desired.lerpVectors(origin, desired, boom);
    desired.y += rise * boom;
  }
  // With her back against a wall, lifting a retracted boom straight up
  // points at the paving. Slide the lens down the open side of the street
  // and share the frame between the scout and the direction of travel.
  function shoulderRoom(district, anchor) {
    const length = 3.25;
    let best = Infinity;
    const origin = cam.position.clone();
    for (let i = 0; i <= 22; ++i) {
      const offset = (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.16;
      if (abs(offset) >= best) break;
      probe.set(
        anchor.x - sin(yaw + offset) * length,
        anchor.y + 0.83,
        anchor.z + cos(yaw + offset) * length,
      );
      if (
        district.surface(probe.x, probe.z, 0.19) + 0.18 > probe.y ||
        !clearLane(district, anchor, probe, 0.15)
      )
        continue;
      const cost = abs(offset) + (first ? 0 : lastLens.distanceTo(probe) * 0.17);
      if (cost < best) {
        best = cost;
        cam.position.copy(probe);
      }
    }
    if (!Number.isFinite(best)) return 0;
    const amount = smooth(squeeze / 0.26) * smooth((2.85 - origin.distanceTo(anchor)) / 1.06);
    probe.lerpVectors(origin, cam.position, amount);
    if (
      district.surface(probe.x, probe.z, 0.19) + 0.18 <= probe.y &&
      clearLane(district, anchor, probe, 0.15)
    ) {
      cam.position.copy(probe);
      return amount;
    }
    return 1;
  }
  // Look ahead along the knockback arc and move to the open side before
  // the scout reaches a wall. Keep the lens out of the tumbling body.
  function fallShot(g, dt) {
    const b = g.down;
    const anchor = b.hip.p.clone().lerp(b.chest.p, 0.53);
    anchor.y += 0.19 * smooth(b.age / 0.14);
    const incoming = watched === b ? lastLens.clone().sub(focus) : null;
    focus.copy(anchor);
    roll = settle(roll, 0, 7, dt);
    range = settle(range, cam.aspect < 0.7 ? 4.45 : 3.08, 5, dt);
    fov = settle(fov, 53, 5, dt);
    wide = Math.max(12 * (1 - smooth(b.age / 0.19)), settle(wide, 0, 7, dt));
    const v = b.hip.v,
      radius = range;
    const path = [anchor];
    const vel = v.clone().clampLength(0, 32);
    for (let i = 1; i <= 12; i++) {
      let t = i * 0.035;
      const pt = anchor.clone().addScaledVector(vel, t);
      pt.y = max(0.16, pt.y - 11.5 * t * t);
      const floor = g.district.surface(pt.x, pt.z, 0.12);
      if (floor > pt.y) {
        // Include the landing, even when the last full look-ahead step
        // would already be inside the roof.
        if (vel.y < -4 && floor < path.at(-1).y + 0.48) {
          pt.y = floor + 0.37;
          path.push(pt);
        }
        break;
      }
      path.push(pt);
    }
    function clearance(center, angle, tilt, full = false) {
      const x = -sin(angle) * cos(tilt),
        z = cos(angle) * cos(tilt);
      for (let i = 1; i <= 16; i++) {
        const d = (radius * i) / 16,
          a = center.x + x * d,
          c = center.z + z * d;
        // Any of these points can become the lens when the boom retracts.
        // Widen the clearance along the ray so it cannot stop just inside
        // the eave while following a fall parallel to the roof edge.
        const pad = full && i < 16 ? 0.035 : 0.035 + 0.155 * (i / 16);
        const boundary = i === 16 ? 174.74 : 174.97;
        if (
          g.district.surface(a, c, pad) + 0.04 > center.y + d * sin(tilt) ||
          a * a + c * c > boundary * boundary
        )
          return (i - 1) / 16;
      }
      return 1;
    }
    if (watched !== b) {
      watched = b;
      // A wall may have pushed the actual lens around to the other
      // shoulder. Inherit that view as the scout loses her footing.
      if (!first && squeeze) {
        const offset = probe.subVectors(cam.position, anchor);
        yaw = atan2(-offset.x, offset.z);
        pitch = -atan2(offset.y, Math.hypot(offset.x, offset.z));
        boom = min(1, offset.length() / radius);
        squeeze = 0;
      } else boom = 1;
      // Continue the same turn even if the impulse is almost head-on.
      pan = sin(yaw) * v.z + cos(yaw) * v.x > 0 ? 1 : -1;
    }
    let best = -Infinity,
      u = yaw,
      elevation = 0.42;
    for (let i = 0; i < 25; i++) {
      let side = i % 2 ? -pan : pan;
      let change = ((Math.ceil(i / 2) * pi) / 12) * side,
        a = yaw + change;
      for (const tilt of [0.36, 0.68, 1.03, 1.45]) {
        const clear = clearance(anchor, a, tilt);
        let score = clear * 3 - abs(change) * 0.21 - abs(tilt - 0.36) * 0.38 - abs(tilt + pitch) * 0.16;
        if (score < best) continue;
        for (let j = path.length - 1; j > 0; j -= 2) score -= 0.54 * (1 - clearance(path[j], a, tilt));
        if (score > best) {
          best = score;
          u = a;
          elevation = tilt;
        }
      }
    }
    yaw += clamp(u - yaw, -6.4 * dt, 6.4 * dt);
    pitch = clamp(settle(pitch, -elevation, 10, dt), -1.45, -0.16);
    let clear = clearance(anchor, yaw, -pitch);
    // At the lip of a roof the ground below the hips can disappear in
    // one tick. Keep the lens on the unobstructed side of that edge.
    if (clear * radius < 1.85) {
      // Raise over a small obstacle before changing the orbit. A sudden
      // switch to the far side of a chimney can lose the subject.
      for (let k = 1; k <= 5 && clear * radius < 1.85; k++) {
        const tilt = min(1.46, -pitch + 0.16 * k);
        const gap = clearance(anchor, yaw, tilt);
        if (gap * radius >= 1.85) {
          clear = gap;
          pitch = -tilt;
        }
      }
      // Two facing eaves can leave a narrow line of sight even though
      // there is no room to put the lens halfway between them. When
      // already fully extended, test the ray and the lens separately
      // before cutting across the falling scout to the other side.
      if (clear * radius < 1.85 && boom > 0.999) {
        for (let k = 0; k <= 4; k++) {
          const tilt = min(1.48, -pitch + 0.12 * k);
          if (clearance(anchor, yaw, tilt, true) === 1) {
            clear = 1;
            pitch = -tilt;
            break;
          }
        }
      }
      if (clear * radius < 1.85) {
        yaw = u;
        pitch = -elevation;
        clear = clearance(anchor, yaw, -pitch);
      }
    }
    boom = min(clear, max(1.92 / radius, settle(boom, 1, 9, dt)));
    cam.position
      .set(-sin(yaw) * cos(pitch), -sin(pitch), cos(yaw) * cos(pitch))
      .multiplyScalar(max(0.21, boom * radius))
      .add(anchor);
    // A short boom can clear a roof by switching shoulders in one tick.
    // Travel around the scout at the current radius when the arc is free.
    if (incoming && dt > 0 && b.age > 0.08 && incoming.lengthSq() > 1) {
      const target = probe.subVectors(cam.position, anchor);
      const turn = incoming.angleTo(target);
      const limit = 8 * dt;
      if (turn > limit && turn < pi - 0.01) {
        const axis = incoming.clone().cross(target).normalize();
        const distance = clamp(target.length(), incoming.length() - 18 * dt, incoming.length() + 14 * dt);
        incoming.applyAxisAngle(axis, limit).setLength(distance).add(anchor);
        const valid = () =>
          probe.y > g.district.surface(probe.x, probe.z, 0.12) + 0.07 &&
          probe.distanceToSquared(actual.copy(g.p.pos).add(UP)) > 1.6 ** 2 &&
          probe.distanceToSquared(b.chest.p) > 1.68 ** 2 &&
          clearLane(g.district, anchor, probe, 0.045);
        // A chimney can intercept the arc. Try sliding along its face.
        for (const side of ["", "x", "z"]) {
          probe.copy(incoming);
          if (side) probe[side] = lerp(lastLens[side], cam.position[side], 0.14);
          if (valid()) {
            cam.position.copy(probe);
            return;
          }
        }
        // If a gable blocks those angles, follow the same arc to the
        // first visible position instead of switching shoulders in a tick.
        const step = max(0.045, limit * 0.35);
        for (let a = step; a < turn - limit; a += step) {
          probe.copy(incoming).sub(anchor).applyAxisAngle(axis, a).add(anchor);
          if (valid()) {
            cam.position.copy(probe);
            break;
          }
        }
      }
    }
  }
  function hunt(g, dt, still) {
    const { p, e } = g;
    if (g.down) {
      lastLens.copy(cam.position);
      return fallShot(g, dt);
    }
    const holdShot = downed(e);
    lastLens.copy(cam.position);
    const anchor = p.pos.clone();
    anchor.y += 1.05 - (p.slide || 0) * 0.36;
    // The line is released at knee height. Pan up the collapsing body
    // before the next hook, without snapping across its moving shoulders.
    const point = p.zone
      ? p.zonePoint
      : e?.fall?.temporary
        ? e.heart.clone().lerp(e.nape, smooth((e.fall.age - 0.13) / 0.53))
        : e?.nape;
    const aim = e
      ? p.zone || e.fall
        ? point.clone()
        : e.pivot.clone().lerp(e.nape, 0.34)
      : anchor.clone().add(g.trial.reach);
    if (e && e.hp <= 0) aim.lerp(e.heart, 0.52);
    // A finishing pass can send the scout and the body to opposite sides
    // of a roof. In tracking mode, ease out with the fall until the next
    // target. A hand-steered camera or a fresh roof hook always wins.
    const fall = e?.fall && !e.hp && !p.free && p.cable !== "roof" && !g.swarm ? e.fall : null;
    const watch = fall ? smooth((fall.age - 0.065) / 0.43) * smooth(g.next / 0.32) : 0;
    const torso = watch ? fall.chest.p.clone().lerp(fall.hip.p, 0.25) : null;
    if (torso) aim.lerp(torso, watch);
    const d = horizontal(aim, anchor),
      near = g.trial ? 0 : 1 - smooth((d - 4) / 11);
    const dy = aim.y - anchor.y;
    const speed = p.vel.length(),
      flying = p.air,
      follow = !!e && !p.free && p.cable !== "roof";
    // On a held, untouched line, frame the direction of tension. Give the
    // mouse the whole frame as soon as it moves. Never change the player's
    // heading, movement, selected enemy or launch direction from the lens.
    assisting = p.guided && p.free && !!e?.hp;
    const locked = follow || assisting;
    const u = locked ? atan2(aim.x - anchor.x, anchor.z - aim.z) : p.view;
    const v = locked ? clamp(atan2(dy - 0.45, d), -0.96, 1.06) : p.free || g.trial ? p.pitch : -0.11;
    if (watched !== e) {
      watched = e;
      pan = Math.abs(deltaAngle(yaw, u)) > 0.89 ? 0.48 : 0;
    }
    pan = max(0, pan - dt);
    let turn = deltaAngle(yaw, u);
    // Cap yaw velocity through a pass. Match the target tightly in the strike window.
    const before = yaw;
    const recovery = locked && e?.pose.rise;
    const slew = (p.free && !assisting ? 17.4 : recovery ? 4.6 : 6.9) * dt;
    yaw += first
      ? turn
      : clamp(turn * decay(locked ? (pan ? 5.96 : p.ready ? 16 : 10.2) : p.free ? 34 : 21, dt), -slew, slew);
    const landing = follow ? p.fallView * (1 - watch) : 0;
    pitch = settle(
      pitch,
      lerp(v, -0.265, landing),
      recovery ? 5.5 : assisting ? 10.5 : p.free ? 33 : 8.2,
      dt,
    );
    let motion = sat((speed - 7) / 36);
    roll = settle(roll, clamp(-turn * 0.156 - p.lean * 0.072, -0.123, 0.123), 7, dt);
    const portrait = 1 - smooth((cam.aspect - 0.52) / 0.87);
    // Give the arc room to cross the screen without steering the player's
    // mouse. Hold the wider frame through the coast and tighten on landing.
    const coast = p.free || g.trial ? max(motion, flying * (p.cable ? 0.94 : 0.63)) : 0;
    // Follow the body into the pass, stay close for the recovery,
    // then make room to spot the next cable. No change to the orbit
    // angle or aiming reticle, even if the player takes over mid-cut.
    const act = p.flightState?.action;
    const approach = locked && p.cable === "titan" ? smooth((15 - p.dist) / 10) : 0;
    const exit = act?.exit ? 1 - smooth((act.age - act.duration - 0.25) / 0.39) : 0;
    const closeUp =
      still || !e || p.lookHold || p.cable === "roof" || holdShot
        ? 0
        : (1 - portrait * 0.89) * (1 - watch) * max(approach, p.pass && locked ? 1 : 0, exit);
    detail = settle(detail, closeUp, closeUp > detail ? 8.9 : 5.3, dt);
    fov = settle(
      fov,
      58 - 6.7 * detail + watch * 7 + 13 * motion + near * 4 + (p.dash ? 8 : 0) + portrait * 9 + coast * 3,
      6.2,
      dt,
    );
    const wideShot =
      locked && holdShot ? (recovery ? smooth((1 - recovery.age / recovery.duration) / 0.46) : 1) : 0;
    const boomLength =
      3.67 +
      watch * min(6, e?.h * 0.21 || 0) +
      2.54 * wideShot +
      0.81 * motion +
      0.57 * near +
      0.24 * flying +
      portrait * 0.88 +
      1.38 * coast -
      detail * (p.free ? 1.62 : 0.76);
    range = settle(range, boomLength, boomLength > range ? 7.3 : 4.9, dt);
    shoulder = settle(shoulder, (1.12 + 0.22 * near - 0.31 * coast) * min(cam.aspect / 1.54, 1), 5, dt);
    const height = 0.72 + flying * 0.31 + near * 0.1 + watch * 2.28 - 0.23 * detail;
    if (recovery && !first) steerBoom(g, anchor, point, height, before, dt);
    let f = new V(sin(yaw) * cos(pitch), sin(pitch), -cos(yaw) * cos(pitch));
    const r = new V(cos(yaw), 0, sin(yaw)),
      up = r.clone().cross(f);
    cam.position
      .copy(anchor)
      .addScaledVector(f, -range)
      .addScaledVector(r, shoulder)
      .addScaledVector(up, height);
    // A high shot from a roof puts the ideal camera below the scout's
    // feet. Slide in along the roof instead of bouncing the lens above
    // her head, which would point the reticle back down at a Titan.
    const lookingUp = p.free && !locked ? smooth((pitch - 0.26) / 0.69) : 0;
    const floor = min(p.floor + 0.32, anchor.y - 0.55);
    const nearFloor = lookingUp * smooth((floor + 0.18 - cam.position.y) / 1.65);
    cam.position.lerp(anchor, 0.39 * nearFloor);
    if (lookingUp) cam.position.y = max(cam.position.y, floor);
    cam.position.y = max(0.46, cam.position.y);
    avoid(
      g.district,
      anchor,
      cam.position,
      p.vel,
      dt,
      p.ground,
      locked && holdShot ? point : watch > 0.38 ? torso : null,
    );
    wide = Math.max(smooth(1 - boom) * 21, 27 * nearFloor, settle(wide, 0, 6, dt));
    // Do not react to a single tight frame on a new target. Start the
    // sideways drift once the feet are planted and the boom retracts.
    const tight =
      follow &&
      !holdShot &&
      !p.ready &&
      !p.pass &&
      !p.cable &&
      e.hp > 0 &&
      p.ground &&
      cam.position.distanceToSquared(anchor) < 2.85 ** 2;
    squeeze = tight ? min(0.26, squeeze + dt) : 0;
    const alley = squeeze ? shoulderRoom(g.district, anchor) : 0;
    const gap = cam.position.distanceTo(anchor);
    focus
      .copy(anchor)
      .addScaledVector(f, p.free || g.trial ? 24 : clamp(d, 4, 24))
      .addScaledVector(r, -0.43 * min(cam.aspect, 1))
      .addScaledVector(up, 0.51);
    if (landing || (follow && (p.ground || p.pass?.move))) {
      const center = anchor.clone().addScaledVector(f, 0.85);
      const close = p.pass?.move ? 0.25 * smooth(p.pass.progress * 6) * smooth((1 - p.pass.progress) * 6) : 0;
      const low = p.ground ? 0.41 * smooth((v - 0.18) / 0.66) : 0;
      focus.lerp(center, max(landing * 0.98, low, close));
    }
    if (torso) {
      const pilot = anchor.clone().sub(cam.position).normalize();
      const target = torso.clone().sub(cam.position).normalize();
      const middle = pilot.lerp(target, 0.47).normalize();
      focus.lerp(middle.multiplyScalar(focus.distanceTo(cam.position)).add(cam.position), watch);
    }
    // The armoured boss can turn while the scout changes targets. Blend
    // toward the angular midpoint ahead of a close pass on narrow screens.
    // Never pull against mouse look or a manually chosen rooftop.
    if (((follow && g.swarm) || assisting) && p.cable === "titan" && portrait > 0 && near > 0 && e.hp) {
      const middle = anchor
        .clone()
        .sub(cam.position)
        .normalize()
        .add(point.clone().sub(cam.position).normalize())
        .normalize();
      const delta = focus.clone().sub(cam.position);
      focus.lerp(middle.multiplyScalar(delta.length()).add(cam.position), 0.66 * near * portrait);
    }
    if (recovery) {
      const pilot = anchor.clone().sub(cam.position).normalize();
      const subject = point.clone().sub(cam.position).normalize();
      const middle = pilot.lerp(subject, 0.43).normalize();
      focus.lerp(
        middle.multiplyScalar(focus.distanceTo(cam.position)).add(cam.position),
        wideShot * smooth(recovery.age / 0.21),
      );
    }
    // When a parapet sweeps behind the pilot, arc the shortened boom up over
    // the free end of the line. The pilot stays in frame even on a narrow phone.
    if (gap < 3.85) {
      const fraction = smooth((3.85 - gap) / 2.91) * (1 - lookingUp);
      // In narrow alleys, ease up before a prone head starts to rise
      // under the lens. Keep the current side of the roof.
      const lead = locked && e?.fall?.temporary ? smooth(1 - (riseTime(e.fall) - e.fall.age) / 0.34) : 0;
      const stand = recovery ? 1 - smooth(recovery.age / 0.42) : lead;
      const raise = Math.max(0, 2.41 + 1.35 * stand - (cam.position.y - anchor.y)) * fraction * (1 - alley);
      cam.position.y += raise;
      let toward = anchor.clone().sub(cam.position).normalize();
      let target = (follow && e.hp ? point : focus).clone().sub(cam.position).normalize();
      const spread = 1 - toward.dot(target);
      // When both subjects separate quickly, favour the scout until
      // the line reaches the strike window. Keep manual look untouched.
      const margin = locked ? 0.25 * smooth((spread - 0.56) / 0.72) : 0.056 * smooth((spread - 0.69) / 0.64);
      const share = p.ready || p.pass ? 0.485 : 0.485 - margin;
      const bias = alley ? min(share, (0.74 * cam.aspect) / Math.max(0.1, toward.angleTo(target))) : share;
      let center = toward.lerp(target, bias).normalize().add(cam.position);
      focus
        .sub(cam.position)
        .normalize()
        .add(cam.position)
        .lerp(center, max(Math.sqrt(fraction), smooth(alley * 2.4)));
    }
    // A corner can cut several metres off the boom in one tick. Travel
    // around the corner while the scout descends. Reject a slower path
    // if it would put the lens in a wall or hide the strike window.
    // Finish the turn after the boom clears the corner. An abrupt
    // return to its full length can put the scout behind the old lens.
    const closeWall = (gap < 3.85 || rounding) && !p.pass && !p.ready && p.cable !== "roof";
    rounding = false;
    if (!first && dt && locked && (holdShot || torso || closeWall)) {
      const travel = lastLens.distanceTo(cam.position);
      const advance = dt * (alley && p.ground ? 25 : 56);
      const { district } = g;
      const blocked = p.ready && !clearLane(district, cam.position, point, 0.22);
      if (travel > advance || blocked) {
        const step = Math.min(1, advance / Math.max(travel, 0.001));
        const aim = lastLens.clone().lerp(cam.position, step);
        // A prone neck can come to rest right against the bark. If a
        // padded sight line misses every candidate, try the narrower
        // visible slit before snapping the lens several metres forward.
        const fan = blocked && recovery ? 24 : 15;
        const end = blocked ? 2 * fan : fan;
        // Camera right can run parallel to the very edge that hides the
        // neck. If the orbit failed, slide across the roof or trunk along
        // world axes within the same motion budget.
        const slide = holdShot && p.ready ? 32 : 0;
        for (let n = 0; n < end + slide; n++) {
          const i = n % fan;
          probe.copy(aim);
          if (n >= end) {
            const j = n - end;
            probe.lerp(lastLens, 0.5);
            probe[j % 2 ? "x" : "z"] += (j % 4 < 2 ? 1 : -1) * (1 + Math.floor(j / 4)) * 0.45;
            probe.sub(lastLens).clampLength(0, advance + 0.45).add(lastLens);
          } else if (i === 1 || i === 2) {
            // The view can be nearly parallel to an eave. An offset along
            // camera right would send it backwards down the street. Slide
            // along the free axis first and ease up over the roof.
            if (i === 1) probe.x = lastLens.x;
            else probe.z = lastLens.z;
            probe.y = max(probe.y, lastLens.y + dt * 13);
          } else if (i) {
            const j = i - 2;
            const k = Math.ceil(j / 3) * 0.27;
            if (j % 3 === 1) probe.y += k;
            else probe.addScaledVector(r, j % 3 === 2 ? k : -k);
          }
          if (
            // A delayed camera must never slide back through the scout.
            probe.distanceToSquared(lastLens) < (1 + 60 * dt) ** 2 &&
            probe.distanceToSquared(anchor) >= 1.65 ** 2 &&
            district.surface(probe.x, probe.z, 0.15) + 0.14 <= probe.y &&
            clearLane(district, anchor, probe, 0.1) &&
            (!p.ready || clearLane(district, probe, point, n < fan ? 0.22 : 0.095))
          ) {
            // Keep the scout at the same screen position as the lens
            // shifts. Leave some room for the target to pull into view.
            // Transport the sight line on the sphere. A linear offset
            // shortens the direction when a fast fall rounds a right
            // angle and can push the pilot off a portrait display.
            const from = anchor.clone().sub(cam.position).normalize();
            const to = anchor.clone().sub(probe).normalize();
            const correction = cam.quaternion.clone().setFromUnitVectors(from, to);
            const turn = cam.quaternion
              .clone()
              .identity()
              .slerp(correction, 0.84 + portrait * 0.15);
            focus.sub(cam.position).applyQuaternion(turn).add(probe);
            rounding = closeWall && probe.distanceToSquared(cam.position) > 0.04;
            cam.position.copy(probe);
            break;
          }
        }
      }
    }
    // In a narrow alley, a distant target can wait until the lens
    // clears the corner. Keep the scout in front of the sight line
    // while a shortened boom catches up to a dash.
    if (locked && portrait > 0 && !holdShot && !p.ready && !p.pass && d > 9) {
      const shortage = smooth((5.8 - cam.position.distanceTo(anchor)) / 2.4);
      const bias = portrait * smooth((d - 9) / 12) * shortage;
      if (bias > 0) {
        probe.subVectors(anchor, cam.position).setLength(focus.distanceTo(cam.position)).add(cam.position);
        focus.lerp(probe, 0.84 * bias);
      }
    }
    // Near the pole of a shortened boom the next target may be
    // behind the camera. Keep turning with the orbit instead of
    // snapping 180 degrees around a nearly vertical viewing ray.
    if (locked && !holdShot && !p.ready && !p.pass && boom < 0.88) {
      const aim = probe.subVectors(focus, cam.position);
      const bearing = atan2(aim.x, -aim.z);
      const pole = smooth(
        ((cam.position.y - anchor.y) / max(0.05, cam.position.distanceTo(anchor)) - 0.76) / 0.19,
      );
      const align = pole * smooth((0.82 - boom) / 0.49) * (1 - portrait * 0.74);
      aim.applyAxisAngle(UP, deltaAngle(yaw, bearing) * align);
      focus.copy(cam.position).add(aim);
    }
    // A large body can stand up through the interpolated boom even
    // when the ideal position was clear. Ease the lens out of the path
    // of the skull, keeping both lines of sight and manual look intact.
    if (recovery && dt && !first) {
      const { profile, scale, bones } = e.model;
      const radius = (e.h * profile.head) / (profile.bottom - profile.top);
      probe.set(0, (profile.joints[0] - profile.top) * scale * 0.39, 0).applyMatrix4(bones.head.matrixWorld);
      const space = cam.position.distanceTo(probe) / radius;
      // A medium target has more room for the boom to retreat than
      // Colossal. Carry the same allowance used when choosing an orbit.
      const clearance = 3.68 + 2.48 * smooth((range / radius - 5.52) / 1.15);
      if (space < clearance + 0.84) {
        const displacement =
          Math.max(0, clearance - space) + Math.max(0, 0.84 - Math.abs(clearance - space)) ** 2 / 3.36;
        const outward = cam.position.clone().sub(probe).normalize();
        const push = displacement * radius;
        const distance = space * radius,
          rim = distance + push;
        // If the radial path clips a tree, trace the same clearance
        // along a free axis. Choose the first unobstructed alternative.
        for (let index = 0; index < 5; index++) {
          const direction = index === 0 ? outward : outward.clone();
          if (index) {
            if (index === 1) direction.x = 0;
            if (index === 2) direction.z = 0;
            if (index === 3) direction.y = 0;
            if (index === 4) direction.set(0, 1, 0);
            direction.normalize();
          }
          const along = distance * outward.dot(direction);
          const travel = Math.sqrt(along * along + rim * rim - distance * distance) - along;
          probe.copy(cam.position).addScaledVector(direction, travel);
          if (probe.distanceTo(lastLens) > 1 + 60 * dt) continue;
          if (
            probe.y > g.district.surface(probe.x, probe.z, 0.15) + 0.14 &&
            clearLane(g.district, anchor, probe, 0.1) &&
            (!p.ready || clearLane(g.district, probe, point, 0.18))
          ) {
            cam.position.copy(probe);
            break;
          }
        }
      }
    }
    // A trunk can split the scout from a rising shoulder. Hold the pilot
    // in the narrow portrait frame until the next opening comes into view.
    if (recovery && portrait && !p.ready && !p.pass) {
      const aim = probe.subVectors(focus, cam.position);
      const subject = anchor.clone().sub(cam.position).setLength(aim.length());
      const angle = aim.angleTo(subject);
      const limit = Math.atan(cam.aspect * 0.64);
      if (angle > limit) focus.lerp(subject.add(cam.position), portrait * (1 - limit / angle));
    }
  }
  function shiftShot(district, a, still) {
    const portrait = 1 - smooth((cam.aspect - 0.5) / 0.62);
    const stage = a.age >= shiftTiming.cast;
    const u = still
      ? 0.49
      : smooth(stage ? (a.age - shiftTiming.cast) / 1.42 : (a.age - shiftTiming.appear) / 1.24);
    // Cut on the transformation flash, then follow the strike down to the street.
    // Keep both lenses above the houses, even with a tall church behind the shot.
    const angle = a.yaw + (stage ? pi - 0.94 + 0.29 * u : 0.94 - 0.58 * u);
    const span = stage ? 19.6 + 3 * u + 10 * portrait : 20.7 - 4.3 * u + 7 * portrait;
    focus.copy(stage ? a.point : a.pos);
    focus.y = stage ? 10.6 - u : 12.6 + 3.43 * u;
    cam.position.copy(focus).addScaledVector(facing(angle), span);
    cam.position.y = stage ? 25.6 + 0.7 * portrait - 3.51 * u : 14.9 + 2.67 * (1 - u);
    cam.position.y = max(cam.position.y, district.surface(cam.position.x, cam.position.z, 0.9) + 2);
    fov = stage ? 57 : 56.4;
    wide = roll = 0;
  }
  function clash(g, dt) {
    let a = g.you,
      b = g.e;
    const ha = a.h * (a.low ? 0.52 : 1),
      hb = b.h * (b.low ? 0.52 : 1);
    const height = max(ha, hb);
    // A shorter fighter can jump inside the established frame. Move the
    // lens only for the part of the jump that actually extends above it.
    const loft = max(0, a.pos.y + ha - height, b.pos.y + hb - height);
    const fallen = a.fall || b.fall;
    const at = a.fall ? a.fall.hip.p : a.pos;
    const bt = b.fall ? b.fall.hip.p : b.pos;
    const d = horizontal(at, bt);
    const v = atan2(b.pos.x - a.pos.x, a.pos.z - b.pos.z);
    let narrow = 1 - smooth((cam.aspect - 0.51) / 0.73);
    // Slide into profile during the wind-up. From the normal shoulder lens
    // a raised knee and the opponent can hide the whole arc of the kick.
    const action = (actor) =>
      actor.wind *
      (1 - smooth((actor.smash - 0.41) * 1.9)) *
      ({ female: 0.726, beast: 0.388, jaw: 0.44, armored: 0.265, war: 0.126, attack: 0.362 }[actor.id] || 0);
    const track = max(action(a), action(b));
    // The Beast carries the rock on the far side of its body. Pull
    // behind its shoulder to reveal the hand before the throw.
    const windup = a.id === "beast" ? action(a) : 0;
    const u = v - 0.966 + narrow * 0.231 - track * (1 - 0.73 * narrow) + windup * (2.74 - 1.19 * narrow);
    yaw += first ? deltaAngle(yaw, u) : deltaAngle(yaw, u) * decay(6.82, dt);
    const dir = new V(sin(yaw), 0, -cos(yaw));
    const center = at.clone().lerp(bt, 0.498);
    center.y = height * 0.488 + loft * 0.53;
    const span = a.low || b.low ? 0.66 : 0.45;
    const framing = (d * 0.71 + height * span) / (1.17 * cam.aspect) + d * 0.34;
    let dist = max(19, height * 1.204 + d * 0.346, (d * 0.84 + height * 0.48) * 0.79, framing) + loft * 1.17;
    if (fallen) {
      // Keep the victor and the falling head in the finish, including when
      // the lighter fighter slides far beyond the feet of the heavier one.
      const victor = fallen === a.fall ? b : a;
      const span = horizontal(victor.pos, fallen.head.p);
      const offset = fallen.head.p.clone().sub(fallen.hip.p).setY(0);
      center.addScaledVector(offset, 0.22);
      const reach = Math.max(d, span);
      dist = Math.max(
        dist,
        (reach * 0.86 + height * 0.45) / cam.aspect + reach * 0.28,
        height + reach * 0.62,
      );
    }
    if (first) focus.copy(center);
    else focus.lerp(center, decay(8, dt));
    range = settle(range, dist, (loft || fallen) && dist > range ? 10 : 5.3, dt);
    pitch = settle(pitch, 0.104 + 0.14 * sat((d - 13) / 17) - 0.137 * track, 4, dt);
    cam.position.copy(focus).addScaledVector(dir, -range);
    cam.position.y += pitch * range;
    fov = settle(fov, 57.2 + narrow * 9.2 + (a.sprint ? 3 : 0), 6, dt);
    if (g.arrival >= 0) {
      let t = g.arrival;
      const rise = smooth((t - 0.39) / 0.84),
        swing = smooth((t - 0.49) / 1.66);
      let x = 1.28 - 2.25 * swing;
      let near = a.pos
        .clone()
        .add(new V(x, 1.62 + rise * height * 0.248, 4.8 + 2.4 * t + height * rise * 0.68));
      const middle = a.pos
        .clone()
        .add(new V(0, 1.27 + 0.27 * t + rise * a.h * (a.low ? 0.313 : 0.564), -1.34));
      cam.position.lerpVectors(near, cam.position, swing);
      // Use a copy for staging so the normal follow filter keeps converging.
      focus.lerpVectors(middle, center, swing);
    }
    roll = settle(roll, clamp(deltaAngle(yaw, u) * -0.076, -0.046, 0.046), 5, dt);
  }
  return {
    reset() {
      first = true;
      detail = 0;
      roll = 0;
      last = 0;
      alarm = 0;
      watched = null;
      boom = 1;
      rise = 0;
      wide = 0;
      assisting = false;
      rounding = false;
      squeeze = 0;
    },
    shake(amount) {
      alarm = max(alarm, amount);
    },
    update(g, still = false) {
      const dt = clamp(g.total - last, 0, 0.125);
      last = g.total;
      if (g.swarm?.failure) {
        // A cut from behind the terrace avoids pulling the camera through
        // the entire city when the last hit occurs off screen.
        const t = still ? 0 : smooth(g.swarm.failure / 1.58);
        const b = g.swarm.gantry.bodies.at(-1).position;
        const follow = smooth((g.swarm.failure - 0.48) / 0.77);
        const reach = Math.max(1, 0.99 / cam.aspect);
        cam.position.set(
          bell.x + (3.4 + t * 1.36) * reach,
          bell.y + 1.37 + t * 1.86,
          bell.z + (9.2 + 0.51 * t) * reach + max(0, b.z) * follow * 0.78,
        );
        cam.up.copy(UP);
        cam.lookAt(
          bell.x + b.x * follow * 0.6,
          bell.y - 0.28 - t * 0.61 + min(0, b.y + 1.02) * follow * 0.66,
          bell.z + b.z * follow * 0.65,
        );
        cam.fov = 46;
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld();
        return;
      }
      const shift = g.swarm?.shift;
      const shot = shift?.age >= shiftTiming.appear;
      if (shot) shiftShot(g.district, shift, still);
      else if (g.you) clash(g, dt);
      else hunt(g, dt, still);
      cam.up.copy(UP);
      let t = g.total,
        k = still ? 0 : alarm * (g.you ? 3.5 : 1);
      cam.position.x += sin(t * 121) * k * 0.072;
      cam.position.y += sin(t * 98.2) * k * 0.109;
      cam.position.z += sin(t * 113) * k * 0.069;
      // Two roofs can briefly pinch the falling body between them.
      // Validate the actual lens after shortening and shake. If the
      // interpolated boom crossed an eave, keep the previous clear side.
      if (g.down && !first && !shot) {
        // Use the full lens clearance even at the edge of a gable.
        // A center ray can clear the tiles while a near corner clips.
        const surface = (pos) => g.district.surface(pos.x, pos.z, 0.12) + 0.05;
        const pilot = actual.copy(g.p.pos).add(UP);
        if (cam.position.y < surface(cam.position) || cam.position.distanceToSquared(pilot) < 1.56 ** 2) {
          if (
            lastLens.y >= surface(lastLens) &&
            lastLens.distanceToSquared(pilot) >= 1.58 ** 2 &&
            lastLens.distanceToSquared(focus) < 6.4 ** 2
          )
            cam.position.copy(lastLens);
          else cam.position.y = max(cam.position.y, surface(cam.position));
        }
      }
      alarm *= Math.exp(-8 * dt);
      previous.copy(cam.quaternion);
      cam.lookAt(focus);
      if (!still) cam.rotateZ(roll + sin(t * 92) * alarm * 0.01);
      // The collision boom may retract in one frame at a roof corner.
      // Keep that necessary position change from also snapping the view.
      const maxTurn = (g.p.free && !g.down ? 18 : 11.7) * dt;
      if (!first && !g.you && !shot && dt > 0 && previous.angleTo(cam.quaternion) > maxTurn) {
        cam.quaternion.copy(previous.rotateTowards(cam.quaternion, maxTurn));
      }
      const trackingFall =
        (downed(g.e) && (assisting || !g.p.free)) ||
        (g.e?.fall && !g.e.hp && !g.p.free && !g.swarm && g.p.cable !== "roof");
      if (
        !g.you &&
        !shot &&
        !g.down &&
        (rounding ||
          boom < 0.9 ||
          trackingFall ||
          ((g.p.ready || cam.aspect < 1) && (!g.p.free || assisting)))
      ) {
        // At street level a wall can force the camera almost directly
        // above the scout. Fit the scout in the retracted field of view.
        actual.copy(g.p.pos).add(UP).sub(cam.position).applyQuaternion(cam.quaternion.clone().invert());
        const extent = max(abs(actual.y), abs(actual.x) / cam.aspect);
        let need = (360 / pi) * atan2(extent, -0.82 * actual.z);
        if (g.p.ready && (!g.p.free || assisting)) {
          actual
            .copy(g.p.zone ? g.p.zonePoint : g.e.nape)
            .sub(cam.position)
            .applyQuaternion(cam.quaternion.clone().invert());
          const aim = max(abs(actual.y), abs(actual.x) / cam.aspect);
          need = max(need, (360 / pi) * atan2(aim, -0.855 * actual.z));
        }
        wide = max(wide, min(106, need) - fov);
      }
      if (g.down) {
        // The boom can shorten faster than the camera turns at a roof edge.
        // Keep the tumbling scout inside the safe frame during that turn.
        const inv = cam.quaternion.clone().invert();
        for (const point of [g.down.chest.p, probe.copy(g.p.pos).add(UP)]) {
          actual.copy(point).sub(cam.position).applyQuaternion(inv);
          const extent = max(abs(actual.y), abs(actual.x) / cam.aspect);
          wide = max(wide, min(106, (360 / pi) * atan2(extent, -0.83 * actual.z)) - fov);
        }
      }
      cam.fov = fov + wide;
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      first = false;
    },
  };
}
