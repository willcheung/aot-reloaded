import { V, clamp, smooth } from "../shared.mjs";
import { blocksWith, downed, guidedPoint } from "./zones.mjs";
import { quickStrikeSeconds } from "./blade.mjs";
import { disabledArm } from "./vulnerability.mjs";

// One short valve opening on a live Titan line. The choice belongs to
// this pass, so a second Scout, a retarget or a delayed render cannot
// change its takeoff. Clearance is checked again at actual contact.
export const strikeGas = 0.05; // Roughly 64 ms at the Hunt reel's normal flow.
export const powerGas = 2;

// Time only the click. A fresh modifier can be held through the approach,
// but cannot carry over to the next exchange.
export function powerWindow({ p, e }) {
  return !!(
    e?.hp > 0.5 &&
    !e.normal &&
    !downed(e) &&
    p.ready &&
    p.driveWindow &&
    !p.zone &&
    p.gas >= powerGas &&
    p.focus <= p.firstFocus + quickStrikeSeconds + 1e-8
  );
}

// Holding the modifier orders one normal pass. Wait through the power
// window so a deliberate click wins, even on the last eligible frame.
// A wrist, a knee or a street target can leave reach much sooner.
export function armStrike(g) {
  g.p.powerState = "primed";
  g.p.autoAt = g.total + 0.12;
}

export function powerInput(g, input) {
  const { p, e } = g;
  // A confirmed hook can be winding in after a dash or a previous
  // cut. Accept the hold now, but never draw until the cable is taut.
  const line = e?.hp && p.hooked === e && !p.stun && !p.queue && !p.assist;
  if (line && input.dash && input.dashHeld && !input.strike) armStrike(g);
  const primed = line && (input.dash || (input.dashHeld && p.powerState === "primed"));
  const changing = input.part || input.nape || input.cycle || input.tap || input.shift;
  const busy =
    input.skill || input.strike || input.jump || input.dive || input.burst || p.pass || p.intent || g.freeze;
  if (
    primed &&
    input.hook &&
    input.dashHeld &&
    !busy &&
    !changing &&
    p.ready &&
    p.driveWindow &&
    g.total >= p.autoAt &&
    !powerWindow(g)
  ) {
    input.strike = input.auto = true;
  }
  if (line && input.strike && p.driveWindow) {
    // Keep an early click in the normal buffer. Missing the bonus or
    // choosing a limb or a street Titan must never turn a cut into a dash.
    input.power = !input.auto && !!primed && powerWindow(g);
    input.dash = false;
  }
  if (!input.dashHeld) p.powerState = "";
  else if (input.strike || input.skill || input.burst || input.shift) p.powerState = "spent";
  else if (primed) p.powerState = "primed";
  else if (p.powerState === "primed") p.powerState = "spent";
}

export function launchStyle(p, pass, input) {
  if (p.cable !== "titan" || p.ground || p.gas < strikeGas) return null;
  if (pass.form !== "cross" || input.dive || Math.abs(input.x) > 0.8) return "drive";
  if (pass.wide) return "split";
  // Carry a fast entry over the shoulder. A more deliberate approach
  // or a countercut on the returning line opens into a side aerial.
  return pass.quick && !pass.crit ? "flip" : "wheel";
}

// The direct jet still produces thrust, but steering, a low target
// or a diving cut keeps its own line and body mechanics.
export function aerialCut(action) {
  return !!action?.launch && action.launch !== "drive";
}

// Only a line already loaded on this opponent can pull the Scout around
// a shoulder. A running cut or a queued special keeps its own reach.
export function onAttackLine(p, e) {
  return (
    p.cable === "titan" &&
    p.hooked === e &&
    !p.ground &&
    !p.dash &&
    !p.queue &&
    !p.assist &&
    !p.relay &&
    !p.grip
  );
}

