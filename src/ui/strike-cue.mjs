import { powerGas, powerWindow } from "../game/strike-drive.mjs";
import { quickStrikeSeconds } from "../game/blade.mjs";
import { downed, parts } from "../game/zones.mjs";

const moves = {
  split: "Split-leg dive",
  long: "Tuck to long dive",
  head: "Headfirst draw",
  cross: "One-knee cross draw",
  wrap: "Wraparound leg cut",
  roll: "Low rolling pass",
  dive: "Diving slash",
  rise: "Rising cut",
  shear: "Arm cut",
  spiral: "Corkscrew cut",
  wheel: "Cartwheel cut",
  finish: "Finishing cut",
};

// The same slot teaches the hold, confirms it, then names the actual
// committed pose. Only the blue state promises an immediate manual cut.
export function strikeCue(g, touch, pad, strike) {
  const { p, e } = g;
  const modifier = touch ? "Dash" : pad ? "B" : "Shift";
  const button = touch ? "Strike" : pad ? "X" : "Click";
  if (p.pass) {
    const a = p.pass;
    if (!a.drive || a.age >= Math.min(0.52, a.duration * 0.72)) return null;
    const prefix = a.auto ? "Auto  ·  " : a.power ? "Power  ·  " : "";
    return { title: prefix + moves[a.drive.style], line: "", phase: "cut" };
  }
  const primed = p.powerState === "primed";
  const spent = p.powerState === "spent";
  const name = moves[p.technique.style] || parts[p.zone];
  const title = primed ? "Auto  ·  " + name : name;
  const rearm = "Release " + modifier + " to rearm";
  const hold = "Hold " + modifier + " for auto cut";
  if (!p.ready) {
    const power = !p.zone && !e.normal && e.hp > 0.5 && p.gas >= powerGas && !downed(e);
    const wait = power ? (touch ? "Tap" : button) + " on blue for power" : "Keep holding " + modifier;
    return { title, line: primed ? wait : spent ? rearm : hold, phase: "approach" };
  }
  const power = powerWindow(g) && !spent;
  const chord = primed ? button : modifier + " + " + button;
  const action = primed || (touch && power && !p.zone && !p.precision && !p.aligned) ? "" : strike;
  const help = power ? chord + "  ·  2× damage" : spent ? rearm : primed ? parts[p.zone] : hold;
  const line = action ? action + "   /   " + help : help;
  const remaining = power ? 1 - (p.focus - p.firstFocus) / quickStrikeSeconds : 0;
  return { title, line, phase: "on", remaining };
}

export function paintStrikeCue(box, { title, line, phase, remaining }) {
  if (!box.firstElementChild)
    box.replaceChildren(document.createElement("strong"), document.createElement("span"));
  const label = box.firstElementChild,
    hint = box.lastElementChild;
  if (label.textContent !== title) label.textContent = title;
  const text = line ? " " + line : "";
  if (hint.textContent !== text) hint.textContent = text;
  const cls = "technique " + phase;
  if (box.className !== cls) box.className = cls;
  if (phase === "on") box.style.setProperty("--power", Math.max(0, Math.min(1, remaining)));
}
