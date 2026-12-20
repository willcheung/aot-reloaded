import { aerialCut } from "../game/strike-drive.mjs";
import { smooth } from "../shared.mjs";
import { armPose, joint, legs } from "./articulation.mjs";

const ramp = (t, a, b) => smooth((t - a) / (b - a));

// Let one sword clear the outer reel while the other winds over the
// ear. The lead knee braces against the line, heel tucked to the seat.
export function openDraw(m, d, w, sway, trail) {
  const { hips, spine, chest, neck, head } = m.bones;
  const lead = m.sides[d > 0 ? 1 : 0];
  const rear = m.sides[d > 0 ? 0 : 1];
  joint(hips, w, 0.52 + 0.16 * sway, 0.22 * d, -0.46 * d);
  joint(spine, w, -0.12, 0.13 * d, 0.19 * d);
  joint(chest, w, -0.16, 0.09 * d, 0.05 * d);
  joint(neck, w, -0.26, -0.25 * d, 0.12 * d);
  joint(head, w, -0.12, -0.28 * d, 0.12 * d);
  legs(lead, w, 1.59 + 0.23 * sway, 2.16, 0.46, 0.5);
  legs(rear, w, -0.53, 0.45 + 0.24 * trail, 0.34, 0.64);
  armPose(lead, w, 2.66 - 0.2 * sway, 0.69, 1.17 + 0.27 * trail, 0.42, -0.28, 0.62, -0.39);
  armPose(rear, w, -0.72 + 0.22 * trail, 1.58, 0.33, 0.69, 0.05, 0.68, 0.19);
}

// The form is latched at the click. Keep both hands clear of the
// contact solver around t=0. Give the legs a longer arc through the hit.
export function drawStrike(m, a, time, d, weight) {
  if (!a.form || a.form === "dive") return;
  if (a.form === "cross") {
    crossingDraw(m, time, d, weight * (a.wide ? 0.6 : 0.37), a.paired);
    // Let the knee trail the hip around the shoulder. Lead with the
    // blade, then bring the heel in under the belt as it clears the cut.
    if (aerialCut(a)) {
      const hinge = weight * (a.crowd || a.wide ? 1 : 0.58) * (1 - ramp(time, -0.048, 0.074));
      legs(m.sides[d > 0 ? 1 : 0], hinge, 0.28, 1.59, 0.47, 0.52);
    }
    return;
  }
  const gather = (1 - ramp(time, -0.084, -0.012)) * weight;
  const open = ramp(time, 0.013, 0.112) * (1 - ramp(time, 0.129, 0.28)) * weight;
  const { hips, spine, chest, head } = m.bones;
  const lead = m.sides[d > 0 ? 1 : 0];
  const rear = m.sides[d > 0 ? 0 : 1];
  const load = (a.form === "rake" ? 0.59 : 0.76) * gather;
  const out = 0.62 * open;
  const reach = weight * (1 - ramp(time, 0.015, 0.19));
  if (a.form === "rake") {
    // Compact turn into a low neck. Unfold from the belt and let the free
    // hand and trailing heel arc out in opposite directions on release.
    joint(hips, load, 1.13, 0.71 * d, -0.91 * d);
    joint(spine, load, 0.27, 0.23 * d, -0.26 * d);
    joint(chest, load, -0.21, 0.29 * d, 0.16 * d);
    joint(head, load, -0.53, -0.48 * d, 0.26 * d);
    legs(lead, 0.76 * reach, 1.56, 2.17, 0.32, 0.38);
    legs(rear, 0.62 * reach, 0.11, 1.6, 0.26, 0.66);
    armPose(lead, load, 2.42, 0.69, 0.91, 0.21, -0.08, 0.66, -0.21);
    armPose(rear, load, -0.65, 0.96, 0.41, 0.14, 0.16, 0.91, 0.21);
    joint(hips, out, 0.48, -0.36 * d, 0.83 * d);
    joint(chest, out, 0.1, -0.6 * d, 0.28 * d);
    legs(lead, out, -0.51, 0.28, 0.29, 0.58);
    legs(rear, out, 0.83, 1.83, 0.42, 0.38);
    armPose(lead, out, -0.69, 0.73, 0.31, -0.22, 0.08, 0.47);
    armPose(rear, out, 1.21, 1.47, 0.38, 0.18, -0.18, 1.08);
  } else if (a.form === "sweep") {
    // Bank into the outside of a knee, boots tucked clear of the shin.
    // Extend the far leg first, using the free sword as a counterweight.
    joint(hips, load, 0.51, 0.43 * d, -1.03 * d);
    joint(chest, load, 0.07, 0.41 * d, -0.14 * d);
    joint(head, load, -0.32, -0.38 * d, 0.46 * d);
    legs(lead, reach * 0.69, 1.17, 1.93, 0.48, 0.4);
    legs(rear, reach * 0.56, -0.34, 0.6, 0.21, 0.61);
    armPose(lead, load, 1.09, 1.5, 0.4, -0.18, -0.15, 1.19);
    armPose(rear, load, -0.9, 1.22, 0.26, 0.14, -0.17, 1.11);
    joint(hips, out, 0.23, -0.68 * d, -0.47 * d);
    joint(chest, out, -0.21, -0.43 * d, 0.34 * d);
    legs(lead, out, 0.69, 1.69, 0.34, 0.31);
    legs(rear, out, -0.63, 0.32, 0.39, 0.54);
    armPose(lead, out, 1.48, 0.74, 0.58, 0.49, 0.09, 0.37);
    armPose(rear, out, -0.43, 1.39, 0.27, -0.31, 0.16, 1.03);
  } else if (a.form === "rise") {
    // Start below a reaching wrist. Drive the elbow up and around it,
    // shoulder following, with the opposite knee punching up on exit.
    joint(hips, load, 0.82, 0.56 * d, 0.39 * d);
    joint(chest, load, -0.14, 0.49 * d, -0.42 * d);
    joint(head, load, -0.51, -0.32 * d, 0.13 * d);
    legs(lead, reach * 0.68, -0.54, 0.52, 0.28, 0.61);
    legs(rear, reach * 0.72, 1.03, 1.84, 0.42, 0.39);
    armPose(lead, load, -0.17, 1.03, 0.67, 0.11, 0.25, 0.91);
    armPose(rear, load, 1.69, 1.18, 0.57, -0.09, 0.04, 0.71);
    joint(hips, out, 0.37, -0.38 * d, -0.67 * d);
    joint(chest, out, -0.26, -0.57 * d, -0.21 * d);
    legs(rear, out, 1.32, 1.9, 0.35, 0.32);
    armPose(lead, out, 2.53, 0.87, 0.42, 0.29, -0.16, 0.81);
    armPose(rear, out, -0.79, 1.28, 0.22, 0.09, 0.18, 0.47);
  }
}

