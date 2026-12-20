import { V, clamp, decay } from "../shared.mjs";
import { clearLane } from "./zones.mjs";
import { disabledArm } from "./vulnerability.mjs";

// A Hunt fighter can meet a scout cutting across its front before the
// scout gets round the shoulder. Keep the first clean nape approach open.
// Times are seconds from the warning. Lock is time left at commitment.
const counters = {
  attack: {
    name: "Rising hook",
    time: 0.81,
    lock: 0.29,
    reach: 0.415,
    recovery: 0.62,
    light: true,
    loss: 22,
    force: 25,
  },
  female: {
    name: "Palm strike",
    time: 0.72,
    lock: 0.27,
    reach: 0.4,
    recovery: 0.51,
    light: true,
    loss: 19,
    force: 22,
  },
  armored: { name: "Hammer fist", time: 0.97, lock: 0.35, reach: 0.426, recovery: 0.79, loss: 29, force: 28 },
  beast: { name: "Long sweep", time: 1.04, lock: 0.36, reach: 0.562, recovery: 0.83, loss: 26, force: 32 },
  colossal: { name: "Downsweep", time: 1.31, lock: 0.47, reach: 0.361, recovery: 1.04, loss: 34, force: 36 },
};
const up = new V(0, 1, 0),
  lead = new V(),
  aim = new V(),
  local = new V();

function mark(g, e, a, dt) {
  aim.copy(g.p.pos);
  aim.y += 0.91;
  // Read the motion only while winding up. Bound the lead so a direction
  // change on a taut line can still bait a genuine miss.
  lead
    .copy(g.p.vel)
    .multiplyScalar(a.check.lock * 0.54)
    .clampLength(0, e.h * 0.091);
  // Collision can pin the scout in front of the sternum. Don't lead
  // the hand through the ribs when forward input stays held.
  local.subVectors(aim, e.pos).setY(0);
  const radius = local.length();
  local.normalize();
  const inside = Math.max(0, Math.min(radius, e.h * 0.14) - radius - local.dot(lead));
  aim.add(lead).addScaledVector(local, inside);
  // A fast climb can carry the target over the shoulder before lock.
  // Finish the swing in front of the ribs instead of turning through
  // the neck or chasing the pilot all the way to the opposite roof.
  local.subVectors(aim, e.pos).applyAxisAngle(up, -e.yaw);
  const y = clamp(local.y, (e.id === "beast" ? 0.18 : 0.32) * e.h, 1.045 * e.h);
  local.z = Math.max(local.z, 0.026 * e.h);
  local
    .setY(0)
    .clampLength(0, a.check.reach * e.h)
    .setY(y);
  aim.copy(local).applyAxisAngle(up, e.yaw).add(e.pos);
  if (!dt) a.target.copy(aim);
  else a.target.lerp(aim, decay(13, dt));
  a.last.copy(g.p.pos);
}

export function beginIntercept(g, e, point) {
  const check = counters[e.id];
  const { p } = g;
  // A clean fly-by is faster than the windup. A head-on approach can
  // be fast too, but the chest will stop it. Read only the velocity
  // that would carry the pilot out of the striking lane in that case.
  if (
    !e.hunt ||
    !check ||
    e.age < (e.nextCheck || 0) ||
    e.openTime > 0 ||
    e.pose.rise ||
    e.loft ||
    g.you ||
    g.down ||
    p.ready ||
    p.pass ||
    p.stun ||
    p.invuln ||
    !p.health
  )
    return false;
  local.subVectors(point, e.pos).applyAxisAngle(up, -e.yaw).divideScalar(e.h);
  const d = Math.hypot(local.x, local.z);
  if (
    local.y < (e.id === "beast" ? 0.19 : 0.365) ||
    local.y > 1.035 ||
    local.z < -0.034 ||
    d < 0.082 ||
    d > check.reach
  )
    return false;
  if (p.vel.lengthSq() > 14 ** 2) {
    if (p.cable || p.dash || local.y > 0.87 || local.y < 0.43) return false;
    const toward = lead.subVectors(point, e.pos).setY(0).normalize().dot(p.vel);
    if (toward >= 0 || p.vel.lengthSq() - toward * toward > 12 ** 2) return false;
  }
  let side = local.x < 0 ? -1 : 1;
  // A short mark inside Beast's elbow is better caught across the body.
  if (e.id === "beast" && d < 0.34 && local.y > 0.535 && local.y < 0.96 && local.z > 0.105) side = -side;
  if (disabledArm(e, side)) return false;
  const limb = e.model.sides[side > 0 ? 1 : 0];
  const length = (limb.fore.position.length() + limb.hand.position.length()) * e.model.root.scale.y;
  if (limb.arm.getWorldPosition(aim).distanceTo(point) > length + 0.091 * e.h) return false;
  if (!clearLane(g.district, aim, point)) return false;

  const a = {
    check,
    side,
    light: !!check.light,
    age: 0,
    strikeAt: check.time,
    locked: false,
    warned: true,
    done: false,
    target: new V(),
    last: new V(),
    frames: {},
    load: 0,
    drive: 0,
    follow: 0,
  };
  mark(g, e, a, 0);
  e.guard = e.pose.intercept = a;
  e.pose.guardSide = side;
  e.nextCheck = e.age + check.time + check.recovery + 2.4;
  e.timeout = check.time + check.recovery + 0.68;
  e.sequence++;
  g.emit("warn", limb.hand.getWorldPosition(new V()), 0, "rear");
  return true;
}

