import { trackIntercept, inIntercept } from "./intercept.mjs";
import { guardBeats } from "../animation/nape-cover.mjs";
import { braced, disabledArm, napeDefense } from "./vulnerability.mjs";
import { V, smooth, clamp, deltaAngle } from "../shared.mjs";

// A guard has a visible entry, contact interval, optional counter-sweep and
// follow-through. All four run on simulation time. The hand that normally
// carries a stone or a creation must stay available.
const style = {
  attack: { rise: 0.54, hold: 1.08, light: true },
  female: { rise: 0.47, hold: 1.01, light: true },
  jaw: { rise: 0.43, hold: 1.16, light: true },
  armored: { rise: 0.62, hold: 1.36 },
  war: { rise: 0.55, hold: 1.19, side: -1 },
  beast: { rise: 0.76, hold: 1.18, side: -1 },
  colossal: { rise: 0.77, hold: 1.41 },
};
export function guardTiming(id, night = false) {
  const profile = style[id];
  const rise = 0.13 + profile.rise;
  return { rise, strikeAt: rise + profile.hold * (night ? 0.9 : 1) };
}

export function guardNape(g, e, damage = 1) {
  if (!e.hp || e.fall || e.pose.rise || e.normal || g.you || g.swarm?.shift || braced(e)) return;
  if (e.openTime > 0) {
    e.openTime = 0;
    return;
  }
  const combo = g.p.pass?.double;
  if (combo && !g.p.pass.connected) return;
  const wounds = e.maxHp - e.hp;
  // Leave some clean follow-ups. The tougher opponents protect a last
  // bar, and Armored brings up a forearm again at half strength.
  const first = wounds === damage || (combo && wounds === 2);
  // Repeated light cuts give a standing boss time to swat the rider.
  // The guarding hand is still a valid target if the player aims at it.
  const riposte = damage === 0.5 && !first && Number.isInteger(wounds);
  const last = e.hp <= 1 && e.hp + damage > 1;
  const half = wounds >= 3 && wounds - damage < 3;
  if (!first && !last && !riposte && !((e.id === "armored" || g.night) && half)) return;
  const profile = style[e.id];
  let side = profile.side || ((g.p.angle || g.p.dir) > 0 ? 1 : -1);
  if (disabledArm(e, side)) {
    if (profile.side || disabledArm(e, -side)) return;
    side = -side;
  }
  const { rise, strikeAt } = guardTiming(e.id, g.night);
  const swat = riposte || first || g.night || e.id === "armored" || e.id === "colossal";
  e.guard = {
    age: 0,
    rise,
    strikeAt,
    swat,
    riposte,
    side,
    light: !!profile.light,
    target: new V(),
    warned: false,
    done: false,
    locked: false,
    opened: false,
  };
  e.pose.guardSide = side;
  e.pose.wrist = {};
  e.timeout = Math.max(e.timeout, strikeAt + 0.71);
  e.sequence++;
  g.emit("cover", e.nape, strikeAt, e.id);
}
export function dropGuard(e) {
  e.guard = null;
  e.pose.intercept = null;
  e.covered = false;
  e.pose.cover = e.pose.tuck = e.pose.swat = 0;
  e.pose.reachBack = null;
  e.pose.followThrough = null;
  e.pose.brace = null;
  e.pose.wrist = null;
}
const aim = new V();
export function advanceGuard(g, e, dt) {
  const a = e.guard;
  if (!a) return;
  a.age += dt;
  if (a.check) {
    if (trackIntercept(g, e, a, dt)) dropGuard(e);
    return;
  }
  const t = a.age,
    left = a.strikeAt - t;
  const end = a.swat ? 0.66 : 0.43;
  const drive = smooth((0.345 - left) / 0.345) * (1 - smooth((-left - 0.024) / 0.49));
  e.pose.cover = smooth((t - 0.13) / (a.rise - 0.13)) * (1 - smooth((-left - 0.025) / end));
  e.pose.tuck = smooth(t / (a.rise - 0.12)) * (1 - smooth((-left + 0.18) / (end + 0.18)));
  e.pose.swat = a.swat ? drive : 0;
  guardBeats(e.pose, a);
  if (a.swat) {
    // Carry momentum through contact, then lower the arm. Re-solving
    // the retreat against the scout would whip it back to the neck.
    if (left < -0.02 && !e.pose.followThrough) {
      const { arm, fore, hand } = e.model.sides[a.side > 0 ? 1 : 0];
      e.pose.followThrough = [arm, fore, hand].map((b) => ({ q: b.quaternion.clone() }));
    }
    if (left > 0.255 || !a.locked) {
      a.target.copy(g.p.pos);
      a.target.y += 0.91;
      a.locked = left <= 0.255;
    }
    e.pose.reachBack = a.target;
    if (left <= 0.97 && !a.warned) {
      a.warned = true;
      g.emit("warn", e.nape, 0, "rear");
    }
  }
  e.covered = e.pose.cover >= 0.68 && (!a.swat || left > -0.016);
  if (left < 0 && !e.covered && !a.opened) {
    a.opened = true;
    g.emit("uncover", e.nape, 0, e.id);
  }
  if (left < -end - 0.026) dropGuard(e);
}
export function sweepTime(e) {
  const a = e?.guard;
  return a?.warned && !a.done ? a.strikeAt - a.age : Infinity;
}
export function inSweep(p, e, pad = 0, district) {
  if (e.guard?.check) return inIntercept(p, e, pad, district);
  const dx = p.pos.x - e.pivot.x,
    dz = p.pos.z - e.pivot.z;
  if (Math.abs(deltaAngle(e.yaw, Math.atan2(dx, dz))) < 1.43) return false;
  const r = (e.low ? 5.65 : clamp(e.h * 0.32, 6.6, 10.5)) + pad;
  aim.copy(p.pos);
  aim.y += 0.91;
  return aim.distanceToSquared(e.nape) <= r * r;
}
export function stopCut(g, e, pass) {
  const defense = napeDefense(e, g.p);
  // A turn starting after a blue-window launch cannot undo a manual cut.
  if (!defense || (pass?.committed && (defense === "attack" || defense === "speed"))) return false;
  const { p } = g;
  p.ready = p.precision = false;
  p.intent = p.contact = p.focus = 0;
  p.reload = Math.max(0.31, p.reload);
  g.emit("deflect", e.nape, 0, e.id);
  return true;
}
