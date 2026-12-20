import { loadTextures, portraitTile } from "./render/assets.js";
import { roster, cast } from "./characters/blueprints.mjs";
import { viewport } from "./render/engine.js";
import { controller } from "./ui/input.mjs";
import { menuNavigation } from "./ui/padmenu.js";
import { leaderboard } from "./ui/leaderboard.js";
import { HUD } from "./ui/hud.js";
import { sightline } from "./ui/sightline.mjs";
import { bodyAim } from "./ui/body-aim.mjs";
import { cycleTrack, trainingMenu, trainingSettings, practiceResult } from "./ui/school.js";
import { drawingDesk } from "./ui/drawing.js";
import { gallery } from "./ui/gallery.js";
import { equip, drawingForm } from "./game/forge.mjs";
import { Run } from "./simulation.mjs";
import { moves } from "./game/skills.mjs";
import { resupply, quota, stores } from "./game/swarm.mjs";
import { audio, sound, mute, muted, music, breeze } from "./audio/sound.js";
import { prepareScore, chooseTrack, useDefault } from "./audio/score.js";
import { openingNumber, nextOpening, openingsAvailable } from "./audio/openings.js";
import { flightTime, medal, recordFor } from "./game/trial.mjs";
import { gates, lengthMetres, featherCount } from "./world/woodland.mjs";
const $ = (id) => document.getElementById(id);
const canvas = $("game"),
  body = document.body;
const supportsTouch = navigator.maxTouchPoints > 0 || matchMedia("(pointer:coarse)").matches;
let touch = supportsTouch && !matchMedia("(pointer:fine)").matches;
const gameUI = HUD();
// The walkthrough opens a normal daylight hunt. Only preselect the menu on
// load, without changing saved controls or starting a run from a link.
const legCombo = location.hash === "#leg-combo";
const guardBreak = location.hash === "#guard-break";
const practice = location.hash === "#air-drills" ? "air" : location.hash === "#blade-drills" ? "blade" : "";
const mode = {
  start: guardBreak ? 3 : 0,
  rival: guardBreak ? 0 : 3,
  night: false,
  mode: practice ? "trial" : legCombo || guardBreak ? "hunt" : "swarm",
  practice,
  forest: false,
};
const prefs = {
  quality: touch ? 1 : 0,
  reduced: matchMedia("(prefers-reduced-motion:reduce)").matches,
  hints: true,
  grappleAssist: true, // Which target the primary line catches
  hookAssist: true, // Camera framing after the catch (saved under the original name)
  assisted: true,
  lookSpeed: 100,
  invertY: false,
  ghost: true,
  mute: false,
  music: true,
  openings: openingsAvailable(),
  volume: 80,
};
let customSong = "";
let world,
  inputs,
  run,
  desk,
  viewer,
  state = "loading",
  view = "",
  previous = "",
  dirty = true;
let t = 1.78,
  last = 0,
  lastMenu = 0;
const navigate = menuNavigation();
const speed = [1, 0.837, 0.697],
  qualityNames = ["High", "Balanced", "Low"];
