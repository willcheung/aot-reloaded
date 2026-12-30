import { V, pi, sat, clamp, lerp, deltaAngle, decay, smooth } from "../shared.mjs";
import { horizontal, facing } from "../characters/giant.mjs";
import { spring3, stepSpring } from "../animation/spring.mjs";
import { riseTime } from "../animation/recovery.mjs";
import {
  acrossRidge,
  neckAtEave,
  eaveLift,
  followArc,
  frameBoots,
  fixtureOffset,
  projectBoom,
} from "./flight-frame.mjs";
import { diveFrame } from "./dive-frame.mjs";
import { finishFrame } from "./finish-frame.mjs";
import { skimFrame } from "./skim.mjs";
import { frameHammer } from "./duel-frame.mjs";
import { crossing, passCrowd } from "./crowd-frame.mjs";
import { bell } from "../world/gantry.mjs";
import { shiftTiming } from "../game/shift.mjs";
import { blocksWith, clearLane, downed } from "../game/zones.mjs";
const { sin, cos, min, max, abs, atan2 } = Math;
const UP = new V(0, 1, 0);
// The walkable footprint ends at the walls. The tile courses, ridge
// and gable trim in city.js reach past that footprint. In a high shot
// keep the lens and both sight lines outside the last row of tiles.
function roofLens(district) {
  const contact = {};
  return {
    surface(x, z, pad) {
      const y = district.surface(x, z, Math.max(pad, 0.54), contact);
      const b = contact.support;
      if (!b) return y;
      if (!b.rise || b.tower || b.rubble || b.fixture) return district.surface(x, z, pad);
      const t = b.axis === "x" ? Math.abs(x - b.x) / (b.w + 0.64) : Math.abs(z - b.z) / (b.d + 0.64);
      return Math.max(y, b.h + b.rise * Math.max(0, 1 - 2 * t) + 0.16);
    },
  };
}

// Hold the last collapse in a wave through the supply cut. A transfer
// to another living target must leave the next hook in the player's sight.
function finishingFall({ e, p, swarm }) {
  return e?.fall && !e.hp && !p.free && p.cable !== "roof" && !swarm?.alive ? e.fall : null;
}

