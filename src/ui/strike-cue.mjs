import { powerWindow } from "../game/strike-drive.mjs";
import { quickStrikeSeconds } from "../game/blade.mjs";
import { parts } from "../game/zones.mjs";

// Show only an available input. A primed reel can still take a timed power cut.
export function strikeCue(g, touch, pad) {
  const { p } = g;
  const key = touch ? "Strike" : pad ? "X" : "Click";
  if (p.pass || p.order) return null;
  const primed = p.powerState === "primed";
  if (p.ready) {
    const power = powerWindow(g) && p.powerState !== "spent";
    const remaining = power ? 1 - (p.focus - p.firstFocus) / quickStrikeSeconds : 0;
    if (primed && power) return { key, title: "2× damage", phase: "on", remaining };
    if (!primed) {
      const title = p.zone ? parts[p.zone] : "Strike";
      const label = touch && title === "Strike" ? "Cut" : title;
      return { key, title: label + (p.precision || p.aligned ? " ✦" : ""), phase: "on", remaining };
    }
  }
  return primed ? null : { key, title: p.zone ? parts[p.zone] : "", phase: "approach" };
}

export function paintStrikeCue(box, { key, title, phase, remaining = 0 }) {
  if (!box.firstElementChild)
    box.replaceChildren(document.createElement("kbd"), " ", document.createElement("strong"));
  const cap = box.firstElementChild,
    label = box.lastElementChild;
  if (cap.textContent !== key) cap.textContent = key;
  if (label.textContent !== title) label.textContent = title;
  const cls = "technique " + phase + (key === "Click" ? " mouse" : "") + (title ? "" : " solo");
  if (box.className !== cls) box.className = cls;
  box.toggleAttribute("data-power", remaining > 0);
  if (phase === "on") box.style.setProperty("--power", Math.max(0, Math.min(1, remaining)));
}
