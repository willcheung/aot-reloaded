import { clamp, lerp, smooth } from "../shared.mjs";
import { stanceDepth } from "./clash-motion.mjs";
import { motionTrack } from "./tracks.mjs";
import { supportingTurn, kickTurn } from "./roundhouse.mjs";
import { releaseTime } from "./titan-specials.mjs";

// A long throw, a short scoop, a hammer stroke and a steam pulse each
// transfer weight differently. Plant the leading foot before releasing
// the rear heel. Recover that heel before drawing the lead foot back.
const step = motionTrack({
  stride: [
    [-1, 0],
    [-0.39, 0],
    [-0.2, 0.22],
    [0.08, 1],
    [0.663, 1],
    [0.948, 0],
    [1, 0],
  ],
  lift: [
    [-1, 0],
    [-0.44, 0],
    [-0.195, 1],
    [0.091, 0],
    [0.64, 0],
    [0.778, 0.56],
    [0.971, 0],
    [1, 0],
  ],
  roll: [
    [-1, 0],
    [-0.43, 0],
    [-0.25, 0.57],
    [0.007, -0.29],
    [0.11, 0],
    [0.65, 0],
    [0.79, 0.51],
    [0.97, 0],
    [1, 0],
  ],
  drive: [
    [-1, 0],
    [-0.01, 0],
    [0.146, 0.42],
    [0.38, 1],
    [0.54, 0.88],
    [0.764, 0],
    [1, 0],
  ],
});
const plants = {
  attack: { advance: 0.157, width: 0.027, height: 0.125, press: 0.47, turn: 0.54 },
  war: { advance: 0.179, width: 0.041, height: 0.145, press: 0.51, turn: 0.39 },
  beast: { advance: 0.201, width: 0.023, height: 0.234, press: 0.67, turn: 0.68 },
  colossal: { advance: 0.038, width: 0.113, height: 0.096, press: 0.098, turn: 0.075 },
};
const sample = {};

const stamping = (t) => smooth((t - 0.011) / 0.243) * (1 - smooth((t - 0.62) / 0.31));
const twist = (t) => smooth((t - 0.107) / 0.29) * (1 - smooth((t - 0.501) / 0.357));

// The stride clock decays after the fighter has already braked. Catch
// the trailing foot under the body before impact. Hold both forefeet in
// street space until the follow-through, allowing either heel to pivot.
// A punch thrown on the run keeps its regular footfalls.
function bracePunch(e, state) {
  const { model, pose, yaw, vel } = e;
  const t = pose.punch;
  let brace = state.brace;
  if (!t || pose.kick || (e.id !== "attack" && e.id !== "armored")) {
    if (brace) state.brace = null;
    return;
  }
  const speed = vel.length() / e.h;
  if (!brace || t < brace.phase) {
    state.brace = null;
    if (speed > 0.238 || t > 0.32) return;
    brace = state.brace = { start: t, travel: 0 };
    const scale = model.root.scale.y;
    const c = Math.cos(yaw),
      d = Math.sin(yaw);
    for (const { foot, s } of model.sides) {
      // Keep a loaded sole where it was. Only the airborne leg
      // anticipates the last few centimetres of the approach.
      const matrix = foot.matrixWorld.elements;
      const grounded = matrix[13] - e.pos.y < (foot.userData.ref.y + 0.012) * scale;
      const anchor = e.pos.clone().addScaledVector(vel, 0.06);
      const x = foot.userData.ref.x * (model.profile.stance ?? 1) * scale;
      const depth = (matrix[12] - e.pos.x) * d + (matrix[14] - e.pos.z) * c;
      const z = clamp(s * stanceDepth(model, pose) * scale, depth - 0.219 * scale, depth + 0.219 * scale);
      anchor.x += x * c + z * d;
      anchor.z += z * c - x * d;
      if (grounded) {
        anchor.x = matrix[12];
        anchor.z = matrix[14];
      }
      const angle = grounded ? Math.atan2(matrix[8], matrix[10]) : yaw + s * 0.144;
      brace[foot.name] = { name: foot.name, anchor, angle, grounded };
    }
  }
  brace.phase = t;
  // A distant target can pull a standing fighter back into a run.
  // Let the stride take over before the planted leg reaches its limit.
  brace.travel += state.dt * Math.max(0, speed - 0.207);
  const release = 1 - smooth(Math.max((t - 0.51) / 0.344, brace.travel / 0.076));
  for (const { foot } of model.sides) {
    const lock = brace[foot.name];
    lock.weight = release * (lock.grounded ? 1 : smooth((t - brace.start) / 0.274));
  }
}

