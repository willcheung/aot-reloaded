import { smooth } from "../shared.mjs";
import { curlFingers, throwingDigits } from "./boulder.mjs";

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
      const reach = smooth((t - 0.045 - lag) / 0.26);
      const recover = rise ? 1 - smooth((u - 0.45 - lag * 0.4) / 0.25) : 1;
      const fold = smooth((load - lag * 0.3) / 0.138) * (1 - smooth((load - 0.14) / 0.36)) * recover;
      const rest = smooth((t - 1.23 - lag) / 0.62);
      let open = (reach * (a.extend * 0.78 + 0.16) * (1 - rest) + 0.22 * rest) * recover;
      // Spread the fingers of the hand that takes the load on the way up.
      if (rise && sign === rise.side) open += (1 - open) * smooth((u - 0.035 - lag * 0.29) / 0.28) * recover;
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
      const spread = (j - 1.5) * 0.098;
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