export function cameraRig(cam) {
  let detail = 0,
    flank = 0,
    flightFrame = 0,
    airborne = 0,
    wire = 0,
    sightRange = 0,
    shiftSide = 0,
    ridgeView = 0,
    tileLift = 0,
    overlook = 0,
    lastPass = 0,
    crossingUnit = null,
    hang = 0,
    guideBias = 0,
    reveal = 0,
    highCut = false,
    withdraw = 0,
    ledge = 0,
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
  const departure = new V();
  const bypass = new V();
  const skim = skimFrame();
  const finish = finishFrame();
  const dive = diveFrame();
  const eaveSlide = spring3(4.15, 1);
  const stepUp = spring3(2.42, 1);
  let neckFrame = 0;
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
    lastLens = new V(),
    lastAnchor = new V();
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
  const previousEye = new V(),
    eyeVelocity = new V();
  const forecast = [{ t: 0.052 }, { t: 0.113 }];
  const surfaceHit = {};
  function avoid(district, origin, desired, velocity, dt, grounded, subject, crossing) {
    let length = origin.distanceTo(desired);
    if (dt && !first) {
      const travel = probe
        .subVectors(desired, previousEye)
        .multiplyScalar(1 / dt)
        .clampLength(0, 35);
      eyeVelocity.lerp(travel, decay(36, dt));
    }
    previousEye.copy(desired);
    let n = Math.ceil(length / 0.19),
      height = crossing ? min(rise + dt * 19, eaveLift(district, desired, eyeVelocity)) : 0,
      limit = 1;
    const ahead = velocity.lengthSq() > 16;
    if (ahead) projectBoom(forecast, district, origin, desired, velocity, grounded);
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
        for (const sample of forecast) {
          if (sample.blocked) continue;
          // Once a chimney has prompted a shoulder change the
          // straight-line forecast crosses it on the way down.
          // Keep the real sweep, but do not retract on that guess.
          const hit = ridgeView > 0.31 && !subject ? surfaceHit : undefined;
          const h = district.surface(pt.x + sample.dx, pt.z + sample.dz, 0.28, hit);
          if (hit?.support?.fixture) continue;
          if (h > 0 && h > pt.y + sample.height + 1.17 * u) {
            // A forecast can graze the next street for just one tick.
            // Ease that prediction in. The actual sweep above always
            // retracts immediately if the current ray is obstructed.
            const predicted = u + 3.4 * sample.t;
            limit = min(limit, subject || crossing || first ? predicted : max(predicted, boom - 3.9 * dt));
          }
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
    boom = min(limit, finish.limit, settle(boom, 1, subject ? 4.4 : 7.1, dt));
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
    cam.position.copy(origin);
    return 0;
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
        // A descending scout beside a gable can hit a wall, then
        // fall through the alley beneath the roof. Include that path
        // before the camera commits to looking across the ridge.
        const lastPoint = path.at(-1);
        const shelf = g.district.surface(lastPoint.x, lastPoint.z, 0.12);
        if (vel.y < -3 && floor > shelf + 1.1 && lastPoint.y > shelf + 1.18) {
          for (let j = i; j <= 12; j++) {
            const dt = 0.035 * j;
            const y = anchor.y + vel.y * dt - 11.5 * dt * dt;
            path.push(lastPoint.clone().setY(max(shelf + 0.37, y)));
            if (y < shelf + 0.37) break;
          }
        } else if (vel.y < -4 && floor < lastPoint.y + 0.48) {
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
    // Hover is a preview. Panning toward each passing limb feeds camera
    // movement back into the mouse hit test and can dislodge a steady aim.
    const part = p.zone && (p.aim?.source !== "aim" || p.hooked || p.ready || p.pass || p.cable === "titan");
    const point = part
      ? p.zonePoint
      : e?.fall?.temporary
        ? e.heart.clone().lerp(e.nape, smooth((e.fall.age - 0.13) / 0.53))
        : e?.nape;
    const aim = e
      ? part || e.fall
        ? point.clone()
        : e.pivot.clone().lerp(e.nape, 0.34)
      : anchor.clone().add(g.trial.reach);
    if (e && e.hp <= 0) aim.lerp(e.heart, 0.52);
    const injury = p.cutLook;
    // Input immediately releases the cut target. Travel out of the
    // shoulder offset over the next few frames. Removing the offset
    // on the input edge used to teleport the lens across the grapple.
    if (injury || first) {
      reveal = injury?.open || 0;
      highCut = injury?.zone === 0;
      withdraw = 0;
    } else withdraw = min(1, withdraw + dt / (p.lookHold ? 0.123 : 0.226));
    const opening = reveal * (1 - smooth(withdraw));
    // The high exit rotates in place about the harness. Stay close
    // enough to read the legs opening across the wounded shoulder.
    // Keep this weight through the ease back to manual control.
    const aerial = highCut ? opening : 0;
    const separate = opening * range * Math.min(0.51, 0.395 * cam.aspect);
    if (injury) aim.copy(injury.point);
    // A raised wrist can cross the whole frame in a fraction of a
    // second. Lead a long guard toward the neck. Hand the shot back
    // to the actual wrist as it settles over the shoulder.
    if (
      g.assisted &&
      part &&
      e?.guard &&
      e.guard.age < e.guard.rise &&
      blocksWith(e, p.zone) &&
      (p.hooked === e || p.pass?.drive)
    ) {
      const span = smooth((point.distanceTo(e.nape) - 7) / 5);
      aim.lerp(e.nape, (0.68 - 0.13 * smooth((1 - cam.aspect) / 0.48)) * span);
    }
    // A finishing pass can send the scout and the body to opposite sides
    // of a roof. In tracking mode, ease out with the fall until the next
    // target. A hand-steered camera or a fresh roof hook always wins.
    const fall = finishingFall(g);
    const watch = fall ? smooth((fall.age - 0.065) / 0.43) * (g.swarm ? 1 : smooth(g.next / 0.32)) : 0;
    lastPass = g.swarm ? watch || max(0, lastPass - 2.7 * dt) : 0;
    const release = watch ? 0 : smooth(lastPass);
    const torso = watch ? fall.chest.p.clone().lerp(fall.hip.p, 0.25) : null;
    if (torso) aim.lerp(torso, watch);
    crossingUnit = crossing(g, anchor, crossingUnit);
    if (crossingUnit) aim.copy(crossingUnit.pivot);
    // If the scout lands a storey up, gain enough height to look
    // over the tiles. Ease the height out independently of the aim
    // so the player can look away immediately without a camera cut.
    const lift =
      torso && g.swarm && !still
        ? watch * smooth((fall.age - 0.16) / 0.68) * smooth((anchor.y - torso.y + 1) / 6)
        : 0;
    overlook = watch ? settle(overlook, lift, 9, dt) : min(overlook, release);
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
    const act = p.flightState?.action;
    const drive = act?.drive && act.cancel == null;
    // Shoulder framing follows the load, not the cable disappearing.
    // Let the waist travel across the frame as it rounds the last metre.
    // Steering always releases the view, including in the middle of a cut.
    const show = drive && locked && !still && !p.lookHold && !holdShot && p.pass;
    const framed =
      show && !act.drive.overhead
        ? smooth(act.age / 0.135) * smooth((act.duration - act.age + 0.035) / 0.22)
        : 0;
    flank = settle(flank, framed, framed > flank ? 18 : p.lookHold ? 24 : 12, dt);

    let u = locked ? atan2(aim.x - anchor.x, anchor.z - aim.z) : p.view;
    // A long upper arm can fold back across the lens as the wrist
    // reaches the neck. Ease onto the open side during the draw.
    const guardCut = locked && drive && act.drive.guardArc;
    const behind = guardCut
      ? smooth(abs(guardCut) / 0.45) *
        smooth(act.age / 0.28) *
        (1 - smooth((act.age - act.duration - 0.14) / 0.29))
      : 0;
    if (behind) u += deltaAngle(u, pi - e.yaw) * behind;
    const v = locked
      ? clamp(atan2(dy - 0.45, d), p.perch ? -1.14 : -0.96, 1.06)
      : p.free || g.trial
        ? p.pitch
        : -0.11;
    if (watched !== e) {
      watched = e;
      pan = Math.abs(deltaAngle(yaw, u)) > 0.89 ? 0.48 : 0;
    }
    pan = max(0, pan - dt);
    let turn = deltaAngle(yaw, u);
    // Cap yaw velocity through a pass. Match the target tightly in the strike window.
    const before = yaw;
    const recovery = locked && e?.pose.rise;
    const slew = (p.free && !assisting ? 17.4 : recovery ? 4.6 : lerp(6.9 - 3.4 * flank, 5.9, behind)) * dt;
    yaw += first
      ? turn
      : clamp(turn * decay(locked ? (pan ? 5.96 : p.ready ? 16 : 10.2) : p.free ? 34 : 21, dt), -slew, slew);
    const landing = follow ? p.fallView * (1 - watch) : 0;
    pitch = settle(
      pitch,
      lerp(v, -0.265, landing),
      recovery ? 5.5 : assisting ? 10.5 : p.free ? 33 - 29 * release : 8.2,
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
    // In a duel with one target, preserve the shoulder offset as the
    // first aiming input takes over. Keep the wider Swarm view for a pan.
    const lineUp = !g.swarm && p.ready && p.cable === "titan";
    const approach = (locked || lineUp) && p.cable === "titan" ? smooth((15 - p.dist) / 10) : 0;
    const exit = act?.exit ? 1 - smooth((act.age - act.duration - 0.25) / 0.39) : 0;
    const closeUp =
      still || !e || (p.lookHold && !lineUp) || p.cable === "roof" || holdShot
        ? 0
        : (1 - portrait * 0.89) * (1 - watch) * max(approach, p.pass && locked ? 1 : 0, exit);
    detail = settle(detail, closeUp, closeUp > detail ? 8.9 : 5.3, dt);
    // Let the pilot fill the foreground during a fast catch. Preserve the
    // full search angle on manual aim, the flight course and small screens.
    // A cut already has its own close shot; blend between the two booms.
    const airborneFrame =
      still || g.trial || p.lookHold || !p.grappleAssist || holdShot
        ? 0
        : (1 - smooth((0.95 - cam.aspect) / 0.48)) *
          (1 - watch) *
          max(flying * 0.88, motion, p.cable ? 0.83 : 0);
    flightFrame = settle(flightFrame, airborneFrame, airborneFrame > flightFrame ? 9.4 : 5, dt);
    const catchUp = flightFrame * (1 - 0.66 * detail);
    const stretch = followArc(g, locked, still, speed);
    airborne = settle(airborne, stretch ?? 0, stretch === null ? 11.6 : stretch > airborne ? 7 : 4.2, dt);
    const chase = airborne * (1 - 0.86 * detail);
    // Come forward along a fast hip line in open air. Release this
    // framing as the player aims, the floor rises or a cut takes over.
    const along = speed > 1 ? (p.vel.x * sin(p.view) - p.vel.z * cos(p.view)) / speed : 0;
    const onWire =
      stretch && p.cable === "roof" && !p.swing
        ? smooth((along - 0.6) / 0.31) *
          stretch *
          smooth((speed - 21) / 18) *
          smooth((cam.aspect - 0.96) / 0.57)
        : 0;
    wire = settle(wire, onWire, onWire > wire ? 13.4 : stretch === null || p.swing ? 12 : 7, dt);
    // At the top of a jump the posture opens and the legs hang below
    // the harness. Lower the eye with them without changing mouse pitch.
    const tall = stretch === null ? 0 : flying * (1 - smooth((speed - 12) / 14));
    hang = settle(hang, tall, tall > hang ? 12.5 : 8, dt);
    const absorb = stretch !== null && p.land ? 1 - smooth((p.land / p.impactDuration - 0.37) / 0.6) : 0;
    // Ease into the crossing on the blades' clock. The view opens again
    // before a new line takes tension. Preserve the player's heading and
    // the collision boom, particularly for low cuts against a roof.
    const cut = act?.locked && act.move === "strike" && act.cancel == null;
    const beat = cut ? act.age - act.duration : 0;
    const accent = cut && !act.prone && !act.zone && (act.paired || act.form === "rake");
    // Decide once at commitment. The penultimate kill still needs a
    // wide exit even though the count falls to one halfway through.
    const punchIn =
      !still &&
      cut &&
      !act.crowd &&
      !watch &&
      (!p.cable || (drive && p.pass)) &&
      !p.dash &&
      (p.pass || act.exit)
        ? (drive
            ? smooth(act.age / 0.17) * (0.56 + 0.44 * smooth((beat + 0.16) / 0.18))
            : smooth(act.age / 0.085)) *
          (1 - smooth((beat - (accent ? 0.19 : 0.06)) / (accent ? 0.49 : 0.31))) *
          (1 - 0.86 * portrait)
        : 0;
    fov = settle(
      fov,
      max(
        g.swarm && !punchIn ? 0 : 39,
        58 -
          (accent ? 26 : 16) * punchIn -
          8.6 * catchUp -
          5.7 * chase -
          4.3 * wire +
          9 * absorb -
          6.7 * detail -
          6 * aerial +
          watch * 7 -
          13 * overlook * (1 - portrait) +
          13 * motion +
          near * 4 +
          (p.dash ? 8 : 0) +
          portrait * 9 +
          coast * 3,
      ),
      6.2 + 9 * punchIn,
      dt,
    );
    const wideShot =
      locked && holdShot ? (recovery ? smooth((1 - recovery.age / recovery.duration) / 0.46) : 1) : 0;
    // During a grapple on a fallen neck a thick back can fill the frame.
    // Open the view above the shoulder until it rolls away on the rise.
    const breadth = locked && holdShot ? e.model.profile.body[1] * e.model.scale : 0;
    const ease = e?.fall
      ? smooth((e.fall.age - 0.16) / 0.49)
      : recovery
        ? 1 - smooth(recovery.age / (recovery.duration * 0.48))
        : 0;
    const shoulderView = smooth((breadth - 0.187) / 0.129) * ease;
    // Once tension checks the pilot's approach, move in along the
    // clear side of the neck. Open back up before the next acceleration.
    const settleAtNeck = shoulderView
      ? shoulderView * smooth((6.8 - anchor.distanceTo(point)) / 3.8) * (1 - smooth((speed - 3) / 16))
      : 0;
    neckFrame = settle(neckFrame, settleAtNeck, settleAtNeck > neckFrame ? 5 : 9, dt);
    const boomLength =
      3.67 +
      shoulderView * 1.96 +
      1.18 * opening -
      1.66 * aerial +
      watch * min(6, e?.h * 0.21 || 0) +
      2.54 * wideShot +
      0.81 * motion +
      0.57 * near +
      0.24 * flying +
      portrait * 0.88 +
      1.38 * coast -
      catchUp * (0.97 + 1.31 * coast) -
      detail * (p.free ? 1.62 : 0.76) -
      chase * (0.69 + 1.62 * portrait);
    const travel = boomLength - wire * clamp(boomLength - 2.84, 0, 1.38);
    range = settle(range, travel, travel > range ? 7.3 : 4.9 + 3.1 * wire, dt);
    shoulder = settle(
      shoulder,
      (1.12 + 0.22 * near - 0.31 * coast + 0.039 * catchUp + 0.219 * wire) * min(cam.aspect / 1.54, 1),
      5,
      dt,
    );
    // Looking down from a ledge, lift the view over its near edge.
    // Pitch alone can bury the crouching target beneath the parapet.
    ledge = settle(ledge, e?.low && p.ground ? 0.92 * smooth((-pitch - 0.54) / 0.51) : 0, 18, dt);
    const height =
      0.72 +
      ledge +
      flying * 0.31 -
      0.27 * catchUp +
      near * 0.1 +
      max(watch, release) * 2.28 -
      0.33 * detail -
      0.31 * chase -
      0.405 * hang -
      0.244 * wire;
    if (recovery && !first) steerBoom(g, anchor, point, height, before, dt);
    let f = new V(sin(yaw) * cos(pitch), sin(pitch), -cos(yaw) * cos(pitch));
    const r = new V(cos(yaw), 0, sin(yaw)),
      up = r.clone().cross(f);
    const slideBy =
      ((p.free && !locked) || (follow && !holdShot && !p.cable)) && !p.pass && !p.ready && !g.trial
        ? fixtureOffset(g.district, anchor, r, p.vel, shoulder, range, locked)
        : 0;
    const lateral = settle(shiftSide, slideBy, slideBy < shiftSide ? 19 : 8, dt);
    shiftSide = locked || first ? lateral : max(shiftSide - 22 * dt, lateral);
    const sideView = flank * (1 - 0.81 * portrait) * (g.swarm ? 0.57 : 1);
    // Give a rolling blade its full radius. The straight knee sweep
    // only needs the extra room on a narrow landscape view.
    const sweep = act?.drive?.name === "sweep";
    const arc = sweep && act.drive.style === "roll" ? 1 : sweep ? smooth((1.65 - cam.aspect) / 0.34) : 0;
    cam.position
      .copy(anchor)
      .addScaledVector(f, -range + (0.89 - 0.72 * arc) * sideView)
      .addScaledVector(r, shoulder + separate + shiftSide + 1.84 * sideView)
      .addScaledVector(up, height + 0.28 * sideView);
    if (overlook > 0.001) {
      cam.position.y += Math.min(6.4, e.h * 0.46) * overlook;
      cam.position.addScaledVector(r, 2.8 * overlook * (1 - portrait));
    }
    finish.place(cam, g, anchor, r, torso, portrait, dt, still, lastLens, lastAnchor);
    // As the view passes over a sloping roof, open enough space
    // under the boots to see the instant they take the weight.
    const backing = follow && !holdShot && !p.cable;
    ridgeView = settle(ridgeView, backing ? smooth(-slideBy / (shoulder + 1.52)) : 0, backing ? 11 : 17, dt);
    cam.position.y += 0.83 * ridgeView;
    const clearBoot =
      backing && !p.pass && !p.ready && !still ? acrossRidge(g.district, p.pos, cam.position) : 0;
    tileLift = settle(tileLift, clearBoot, clearBoot > tileLift ? 28 : 14, dt);
    cam.position.y += tileLift;
    // Across a crest the feet disappear before the harness does.
    // Lift through the last stride and carry that rise into the hook.
    const running =
      stretch !== null && p.ground && !p.cable && !p.ready && !p.pass
        ? smooth((speed - 4) / 4) * smooth((0.16 - pitch) / 0.16)
        : 0;
    const ridgeLift = running
      ? running * min(1.43 + 0.83 * portrait, acrossRidge(g.district, p.pos, cam.position, p.vel))
      : 0;
    const sweepHeight = stepSpring(stepUp, probe.set(0, ridgeLift, 0), dt).y;
    cam.position.y += sweepHeight;
    const crest = locked ? ridgeView : 0;
    if (shoulderView > 0) {
      cam.position.y += 2.58 * shoulderView;
      cam.position.z = lerp(cam.position.z, anchor.z, 0.24 * shoulderView);
      cam.position.x = lerp(cam.position.x, anchor.x, 0.24 * shoulderView);
    }
    if (shoulderView && neckFrame > 0.002) {
      // Offset toward the street before the ordinary roof sweep.
      const slide = -clamp(probe.subVectors(e.nape, e.pivot).dot(r), -1, 1);
      probe
        .set(-sin(yaw) * 5.26, 1.43, cos(yaw) * 5.26)
        .add(anchor)
        .addScaledVector(r, 2.53 * slide);
      cam.position.lerp(probe, neckFrame);
    }
    const manual = still || p.lookHold || holdShot || p.handSteered;
    dive.lineUp(cam, anchor, e?.nape, p, locked && !manual, fov, dt);
    dive.place(cam, anchor, act, show, yaw, fov, dt, manual);
    const passing = g.swarm
      ? passCrowd(
          g,
          anchor,
          cam.position,
          bypass,
          dt,
          locked && !still && !holdShot && !p.lookHold && !p.pass,
          cam.aspect,
        )
      : 0;
    // A high shot from a roof puts the ideal camera below the scout's
    // feet. Slide in along the roof instead of bouncing the lens above
    // her head, which would point the reticle back down at a Titan.
    const lookingUp = p.free && !locked ? smooth((pitch - 0.26) / 0.69) : 0;
    const floor = min(p.floor + 0.32, anchor.y - 0.55);
    const nearFloor = lookingUp * smooth((floor + 0.18 - cam.position.y) / 1.65);
    cam.position.lerp(anchor, 0.39 * nearFloor);
    if (lookingUp) cam.position.y = max(cam.position.y, floor);
    cam.position.y = max(0.46, cam.position.y);
    // On a knee dive the camera crosses the last course of tiles before
    // the boots leave the roof. Include the eaves throughout the approach.
    const diving = p.divingSlash || (act?.diving && act.cancel == null && beat < 0.29);
    const lens =
      ((locked && holdShot) || finish.releasing || diving) && !g.forest ? roofLens(g.district) : g.district;
    probe.setScalar(0);
    if (lens !== g.district && !p.zone && !recovery && p.cable === "titan")
      neckAtEave(g.district, point, cam.position, surfaceHit, probe);
    cam.position.add(stepSpring(eaveSlide, probe, dt));
    avoid(
      lens,
      anchor,
      cam.position,
      p.vel,
      dt,
      p.ground,
      locked && (holdShot || show) ? point : watch > 0.38 ? torso : injury?.point,
      locked && holdShot && !p.ready && !recovery && !g.forest,
    );
    wide = Math.max(smooth(1 - boom) * 21, 27 * nearFloor, ridgeView * 4.2, settle(wide, 0, 6, dt));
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
    // The lock can switch while the pilot flies around the shoulder. Ease
    // out of the long look-ahead instead of moving the aim to the nape in one tick.
    sightRange = settle(sightRange, p.free && !p.lookHold && !p.ground ? 1 : 0, 14, dt);
    focus
      .copy(anchor)
      .addScaledVector(
        f,
        p.free || g.trial
          ? 24 / (1 + 4.4 * smooth(release * 3))
          : lerp(clamp(d, 4, 24), 24, max(wire, sightRange)),
      )
      .addScaledVector(r, -0.43 * min(cam.aspect, 1))
      .addScaledVector(up, 0.51 - 0.405 * hang);
    // The body extends well below the belt in a tucked release. Hold space
    // for the trailing boot and the strike cue while the line is guiding.
    guideBias = settle(
      guideBias,
      !holdShot && ((locked && !p.lookHold) || lineUp) ? 0.037 * catchUp + 0.049 * detail : 0,
      p.lookHold ? 24 : 14,
      dt,
    );
    if (guideBias || wire)
      focus.addScaledVector(up, -(guideBias + 0.105 * wire) * focus.distanceTo(cam.position));
    if (landing || (follow && (p.ground || p.pass?.move))) {
      const center = anchor.clone().addScaledVector(f, 0.85);
      const close = p.pass?.move ? 0.25 * smooth(p.pass.progress * 6) * smooth((1 - p.pass.progress) * 6) : 0;
      const low = p.ground ? 0.41 * smooth((v - 0.18) / 0.66) : 0;
      focus.lerp(center, max(landing * 0.98, low, close));
    }
    if (opening) {
      const pilot = anchor.clone().sub(cam.position).normalize();
      // The departing frame tracks the current bearing. It never keeps
      // a hidden lock on a wound after a player moves the mouse.
      const face = probe;
      if (injury) {
        face.subVectors(aim, cam.position).normalize();
        departure.set(face.dot(r), face.dot(up), face.dot(f));
      } else {
        face
          .copy(f)
          .multiplyScalar(departure.z)
          .addScaledVector(r, departure.x)
          .addScaledVector(up, departure.y);
      }
      const midpoint = pilot.lerp(face, 0.5).normalize();
      focus.lerp(midpoint.multiplyScalar(focus.distanceTo(cam.position)).add(cam.position), opening * 0.97);
    }
    finish.aim(cam.position, focus, anchor, torso, watch, overlook);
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
      focus.lerp(
        middle.multiplyScalar(delta.length()).add(cam.position),
        0.66 * near * portrait * (1 - opening),
      );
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
    // Keep the same shoulder framing as the boom rises. The corner
    // solver below can shorten the focus vector to a single metre.
    if (sweepHeight > 0.001) {
      focus.y -=
        sweepHeight *
        0.82 *
        max(0, focus.distanceTo(cam.position) / max(1.5, cam.position.distanceTo(anchor)) - 1);
    }
    // When a parapet sweeps behind the pilot, arc the shortened boom up over
    // the free end of the line. The pilot stays in frame even on a narrow phone.
    const corner = 3.85 - 0.96 * chase;
    if (gap < corner) {
      const fraction = smooth((corner - gap) / (corner - 0.94)) * (1 - lookingUp);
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
      const center = toward.lerp(target, bias).normalize().add(cam.position);
      // With a wall directly behind the harness, the raised lens is almost
      // over the Scout. Looking back at her feet can reverse a free aim up.
      const manual = p.free && !locked && !p.cable && !p.pass && !p.ready && !g.trial;
      const framePilot = manual ? smooth((gap - 0.7) / 1.65) : 1;
      focus
        .sub(cam.position)
        .normalize()
        .add(cam.position)
        .lerp(center, framePilot * max(Math.sqrt(fraction), smooth(alley * 2.4)));
    }
    // A corner can cut several metres off the boom in one tick. Travel
    // around the corner while the scout descends. Reject a slower path
    // if it would put the lens in a wall or hide the strike window.
    // Finish the turn after the boom clears the corner. An abrupt
    // return to its full length can put the scout behind the old lens.
    const closeWall = (gap < corner || rounding) && !p.pass && !p.ready && p.cable !== "roof";
    rounding = false;
    if (!first && dt && locked && (holdShot || torso || closeWall)) {
      const travel = lastLens.distanceTo(cam.position);
      const advance = dt * (alley && p.ground ? 25 : 56);
      const blocked = p.ready && !clearLane(lens, cam.position, point, 0.22);
      if (travel > advance || blocked) {
        const step = Math.min(1, advance / Math.max(travel, 0.001));
        const aim = lastLens.clone().lerp(cam.position, step);
        // A line between two short booms can intersect the pilot as she
        // rises past a parapet. Swing in her moving frame on tight turns.
        // The same visibility and clearance tests below still apply.
        const leavingKnee = e?.fall?.temporary && !p.cable && point.y > anchor.y + 6;
        if (closeWall && (!holdShot || leavingKnee) && !torso && lastAnchor.lengthSq()) {
          const from = lastLens.clone().sub(lastAnchor);
          const to = cam.position.clone().sub(anchor);
          const arc = from.angleTo(to);
          if (arc > 8.5 * dt && from.length() < 6) {
            const reach = clamp(to.length(), from.length() - advance, from.length() + advance);
            const rotation = cam.quaternion.clone().setFromUnitVectors(from.normalize(), to.normalize());
            const swing = cam.quaternion
              .clone()
              .identity()
              .rotateTowards(rotation, 8.5 * dt);
            from.applyQuaternion(swing).multiplyScalar(max(1.85, reach)).add(anchor);
            // A broad display has room to cut the corner until the
            // lens is nearly over the pilot. Follow the same arc there
            // to avoid overtaking her during a vertical dash.
            const close = smooth((4.9 - lastLens.distanceTo(lastAnchor)) / 2.4);
            aim.lerp(from, max(portrait, close));
          }
        }
        // A prone neck can come to rest right against the bark. If a
        // padded sight line misses every candidate, try the narrower
        // visible slit before snapping the lens several metres forward.
        const fan = blocked && recovery ? 24 : 15;
        const end = blocked ? 2 * fan : fan;
        // Camera right can run parallel to the very edge that hides the
        // neck. If the orbit failed, slide across the roof or trunk along
        // world axes within the same motion budget.
        const slide = holdShot && p.ready ? 32 : closeWall && !holdShot ? 2 : 0;
        // The scout can already be below an overhang. In a pinched
        // alley keep a continuous path inside the eave before allowing
        // a camera cut. Both searches still reject the walls.
        const fanSize = end + slide;
        const attempts = lens === g.district ? fanSize : 2 * fanSize;
        for (let candidate = 0; candidate < attempts; candidate++) {
          const n = candidate % fanSize;
          const district = candidate < fanSize ? lens : g.district;
          const i = n % fan;
          probe.copy(aim);
          if (n >= end && !holdShot) {
            // On a dash parallel to a facade, camera right can run
            // along the wall. Try the scout's own lane on each street
            // axis before cutting directly to an overhead view.
            probe.lerpVectors(lastLens, cam.position, step);
            const axis = n === end ? "x" : "z";
            probe[axis] = anchor[axis];
          } else if (n >= end) {
            const j = n - end;
            probe.lerp(lastLens, 0.5);
            probe[j % 2 ? "x" : "z"] += (j % 4 < 2 ? 1 : -1) * (1 + Math.floor(j / 4)) * 0.45;
            probe
              .sub(lastLens)
              .clampLength(0, advance + 0.45)
              .add(lastLens);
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
    skim.adjust(
      e,
      p,
      cam.position,
      focus,
      anchor,
      r,
      lens,
      dt,
      !still &&
        !first &&
        !recovery &&
        !holdShot &&
        !g.trial &&
        !p.ground &&
        !p.lookHold &&
        (p.cable || p.pass || p.ready || p.vel.lengthSq() > 144),
    );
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
            probe.y > lens.surface(probe.x, probe.z, 0.15) + 0.14 &&
            clearLane(lens, anchor, probe, 0.1) &&
            (!p.ready || clearLane(lens, probe, point, 0.18))
          ) {
            cam.position.copy(probe);
            break;
          }
        }
      }
    }
    // With a falling target, the boom can have to climb a whole
    // gable. Follow the line between the two bodies from the current
    // lens, including any obstruction, as the head goes down.
    const tumble =
      locked && e?.fall?.temporary
        ? smooth((e.fall.age - 0.11) / 0.22) * (1 - smooth((e.fall.age - 0.62) / 0.36))
        : 0;
    if (shoulderView > 0 || tumble || (locked && passing) || crest) {
      const pilot = anchor.clone().sub(cam.position).normalize();
      const target = point.clone().sub(cam.position).normalize();
      // At a high knee exit a short boom can pass between the Scout and
      // the falling head. Do not aim through the midpoint of opposite rays.
      const split = tumble && !p.ready && !p.pass ? smooth((0.24 - pilot.dot(target)) / 0.66) : 0;
      const middle = pilot
        .lerp(target, 0.52 - crest * (0.177 + 0.073 * portrait) - split * 0.26)
        .setLength(focus.distanceTo(cam.position))
        .add(cam.position);
      focus.lerp(middle, max(shoulderView * 0.89, tumble * 0.88, passing * 0.76, crest * 0.9));
    }
    if (follow && !holdShot && !p.pass && !p.ready && !injury && !torso && !p.cable) {
      // A one-frame plant on a roof can become a jump immediately.
      // Carry the boot framing through takeoff while the boom clears the edge.
      const weight = p.ground ? 1 : max(smooth((-p.vel.y - 1.5) / 8), smooth(p.ignition / 0.24));
      frameBoots(cam.position, focus, anchor, fov + wide, weight);
    }
    // Keep the last stride of a landing in shot without changing the
    // aiming ray of a stationary scout or a manual upward hook.
    if (stretch !== null && cam.aspect > 0.96 && airborne > 0.001) {
      const ease = smooth(airborne / 0.1) * smooth((0.16 - p.pitch) / 0.16);
      frameBoots(cam.position, focus, anchor, fov + wide, ease * smooth((cam.aspect - 0.96) / 0.32));
    }
    // Compose the crossing around the belt and contact together. Let go
    // as the body clears the blade, before the next grapple can take over.
    // When a leg gives way, finish the blade arc in view before following
    // the falling head up. Ease this handoff over the start of the tumble.
    const followKnee = (act?.zone === 1 || act?.zone === 2) && e?.fall?.temporary;
    if (punchIn && !p.ground && (!holdShot || followKnee)) {
      const center = probe.copy(anchor);
      if (!act.zone && e?.hp) center.lerp(e.nape, 0.38 * (1 - smooth((beat - 0.03) / 0.15)));
      center.sub(cam.position).setLength(focus.distanceTo(cam.position)).add(cam.position);
      const hold = followKnee ? 1 - smooth((beat - 0.11) / 0.19) : 1;
      focus.lerp(center, 0.83 * punchIn * hold);
    }
    if (flank > 0.001 && point) {
      // Weight directions, not distances. A distant target should not
      // pull a nearby inverted pilot out of frame at the top of a dive.
      const center = probe.subVectors(anchor, cam.position).normalize();
      const subject = point.clone().sub(cam.position).normalize();
      center.lerp(subject, 0.38).setLength(focus.distanceTo(cam.position)).add(cam.position);
      focus.lerp(center, flank * 0.98);
    }
    dive.aim(cam, focus);
    lastAnchor.copy(anchor);
    // A trunk during a rise or a fast knockback across the line of sight
    // can split the pilot from the shoulder. Keep the scout in the portrait
    // safe area until the next opening. Manual aim keeps control of the lens.
    // In Swarm the last runner can fall behind a fast Scout while the
    // next shoulder is already in reach. Follow the harness between
    // targets even on a wide screen, leaving room for the new cue.
    const transfer = !p.free && g.swarm?.alive && g.next && !e.hp;
    const weight = transfer ? 1 : portrait;
    if (locked && weight && !p.ready && !p.pass) {
      const aim = probe.subVectors(focus, cam.position);
      const subject = anchor.clone().sub(cam.position).setLength(aim.length());
      const angle = aim.angleTo(subject);
      const width = transfer ? min(cam.aspect, 0.65) : cam.aspect;
      const limit = Math.atan(width * (recovery ? 0.64 : 0.8));
      if (angle > limit) focus.lerp(subject.add(cam.position), weight * (1 - limit / angle));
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
    // Hold a three-quarter profile through a combination so the lead
    // shoulder doesn't hide the opponent's guard. Drift in with range
    // rather than swinging the lens once per punch.
    const exchange = smooth((0.84 - d / height) / 0.4);
    const track = max(action(a), action(b), 0.321 * exchange);
    // Meet the rock over the shoulder while it rises. Return to the
    // open side as the elbow leads so the rival and the airborne stone
    // are separated before release.
    const windup = a.id === "beast" ? action(a) * (1 - smooth((a.wind - 0.67 + a.smash * 0.85) / 0.64)) : 0;
    const u = v - 0.966 + narrow * 0.231 - track * (1 - 0.56 * narrow) + windup * (2.04 - 0.84 * narrow);
    yaw += first ? deltaAngle(yaw, u) : deltaAngle(yaw, u) * decay(6.82, dt);
    const dir = new V(sin(yaw), 0, -cos(yaw));
    const center = at.clone().lerp(bt, 0.498);
    center.y = height * 0.488 + loft * 0.53;
    // On a phone the lag of the midpoint filter can crop the fighter
    // being driven backwards. Lead both the focus and the visible span
    // into the next tenth of a second of the catch step.
    // The hammer shot already reserves its full sweep and recoil.
    const smith = a.id === "war" ? a : b.id === "war" ? b : null;
    let width = d;
    if (narrow && !fallen && !smith) {
      const lead = 0.1 * narrow;
      center.addScaledVector(a.knock, lead * 0.5).addScaledVector(b.knock, lead * 0.5);
      width = max(
        d,
        Math.hypot(
          bt.x - at.x + lead * (b.knock.x - a.knock.x),
          bt.z - at.z + lead * (b.knock.z - a.knock.z),
        ),
      );
    }
    const span = a.low || b.low ? 0.66 : 0.45;
    const framing = (width * 0.71 + height * span) / (1.17 * cam.aspect) + width * 0.34;
    let dist = max(19, height * 1.204 + d * 0.346, (d * 0.84 + height * 0.48) * 0.79, framing) + loft * 1.17;
    if (smith && !fallen) dist += frameHammer(center, dir, cam.aspect, smith, smith === a, height, d);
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
      crossingUnit = null;
      detail =
        flank =
        flightFrame =
        airborne =
        wire =
        sightRange =
        shiftSide =
        ridgeView =
        tileLift =
        overlook =
        lastPass =
          0;
      hang = guideBias = ledge = reveal = withdraw = 0;
      highCut = false;
      lastAnchor.set(0, 0, 0);
      bypass.setScalar(0);
      skim.reset();
      finish.reset();
      dive.reset();
      eaveSlide.value.setScalar(0);
      eaveSlide.rate.setScalar(0);
      stepUp.value.setScalar(0);
      stepUp.rate.setScalar(0);
      eyeVelocity.set(0, 0, 0);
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
      if (!g.you && !shot && !g.down) finish.orient(cam, yaw);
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
      // A knee cut switches the target to the nape on this very tick.
      // Stay with the pilot through the edge of the stroke. Let the
      // new subject enter as the shoulder clears, or yield to the stick.
      const action = g.p.flightState?.action;
      const carry =
        assisting && action?.drive && action.exit && action.cancel == null
          ? 1 - smooth((action.age - action.duration) / 0.16)
          : 0;
      const guided = g.p.pass?.drive && assisting ? 1 : carry;
      // During a steep reel the Scout can climb past a shortened boom
      // at the eaves. Let the tracking lens catch the cue before the cut.
      const lift =
        g.p.driveWindow && !g.p.zone && !g.p.pass
          ? smooth((g.p.vel.y - 8) / 10) * smooth((18 - g.p.dist) / 6)
          : 0;
      const maxTurn = lerp(g.p.free && !g.down ? 18 : 11.7 + 3 * lift, 8.2, guided) * dt;
      const catchingUp = !first && !g.you && !shot && dt > 0 && previous.angleTo(cam.quaternion) > maxTurn;
      if (catchingUp) {
        cam.quaternion.copy(previous.rotateTowards(cam.quaternion, maxTurn));
      }
      const trackingFall = (downed(g.e) && (assisting || !g.p.free)) || finishingFall(g);
      if (
        !g.you &&
        !shot &&
        !g.down &&
        (rounding ||
          boom < 0.9 ||
          trackingFall ||
          ((catchingUp || g.p.ready || guided || cam.aspect < 1) && (!g.p.free || assisting)))
      ) {
        // A wall can force the boom overhead. Keep fitting the scout
        // until the view has also caught up, including the first frame
        // after the lens itself has cleared the corner.
        actual.copy(g.p.pos).add(UP).sub(cam.position).applyQuaternion(cam.quaternion.clone().invert());
        // The scissor cut opens both blade tips outside the pilot's reach.
        const outstretched = g.p.pass?.wide || g.p.pass?.drive?.name === "shear";
        const margin = guided * (outstretched ? 1.48 : 1.12 - 0.47 * dive.weight);
        const extent = max(abs(actual.y) + margin, (abs(actual.x) + margin) / cam.aspect);
        let need = (360 / pi) * atan2(extent, -0.82 * actual.z);
        if ((g.p.ready || g.p.pass?.drive) && (!g.p.free || assisting)) {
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
