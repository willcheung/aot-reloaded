import { strikeContact, specialContact } from "./strike-contact.mjs";
import { readOpponent, restAfterPunch, approachDelay } from "./duelist.mjs";
import { contact, minSpace, reach } from "./striking.mjs";
export { reach } from "./striking.mjs";
import { receiveBlow, knockDrag } from "../animation/duel-impact.mjs";
import { checkFighters, checkBlow } from "../world/checks.mjs";
import { bruise } from "../world/bruise.mjs";
import { torsoRadius } from "../world/streets.mjs";
import { startFall, pendingLanding } from "../animation/fall.mjs";
import { V, pi, clamp, lerp, decay, smooth } from "../shared.mjs";
import {
  giant,
  horizontal,
  turnTo,
  facing,
  advanceGiant,
  poseGiant,
  titanMass,
} from "../characters/giant.mjs";
import { startWind, act, cancel, throwStone, checkStones, releaseAt, pursuitPace } from "./rival.mjs";
import { roster } from "../characters/blueprints.mjs";
import { materialize } from "./forge.mjs";
const { min, max, atan2 } = Math;
const up = new V(0, 1, 0);
function fighter(index, z, yaw) {
  let a = giant(index, 0, z, yaw);
  a.hp = a.maxHp = 100;
  a.stamina = 100;
  a.recover = 0;
  a.dodge = 0;
  a.light = 0;
  a.sprint = 0;
  a.special = 0;
  a.invuln = 0;
  a.brace = false;
  a.buffer = 0;
  a.bufferSpecial = 0;
  a.link = 0;
  a.chain = 0;
  a.knock = new V();
  a.drive = new V();
  a.pose.link = a.link;
  a.pose.contact = new V();
  return a;
}
export function setupClash(g) {
  let i = g.start,
    j = g.rival;
  if (j === i || j < 0 || j >= roster.length || !Number.isInteger(j)) j = (i + 3) % roster.length;
  g.you = fighter(i, 14, pi);
  g.e = fighter(j, -14, 0);
  g.e.timeout = approachDelay(g.e);
  g.e.maxHp = g.e.hp = g.night ? 138 : 100;
  poseArrival(g);
  g.emit("spawn", g.e.pos, 1, g.e.id);
}
// Keep both guards alive throughout the opening camera move. Sample
// their eye lines together, without advancing a turn, attack or timer.
// A skipped transformation also starts from a ready stance.
export function poseArrival(g) {
  const { you, e, arrival, time } = g;
  you.pose.emerge = arrival < 0 ? 0 : 1 - smooth((arrival - 0.62) / 1.14);
  contact(you, e, 0);
  contact(e, you, 0);
  // During the flash, carry the rival's gaze up from the scout.
  if (arrival >= 0 && arrival < 0.94) {
    const rise = smooth((arrival - 0.5) / 0.44);
    e.pose.focus.lerp(you.pos, 1 - rise);
    e.pose.focus.y += 1.57 * (1 - rise);
  }
  poseGiant(you, time, g);
  poseGiant(e, time, g);
}
function blow(g, a, b, damage, heavy, location = null, knockScale = 1) {
  const ally = a === g.you;
  if (b.hp <= 0 || a.hp <= 0) return;
  let deflect = b.ward > 0 || (b.brace && b.stamina > 0);
  if (b.invuln > 0) {
    g.emit("evade", b.heart);
    if (!ally) g.score += 110;
    return;
  }
  damage = Math.round(damage * 0.63);
  if (deflect) {
    if (!b.ward) b.stamina = max(0, b.stamina - damage * 1.65);
    damage = Math.ceil(damage * 0.21);
  }
  b.hp = max(0, b.hp - damage);
  let v = b.pos.clone().sub(a.pos).setY(0).normalize();
  const site = location || a.pose.contact;
  const leverage = clamp(Math.pow(titanMass(a) / titanMass(b), 0.17), 0.67, 1.23);
  const shock = (deflect ? 8 : heavy ? 44 : a.link === 3 ? 23 : 17) * leverage;
  if (!heavy && a.link === 3 && !deflect) v.applyAxisAngle(up, -0.27);
  b.knock.addScaledVector(v, shock);
  // Plan the catch step from the actual impulse, including a pin or rampart.
  if (b.hp && !deflect && knockScale !== 1) b.knock.multiplyScalar(knockScale);
  b.hit = deflect ? 0.135 : heavy ? 0.6 : 0.37;
  if (b.hp) receiveBlow(b, a, site, heavy, deflect);
  checkBlow(a, b, site, heavy, deflect);
  bruise(b, g.time, site, v.clone().negate(), deflect ? 0.39 : heavy ? 1 : 0.79);
  if (!deflect && (heavy || !b.attackTime || b.wind < 0.38 || !b.hp)) {
    cancel(b, heavy ? 0.36 : 0.2);
    b.light = 0;
    b.timeout = max(b.timeout, heavy ? 0.88 : 0.46);
    if (!b.loft && b.dropSpeed == null) b.pos.y = 0;
  }
  if (ally) {
    g.combo++;
    g.hits++;
    g.bestCombo = max(g.bestCombo, g.combo);
    g.score += damage * 18 + min(8, g.combo) * 35;
  } else if (!deflect) g.combo = 0;
  if (b.hp === 0) g.defeated = ally ? 1 : 0;
  const impact = {
    direction: v,
    force: shock,
    blocked: deflect,
    heavy,
    hard: b.id === "armored" || b.id === "war" || a.id === "war" || (a.id === "beast" && heavy),
    cross: heavy ? 0 : a.link === 3 ? -1 : a.link === 2 ? 0.5 : -0.22,
  };
  g.emit(deflect ? "block" : ally ? (b.hp ? "hit" : "break") : "hurt", site, damage, heavy ? "heavy" : "", {
    impact,
  });
  g.freeze = heavy ? 0.105 : 0.059;
  return !deflect;
}
function special(g, a, b) {
  const id = a.id;
  if (id === "beast") {
    throwStone(g, a, a.target, true);
    return;
  }
  if (id === "war") {
    const { form, at } = materialize(g, a, b.h * (b.low ? 0.6 : 1));
    if (horizontal(at, b.pos) > form.radius) return;
    const lift = form.type === "spire" || form.style === "lift";
    const pin = form.type === "bind" || form.style === "pin";
    const push = form.type === "wall" || form.style === "push";
    const atFoot = lift || pin;
    const target = atFoot
      ? b.pos.clone().addScaledVector(up, b.h * 0.115)
      : form.type === "rain"
        ? b.face
        : b.heart;
    if (!blow(g, a, b, form.damage, true, target, pin ? 0 : push ? 1.84 : 1) || b.hp <= 0) return;
    if (pin) {
      b.stun = 1.33;
      b.vel.set(0, 0, 0);
    }
    if (lift) {
      // The spire takes over the entire flight, including the landing.
      b.launchHeight = b.pos.y;
      b.dropSpeed = null;
      b.stun = b.loft = 0.78;
      b.pose.aloft = null;
      b.pose.launchSide = b.pose.blows.at(-1).side;
      b.pose.blows.at(-1).stagger = null;
      b.knock.multiplyScalar(0.47);
    }
    return;
  }
  if (id === "colossal") {
    g.emit("steam", a.pos, 31);
    if (horizontal(a.pos, b.pos) <= 31) blow(g, a, b, 34, true);
  } else g.emit("swing", a.heart, 3, id);
}

