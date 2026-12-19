// Shared atlas dimensions for the bare sole, the moving ball joint and
// the leg solver. The Beast's longer foot changes his pivot.
export const toeReach = (height, radius, ape) => height * (ape ? 0.164 : 0.146) - radius * 1.12;
export const ballRatio = 0.65;
export const ballHeight = 0.35;

export function ballDistance({ profile: p, id, scale }) {
  return toeReach(p.bottom - p.top, p.leg[7], id === "beast") * scale * ballRatio;
}

export function raisedHeel(m, pitch, out) {
  const { profile: p, scale } = m;
  const r = p.leg[7];
  const drop = (p.bottom - p.joints[10] - r * ballHeight) * scale;
  const arm = ballDistance(m);
  const sweep = Math.sin(pitch);
  const change = 1 - Math.cos(pitch);
  out.pivot = arm;
  out.forward = drop * sweep + arm * change;
  out.rise = arm * sweep - drop * change;
  return out;
}