// The trailing hand waits a beat. As the near edge passes the shoulder,
// open the second elbow around it. Leave the grips to contact IK across
// the actual cut so neither blade is pulled off the skin.
function crossingDraw(m, time, d, weight, paired) {
  const draw = (1 - ramp(time, -0.082, -0.014)) * weight;
  const spread = ramp(time, 0.012, 0.096) * (1 - ramp(time, 0.101, 0.27)) * weight * 0.68;
  if (!(draw || spread)) return;
  const { hips, spine, chest, head } = m.bones;
  const lead = m.sides[d > 0 ? 1 : 0];
  const rear = m.sides[d > 0 ? 0 : 1];
  if (draw) {
    joint(hips, draw * 0.6, 0.71, 0.56 * d, -0.68 * d);
    joint(spine, draw, 0.17, 0.26 * d, -0.16 * d);
    joint(chest, draw, -0.29, 0.38 * d, 0.23 * d);
    joint(head, draw, -0.32, -0.47 * d, 0.22 * d);
    legs(lead, draw, 1.23, 2, 0.38, 0.39);
    legs(rear, draw, -0.61, 0.37, 0.21, 0.66);
    armPose(lead, draw, 2.48, 0.98, 0.59, 0.34, 0.16, 0.82, -0.23);
    armPose(rear, draw, paired ? 1.84 : -0.73, 1.28, 0.32, 0.06, -0.22, 1.12, 0.14);
  }
  if (spread) {
    joint(chest, spread, 0.14, -0.56 * d, -0.36 * d);
    joint(head, spread, -0.29, 0.42 * d, -0.13 * d);
    armPose(lead, spread, -0.65, 1.26, 0.24, -0.18, -0.11, 1.17, -0.16);
    armPose(rear, spread, 0.71, 1.42, 0.43, 0.39, -0.28, 0.77, 0.24);
    legs(lead, spread, -0.6, 0.41, 0.23, 0.7);
    legs(rear, spread, 1.04, 1.92, 0.42, 0.32);
  }
}

