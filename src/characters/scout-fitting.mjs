import { bootHinges } from "./scout-boot.mjs";
import { smooth } from "../shared.mjs";
import { gloveHinges } from "./scout-glove.mjs";

// The translucent time-trial ghost and the live scout share one mesh.
// Install all cosmetic joints in exactly this order before either binds.
export function scoutFitting(m) {
  if (!m.addDetail || m.sides[0].glove) return;
  gloveHinges(m);
  bootHinges(m);
  const { bobLeft, bobRight, napeLocks, hips, spine, chest } = m.bones;
  const { head } = m.bones;
  m.addDetail("chin", head, 0, 104, 8).userData.cosmetic = true;
  const [, , shoulder, rib, waist] = m.profile.joints;
  m.addDetail("lumbar", hips, 0, waist).userData.cosmetic = true;
  m.addDetail("thoracic", spine, 0, rib).userData.cosmetic = true;
  for (const s of [-1, 1]) {
    m.addDetail(s < 0 ? "browLeft" : "browRight", head, 32 * s, 82, 41).userData.cosmetic = true;
    m.addDetail("malar" + s, head, 26 * s, 109, 47).userData.cosmetic = true;
    m.addDetail("scapula" + s, chest, s * m.profile.arm[0], shoulder).userData.cosmetic = true;
    const bob = s < 0 ? bobLeft : bobRight;
    for (const [name, parent, x, y, z] of [
      ["temple", bob, 48, 94, 41],
      ["cheek", bob, 63, 103, 18],
      ["ear", bob, 59, 112, -23],
      ["nape", napeLocks, 27, 104, -58],
    ]) {
      const bone = m.addDetail(name + s, parent, x * s, y, z);
      bone.userData.cosmetic = true;
    }
  }
}

// Quadratic weights reserve some of the twist for a half-angle
// mid-joint. This keeps the sides of the jacket round in a deep curl.
// Under the collar, slide each shoulder panel with its own sleeve.
export function coatWeights(bones, profile, bind, x, y, c) {
  const [a, b, t] = bind;
  const [, , shoulder, rib] = profile.joints;
  if (b === bones.spine || b === bones.hips) {
    const middle = b === bones.spine ? bones.thoracic : bones.lumbar;
    const share = 2 * t * (1 - t);
    return [a, b, (t * t) / (1 - share), middle, share];
  }
  if (y > rib || y < shoulder - 62) return bind;
  const side = Math.abs(x) / profile.body[0];
  const fromCollar = smooth((y - shoulder + 62) / 48);
  const toRib = 1 - smooth((y - shoulder + 12) / (rib - shoulder - 28));
  const cap = bones[x < 0 ? "scapula-1" : "scapula1"];
  const back = 0.5 - 0.5 * c;
  const panel = 0.84 * smooth((side - 0.44 + 0.16 * back) / 0.64);
  return [a, b, t, cap, panel * fromCollar * toRib];
}
