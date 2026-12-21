import { highEntry, powerWindow } from "../game/strike-drive.mjs";
import { quickStrikeSeconds } from "../game/blade.mjs";
import { parts } from "../game/zones.mjs";

const moves = {
  split: "Split dive",
  long: "Long dive",
  head: "Headfirst",
  cross: "Cross draw",
  wrap: "Leg sweep",
  roll: "Low roll",
  dive: "Dive",
  rise: "Rising cut",
  shear: "Arm cut",
  spiral: "Corkscrew",
  wheel: "Cartwheel",
  finish: "Finish",
};

// One button while a press is useful. Replace it with a check as soon
// as the reel accepts the order. Don't ask for a second press on blue.
export function strikeCue(g, touch, pad, { x = 0, z = 0 } = {}) {
  const { p, e } = g;
  const key = touch ? "Strike" : pad ? "X" : "Click";
  if (p.pass) {
    const a = p.pass;
    if (!a.drive || a.age >= Math.min(0.52, a.duration * 0.72)) return null;
    return { title: moves[a.drive.style], phase: "cut" };
  }
  const primed = p.powerState === "primed";
  const queued = !!p.order || primed;
  const high = p.order?.high || (!p.cable && highEntry(g, p.dist || p.pos.distanceTo(e.nape), x, z));
  const name = p.zone
    ? parts[p.zone]
    : high
      ? touch
        ? "Air cut"
        : "Dive"
      : moves[p.technique?.style] || (z > 0.35 ? "Cross draw" : "Attack");
  if (p.ready && !p.order) {
    const power = powerWindow(g) && p.powerState !== "spent";
    const remaining = power ? 1 - (p.focus - p.firstFocus) / quickStrikeSeconds : 0;
    if (primed && power) return { key, title: "2× damage", phase: "on", remaining };
    if (!primed) {
      const title = p.divingSlash ? "Diving slash" : p.zone ? parts[p.zone] : "Strike";
      const label = touch && title === "Strike" ? "Cut" : title;
      return { key, title: label + (p.precision || p.aligned ? " ✦" : ""), phase: "on", remaining };
    }
  }
  return { key: queued ? "" : key, title: name, phase: queued ? "queued" : "approach" };
}

export function paintStrikeCue(box, { key, title, phase, remaining = 0 }) {
  if (!box.firstElementChild)
    box.replaceChildren(document.createElement("kbd"), " ", document.createElement("strong"));
  const cap = box.firstElementChild,
    label = box.lastElementChild;
  const glyph = key || (phase === "queued" ? "✓" : "");
  if (cap.textContent !== glyph) cap.textContent = glyph;
  if (label.textContent !== title) label.textContent = title;
  const cls = "technique " + phase + (key === "Click" ? " mouse" : "");
  if (box.className !== cls) box.className = cls;
  box.toggleAttribute("data-power", remaining > 0);
  if (phase === "on") box.style.setProperty("--power", Math.max(0, Math.min(1, remaining)));
}
