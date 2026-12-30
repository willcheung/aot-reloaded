// Blade contacts are resolved by the simulation, including at frame rates
// where a render can skip the exact instant of contact. Keep a small history
// in each Titan's undeformed mesh coordinates, never on a shared material.
import { Matrix4 } from "three";
import { V, clamp, pi, smooth } from "../shared.mjs";
import { projectCollar } from "../characters/collar.mjs";
import { sideOf } from "./zones.mjs";

// Pick once at commitment. The neck may drop, or the Titan may
// change its guard during the approach. Aim quality only affects scoring.
export function strikeForm(pass, e) {
  if (pass.diving || (pass.direct && !pass.zone)) return "dive";
  if (pass.zone === 1 || pass.zone === 2) return "sweep";
  if (pass.zone === 3 || pass.zone === 4) return "rise";
  if (pass.zone === 5 || e.low) return "rake";
  return "cross";
}

// Vertical travel of the cutting edge across the contact plane, in metres.
// The hand target and the mark on the skin must use the same tangent.
export function bladeDrop(form, low) {
  if (form === "sweep") return 0.14;
  if (form === "rise") return -0.67;
  if (form === "rake") return 0.66;
  return low ? 0.4 : 0.93;
}

export const maxCuts = 8;
const up = new V(0, 1, 0);

// Blue focus runs on the player's clock. Keep a quick strike at the normal
// approach pace, then ease into slow motion and out again. Losing the opening
// still stops the effect immediately. It never extends reach or forces a hit.
export const focusSeconds = 1.38;
export const quickStrikeSeconds = 0.35;
export function quickWindow(p) {
  return p.focus <= p.firstFocus + quickStrikeSeconds + 1e-8;
}
const street = { release: 0.4, fade: 0.3 };
const boss = { release: 0.77, fade: 0.31 };

// The ring measures the remaining slowdown. The target can stay open
// after the clock has run out, or move away before the ring is empty.
export function focusRemaining(p) {
  const { release, fade } = p.hooked?.normal ? street : boss;
  return Math.max(0, 1 - p.focus / (p.driveWindow ? release + fade : focusSeconds));
}

export function focusStep(p, dt) {
  if (!p.ready || p.swing || p.focus >= focusSeconds) return dt;
  const t = p.focus + dt * 0.5;
  p.focus = Math.min(focusSeconds, p.focus + dt);
  // Keep moving toward the precision window in a crowd. The next
  // defender may already be attacking the bell.
  if (p.driveWindow) {
    const { release, fade } = p.hooked?.normal ? street : boss;
    const resume = smooth((t - release) / fade);
    if (p.hooked?.normal) return dt * (0.79 + 0.21 * resume);
    const hold = smooth((t - 0.16) / 0.23);
    return dt * (0.68 - 0.19 * hold + 0.51 * resume);
  }
  const hold = smooth((t - 0.32) / 0.2);
  const release = smooth((t - (focusSeconds - 0.2)) / 0.2);
  return dt * (0.39 - 0.08 * hold + 0.69 * release);
}

// Keep the original hit-stop budget, but hold the pose for just one
// 60 Hz frame. Spend the rest easing from quarter speed to full speed.
// smoothstep has mean 1/2, so the recovery gives back 3/8 of its length.
export function bladeStop(g, ticks) {
  g.freeze = 2 / 120;
  g.bladePause = { age: 0, duration: ((ticks - 2) / 120) * (8 / 3) };
}
export function bladeTime(g, dt) {
  const hold = g.bladePause;
  if (!hold) return dt;
  // Integral of 1-smoothstep, clamped where the recovery ends. Integrate
  // the interval, including the final fractional step at high refresh.
  const area = (t) => {
    const k = Math.min(t / hold.duration, 1);
    return k - k * k * k * (1 - 0.5 * k);
  };
  const before = area(hold.age);
  hold.age += dt;
  if (hold.age >= hold.duration) g.bladePause = null;
  return dt - 0.75 * hold.duration * (area(hold.age) - before);
}

