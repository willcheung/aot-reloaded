import levi from "../../assets/vesper/levi.webp";
import hange from "../../assets/vesper/hange.webp";
import armin from "../../assets/vesper/armin.webp";
import breach from "../../assets/vesper/breach.webp";
import crossing from "../../assets/vesper/crossing.webp";
import dawn from "../../assets/vesper/dawn.webp";
import {
  chapters,
  campaignKey,
  currentChapter,
  mission,
  readCampaign,
  recordMission,
  cleared,
  availableScout,
} from "../game/campaign.mjs";
import { scouts } from "../game/scouts.mjs";
import { flightTime } from "../game/trial.mjs";
import { briefing, report } from "./reports.js";

const $ = (id) => document.getElementById(id);
const portraits = { Mikasa: dawn, Levi: levi, Hange: hange, Armin: armin };
const outcomes = [breach, crossing, dawn];
const icons = ["bolt", "bell", "blades"];

export function chronicle({ read, write, open, home, arcade, launch, device, interact, squad, hasLog }) {
  let book = readCampaign(read(campaignKey, null));
  let chosen = read("scout", "Mikasa");
  let index,
    outcome,
    persisted = true;
  const pilot = (i) => availableScout(book, chosen, i);
  for (const [name, url] of Object.entries(portraits))
    document.body.style.setProperty("--" + name, 'url("' + url + '")');

  function label() {
    const count = cleared(book);
    const next = chapters[currentChapter(book)];
    $("campaignTag").textContent = book.complete
      ? "Complete"
      : count || book.started
        ? "In progress"
        : "Start here";
    $("campaignNext").textContent =
      count +
      " / 3 complete   ·   " +
      (book.complete
        ? "All Scouts unlocked"
        : (book.started ? "Retry " : count ? "Next · " : "") + next.title);
    $("campaignLabel").textContent = book.complete
      ? "Replay missions"
      : book.started || count
        ? "Continue campaign"
        : "Start campaign";
    $("squadCount").textContent = count + 1 + " / 4 unlocked";
    for (const [i, bar] of [...$("routeProgress").children].entries())
      bar.classList.toggle("complete", i < count);
  }
  label();
  function store(updated) {
    if (updated === book) return;
    book = updated;
    persisted = write(campaignKey, book);
    label();
  }
  for (const [i, chapter] of chapters.entries()) {
    const item = document.createElement("button");
    item.innerHTML = '<b aria-hidden="true"></b><span>' + chapter.title + "<small></small></span>";
    item.onclick = () => {
      interact();
      show(i);
    };
    $("chapters").append(item);
  }

  function progress() {
    const count = cleared(book);
    for (const [i, item] of [...$("chapters").children].entries()) {
      const done = i < count;
      item.disabled = i > count;
      item.setAttribute("aria-pressed", i === index);
      item.classList.toggle("done", done);
      item.querySelector("b").innerHTML = done
        ? "✓"
        : '<svg><use href="#' + (item.disabled ? "padlock" : icons[i]) + '"/></svg>';
      item.querySelector("small").textContent = done
        ? "Completed · Replay"
        : item.disabled
          ? "Locked"
          : book.started
            ? "In progress"
            : count
              ? "Up next"
              : "Start here";
      item.title = item.disabled ? "Finish " + chapters[i - 1].title + " first" : chapters[i].task;
    }
  }

  function paint() {
    const chapter = chapters[index];
    const after = outcome && !outcome.lost;
    const replay = index < cleared(book);
    const info = outcome || briefing(index, book, device());
    const art = $("chapterArt");
    const picture = after ? outcomes[index] : portraits[chapter.speaker];
    if (art.getAttribute("src") !== picture) art.src = picture;
    art.classList.toggle("finale", !!after && index === 2);
    $("chronicle").classList.toggle("still", device().reduced);
    const heading = outcome?.rematch
      ? "Rematch   ·   6 rings"
      : outcome
        ? outcome.lost
          ? "Mission failed"
          : index === 2
            ? "Campaign complete"
            : "Mission complete"
        : (replay ? "Replay" : "Mission") + " " + (index + 1) + " / 3   ·   " + chapter.task;
    $("missionArea").textContent = heading + "   /   " + chapter.place;
    $("missionTitle").textContent = info.title || chapter.title;
    $("dispatch").textContent = info.text;
    $("taskIcon").setAttribute("href", "#" + icons[index]);
    $("order").textContent = info.order;
    $("reward").textContent = info.reward;
    const split = info.split;
    $("raceTimes").hidden = !split;
    $("task").classList.toggle("photoFinish", !!split && split.gap <= 0);
    if (split) {
      const time = (n) => (n / 1000).toFixed(3);
      $("raceTimes").textContent =
        "Ring 6   ·   " +
        pilot(index).name +
        " " +
        time(split.time) +
        "   /   Levi " +
        time(split.rival) +
        "   /   Best " +
        time(info.best);
    }
    $("rematchStory").hidden = index !== 0 || !replay;
    $("rematchStory").textContent = info.rematch ? "Race again" : "Rematch Levi";
    $("rematchStory").title = "Six rings only · No change to campaign progress";
    $("retryStory").textContent = split ? "Replay 20" : "Replay";
    $("deployStory").querySelector("span").textContent = !outcome && replay ? "Replay mission" : info.action;
    $("retryStory").hidden = !after || info.rematch;
    $("storyScout").hidden = !!after;
    $("storyScout").querySelector("b").textContent = "Play as " + pilot(index).name;
    $("reportLog").hidden = !outcome || !hasLog();
    const member = scouts[index + 1];
    $("recruit").hidden = !after || info.rematch;
    $("recruit").querySelector("i").dataset.scout = member.name;
    $("recruit").querySelector("span").textContent =
      member.name + (outcome?.earned ? " unlocked" : " available") + " · View roster";
    const best = [
      book.flight && "Best " + flightTime(book.flight / 100),
      book.saved !== null && "Best " + book.saved + " / 300 saved",
      "All Scouts home",
    ][index];
    const selected = pilot();
    $("saveStatus").textContent = !persisted
      ? "Progress kept for this session only"
      : info.rematch
        ? (info.improved ? "New personal best   ·   " : "") + "Campaign and shield unchanged"
        : split
          ? "6-ring rematch   ·   " + info.coaching
          : after
            ? "Saved on this device · Best results kept"
            : outcome
              ? "Retry from the start of this mission"
              : pilot(index) !== selected
                ? selected.name + " is on support duty · " + pilot(index).name + " leads"
                : replay
                  ? best + " · Replaying keeps your progress"
                  : book.started
                    ? "Started · Restart from the beginning"
                    : "Complete to unlock " + member.name;
    progress();
  }
  function show(i, result = null) {
    index = i ?? currentChapter(book);
    outcome = result;
    open();
    paint();
    $("chronicle").scrollTop = 0;
    $("deployStory").focus({ preventScroll: true });
  }
  function start(rematch = false) {
    const next = mission(book, index, rematch);
    if (!next) return;
    if (index === cleared(book) && !book.started) store({ ...book, started: true });
    outcome = null;
    launch(next, pilot(index).name);
  }
  $("chronicle").addEventListener("keydown", (event) => {
    if (event.repeat && event.key === "Enter") event.preventDefault();
  });
  $("deployStory").onclick = () => {
    interact();
    if (!outcome || outcome.lost) start();
    else if (index < 2) show(index + 1);
    else arcade();
  };
  $("rematchStory").onclick = () => {
    interact();
    start(true);
  };
  $("retryStory").onclick = () => {
    interact();
    start();
  };
  $("backTitleStory").onclick = () => {
    interact();
    home();
  };
  $("storyScout").onclick = () => squad(index, pilot(index));
  $("recruit").onclick = () => squad(undefined, scouts[index + 1]);

  function finish(g) {
    const count = cleared(book);
    if (!g.story.rematch) store(recordMission(book, g));
    const result = report(g, book);
    if (result.split) {
      const key = "flare." + g.p.scout.name;
      const best = read(key, null);
      const prior = Number.isSafeInteger(best) && best > 0 ? best : Infinity;
      result.best = Math.min(prior, result.split.time);
      result.improved = result.best < prior;
      if (result.improved && !write(key, result.best)) persisted = false;
    }
    show(g.story.index, { ...result, earned: cleared(book) > count });
  }
  function equip(name) {
    chosen = availableScout(book, name).name;
    write("scout", chosen);
  }
  return { show, finish, start, paint, pilot, equip, unlocked: () => cleared(book) };
}