// The physical range of a free slash and the capture radius of a reeled
// attack are independent of the grapple range and the precision bonus.
export function attackRange(p, e, direct, line) {
  const close = direct ? 4.06 : e.low ? 4.3 : 4.65 + e.h * 0.033;
  const grace = p.ready ? (direct ? 0.45 : 0.62) : 0;
  if (!line) return close + grace;
  if (!direct && p.order?.high && p.pos.y + 0.92 - e.nape.y > 7.5 && p.gas >= strikeGas) return 24 + grace;
  if (direct && !p.zone) return 6.2 + grace;
  // A street Titan has a smaller shoulder and a single nape bar.
  // Save a little more of the orbit for lining up the next threat.
  if (e.normal && !direct) return close * 1.56 + grace;
  return close * (direct ? 2.48 : 2.08) + grace;
}

// Geometry, timing and presentation meet at a small set of authored beats.
// Arc dimensions are metres, times are seconds. Each run owns its choice.
// prettier-ignore
const rider = {
  cross:  { bank: 1.48, lift: 0.64, load: 0.12, min: 0.47, exit: "flip" },
  spiral: { bank: 2.18, lift: 1.13, load: 0.10, min: 0.68, exit: "drive" },
  dive:   { bank: 0.93, lift: 1.55, load: 0.11, min: 0.48, exit: "drive" },
  rise:   { bank: 2.34, lift: -1.02, load: 0.12, min: 0.52, exit: "wheel" },
  shear:  { bank: 1.57, lift: -1.34, load: 0.10, min: 0.43, exit: "drive" },
  sweep:  { bank: 1.93, lift: 0.23, load: 0.09, min: 0.43, exit: "drive" },
  wheel:  { bank: 1.74, lift: 0.88, load: 0.11, min: 0.51, exit: "wheel" },
  finish: { bank: 0.82, lift: 1.72, load: 0.13, min: 0.55, exit: "split" },
};

function choose(p, e, pass, input, point, clear) {
  const height = p.pos.y + 0.92 - point.y;
  if (!p.zone && (pass.direct || (e.hp <= pass.damage && !e.normal && !e.low))) return "finish";
  if (pass.diving || height > 5.1 || (input.dive && height > 1.1)) return "dive";
  if (p.zone === 1 || p.zone === 2) return "sweep";
  if (p.zone === 3 || p.zone === 4) return "shear";
  if (!e.low && !p.zone && (height < -1.35 || (p.vel.y - e.vel.y > 7 && height < -0.45))) return "rise";
  if (e.low || p.zone === 5) return "dive";
  if (pass.wide) return "cross";
  const dx = point.x - p.pos.x,
    dz = point.z - p.pos.z;
  const across =
    Math.abs((p.vel.x - e.vel.x) * dz - (p.vel.z - e.vel.z) * dx) / Math.max(1, Math.hypot(dx, dz));
  if (
    clear &&
    p.dist > 7.3 &&
    across > 12 &&
    (Math.abs(input.x) > 0.34 || (!e.normal && p.lastStrike === "cross"))
  )
    return "spiral";
  if (clear && (p.lastStrike === "cross" || (!pass.quick && !pass.auto && p.lastStrike !== "wheel")))
    return "wheel";
  return "cross";
}

export function returningFromCut(g) {
  return g.time - g.p.lastContact < 1.45;
}

// Use the same entry rules for the prompt and the first turn on the wire.
export function highEntry(g, distance, x, z) {
  // Near a rooftop the nape may reach the Scout while the player is
  // reading the cue. A belt already above the neck needs less run-up.
  // Reserve the extra turning room in a crowd and on a low approach.
  const level = !g.swarm && g.p.pos.y + 0.92 >= g.e.nape.y;
  return (
    distance >= (level ? 15 : 20) &&
    Math.abs(x) <= 0.35 &&
    z <= 0.35 &&
    !g.e.low &&
    g.e.hp > 0.5 &&
    !downed(g.e) &&
    !returningFromCut(g)
  );
}

// A held grapple buys the full approach. Use the distance at attachment
// rather than requiring the click in the first few metres of the reel.
export function manualDive(g, x = 0) {
  const { p, e } = g;
  const linked = p.cable === "titan" && p.hooked === e;
  return (
    !p.zone &&
    !p.ready &&
    !p.plunge &&
    !p.reload &&
    !p.lineBrake &&
    p.gas >= strikeGas &&
    (!linked || (p.hookTime < 2.35 && p.dist > 6)) &&
    highEntry(g, linked ? p.hookDistance : p.dist, x, 0)
  );
}