// Pitch forward over the cutting shoulder. The heel follows the blade,
// then both knees gather around the belt. Open one leg early to brake
// rotation, look up and throw the other sword wide for the next line.
export function shoulderFlip(m, t, d, w) {
  const { hips, spine, chest, neck, head } = m.bones;
  const tuck = ramp(t, 0.09, 0.39) * (1 - ramp(t, 0.48, 0.79));
  const open = ramp(t, 0.42, 0.72);
  const kick = ramp(t, 0.29, 0.59);
  const reach = ramp(t, 0.59, 0.89);
  const load = ramp(t, 0, 0.23);
  joint(
    hips,
    w,
    0.66 - 0.39 * tuck - 0.47 * open + 0.34 * reach,
    (0.35 * open - 0.34) * d,
    (0.61 - 0.8 * load) * d,
  );
  joint(spine, w, 0.06 + 0.14 * tuck - 0.27 * open, (0.57 * reach - 0.23) * d, -0.09 * d);
  joint(chest, w, 0.09 * tuck - 0.19 * open, (0.48 * reach - 0.26) * d, -0.18 * d);
  joint(neck, w, 0.43 * tuck - 0.31 * open, 0.28 * d * open, 0.16 * d);
  joint(head, w, 0.24 * tuck - 0.28 * open, (0.43 * open - 0.12) * d, 0.12 * d);
  for (const b of m.sides) {
    if (b.s === d) {
      legs(b, w, -0.63 + 2.36 * tuck + 1.66 * reach, 0.34 + 1.85 * tuck + 1.23 * reach, 0.33, 0.59);
      armPose(
        b,
        w,
        -0.79 + 1.42 * tuck + 2.56 * open,
        1.26 - 0.86 * tuck,
        0.36 + 0.51 * tuck,
        -0.19 + 0.51 * open,
        -0.12,
        1.19 - 0.43 * open,
        -0.21,
      );
    } else {
      legs(b, w, 0.79 + 0.96 * tuck - 1.57 * kick, 1.67 + 0.55 * tuck - 1.4 * kick, 0.29, 0.49);
      armPose(
        b,
        w,
        1.27 - 1.04 * load - 1.06 * open,
        1.41 - 0.98 * tuck,
        0.43 + 0.55 * tuck,
        0.24 - 0.43 * open,
        -0.16,
        1.27,
        0.17,
      );
    }
  }
}

// High crossing exit. Fold about the belt, turn the head to spot the landing
// and open the legs in sequence to take angular speed out of the roll.
export function splitRoll(m, t, d, w) {
  const { hips, spine, chest, neck, head } = m.bones;
  const gather = ramp(t, 0.06, 0.31) * (1 - ramp(t, 0.42, 0.65));
  const reach = ramp(t, 0.33, 0.61) * (1 - ramp(t, 0.69, 1.03));
  const spot = ramp(t, 0.28, 0.63);
  const trail = ramp(t, 0.51, 0.85);
  const sweep = ramp(t, 0.15, 0.51);
  joint(hips, w, 0.83 + 0.36 * gather - 0.54 * reach, d * (0.33 * spot - 0.41), d * (0.58 - 0.75 * trail));
  joint(spine, w, 0.06 + 0.29 * gather - 0.24 * reach, d * (0.56 * spot - 0.34), -0.13 * d);
  joint(chest, w, 0.16 * gather - 0.24 * reach, d * (0.72 * sweep - 0.32), -0.21 * d);
  joint(neck, w, -0.3 + 0.21 * gather, 0.26 * d * spot, 0.19 * d);
  joint(head, w, -0.22 - 0.19 * trail, d * (0.44 * spot - 0.2), 0.21 * d * reach);
  for (const b of m.sides) {
    if (b.s === d) {
      legs(
        b,
        w,
        -0.47 + 1.52 * gather + 1.7 * reach,
        0.42 + 1.39 * gather - 0.24 * reach,
        0.24 + 0.38 * reach,
        0.56,
      );
      armPose(
        b,
        w,
        -0.58 + 2.81 * sweep - 1.98 * trail,
        1.21 - 0.78 * gather,
        0.32 + 0.56 * gather,
        -0.12,
        -0.1,
        1.07,
        -0.15,
      );
    } else {
      legs(b, w, 0.88 - 1.53 * spot, 1.67 + 0.38 * gather - 1.4 * spot, 0.32, 0.44 + 0.21 * spot);
      armPose(
        b,
        w,
        0.68 - 1.61 * sweep,
        1.31 - 0.96 * gather,
        0.49 + 0.41 * gather - 0.29 * reach,
        0.24,
        -0.19,
        1.3,
        0.17,
      );
    }
  }
}
