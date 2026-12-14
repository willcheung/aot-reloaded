import { V, tau, smooth, sat } from "../shared.mjs";
import { cast } from "../characters/blueprints.mjs";
import { horizontal } from "../characters/giant.mjs";
import { creations } from "./forge.mjs";
import { cancelApproach } from "./skills.mjs";
import { resetBalance } from "../animation/acrobatics.mjs";

// A single War Hammer transformation can be earned over the entire defense.
// The scout's blade still earns the higher combo and precision rewards.
export const fullCharge = 12;
export const shiftTiming = { appear: 0.246, cast: 1.48, impact: 1.78, end: 2.92 };
export const shiftForm = (s) => s.drawing || creations[3];
export const shiftRadius = (s) => shiftForm(s).radius * 1.21;
export function canShift(g) {
  const s = g.swarm;
  return (
    !!s &&
    !s.used &&
    s.charge === fullCharge &&
    !s.interlude &&
    !g.next &&
    !g.p.pass &&
    !g.p.stun &&
    !g.down &&
    !g.result &&
    g.e.hp > 0
  );
}

// A shift started over a roof needs a clear patch of street for the feet.
// Prefer the ground directly below the scout, away from the enemy's body.
function landing(g) {
  const { p, e } = g;
  const bearing = Math.atan2(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
  const at = new V();
  for (let d = 0; d < 42; d += 1.65) {
    const steps = d ? 24 : 1;
    for (let j = 0; j < steps; j++) {
      const a = bearing + ((j % 2 ? -1 : 1) * Math.ceil(j / 2) * tau) / steps;
      at.set(p.pos.x + d * Math.sin(a), 0, p.pos.z + d * Math.cos(a));
      if (at.length() > 143 || g.district.surface(at.x, at.z, 2.35)) continue;
      if (
        g.swarm.units.some(
          (unit) => unit.hp && horizontal(at, unit.pos) < (unit === e ? 9.3 : 3.6) + unit.h * 0.093,
        )
      )
        continue;
      return at;
    }
  }
  return at.set(0, 0, 42);
}
export function startShift(g) {
  if (!canShift(g)) return false;
  const { p, e, swarm: s } = g;
  const pos = landing(g);
  const yaw = Math.atan2(e.pos.x - pos.x, e.pos.z - pos.z);
  s.shift = {
    age: 0,
    pos,
    yaw,
    h: cast.war.height,
    form: shiftForm(s),
    point: e.pos.clone().setY(0),
    count: 0,
  };
  s.used = true;
  cancelApproach(p);
  resetBalance(p);
  p.cable = "";
  p.roof.fill(null);
  p.vel.set(0, 0, 0);
  p.zone = 0;
  p.ready = p.precision = false;
  p.intent = p.contact = p.swing = p.focus = p.dash = p.boost = 0;
  p.invuln = 1.3;
  g.swings++;
  return true;
}
export function shiftPose(a) {
  return {
    emerge: 1 - smooth((a.age - 0.27) / 0.69),
    wind: sat((a.age - 0.59) / 0.61),
    smash: sat((a.age - 1.18) / 0.76),
    aim: 0.098,
  };
}
function impact(g, a) {
  const s = g.swarm;
  const radius = shiftRadius(s);
  for (const unit of s.units) {
    if (!unit.hp || horizontal(unit.pos, a.point) > radius) continue;
    const outward = unit.pos.clone().sub(a.point).setY(0);
    if (outward.lengthSq() < 1) outward.copy(a.point).sub(a.pos).setY(0);
    outward.setLength(18).y = 6;
    g.damageTarget(unit, outward);
    unit.stun = unit.hp ? 1.31 : 0;
    unit.sieging = false;
    if (!unit.hp) s.alive--;
    a.count++;
    g.score += unit.hp ? 300 : 535;
    g.emit("shatter", unit.heart);
  }
  g.emit("burst", a.point, a.count, a.form.name);
  if (!g.e.hp) g.next = s.alive ? 0.29 : 1.14;
}
export function advanceShift(g, dt) {
  const { p, swarm: s } = g,
    a = s.shift;
  const t = a.age;
  a.age += dt;
  const crossed = (when) => t < when && a.age >= when;
  if (crossed(shiftTiming.appear)) {
    g.emit("shift", a.pos, a.h, "war");
    p.pos.copy(a.pos).setY(a.h * 0.79);
  }
  if (crossed(shiftTiming.cast)) {
    a.point.copy(g.e.pos).setY(0);
    const height = Math.max(17, Math.min(34, g.e.h * 1.21));
    g.emit("ice", a.point, shiftRadius(s), "war", { form: a.form, height, yaw: a.yaw - 0.82 });
  }
  if (crossed(shiftTiming.impact)) impact(g, a);
  if (crossed(shiftTiming.end)) {
    s.shift = null;
    g.emit("return", p.pos);
    p.pos.copy(a.pos).setY(a.h * 0.91);
    p.vel.set(7 * Math.sin(a.yaw), 10, 7 * Math.cos(a.yaw));
    p.air = 1;
    p.ground = false;
    p.floor = 0;
    p.grip = 0.09;
    p.reload = 0.18;
    p.stun = 0;
    p.gas = 100;
    p.tired = false;
    p.invuln = 1.06;
    p.coastHeight = p.pos.y + 2;
    p.dist = p.pos.distanceTo(g.e.nape);
  }
}