// The cue and the actual draw use the same geometric test. Keep the
// trajectory separate from the body variation on that trajectory.
function technique(g, pass, input, point) {
  const { p, e, district } = g;
  const clearance = p.pos.y - p.floor;
  const clear = clearance > 2.1 && point.y - district.surface(point.x, point.z, 0.55) > 2.6;
  // Let the first long, unsteered wire spend its height on the turnover.
  // A bank still asks for a spiral, W for the fast crossing. Short returns
  // keep their momentum. The finishing stroke owns the last opening.
  const combo = returningFromCut(g);
  const powered = !!pass.launch;
  // Use the length at attachment. The last metres change with the
  // target's stride and with how long the pilot waits on blue.
  const long = !p.zone && (!pass.wide || p.order?.high) && p.hookDistance >= 35;
  // The longer wire can still lift a level entry when a moving neck
  // rises during the click window.
  const high = p.pos.y + 0.92 > point.y + (long ? 0 : 1.1) && p.dist > 5.6;
  const neutral =
    !p.order?.forward && Math.abs(input.x) < 0.35 && input.z < 0.35 && (p.contact <= 0.31 || pass.auto);
  const overhead =
    powered &&
    clear &&
    high &&
    !pass.direct &&
    !pass.zone &&
    !e.low &&
    (p.order?.high ||
      (!pass.crowd && !e.normal && e.hp > pass.damage && (input.dive || (!pass.wide && !combo && neutral))));
  const name = overhead ? "dive" : choose(p, e, pass, input, point, clear);
  let style = name;
  if (overhead) style = long ? "long" : "split";
  else if (name === "dive" && (!p.zone || p.zone === 5)) style = "head";
  else if (name === "sweep") {
    const roll = p.order?.side || point.y - e.pos.y < 4.7 || Math.abs(input.x) > 0.35;
    style = roll && clear && p.dist > 4.2 ? "roll" : "wrap";
  }
  return { name, style, overhead, clear, combo };
}

// Compute the preview from the last visible sample, before accepting
// another input. A small target change can change the move entirely.
export function previewStrike(g, input) {
  const { p, e } = g;
  if (
    !e?.hp ||
    !p.driveWindow ||
    !onAttackLine(p, e) ||
    p.pass ||
    p.stun ||
    p.intent ||
    g.down ||
    g.swarm?.shift
  )
    return null;
  const point = guidedPoint(p, e);
  const direct = !!p.zone || downed(e);
  const quick = !p.ready || p.focus <= p.firstFocus + quickStrikeSeconds + 1e-8;
  const pass = {
    direct,
    quick: quick && !p.zone,
    auto: !!p.order || p.powerState === "primed",
    wide: !direct && e.id === "beast",
    zone: p.zone,
    diving: p.divingSlash,
    launch: p.gas >= strikeGas,
    crowd: g.swarm?.alive > 1,
    damage: direct || e.normal ? 1 : 0.5,
  };
  const { style } = technique(g, pass, input, point);
  // Don't announce a rising cut at the base of a tall target or a
  // dive from high above a knee. The reel still has to level out.
  if (!p.ready && p.dist > 16 && style !== "split" && style !== "long" && p.zone !== 5)
    return { style: null };
  return { style };
}

