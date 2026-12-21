import * as T from "three";
import { V } from "../shared.mjs";
import { cast } from "../characters/blueprints.mjs";
import { streetTitan } from "../characters/swarm-cast.mjs";
import { throwingDigits } from "./boulder.mjs";
import { openingGrip } from "./ivory.mjs";
import { fingerShapes } from "./digits.mjs";
import { restAxes, toePivot } from "./anatomy.mjs";
// Keep contact targets, collision volumes and painted landmarks in
// atlas space. Only the bound surface uses the lower anatomical pivots.
export function figureRig(id, slot = 0) {
  const p = cast[id];
  if (!p.legPivots) return rig(id, slot, true);
  return rig(id, slot, true, {
    ...p,
    legAtlas: p.joints.slice(9),
    joints: [...p.joints.slice(0, 9), ...p.legPivots],
  });
}

export function rig(id, slot = 0, detail = false, profile = cast[id]) {
  const p = profile.normal ? streetTitan(id, slot) : profile,
    { top, bottom, head: H } = p;
  const [chin, neck, shoulder, rib, waist, hip, seat, elbow, wrist, knee, ankle] = p.joints;
  const [U, A, E, L, F, Q, D, G] = p.arm,
    [J, K, Y, M, C, X, Z, O] = p.leg;
  const scale = 1.8 / (bottom - top);
  let root = new T.Group(),
    bones = [],
    table = {},
    sides = [],
    ids = new Map();
  const point = (x, y, z = 0) => new V(x * scale, (bottom - y) * scale, z * scale);
  function joint(name, parent, x, y, z = 0) {
    let b = new T.Bone();
    b.name = name;
    b.userData.ref = point(x, y, z);
    b.position.copy(b.userData.ref);
    if (parent) {
      b.position.sub(parent.userData.ref);
      parent.add(b);
    }
    b.userData.rest = b.position.clone();
    table[name] = b;
    ids.set(b, bones.length);
    bones.push(b);
    return b;
  }
  const hips = joint("hips", null, 0, hip);
  const spine = joint("spine", hips, 0, waist),
    chest = joint("chest", spine, 0, rib);
  const throat = joint("neck", chest, 0, neck, 0),
    head = joint("head", throat, 0, chin - H * 0.37, H * 0.08);
  if (detail && id === "rider") {
    for (const bone of [
      joint("fringe", head, 9, 32, 59),
      joint("bobLeft", head, -50, 69, 19),
      joint("bobRight", head, 50, 69, 19),
      joint("napeLocks", head, 0, 70, -57),
    ])
      bone.userData.cosmetic = true;
  }
  if (id === "jaw") joint("mandible", head, 0, 201, 14);
  if (p.normal) {
    joint("mandible", head, 0, chin * 0.59, H * 0.23);
    if (p.belly > 34) joint("belly", spine, 0, waist, p.belly);
    if (p.gait === "Sway") joint("locks", head, 0, chin * 0.73, -H * 0.54);
  }
  for (let s of [-1, 1]) {
    let arm = joint("arm" + s, chest, s * U, shoulder);
    let fore = joint("fore" + s, arm, s * E, elbow, 0);
    let hand = joint("hand" + s, fore, s * D, wrist, 3);
    let thigh = joint("thigh" + s, hips, s * J, hip);
    let shin = joint("shin" + s, thigh, s * Y, knee, 5);
    let foot = joint("foot" + s, shin, s * Z, ankle, 0);
    const toes =
      id === "jaw" ? joint("toes" + s, foot, s * Z, ankle + toePivot.drop, toePivot.forward) : null;
    // Only the render skeleton needs knuckles. The contact solver uses
    // the palm for support so a finger cannot suspend the whole body.
    const fingers = [];
    if (detail && id !== "rider" && id !== "jaw") {
      const h = p.hand;
      const tight = p.normal
        ? p.gait === "Pout" || (p.gait === "Waddle" && s < 0)
        : id !== "beast" && !(id === "war" && s < 0);
      const shapes = fingerShapes(p, id, s, tight);
      for (let j = 0; j <= 4; j++) {
        if (id === "beast" && s === 1) {
          const { base, joints, thumb } = throwingDigits[j];
          let parent = hand;
          const links = joints.map(({ offset }, i) => {
            const name = ["knuckle", "middle", "finger"][i] + s + "." + j;
            parent = joint(name, parent, D + h * base.x, wrist + h * (offset - base.y), 3 + h * base.z);
            return parent;
          });
          fingers.push({ knuckle: links[0], tip: links[2], tight, thumb, links });
          continue;
        }
        const thumb = j === 4;
        if (id === "war" && s === 1) {
          const link = (name, parent, [x, y, z]) =>
            joint(name + s + "." + j, parent, D + h * x, wrist + h * y, 3 + h * z);
          const release = openingGrip[j];
          const knuckle = link("knuckle", hand, release[0].point);
          const middle = link("middle", knuckle, release[1].point);
          const tip = link("finger", middle, release[2].point);
          fingers.push({ knuckle, middle, tip, tight, thumb, release });
          continue;
        }
        if (!thumb) {
          const { points, extend, width } = shapes[j];
          const link = (name, parent, [x, y, z]) =>
            joint(name + s + "." + j, parent, s * (D + h * x), wrist + h * y, 3 + h * z);
          const knuckle = link("knuckle", hand, points[2]);
          const tip = link("finger", knuckle, points[4]);
          const pad = link("pad", tip, points[6]);
          fingers.push({ knuckle, tip, pad, extend, tight, thumb, points, width });
          continue;
        }
        const knuckle = joint(
          "knuckle" + s + "." + j,
          hand,
          s * (D - h * 0.16),
          wrist + h * 0.52,
          6 + h * 0.54,
        );
        fingers.push({ knuckle, tip: null, tight, thumb });
      }
    }
    sides.push({
      s,
      arm,
      fore,
      hand,
      thigh,
      shin,
      foot,
      toes,
      fingers,
      humerus: restAxes(fore),
      radius: restAxes(hand),
      femur: restAxes(shin),
      tibia: restAxes(foot),
    });
  }

  // Mesh builders can add render-only hinges before binding the skin.
  return {
    id,
    profile: p,
    root,
    bones: table,
    sides,
    ids,
    scale,
    list: bones,
    addDetail: detail ? joint : undefined,
  };
}
