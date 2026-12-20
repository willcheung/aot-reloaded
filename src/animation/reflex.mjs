// A short, fading balance response drives the articulated body. No part is
// moved to a prescribed landing position. Contacts always have the last say.
import { Quaternion } from "three";
import { V, clamp, smooth, sat } from "../shared.mjs";
import { measureSpin, braceSpine } from "./torso.mjs";
import { disabledArm } from "../game/vulnerability.mjs";
import { houseContact } from "./contact.mjs";
import { nearby, topAt } from "../world/ward.mjs";
const torque = new V(),
  anchor = new V(),
  norm = new V(),
  next = new V();
const f = new V(),
  r = new V(),
  down = new V(0, -1, 0),
  to = new V(),
  toFore = new V(),
  target = new V();
const d = new V(),
  joint = new V(),
  old = new V(),
  dv = new V(),
  kick = new V(),
  tmp = new V();
const local = new Quaternion(),
  roll = new Quaternion(),
  axis = new V();
const { abs, min, max, sqrt } = Math;
const homes = new Set();
export function reflex(body, impulse) {
  const { e, arms, legs } = body;
  const b = e.model.bones;
  const forward = new V(0, 0, 1).applyQuaternion(body.basis).setY(0).normalize();
  const right = new V(forward.z, 0, -forward.x);
  const drive = impulse.clone().addScaledVector(e.vel, 0.48).setY(0);
  const speed = drive.length(),
    travel = speed > 0.1 ? drive.normalize() : forward.clone();
  const across = travel.dot(right);
  const lead = abs(across) > 0.11 ? Math.sign(across) : legs[1].toe.p.y > legs[0].toe.p.y ? 1 : -1;
  body.tempo = clamp(sqrt(e.h / 18), e.id === "rider" ? 0.44 : 0.79, 1.45);
  body.response = {
    travel,
    right,
    forward,
    across,
    lead,
    exposed: disabledArm(e, lead),
    pitch: travel.dot(forward),
    heavy: e.id === "armored" || e.id === "colossal" || e.id === "bulky",
    airborne: sat(e.pos.y / (e.h * 0.14)),
    delay: e.id === "slender" ? 0.013 : e.id === "bulky" ? 0.091 : 0.042,
    head: b.head.quaternion.clone(),
    jaw: b.mandible?.quaternion.clone(),
    hair: b.locks?.quaternion.clone(),
    belly: b.belly?.position.clone(),
    brace: 0,
    give: 0,
    guard: 0,
    twist: 0,
    recoil: 0,
    compression: 0,
  };
  for (const arm of arms) {
    // Snapshot the grip at release. An arm healing in midair shouldn't
    // suddenly pull a sliding shoulder back onto the ledge.
    arm.disabled = disabledArm(e, arm.side);
    arm.wrist.traction = arm.palm.traction = arm.disabled
      ? 0.28
      : e.wounds?.[arm.side > 0 ? 3 : 4]
        ? 0.65
        : 1;
    arm.extend = 0;
    arm.spread = 0;
    arm.reach =
      arm.shoulder.p.distanceTo(arm.elbow.p) +
      arm.elbow.p.distanceTo(arm.wrist.p) +
      arm.palm.p.distanceTo(arm.wrist.p);
    arm.aim = new V();
    arm.brace = { target: new V(), contact: null, weight: 0 };
    arm.catch = 0;
  }
  for (const leg of legs) leg.knee.traction = 1;
  for (const a of body.nodes) {
    a.impact = 0;
    a.normal = new V();
    a.lastTouch = -10;
    a.stamp = Infinity;
    a.peak = 0;
  }
}
// Look for an obstruction just ahead of the upper body. A close wall will
// bring the hand up. Over an open street both arms have room to swing.
function surfaceAhead(g, body, arm) {
  const { travel } = body.response;
  const { p, v } = arm.shoulder;
  const reach = arm.reach;
  const ahead = reach * 1.14;
  const t = body.tempo * 0.21;
  const x = p.x + travel.x * ahead + v.x * t,
    z = p.z + travel.z * ahead + v.z * t;
  nearby(
    Math.min(p.x, x) - 0.35,
    Math.min(p.z, z) - 0.35,
    Math.max(p.x, x) + 0.35,
    Math.max(p.z, z) + 0.35,
    homes,
    g.district,
  );
  let best = 0,
    chosen = null;
  for (const h of homes) {
    if (h.fixture) continue;
    const b = g.district.block(h);
    // Sphere cast toward the leading eave including the descending arc.
    for (let j = 1; j <= 5; j++) {
      const k = j / 5;
      next.set(p.x + (x - p.x) * k, p.y + k * (min(0, v.y) * t - reach * 0.38), p.z + (z - p.z) * k);
      const depth = houseContact(b, next, reach * 0.37, norm);
      if (depth <= 0) continue;
      const score = 1.3 - k + depth / reach;
      if (score > best) {
        anchor
          .copy(next)
          .addScaledVector(norm, depth - reach * 0.37)
          .sub(p);
        if (anchor.dot(travel) > 0 && anchor.lengthSq() > 0.01) {
          arm.aim.copy(anchor).normalize();
          best = score;
          chosen = b;
        }
      }
      break;
    }
  }
  // Prefer the upper surface over hitting the wall below it. The wrist
  // aims just inside a reachable lip, tracked as the roof starts to fall.
  const brace = arm.brace;
  brace.contact = null;
  if (
    chosen &&
    body.e.id !== "rider" &&
    !chosen.trunk &&
    !chosen.tower &&
    !chosen.rubble &&
    !body.e.low &&
    body.response.pitch > -0.24
  ) {
    const inset = Math.min(arm.palm.r * 0.85, Math.min(chosen.w, chosen.d) * 0.24);
    const u =
      chosen.x +
      clamp(
        p.x + travel.x * reach * 0.43 + v.x * t - chosen.x,
        inset - chosen.w * 0.5,
        chosen.w * 0.5 - inset,
      );
    const w =
      chosen.z +
      clamp(
        p.z + travel.z * reach * 0.43 + v.z * t - chosen.z,
        inset - chosen.d * 0.5,
        chosen.d * 0.5 - inset,
      );
    const height = topAt(chosen, u, w) + arm.palm.r;
    if (height > p.y - reach * 1.1 && height < p.y + reach * 0.19) {
      brace.contact = chosen;
      brace.target.set(u, height, w);
    }
  }
  return best > 0;
}
const reachAxis = new V(),
  bracePole = new V(),
  upper = new V(),
  lower = new V();
