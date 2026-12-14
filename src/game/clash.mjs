import { torsoRadius } from "../world/streets.mjs";
import { startFall, pendingLanding } from "../animation/fall.mjs";
import { V, pi, clamp, lerp, decay, smooth } from "../shared.mjs";
import { giant, horizontal, turnTo, facing, advanceGiant } from "../characters/giant.mjs";
import { startWind, act, cancel, throwStone, checkStones, releaseAt } from "./rival.mjs";
import { roster } from "../characters/blueprints.mjs";
import { materialize } from "./forge.mjs";
const { min, max, atan2, sin } = Math;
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
  a.pose.contact = new V();
  return a;
}
export function setupClash(g) {
  let i = g.start,
    j = g.rival;
  if (j === i || j < 0 || j >= roster.length || !Number.isInteger(j)) j = (i + 3) % roster.length;
  g.you = fighter(i, 14, pi);
  g.e = fighter(j, -14, 0);
  g.e.timeout = 1.39;
  g.e.maxHp = g.e.hp = g.night ? 138 : 100;
  g.emit("spawn", g.e.pos, 1, g.e.id);
}
export const reach = (a, b) => Math.max(7.3, minSpace(a, b) + a.h * (a.low ? 0.219 : 0.161));
const minSpace = (a, b) => max(5.6, (a.h + b.h) * 0.154);
function blow(g, a, b, damage, heavy, location = null) {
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
  b.knock.addScaledVector(v, deflect ? 8 : heavy ? 44 : 17);
  b.hit = deflect ? 0.32 : 1;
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
  let site = location || a.pose.contact.clone();
  g.emit(deflect ? "block" : ally ? (b.hp ? "hit" : "break") : "hurt", site, damage, heavy ? "heavy" : "");
  g.freeze = heavy ? 0.105 : 0.059;
  return !deflect;
}
function special(g, a, b) {
  const id = a.id,
    r = reach(a, b),
    d = horizontal(a.pos, b.pos);
  if (id === "beast") {
    throwStone(g, a, a.target, true);
    return;
  }
  if (id === "war") {
    const { form, at } = materialize(g, a, b.h * (b.low ? 0.6 : 1));
    if (horizontal(at, b.pos) > form.radius) return;
    if (!blow(g, a, b, form.damage, true, b.heart) || b.hp <= 0) return;
    if (form.type === "bind" || form.style === "pin") {
      b.stun = 1.33;
      b.knock.set(0, 0, 0);
      b.vel.set(0, 0, 0);
    }
    if (form.type === "spire" || form.style === "lift") {
      b.stun = b.loft = 0.78;
      b.knock.multiplyScalar(0.47);
    }
    if (form.type === "wall" || form.style === "push") b.knock.multiplyScalar(1.84);
    return;
  }
  let ring = id === "colossal",
    range = ring ? 31 : r * 1.34;
  g.emit(ring ? "steam" : "pulse", a.pos, range);
  if (d > range) return;
  if (!(ring || id === "female") && b.pos.clone().sub(a.pos).normalize().dot(a.dir) < 0.08) return;
  blow(g, a, b, { attack: 31, female: 28, jaw: 27, armored: 33, colossal: 34 }[id], true);
}
function punch(g, a, b, dt) {
  let last = a.light;
  a.light = min(1, a.light + dt / (a.low ? 0.5 : 0.55));
  const strike = 0.43;
  if (a.light >= strike && last < strike) {
    let inReach = horizontal(a.pos, b.pos) < reach(a, b) * 1.1;
    let front = facing(a.yaw).dot(b.pos.clone().sub(a.pos).normalize());
    g.emit("swing", a.heart);
    if (inReach && front > 0.21) blow(g, a, b, a.link === 3 ? 17 : 11, false);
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
  for (let i = 0; i < 3; i++) {
    a.target.copy(b.heart).addScaledVector(b.vel, toRelease + travel);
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
  let rush = a.low || a.id === "armored",
    far = a.id === "beast" || a.id === "war";
  const power = you ? 0.72 : fierce ? 0.74 : 1;
  const reachDist = reach(a, b),
    speed = fast ? 14 : a.id === "colossal" ? 7.4 : 11;
  a.brace = false;
  for (let k of ["recover", "dodge", "sprint", "special", "invuln", "buffer", "bufferSpecial", "chain"])
    a[k] = max(0, a[k] - dt);
  if (you) {
    if (input.strike) a.buffer = 0.31;
    if (input.heavy || input.hook) a.bufferSpecial = 0.23;
  } else {
    let distance = far ? 88 : a.id === "colossal" ? 31 : rush ? 24 : reachDist * 1.22;
    if (!a.timeout) {
      if (a.special <= 0 && d < distance) a.bufferSpecial = 0.09;
      else if (d < reachDist * 0.99 && a.stamina > 13) a.buffer = 0.09;
    }
  }
  let forward = you ? input.z : clamp((d - reachDist * 0.76) * 0.37, -0.49, 1);
  let lateral = you ? input.x : sin(g.time * 1.26) * 0.36;
  if (a.hp <= 0 || b.hp <= 0) {
    a.vel.multiplyScalar(Math.exp(-8 * dt));
    if (a.attackTime || a.light) cancel(a, 0);
    a.light = 0;
  } else if (a.stun) {
    a.vel.multiplyScalar(Math.exp(-5 * dt));
  } else if (a.sprint) {
    a.vel.copy(a.drive);
  } else if (a.attackTime) {
    if (a.wind < 0.53) {
      turnTo(a, yaw, 1.78, dt);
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
    a.brace = you && input.jump && a.stamina > 4;
    a.vel.lerp(movement.clone().multiplyScalar(speed * (a.brace ? 0.36 : 1)), decay(7, dt));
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
      a.timeout = fierce ? 0.83 : 1.13;
      if (you) g.swings++;
    }
  }
  a.pos.addScaledVector(a.vel, dt).addScaledVector(a.knock, dt);
  a.knock.multiplyScalar(Math.exp(-4.7 * dt));
  a.stamina = min(100, a.stamina + (a.brace ? 0 : a.attackTime || a.light ? 5 : 16) * dt);
}
function contact(a, b) {
  let offset = a.pos.clone().sub(b.pos).setY(0).normalize();
  let lowPoint = b.pos.y + b.h * (b.low ? 0.348 : 0.685);
  let y = clamp(a.heart.y, Math.min(lowPoint, b.h * 0.157), lowPoint);
  // Commit to one limb throughout a swing, even if the rival jumps.
  if (!a.light) a.pose.kick = !a.low && a.h * 0.48 > lowPoint;
  if (a.pose.kick) y = Math.min(lowPoint, a.h * 0.299);
  if (a.id === "female" && a.attackTime) y = Math.min(b.face.y, a.h * 0.87);
  if (a.low && a.attackTime) y = Math.min(lowPoint, a.heart.y + 0.72);
  if ((a.id === "war" || a.id === "colossal") && a.attackTime) y = lowPoint;
  let goal = a.pose.contact;
  goal.copy(b.low ? b.heart : b.pos).addScaledVector(offset, b.h * (b.low ? 0.132 : 0.104));
  goal.y = y;
  if (!b.low && y < b.h * 0.438) {
    const foot = b.model.sides[a.link === 2 ? 1 : 0].shin;
    goal.x += foot.matrixWorld.elements[12] - b.pos.x;
    goal.z += foot.matrixWorld.elements[14] - b.pos.z;
  }
}
function present(g, a, dt) {
  if (!a.hp) return;
  if (horizontal(a.pos, new V()) > 54) {
    let y = a.pos.y;
    a.pos.y = 0;
    a.pos.setLength(54);
    a.pos.y = y;
  }
  a.pose.punch = a.light;
  a.pose.link = a.link;
  a.pose.groundBodies = g.falls;
  a.blockProgress = clamp((a.blockProgress || 0) + dt * (a.brace ? 5.1 : -4.7), 0, 1);
  a.pose.block = smooth(a.blockProgress);
  advanceGiant(a, g.time, dt, g);
}
export function duel(g, input, dt) {
  let a = g.you,
    b = g.e;
  contact(a, b);
  contact(b, a);
  drive(g, a, b, input, dt);
  drive(g, b, a, null, dt);
  // A crouched head leads the hips by almost a third of body height.
  // Reserve that space before contact, even while strafing a tall rival.
  const low = a.low ? a : b.low ? b : null;
  const margin = low ? max(minSpace(a, b), low.h * 0.35 + torsoRadius(low === a ? b : a)) : minSpace(a, b),
    distance = horizontal(a.pos, b.pos);
  if (a.hp && b.hp && distance < margin) {
    let axis = a.pos.clone().sub(b.pos).setY(0).normalize();
    a.pos.addScaledVector(axis, (margin - distance) * 0.5);
    b.pos.addScaledVector(axis, (distance - margin) * 0.5);
  }
  present(g, a, dt);
  present(g, b, dt);
  checkStones(g, dt, (s) => {
    let target = s.sender === a ? b : a;
    if (horizontal(s.to, target.pos) < 10.5) blow(g, s.sender, target, 30, true);
  });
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
