import { roster } from "../characters/blueprints.mjs";
import { scouts, profile } from "./scouts.mjs";

// A single route. Each completed chapter earns the next member of the
// squad. Levi is the other physical pilot in the flight and the rescue.
export const chapters = [
  { title: "The First Breach", task: "Race", place: "Elderwood", mode: "trial", speaker: "Levi" },
  { title: "The Bell", task: "Defend", place: "Vesper Ward", mode: "swarm", speaker: "Hange" },
  { title: "The Last Flare", task: "Rescue", place: "Elderwood", mode: "hunt", speaker: "Armin" },
];
export const alarmGate = 6;
export const warningBoosts = 3;
export const convoys = ["Market", "Infirmary", "Last convoy"];
export const wagonStrength = 75;
export const fullEvacuation = 300;
const huntTargets = ["attack", "female", "armored"].map((id) => roster.findIndex((spec) => spec.id === id));
export const campaignKey = "vesper.1";

export function readCampaign(data) {
  const flight = Number.isSafeInteger(data?.flight) && data.flight > 0 ? data.flight : 0;
  const saved = data?.saved;
  const evacuated = flight && Number.isInteger(saved) && saved >= 0 && saved <= fullEvacuation ? saved : null;
  // Upgrade the old field reports in place. Any earned ending counts as
  // a win, even for players who never tried the optional bell epilogue.
  const oldWin =
    Array.isArray(data?.seen) &&
    data.seen.some(
      (id) => ["Ren", "Tomas", "Both"].includes(id) || (id === "Everyone" && evacuated === fullEvacuation),
    );
  const complete = evacuated !== null && (data?.complete === true || oldWin);
  const played = complete ? 3 : evacuated !== null ? 2 : flight ? 1 : 0;
  return {
    flight,
    warned: !!flight && data?.warned === true,
    saved: evacuated,
    held: evacuated !== null && data?.held === true,
    complete,
    started: played < 3 && data?.started === true,
  };
}
export function cleared(book) {
  return book.complete ? 3 : book.saved !== null ? 2 : book.flight ? 1 : 0;
}
export function currentChapter(book) {
  return Math.min(cleared(book), chapters.length - 1);
}

export function supportingRole(scout, index) {
  if (scout.name === "Levi") return ["Your race partner", "", "Waiting for rescue"][index];
  if (scout.name === "Hange" && index === 1) return "Ringing the bell";
  return "";
}
export function availableScout(book, name, index) {
  const choice = profile(name, cleared(book));
  return supportingRole(choice, index) ? scouts[0] : choice;
}
export function mission(book, index, rematch = false) {
  if (rematch) return index === 0 && book.flight ? { index, rematch: true, warning: 0 } : null;
  if (!Number.isInteger(index) || !chapters[index] || index > currentChapter(book)) return null;
  if (index === 0) return { index, warning: 0 };
  if (index === 1) return { index, shield: book.warned, saved: 0, wave: 0 };
  return { index, rescued: false, returned: false, saved: book.saved };
}

// Each kill opens a lane. The last twenty ride over only if the
// bell tower is still at 75 or better when this convoy leaves.
function evacuation(g) {
  const { swarm: s, story } = g;
  if (story.wave !== s.wave) {
    story.wave = s.wave;
    story.previous = story.saved;
    story.lastRepair = false;
    if (s.wave === 1 && story.shield) s.shield++;
  }
  const wagons = s.alive === 0 && s.strength >= wagonStrength ? 20 : 0;
  story.wagon = !!wagons;
  story.saved = story.previous + Math.floor((80 * (s.count - s.alive)) / s.count) + wagons;
}

// A captain can still take several nape cuts. Count only whole hits
// we can rely on, and never offer a second repair in the same wave.
export function wagonCall(s) {
  if (!s.alive || s.failure) return "";
  if (s.strength >= wagonStrength) return "moving";
  if (s.precise >= 2 || s.strength + 8 < wagonStrength) return "stranded";
  if (s.precise === 1) return "oneCut";
  return s.alive > 1 || s.captain?.hp > 1 ? "stopped" : "stranded";
}

export function missionEvent(g, type, number) {
  const m = g.story;
  if (g.trial) {
    if (type === "sling" && g.trial.index < alarmGate) m.boosts = (m.boosts || 0) | (1 << g.trial.index);
    if (type === "rewind" && g.trial.index < alarmGate) m.resetEarly = true;
    if (m.rematch) return;
    g.trial.distress = g.trial.index >= alarmGate;
    if (type === "sling" && g.trial.index > alarmGate) m.warning++;
  } else if (g.swarm) {
    if (type === "bonus" && !g.swarm.alive) m.lastRepair = true;
    if (type === "spawn" || type === "break") evacuation(g);
  } else if (m.team === "knee" && type === "topple") {
    m.team = number === m.knee ? "nape" : "missed";
  } else if (m.team === "nape" && (type === "hit" || type === "break")) {
    m.team = "complete";
  } else if (!m.rescued && (type === "topple" || type === "break")) {
    // A direct kill opens the same exit as a knee cut. Never leave a
    // stranded ally behind an already defeated Titan.
    m.rescued = true;
  }
}

// Guard the first actual damage after the rescue. Evades, counters and
// invulnerable frames should leave Levi's intervention available.
export function guardHit(g, damage) {
  const m = g.story;
  if (!m?.rescued || m.returned || damage <= 0) return false;
  m.returned = true;
  m.blocked = damage;
  g.p.invuln = 1.31;
  g.emit("lifeline", g.p.pos, damage, "Levi");
  return true;
}

// Keep milliseconds from the swept crossing, separate from the full-course
// result in hundredths. Never compare a player's finish with an unfinished rival.
export function flareSplit(g) {
  const player = g.trial?.splits[alarmGate - 1];
  const levi = g.levi?.trial.splits[alarmGate - 1];
  if (!Number.isFinite(player) || !Number.isFinite(levi)) return null;
  const gap = Math.round(player * 1000) - Math.round(levi * 1000);
  const missed = [2, 1, 3, 4, 5].find((i) => !(g.story.boosts & (1 << i)));
  return { time: Math.round(player * 1000), rival: Math.round(levi * 1000), gap, missed };
}

export function recordMission(book, g) {
  const m = g.story;
  if (!m || m.rematch || !g.result) return book;
  const started = m.index < cleared(book) && book.started;
  if (m.index === 0 && g.result === "finished" && g.trial.index === 20) {
    const time = Math.max(1, Math.round(g.trial.clock * 100));
    return {
      ...book,
      started,
      flight: Math.min(book.flight || time, time),
      warned: book.warned || m.warning >= warningBoosts,
    };
  }
  if (m.index === 1 && g.result === "won")
    return { ...book, started, saved: Math.max(book.saved ?? 0, m.saved), held: true };
  if (m.index === 2 && g.result === "won") return { ...book, started: false, complete: true };
  return book;
}

export function missionOptions(story) {
  const hunt = story.index === 2;
  return {
    story,
    mode: chapters[story.index].mode,
    forest: hunt,
    start: hunt ? huntTargets[0] : 0,
    targets: hunt ? huntTargets : undefined,
  };
}
