import { V, decay, smooth } from "../shared.mjs";
import { sideOf } from "./zones.mjs";

// The free camera follows the original line during a guided pass.
// After it breaks, keep the injured area in frame while the scout
// clears the body. Release on a new movement or aiming input so it
// cannot steer the next approach.
export function followCut(g, pass) {
  const { p, e } = g;
  const aerial = !pass.zone && pass.follow?.roll;
  if (!p.guided || !e.hp || e.fall || !(pass.zone >= 3 || aerial) || g.swarm) return;
  p.cutLook = { target: e, zone: pass.zone, age: 0, point: pass.contact.clone(), open: 0 };
}
const next = new V();

export function readCut(g, input, dt) {
  const { p, e } = g,
    shot = p.cutLook;
  if (!shot) return null;
  shot.age += dt;
  if (
    !p.free ||
    !p.hookAssist ||
    e !== shot.target ||
    !e?.hp ||
    e.fall ||
    shot.age > 1.18 ||
    p.cable ||
    p.pass ||
    p.stun ||
    input.dx ||
    input.dy ||
    input.skill ||
    input.part ||
    input.nape ||
    input.look ||
    input.x ||
    input.z ||
    input.left ||
    input.right ||
    input.jump ||
    input.rise ||
    input.dive ||
    input.pin ||
    input.dash ||
    (input.strike && shot.age > 0.1)
  ) {
    p.cutLook = null;
    return null;
  }
  shot.open = smooth(shot.age / 0.243) * (1 - smooth((shot.age - 0.8) / 0.38));
  if (!shot.zone) next.copy(e.nape).lerp(e.heart, 0.19);
  else if (shot.zone === 5) next.copy(e.face).lerp(e.heart, 0.22);
  else {
    const limb = e.model.sides[sideOf(shot.zone) > 0 ? 1 : 0];
    next.setFromMatrixPosition(limb.fore.matrixWorld);
    next.lerp(e.heart, 0.59).lerp(e.face, 0.12);
  }
  shot.point.lerp(next, decay(18, dt));
  return shot.point;
}
