// Training listens to real movement and hit events. It never advances a
// lesson from a raw keypress or pretends that an attack connected.
export const lessons = {
  air: ["Catch a line", "Corkscrew", "Aerial dodge", "Boost", "Glide"],
  blade: ["Nape strike", "Break guard", "Topple", "Finish"],
};
export function makePractice(id) {
  if (!Object.hasOwn(lessons, id)) return null;
  return { id, names: lessons[id], done: new Set(), last: "", until: 0, free: 0, initial: 0 };
}
function complete(g, index) {
  const t = g.practice;
  if (t.done.has(index)) return;
  t.done.add(index);
  t.last = t.names[index];
  t.until = g.total + 0.74;
  if (t.done.size === t.names.length) t.initial = g.trial?.index || 0;
}
export function lessonContact(g, event) {
  if (g.practice.id === "blade") {
    if (event === "hit" || event === "break") complete(g, 0);
    if (event === "disarm") complete(g, 1);
    if (event === "topple") complete(g, 2);
    if (event === "break") complete(g, 3);
  } else if (event === "sling") complete(g, 3);
  else if (event === "dash" && !g.p.ground && g.p.air > 0.1 && g.practice.done.has(0)) complete(g, 2);
}

// Give the first boost a little focus time, like a blade opening.
// Once learned, the same gates immediately return to race speed.
export function practiceStep(g, dt) {
  const t = g.trial,
    lesson = g.practice;
  const focus = nextLesson(lesson) === 3 && !t.cooldown && (t.ready || t.late);
  const rate = lesson.scale ?? 1;
  lesson.scale = rate + ((focus ? 0.49 : 1) - rate) * (1 - Math.exp(-dt * 18));
  return dt * lesson.scale;
}

export function practiceFlight(g, dt, input) {
  const { p, practice: t, trial } = g;
  if (!trial.started || g.result) return;
  if (p.cable && !p.ground && p.vel.lengthSq() > 12 ** 2) complete(g, 0);
  if (p.flightState.turns) complete(g, 1);
  t.free = !p.cable && !p.ground && !p.dash && !input.hook && p.vel.lengthSq() > 9 ** 2 ? t.free + dt : 0;
  if (t.free > 0.22 && t.done.has(0)) complete(g, 4);
  if (t.done.size === t.names.length && trial.index > t.initial && g.total > t.until) {
    g.result = "finished";
    g.emit("won", p.pos);
  }
}
export function nextLesson(t) {
  return t.names.findIndex((_, i) => !t.done.has(i));
}
export function airPrompt(g, touch, pad) {
  const t = g.practice;
  const hook = touch ? "Hook" : pad ? "RT" : "Space";
  const current = nextLesson(t);
  if (!g.p.gas) return "";
  if (current === 4) return g.p.cable ? "Release " + hook + " to glide" : "Glide  ·  Let go";
  if (g.trial.armed && current === 3) return "Boost ready";
  if (!g.p.cable && current !== 4) return "Hold " + hook + " to " + (current === 0 ? "fly" : "reel in");
  if (current === 1)
    return (touch ? "Hook + steer" : pad ? "RT + steer" : "Space + A or D") + "  ·  Corkscrew";
  if (current === 2) return (touch ? "Tap Dash" : pad ? "Press B" : "Press Shift") + "  ·  Dodge";
  if (current === 3)
    return g.trial.ready || (g.trial.late && !g.trial.cooldown)
      ? touch
        ? "Tap Boost"
        : pad
          ? "X  ·  Boost"
          : "Click  ·  Boost"
      : "Boost on gold";
  if (current < 0) return "Fly through the next ring";
  return "Hold " + hook + " to fly";
}
