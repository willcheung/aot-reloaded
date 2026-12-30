import { beats, courseOf, courses, gapToNext, mark, nameLimit, playerName } from "../game/leaderboard.mjs";
import { flightTime, goals } from "../game/trial.mjs";

const $ = (id) => document.getElementById(id);
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -_";
const number = (n) => String(n).padStart(2, "0");

// Five columns of seven lights. Keep the marquee sharp in the standalone
// build without adding a font or requesting an asset at the end of a run.
function marquee() {
  const glyphs = {
    H: [127, 8, 8, 8, 127],
    I: [65, 65, 127, 65, 65],
    G: [62, 65, 73, 73, 122],
    S: [38, 73, 73, 73, 50],
    C: [62, 65, 65, 65, 34],
    O: [62, 65, 65, 65, 62],
    R: [127, 9, 25, 41, 70],
    E: [127, 73, 73, 73, 65],
  };
  let x = 0,
    d = "";
  for (const ch of "HIGH SCORES") {
    if (ch === " ") {
      x += 4;
      continue;
    }
    for (const col of glyphs[ch]) {
      for (let y = 0; y < 7; y++) if (col & (1 << y)) d += "M" + x + " " + y + "h.91v.91h-.91Z";
      x++;
    }
    x++;
  }
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", d);
  $("scoreLights").append(path);
}

// A self-contained offline edition stays offline, even when opened over HTTP.
const web = import.meta.webBuild && ["https:", "http:"].includes(location.protocol);
const format = (n, timed) => (timed ? flightTime(n / 100) : n.toLocaleString("en-US"));

function goal({ me, ahead }, timed) {
  const gap = gapToNext(me, ahead, timed);
  if (gap !== null) {
    const need = timed
      ? (gap / 100).toFixed(2) + " s faster"
      : "+" + format(gap, false) + (gap === 1 ? " pt" : " pts");
    return need + " for #" + ahead.rank + " · " + ahead.name;
  }
  const next = timed
    ? goals.findLast((t) => t * 100 < me.value) * 100 || me.value - 1
    : (Math.floor(me.value / 1000) + 1) * 1000;
  return "Next target · " + format(next, timed) + (timed ? "" : " pts");
}

// The browser cookie identifies a player without requiring a login.
// Only an explicit Post sends the name or the run result.
async function shared(course, night, data, after) {
  const query = new URLSearchParams({ board: course + (night ? ".night" : ".day") });
  if (after) {
    query.set("offset", after.rows.length);
    query.set("revision", after.revision);
  }
  try {
    const response = await fetch("/api/scores?" + query, {
      method: data ? "POST" : "GET",
      credentials: "same-origin",
      mode: "same-origin",
      cache: "no-store",
      signal: AbortSignal.timeout(data?.action === "post" ? 8000 : 5000),
      headers: data ? { "Content-Type": "application/json" } : {},
      body: data ? JSON.stringify(data) : undefined,
    });
    if (!response.ok) return null;
    const result = await response.json();
    return Array.isArray(result.rows) ? result : null;
  } catch {
    return null;
  }
}