export function trackIntercept(g, e, a, dt) {
  if (!a.locked) {
    mark(g, e, a, dt);
    a.locked = a.strikeAt - a.age <= a.check.lock;
  }
  return a.age >= a.strikeAt + a.check.recovery;
}

// The gold parry cue belongs to the committed hand. Leave the usual
// strike available to a player already clear of its path.
export function inIntercept(p, e, pad, district) {
  if (disabledArm(e, e.guard.side)) return false;
  aim.copy(p.pos);
  aim.y += 0.91;
  local.subVectors(aim, e.pos).applyAxisAngle(up, -e.yaw);
  if (local.z < -0.034 * e.h || Math.hypot(local.x, local.z) > e.guard.check.reach * e.h + pad) return false;
  const r = 0.087 * e.h + 0.59 + pad;
  if (aim.distanceToSquared(e.guard.target) > r * r) return false;
  // The player can reach cover during the windup. Test from the
  // striking shoulder, just as we did when choosing the target.
  if (!district) return true;
  const limb = e.model.sides[e.guard.side > 0 ? 1 : 0];
  return clearLane(district, local.setFromMatrixPosition(limb.arm.matrixWorld), aim);
}

const start = new V(),
  end = new V(),
  delta = new V();
const hand = new V(),
  elbow = new V(),
  previous = new V();
function swept(a, b, radius) {
  delta.subVectors(b, a);
  const t = clamp(-a.dot(delta) / Math.max(0.000001, delta.lengthSq()), 0, 1);
  return delta.multiplyScalar(t).add(a).lengthSq() <= radius * radius;
}

// The simulation poses the rig, then pushes its arms clear of walls.
// Test that result, including the travel between ticks relative to the
// scout. Only the last part of the forearm can deliver the strike.
export function interceptHit(g, e) {
  const a = e.guard;
  const left = a.strikeAt - a.age;
  const p = g.p;
  const { hand: wrist, fore } = e.model.sides[a.side > 0 ? 1 : 0];
  if (left > 0) {
    a.last.copy(p.pos);
    return false;
  }
  if (!a.done) {
    a.done = true;
    g.emit("swat", wrist.getWorldPosition(new V()), 0, e.id);
  }
  if (a.spent || left < -0.103 || disabledArm(e, a.side)) return false;
  aim.copy(p.pos);
  aim.y += 0.91;
  const scale = e.model.scale * e.model.root.scale.y;
  const { profile } = e.model;
  const radius = profile.hand * scale * (e.id === "beast" ? 1.23 : 1.35) + 0.71;
  hand.setFromMatrixPosition(wrist.matrixWorld);
  previous.setFromMatrixPosition(wrist.userData.previous);
  start.subVectors(previous, a.last);
  start.y -= 0.91;
  end.subVectors(hand, aim);
  let hit = swept(start, end, radius);
  if (!hit) {
    start.setFromMatrixPosition(fore.userData.previous).lerp(previous, 0.61).sub(a.last);
    start.y -= 0.91;
    elbow.setFromMatrixPosition(fore.matrixWorld).lerp(hand, 0.61);
    end.subVectors(elbow, aim);
    const forearm = profile.arm[5] * scale + 0.64;
    hit = swept(start, end, forearm) || swept(end, start.subVectors(hand, aim), forearm);
  }
  a.last.copy(p.pos);
  // A roof lip can intervene after commitment. The swept volume
  // alone cannot tell which side of a thin wall the target is on.
  if (!hit || !clearLane(g.district, hand, aim)) return false;
  a.spent = true;
  // Carry the direction of the actual blow into the existing knockdown.
  const kick = aim.clone().sub(e.pos).setY(0).normalize();
  delta.subVectors(hand, previous).setY(0).normalize();
  kick.addScaledVector(delta, 0.69).setLength(a.check.force);
  kick.y = e.id === "attack" ? 16 : e.id === "beast" ? 12 : 8;
  return kick;
}
