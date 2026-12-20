// Short-lived impulses from animated limbs and projectiles, in the same
// energy units as the fall solver. Only motion into the surface counts.
import { V, clamp } from "../shared.mjs";
import { strikeTrees } from "./grove.mjs";
import { nearby } from "./ward.mjs";
import { houseContact } from "../animation/contact.mjs";
import { gripCenter, ivoryTurn, crestZ } from "../animation/ivory.mjs";
import { strikeProps } from "../game/cargo.mjs";
import { perimeterStart } from "./perimeter.mjs";

const n = new V(),
  at = new V(),
  arc = new V();
const homes = new Set();

export function strike(g, id, home, point, normal, velocity, mass) {
  const speed = Math.max(0, -normal.dot(velocity));
  const energy = 0.5 * mass * speed * speed;
  const drift = velocity.clone().addScaledVector(normal, speed).clampLength(0, 12);
  const stage = g.district.hit(home, point, normal, energy, speed, drift);
  if (energy < 6 && !stage) return;
  g.emit("impact", point, clamp(Math.sqrt(energy / 88), 0.3, 1.4), id, { home, normal, stage, drift });
}

const velocity = new V(),
  origin = new V(),
  local = new V(),
  socket = new V();
function measure(joint, offset, e) {
  const previous = joint.userData.previous;
  if (!previous || !e.interval) return false;
  at.copy(offset).applyMatrix4(joint.matrixWorld);
  arc.copy(offset).applyMatrix4(previous);
  velocity
    .subVectors(at, arc)
    .divideScalar(e.interval)
    .clampLength(0, e.h * 2.2);
  return true;
}
const crest = [-0.159, 0, 0.159].map((y) => new V(0, y, crestZ).applyQuaternion(ivoryTurn));

// The leading edge of a flinch can throw an arm into a wall even
// when the Titan's feet are still planted. Ignore the slow recovery.
function flinch(e) {
  const a = e.pose.impacts?.at(-1);
  return a && a.age < 0.46 * a.mass ? a : null;
}

// Street furniture, the trees around the square and loose masonry
// yield even to a heavy backstep. Sample the corrected pose so that
// an animated palm stopped by a wall cannot hit a stall behind it.
export function disturbProps(g, e, size) {
  if (!g.emit || g.district.trunks || e.pose.rise || e.pose.opening || !e.interval) return;
  const attacking = e.smash > 0 || e.pose.punch > 0 || flinch(e);
  if (!attacking && e.vel.lengthSq() < 1.44 && !(e.knock?.lengthSq() > 4) && !e.loft) return;
  if (g.district.arena && e.pos.lengthSq() < (perimeterStart - e.h * (e.id === "war" ? 0.95 : 0.7)) ** 2)
    return;
  const { model: m } = e;
  const p = m.profile;
  function touch(joint, offset, radius) {
    if (!measure(joint, offset, e) || velocity.lengthSq() < 8) return;
    if (at.y < radius + 4.5) strikeProps(g, e.id, at, radius, velocity);
    if (at.y < radius + 14) strikeTrees(g, e.id, at, radius, velocity);
  }
  for (const side of m.sides) {
    const { foot, shin, hand, fore } = side;
    touch(foot, origin, p.leg[7] * 1.27 * size);
    touch(foot, local.set(0, -0.052, 0.134), p.leg[7] * 1.11 * size);
    touch(shin, local.copy(foot.position).multiplyScalar(0.45), p.leg[5] * size);
    touch(hand, local.set(0, -1.24 * p.hand * m.scale, 0), p.hand * 0.93 * size);
    touch(fore, local.copy(hand.position).multiplyScalar(0.5), p.arm[5] * size);
    if (e.id === "war" && side.s > 0) {
      gripCenter(m, socket);
      for (const tip of crest) touch(hand, local.copy(socket).add(tip), m.root.scale.y * 0.082);
    }
  }
}

