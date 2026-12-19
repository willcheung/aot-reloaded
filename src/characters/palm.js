import { CatmullRomCurve3 } from "three";
import { V, pi, smooth, lerp } from "../shared.mjs";
import { gripDigits, palmSurface } from "../animation/ivory.mjs";

// Smoothly hand a surface from one bone to the next along a limb or digit.
export function chain(y, links) {
  for (let i = 1; i < links.length; i++) {
    const [j, mid, spread] = links[i];
    if (y < mid + spread) return [links[i - 1][0], j, smooth((y - mid + spread) / (2 * spread))];
  }
  return [links.at(-1)[0]];
}

// Connect rings to an existing boundary. Every fingertip closes on a
// single vertex. The palm alone has a cutout for the base of the thumb.
export function joinGrip(indices, n, steps, sample, previous, hole) {
  previous = previous.slice();
  let next = Array(n);
  for (let i = 1; i <= steps; i++) {
    const cap = i === steps && !hole;
    for (let j = 0; j < (cap ? 1 : n); j++) {
      const angle = (2 * pi * j) / n;
      next[j] = sample(null, Math.sin(angle), Math.cos(angle), i / steps, angle);
    }
    if (cap) next.fill(next[0]);
    for (let j = 0; j < n; j++) {
      if (hole?.(i, j)) continue;
      const k = (j + 1) % n,
        a = previous[j],
        b = previous[k];
      if (!cap) indices.push(a, next[j], next[k]);
      if (a !== b) indices.push(a, next[k], b);
    }
    [previous, next] = [next, previous];
  }
  return previous[0];
}

