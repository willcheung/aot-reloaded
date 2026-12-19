import { Quaternion } from "three";
import { fingerShapes, foldedDigits, pointsWithIndex } from "./digits.mjs";
import { gripDigits } from "./ivory.mjs";
import { V, clamp, smooth } from "../shared.mjs";
import { curlFingers, throwingDigits } from "./boulder.mjs";
import { frontTips } from "../characters/claw-shape.mjs";

function pressure(body, arm) {
  return (body.age - Math.min(arm.palm.stamp, arm.wrist.stamp)) / body.tempo;
}

// The visual hand has three extra segments on each digit. Capture only
// the state they need when a temporary fall leaves the physics solver.
export function gripAtRest(body) {
  return {
    t: body.age / body.tempo,
    lead: body.response.lead,
    arms: body.arms.map((arm) => ({ extend: arm.extend, pressure: pressure(body, arm) })),
  };
}

// Adjacent digits open at slightly different times. Knuckles lead, then
// the fingertips release, flex against contact and come to rest.
export function hands(model, fall, rise) {
  const t = fall ? fall.age / fall.tempo : (rise?.grip?.t ?? 0);
  const u = rise ? rise.age / rise.duration : 0;
  if (model.relic) {
    // War's construct contracts into the hand as the grip releases.
    // Wait for the supporting arm to leave the ground before it returns.
    const size = fall ? 1 - smooth(t / 0.18) : rise ? smooth((u - 0.76) / 0.23) : 1;
    model.relic.visible = size > 0;
    model.relic.scale.setScalar(size);
  }
  if (!model.sides[0].fingers.length) return;
  const lead = fall?.response.lead ?? rise?.grip?.lead;
  if (fall?.grasp) {
    const { wind, smash, show } = fall.grasp;
    curlFingers(model.sides[1], wind, smash, show);
  }
  for (const [i, side] of model.sides.entries()) {
    const a = fall?.arms[i] ?? rise?.grip?.arms[i];
    const sign = side.s;
    const load = fall ? pressure(fall, a) : (a?.pressure ?? -1);
    for (const [j, d] of side.fingers.entries()) {
      const { knuckle, tip, thumb, tight } = d;
      const lag = j * 0.024 + (sign === lead ? 0 : 0.083);
      if (d.links) {
        // Beast can be interrupted with the hand closed. Unwind all
        // three joints from the actual last pose of the throw.
        const release = fall?.grasp ? smooth((t - 0.015 - lag * 0.32) / 0.19) : 1;
        for (const [n, bone] of d.links.entries())
          bone.quaternion.slerp(throwingDigits[j].joints[n].open, release);
        if (thumb || !a) continue;
      }
      if (!a) {
        knuckle.quaternion.identity();
        d.middle?.quaternion.identity();
        if (tip) tip.quaternion.identity();
        continue;
      }
      // Fingers lead the catching palm. Splay the raised counterweight
      // early and curl the fingertips as the planted hand takes weight.
      const reach = smooth((t - 0.045 - lag) / 0.26);
      const brace = (a.spread ?? 0) * smooth((t - 0.041 - lag * 1.22) / 0.23);
      const recover = rise ? 1 - smooth((u - 0.45 - lag * 0.4) / 0.25) : 1;
      const fold = smooth((load - lag * 0.3) / 0.138) * (1 - smooth((load - 0.14) / 0.36)) * recover;
      const rest = smooth((t - 1.23 - lag) / 0.62);
      let open = (reach * (a.extend * 0.78 + 0.16) * (1 - rest) + 0.22 * rest) * recover;
      open += (1 - open) * brace * (1 - rest);
      // Spread the fingers of the hand that takes the load on the way up.
      if (rise && sign === rise.handSide)
        open += (1 - open) * smooth((u - 0.013 - lag * 0.24) / 0.195) * recover;
      if (d.release) {
        // Clear the thumb before the index finger can open into it.
        // Close in the reverse order as the construct returns.
        const drop = thumb ? smooth(t / 0.17) : smooth((t - 0.073 - lag * 0.45) / 0.25);
        const closing = rise ? 1 - smooth((u - (thumb ? 0.78 : 0.54)) / (thumb ? 0.18 : 0.26)) : 1;
        const amount = thumb ? 0.85 + 0.15 * open : 0.63 + 0.36 * open - 0.105 * fold;
        const uncurl = drop * closing * amount;
        knuckle.quaternion.identity().slerp(d.release[0].open, uncurl);
        d.middle.quaternion.identity().slerp(d.release[1].open, uncurl);
        tip.quaternion.identity().slerp(d.release[2].open, uncurl);
        continue;
      }
      const spread = (j - 1.5) * (0.098 + 0.068 * brace);
      if (d.links) {
        knuckle.rotateX(spread * open);
        knuckle.rotateZ(0.22 * open - 0.12 * fold);
        tip.rotateZ(0.29 * open - 0.3 * fold - 0.12 * rest * recover);
      } else if (thumb) {
        knuckle.rotation.set(
          -0.26 * open,
          sign * (-0.15 * open + 0.12 * fold),
          sign * (0.24 * open - 0.17 * fold),
        );
      } else {
        knuckle.rotation.set(spread * open, 0, sign * ((tight ? 0.59 : 0.22) * open - fold * 0.12));
        tip.rotation.set(0, 0, sign * ((tight ? 0.76 : 0.29) * open - 0.3 * fold - 0.12 * rest * recover));
      }
    }
  }
}