export function contactFrame(m, zone) {
  const { scale, profile: q, bones } = m;
  if (!zone) return { joint: bones.neck, radius: q.body[5] * scale, normal: new V(0, 0, -1) };
  if (zone === 5) return { joint: bones.head, radius: q.head * scale, normal: new V(0, 0, 1) };
  const side = m.sides[sideOf(zone) > 0 ? 1 : 0];
  // The exposed section is just below the knee or elbow. Both widen
  // between the hinge and the belly of the muscle.
  const leg = zone <= 2;
  const widths = leg ? q.leg : q.arm;
  return {
    joint: leg ? side.shin : side.fore,
    tip: leg ? side.foot : side.hand,
    radius: (widths[3] * 0.34 + widths[5] * 0.66) * scale,
  };
}

// The neck joint is a stable point to hook. Under flexion the muscle
// shared with the upper back bulges above that joint. Bring the slash
// and spark to the outer plate without perturbing the cable.
export function napeSurface(e, pass, binding) {
  if (e.model.profile.collar) return projectCollar(e.model, e.nape, new V(), binding);
  if (!pass?.slope) return e.nape;
  const offset = e.nape.clone().sub(e.pivot);
  const pad = Math.min(0.17, offset.length() * 0.28 * Math.sin(pass.slope));
  return offset.normalize().add(up).setLength(pad).add(e.nape);
}

export function registerCut(g, point, zone, speed, pass) {
  const { p, e } = g;
  const { joint, tip, radius, normal } = contactFrame(e.model, zone);
  const inverse = new Matrix4().copy(joint.matrixWorld).invert();
  const center = point.clone().applyMatrix4(inverse).add(joint.userData.ref);
  const axis = tip ? joint.userData.ref.clone().sub(tip.userData.ref).normalize() : up;
  const radial = normal ?? center.clone().sub(joint.userData.ref).projectOnPlane(axis);
  // A contact directly along a foreshortened limb has no radial basis.
  if (radial.lengthSq() < 1e-6) radial.set(0, 0, 1).projectOnPlane(axis);
  radial.normalize();
  const along = axis.clone().cross(radial).normalize();
  const sign = (pass?.dir ?? p.dir) * (pass?.connected || pass?.second ? -1 : 1);
  const heading = pass?.heading ?? pi - e.yaw;
  // Tangent of the wrist sweep in matchContact. Find the corresponding
  // diagonal on the exposed surface, even on a rolled or prone body.
  const swing = new V(-0.88 * sign, -bladeDrop(pass?.form, pass?.low), 0).applyAxisAngle(up, pi - heading);
  const local = swing.clone().transformDirection(inverse);
  const side = local.dot(along) < 0 ? -1 : 1;
  const slant = clamp(Math.abs(local.dot(axis)), 0.31, zone === 5 ? 0.46 : 0.78);
  const edge = along
    .multiplyScalar(side)
    .addScaledVector(axis, (local.dot(axis) > 0 ? 1 : -1) * slant)
    .normalize();
  // On a two-blade pass the lower wrist traces the opposite diagonal.
  // Both marks have one contact, one recoil and one damage event.
  const second = pass?.paired
    ? axis
        .clone()
        .multiplyScalar(2 * axis.dot(edge))
        .sub(edge)
    : null;
  const cuts = (e.cuts ??= []);
  const previous = cuts.findLast((c) => c.zone === zone);
  const cut = {
    zone,
    bone: joint.name,
    time: g.time,
    center,
    normal: radial,
    edge,
    second,
    radius,
    sweep: edge.clone().transformDirection(joint.matrixWorld),
    outward: radial.clone().transformDirection(joint.matrixWorld),
    extent: radius * e.model.root.scale.x,
    // Distinguish another cut from the same angle on a thick limb.
    offset: previous ? (previous.offset === 0 ? 0.37 : previous.offset > 0 ? -0.36 : 0) : 0,
    hard: e.id === "war" || e.id === "armored" || (e.id === "jaw" && zone === 5),
    move: pass?.move || "strike",
    dir: sign,
    force: clamp(speed / 34, 0.28, 1),
  };
  if (second) {
    const displacement = edge
      .clone()
      .cross(radial)
      .multiplyScalar(cut.offset)
      .addScaledVector(axis, -clamp(0.155 / cut.extent, 0.08, 0.25));
    cut.secondOffset = second.clone().cross(radial).dot(displacement);
  }
  if (cuts.length === maxCuts) cuts.shift();
  cuts.push(cut);
  if (pass?.diving) cut.diving = true;
  if (pass?.form) cut.form = pass.form;
  if (pass?.drive) cut.technique = pass.drive.name;
  return cut;
}