export function leaderboard({ read, write, sound, play, reduced }) {
  const input = $("playerName"),
    entry = $("entry"),
    list = $("standings"),
    scroll = $("scoreScroll"),
    more = $("moreScores");
  let course,
    night,
    timed,
    ticket,
    board,
    round,
    lastTag = playerName(read("playerName", ""));
  let revision = 0,
    cursor = 0,
    lastDirection = 0,
    repeat = 0,
    loading = false;
  let rivals = [],
    lastScore;
  marquee();
  $("scores").hidden = !web;

  function chase(run) {
    if (run.practice || run.score === lastScore || !rivals.length) return;
    lastScore = run.score;
    const flight = run.mode === "trial";
    const target = flight ? rivals.at(-1) : rivals.findLast((r) => r.value >= run.score);
    $("rivalScore").hidden = false;
    $("rivalScore").textContent = target
      ? "#" + target.rank + "  " + target.name + "  ·  " + format(target.value, flight)
      : "New high score";
  }
  function start(run) {
    rivals = [];
    $("rivalScore").hidden = true;
    lastScore = -1;
    ticket = null;
    if (run.practice || run.story || run.p.scout.name !== "Mikasa" || !web) return;
    const request = shared(courseOf(run), run.night, { action: "start" });
    ticket = request;
    request.then((data) => {
      if (ticket !== request || !data) return;
      // Start at the next place, even outside the top ten. Keep higher
      // ranks available as the player passes opponents in combat.
      rivals = data.me ? data.rows.filter((row) => row.rank < data.me.rank) : data.rows;
      if (data.ahead && data.ahead.rank > data.rows.length) rivals.push(data.ahead);
      if (!rivals.length && data.me) rivals.push(data.me);
      lastScore = -1;
    });
  }
  function addRows(rows) {
    const fragment = document.createDocumentFragment();
    for (const item of rows) {
      const row = document.createElement("li");
      row.value = item.rank;
      for (const text of [number(item.rank), item.name, format(item.value, timed)]) {
        const col = document.createElement("span");
        col.textContent = text;
        row.append(col);
      }
      row.children[1].dir = "auto";
      if (/[^\x20-\x7e]/u.test(item.name)) row.children[1].className = "wide";
      if (item.rank === board.me?.rank) {
        row.className = "yourRun";
        row.setAttribute("aria-current", "true");
      }
      fragment.append(row);
    }
    list.append(fragment);
    scroll.hidden = !board.rows.length;
    more.hidden = board.rows.length >= board.total;
    $("boardCount").textContent =
      board.rows.length < board.total
        ? board.rows.length + " of " + board.total + " ↓"
        : board.total + (board.total === 1 ? " player" : " players");
  }
  function display(data) {
    board = data;
    list.replaceChildren();
    scroll.scrollTop = 0;
    $("myRecord").hidden = !data.me;
    if (data.me) {
      const { rank, name, value } = data.me;
      $("myRank").querySelector("span").textContent = "You · #" + rank;
      $("myRank").querySelector("strong").textContent = name;
      $("myRank").querySelector("b").textContent = format(value, timed);
      $("nextGoal").textContent = goal(data, timed);
    }
    $("emptyBoard").hidden = data.total > 0 || !!round;
    $("emptyBoard").querySelector("span").textContent = timed
      ? "Finish the course to set the time."
      : "Score points to set the first record.";
    addRows(data.rows);
  }
  async function loadMore() {
    if (loading || !board || more.hidden) return;
    const prior = board,
      rev = revision;
    loading = true;
    more.textContent = "Loading…";
    const data = await shared(course, night, null, prior);
    if (rev !== revision) return;
    loading = false;
    more.textContent = "View more";
    if (board !== prior) return;
    if (!data) {
      more.textContent = "Retry loading";
      return;
    }
    if (data.revision !== prior.revision || data.offset !== prior.rows.length) {
      // Never splice pages from two different versions of the standings.
      display(data);
      $("rankNote").textContent = "Rankings updated";
      return;
    }
    const focused = document.activeElement === more;
    prior.rows.push(...data.rows);
    addRows(data.rows);
    if (focused) scroll.focus({ preventScroll: true });
  }
  more.onclick = loadMore;
  scroll.addEventListener(
    "scroll",
    () => {
      if (scroll.scrollTop > 0 && scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 4)
        loadMore();
    },
    { passive: true },
  );

  async function refresh() {
    const rev = ++revision;
    loading = false;
    more.textContent = "View more";
    board = null;
    timed = course === "trial";
    $("scoreUnit").textContent = timed ? "Time" : "Points";
    $("boardCourse").textContent = courses[course];
    $("boardTime").querySelector("span").textContent = night ? "Nightfall" : "Daylight";
    $("boardTime")
      .querySelector("use")
      .setAttribute("href", night ? "#moon" : "#sun");
    $("playCourse").textContent = "Play " + courses[course];
    $("boardCount").textContent = "";
    entry.hidden = scroll.hidden = $("emptyBoard").hidden = $("myRecord").hidden = true;
    $("rankNote").textContent = "Checking global scores…";
    const data = await (round ? ticket : shared(course, night));
    if (revision !== rev) return;
    if (!data) {
      $("rankNote").textContent = "Rankings unavailable · Try again later";
      return;
    }
    $("rankNote").textContent = "";
    display(data);
    if (!round) return;
    if (!beats(round.value, data.me?.value, timed)) {
      $("rankNote").textContent = data.me ? "Your best still stands" : "Land a hit to join the rankings";
      return;
    }
    round.ticket = data.ticket;
    entry.hidden = false;
    $("sharing").textContent = timed
      ? "Post your name and time publicly"
      : "Post your name and score publicly";
    input.value = data.me?.name || lastTag;
    typed();
    if (!round.touch && !document.body.classList.contains("controller")) {
      input.focus({ preventScroll: true });
      input.select();
    }
  }
  function cycle(dir) {
    const ids = Object.keys(courses);
    course = ids[(ids.indexOf(course) + dir + ids.length) % ids.length];
    sound("select");
    refresh();
  }
  $("priorCourse").onclick = () => cycle(-1);
  $("nextCourse").onclick = () => cycle(1);
  $("boardTime").onclick = () => {
    night = !night;
    cycle(0);
  };
  $("playCourse").onclick = () =>
    play({ mode: course === "forest" ? "hunt" : course, forest: course === "forest", night });

  function typed() {
    const text = playerName(input.value, true);
    if (input.value !== text) {
      const pos = playerName(input.value.slice(0, input.selectionStart), true).length;
      input.value = text;
      input.setSelectionRange(pos, pos);
    }
    $("saveScore").disabled = !playerName(text);
  }
  input.addEventListener("input", (ev) => {
    if (!ev.isComposing) typed();
  });
  input.addEventListener("compositionend", typed);
  input.addEventListener("keydown", (ev) => {
    if (ev.repeat && ev.key.length === 1) ev.preventDefault();
  });
  async function saveEntry() {
    const name = playerName(input.value);
    if (!round || entry.hidden || !name) return;
    const current = round;
    entry.hidden = true;
    $("resume").focus({ preventScroll: true });
    $("rankNote").textContent = "Posting score…";
    const posted = await shared(course, night, {
      action: "post",
      ticket: current.ticket,
      name,
      value: current.value,
      ...current.flight,
    });
    if (current !== round) return;
    if (!posted?.me) {
      $("rankNote").textContent = "Post unconfirmed · Check your connection and cookies";
      entry.hidden = false;
      return;
    }
    lastTag = posted.me.name;
    write("playerName", lastTag);
    display(posted);
    $("rankNote").textContent = posted.improved
      ? posted.me.rank === 1
        ? "World record!"
        : "Personal best posted"
      : "Your best still stands";
    if (posted.improved) {
      sound("record", { first: posted.me.rank === 1 });
      if (!reduced())
        $("myRecord").animate?.([{ backgroundColor: "#ffdf9780" }, { backgroundColor: "#32645e44" }], {
          duration: 550,
          easing: "ease-out",
        });
    }
  }
  $("saveScore").onclick = saveEntry;
  function show(mode, run, touch) {
    if (!web) return;
    course = courseOf(mode);
    night = mode.night;
    $("arcade").hidden = false;
    $("boardFilters").hidden = $("playCourse").hidden = !!run;
    round = run
      ? {
          touch,
          value: mark(run),
          flight: run.trial
            ? { splits: run.trial.splits.map((t) => Math.round(t * 100)), resets: run.trial.resets }
            : {},
        }
      : null;
    cursor = lastDirection = 0;
    refresh();
  }

  // Arrow keys and the D-pad edit a single character. Ordinary typing
  // and paste use the native field, including the mobile keyboard.
  function wheel(dx, dy) {
    const name = Array.from(input.value);
    cursor = Math.max(0, Math.min(nameLimit - 1, name.length, cursor + dx));
    if (dy) {
      const old = alphabet.indexOf(name[cursor]);
      const at = old < 0 ? (dy > 0 ? 0 : -1) : old + dy;
      name[cursor] = alphabet[(at + alphabet.length) % alphabet.length];
      input.value = name.join("");
      typed();
      sound("select");
    }
    input.focus({ preventScroll: true });
    const start = name.slice(0, cursor).join("").length;
    input.setSelectionRange(start, start + (name[cursor]?.length ?? 0));
  }
  function key(ev) {
    if (entry.hidden || ev.target !== input) return false;
    if (ev.isComposing) return true;
    if (ev.key === "Enter") {
      ev.preventDefault();
      saveEntry();
    } else if (ev.key === "ArrowUp" || ev.key === "ArrowDown") {
      ev.preventDefault();
      cursor = Math.min(nameLimit - 1, input.selectionStart);
      wheel(0, ev.key === "ArrowUp" ? 1 : -1);
    }
    return ev.key !== "Escape";
  }
  function pad({ tap, down, axes, dt }) {
    if (board && !scroll.hidden && Math.abs(axes[3]) > 0.35) scroll.scrollTop += axes[3] * dt * 460;
    if (board && !more.hidden && tap(5)) {
      loadMore();
      return true;
    }
    if (entry.hidden) return false;
    const x = Number(down(15)) - Number(down(14)) || (Math.abs(axes[0]) > 0.6 ? Math.sign(axes[0]) : 0);
    const y = Number(down(12)) - Number(down(13)) || (Math.abs(axes[1]) > 0.6 ? -Math.sign(axes[1]) : 0);
    const dir = x || 2 * y;
    repeat -= dt;
    if (dir && (dir !== lastDirection || repeat <= 0)) {
      wheel(x, x ? 0 : y);
      repeat = dir === lastDirection ? 0.13 : 0.38;
    }
    lastDirection = dir;
    if (tap(2)) {
      const chars = Array.from(input.value);
      chars.splice(Math.min(cursor, chars.length - 1), 1);
      input.value = chars.join("");
      typed();
      wheel(0, 0);
    }
    if (tap(0)) playerName(input.value) ? saveEntry() : wheel(0, 1);
    return true;
  }
  function close() {
    revision++;
    round = board = null;
  }
  return { show, key, pad, start, close, chase };
}
