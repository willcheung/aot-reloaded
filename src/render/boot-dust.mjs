import { V, clamp, sat } from "../shared.mjs";

// The jets are white. Dust stays close to the stone or soil, parting
// around the shoe as it plants. The fan follows momentum even when the
// player is turning to bring the other foot around.
const stone = [0.53, 0.46, 0.37];
const tile = [0.52, 0.33, 0.24];
const soil = [0.34, 0.29, 0.15];

export function scuff(pieces, rng, g, point, force, drag = false) {
  const { p, time: t } = g;
  const speed = Math.hypot(p.vel.x, p.vel.z);
  const x = speed > 0.5 ? p.vel.x / speed : Math.sin(p.yaw);
  const z = speed > 0.5 ? p.vel.z / speed : -Math.cos(p.yaw);
  const power = 0.38 + 0.62 * sat(force);
  const tint = g.forest || g.trial ? soil : point.y > 2 ? tile : stone;
  const count = drag ? 2 : 4 + 2 * Math.round(3 * power);
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? -1 : 1;
    const shift = side * (0.049 + 0.073 * rng());
    const back = 0.128 * rng();
    const fan = side * (0.82 + 2.49 * rng()) * power;
    const kick = (rng() - 0.45) * 1.3 + clamp(speed * 0.12, 0, 2.8) * power;
    const loc = new V(point.x + z * shift - x * back, point.y + 0.038, point.z - x * shift - z * back);
    const v = new V(z * fan + x * kick, power * (0.34 + 0.94 * rng()), x * -fan + z * kick);
    const life = 0.21 + 0.19 * rng() + 0.17 * power;
    const w = (0.51 + 0.56 * rng()) * power * (drag ? 0.51 : 1);
    pieces.push({ kind: "scuff", loc, v, t, life, w, tint });
  }
}

// A slide and a hard landing can be emitted on the same tick. Keep
// the shake and audio for both, but only one depression in the dust.
export function bootContact(pieces, rng, g, event) {
  const { type, point, number } = event;
  if (g.you || g.down) return false;
  if (type === "jump") scuff(pieces, rng, g, point, 0.23);
  else if (type === "slide") scuff(pieces, rng, g, point, number / 23);
  else if (type === "land") {
    if (!g.p.skate) scuff(pieces, rng, g, point, number);
  } else return false;
  return true;
}
