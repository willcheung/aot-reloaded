// One table per ruleset. Ties go to the earlier run, as on a cabinet.
// Store trial times in the same hundredths of a second the player sees.
export const courses = {
  swarm: "Swarm",
  hunt: "Scout hunt",
  forest: "Elderwood hunt",
  clash: "Titan clash",
  trial: "Flight trial",
};
export const places = 10;

export function courseOf({ mode, forest }) {
  return mode === "hunt" && forest ? "forest" : mode;
}

export function mark(run) {
  if (run.practice || run.story || (run.p?.scout && run.p.scout.name !== "Mikasa") || !run.result) return 0;
  if (run.trial) return run.result === "finished" ? Math.round(run.trial.clock * 100) : 0;
  return run.score;
}

export const nameLimit = 10;
export function playerName(text, editing = false) {
  if (typeof text !== "string") return "";
  const clean = text
    .normalize("NFKC")
    .toUpperCase()
    .replace(/[^\p{L}\p{N} _-]/gu, "")
    .replace(/ +/g, " ")
    .trimStart();
  const tag = Array.from(clean).slice(0, nameLimit).join("");
  if (editing) return tag;
  return /[\p{L}\p{N}]/u.test(tag) ? tag.trimEnd() : "";
}

export function beats(value, best, timed) {
  return Number.isSafeInteger(value) && value > 0 && (!best || (timed ? value < best : value > best));
}

// A tie goes to the earlier run. Aim one point or hundredth past it.
export function gapToNext(me, ahead, timed) {
  if (!me || !ahead) return null;
  return (timed ? me.value - ahead.value : ahead.value - me.value) + 1;
}