// Test the free motion before the clearance IK deflects the hand. A long
// contact is one impulse, even when elbow and palm strike a tick apart.
export function hitFacade(g, e, state, size, nearbyHomes, horizon, side) {
  const punch = e.pose.punch;
  const light = punch > 0.18 && punch < 0.66 && side.s === (e.pose.link === 2 ? -1 : 1);
  if (!light) state.punched = false;
  if (e.pose.release || !g.emit) return;
  const swing = light || (e.smash > 0.14 && e.smash < 0.76);
  const recoil = !swing && flinch(e);
  if (swing ? (light ? state.punched : state.struck === e.sequence) : !recoil || recoil.hitWall) return;
  let best = Math.max(7, 0.42 * e.h);
  let hit;
  function test(point, radius, v, buildings) {
    if (v.lengthSq() < best * best) return;
    for (const home of buildings) {
      const depth = houseContact(g.district.block(home), point, radius, n);
      if (depth <= 0 || depth > radius) continue;
      const speed = -v.dot(n);
      if (speed <= best) continue;
      best = speed;
      hit = {
        home,
        point: point.clone().addScaledVector(n, depth - radius),
        normal: n.clone(),
        velocity: v.clone(),
      };
    }
  }
  if (recoil || (light ? !e.pose.kick : e.id !== "female")) {
    for (const { last, lead, r } of state.samples) {
      if (lead.lengthSq() <= (best * horizon) ** 2) continue;
      test(last, size * r, velocity.copy(lead).divideScalar(horizon), nearbyHomes);
    }
  }
  // Kicks, charges and lunges have a different leading body part. These
  // joints are outside clearance IK so the prior world pose gives the
  // velocity without feeding a collision back into the next sample.
  if (!recoil && (side.s === 1 || (light && e.pose.kick))) {
    const joint = (light ? e.pose.kick : e.id === "female")
      ? side.foot
      : e.id === "armored"
        ? side.arm
        : e.low
          ? e.model.bones.head
          : null;
    function sample(bone, offset, radius) {
      if (!measure(bone, offset, e)) return;
      if (velocity.lengthSq() > best * best) {
        nearby(at.x - radius, at.z - radius, at.x + radius, at.z + radius, homes, g.district);
        test(at, radius, velocity, homes);
      }
    }
    if (joint) sample(joint, origin, e.h * (e.low ? 0.103 : joint === side.foot ? 0.064 : 0.087));
    if (joint === side.foot) sample(joint, local.set(0, -0.057, 0.164), e.h * 0.043);
    if (e.id === "war" && side.s > 0) {
      gripCenter(e.model, socket);
      for (const tip of crest) sample(side.hand, local.copy(socket).add(tip), e.model.root.scale.y * 0.082);
    }
  }
  if (!hit) return;
  if (recoil) {
    // An involuntary impact loads the forearm alone. Never couple the
    // entire charge or weapon to the same blow, even on the second hand.
    recoil.hitWall = true;
    hit.velocity.clampLength(0, e.h * 1.14);
  } else if (light) state.punched = true;
  else state.struck = e.sequence;
  const mass = Math.min(
    0.56,
    (e.h / 17) ** 2.45 * (recoil ? 0.045 : light ? 0.059 : e.id === "armored" ? 0.175 : 0.11),
  );
  strike(g, e.id, hit.home, hit.point, hit.normal, hit.velocity, mass);
}

// Same acceleration as falling bodies and masonry. Solve the initial
// vertical speed for the locked endpoint and travel time. The resulting
// parabola can descend immediately on short, downward throws.
const gravity = 23;
const curvature = ({ duration }) => 0.5 * gravity * duration * duration;
export function stonePosition(shot, t, v = shot.pos) {
  v.lerpVectors(shot.from, shot.to, t);
  v.y += t * (1 - t) * curvature(shot);
  return v;
}

export function stoneVelocity(shot, t, v = new V()) {
  v.subVectors(shot.to, shot.from).divideScalar(shot.duration);
  v.y += gravity * shot.duration * (0.5 - t);
  return v;
}

// Cast the *curved* flight of the boulder, including the vertical speed
// of its descent. Recast if a roof disappears while the shot is airborne.
export function traceStone(district, shot) {
  const { from, to, duration, age, launch } = shot;
  const radius = Math.max(0.15, (launch?.scale?.x ?? 1) * 0.96);
  const start = clamp(age / duration, 0, 1);
  stonePosition(shot, start, at);
  nearby(
    Math.min(at.x, to.x) - radius,
    Math.min(at.z, to.z) - radius,
    Math.max(at.x, to.x) + radius,
    Math.max(at.z, to.z) + radius,
    homes,
    district,
  );
  const span = (from.distanceTo(to) + curvature(shot)) * (1 - start);
  const ticks = Math.max(1, Math.ceil(span / Math.min(radius * 0.3, 0.49)));
  let first = null;
  for (const home of homes) {
    const b = district.block(home);
    if (Math.min(at.y, to.y) > b.h + b.rise + radius) continue;
    for (let i = 0; i <= ticks; i++) {
      let t = start + (1 - start) * (i / ticks);
      if (first && t > first.t + (1 - start) / ticks) break;
      if (!houseContact(b, stonePosition(shot, t, arc), radius, n)) continue;
      let lo = Math.max(start, t - (1 - start) / ticks);
      for (let j = 0; j < 6; j++) {
        const mid = (lo + t) * 0.5;
        if (houseContact(b, stonePosition(shot, mid, arc), radius, n)) t = mid;
        else lo = mid;
      }
      if (first && t >= first.t) break;
      const depth = houseContact(b, stonePosition(shot, t, arc), radius, n);
      const velocity = stoneVelocity(shot, t);
      if (velocity.dot(n) >= 0) break;
      first = { home, t, point: arc.clone().addScaledVector(n, depth - radius), normal: n.clone(), velocity };
      break;
    }
  }
  shot.cover = first;
  shot.revision = district.version;
  // A scout standing directly on the receiving roof still gets the
  // complete parry window and the usual area hit if the parry fails.
  const underfoot = first && first.normal.y > 0.2 && first.point.distanceTo(to) <= radius * 1.65;
  shot.stop = first && !underfoot ? first.t : Infinity;
}

export function strikeStone(g, shot) {
  if (!shot.cover || shot.parried) return;
  const { home, point, normal, velocity } = shot.cover;
  strike(g, shot.sender.id, home, point, normal, velocity, 0.185);
}
