import { highEntry, manualDive, powerWindow, strikeGas } from "../game/strike-drive.mjs";
import { quickStrikeSeconds } from "../game/blade.mjs";
import { approachPart } from "../game/targeting.mjs";
import { parts, downed } from "../game/zones.mjs";

// On an attached line the dive is available until the blue timing window.
function alternate(g, input) {
  const { p, e } = g;
  if (p.stun || p.dash || p.grip || p.intent || input.z < -0.4) return "";
  if (p.cable === "titan" && p.hooked === e) return manualDive(g, input.x) ? "Space" : "";
  if (p.cable || p.gas < strikeGas || p.plunge || downed(e)) return "";
  if (p.zone === 1 || p.zone === 2) {
    const knee = p.zonePoint;
    if (p.dist <= 10 || knee.y - g.district.surface(knee.x, knee.z, 0.55) <= 2.6) return "";
    return "A/D";
  }
  if (p.zone || approachPart(g) || !highEntry(g, p.dist, 0, 0)) return "";
  if (g.diveLesson && !g.hits && !g.partHits && manualDive(g, input.x)) return "Space";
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
  const combo = !touch && !pad && !g.practice && alternate(g, input);
  if (combo) {
    const held = combo === "Space" ? !!input.hook : combo === "W" ? input.z > 0.35 : Math.abs(input.x) > 0.35;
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