export function planStrike(g, pass, input, point) {
  const { p, e } = g;
  const powered = !!pass.launch;
  const { name, style, overhead, clear, combo } = technique(g, pass, input, point);
  // A Scout can change a single move without forking the controller.
  // Resolve overrides here so later input cannot edit a cut in flight.
  const cut = p.strikes?.[name] ? { ...rider[name], ...p.strikes[name] } : rider[name];
  const close = smooth((6.4 - p.dist) / 4.5);
  // Keep the final edge quick even on the longest wire. Shorten the
  // gather for a return down the same line and for tight street corners.
  // A turn around a broken guard needs room to pitch down, even
  // when a roof gives way and shortens the line to the knee.
  const dropping =
    name === "dive" && (pass.zone === 1 || pass.zone === 2) && disabledArm(e, pass.zone === 1 ? 1 : -1);
  const minimum = style === "roll" ? 0.66 : dropping ? 0.54 : cut.min - close * (combo ? 0.115 : 0.066);
  const travel = 0.255 + p.dist / 30 + Math.max(0, 2.2 - Math.abs(p.angle)) * (pass.direct ? 0 : 0.058);
  // Take an exposed rolling neck before its far shoulder lands.
  // The short return stays close to the cable and skips the full climb.
  const rolling = pass.low && pass.direct && e.fall?.temporary;
  const returnTime = rolling ? 0.325 + p.dist / 42 - 0.114 * smooth(e.fall.neck.v.length() / 7) : 0;
  const seconds = overhead
    ? 1.32 + Math.min(0.21, p.dist / 60)
    : clamp(rolling ? returnTime : Math.max(minimum, travel), 0.28, 0.89);
  const duration = Math.ceil(120 * seconds) / 120;
  const burst = overhead ? duration * 0.56 : Math.min(cut.load, duration * 0.24);
  const release = name === "spiral" ? burst + 0.054 : duration - Math.min(0.174, duration * 0.37);
  const size = (0.48 + 0.52 * smooth((p.dist - 2.3) / 5.1)) * (powered ? 1 : 0.57) * (rolling ? 0.66 : 1);
  pass.duration = duration;
  if (pass.low) pass.level = 0.446;
  const high = overhead && !!p.order?.high;
  pass.drive = {
    high,
    name,
    style,
    overhead,
    burst,
    release,
    bank: overhead ? 4.1 * size : cut.bank * size,
    lift: high
      ? 2.4
      : overhead
        ? Math.max(6, 12 - (p.pos.y + 0.92 - point.y) * 0.48) * size
        : cut.lift * size,
    // Catch a held line before downward momentum carries the rider
    // below the defending hand. Blade recovery stays independent.
    recovery: overhead ? 0.29 : combo ? 0.38 : 0.46,
    rearm: combo ? 0.395 : 0.465,
  };
  // When the neck is rolling away, the near shoulder can rise into
  // the short line. Lead its sideways motion and part of the retreat
  // through the bank. The wrists still aim at the live nape.
  if (rolling) {
    const velocity = e.fall.neck.v;
    const away = -velocity.dot(pass.axis);
    const chase = smooth((away - 5.2) / 2.4);
    if (chase) {
      pass.level += 0.23 * chase;
      pass.drive.rollLead = velocity
        .clone()
        .setY(0)
        .addScaledVector(pass.axis, 0.4 * away)
        .multiplyScalar(duration)
        .clampLength(0, 2.6)
        .multiplyScalar(chase);
    }
  }
  // A guarding wrist sits above the shoulder. Drop over it, then turn
  // the hands up into the cut. A free forearm is approached from below.
  if (name === "shear" && e.pose.cover > 0.35) {
    pass.drive.lift = 1.18 * size;
    // A wide guard turns the wrist in front of the upper arm. Allow
    // space to round the elbow only when starting outside that shoulder.
    if (blocksWith(e, pass.zone)) {
      const side = e.guard.side;
      const m = e.model;
      const radius = m.profile.arm[1] * m.scale * m.root.scale.x;
      const shoulder = new V().setFromMatrixPosition(m.sides[side > 0 ? 1 : 0].arm.matrixWorld);
      const offset = p.pos.clone().sub(shoulder);
      const outside = side * (offset.x * Math.cos(e.yaw) - offset.z * Math.sin(e.yaw));
      const room = smooth((radius - 1.08) / 0.47) * smooth(outside / 2.7);
      pass.drive.guardArc = side * room * (0.55 + 2.65 * smooth((0.87 - e.pose.cover) / 0.32));
    }
  }
  // A disarmed forearm can drop through a steep line to the same
  // knee. Measure the elbow at the draw and dive around its outside.
  if (dropping) {
    const side = pass.zone === 1 ? 1 : -1;
    pass.reach = (pass.reach || 0) + 0.11;
    const m = e.model;
    const elbow = new V().setFromMatrixPosition(m.sides[side > 0 ? 1 : 0].fore.matrixWorld);
    const radius = m.profile.arm[5] * m.scale * m.root.scale.x;
    const close = smooth((radius + 2.6 - p.pos.distanceTo(elbow)) / 1.25);
    const angle = e.yaw + side * 0.32;
    pass.drive.elbow = elbow.set(Math.sin(angle), -0.94, Math.cos(angle)).multiplyScalar(1.16 * close);
  }
  // At the end of a short return the line has already lifted the belt
  // to cutting height. A second full climb would stop it in midair.
  if (pass.zone && pass.drive.lift > 0) pass.drive.lift *= 0.1 + 0.9 * smooth((p.dist - 4.5) / 3.8);
  if (powered && !pass.direct && !e.low) pass.launch = pass.wide ? "split" : clear ? cut.exit : "drive";
  // The inverted pass brings the trailing blade under the lead wrist.
  // Give the tucked boots space above the crown and the roll's leading
  // glove enough clearance to swing past the knee.
  if (overhead) pass.extension = pass.reach = (pass.reach || 0) + 0.265;
  if (style === "roll") pass.reach = (pass.reach || 0) + 0.08;
  if (overhead || name === "cross" || name === "shear" || (name === "finish" && !pass.low))
    pass.paired = true;
  if (name === "rise") pass.form = "rise";
  if (name === "dive" && !e.low && p.zone !== 5) pass.form = "dive";
}