// Predict shoulder motion before solving the two-link bend. The elbow
// stays outside the ribs and folds when the palm catches. The contact
// solver decides where it lands.
function leanOn(arm, s, strength) {
  const { shoulder, elbow, wrist, palm, side, brace } = arm;
  const a = elbow.span,
    b = wrist.span + palm.span;
  const d = reachAxis.subVectors(brace.target, shoulder.p).addScaledVector(shoulder.v, -0.055).length();
  if (d < 0.1) return;
  reachAxis.divideScalar(d);
  bracePole.copy(s.right).multiplyScalar(side).addScaledVector(s.forward, -0.55).addScaledVector(down, 0.54);
  bracePole.addScaledVector(reachAxis, -bracePole.dot(reachAxis)).normalize();
  const span = clamp(d, arm.reach * 0.54, arm.reach * 0.978);
  const cos = clamp((a * a + span * span - b * b) / (2 * a * span), -1, 1);
  upper
    .copy(reachAxis)
    .multiplyScalar(cos)
    .addScaledVector(bracePole, sqrt(1 - cos * cos));
  lower.copy(reachAxis).multiplyScalar(span).addScaledVector(upper, -a).normalize();
  to.normalize().lerp(upper, strength);
  toFore.normalize().lerp(lower, strength);
}
function planArm(g, body, arm, t, tone, force) {
  const { response: s, ribs, e, age } = body;
  const { shoulder, elbow, wrist, palm, side } = arm;
  const front = side === s.lead;
  const failed = arm.disabled;
  const inside = !failed && (s.exposed ? !front : front || s.pitch > 0.72);
  const contact = Math.min(elbow.stamp, wrist.stamp, palm.stamp, shoulder.stamp);
  const ms = (age - contact) / body.tempo;
  const collapse = smooth((ms - 0.014) / 0.17);
  const catchStep = s.buckle && !failed && (s.exposed ? !front : front);
  const reach = catchStep
    ? smooth(t / 0.22)
    : inside
      ? smooth((t - (front ? 0 : 0.094)) / 0.29)
      : smooth((t - 0.073) / 0.34);
  const descending = smooth((0.63 - shoulder.p.y / e.h) / 0.46);
  const activity = reach * (1 - 0.49 * collapse);
  arm.extend = activity * (0.26 + 0.74 * tone) * (1 - 0.42 * collapse);
  const reaching = !failed && t < 0.91 && !collapse && surfaceAhead(g, body, arm);
  // The second arm first swings out to oppose the turn. When the leading
  // hand catches, bring the other palm forward to shield the head. An
  // uphill wall or eave should lead the reach even before first contact.
  const other = body.arms[side === 1 ? 0 : 1];
  const delay = (age - Math.min(other.wrist.stamp, other.palm.stamp, other.elbow.stamp)) / body.tempo;
  const help =
    !failed && !front && !inside && !e.low && s.pitch > -0.45
      ? Math.max(smooth((delay - 0.096) / 0.34), smooth((t - 0.416) / 0.42) * (reaching ? 0.32 : 0.21)) *
        smooth((s.pitch + 0.45) / 0.53)
      : 0;
  arm.catch += clamp(help - arm.catch, -0.036, 0.057);
  const assist = arm.catch * (s.heavy ? 0.74 : 0.88);
  const back = max(0, -s.pitch);
  // On the loaded side reach down and out. The other arm swings wide for
  // balance, then crosses the chest. Jaw runs on its forelimbs.
  if (failed) {
    // The disabled elbow stays by the ribs, palm turned inside. Let
    // the uninjured forearm come across to protect the head instead.
    to.copy(down)
      .addScaledVector(r, side * 0.19)
      .addScaledVector(f, 0.12);
    toFore
      .copy(f)
      .multiplyScalar(0.69)
      .addScaledVector(r, -0.83 * side)
      .addScaledVector(down, -0.36);
    arm.extend *= 0.12;
  } else if (inside) {
    to.copy(s.travel)
      .multiplyScalar(0.88)
      .addScaledVector(s.right, side * (0.28 + 0.54 * back))
      .addScaledVector(s.forward, 0.23 + 0.37 * back);
    to.y = -0.38 - 0.9 * descending - 0.18 * back;
    to.normalize();
    if (reaching) to.lerp(arm.aim, 0.77).normalize();
    if (e.low) to.lerp(down, 0.54);
    toFore
      .copy(to)
      .addScaledVector(s.forward, 0.52 + back * 0.25)
      .addScaledVector(s.right, -0.15 * side)
      .addScaledVector(down, 0.17);
    to.addScaledVector(s.forward, -0.27).addScaledVector(down, 0.19);
  } else {
    const fold = smooth((t - 0.33) / 0.61);
    to.copy(r)
      .multiplyScalar(side * (1.02 - fold * 0.81))
      .addScaledVector(f, 0.09 + fold * 0.81);
    to.y += 0.23 - 0.35 * fold;
    toFore
      .copy(f)
      .multiplyScalar(0.94)
      .addScaledVector(r, side * (0.55 - 1.4 * fold));
    toFore.y += 0.47 - 0.86 * fold;
  }
  if (assist > 0) {
    // Guide the elbow outside the ribs. The hand crosses later, leaving
    // space between the head and forearm as the shoulder rolls under load.
    target
      .copy(s.travel)
      .multiplyScalar(0.65)
      .addScaledVector(f, 0.69)
      .addScaledVector(r, side * 0.69)
      .addScaledVector(down, 0.12 + 0.36 * descending);
    to.lerp(target, assist);
    target
      .copy(s.travel)
      .multiplyScalar(0.89)
      .addScaledVector(f, 0.43)
      .addScaledVector(r, -side * 0.31)
      .addScaledVector(down, 0.37 + 0.6 * descending);
    if (reaching) target.lerp(arm.aim, 0.53);
    toFore.lerp(target, assist);
    arm.extend = Math.max(arm.extend, assist * tone * (1 - collapse * 0.65));
  }
  if (ms > 0 && ms < 0.44) {
    // A flexing elbow absorbs the impact. A planted hand is free to slide.
    to.addScaledVector(f, -0.84 * collapse);
    toFore.addScaledVector(f, 0.82 * collapse);
  }
  // Counter-rotate the free arm before the supporting shoulder drops.
  // A wide stagger needs a higher recovery arc than a head-on dive.
  const swing =
    !inside && !failed && !e.low && e.id !== "rider" && t < 0.92
      ? smooth((t - 0.01) / 0.17) *
        (1 - smooth((t - 0.36) / 0.49)) *
        smooth((Math.abs(s.across) - 0.55) / 0.39) *
        smooth((s.pitch + 0.45) / 0.56) *
        smooth((1.42 - body.tempo) / 0.22) *
        (s.heavy ? 0.6 : 1)
      : 0;
  if (swing) {
    target
      .copy(r)
      .multiplyScalar(side * 1.37)
      .addScaledVector(f, 0.21)
      .addScaledVector(down, -0.76);
    to.lerp(target, swing);
    target
      .copy(r)
      .multiplyScalar(side * 0.47)
      .addScaledVector(f, 0.74)
      .addScaledVector(down, -1.63);
    toFore.lerp(target, swing);
  }
  const active =
    reaching &&
    arm.brace.contact &&
    inside &&
    t < 0.59 &&
    arm.brace.target.distanceToSquared(shoulder.p) < (arm.reach * 1.38) ** 2;
  arm.brace.weight += clamp((active ? 1 : 0) - arm.brace.weight, -0.041, 0.07);
  const aim = arm.brace.weight * (s.heavy ? 0.53 : e.id === "female" ? 0.46 : 0.83);
  if (aim > 0) leanOn(arm, s, aim);
  arm.spread = Math.max(arm.brace.weight, swing, assist) * (1 - collapse);
  const effort =
    (1 + aim * 0.7 + swing * 0.78) *
    force *
    (catchStep ? 1.38 : front ? 1 : 0.82 + 0.28 * assist) *
    (e.low ? 0.46 : e.id === "beast" ? 0.56 : 1);
  const strength = tone * (1 - 0.79 * collapse);
  drive(shoulder, elbow, ribs, to, activity, effort * 0.011, 2.43, strength);
  drive(elbow, wrist, ribs, toFore, activity, effort * 0.01, 2.39, strength);
  // Keep wrist aligned with the forearm, let its own weight pull it down.
  target
    .subVectors(wrist.p, elbow.p)
    .normalize()
    .addScaledVector(down, 0.26)
    .addScaledVector(r, side * 0.11);
  drive(wrist, palm, ribs, target, reach * (0.78 - 0.18 * collapse), 0.01, 0.99, 0.37 + strength * 0.55);
}
function planLeg(body, leg, t, tone, force) {
  const { response: s, e, pelvis, age } = body;
  const { leg: hip, knee, ankle, toe, side } = leg;
  const lead = s.lead === side;
  const weak = s.buckle === side;
  const drop = weak ? smooth(t / 0.2) : smooth((t - (lead ? 0.14 : 0.03)) / 0.44);
  const step = smooth((t - 0.02) / 0.24) * (1 - smooth((t - 0.29) / 0.29)) * (1 - s.airborne);
  const contact = smooth((age - knee.stamp) / 0.11);
  const intensity = drop * (lead ? 1 : 0.53) * (1 - contact * 0.65);
  const stagger = (weak ? -0.31 : s.buckle ? 0.84 + 0.42 * (s.rush || 0) : lead ? 1 : -0.27) * step;
  const spread = 0.16 + 0.15 * drop;
  // The supporting leg crumples first, the other leg tries a short step.
  // The desired thigh direction and the shin diverge around the knee.
  r.copy(s.right).applyQuaternion(pelvis.rotation);
  f.copy(s.forward).applyQuaternion(pelvis.rotation);
  to.set(0, -1, 0)
    .applyQuaternion(pelvis.rotation)
    .multiplyScalar(1 - 0.47 * intensity)
    .addScaledVector(r, side * spread)
    .addScaledVector(f, 0.26 + 0.82 * intensity)
    .addScaledVector(s.travel, 0.59 * stagger);
  toFore
    .copy(down)
    .multiplyScalar(1 - 0.44 * intensity)
    .addScaledVector(r, side * 0.14)
    .addScaledVector(f, -0.22 - 0.75 * intensity)
    .addScaledVector(s.travel, 0.61 * stagger - 0.31 * drop);
  const motion = e.low ? 0.14 : smooth(t / 0.22);
  const strength = force * (1 - contact * 0.66) * (e.low ? 0.4 : 1);
  drive(hip, knee, pelvis, to, motion * (1 - 0.43 * s.airborne), strength * 0.008, 1.55, tone);
  drive(knee, ankle, pelvis, toFore, motion, strength * 0.008, 1.88, tone);
  const planted = age - toe.lastTouch < 0.048;
  target
    .copy(f)
    .addScaledVector(r, side * 0.14)
    .addScaledVector(down, planted ? 0.44 : 0.88);
  drive(ankle, toe, pelvis, target, motion * 0.79, 0.013, 1.1, 0.45 * (1 - body.slump) + tone * 0.45);
}

