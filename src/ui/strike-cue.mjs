import { highEntry, powerWindow, strikeGas } from "../game/strike-drive.mjs";
import { quickStrikeSeconds } from "../game/blade.mjs";
import { approachPart } from "../game/targeting.mjs";
import { parts, downed } from "../game/zones.mjs";

// Only suggest alternate approaches before firing a free line. Once
// hooked, the manual timing window owns the prompt.
function alternate(g) {
  const { p, e } = g;
  if (p.cable || p.gas < strikeGas || p.plunge || p.dash || p.stun || p.grip || p.intent || downed(e))
    return "";
  if (p.zone === 1 || p.zone === 2) {
    const knee = p.zonePoint;
    if (p.dist <= 10 || knee.y - g.district.surface(knee.x, knee.z, 0.55) <= 2.6) return "";
    return "A/D";
  }
  if (p.zone || approachPart(g) || !highEntry(g, p.dist, 0, 0)) return "";
  return p.pos.y + 0.92 - e.nape.y < p.dist * 0.5 ? "W" : "";
}

// Show only an available input. A primed reel can still take a timed power cut.
export function strikeCue(g, touch, pad, input = {}) {
  const { p } = g;
  const key = touch ? "Strike" : pad ? "X" : "";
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
  if (primed) return null;
  const combo = !touch && !pad && !g.practice && alternate(g);
  if (combo) {
    const held = combo === "W" ? input.z > 0.35 : Math.abs(input.x) > 0.35;
    return { key, title: "", phase: "approach", combo, held };
  }
  return { key, title: p.zone ? parts[p.zone] : "", phase: "approach" };
}

export function paintStrikeCue(box, { key, title, phase, remaining = 0, combo, held }) {
  if (!box.firstElementChild || box.classList.contains("combo") !== !!combo) {
    box.replaceChildren(
      document.createElement("kbd"),
      combo ? " + " : " ",
      document.createElement(combo ? "kbd" : "strong"),
    );
  }
  const cap = box.firstElementChild,
    label = box.lastElementChild;
  if (combo && !label.hasAttribute("aria-label")) label.setAttribute("aria-label", "Left mouse button");
  const first = combo || key,
    second = combo ? key : title;
  if (cap.textContent !== first) cap.textContent = first;
  if (label.textContent !== second) label.textContent = second;
  const cls = "technique " + phase + (combo ? (held ? " combo held-key" : " combo") : title ? "" : " solo");
  if (box.className !== cls) box.className = cls;
  box.toggleAttribute("data-power", remaining > 0);
  if (phase === "on") box.style.setProperty("--power", Math.max(0, Math.min(1, remaining)));
}