// Keep the incoming velocity during the gather. The cable changes the
// direction of travel, then a short powered draw closes the remaining gap.
// The offsets and their first two derivatives vanish at contact.
export function driveBend(g, pass, aim, axis) {
  const { bank, lift } = pass.drive;
  const across = new V(axis.z, 0, -axis.x).multiplyScalar(-pass.dir);
  const side = pass.direct ? across : axis.clone();
  if (pass.direct) {
    // Load the side opposite the planned release. On a reversing limb
    // pass, start rounding the elbow instead of stopping in front of it.
    if (side.dot(pass.exit) > 0) side.negate();
    side.addScaledVector(axis, 0.38);
    if (pass.zone) {
      // A diagonal reel can put that side almost exactly behind the
      // rider. Remove the backwards pull and arc around the visible
      // face of the limb instead of slowing to a halt and reversing.
      const approach = aim.clone().sub(pass.start).setY(0).normalize();
      const back = side.dot(approach);
      if (back < 0) {
        side.addScaledVector(approach, -back);
        if (side.dot(axis) < 0) side.negate();
        side.multiplyScalar(1 / Math.max(0.34, side.length()));
      }
    }
  } else side.addScaledVector(across, 0.32);
  const bend = side.multiplyScalar(bank);
  if (pass.drive.rollLead) bend.add(pass.drive.rollLead);
  bend.y += lift;
  const sample = new V();
  for (const t of [0.22, 0.42, 0.62, 0.82]) {
    sample.lerpVectors(pass.start, aim, t).addScaledVector(bend, 4 * t * (1 - t));
    const floor = g.district.surface(sample.x, sample.z, 0.53);
    if (floor > sample.y + 1) {
      bend.x *= 0.4;
      bend.z *= 0.4;
    } else if (floor > sample.y - 0.85) bend.y += floor + 0.85 - sample.y;
  }
  return bend;
}

export function stepDrive(g, pass) {
  const { drive, age, duration } = pass;
  if (pass.launch && !pass.fired && age >= drive.burst) {
    pass.fired = true;
    g.emit("propel", g.p.pos);
  }
  if (age >= drive.release) g.p.cable = "";
  if (!pass.swept && age >= duration - 0.105) {
    pass.swept = true;
    g.emit("slash", g.p.pos, 0, "", { launch: pass.launch, drive: true });
  }
}