// Pairwise spring torque in the moving frame. Change direction, never the
// segment length. Damping follows the base angular velocity on a roll.
function drive(a, b, frame, aim, weight, strength, limit, tone) {
  old.copy(b.release).applyQuaternion(frame.rotation);
  const length = b.span;
  joint.subVectors(b.p, a.p);
  const fraction = joint.dot(old) / (length * length);
  const beyond = max(0, Math.cos(limit) - fraction);
  const k = strength * tone;
  d.copy(old);
  if (weight > 0) {
    d.lerp(aim.setLength(length), weight);
    d.setLength(length);
  }
  dv.crossVectors(frame.omega, joint).add(a.v).sub(b.v);
  kick
    .subVectors(d, joint)
    .multiplyScalar(k)
    .addScaledVector(tmp.subVectors(old, joint), 0.047 * min(1, beyond))
    .addScaledVector(dv, (0.012 + 1.18 * sqrt(k) + 0.043 * beyond) / 120);
  // A straight limb can't stretch just because its muscle is pulling.
  kick.addScaledVector(joint, -kick.dot(joint) / max(0.000001, joint.lengthSq()));
  kick.clampLength(0, 0.013 * length).multiplyScalar(1 / (a.w + b.w));
  b.p.addScaledVector(kick, b.w);
  a.p.addScaledVector(kick, -a.w);
  frame.reaction.sub(torque.crossVectors(joint, kick));
}
// A live follow-up arrives after most muscle tone has faded. The spine
// recoils first. A free arm folds to screen the head a beat later. A
// loaded palm takes the shock through its elbow instead of sliding to a
// target through the ground. These are torques before contact resolution.
function recoilFromCut(body, strength) {
  const { response: s, ribs, head, neck, age, tempo, arms } = body;
  const hit = s.flinch;
  const t = (age - hit.at) / tempo;
  if (t > 0.65 || !body.e.hp) {
    s.flinch = null;
    return 0;
  }
  const recoil = hit.power * smooth(t / 0.085) * (1 - smooth((t - 0.11) / 0.29));
  const fold = hit.power * smooth((t - 0.035) / 0.19) * (1 - smooth((t - 0.28) / 0.37));
  const side = arms[hit.side > 0 ? 1 : 0].disabled ? -hit.side : hit.side;
  const arm = arms[side > 0 ? 1 : 0];
  body.targetBend.x += 0.41 * recoil;
  body.targetBend.y += hit.side * (0.43 * recoil - 0.2 * fold);
  body.targetBend.z -= hit.side * 0.21 * fold;
  s.guard += 0.66 * recoil;
  to.subVectors(head.p, neck.p)
    .normalize()
    .addScaledVector(f, 0.68)
    .addScaledVector(r, hit.side * 0.38);
  drive(neck, head, ribs, to, 1, 0.014 * strength, 0.72, recoil);
  if (!arm.disabled && fold > 0) {
    const { shoulder, elbow, palm, wrist } = arm;
    const loaded = smooth((0.15 - age + max(palm.lastTouch, wrist.lastTouch)) / 0.1);
    to.subVectors(head.p, shoulder.p)
      .normalize()
      .addScaledVector(r, side * 0.92)
      .addScaledVector(f, 0.52)
      .lerp(
        target
          .subVectors(wrist.p, shoulder.p)
          .normalize()
          .addScaledVector(r, side * 0.56),
        loaded,
      );
    toFore
      .subVectors(head.p, elbow.p)
      .addScaledVector(r, side * head.r)
      .normalize()
      .lerp(target.subVectors(wrist.p, elbow.p).normalize(), loaded);
    drive(shoulder, elbow, ribs, to, 1, 0.012 * strength, 2.43, fold);
    drive(elbow, wrist, ribs, toFore, 1, 0.016 * strength, 2.39, fold);
    arm.extend = max(arm.extend, fold * 0.63);
    arm.spread = max(arm.spread, fold * (1 - loaded));
  }
  return max(recoil, fold * 0.36);
}