function shoulderStep(t, walk, s, out) {
  if (s < 0) {
    // The drive leg springs first. Plant the lead foot in front of
    // the sternum. A travelling rush hands the step to the run cycle.
    const reach = smooth((t - 0.038) / 0.272);
    const recover = smooth((t - 0.683) / 0.284);
    const plant = 1 - smooth((walk - 0.14) / 0.656);
    const carry = reach * (1 - reach);
    const check = recover * (1 - recover);
    out.z = 0.219 * (reach - recover) * plant;
    out.x = 0.048 * (reach - recover) * plant;
    out.lift = (0.488 * carry + 0.371 * check) * plant;
    out.pitch = (0.93 * carry * (1 - 1.7 * reach) + 0.68 * check) * plant;
  } else {
    // The rear ball stays on the floor until the lead leg can catch
    // the shoulder. A travelling charge pushes off into the next stride.
    const draw = smooth((t + 0.663) / 0.318);
    const spring = smooth((t + 0.228) / 0.267);
    const running = smooth((walk - 0.12) / 0.31);
    const gather = smooth((t - 0.31) / 0.313);
    const push = smooth((t - 0.114) / 0.357);
    const finish = lerp(gather, push, running);
    const clear = lerp(0.397 * gather, 0.112 * smooth((t - 0.046) / 0.131), running);
    const free = (1 - finish) * (1 - smooth((walk - 0.367) / 0.49));
    out.z = -0.176 * draw * free;
    out.lift = (0.493 * draw * (1 - draw) + clear) * free;
    out.pitch = (0.86 * draw * (1 - draw) + 0.481 * spring) * free;
    out.turn = 0.241 * spring * free;
  }
}

// Capture the drive from the moving root. A wall can stop the shoulder
// well before the release clock expires, so velocity alone cannot tell
// us which foot is supporting it. Work in the rig's 1.8-unit frame.
function shoulderDrive(e, state) {
  const t = e.smash;
  if (!t || !e.attackTime) {
    state.rush = null;
    return;
  }
  const { root } = e.model;
  if (!state.rush || t < state.rush.phase) {
    // Only the deep shoulder tackle needs this short step. Keep
    // the ordinary long stride on an upright charge at head height.
    const height = (e.target.y - e.pos.y) / e.h;
    state.rush = { origin: root.position.clone(), low: smooth((0.537 - height) / 0.312) };
  }
  const a = state.rush;
  a.phase = t;
  const c = Math.cos(e.yaw),
    s = Math.sin(e.yaw);
  const x = (e.pos.x - a.origin.x) / root.scale.y,
    z = (e.pos.z - a.origin.z) / root.scale.y;
  a.forward = x * s + z * c;
  a.side = x * c - z * s;
  const travel = Math.hypot(x, z);
  a.weight = a.low * smooth(travel / 0.004) * (1 - smooth((t - 0.884) / 0.116));
  if (t < 0.239 || a.lead === undefined) {
    const reach = 0.192 + 0.313 * smooth(travel / 0.239);
    a.lead = a.forward + reach;
    a.step = a.side;
  }
  if (t < 0.493 || a.rear === undefined) {
    a.rear = a.forward - 0.148;
    a.follow = a.side;
  }
}