// Watch the leading edge from the final part of extension into the
// follow-through. A guard can catch a blow before the release marker.
const strokes = {
  attack: { start: 0.3, end: 0.54, damage: 31 },
  female: { start: 0.33, end: 0.53, damage: 28 },
  armored: { start: 0.46, end: 0.72, damage: 33 },
  jaw: { start: 0.51, end: 0.71, damage: 27 },
};
function finishSpecial(g, a, b) {
  const move = strokes[a.id];
  if (!move || !a.attackTime || !a.hp || !b.hp || a.struck === a.sequence) return;
  if (a.smash < move.start || a.smash > move.end) return;
  if (a.id !== "female") {
    const along = (b.pos.x - a.pos.x) * a.dir.x + (b.pos.z - a.pos.z) * a.dir.z;
    if (along < 0.08 * horizontal(a.pos, b.pos)) return;
  }
  const site = specialContact(a, b);
  if (!site) return;
  // A block or an evade also consumes the stroke. A shoulder or paw
  // stopped by contact must brake even if it landed before the cue.
  a.struck = a.sequence;
  a.resolved = true;
  blow(g, a, b, move.damage, true, site);
}
function punch(g, a, b, dt) {
  let last = a.light;
  a.light = min(1, a.light + dt / (a.low ? 0.5 : 0.55));
  // Start the air cut during extension. A whiff has no contact sound.
  if (last < 0.18 && a.light >= 0.18) g.emit("swing", a.heart, a.link, a.id);
  const strike = 0.43;
  if (a.light >= strike && last < strike) {
    let inReach = horizontal(a.pos, b.pos) < reach(a, b) * 1.1;
    let front = facing(a.yaw).dot(b.pos.clone().sub(a.pos).normalize());
    const site = inReach && front > 0.21 && strikeContact(a, b);
    if (site) blow(g, a, b, a.link === 3 ? 17 : 11, false, site);
  }
  if (a.light >= 1) {
    a.light = 0;
    a.recover = a.link === 3 ? 0.39 : 0.075;
  }
}
function leadRock(a, b) {
  const line = b.pos.clone().sub(a.pos).setY(0).normalize();
  const toRelease = Math.max(0, releaseAt(a) - a.attackTime);
  let travel = 0.48;
  // Lead the approaching fighter only until the warning is locked. Repeat
  // the flight estimate using the projected distance, never home in flight.
  // A lateral run usually brakes or changes direction before the stone
  // lands. Integrate a decaying velocity instead of extrapolating the
  // entire long windup at the current sprint speed.
  for (let i = 0; i < 3; i++) {
    const lead = decay(0.84, toRelease + travel) / 0.84;
    a.target.copy(b.heart).addScaledVector(b.vel, lead);
    const along = a.target.clone().sub(a.pos).dot(line);
    if (along < minSpace(a, b)) a.target.addScaledVector(line, minSpace(a, b) - along);
    travel = clamp(a.palm.distanceTo(a.target) / 43, 0.48, 1.71);
  }
}
function drive(g, a, b, input, dt) {
  if (!a.hp) return;
  const you = a === g.you;
  const d = horizontal(a.pos, b.pos);
  let f = b.pos.clone().sub(a.pos).setY(0).normalize();
  let side = new V(-f.z, 0, f.x),
    yaw = atan2(f.x, f.z);
  let fast = a.low || a.id === "female",
    fierce = g.night && !you;
  const power = you ? 0.72 : fierce ? 0.74 : 1;
  const reachDist = reach(a, b),
    speed = fast ? 14 : a.id === "colossal" ? 7.4 : 11;
  // Shorten the last stride into guard before either fighter can
  // connect. A special can force the same brace at longer range.
  const space = (d - max(reachDist, reach(b, a))) / a.h;
  const brace = smooth(b.wind / 0.44) * (1 - smooth((b.smash - 0.54) / 0.46));
  // The long haft sweeps past both guards. Give it more space
  // than a bare fist before bringing the forearms forward.
  const armed = a.id === "war" || b.id === "war";
  a.pose.openStride = (armed ? smooth((space - 0.04) / 0.31) : smooth((space + 0.075) / 0.25)) * (1 - brace);
  a.brace = false;
  for (let k of ["recover", "dodge", "sprint", "special", "invuln", "buffer", "bufferSpecial", "chain"])
    a[k] = max(0, a[k] - dt);
  if (you) {
    if (input.strike) a.buffer = 0.31;
    if (input.heavy || input.hook) a.bufferSpecial = 0.23;
  }
  const plan = you ? null : readOpponent(g, a, b, d, reachDist, dt);
  const forward = you ? input.z : plan.forward;
  const lateral = you ? input.x : plan.lateral;
  if (a.hp <= 0 || b.hp <= 0) {
    a.vel.multiplyScalar(Math.exp(-8 * dt));
    if (a.attackTime || a.light) cancel(a, 0);
    a.light = 0;
  } else if (a.stun) {
    a.vel.multiplyScalar(Math.exp(-5 * dt));
  } else if (a.sprint) {
    a.vel.copy(a.drive);
  } else if (a.attackTime) {
    // The kicking leg can turn onto either side of the ring. Let the
    // support foot step around before committing the heel to its arc.
    if (a.id === "female" && a.wind < 0.86) turnTo(a, yaw, 5.3 * (1 - smooth((a.wind - 0.55) / 0.31)), dt);
    if (a.wind < 0.53) {
      if (a.id !== "female") turnTo(a, yaw, 1.78, dt);
      if (a.id === "beast") leadRock(a, b);
      else a.target.lerp(b.heart, decay(4.6, dt));
      a.dir.copy(a.target).sub(a.pos).setY(0).normalize();
    }
    act(g, a, dt, () => special(g, a, b), true);
  } else if (a.light) {
    turnTo(a, yaw, 4, dt);
    a.vel.lerp(f.multiplyScalar(clamp((d - minSpace(a, b)) * 6.2, 0, 14)), decay(15, dt));
    punch(g, a, b, dt);
  } else {
    a.aim = lerp(a.aim, clamp(atan2(a.face.y - b.face.y, max(2, d)), -0.62, 0.76), decay(4.1, dt));
    turnTo(a, yaw, 5.4, dt);
    let movement = f.clone().multiplyScalar(forward).addScaledVector(side, lateral).clampLength(0, 1);
    a.brace = (you ? input.jump : plan.guard) && a.stamina > 4;
    // Colossal's ring walk is too short to cover an open lane. Carry the
    // Hunt stride across a large separation, then shorten it before contact.
    const run =
      a.id === "colossal" && !a.brace
        ? smooth((space - 0.28) / 0.32) * smooth((forward - 0.48) / 0.41) * (1 - brace)
        : 0;
    const pace = lerp(speed, pursuitPace.colossal * a.h, run);
    a.vel.lerp(movement.clone().multiplyScalar(pace * (a.brace ? 0.36 : 1)), decay(7 - 3.5 * run, dt));
    if (you && input.dash && !a.dodge && a.stamina >= 16) {
      a.dodge = 1.21;
      a.sprint = 0.25;
      a.invuln = 0.47;
      a.stamina -= 16;
      if (movement.length() < 0.4) movement = f.clone().negate();
      a.drive.copy(movement.normalize()).multiplyScalar(39);
      g.emit("dash", a.pos);
    } else if (a.bufferSpecial && !a.recover && !a.special && a.stamina >= 26) {
      a.bufferSpecial = 0;
      a.special = you ? 3.76 : fierce ? 3.25 : 4.4;
      a.stamina -= 26;
      a.brace = false;
      startWind(g, a, b.heart, a.delay * power);
      if (you) g.swings++;
    } else if (a.buffer && !a.recover && a.stamina >= 9) {
      a.link = a.chain ? (a.link % 3) + 1 : 1;
      a.chain = 1.26;
      a.buffer = 0;
      a.light = 0.0001;
      a.stamina -= 9;
      a.brace = false;
      a.timeout = you ? 1.13 : restAfterPunch(a, fierce);
      if (you) g.swings++;
    }
  }
  a.pos.addScaledVector(a.vel, dt).addScaledVector(a.knock, dt);
  a.knock.multiplyScalar(Math.exp(-knockDrag * dt));
  a.stamina = min(100, a.stamina + (a.brace ? 0 : a.attackTime || a.light ? 5 : 16) * dt);
}
function present(g, a, dt, x, z) {
  if (!a.hp) return;
  if (horizontal(a.pos, new V()) > 54) {
    let y = a.pos.y;
    a.pos.y = 0;
    a.pos.setLength(54);
    a.pos.y = y;
  }
  // Measure the part of the approach that survives body separation
  // or the edge of the ring. Allow a brief plant while trading blows.
  const other = a === g.you ? g.e : g.you;
  const speedSq = a.vel.x ** 2 + a.vel.z ** 2;
  const free = !(a.light || a.attackTime || a.stun || other.light || other.attackTime);
  if (dt > 0 && free && !a.low && a.id !== "beast" && speedSq > 0.01) {
    const along = ((a.pos.x - x) * a.vel.x + (a.pos.z - z) * a.vel.z) / (dt * speedSq);
    const held = along >= 0 && along < 0.65 ? (a.heldStride || 0) + dt : 0;
    a.heldStride = held;
    if (held > 0.16) {
      const v = (a.groundVelocity ??= {});
      const progress = lerp(1, max(0, along), smooth((held - 0.16) / 0.13));
      v.x = a.vel.x * progress;
      v.z = a.vel.z * progress;
      v.pending = true;
    }
  } else a.heldStride = 0;
  a.pose.punch = a.light;
  a.pose.link = a.link;
  a.pose.groundBodies = g.falls;
  a.blockProgress = clamp((a.blockProgress || 0) + dt * (a.brace ? 5.1 : -4.7), 0, 1);
  a.pose.block = smooth(a.blockProgress);
  const falling = a.loft > 0;
  advanceGiant(a, g.time, dt, g);
  if (falling && !a.loft) g.emit("land", a.pos, clamp(a.h / 25, 0.51, 1.4), a.id);
}
export function duel(g, input, dt) {
  let a = g.you,
    b = g.e;
  contact(a, b, dt);
  contact(b, a, dt);
  const ax = a.pos.x,
    az = a.pos.z,
    bx = b.pos.x,
    bz = b.pos.z;
  drive(g, a, b, input, dt);
  drive(g, b, a, null, dt);
  // A crouched head leads the hips by almost a third of body height.
  // Reserve that space before contact, even while strafing a tall rival.
  const low = a.low ? a : b.low ? b : null;
  const distance = horizontal(a.pos, b.pos);
  let margin = minSpace(a, b);
  if (low) margin = max(margin, low.h * 0.35 + torsoRadius(low === a ? b : a));
  // At a tall rival's knees there's room for the leading shoulder to
  // travel inside the spacing reserved for a full standing guard.
  const ram = a.id === "armored" ? a : b.id === "armored" ? b : null;
  if (ram && (ram.smash || ram.stepIn)) {
    const lean = smooth((ram.smash - 0.16) / 0.32) * (1 - smooth((ram.smash - 0.61) / 0.31));
    // A counter can cancel the charge at maximum compression. Release
    // that last step over the recovery instead of jumping apart in a tick.
    ram.stepIn = max((ram.stepIn || 0) - 6 * dt, lean);
    margin = lerp(margin, min(margin, ram.h * 0.51), ram.stepIn);
  }
  if (a.hp && b.hp && distance < margin) {
    const axis = a.pos.clone().sub(b.pos).setY(0);
    if (distance > 1e-6) axis.multiplyScalar(1 / distance);
    else axis.copy(facing(b.yaw));
    // A planted guard can resist a shove. Keep a minimum correction on
    // both fighters so the lighter one still controls their footwork.
    const ma = titanMass(a) * (a.brace ? 1.55 : 1),
      mb = titanMass(b) * (b.brace ? 1.55 : 1);
    const portion = clamp(mb / (ma + mb), 0.23, 0.77);
    a.pos.addScaledVector(axis, (margin - distance) * portion);
    b.pos.addScaledVector(axis, (distance - margin) * (1 - portion));
  }
  present(g, a, dt, ax, az);
  present(g, b, dt, bx, bz);
  checkFighters(a, b, dt);
  finishSpecial(g, a, b);
  finishSpecial(g, b, a);
  checkStones(g, dt, (s, site) => blow(g, s.sender, s.target, 30, true, site));
  if (!a.hp || !b.hp) {
    if (!g.next) {
      const fallen = a.hp ? b : a;
      const impulse = fallen.knock.clone().clampLength(0, 24);
      if (impulse.length() < 9)
        impulse
          .copy(fallen.pos)
          .sub(a.hp ? a.pos : b.pos)
          .setY(0)
          .setLength(10);
      startFall(g, fallen, impulse);
      g.next = 2.07;
      g.stones.length = 0;
    } else if ((g.next -= dt) <= 0) {
      if (pendingLanding(g)) g.next = 0.05;
      else g.end(a.hp ? "won" : "lost");
    }
  }
}