function saved(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem("bellfall.2." + key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem("bellfall.2." + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
const scores = leaderboard({
  read: saved,
  write: save,
  sound,
  reduced: () => prefs.reduced,
  play(selection) {
    mode.practice = "";
    Object.assign(mode, selection);
    displayMenu();
    begin();
  },
});
const getMode = () => mode.mode === "clash";
const inGlade = () => mode.mode === "hunt" && mode.forest;
const recordKey = () => "elderwood.1." + (mode.night ? "night" : "day");
const bestTrial = () => recordFor(saved(recordKey(), null));
const ghostKey = () => recordKey() + ".ghost";
function savedFlight(best) {
  if (!best) return null;
  const flight = saved(ghostKey(), null);
  return flight?.time === best.at(-1) && typeof flight?.path === "string" ? flight : null;
}
function listen() {
  if (!muted) {
    try {
      audio();
    } catch {}
  }
}
function show(id, on) {
  $(id).hidden = !on;
}
function on(id, f) {
  let button = $(id);
  button.addEventListener("click", (e) => {
    e.preventDefault();
    f(e);
  });
}
function change(next) {
  scores.close();
  state = next;
  body.dataset.screen = next;
  const menu = next === "menu",
    play = next === "play";
  show("menu", menu);
  show("toolbar", menu);
  show("panel", next === "panel");
  show("gallery", next === "gallery");
  show("hud", play);
  if (!play) breeze(0);
  inputs?.clear();
  inputs?.pointer.screen(play);
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  dirty = true;
}
function resize() {
  if (!world) return;
  world.resize(speed[prefs.quality]);
  dirty = true;
}
function songLabels() {
  const compilation = prefs.openings && openingsAvailable();
  $("songName").textContent = customSong || (compilation ? "AoT · Openings 1–9" : "Bells of Vesper");
  $("songStatus").textContent = customSong
    ? "This session only"
    : compilation
      ? "Opening " + openingNumber() + " / 9"
      : prefs.openings
        ? "AAC unavailable"
        : "Original battle score";
  const selector = $("defaultSong");
  selector.disabled = !customSong && !openingsAvailable();
  selector.title = selector.disabled
    ? "Original battle score"
    : customSong
      ? "Restore soundtrack"
      : "Switch soundtrack";
  show("nextOpening", !customSong && compilation);
}
function settings() {
  save("settings", prefs);
  music(prefs.music, prefs.volume / 100);
  if (prefs.music && !muted) prepareScore();
  $("musicSetting").lastElementChild.textContent = prefs.music ? "On" : "Off";
  $("musicVolume").lastElementChild.textContent = prefs.volume + "%";
  $("quality").lastElementChild.textContent = qualityNames[prefs.quality];
  $("motion").lastElementChild.textContent = prefs.reduced ? "Off" : "On";
  $("tipsToggle").lastElementChild.textContent = prefs.hints ? "On" : "Off";
  trainingSettings(mode, prefs);
  $("lookSpeed").lastElementChild.textContent = prefs.lookSpeed + "%";
  $("invertY").lastElementChild.textContent = prefs.invertY ? "On" : "Off";
  $("invertY").setAttribute("aria-pressed", prefs.invertY);
  $("paceGhost").lastElementChild.textContent = prefs.ghost ? "On" : "Off";
  $("paceGhost").setAttribute("aria-pressed", prefs.ghost);
  if (run) run.p.hookAssist = !!run.practice || prefs.hookAssist;
  $("soundSetting").lastElementChild.textContent = muted ? "Off" : "On";
  $("audio")
    .querySelector("use")
    .setAttribute("href", muted ? "#quiet" : "#volume");
  $("audio").title = muted ? "Enable sound" : "Mute sound";
  $("audio").setAttribute("aria-label", $("audio").title);
}
function toggleMute() {
  mute();
  prefs.mute = muted;
  listen();
  settings();
  if (!muted) sound("select");
}
function rival(dir) {
  do {
    mode.rival = (mode.rival + dir + roster.length) % roster.length;
  } while (mode.rival === mode.start);
  displayMenu();
}
function displayMenu() {
  const clash = getMode();
  const swarm = mode.mode === "swarm";
  const trial = mode.mode === "trial";
  const ent = roster[mode.start];
  $("padLegend").textContent = trial
    ? "LT / RT   Course   ·   LB / RB   Daylight   ·   Start   Play"
    : "LB / RB   Titan   ·   X   Mode   ·   Y   Inspect   ·   Start   Play";
  $("hunt").setAttribute("aria-pressed", mode.mode === "hunt");
  $("trial").setAttribute("aria-pressed", trial);
  $("locationName").textContent = trial ? "Elderwood" : "Vesper Ward";
  show("locationName", mode.mode !== "hunt");
  show("terrain", mode.mode === "hunt");
  $("ward").setAttribute("aria-pressed", !mode.forest);
  $("elderwood").setAttribute("aria-pressed", mode.forest);
  show("faces", !trial);
  show("course", trial);
  $("swarm").setAttribute("aria-pressed", swarm);
  $("clash").setAttribute("aria-pressed", clash);
  $("selection").textContent = ent.name + " Titan";
  $("firstLabel").textContent = clash ? "Your Titan" : swarm ? "Final wave boss" : "First target";
  $("rivalName").textContent = roster[mode.rival].name + " Titan";
  for (let [i, b] of [...$("faces").children].entries()) b.setAttribute("aria-pressed", i === mode.start);
  show("versus", clash);
  const notes = {
    attack: "Close the gap and chain punches. Finish with a sweeping grab to send your rival flying.",
    female: "Step in and use a spinning kick. The arc can catch a rival circling behind you.",
    armored: "Start your shoulder rush a few strides away. Use the momentum to close the gap.",
    jaw: "Pounce from a crouch, then use your speed to get clear of the counterattack.",
    beast: "Dodge backward to make room for a boulder throw. Your aim locks during the wind-up.",
    colossal: "Let your rival close in. A cloud of scalding steam hits in every direction.",
    war: inputs?.usingPad()
      ? "Press Y to draw your own creation. Cycle forms with LB or RB and cast with RT."
      : touch
        ? "Tap Forge to draw your own creation or choose one of four forms. Use Skill to cast it."
        : "Press R to draw your own creation, or 1–4 to choose a form. Use Space to cast it.",
  };
  // Lead with the entire first pass. The same two actions work for
  // every Titan and neither requires a special or a change of target.
  const pad = inputs?.usingPad();
  const grapple = pad ? "RT" : touch ? "Hook" : "Space";
  const strike = pad ? "press X" : touch ? "tap Strike" : "click";
  const firstCut = prefs.grappleAssist
    ? prefs.assisted
      ? "Hold " + grapple + " and " + strike + " on blue."
      : "Aim at a Titan, hold " + grapple + " and " + strike + " on blue."
    : "Hold " + grapple + " on scenery and " + strike + " on blue.";
  $("description").textContent = clash
    ? notes[ent.id]
    : swarm
      ? mode.night
        ? "Protect the bell against three faster waves. The boss takes an extra hit at night."
        : "Defend the bell for three waves. " + firstCut
      : mode.night
        ? "Defeat all seven before the clock runs out. Each Titan needs an extra strike at night."
        : "Hunt all seven Titans. " + firstCut;
  $("dayTime").querySelector("span").textContent = mode.night ? "Nightfall" : "Daylight";
  $("dayTime")
    .querySelector("use")
    .setAttribute("href", mode.night ? "#moon" : "#sun");
  $("dayTime").title = mode.night ? "Switch to daylight" : "Switch to nightfall for a harder fight";
  $("dayTime").setAttribute("aria-label", $("dayTime").title);
  $("launchLabel").textContent = clash ? "Begin clash" : swarm ? "Defend the bell" : "Begin hunt";
  if (inGlade())
    $("description").textContent = mode.night
      ? "Hunt seven Titans by moonlight. Use the trees for cover and finish before time runs out."
      : "Hunt seven Titans in the forest. " + firstCut;
  if (mode.mode === "hunt" && (ent.id === "armored" || ent.id === "colossal")) {
    const part = pad ? "D-pad right" : touch ? "Tap Nape" : "Press T";
    $("description").textContent = part + " to target a leg. Topple this Titan before the final nape cut.";
    if (guardBreak && ent.id === "armored" && !mode.forest && !mode.night) {
      $("description").textContent = prefs.grappleAssist
        ? `Hold ${grapple} and ${strike} on blue. ${part} for the guarding arm, then again for the weak leg.`
        : "For the guard break, turn on Grapple assist in Pause. Your hook currently catches scenery only.";
    }
    if (prefs.assisted && prefs.grappleAssist)
      $("description").textContent =
        firstCut +
        (mode.forest
          ? " Topple this Titan before the final nape cut."
          : " Your Scout targets the guarding arm, then the weak leg.");
  }
  if (legCombo && mode.mode === "hunt" && ent.id === "attack" && !mode.forest && !mode.night) {
    const select = pad ? "D-pad right" : touch ? "Nape" : "T";
    const chooseLeg =
      prefs.assisted && !pad && !touch ? "Hover over a leg" : "Tap " + select + " for the leg";
    $("description").textContent = prefs.grappleAssist
      ? `${chooseLeg}. Hold ${grapple} and ${strike} on blue. Two leg hits, then the nape.`
      : "For the leg combo, turn on Grapple assist in Pause. Your hook currently catches scenery only.";
  }
  if (trial) {
    const best = bestTrial();
    $("selection").textContent = lengthMetres + " m";
    $("firstLabel").textContent = gates.length + " gates";
    $("recordTime").textContent = best ? flightTime(best.at(-1)) : "—";
    show("paceGhost", !!savedFlight(best));
    $("description").textContent = mode.night
      ? "Boost when a ring turns gold. Steer through the eight feathers for a burst of speed."
      : "Swing through the forest. Boost as each ring turns gold to beat your best time.";
    $("dayTime").title = mode.night ? "Switch to daylight" : "Switch to narrower gates at night";
    $("dayTime").setAttribute("aria-label", $("dayTime").title);
    $("launchLabel").textContent = "Begin trial";
  } else if (
    !clash &&
    !swarm &&
    !mode.forest &&
    prefs.assisted &&
    prefs.grappleAssist &&
    !touch &&
    !pad &&
    !mode.night &&
    !legCombo &&
    ent.id !== "armored" &&
    ent.id !== "colossal"
  ) {
    $("description").textContent = firstCut + " Hover over a limb to aim.";
  }
  trainingMenu(mode);
  trainingSettings(mode, prefs);
  world.world.lighting(mode.practice ? false : mode.night);
  dirty = true;
}
function choose(index) {
  mode.start = index;
  if (mode.rival === index) rival(1);
  displayMenu();
}
function interaction() {
  listen();
  sound("select");
}
function initMenu() {
  const faces = $("faces");
  for (let [i, spec] of roster.entries()) {
    const item = document.createElement("button");
    let label = spec.name + " Titan";
    item.setAttribute("aria-label", label);
    item.title = label + " · " + spec.move;
    item.append(portraitTile(cast[spec.id]));
    item.addEventListener("click", () => {
      interaction();
      choose(i);
    });
    faces.append(item);
  }
  for (const name of ["hunt", "swarm", "clash", "trial"])
    on(name, () => {
      interaction();
      if (mode.mode !== name) mode.practice = "";
      mode.mode = name;
      displayMenu();
    });
  for (const name of ["ward", "elderwood"])
    on(name, () => {
      interaction();
      mode.forest = name === "elderwood";
      displayMenu();
    });
  for (const button of $("tracks").children)
    button.addEventListener("click", () => {
      interaction();
      mode.practice = button.dataset.course;
      displayMenu();
    });
  on("otherLesson", () => {
    if (!run?.practice) return;
    mode.practice = run.practice.id === "air" ? "blade" : "air";
    displayMenu();
    begin();
  });
  on("paceGhost", () => {
    interaction();
    prefs.ghost = !prefs.ghost;
    settings();
  });
  for (const [i, item] of stores.entries()) {
    const button = document.createElement("button");
    button.id = "supply" + i;
    button.innerHTML =
      "<kbd>" +
      (i + 1) +
      "</kbd><span><strong>" +
      item.title +
      "</strong><small>" +
      item.detail +
      "</small></span>";
    button.addEventListener("click", () => deploy(i));
    $("kits").append(button);
  }
  on("prevRival", () => {
    interaction();
    rival(-1);
  });
  on("nextRival", () => {
    interaction();
    rival(1);
  });
  on("dayTime", () => {
    interaction();
    mode.night = !mode.night;
    displayMenu();
  });
  on("start", begin);
  on("full", async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      show("full", false);
    }
  });
  if (!document.fullscreenEnabled) show("full", false);
  on("audio", toggleMute);
  on("soundSetting", toggleMute);
  on("musicSetting", () => {
    prefs.music = !prefs.music;
    settings();
  });
  on("musicVolume", () => {
    prefs.volume = (prefs.volume % 100) + 20;
    prefs.music = true;
    settings();
  });
  const picker = $("songFile");
  on("chooseSong", () => picker.click());
  picker.addEventListener("change", async () => {
    const file = picker.files?.[0];
    if (!file) return;
    picker.value = "";
    $("chooseSong").disabled = true;
    $("songStatus").textContent = "Loading audio…";
    try {
      if (!(await chooseTrack(file))) return;
      customSong = file.name;
      songLabels();
      prefs.music = true;
      settings();
    } catch {
      $("songStatus").textContent = "Cannot play file. Try MP3 or WAV.";
    } finally {
      $("chooseSong").disabled = false;
    }
  });
  on("defaultSong", () => {
    if (!customSong) prefs.openings = !prefs.openings;
    customSong = "";
    useDefault(prefs.openings);
    songLabels();
    settings();
  });
  on("nextOpening", () => {
    nextOpening();
    songLabels();
    prefs.music = true;
    settings();
  });
  on("quality", () => {
    prefs.quality = (prefs.quality + 1) % speed.length;
    settings();
    resize();
  });
  on("motion", () => {
    prefs.reduced = !prefs.reduced;
    settings();
    dirty = true;
  });
  on("lookSpeed", () => {
    interaction();
    prefs.lookSpeed = prefs.lookSpeed === 150 ? 50 : prefs.lookSpeed + 25;
    settings();
  });
  on("invertY", () => {
    interaction();
    prefs.invertY = !prefs.invertY;
    settings();
  });
  on("pilotMode", () => {
    interaction();
    prefs.assisted = !prefs.assisted;
    if (run && !run.you && !run.trial) {
      run.assisted = prefs.assisted;
      run.p.aim = null;
    }
    settings();
    if (!run) displayMenu();
  });
  on("hookAssist", () => {
    interaction();
    prefs.hookAssist = !prefs.hookAssist;
    settings();
  });
  on("tipsToggle", () => {
    prefs.hints = !prefs.hints;
    settings();
  });
  for (let id of ["learn", "instructions"]) on(id, () => page("guide"));
  for (let id of ["settings", "preferences"]) on(id, () => page("options"));
  on("pauseGame", pause);
  for (const id of ["freeLook", "lookHint"]) on(id, toggleFreeLook);
  for (const id of ["grappleAssist", "assistHint"]) on(id, toggleGrapple);
  viewer = gallery({
    select: (i) => {
      interaction();
      choose(i);
    },
    exit: () => {
      interaction();
      home();
    },
    touch,
    imprint: () => drawingForm(saved("drawing", null)),
    onChange: () => {
      dirty = true;
    },
  });
  on("inspect", inspect);
  on("scores", () => {
    interaction();
    page("scores");
  });
  on("forgeOpen", openForge);
  desk = drawingDesk({
    touch,
    select(index, drawing) {
      if (state !== "panel" || view !== "forge") return;
      if (!equip(run.you, index, drawing)) return;
      if (index === 4) save("drawing", drawing.strokes);
      interaction();
      back();
    },
  });
  on("quit", home);
  on("resume", back);
  on("restart", begin);
  if (supportsTouch) {
    // A touchscreen laptop may launch one run with a mouse and the next
    // by tapping. Decide at the title, before requesting pointer lock.
    function titleInput(fingers) {
      if (state !== "menu" || touch === fingers) return;
      touch = fingers;
      body.classList.toggle("touch", touch);
      displayMenu();
    }
    window.addEventListener("pointerdown", (event) => titleInput(event.pointerType !== "mouse"), true);
    window.addEventListener(
      "keydown",
      (event) => {
        if (event.code === "Enter" || event.code === "Space") titleInput(false);
      },
      true,
    );
    body.addEventListener(
      "touchend",
      (e) => {
        const b = e.target.closest("button");
        if (!b || b.closest("#touch") || !e.cancelable) return;
        const r = b.getBoundingClientRect(),
          pt = e.changedTouches[0];
        if (pt.clientX < r.left || pt.clientX > r.right || pt.clientY < r.top || pt.clientY > r.bottom)
          return;
        e.preventDefault();
        b.click();
      },
      { passive: false },
    );
  }
}
function inspect() {
  interaction();
  viewer.reset(mode.start);
  change("gallery");
  world.inspect(viewer.tick(0));
}
function home() {
  run = null;
  body.classList.remove("duel", "defending", "shifting", "racing");
  view = "";
  change("menu");
  displayMenu();
}
function begin() {
  listen();
  run = new Run({
    ...mode,
    assisted: prefs.assisted,
    intro: !prefs.reduced,
    splits: mode.mode === "trial" ? bestTrial() : null,
  });
  run.p.hookAssist = !!run.practice || prefs.hookAssist;
  if (!run.trial && !run.you) run.p.grappleAssist = !!run.practice || prefs.grappleAssist;
  if (run.swarm) run.swarm.drawing = drawingForm(saved("drawing", null));
  if (run.you?.id === "war") run.you.drawing = drawingForm(saved("drawing", null));
  change("play");
  scores.start(run);
  // Tracking leaves the pointer free for the skinned target. Manual aim
  // and racing still request capture directly from the launch gesture.
  if (
    !run.you &&
    !run.practice &&
    !touch &&
    !inputs.usingPad() &&
    (!run.assisted || !prefs.grappleAssist || !prefs.hookAssist)
  )
    inputs.pointer.setFree(true);
  world.launchGame(
    run,
    prefs.reduced,
    !run.practice && prefs.ghost && run.trial ? savedFlight(run.trial.record) : null,
  );
  gameUI.reset(run, touch);
  last = performance.now();
  drawRun(0);
}
function deploy(i) {
  if (state !== "panel" || view !== "stores" || !resupply(run, i)) return;
  interaction();
  change("play");
  world.launchGame(run, prefs.reduced);
  gameUI.reset(run, touch);
  last = performance.now();
  drawRun(0);
}
function guide() {
  let clash = getMode(),
    a = roster[mode.start];
  $("tip").textContent = clash
    ? "Close the gap and chain three punches. Use " +
      a.move.toLowerCase() +
      " when your special is ready. Guard softens a hit. A well-timed dash avoids it."
    : mode.mode === "hunt"
      ? "Strike on blue. Cut the guarding arm, then the same knee. Topple Armored and Colossal to finish."
      : "Strike on blue, parry on gold, dodge on red. Break a limb, then cut the nape for a bonus.";
  let list = touch
    ? clash
      ? [
          ["Move", "Push up to approach"],
          ["Punch", "Tap for a combo"],
          ["Skill", a.move],
          ["Guard", "Hold to block"],
          ["Dash", "Dodge an attack"],
        ]
      : [
          ["Move", "Steer hard sideways on release to flip"],
          [
            "Hook",
            mode.practice || prefs.grappleAssist
              ? "Hold to reel in. Release to coast"
              : "Hold to hook the surface in sight",
          ],
          ["Strike", "Tap on blue"],
          ["Swing", "Hook scenery to the left"],
          ["Dash", "Dodge or boost"],
          ["Jump", "Hold to rise, tap to wall kick"],
          ["Dive", "Hold to slide on landing"],
        ]
    : clash
      ? [
          ["W A S D", "Approach, strafe or retreat"],
          ["Click / J", "Punch and chain hits"],
          ["Space / K", a.move],
          ["C", "Hold to guard"],
          ["Shift", "Dodge"],
          ["Esc / P", "Pause"],
        ]
      : [
          [
            "Space",
            mode.practice || prefs.grappleAssist
              ? "Hold to grapple a Titan or scenery"
              : "Hold to grapple an exact surface",
          ],
          ["Left click / J", "Strike"],
          ["W A S D", "Run. Steer sideways on release to flip"],
          ["Q / E", "Left hook / right hook, one swing per press"],
          ["C", "Jump or wall kick. Hold to rise"],
          ["X", "Dive and hold to slide on landing"],
          ["Shift", "Dash in the direction you steer"],
          ["F", "Toggle free look"],
          ["G", "Toggle grapple assist for Space"],
          ["Esc / P", "Pause"],
        ];
  let forge = clash && a.id === "war";
  if (forge)
    list.splice(
      2,
      1,
      ...(touch
        ? [
            ["Forge", "Choose or draw a creation"],
            ["Skill", "Cast the current creation"],
          ]
        : [
            ["R", "Open the forge and draw"],
            ["1–4 / 5", "Presets or saved drawing"],
            ["Q / E", "Cycle creations"],
            ["Space / K", "Cast the current creation"],
          ]),
    );
  if (inputs.usingPad()) {
    list = clash
      ? [
          ["Left stick", "Approach, strafe or retreat"],
          ["X", "Punch and chain hits"],
          ["RT", forge ? "Cast the chosen creation" : a.move],
          ["A", "Hold to guard"],
          ["B", "Dodge"],
          ["Start", "Pause"],
        ]
      : [
          ["Left stick", "Steer hard sideways on release to flip"],
          [
            "RT",
            mode.practice || prefs.grappleAssist
              ? "Hold to grapple a Titan or scenery"
              : "Hold to grapple an exact surface",
          ],
          ["X", "Strike"],
          ["LB / RB", "Left hook / right hook, one swing per press"],
          ["B", "Dash"],
          ["A", "Jump, hold to rise, tap near a wall to rebound"],
          ["R3", "Dive and hold to slide on landing"],
          ["Y", "Toggle free look with the right stick"],
          ["Start", "Pause to change camera and assist"],
        ];
    if (forge) list.splice(3, 0, ["LB / RB", "Cycle creations"], ["Y", "Open Forge and draw"]);
  }
  if (mode.mode === "swarm") {
    list.push(
      inputs.usingPad()
        ? ["D-pad ← →", "Switch target"]
        : touch
          ? ["Target", "Switch to another Titan"]
          : ["R / wheel", "Switch target"],
      [inputs.usingPad() ? "D-pad ↑" : touch ? "Shift" : "V", "War Hammer once per run"],
    );
  }
  const fighting = mode.mode === "hunt" || mode.mode === "swarm" || mode.practice === "blade";
  if (fighting) {
    const swarm = mode.mode === "swarm";
    const key = inputs.usingPad()
      ? swarm
        ? "View"
        : "D-pad ← →"
      : touch
        ? "Nape ›"
        : swarm
          ? "T"
          : "T / wheel";
    list.splice(3, 0, [
      key,
      touch && !inputs.usingPad() ? "Tap under HP to switch body part" : "Target legs, arms, face or nape",
    ]);
    if (!swarm && !inputs.usingPad() && !touch) list.splice(4, 0, ["R", "Return to nape"]);
    if (run?.assisted ?? (prefs.assisted || !!mode.practice)) {
      if (!inputs.usingPad() && !touch) list[1][1] = "Hover to aim. Strike on blue";
      const move = list.find((row) => row[0] === "Move" || row[0] === "Left stick" || row[0] === "W A S D");
      if (move) move[1] = "Steer sideways on a fast line to flip";
      $("tip").textContent = "Hold the grapple. Strike on blue. Your Scout picks an opening unless you aim.";
    }
  }
  if (mode.mode === "trial" && !fighting) {
    const pad = inputs.usingPad();
    $("tip").textContent = mode.night
      ? "Steer left or right to collect eight feathers inside the rings. Each gives you a tailwind for the next turn."
      : "Pass through all 20 rings in order. The clock starts when you move. Chain gold boosts for extra speed.";
    list = [
      [pad ? "RT" : touch ? "Hook" : "Space", "Hold to reel toward each ring"],
      [pad ? "X" : touch ? "Boost" : "Click / J", "Tap as the ring turns gold"],
      [pad ? "Left stick" : touch ? "Move" : "W A S D", "Push forward for speed, steer to turn"],
      [pad ? "A / R3" : touch ? "Jump / Dive" : "C / X", "Rise or dive when off the line"],
      [pad ? "B" : touch ? "Dash" : "Shift", "Dash in the direction you steer"],
      [pad ? "LB / RB" : touch ? "Tree" : "Q / E", "Grapple a tree to the side"],
      [pad ? "D-pad ← →" : touch ? "Reset" : "R", "Return to the last gate (+1.5 s)"],
    ];
    if (!touch && !pad) list.push(["G / MMB", "Hold to anchor to the bark under the reticle"]);
    if (!touch) list.push([pad ? "Y" : "F", "Switch free look and tracking"]);
    if (mode.practice === "air") {
      $("tip").textContent =
        "Follow each cue. Keep the line held while you steer to spin, dash to dodge, then boost on gold. Let go briefly to glide.";
      list[6][1] = "Reset at the last gate. Keep your progress.";
    }
  } else if (!clash) {
    const pad = inputs.usingPad();
    for (const [i, move] of moves.entries()) {
      const label = pad ? move.pad + " · " : touch ? "" : i + 1 + " · ";
      list.push([label + move.name, move.detail + "  ·  " + move.gas + " gas"]);
    }
    $("tip").textContent += " Tap a special again to cancel.";
  }
  if (!clash && touch && !inputs.usingPad())
    list.push(["Swipe", run?.p.free ? "Aim the camera" : "Look around until you release"]);
  if (!clash)
    list.push([inputs.usingPad() ? "Hold View" : touch ? "Refill gas" : "B", "Use the spare at the marker"]);
  let root = $("bindings");
  root.replaceChildren();
  for (let [k, v] of list) {
    let dt = document.createElement("dt"),
      dd = document.createElement("dd");
    dt.textContent = k;
    dd.textContent = v;
    root.append(dt, dd);
  }
  $("tip2").textContent = clash
    ? "Watch the warning bar. Dodge just before an attack lands. Leave a little stamina for a retreat."
    : "Gold ring for a Titan, cyan diamond for scenery. Release to coast. Press again for a new line. Dodge on red.";
  if (mode.mode === "swarm")
    $("tip2").textContent =
      "Two ✦ cuts per wave restore 8 bell HP and earn 475 pts. Shift at 12 charges. ✦ counts twice.";
  if (mode.mode === "trial")
    $("tip2").textContent =
      "Beat 30 seconds for bronze, 22 for silver and 18 for gold. Nightfall has smaller rings and its own record.";
  if (!clash && !forge)
    $("tip2").textContent +=
      " One gas refill " +
      (mode.mode === "trial"
        ? "below gate 10."
        : inGlade()
          ? "in the starting clearing."
          : "below the launch roof.");
  if (forge) {
    $("tip").textContent =
      "Raise a spire, trap your rival in winding briars, build a shield or call down a crystal storm. You can also draw a shape of your own.";
    $("tip2").textContent =
      "A tall drawing launches your rival, a wide one pushes them back and a compact one pins them. The forge pauses the fight.";
  }
  if (mode.practice)
    $("tip2").textContent =
      mode.practice === "air"
        ? "No timer or penalties. Complete the moves and cross another gate. One gas refill below gate 10."
        : "Unranked practice. Break the guard, drop the knee and finish at the nape. One gas refill below the launch roof.";
}
function openForge() {
  if (state !== "play" || run.you?.id !== "war" || run.next) return;
  page("forge");
  desk.open(run.you);
}
function scoutControls() {
  const { free, grappleAssist } = run.p;
  show("grappleAssist", !run.trial);
  for (const [id, enabled] of [
    ["freeLook", free],
    ["grappleAssist", grappleAssist],
  ]) {
    $(id).setAttribute("aria-checked", enabled);
    $(id).lastElementChild.textContent = enabled ? "On" : "Off";
  }
  $("cameraMode").textContent = free
    ? "Aim the camera yourself"
    : run.trial
      ? "Follow the next gate"
      : "Track the current Titan";
  $("grappleMode").textContent = grappleAssist ? "Snap to Titans or scenery" : "Exact surfaces only";
}
function toggleFreeLook() {
  if (!run || run.you) return;
  if (touch || inputs.usingPad()) run.toggleLook();
  else inputs.pointer.setFree(!run.p.free);
  if (state === "panel") scoutControls();
}
function toggleGrapple() {
  if (!run || run.you || run.trial) return;
  run.p.grappleAssist = !run.p.grappleAssist;
  if (!run.practice) {
    prefs.grappleAssist = run.p.grappleAssist;
    save("settings", prefs);
  }
  // Refresh the preview before a Space press in the same frame. A cable
  // already in flight stays connected to its original anchor.
  sightline(run, world.cam);
  if (state === "play") run.emit("grappleMode");
  else scoutControls();
}
function page(next) {
  if (state !== "panel") previous = state;
  view = next;
  change("panel");
  let pause = next === "pause",
    result = next === "result";
  const camp = next === "stores";
  show("stores", camp);
  show("resume", !camp);
  if (camp) {
    const s = run.swarm;
    $("summary").textContent =
      "Bell " +
      s.strength +
      "   ·   Health " +
      run.p.health +
      "   ·   " +
      s.precise +
      " perfect " +
      (s.precise === 1 ? "cut" : "cuts");
    for (const [i, btn] of [...$("kits").children].entries()) {
      const existing = i > 0 && s.ranks[i] > 0;
      btn.querySelector("strong").textContent = stores[i].title + (existing ? " II" : "");
      btn.querySelector("small").textContent = existing
        ? i === 1
          ? "Reel in 50% faster and use half the gas."
          : "Perfect cuts stun nearby street Titans for 4 seconds."
        : stores[i].detail;
    }
  }
  document.querySelector(".window").classList.toggle("workshop", next === "forge");
  $("panel").dataset.view = next;
  show("arcade", false);
  show("playCourse", false);
  show("workbench", next === "forge");
  show("guide", next === "guide");
  show("options", next === "options");
  if (next === "options") songLabels();
  show("result", result);
  show("pauseOptions", pause || result || camp);
  show("otherLesson", false);
  show("scoutControls", pause && !run.you);
  if (pause && !run.you) scoutControls();
  show("restart", pause);
  show("instructions", pause);
  show("preferences", pause);
  $("heading").textContent = {
    scores: "High scores",
    guide: "Field guide",
    forge: "The Forge",
    options: "Settings",
    pause: "Paused",
    stores: "Wave " + run?.swarm?.wave + " clear",
    result:
      run?.result === "won"
        ? "Victory"
        : run?.result === "breached"
          ? "Bell lost"
          : run?.result === "timeout"
            ? "Out of time"
            : "Defeat",
  }[next];
  $("subtitle").querySelector("span").textContent = camp
    ? "Choose a supply for wave " + (run.swarm.wave + 1)
    : (getMode()
        ? "Titan clash"
        : mode.mode === "swarm"
          ? "Swarm"
          : mode.mode === "trial"
            ? "Elderwood"
            : inGlade()
              ? "Elderwood hunt"
              : "Scout hunt") +
      "  ·  " +
      (mode.night ? "Nightfall" : "Daylight");
  $("resume").textContent = pause ? "Resume" : result ? "Play again" : "Back";
  if (next === "forge") {
    $("subtitle").querySelector("span").textContent = "War Hammer";
    $("resume").textContent = "Return to clash";
  }
  if (next === "guide") guide();
  if (run?.practice)
    $("subtitle").querySelector("span").textContent = run.trial ? "Air drills" : "Blade drills";
  if (result && run.practice) practiceResult(run);
  else if (result && run.trial) {
    const t = run.trial,
      lastBest = t.record?.at(-1),
      high = !lastBest || t.clock < lastBest;
    if (high) {
      // Splits are saved first so a full storage quota only costs the replay.
      save(recordKey(), t.splits);
      save(ghostKey(), world.bestFlight(t.clock));
    }
    $("heading").textContent = medal(t.clock) === "Complete" ? "Course clear" : medal(t.clock) + " medal";
    const pane = $("result");
    pane.replaceChildren();
    for (const [tag, word] of [
      ["span", t.index + " gates   ·   " + t.slings + " boosts   ·   " + run.bestCombo + " best chain"],
      [
        "span",
        Math.round(t.top) +
          " m/s peak" +
          (t.night ? "   ·   " + t.feathers + "/" + featherCount + " feathers" : "") +
          (t.resets ? "   ·   +" + (1.5 * t.resets).toFixed(1) + " s penalties" : ""),
      ],
      ["strong", flightTime(t.clock)],
      [
        "span",
        high
          ? "New personal best" + (lastBest ? "   ·   " + (lastBest - t.clock).toFixed(2) + " s faster" : "")
          : "Best   " + flightTime(lastBest),
      ],
    ]) {
      const node = document.createElement(tag);
      node.textContent = word;
      pane.append(node);
    }
  } else if (result) {
    let key = (run.forest ? "elderwood.hunt." : mode.mode) + (mode.night ? "night" : "day"),
      best = saved(key, 0);
    let high = run.score > best;
    if (high) save(key, run.score);
    const pane = $("result");
    pane.replaceChildren();
    let lines = getMode()
      ? [
          run.you.name + "  vs  " + run.e.name,
          run.hits + (run.hits === 1 ? " hit" : " hits") + "  ·  " + run.bestCombo + " best chain",
        ]
      : [
          run.defeated + " / " + (run.swarm ? quota : roster.length) + " Titans defeated",
          run.precise +
            " perfect " +
            (run.precise === 1 ? "cut" : "cuts") +
            "  ·  " +
            run.bestCombo +
            " best chain",
        ];
    if (run.partHits)
      lines.push(
        run.partHits +
          (run.partHits === 1 ? " body hit" : " body hits") +
          "  ·  " +
          run.topples +
          (run.topples === 1 ? " knockdown" : " knockdowns"),
      );
    if (run.followUps)
      lines.push(
        run.followUps +
          (run.followUps === 1 ? " follow-up" : " follow-ups") +
          "  ·  +" +
          run.followPoints +
          " points",
      );
    if (run.style.points)
      lines.push(
        "Style  +" + run.style.points + (run.style.best > 1 ? "  ·  Best finish ×" + run.style.best : ""),
      );
    if (run.counters)
      lines.push(
        run.counters +
          (run.counters === 1 ? " parry" : " parries") +
          "  ·  +" +
          run.counters * 150 +
          " points",
      );
    if (run.swarm)
      lines.push(
        "Wave " +
          run.swarm.wave +
          "  ·  Bell " +
          run.swarm.strength +
          "  ·  " +
          run.swarm.repairs +
          " / 3 bonuses",
      );
    for (let line of [
      ...lines,
      run.score.toLocaleString("en-US") + " pts",
      high ? "New personal best" : "Best  " + best.toLocaleString("en-US"),
    ]) {
      let n = document.createElement(line.endsWith("pts") ? "strong" : "span");
      n.textContent = line;
      pane.append(n);
    }
  }
  if ((result && !run.practice) || next === "scores") scores.show(mode, result ? run : null, touch);
  document.querySelector(".window").scrollTop = 0;
}
function pause() {
  if (state !== "play") return;
  page("pause");
}
function back() {
  if (view === "stores") return;
  if (view === "pause" || view === "forge") {
    change("play");
    last = performance.now();
    drawRun(0);
  } else if (view === "result") begin();
  else if (previous === "play") page("pause");
  else home();
}
function menuKeys(ev) {
  const code = ev.code;
  if (state === "loading") return;
  if (code === "Tab") return;
  if (state === "panel" && view === "result" && scores.key(ev)) return;
  if (state === "menu" && code === "KeyH" && !$("scores").hidden) {
    ev.preventDefault();
    $("scores").click();
    return;
  }
  if (state === "gallery") {
    viewer.key(ev);
    return;
  }
  if (state === "menu" && code === "KeyI") {
    ev.preventDefault();
    inspect();
    return;
  }
  if (
    state === "menu" &&
    code === "Enter" &&
    document.activeElement?.closest("#faces,.modeGroup,#tracks button[aria-pressed=true]")
  ) {
    ev.preventDefault();
    begin();
    return;
  }
  if (state === "panel" && view === "pause" && !run.you) {
    if (code === "KeyF") return toggleFreeLook();
    if (code === "KeyG") return toggleGrapple();
  }
  if (state === "panel" && view === "forge") {
    if (desk.key(ev)) return;
    if (code === "KeyR") {
      ev.preventDefault();
      back();
      return;
    }
  }
  if (state === "panel" && view === "stores") {
    if (/^Digit[123]$/.test(code)) {
      ev.preventDefault();
      deploy(Number(code.slice(-1)) - 1);
    } else if (code === "Enter" && document.activeElement?.tagName !== "BUTTON") {
      ev.preventDefault();
      deploy(run.swarm.strength <= 65 ? 0 : 1);
    }
    return;
  }
  if (code === "Escape" || code === "KeyP") {
    if (state === "panel") {
      ev.preventDefault();
      if (view === "result") home();
      else back();
    }
  } else if (code === "Enter" && document.activeElement?.tagName !== "BUTTON") {
    ev.preventDefault();
    if (state === "menu") begin();
    else back();
  } else if (state === "menu" && (code === "ArrowRight" || code === "ArrowLeft")) {
    ev.preventDefault();
    if (mode.mode === "trial") return cycleTrack(mode, code === "ArrowRight" ? 1 : -1);
    choose((mode.start + (code === "ArrowRight" ? 1 : roster.length - 1)) % roster.length);
    $("faces").children[mode.start].focus({ preventScroll: true });
  }
}
function padChanged(connected) {
  viewer.hint(connected);
  desk.device(connected);
  if (state === "menu") displayMenu();
  if (state === "panel" && view === "guide") guide();
}
function padMenu(input) {
  const { tap } = input;
  if (state === "gallery") return viewer.pad(input);
  if (state === "menu") {
    if (tap(9)) return begin();
    if (tap(3)) return inspect();
    if (tap(2)) return $({ swarm: "clash", clash: "trial", trial: "hunt", hunt: "swarm" }[mode.mode]).click();
    if (tap(4) || tap(5)) {
      if (mode.mode === "trial")
        return mode.practice ? cycleTrack(mode, tap(4) ? -1 : 1) : $("dayTime").click();
      choose((mode.start + (tap(4) ? -1 : 1) + roster.length) % roster.length);
      $("faces").children[mode.start].focus({ preventScroll: true });
      return;
    }
    if (mode.mode === "trial" && (tap(6) || tap(7))) return cycleTrack(mode, tap(6) ? -1 : 1);
    if (mode.mode === "hunt" && (tap(6) || tap(7))) return $(tap(6) ? "ward" : "elderwood").click();
    if (getMode() && (tap(6) || tap(7))) return $(tap(6) ? "prevRival" : "nextRival").click();
    return navigate(input, state, false);
  }
  if (state !== "panel") return;
  if (view === "stores") return navigate(input, state, false);
  if (tap(1)) return view === "result" ? home() : back();
  if (view === "scores" && tap(9)) return $("playCourse").click();
  if (tap(9)) return back();
  if ((view === "result" || view === "scores") && scores.pad(input)) return;
  if (view === "forge") {
    desk.pad(input);
    if (state !== "panel") return;
  }
  navigate(input, state, view === "forge");
}
function drawRun(dt, input = {}) {
  if (dt && run.assisted) bodyAim(run, world.cam, input, innerHeight);
  if (dt) run.step(dt, input);
  inputs.pointer.sync();
  let ev = run.take();
  for (let k of ev) {
    if (k.type === "impact" || k.type === "timber" || k.type === "settle")
      k.gain = 1 / (1 + world.cam.position.distanceTo(k.point) * 0.025);
    sound(k.type, k);
  }
  breeze(run.you ? 0 : run.p.vel.length(), run);
  world.frame(run, ev, prefs.reduced);
  sightline(run, world.cam);
  gameUI.draw(run, world.cam, ev, prefs.hints, inputs.usingPad());
  scores.chase(run);
  if (run.result) page("result");
  else if (run.swarm?.interlude) page("stores");
}
function loop(now) {
  let dt = Math.max(0, Math.min((now - last) / 1000, 0.085));
  last = now;
  const input = inputs.sample(dt);
  if (state === "play" && run.you?.id === "war" && (input.forge || (input.recipe === 4 && !run.you.drawing)))
    openForge();
  else if (state === "play" && dt > 0) drawRun(dt, input);
  else if (state === "gallery") {
    const impacts = world.inspect(viewer.tick(dt), prefs.reduced);
    if (impacts) for (const k of impacts) sound(k.type, k);
  } else if (state === "menu" || (state === "panel" && !run)) {
    if (dirty || now - lastMenu > 1000 / 29.9) {
      if (!prefs.reduced) t += Math.min(0.118, Math.max(0, now - lastMenu) / 1000);
      if (!prefs.reduced || dirty)
        world.title(
          t,
          mode.practice === "blade" ? 3 : mode.start,
          mode.mode === "swarm",
          mode.mode === "trial" && mode.practice !== "blade",
          mode.practice ? false : mode.night,
          inGlade(),
        );
      lastMenu = now;
      dirty = false;
    }
  } else if (state === "panel" && run && dirty) {
    world.frame(run, [], prefs.reduced);
    dirty = false;
  }
  requestAnimationFrame(loop);
}
function failed(err) {
  console.error(err);
  show("loading", true);
  $("boot").textContent =
    "Attack on Titan Reloaded needs WebGL 2. Enable hardware acceleration in your browser and reload.";
  document.querySelector(".loadTrack").hidden = true;
}
async function start() {
  const savedPrefs = saved("settings", {});
  for (let k of [
    "reduced",
    "mute",
    "hints",
    "music",
    "openings",
    "grappleAssist",
    "hookAssist",
    "assisted",
    "ghost",
    "invertY",
  ])
    if (typeof savedPrefs[k] === "boolean") prefs[k] = savedPrefs[k];
  if ([50, 75, 100, 125, 150].includes(savedPrefs.lookSpeed)) prefs.lookSpeed = savedPrefs.lookSpeed;
  if ([0, 1, 2].includes(savedPrefs.quality)) prefs.quality = savedPrefs.quality;
  if ([20, 40, 60, 80, 100].includes(savedPrefs.volume)) prefs.volume = savedPrefs.volume;
  prefs.openings = prefs.openings && openingsAvailable();
  if (prefs.mute) mute();
  useDefault(prefs.openings);
  if (prefs.music && !muted) prepareScore();
  body.classList.toggle("touch", touch);
  await loadTextures((q) => ($("loadFill").style.width = q * 100 + "%"));
  world = viewport(canvas, sound);
  initMenu();
  inputs = controller({
    canvas,
    camera: world.cam,
    prefs,
    active: () => state === "play",
    pause,
    menu: menuKeys,
    interact: listen,
    getGame: () => run,
    toggleGrapple,
    toggleFreeLook,
    padChanged,
    padMenu,
  });
  window.addEventListener("resize", resize);
  window.addEventListener("blur", pause);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pause();
    last = performance.now();
  });
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    pause();
    show("loading", true);
    $("boot").textContent = "Restoring the district…";
  });
  canvas.addEventListener("webglcontextrestored", () => {
    resize();
    show("loading", false);
  });
  settings();
  resize();
  home();
  world.title(t, mode.start, mode.mode === "swarm");
  show("loading", false);
  body.dataset.ready = "true";
  last = performance.now();
  requestAnimationFrame(loop);
}
start().catch(failed);