// Push from the rear toes, receive the weight on the leading leg,
// then bring the trailing foot under the hip. Release each footprint
// only while that foot is off the street.
function driveStep(a, s, out) {
  const { phase: t, forward: z, side: x, weight: w } = a;
  const front = s < 0;
  const swing = front ? smooth((t - 0.034) / 0.33) : smooth((t - 0.328) / 0.225);
  const reset = front ? smooth((t - 0.791) / 0.171) : smooth((t - 0.592) / 0.203);
  const lift = 4 * swing * (1 - swing);
  const home = s * 0.032;
  const end = front ? a.lead : a.rear;
  const start = front ? home : home - 0.176;
  const planted = lerp(start, end, swing) - z;
  const wide = lerp(0, front ? a.step : a.follow, swing) - x;
  const release = 1 - reset;
  const drive = front ? 0 : 1 - smooth((t - 0.323) / 0.17);
  const height = (front ? 0.127 : 0.179) * lift + (front ? 0.062 : 0.069) * 4 * reset * release;
  out.stamp = w;
  out.z = lerp(out.z, lerp(home, clamp(planted, -0.601, 0.361), release), w);
  out.x = lerp(out.x, clamp(wide, -0.168, 0.168) * release, w);
  out.lift = lerp(out.lift, height, w);
  out.pitch = lerp(out.pitch, 0.481 * drive + 0.23 * lift, w);
  out.turn = lerp(out.turn, 0.241 * drive, w);
}

// In a light kick only one foot can finish the stride. Aim for a point
// just ahead of the hip, then keep that footprint in world space until
// the striking knee folds back under the body.
export function stamp(e, state) {
  bracePunch(e, state);
  if (e.id === "armored") shoulderDrive(e, state);
  const { kick, punch, link } = e.pose;
  if (!kick || !punch || e.low) {
    if (state.stamp) state.stamp = null;
    return;
  }
  const { foot, s } = e.model.sides[link === 2 ? 1 : 0];
  let lock = state.stamp;
  if (!lock || lock.name !== foot.name || punch < lock.phase) {
    const scale = e.model.root.scale.y;
    const x = foot.userData.ref.x * scale;
    const lead = Math.min(0.215, (0.21 * scale) / Math.max(0.01, e.vel.length()));
    const anchor = e.pos.clone().addScaledVector(e.vel, lead);
    anchor.x += x * Math.cos(e.yaw);
    anchor.z -= x * Math.sin(e.yaw);
    lock = state.stamp = { name: foot.name, anchor, angle: e.yaw + s * 0.144 };
  }
  lock.phase = punch;
  lock.weight = stamping(punch);
}

// Let the front foot arrive just before the hand. As the rear heel
// returns to the ground, the supporting leg is free to step back.
function interceptStep(id, a, s, out) {
  const { strikeAt, age, side, check } = a;
  const arrive = strikeAt - 0.063;
  const start = strikeAt - check.lock - 0.122;
  const plant = smooth((age - start) / (arrive - start));
  const withdraw = smooth(((age - strikeAt) / check.recovery - 0.52) / 0.44);
  const advance = plant - withdraw;
  const style = plants[id];
  const wide = id === "colossal";
  if (s !== side) {
    const lift = 4 * (plant * (1 - plant) + 0.7 * withdraw * (1 - withdraw));
    out.z = (wide ? 0.048 : 0.113) * advance;
    out.x = s * (wide ? 0.091 : 0.033) * advance;
    out.lift = (id === "beast" ? 0.135 : 0.084) * lift;
    out.pitch = lift * (0.235 - 0.42 * plant + 0.31 * withdraw);
  } else {
    const pivot =
      smooth((age - arrive + 0.102) / 0.2) * (1 - smooth(((age - strikeAt) / check.recovery - 0.21) / 0.38));
    out.turn = s * (style?.turn ?? 0.385) * pivot;
    out.pitch = (style?.press ?? 0.31) * pivot;
  }
}

