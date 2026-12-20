import { smooth } from "../shared.mjs";

const bell = (x, w) => Math.exp(-((x / w) ** 2));

// The third skin weight controls the exposed muscle or the bony outside
// of the elbow. Keep it away from the crease on the inside of the joint.
export function armSkin(attach, side, v, fromElbow, front, lateral = 0) {
  if (!side.brachium) return attach;
  const distance = Math.abs(fromElbow);
  if (distance < 1.35) {
    attach[3] = side.olecranon;
    attach[4] = 0.784 * smooth(1 - distance / 1.35) * smooth((0.93 - front) / 0.89);
  } else if (v > 0.19 && v < 0.83) {
    attach[3] = side.brachium;
    const taper = smooth((distance - 1.35) / 0.53) * smooth((v - 0.19) / 0.15);
    attach[4] = 0.917 * taper * bell(v - 0.569, 0.207) * smooth((front + 0.59) / 1.17);
  }
  if (side.radialis && lateral > 0 && distance < 1.83) {
    const ridge = bell(front - 0.284 - 0.213 * fromElbow, 0.46) * smooth(lateral * 1.53);
    attach[5] = side.radialis;
    attach[6] = 0.73 * ridge * smooth(1 - distance / 1.83);
  }
  return attach;
}

// v runs from shoulder to elbow, f from elbow to wrist. The lateral
// deltoid inserts over the upper arm. Two longer ridges continue down
// opposite sides of the elbow and taper into the wrist tendons.
export function armProfile(id, shoulder, elbow, wrist) {
  const out = {};
  const plated = id === "armored";
  const strength = id === "beast" ? 0.43 : id === "jaw" ? 0.67 : 1;
  return (y, side, front, across) => {
    const v = (y - shoulder) / (elbow - shoulder);
    const f = (y - elbow) / (wrist - elbow);
    const finish = 1 - smooth((f - 0.71) / 0.23);
    const outer = smooth((side + 0.23) / 0.84);
    const a = v - 0.176 - 0.181 * side - 0.067 * front;
    const cap = bell(v + 0.038, 0.282) * (0.55 + 0.45 * outer);
    const insertion = bell(a, 0.068) * outer;
    const rear = bell(v - 0.502, 0.298) * bell(front + 0.658, 0.38);
    const line = front - 0.329 + 0.662 * (v - 0.574);
    const hollow = bell(v - 0.631, 0.284) * bell(line, 0.168) * outer;
    const radius = bell(f - 0.31, 0.306) * bell(front - 0.37 + f * 0.691, 0.367) * outer;
    const ulna = bell(f - 0.375, 0.41) * bell(front + 0.484 + f * 0.36, 0.14) * outer;
    out.shape =
      1 +
      strength *
        finish *
        (0.102 * cap - 0.07 * insertion + 0.093 * rear - 0.063 * hollow + 0.085 * radius - 0.046 * ulna);
    out.shade =
      1 +
      strength *
        finish *
        (0.056 * cap - 0.25 * insertion + 0.034 * rear - 0.214 * hollow + 0.074 * radius - 0.203 * ulna);

    // The reference pose in the painted atlas has the elbow farther
    // inboard than its rig pivot. Remap toward the actual muscle belly
    // instead of stretching the last pixel of a pale edge round the arm.
    const shaft = smooth((v - 0.002) / 0.305) * finish;
    out.uv = 0;
    out.shear = 0;
    if (id === "female") out.uv = -shaft * (0.324 + 0.227 * across);
    else if (id === "attack" || id === "war") out.uv = -shaft * (0.207 + 0.109 * across);
    else if (plated) {
      out.uv = -shaft * (0.142 + 0.084 * across);
      plates(out, v, f, side, front);
    }
    if (id === "attack" || id === "female" || id === "colossal" || id === "beast") {
      // An oblique extensor ridge runs down from the upper arm, over
      // the elbow and out toward the thumb. The fold on the inner arm
      // stays recessed, avoiding a straight crease around the hinge.
      const bridge = bell(f - 0.017, 0.167) * finish;
      const tendon = bell(front - 0.31 - 0.73 * f, 0.507) * outer;
      const crease = bell(f + 0.028 + 0.047 * side, 0.042) * smooth(front);
      out.shape += bridge * (0.032 + 0.116 * tendon + 0.021 * outer) - 0.021 * crease;
      out.shade *= 1 + 0.084 * tendon * bridge - 0.076 * crease;
      out.shear += bridge * (0.14 * side - 0.069 * front);
      out.uv -= bridge * 0.078 * across;
    }
    return out;
  };
}

// Stagger the shoulder plates round the cap and cut a soft recess
// beneath the forearm guard. The dark edges move with the ridges.
function plates(out, v, f, side, front) {
  if (v < 0.74) {
    const top = smooth((v + 0.398) / 0.188);
    const angle = Math.atan2(front, side) + 0.913 * v;
    const split = Math.abs(Math.sin((angle - 0.29) * 3));
    const edge = smooth((0.693 - split) / 0.527);
    const skirt = v - 0.072 - 0.194 * side + 0.063 * front - 0.183 * split;
    const shell = top * smooth((0.072 - skirt) / 0.098) * smooth((side + 0.728) / 0.72);
    const tip = bell(skirt + 0.061, 0.089) * shell;
    const shade = bell(skirt - 0.033, 0.048) * smooth((side + 0.554) / 0.77);
    const ridge = shell * bell(split - 0.684, 0.188);
    out.shape += shell * (0.127 + 0.037 * split - 0.146 * edge) + 0.031 * ridge + 0.108 * tip;
    out.shade *= 1 - shell * edge * 0.654 + 0.158 * ridge + 0.121 * tip - 0.347 * shade;
    out.uv += shell * (0.058 * front - 0.299 * side - 0.094);
    out.shear = shell * (0.327 * front - 0.295);
  }

  const line = f - 0.251 - 0.235 * front + 0.124 * side;
  const guard = smooth((line + 0.046) / 0.182) * smooth((0.846 - f) / 0.232);
  const recess = bell(line + 0.121, 0.149) * smooth((f + 0.11) / 0.22);
  out.shape += 0.103 * guard - 0.064 * recess;
  out.shade *= 1 - 0.356 * bell(line + 0.089, 0.052) + 0.076 * guard;
}
