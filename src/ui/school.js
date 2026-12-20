import { nextLesson, airPrompt } from "../game/training.mjs";

const $ = (id) => document.getElementById(id);
const tracks = ["", "air", "blade"];
export function cycleTrack(mode, step) {
  const i = (tracks.indexOf(mode.practice) + step + 3) % 3;
  const button = $("tracks").children[i];
  button.click();
  button.focus({ preventScroll: true });
}
export function trainingSettings(mode, prefs) {
  for (const [id, on, yes] of [
    ["pilotMode", prefs.assisted, "Assisted"],
    ["hookAssist", prefs.hookAssist, "Assist"],
  ]) {
    $(id).disabled = !!mode.practice;
    $(id).lastElementChild.textContent = mode.practice || on ? yes : "Manual";
  }
  $("pilotMode").setAttribute("aria-pressed", !!mode.practice || prefs.assisted);
}
export function trainingMenu(mode) {
  const practice = mode.mode === "trial" && mode.practice;
  for (const b of $("tracks").children) b.setAttribute("aria-pressed", b.dataset.course === mode.practice);
  $("timedCourse").hidden = !!practice;
  $("dayTime").hidden = !!practice;
  $("syllabus").hidden = !practice;
  if (!practice) return;
  const air = practice === "air";
  $("firstLabel").textContent = "Training";
  $("selection").textContent = "Unranked";
  $("locationName").textContent = air ? "Elderwood" : "Vesper Ward";
  $("syllabus").textContent = air
    ? "Hook   /   Spin   /   Dodge   /   Boost   /   Glide"
    : "Nape   /   Guard   /   Knee   /   Finish";
  $("description").textContent = air
    ? "Learn five moves in the forest. Reset at any gate and take your time."
    : "Practice against Armored. Aim at a body part or let your Scout choose. Hits can’t knock you out.";
  $("launchLabel").textContent = air ? "Start air drills" : "Start blade drills";
}

export function practiceResult(g) {
  const t = g.practice;
  const total = t.names.length,
    n = t.done.size;
  $("heading").textContent = n === total ? "Drill complete" : "Training review";
  $("subtitle").querySelector("span").textContent = t.id === "air" ? "Air drills" : "Blade drills";
  const pane = $("result");
  pane.replaceChildren();
  const number = document.createElement("strong");
  number.textContent = n + " / " + total + " learned";
  pane.append(number);
  const list = document.createElement("div");
  list.className = "report";
  t.names.forEach((label, i) => {
    const item = document.createElement("span");
    item.textContent = (t.done.has(i) ? "✓  " : "○  ") + label;
    if (t.done.has(i)) item.className = "learned";
    list.append(item);
  });
  pane.append(list);
  $("resume").textContent = "Practice again";
  $("otherLesson").hidden = false;
  $("otherLesson").textContent = t.id === "air" ? "Blade drills" : "Air drills";
}

// Use the usual score and objective positions so the lesson never obscures
// the hands, gate centre, incoming attack warning or the next blue window.
export function coach(g, touch, pad, write) {
  const t = g.practice;
  const i = nextLesson(t),
    air = !!g.trial;
  const recent = t.until > g.total;
  const current = recent ? "✓  " + t.last : i < 0 ? "Complete" : t.names[i];
  write("chain", air ? "Air drills" : "Blade drills");
  write("score", t.done.size + " / " + t.names.length);
  write("objective", current);
  $("objective").classList.toggle("learned", recent || i < 0);
  if (!air) return;
  write("split", touch ? "Tap Reset to retry" : pad ? "D-pad to reset" : "R  ·  Reset gate");
  if (!g.p.gas) return;
  const cue = $("cue");
  const text = airPrompt(g, touch, pad);
  cue.hidden = false;
  write("cue", text);
  cue.className = i === 3 && (g.trial.ready || g.trial.late) && !g.trial.cooldown ? "gold" : "";
}
