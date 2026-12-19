import { clamp } from "../shared.mjs";
// Units for the footprint, Titan duel power, and scout damage are independent.
export const creations = [
  {
    type: "spire",
    name: "Spire",
    effect: "Launch the target",
    radius: 11.2,
    damage: 29,
    scout: 30,
    delay: 1,
  },
  {
    type: "bind",
    name: "Briar",
    effect: "Hold them in place",
    radius: 12.4,
    damage: 19,
    scout: 18,
    delay: 0.89,
  },
  {
    type: "wall",
    name: "Rampart",
    effect: "Shield and repel",
    radius: 17.5,
    damage: 17,
    scout: 17,
    delay: 0.59,
  },
  {
    type: "rain",
    name: "Starfall",
    effect: "Crush a wide area",
    radius: 13,
    damage: 37,
    scout: 36,
    delay: 1.27,
  },
];
// Keep save files bounded, drop non-finite and stationary samples and reject
// zero-length drawings. The editor and the simulation share this validation.
export function drawingForm(source) {
  if (!Array.isArray(source)) return null;
  let strokes = [],
    count = 0,
    x0 = 1,
    y0 = 1,
    x1 = 0,
    y1 = 0,
    total = 0;
  for (const stroke of source.slice(0, 32)) {
    if (!Array.isArray(stroke) || count >= 540) break;
    let line = [],
      last;
    for (let pt of stroke.slice(0, 540)) {
      if (!Array.isArray(pt) || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) continue;
      let x = clamp(pt[0], 0, 1),
        y = clamp(pt[1], 0, 1);
      if (last) {
        let d = Math.hypot(x - last[0], y - last[1]);
        if (d < 0.004) continue;
        total += d;
      }
      last = [x, y];
      line.push(last);
      if (++count >= 540) break;
    }
    if (line.length < 2) continue;
    for (const [x, y] of line) {
      x0 = Math.min(x, x0);
      x1 = Math.max(x, x1);
      y0 = Math.min(y, y0);
      y1 = Math.max(y, y1);
    }
    strokes.push(line);
  }
  if (total < 0.031 || !strokes.length) return null;
  // Tall drawings launch, broad drawings push, compact shapes pin. Aspect
  // ratio is measured in the same 3:2 coordinate system as the drawing pad.
  let width = (x1 - x0) * 1.5,
    height = y1 - y0;
  let style = height > width * 1.25 ? "lift" : width > height * 1.63 ? "push" : "pin";
  return {
    type: "sketch",
    name: "Imprint",
    style,
    strokes,
    origin: [(x1 + x0) / 2, (y1 + y0) / 2],
    span: Math.max(width, height, 0.04),
    effect: { lift: "Launch the target", push: "Drive them back", pin: "Hold them in place" }[style],
    radius: style === "push" ? 15 : 11.8,
    damage: style === "pin" ? 24 : 31,
    delay: 1,
  };
}
export function equip(a, index, drawing = a.drawing) {
  if (a.id !== "war") return false;
  const form = index === 4 ? drawing : creations[index];
  if (!form) return false;
  a.drawing = drawing;
  a.recipe = index;
  a.equipped = form;
  if (!a.attackTime) a.move = form.name;
  return true;
}
export function useForge(a, input) {
  if (a.id !== "war") return;
  if (input.recipe !== undefined) equip(a, input.recipe);
  if (input.cycle) {
    const n = a.drawing ? 5 : 4;
    equip(a, ((a.recipe || 0) + n + Math.sign(input.cycle)) % n);
  }
}
export function prepare(g, a, point) {
  if (a.id !== "war") return 1;
  if (a !== g.you) {
    // The AI uses the wall only at repelling distance, so even a fast scout
    // farther away always gets a relevant, dodgeable attack.
    const order = [0, 1, 3, 2];
    let i = order[a.sequence % order.length];
    if (i === 2 && Math.hypot(point.x - a.pos.x, point.z - a.pos.z) > 16) i = 0;
    equip(a, i);
  }
  // Changing the selection while casting must never retarget a live warning.
  a.casting = a.equipped || creations[0];
  a.move = a.casting.name;
  return a.casting.delay;
}
export function footprintOf(a) {
  return a.casting?.type === "wall" ? a.pos : a.target;
}
export function materialize(g, a, targetHeight) {
  const form = a.casting || creations[0];
  const at = footprintOf(a).clone();
  const height = clamp(targetHeight, 11, 38);
  if (g.you) at.y = 0;
  else at.y = Math.max(0, at.y - height * 0.49);
  const yaw =
    form.type === "sketch" ? Math.atan2(g.you.pos.x - g.e.pos.x, g.you.pos.z - g.e.pos.z) + 0.966 : a.yaw;
  // Evaluate the hit against the locked warning circle. If something is
  // caught in it, grow the effect around the victim instead of empty space.
  const victim = a === g.you ? g.e : g.you;
  const site = at.clone();
  let supportHeight = 0;
  if (
    victim &&
    form.type !== "wall" &&
    !victim.invuln &&
    Math.hypot(site.x - victim.pos.x, site.z - victim.pos.z) <= form.radius
  ) {
    site.x = victim.pos.x;
    site.z = victim.pos.z;
    if (form.type === "spire") supportHeight = victim.h;
  }
  g.emit("ice", site, form.radius, a.id, { form, yaw, height, supportHeight });
  if (form.type === "wall") a.ward = 2.28;
  return { form, at };
}