// Sample the throwing hand in the relaxed pose reached after the
// stone leaves it. Use the same three phalanges as the grip solver.
const released = throwingDigits.map(({ base, joints, length, width }) => {
  const p = base.clone(),
    q = new Quaternion();
  for (let i = 0; i < 3; i++) {
    q.multiply(joints[i].open);
    const len = (joints[i + 1]?.offset ?? length - width * 0.5) - joints[i].offset;
    p.add(new V(0, -len, 0).applyQuaternion(q));
  }
  return { p, width };
});
// Sweep the knuckles, thumb and edge of the palm in palm units.
export function palmProbes({ id, profile }, height, s, tilt, press) {
  const beast = id === "beast";
  if (beast && s > 0) {
    for (let j = 0; j < 4; j++) {
      const { p, width } = released[j];
      press(p.x, p.y, p.z, height - width * 0.43);
    }
  } else {
    const open = beast || id === "war" || profile.normal;
    const curled = !open || profile.gait === "Pout" || (profile.gait === "Waddle" && s < 0);
    const shapes = fingerShapes(profile, id, s, curled);
    for (let j = 0; j < 4; j++) {
      const d = shapes[j];
      const q = d.points[d === foldedDigits[j] ? 4 : 8];
      press(s * (q[0] + (beast ? 0.32 : 0.14)), -q[1], q[2], height - d.width * 0.8);
      press(s * 0.55, -1.8, q[2] * 0.96, height - 0.23);
    }
    if (curled) {
      press(-s * 0.88, -1.41, 0.69, height - 0.24);
      press(-s * 0.92, -1.51, 0.26, height - 0.26);
    } else if (pointsWithIndex(profile, s)) {
      press(-s * 0.59, -1.67, 2.15, height - 0.12);
    } else if (beast) {
      press(-s * 0.98, -1.78, 1.74, height - 0.29);
      press(-s * 1.09, -2.52, 1.93, height - 0.16);
    } else press(-s * 0.84, -1.63, 1.17, height - 0.24);
  }
  press(s * 0.47, -1.42, tilt > 0 ? -0.77 : 0.77, height - 0.27);
}

// Only the display skeleton has individual finger joints. Keep the
// pressure on each pad without opening the elbow or moving the wrist.
const frame = new Quaternion(),
  turn = new Quaternion(),
  horizontal = new V();
const vertical = new V(0, 1, 0),
  anchor = new V(),
  middle = new V(),
  tip = new V();
export function settleFingers(model, side, weight, plane) {
  if (!weight) return;
  const { hand, s, fingers, claws } = side;
  const size = model.scale * model.profile.hand * model.root.scale.y;
  hand.getWorldQuaternion(frame).invert();
  const up = plane?.up ?? vertical,
    offset = plane?.offset ?? 0;
  if (anchor.setFromMatrixPosition(hand.matrixWorld).dot(up) - offset > 6 * size) return;
  hand.updateWorldMatrix(false, true);
  const long = model.id === "beast";
  for (const [i, d] of (claws ?? fingers).entries()) {
    const knuckle = claws ? d : d.knuckle;
    const end = claws ? hand : d.pad || d.tip || d.knuckle;
    let width = d.width ?? 0.26;
    if (claws) {
      const [x, z] = frontTips[i];
      tip.set(s * x, -110, z);
      width = 0;
    } else if (d.links) {
      const { length, joints, width: r } = throwingDigits[i];
      width = r;
      tip.set(0, joints[2].offset - length + 0.36 * r, 0);
    } else if (d.points || d.release) {
      const a = d.release ? d.release[2].point : d.points[6];
      const b = (d.release ? gripDigits[i] : d.points).at(-1);
      tip.set(s * (b[0] - a[0]), a[1] - b[1], b[2] - a[2]).multiplyScalar(0.87);
    } else if (long) tip.set(-s * 0.85, -1.76, 1.26);
    else if (pointsWithIndex(model.profile, s)) tip.set(-s * 0.43, -1.17, 1.61 - 3 / model.profile.hand);
    else continue;
    anchor.setFromMatrixPosition(knuckle.matrixWorld);
    tip
      .multiplyScalar(model.scale * (claws ? 1 : model.profile.hand))
      .applyMatrix4(end.matrixWorld)
      .sub(anchor);
    const length = tip.length();
    if (length < 1e-6) continue;
    const height = anchor.dot(up) - offset;
    const drop = size * width * 0.73 - height;
    let arc = Math.asin(clamp(drop / length, -1, 1)) - Math.asin(clamp(tip.dot(up) / length, -1, 1));
    // On the long hand the middle joint can land first as the palm
    // rolls on its edge. Stop the curl there even if the tip is free.
    if (long && d.points) {
      middle.setFromMatrixPosition(d.tip.matrixWorld).sub(anchor);
      const span = middle.length();
      const stop =
        Math.asin(clamp((size * width - height) / span, -1, 1)) -
        Math.asin(clamp(middle.dot(up) / span, -1, 1));
      arc = Math.max(arc, stop);
    }
    // Let the long, limp fingers drape back after the impact.
    if (arc < 0) {
      const relax = long && !d.thumb ? smooth((size * 3.15 - height) / (size * 1.55)) : 0;
      arc *= 0.955 * relax;
    }
    horizontal.crossVectors(tip, up).applyQuaternion(frame);
    const free = smooth(horizontal.length() / length / 0.45);
    const angle = clamp(arc, -0.45, d.thumb ? 1.15 : 0.67) * weight * free;
    if (Math.abs(angle) < 1e-5) continue;
    turn.setFromAxisAngle(horizontal.normalize(), angle);
    knuckle.quaternion.premultiply(turn);
  }
}