export function react(g, body, dt) {
  const { age, response: s, tempo, e, ribs, neck, head, arms, legs } = body;
  measureSpin(body);
  const t = age / tempo - s.delay;
  const since = body.landedAt ? (age - body.landedAt) / tempo : -1;
  const lead = s.lead;
  const brace = smooth(t / 0.31) * (1 - smooth((t - 0.63) / 0.61));
  const give = smooth(since / 0.17);
  const relax = max(smooth((t - 0.58) / 0.69), smooth((since - 0.025) / 0.37));
  const tone = 1 - 0.963 * relax;
  const strength = clamp(1 / (tempo * tempo), 0.63, 1.37);
  const nod = smooth((t - 0.14) / 0.29) * (1 - smooth((t - 0.71) / 0.62));
  const catchArm = arms[(s.exposed ? -lead : lead) === 1 ? 1 : 0];
  const contact = catchArm.disabled
    ? Infinity
    : Math.min(catchArm.palm.stamp, catchArm.wrist.stamp, catchArm.elbow.stamp);
  const held = smooth((age - contact) / 0.123) * (1 - smooth((age - contact - 0.13) / 0.43));
  const buckle = smooth((t - 0.12) / 0.31) * (1 - smooth((t - 0.57) / 0.71));
  const tension = e.low ? 0.54 : s.heavy ? 0.83 : 1;
  s.brace = brace;
  s.give = give;
  // A short twist away from the impact followed by a protective curl.
  body.targetBend
    .set(
      (0.27 + 0.15 * s.pitch) * buckle + 0.22 * held + 0.1 * give,
      lead * tension * (0.29 * brace - 0.37 * held),
      s.across * ((s.exposed ? -0.52 : -0.23) * brace + 0.31 * held),
    )
    .multiplyScalar(tone);
  f.copy(s.forward).applyQuaternion(ribs.rotation);
  r.copy(s.right).applyQuaternion(ribs.rotation);
  // Recoil and chin tuck. The camera and the collision volume both use
  // this moving head, which remains tethered to the top of the spine.
  to.copy(head.release)
    .applyQuaternion(ribs.rotation)
    .normalize()
    .addScaledVector(f, 0.4 * nod + 0.23 * held)
    .addScaledVector(r, -0.26 * s.across * brace);
  drive(neck, head, ribs, to, smooth(t / 0.15), 0.013 * strength, 0.72, 0.18 + tone * 0.82);
  s.guard = nod * (1 - give * 0.89);
  s.twist += clamp(lead * (0.17 * brace - 0.34 * held + 0.19 * give) - s.twist, -dt * 2.9, dt * 2.9);
  const shock = Math.max(head.impact, body.chest.impact * 0.65, neck.impact * 0.82);
  s.recoil += shock * 0.0085;
  s.recoil *= Math.exp(-11 * dt);
  s.compression += max(0, body.hip.impact + body.waist.impact + body.chest.impact * 0.44) * 0.021;
  s.compression *= Math.exp(-7 * dt);
  for (const a of arms) planArm(g, body, a, t, tone, strength * tension);
  const flinch = s.flinch ? recoilFromCut(body, strength) : 0;
  for (const leg of legs) planLeg(body, leg, t, tone, strength);
  braceSpine(body, dt, max(tone, flinch));
}
export function followHead(body) {
  const { response: s, e } = body;
  const { head, mandible, locks, belly } = e.model.bones;
  const pitch = 0.19 * s.guard + min(0.16, s.recoil);
  head.quaternion
    .copy(s.head)
    .multiply(roll.setFromAxisAngle(axis.set(0, 1, 0), s.twist))
    .multiply(roll.setFromAxisAngle(axis.set(1, 0, 0), pitch));
  if (mandible)
    mandible.quaternion
      .copy(s.jaw)
      .multiply(roll.setFromAxisAngle(axis.set(1, 0, 0), -0.23 * s.guard + min(0.15, s.recoil)));
  if (locks)
    locks.quaternion
      .copy(s.hair)
      .multiply(roll.setFromAxisAngle(axis.set(0, 0, 1), s.across * (0.21 * s.brace - 0.17 * s.give)));
  if (belly)
    belly.position.copy(s.belly).addScaledVector(axis.set(0, -1, 0), min(0.032, s.compression * 0.05));
}