export function attackStep(m, p, s, out) {
  out.x = out.z = out.lift = out.pitch = out.turn = out.stamp = 0;
  const { punch, kick, link, walk = 0, smash = 0 } = p;
  if (punch && link) {
    const strike = link === 2 ? -1 : 1;
    const rotation = twist(punch);
    if (kick) {
      if (s !== strike) {
        out.stamp = stamping(punch);
        out.turn = strike * 0.374 * rotation;
        out.pitch = 0.152 * rotation;
      }
    } else if (m.id === "attack" || m.id === "armored") {
      const lock = p.steps?.brace?.[m.sides[s < 0 ? 0 : 1].foot.name];
      out.stamp = lock?.weight || 0;
      if (lock) {
        const lift = punch > 0.51 ? 0.209 : lock.grounded ? 0 : 0.194;
        out.lift = lift * out.stamp * (1 - out.stamp) * walk;
      }
      if (s === strike) {
        const drive = smooth((punch - 0.054) / 0.272) * (1 - smooth((punch - 0.471) / 0.383));
        const intensity = link === 3 ? 1 : link === 2 ? 0.69 : 0.54;
        // A running punch can pick up a footprint mid-swing. Turn
        // the loaded heel progressively from that new point of contact.
        const plant = lock ? smooth((punch - p.steps.brace.start) / 0.151) : 0;
        const press = intensity * drive * Math.max(out.stamp * plant, 1 - smooth(walk / 0.91));
        out.turn = s * (m.id === "attack" ? 0.618 : 0.482) * press;
        out.pitch = (m.id === "attack" ? 0.556 : 0.42) * press;
      }
    } else if (s === strike) {
      const power = (link === 3 ? 1 : link === 2 ? 0.65 : 0.47) * (1 - smooth(walk / 0.91));
      out.turn = s * 0.51 * rotation * power;
      out.pitch = 0.48 * rotation * power;
    }
    return;
  }
  if (p.intercept) return interceptStep(m.id, p.intercept, s, out);
  if (p.show || !(p.wind || smash)) return;
  if (m.id === "armored") {
    shoulderStep(releaseTime(p), walk, s, out);
    if (p.steps?.rush?.weight) driveStep(p.steps.rush, s, out);
    return;
  }
  if (m.id === "female" && s > 0) {
    const t = releaseTime(p);
    // Keep the foot airborne while it returns behind the standing leg.
    // The ankle is still travelling backward as the hip unwinds.
    const lift = smooth((t - 0.679) / 0.112) * (1 - smooth((t - 0.785) / 0.132));
    out.lift = 0.129 * lift;
    return;
  }
  if (m.id === "female" && s < 0) {
    const t = releaseTime(p);
    out.turn = supportingTurn(t) - 0.56 * kickTurn(m, p.contact, t);
    // Lighten the heel during the two turns. The ball joint keeps
    // the toes down as the ankle circles their point of support.
    out.pitch = 0.091 * smooth((t + 0.287) / 0.527) * (1 - smooth((t - 0.632) / 0.263));
    // In a bladed guard the support foot starts ahead. Gather it
    // under the hip before the kicking foot comes off the street.
    if (p.link !== undefined) {
      const plant = smooth((t + 0.913) / 0.239);
      const reset = smooth((t - 0.902) / 0.098);
      out.z = -0.136 * (plant - reset);
      out.lift = 0.174 * plant * (1 - plant) + 0.217 * reset * (1 - reset);
    }
    return;
  }
  const style = plants[m.id];
  if (!style) return;
  const { stride, lift, roll, drive } = step(releaseTime(p), sample);
  const plant = 1 - smooth((walk - 0.15) / 0.64);
  if (s < 0) {
    out.x = -style.width * stride * plant;
    out.z = style.advance * stride * plant;
    out.pitch = 0.34 * roll * plant;
    out.lift = style.height * lift * plant;
  } else {
    out.turn = style.turn * drive * plant;
    out.pitch = style.press * drive * plant;
  }
}