// One continuous surface from the wrist to the four finger roots.
// The radial and ulnar edges turn around the index and little finger.
// The three short webs are shared by the adjacent finger loops.
const knuckles = gripDigits.slice(0, 4).map((curve) => new V(...curve[2]));
export const gripRadii = [0.236, 0.25, 0.233, 0.209, 0.231];
function rimPoint(k) {
  const inside = k > 36;
  const j = inside ? 72 - k : k;
  if (j === 0 || j === 36) {
    const i = j === 0 ? 0 : 3;
    return knuckles[i].clone().add(new V(0, i === 3 ? -0.239 : -0.08, (i === 0 ? 1 : -1) * gripRadii[i]));
  }
  const mark = (j - 6) / 8;
  const i = Math.floor(mark);
  const point = knuckles[i].clone();
  const web = i !== mark;
  if (web) point.lerp(knuckles[i + 1], 0.5);
  point.x += (inside ? -1 : 1) * (web ? 0.174 : gripRadii[i]);
  point.y -= web ? 0.112 : inside ? 0.15 : 0.086;
  // Leave room for the tight turn underneath the little finger.
  if (j >= 26) point.y -= inside ? 0.223 : 0.054;
  return point;
}
const markers = [0, 6, 10, 14, 18, 22, 26, 30, 36, 42, 46, 50, 54, 58, 62, 66];
export function palmRim(point) {
  const rim = new CatmullRomCurve3(markers.map(point), true, "catmullrom");
  return Array.from({ length: 72 }, (_, k) => {
    const i = markers.findLastIndex((n) => n <= k);
    const part = (k - markers[i]) / ((markers[i + 1] ?? 72) - markers[i]);
    return rim.getPoint((i + part) / markers.length);
  });
}
const edge = palmRim(rimPoint);
export function gripPalm(cuff, hand, ratio, sweep, paint) {
  return wrapPalm(
    cuff,
    sweep,
    (p, k, u, c, t) => {
      const stop = edge[k];
      const y = lerp(1.51, stop.y, smooth(t * 1.12)) * t;
      const z = lerp(0.067 + 1.11 * ratio * c, stop.z, smooth(t * 1.16));
      const back = smooth(u * 1.18);
      const lift = Math.sin(t * pi);
      const chord = 0.5 + 0.5 * Math.cos(((z - 0.05) * 2 * pi) / 0.51);
      const hollow = lift * back * chord;
      const web = Math.exp(-(((z - 0.85) / 0.396) ** 2 + ((y - 1.17) / 0.73) ** 2)) * smooth(-u * 3.4);
      let x = lerp(ratio * u, stop.x, smooth(t));
      x -= 0.018 * hollow + 0.536 * web;
      x += 0.048 * lift * u;
      const tone = 0.932 - 0.161 * hollow - 0.32 * web - 0.24 * smooth(-u) * smooth(t) - 0.17 * chord * t * t;
      x = palmSurface(x, y, z);
      p.set(x, y, z);
      return paint(
        x,
        y,
        z,
        tone,
        [hand.parent, hand, smooth((y + ratio) / (2 * ratio))],
        0,
        u,
        c,
        1 - smooth(y / 0.48),
      );
    },
    (p, shade) => {
      p.x = palmSurface(p.x, p.y, p.z);
      return paint(p.x, p.y, p.z, shade, [hand, hand, 0], 0);
    },
  );
}
// The handle and the rock need different contours but share the same
// wrist seam, thumb opening and three webs between the finger loops.
export function wrapPalm(cuff, sweep, ringPoint, webPoint) {
  const p = new V();
  const seams = Array.from({ length: 4 }, () => Array(24));
  const rimVertices = [];
  const wrist = Array.from({ length: 72 }, (_, i) => cuff + (Math.round(i / 2) % 36));
  // Cut an opening for the thumb on the radial side of the palm.
  const thumb = [];
  const hole = (i, k) => i > 7 && i <= 16 && k >= 59 && k < 66;
  for (let i = 10; i <= 16; i++) thumb.push([i, 66]);
  for (let k = 65; k >= 59; k--) thumb.push([16, k]);
  for (let i = 15; i >= 7; i--) thumb.push([i, 59]);
  for (let k = 60; k <= 66; k++) thumb.push([7, k]);
  for (let i = 8; i < 10; i++) thumb.push([i, 66]);
  const offsets = thumb.map(([i, k]) => 72 * (i - 24) + k);
  const roots = new Map(offsets.map((index) => [index, null]));
  const end = sweep(
    72,
    24,
    [[0], [0.5], [1]],
    (_, u, c, t, angle) => {
      const k = Math.round((angle * 36) / pi) % 72;
      const vertex = ringPoint(p, k, u, c, t);
      if (t === 1) rimVertices[k] = p.clone();
      const index = 72 * (Math.round(t * 24) - 24) + k;
      if (roots.has(index)) roots.set(index, p.clone());
      return vertex;
    },
    wrist,
    hole,
  );

  // Number the outer contour clockwise, then branch across each web
  // in opposite orders to keep both triangle fans facing outwards.
  for (let i = 0; i < 4; i++) {
    const a = i === 0 ? 0 : 2,
      b = i === 3 ? 12 : 10;
    for (let j = a; j <= b; j++) {
      seams[i][j] = end + 8 * i + j;
      seams[i][(24 - j) % 24] = end + ((72 - 8 * i - j) % 72);
    }
    if (i === 3) continue;
    const k = 10 + i * 8;
    for (let j = 1; j < 4; j++) {
      const w = j / 4,
        bend = Math.sin(pi * w);
      const p = rimVertices[k].clone().lerp(rimVertices[72 - k], w);
      p.y -= bend * 0.074;
      const n = webPoint(p, 0.772 - 0.225 * bend);
      rimVertices[n - end] = p;
      seams[i][10 + j] = seams[i + 1][(26 - j) % 24] = n;
    }
  }
  const loops = seams.map((ids) => ({ ids, roots: ids.map((k) => rimVertices[k - end]) }));
  loops.push({ ids: offsets.map((i) => end + i), roots: offsets.map((i) => roots.get(i)) });
  return loops;
}
