import { ballHeight, ballRatio, toeReach } from "./foot-shape.mjs";

// Render hinges live in atlas space beside their parent. They are not
// collision anchors and never participate in stride or ragdoll constraints.
export function titanHinges({ id, bones, sides, profile, addDetail }) {
  const jaw = id === "jaw";
  if (!addDetail || id === "rider") return;
  function hinge(name, parent, x, y, z) {
    const bone = addDetail(name, parent, x, y, z);
    bone.userData.cosmetic = true;
    return bone;
  }
  if (!jaw) {
    const { top, bottom, leg } = profile;
    const z = toeReach(bottom - top, leg[7], id === "beast") * ballRatio;
    for (const side of sides) {
      const { foot, s } = side;
      side.ball = hinge("ball" + s, foot, s * leg[6], bottom - ballHeight * leg[7], z);
    }
  }
  for (const side of sides) {
    side.deltoid = hinge("deltoid" + side.s, bones.chest, side.s * profile.arm[0], profile.joints[2], 0);
  }
  if (profile.normal) {
    const h = profile.head;
    const height = profile.joints[0];
    for (const s of [-1, 1]) {
      hinge(s < 0 ? "browLeft" : "browRight", bones.head, s * 0.73 * h, height * 0.407, 0.93 * h);
    }
    if (profile.gait === "Bank") hinge("tongue", bones.mandible, 0.26 * h, 0.794 * height, 1.095 * h);
    if (profile.gait !== "Drift") {
      const crown = height * 0.26;
      hinge("hairLeft", bones.head, -0.97 * h, crown, 0.081 * h);
      hinge("hairRight", bones.head, 0.97 * h, crown, 0.081 * h);
      hinge("hairBack", bones.head, 0, crown, -0.95 * h);
      hinge("hairFront", bones.head, 0, crown * 0.68, 0.952 * h);
    }
    return;
  }
  const { arm, joints } = profile;
  const center = 0.56;
  for (const side of sides) {
    const x = arm[0] + center * (arm[2] - arm[0]);
    const y = joints[2] + center * (joints[7] - joints[2]);
    const s = side.s;
    side.brachium = hinge("brachium" + s, side.arm, s * x, y, 0);
    side.olecranon = hinge("olecranon" + s, side.arm, s * arm[2], joints[7], 0);
  }
  // War Hammer's fluted shell is rigid. Jaw already has a mandible
  // on the simulation rig for the pounce and bite.
  if (!jaw && id !== "war") {
    const { top, head: h } = profile;
    const height = profile.joints[0] - top;
    const projection = id === "beast" ? 0.52 : 0;
    const [, , shoulder, rib, , hip, , , , knee] = joints;
    for (const side of sides) {
      const { s, thigh } = side;
      const x = profile.body[0] * 0.48 * s;
      const y = shoulder + (rib - shoulder) * 0.39;
      side.patella = hinge("patella" + s, thigh, s * profile.leg[2], knee, 5);
      side.hipFold = hinge("hipFold" + s, bones.hips, s * profile.leg[0], hip, 0);
      side.radialis = hinge("radialis" + s, side.arm, s * arm[2], joints[7], 0);
      side.upperTwist = hinge("upperTwist" + s, bones.chest, s * arm[0], shoulder, 0);
      side.pectoral = hinge("pectoral" + s, bones.chest, x, y, 0);
      side.scapula = hinge("scapula" + s, bones.chest, x, y, 0);
      if (id !== "beast") {
        // The posterior muscle belly spans both joints. Its ends
        // taper into the ordinary thigh weights before the tendons.
        side.hamstring = hinge(
          "hamstring" + s,
          thigh,
          s * (profile.leg[0] + profile.leg[2]) * 0.5,
          (hip + knee) * 0.5,
          -0.46 * profile.leg[1],
        );
      }
      side.quad = hinge(
        "quad" + s,
        thigh,
        s * (profile.leg[0] + profile.leg[2]) * 0.5,
        (hip + knee) * 0.5,
        0,
      );
    }
    const jawFlex = hinge("jawFlex", bones.head, 0, top + height * 0.61, h * (0.24 + projection));
    const y = top + height * (id === "colossal" ? 0.44 : 0.48);
    for (const s of [-1, 1]) {
      hinge(s < 0 ? "browLeft" : "browRight", bones.head, s * h * 0.73, y, h * (0.84 + projection));
    }
    if (id === "beast") {
      hinge("beard", jawFlex, 0, 92, 62);
      for (const s of [-1, 1]) hinge("mantle" + s, bones.chest, 97 * s, 108, 0);
    }
  }
  if (!jaw && id !== "female" && id !== "attack") return;
  const temple = jaw ? 82 : 59;
  const brow = jaw ? 152 : 93;
  hinge("hairLeft", bones.head, -temple, brow, 14);
  hinge("hairRight", bones.head, temple, brow, 14);
  hinge("hairBack", bones.head, 0, brow, jaw ? -101 : -67);
  if (!jaw) {
    hinge("hairFront", bones.head, 7, 77, 75);
    // The shorter sections turn with the skull. The lower layer and
    // finer flyaways can curl back from these four moving pivots.
    const low = id === "female" ? 106 : 129;
    hinge("endsLeft", bones.hairLeft, -68, low, 11);
    hinge("endsRight", bones.hairRight, 68, low, 11);
    hinge("endsBack", bones.hairBack, 0, low, -71);
    hinge("endsFront", bones.hairFront, 2, 84, 74);
    return;
  }
  hinge("crest", bones.head, 0, 66, 61);
  hinge("ruff", bones.mandible, 0, 242, 64);
  const wrist = profile.joints[8];
  for (const side of sides) {
    const { s, hand } = side;
    const x = s * profile.arm[6];
    side.claws = [];
    for (let j = -2; j <= 2; j++) {
      // Finger root centers match the palm in talons.js.
      side.claws.push(hinge("claw" + s + "." + j, hand, x + s * 19 * j, wrist + 65, j === -2 ? 15 : 36));
    }
  }
}
