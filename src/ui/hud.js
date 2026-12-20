import { turnNeedle, aimGuide } from "./sightline.mjs";
import { coach } from "./school.js";
import { timeLeft } from "../game/openings.mjs";
import { canRefuel } from "../game/supply.mjs";
import { sat } from "../shared.mjs";
import { roster } from "../characters/blueprints.mjs";
import { releaseAt, counterWindow, clearedSwipe } from "../game/rival.mjs";
import {
  parts,
  guidedPoint,
  integrity,
  strength,
  downed,
  blocksWith,
  priorityPart,
  sideOf,
} from "../game/zones.mjs";
import { armMove, braced, napeDefense, disabledArm } from "../game/vulnerability.mjs";
import { sweepTime } from "../game/nape.mjs";
import { fastestThreat } from "../game/swarm.mjs";
import { radar } from "./radar.js";
import { fullCharge, canShift, shiftForm, shiftRadius } from "../game/shift.mjs";
import { horizontal } from "../characters/giant.mjs";
import { titanReach } from "../game/grapple.mjs";
import { dashGas } from "../game/traversal.mjs";
import { moves } from "../game/skills.mjs";
import { activeGate, flightTime } from "../game/trial.mjs";
import { gates, featherCount } from "../world/woodland.mjs";
const $ = (id) => document.getElementById(id);
const write = (id, s) => {
  let a = $(id);
  if (a.textContent !== String(s)) a.textContent = s;
};
const bar = (id, ratio) => {
  $(id).style.transform = "scaleX(" + sat(ratio) + ")";
};
function tank(gas) {
  // Never round an unaffordable move up to its advertised cost. Distinguish
  // a final short pull from a truly empty tank.
  write("gas", gas && gas < 1 ? "<1" : Math.floor(gas));
  bar("gasBar", gas / 100);
  const meter = $("gas").parentElement;
  const state = gas === 0 ? "empty" : gas <= 15 ? "low" : "normal";
  if (meter.dataset.fuel !== state) meter.dataset.fuel = state;
}
function supplyPoint(g, cam, touch, pad) {
  const {
    p,
    district: { supply },
  } = g;
  const marker = $("supplyMarker"),
    button = $("refuel");
  const hidden = !supply || supply.spent || g.down || g.swarm?.shift || g.swarm?.failure;
  const dist = hidden ? Infinity : p.pos.distanceTo(supply.pos);
  button.hidden = hidden || !canRefuel(g);
  marker.hidden = hidden || !button.hidden || (p.gas > 35 && dist > 9);
  if (!button.hidden) {
    $("gasKey").hidden = touch;
    write("gasKey", pad ? "Hold View" : "B");
  }
  if (marker.hidden) return;
  const anchor = supply.pos.clone();
  anchor.y += 1.47;
  anchor.project(cam);
  const here = anchor.z > 0 && anchor.z < 1 && Math.abs(anchor.x) < 0.79 && Math.abs(anchor.y) < 0.57;
  marker.classList.toggle("bearing", !here);
  if (here) {
    marker.style.left = 50 + 50 * anchor.x + "%";
    marker.style.top = 50 - 50 * anchor.y + "%";
    marker.firstElementChild.style.transform = "";
  } else {
    // Project onto the horizontal camera axes even when the tank is
    // behind the player. A screen projection there would reverse left/right.
    const m = cam.matrixWorld.elements;
    const x = supply.pos.x - p.pos.x,
      z = supply.pos.z - p.pos.z;
    const angle = Math.atan2(x * m[0] + z * m[2], x * m[2] - z * m[0]);
    marker.firstElementChild.style.transform = "rotate(" + angle + "rad)";
    marker.style.left = 50 + 33 * Math.sin(angle) + "%";
    marker.style.top = 49 - 16 * Math.cos(angle) + "%";
  }
  write("gasDistance", "Gas · " + Math.ceil(dist) + " m");
}
function partPanel(g, touch, pad, defense) {
  const { p, e, swarm } = g;
  const button = $("partSelect");
  const down = downed(e),
    sealed = defense === "stance",
    hand = defense === "hand";
  const zone = p.zone;
  const next = priorityPart(e);
  const lock = e.refractory?.[zone] || 0;
  button.hidden = !e.hp;
  button.classList.toggle("targeted", !!zone);
  button.classList.toggle("opening", !sealed && (!!e.openTime || down));
  button.classList.toggle("resting", down);
  button.classList.toggle("blocking", !zone && (sealed || hand));
  button.disabled = !!p.pass || down;
  const auto = g.assisted && p.aim?.source !== "manual";
  button.classList.toggle("automatic", auto);
  $("partKey").hidden = touch || auto;
  write("partKey", pad ? (swarm ? "View" : "← →") : "T");
  if (button.dataset.zone !== String(zone)) {
    button.dataset.zone = zone;
    for (const joint of button.querySelectorAll("[data-zone]"))
      joint.classList.toggle("selected", Number(joint.dataset.zone) === zone);
    button.setAttribute("aria-label", parts[zone] + " selected. Switch body part");
  }
  const bars = integrity(e, zone);
  let status = "",
    action = touch ? "Tap to switch" : "Switch part";
  if (zone) {
    status = lock ? Math.ceil(lock) + "s" : "◆".repeat(bars) + "◇".repeat(strength(e, zone) - bars);
    if (!lock) {
      const move = armMove(e, zone);
      const effect =
        zone <= 2
          ? "Topple"
          : zone === 5
            ? "Stun"
            : blocksWith(e, zone)
              ? "Break guard"
              : move
                ? "Stop " + move
                : "Disable arm";
      action = effect + " · " + (touch ? "Switch" : pad || swarm ? "Cycle" : "R Nape");
    }
  } else if (down) {
    status = e.pose.rise ? "Rising" : "Down";
    action = "Strike on blue";
  } else if (hand || sealed) {
    status = sealed ? "Sealed" : "Guarded";
    action = (touch ? "Tap for " : "Target ") + (sealed ? "leg" : "arm");
  } else if (next <= 2 && disabledArm(e, sideOf(next))) {
    action = (touch ? "Tap for " : "Target ") + parts[next];
  } else if (defense) {
    status = defense === "speed" ? "Moving" : "Tucked";
  }
  if (auto && !down && !lock) {
    if (zone) {
      const intent = p.aim?.source === "combo" ? "Weak leg" : action.split(" · ")[0];
      const hover = p.aim?.over && !p.cable && p.grappleAssist;
      action = p.ready
        ? intent + " · Strike"
        : hover
          ? p.aim.reachable
            ? "Space · " + intent
            : "Close in"
          : intent;
    } else if (!defense) action = touch || pad ? "Auto aim" : p.free ? "Aim to switch" : "Hover to aim";
    else if (hand || sealed) action = hand ? "Aim for arm" : "Aim for leg";
  }
  write("partLabel", parts[zone]);
  write("partBars", status);
  write("partAction", action);
  $("segments").classList.toggle("guarded", hand || sealed);
  return lock;
}
function mark(g, cam, needle, ready = g.p.ready, hints = false, defense = "") {
  const { e, p } = g;
  const aim = g.trial ? activeGate(g.trial).center : guidedPoint(p, e);
  const point = aim.clone().project(cam);
  let outside = Math.abs(point.x) > 0.93 || Math.abs(point.y) > 0.84 || point.z > 1 || point.z < 0;
  let visible =
    ready ||
    (g.assisted && p.aim?.over) ||
    p.zone ||
    downed(e) ||
    ((p.dist > 10 || defense) && Math.abs(p.angle) > 1.41 && p.cable !== "roof");
  // The target name also lives in the corner. Give the blades and the
  // first part of the reaction the centre of the screen to themselves.
  const cutting = !g.trial && (!!p.pass || g.time - e.cuts?.at(-1)?.time < 0.4);
  let target = $("track");
  target.hidden = !!g.trial || cutting || outside || e.hp <= 0 || !visible;
  let arrow = $("trailMarker");
  // The reticle is authoritative. When a fresh hook would catch a Titan,
  // don't tell the player to turn toward another one or its hidden nape.
  const guide = hints && !cutting && aimGuide(g);
  arrow.hidden = cutting || (!outside && !guide) || e?.hp <= 0 || !!p.preview?.titan;
  if (!target.hidden) {
    target.style.transform =
      "translate(" + ((1 + point.x) * innerWidth) / 2 + "px," + ((1 - point.y) * innerHeight) / 2 + "px)";
    target.classList.toggle("open", ready);
    const guarded = !p.zone && (defense === "hand" || defense === "stance");
    target.classList.toggle("covered", guarded);
    // Leave the actual hand visible. Put the shield opposite the elbow,
    // flipping it in toward the playfield near the edge of the view.
    const edge = innerWidth < 540 ? 0.44 : 0.64;
    target.classList.toggle("west", guarded && (point.x > edge || (point.x > -edge && e.guard?.side < 0)));
    target.classList.toggle("limb", !!p.zone);
    write(
      "meters",
      p.zone
        ? ready
          ? ""
          : parts[p.zone]
        : guarded
          ? defense === "stance"
            ? "Sealed"
            : "Guarded"
          : ready
            ? ""
            : Math.round(p.dist) + " m",
    );
  }
  if (!arrow.hidden) {
    const finding = !!guide;
    const phi = needle(cam, guide || aim);
    arrow.classList.toggle("finding", finding);
    const scale = finding
      ? Math.min(48, Math.max(21, Math.min(innerHeight, innerWidth) * 0.055))
      : Math.min(
          (0.43 * innerWidth) / Math.abs(Math.sin(phi)),
          (0.31 * innerHeight) / Math.abs(Math.cos(phi)),
        );
    let x = innerWidth * 0.5 + Math.sin(phi) * scale,
      y = innerHeight * 0.5 - Math.cos(phi) * scale;
    arrow.style.transform = "translate(" + x + "px," + y + "px) translate(-50%,-50%) rotate(" + phi + "rad)";
  }
}
function keys(list) {
  return list.map(([key, label]) => "<span><kbd>" + key + "</kbd> " + label + "</span>").join("");
}
export function HUD() {
  const needle = turnNeedle();
  const chart = radar($("radar"), $("contacts"));
  const skills = moves.map((move, index) => {
    const button = $(move.id);
    button.title = move.name + " · " + move.gas + " gas · " + move.detail;
    button.setAttribute("aria-label", button.title);
    button.setAttribute("aria-keyshortcuts", String(index + 1));
    return {
      button,
      move,
      kbd: button.querySelector("kbd"),
      timer: button.querySelector("b"),
      line: button.querySelector("i"),
    };
  });
  function skillBar(p) {
    for (const [i, { button, move, kbd, timer, line }] of skills.entries()) {
      const time = p.cooldowns[i];
      const active = p.pass?.move === move.id;
      const queued = p.queue?.index === i || (i === 1 && !!p.relay);
      const short = p.gas < move.gas;
      const state = active ? "active" : queued ? "queued" : time ? "cooling" : short ? "empty" : "ready";
      const message =
        active || queued
          ? ""
          : time
            ? (time > 3 ? Math.ceil(time) : Math.max(0.1, time).toFixed(1)) + "s"
            : short
              ? p.gas
                ? move.gas + " gas"
                : "Empty"
              : "";
      const key = pad ? move.pad : String(i + 1);
      if (kbd.textContent !== key) kbd.textContent = key;
      if (button.dataset.state !== state) button.dataset.state = state;
      if (timer.textContent !== message) timer.textContent = message;
      line.style.transform =
        "scaleX(" + (time && !queued && !active ? sat(1 - time / move.cooldown) : 1) + ")";
    }
  }
  let lastEnemy = null,
    until = 0,
    touch = false,
    pad = false,
    padKnown = null;
  function reset(g, isTouch) {
    touch = isTouch;
    lastEnemy = padKnown = null;
    $("objective").classList.remove("learned");
    until = 0;
    $("modeHints").hidden = !!g.you;
    $("assistHint").hidden = !!g.trial;
    delete $("reticle").dataset.hook;
    delete $("lock").dataset.line;
    document.body.classList.toggle("duel", !!g.you);
    document.body.classList.toggle("defending", !!g.swarm);
    document.body.classList.toggle("racing", !!g.trial);
    $("progress").hidden = !g.trial;
    if (g.trial) {
      $("gates").replaceChildren(...gates.map(() => document.createElement("i")));
      $("danger").hidden = $("glare").hidden = true;
    }
    document.body.classList.remove("shifting");
    $("charge").hidden = $("tShift").hidden = true;
    for (const id of ["contacts", "radar", "defense", "tCycle"]) $(id).hidden = !g.swarm;
    $("touch").hidden = !touch;
    $("scope").hidden = !!g.you;
    $("followUp").hidden = true;
    $("partSelect").hidden = !!g.you || !!g.trial;
    document.body.classList.remove("down");
    $("arena").hidden = !g.you;
    $("timer").hidden = !g.night || !!g.you || !!g.swarm || !!g.trial;
    let sculpt = g.you?.id === "war";
    $("tRoof").hidden = !!g.you && !sculpt;
    $("tRoof").dataset.key = sculpt ? "forge" : "left";
    write("tRoof", sculpt ? "Forge" : g.trial ? "Tree" : "Swing");
    write("tCycle", g.trial ? "Reset" : "Target");
    if (g.trial) $("tCycle").hidden = false;
    $("forgeOpen").hidden = !sculpt || touch;
    write("tHook", g.you ? "Skill" : "Hook");
    write("tJump", g.you ? "Guard" : "Jump");
    $("tDive").hidden = !!g.you;
    write("tStrike", g.you ? "Punch" : g.trial ? "Boost" : "Strike");
    $("refuel").hidden = $("supplyMarker").hidden = true;
    $("hud").hidden = false;
    $("hud").classList.remove("breached");
    $("toast").hidden = true;
    $("cue").hidden = true;
  }
  function popup(g, title, subtitle, duration = 1.27) {
    let box = $("toast");
    box.replaceChildren(document.createTextNode(title));
    if (subtitle) {
      let line = document.createElement("span");
      line.textContent = subtitle;
      box.append(line);
    }
    until = g.total + duration;
  }
  function trial(g, cam, events, hints) {
    const { trial: t, p } = g;
    if (padKnown !== pad) {
      padKnown = pad;
      $("actionKeys").innerHTML = keys([
        [pad ? "RT" : "Space", "Hook"],
        [pad ? "X" : "J", "Boost"],
        [pad ? "B" : "Shift", "Dash"],
        [pad ? "← →" : "R", "Reset"],
      ]);
    }
    $("shortcuts").hidden = !hints;
    $("reticle").hidden = !p.free || p.cable !== "";
    $("reticle").classList.toggle("attach", !pad && !touch && !!p.sight && !p.pinDown);
    mark(g, cam, needle);
    write("objective", "Flight trial   ·   " + (g.night ? "Nightfall" : "Daylight"));
    write("targetName", "Gate " + Math.min(t.index + 1, gates.length) + " / " + gates.length);
    write("targetDistance", Math.round(t.distance) + " m");
    const bars = $("gates").children;
    for (let i = 0; i < bars.length; i++) {
      bars[i].classList.toggle("past", i < t.index);
      bars[i].classList.toggle("next", i === t.index);
    }
    write("score", flightTime(t.clock));
    write("chain", g.combo ? "×" + g.combo + " boost chain" : "Time");
    write("feathers", t.night ? t.feathers + " / " + featherCount + " feathers" : "");
    const delta = t.record && t.index ? t.splits.at(-1) - t.record[t.index - 1] : null;
    write(
      "split",
      delta == null
        ? t.record
          ? "Best  " + flightTime(t.record.at(-1))
          : "Gold  0:18.00"
        : (delta < 0 ? "−" : "+") +
            Math.abs(delta).toFixed(2) +
            " s   ·   Best  " +
            flightTime(t.record.at(-1)),
    );
    $("split").className = delta == null ? "" : delta < 0 ? "ahead" : "behind";
    write("pace", Math.round(p.vel.length()) + " m/s");
    write("lock", p.pin ? "Anchored" : p.free ? "Free look" : "Tracking");
    tank(p.gas);
    const launch = touch ? "Hold Hook" : pad ? "Hold RT" : "Hold Space";
    const boost = touch ? "Boost" : pad ? "X  ·  Boost" : "Click or J  ·  Boost";
    const timely = p.gas > 0 && (t.ready || (t.late && !t.cooldown)) && !t.armed;
    const prompt = timely
      ? boost
      : !p.gas
        ? g.district.supply.spent
          ? "Out of gas  ·  Pause to restart"
          : "Out of gas  ·  Follow the gas marker"
        : !hints
          ? ""
          : !t.started
            ? launch + " to start"
            : t.distance > 42
              ? launch + " to return"
              : t.night && !t.feathers && activeGate(t).feather && t.index < 7
                ? (activeGate(t).side > 0 ? "Steer right" : "Steer left") + " for a feather"
                : !t.slings && t.index < 2
                  ? "Boost when the ring turns gold"
                  : "";
    $("cue").hidden = !prompt;
    write("cue", prompt);
    $("cue").className = timely ? "gold" : !p.gas ? "hot" : "";
    $("tStrike").classList.remove("ready");
    $("tStrike").classList.toggle("gold", !!timely);
    for (const k of events) {
      if (k.type === "rewind") popup(g, "Gate reset", g.practice ? "Try again" : "+1.5 s", 0.76);
      if (k.type === "sling" && k.number % 5 === 0) popup(g, "×" + k.number + " chain", null, 0.57);
      if (k.type === "feather") popup(g, "Tailwind", k.number + " / " + featherCount, 0.55);
    }
    $("toast").hidden = g.total >= until;
    if (g.practice) coach(g, touch, pad, write);
  }
  function draw(g, cam, events, hints, usingPad) {
    const { p, e, you } = g;
    pad = usingPad;
    touch = document.body.classList.contains("touch") && !pad;
    document.body.classList.toggle("arrival", g.arrival >= 0);
    document.body.classList.toggle("shifting", !!g.swarm?.shift);
    document.body.classList.toggle("down", !!g.down);
    if (g.swarm?.failure) {
      $("hud").classList.add("breached");
      write("integrity", 0);
      bar("bellBar", 0);
      return;
    }
    if (!you) {
      write("lookHint", (pad ? "Y" : "F") + " · Free look");
      for (const id of ["lookHint", "assistHint"]) {
        const value = String(id === "lookHint" ? p.free : p.grappleAssist);
        if ($(id).getAttribute("aria-checked") !== value) $(id).setAttribute("aria-checked", value);
      }
    }
    supplyPoint(g, cam, touch, pad);
    if (events.some((k) => k.type === "refuel")) popup(g, "Tank full", "Spare used", 1.42);
    if (g.trial) return trial(g, cam, events, hints);
    if (!you) skillBar(p);
    if (lastEnemy !== e) {
      lastEnemy = e;
      if (!you) {
        write("targetName", e.name + " Titan");
        write(
          "objective",
          (g.forest ? "Elderwood  " : "Hunt  ") +
            String(g.defeated + 1).padStart(2, "0") +
            " / " +
            String(roster.length).padStart(2, "0"),
        );
        $("segments").replaceChildren(...Array.from({ length: e.maxHp }, () => document.createElement("i")));
      } else {
        write("youName", you.name);
        write("enemyName", e.name);
      }
    }
    if (padKnown !== pad) {
      padKnown = pad;
      $("actionKeys").innerHTML = keys(
        you
          ? [
              [pad ? "X" : "J", "Punch"],
              [pad ? "RT" : "Space", "Skill"],
              [pad ? "A" : "C", "Guard"],
              [pad ? "B" : "Shift", "Dodge"],
            ]
          : [
              [pad ? "RT" : "Space", "Grapple"],
              [pad ? "X" : "Click", "Strike"],
              [pad ? "Stick" : "WASD", "Move"],
              [pad ? "B" : "Shift", "Dodge"],
            ],
      );
      if (you?.id === "war") {
        $("forgeOpen").hidden = touch;
        $("forgeOpen").querySelector("kbd").textContent = pad ? "Y" : "R";
        $("actionKeys").innerHTML += keys([[pad ? "LB RB" : "Q E", "Cycle"]]);
      }
    }
    $("shortcuts").hidden = !hints;
    for (let k of events) {
      if (k.type === "hit" || k.type === "break") {
        const final = k.type === "break";
        popup(
          g,
          final && k.id === "perfect"
            ? "Perfect cut"
            : final
              ? e.name + " down"
              : you
                ? k.id === "heavy"
                  ? you.move
                  : "Direct hit"
                : k.id === "perfect"
                  ? "Perfect cut"
                  : "Nape strike",
          you
            ? k.number + " damage"
            : k.data?.style
              ? k.data.style.label + "  ·  +" + k.number + " pts"
              : k.data?.follow
                ? "+" + (k.number - k.data.follow.points) + " cut  ·  +" + k.data.follow.points + " follow-up"
                : "+" + k.number + " pts",
          final ? (g.swarm?.alive ? 0.91 : 1.71) : 0.74,
        );
      } else if (k.type === "wound")
        popup(g, k.id, k.number + " more " + (k.number === 1 ? "hit" : "hits"), 0.8);
      else if (k.type === "topple")
        popup(g, "Knockdown", k.data?.exposed ? "Arm gave way  ·  Extra time" : k.id + " gave way", 1.04);
      else if (k.type === "arm")
        popup(g, k.id + " disabled", e.guard ? "Guard still up" : parts[priorityPart(e)] + " exposed", 0.91);
      else if (k.type === "daze") popup(g, "Dazed", braced(e) ? "Cut a leg" : "Nape exposed", 0.88);
      else if (k.type === "resist") popup(g, "Recovering", "Switch targets", 0.75);
      else if (k.type === "hurt") popup(g, "−" + k.number + " HP", null, 0.69);
      else if (k.type === "grappleMode")
        popup(
          g,
          p.grappleAssist ? "Grapple assist on" : "Grapple assist off",
          p.grappleAssist ? "Titans and scenery" : "Exact surfaces only",
          1.12,
        );
      else if (k.type === "miss") popup(g, "No anchor", null, 0.54);
      else if (k.type === "unavailable") popup(g, k.id, null, 0.72);
      else if (k.type === "missedMove") popup(g, "Out of reach", "Circle behind the neck", 0.69);
      else if (k.type === "gust" && k.data.count > 1)
        popup(g, "Cyclone", k.data.count + " interrupted", 0.85);
      else if (k.type === "relay") popup(g, "Crosscut", "Second target", 0.8);
      else if (k.type === "evade") popup(g, "Perfect dodge", k.number ? "+" + k.number + " pts" : null, 0.83);
      else if (k.type === "counter")
        popup(g, k.id === "stone" ? "Boulder shattered" : "Parry", "+" + k.number + " pts", 0.83);
      else if (k.type === "block") popup(g, "Guard", null, 0.47);
      else if (k.type === "guard" && k.id === "wall")
        popup(g, "Path blocked", "Move clear of the wall", 0.91);
      else if (k.type === "guard")
        popup(
          g,
          "Miss",
          p.zone ? "Close in on the " + parts[p.zone].toLowerCase() : "Circle behind the neck",
          0.72,
        );
      else if (k.type === "deflect")
        popup(g, "Blocked", braced(e) ? "Cut a leg" : "Wait for blue or use Cyclone", 0.83);
      else if (k.type === "disarm")
        popup(
          g,
          "Guard broken",
          k.number ? parts[k.number] + " disabled" + (k.data?.bonus ? "  +" + k.data.bonus : "") : "Cyclone",
          0.91,
        );
      else if (k.type === "empty")
        popup(
          g,
          "Out of gas",
          g.district.supply.spent ? "Jump and blades still work" : "Follow the gas marker",
          1.6,
        );
      else if (k.type === "bonus")
        popup(
          g,
          "Perfect pair",
          "+475 pts  ·  " + (g.swarm.strength === 100 ? "Bell full" : "Bell repaired"),
          1.06,
        );
      else if (k.type === "ward") popup(g, "Bell protected", "Repair crew", 0.76);
      else if (k.type === "shift" && g.swarm) popup(g, "War Hammer", shiftForm(g.swarm).name, 0.96);
      else if (k.type === "burst")
        popup(g, k.id, k.number + " " + (k.number === 1 ? "Titan" : "Titans") + " hit", 1.16);
      else if (k.type === "spawn" && g.swarm)
        popup(
          g,
          "Wave " + g.swarm.wave,
          g.swarm.captain ? g.swarm.captain.name + " Titan approaching" : "Defend the bell",
          1.36,
        );
    }
    $("toast").hidden = g.total >= until;
    write("score", String(g.score).padStart(5, "0"));
    write("chain", g.combo > 1 ? "×" + g.combo + " chain" : "Score");
    const threat = fastestThreat(g);
    const counter = !(p.zone && p.ready) && counterWindow(g, threat);
    const armed = !you && p.counter && threat === p.counter.attacker;
    const shot = g.stones.find((s) => s.sender === threat);
    const sweep = sweepTime(threat);
    const rear = Number.isFinite(sweep) && (!shot || sweep < shot.duration - shot.age);
    const danger =
      threat?.hp > 0 &&
      (rear || (threat.wind > 0 && !threat.resolved) || (shot && !Number.isFinite(shot.stop)));
    let keepDodge = false,
      warnDodge = false;
    $("danger").hidden = !danger;
    if (danger) {
      const duration = rear ? 0.97 : shot ? shot.duration : releaseAt(threat);
      const remaining = rear ? sweep : duration - (shot ? shot.age : threat.attackTime);
      const level = 1 - remaining / duration;
      const dodge =
        remaining <= 0.34 &&
        (rear || shot || threat.id !== "beast") &&
        (you
          ? !you.dodge && !you.stun && !you.attackTime && !you.light && you.stamina >= 16
          : (!p.ready || remaining + p.contact < 0.084) &&
            (rear || shot || !clearedSwipe(p, threat, remaining)) &&
            !p.pass &&
            !g.freeze &&
            p.invuln < remaining &&
            !p.cd &&
            !p.stun &&
            p.gas >= dashGas);
      // A blue opening can begin just a few milliseconds before contact.
      // Keep the prior evade cue for windows under ~210 ms in focus time.
      // This only affects prompts. A buffered strike can still connect.
      warnDodge = dodge && !counter && !armed;
      keepDodge = warnDodge && p.ready;
      $("danger").classList.toggle("urgent", warnDodge);
      $("danger").classList.toggle("gold", !!(counter || armed));
      const parry = touch ? "Strike to parry" : pad ? "X  ·  Parry" : "Click  ·  Parry";
      const warning = dodge
        ? touch
          ? "Dash now"
          : pad
            ? "B  ·  Dodge"
            : "Shift  ·  Dodge"
        : rear
          ? "Backhand"
          : threat.move;
      write("warning", armed ? "Braced" : counter ? parry : warning);
      bar("fuse", level);
    }
    const glint = $("glare");
    glint.hidden = true;
    if (counter) {
      const target = (
        counter.shot
          ? counter.shot.pos
          : counter.rear
            ? threat.guard.side > 0
              ? threat.palm
              : threat.handL
            : threat.face
      )
        .clone()
        .project(cam);
      if (target.z > 0 && target.z < 1 && Math.abs(target.x) < 1 && Math.abs(target.y) < 1) {
        glint.hidden = false;
        glint.style.left = (1 + target.x) * 50 + "%";
        glint.style.top = (1 - target.y) * 50 + "%";
        glint.style.opacity = Math.min(1, 0.56 + counter.remaining * 2);
      }
    }
    let cue = "",
      color = "";
    if (!you) {
      const s = g.swarm;
      const sight = $("reticle");
      sight.hidden = (!p.free && p.grappleAssist) || p.ready;
      const shot = p.preview?.titan ? "titan" : p.preview?.anchor ? "surface" : "empty";
      if (sight.dataset.hook !== shot) sight.dataset.hook = shot;
      sight.classList.toggle("attach", !!p.sight && shot === "surface");
      const line =
        p.cable ||
        (p.pass || p.grip || p.stun || !p.gas || p.queue || p.assist || !e.hp
          ? "busy"
          : p.hookDown
            ? "release"
            : "open");
      if ($("lock").dataset.line !== line) $("lock").dataset.line = line;
      if (s) {
        const ready = canShift(g);
        $("charge").hidden = s.used;
        $("tShift").hidden = !ready || !touch;
        $("charge").classList.toggle("charged", ready);
        bar("chargeBar", s.charge / fullCharge);
        const count = ready
          ? s.units.filter((unit) => unit.hp && horizontal(unit.pos, e.pos) <= shiftRadius(s)).length
          : 0;
        const action = touch ? "Shift" : (pad ? "↑" : "V") + "  ·  Shift";
        write("chargeLabel", ready ? action + "    ×" + count : "Shift  " + s.charge + " / " + fullCharge);
        $("barrier").hidden = !s.shield;
        write("barrier", "◆".repeat(s.shield));
        write("objective", "Wave " + s.wave + " / 3   ·   " + s.alive + " left");
        write("integrity", s.strength);
        bar("bellBar", s.strength / 100);
        const atBell = s.units.some((e) => e.hp && e.sieging && !e.resolved);
        $("defense").classList.toggle("alarm", !!s.alarm || atBell);
        write(
          "bonus",
          atBell
            ? "Bell under attack"
            : s.precise >= 2
              ? "✦  Bonus secured"
              : "✦  Perfect cuts  " + s.precise + " / 2",
        );
        chart(g, cam);
      }
      if (g.night && !s)
        write(
          "timer",
          Math.floor(g.remaining / 60) + ":" + String(Math.floor(g.remaining % 60)).padStart(2, "0"),
        );
      write(
        "targetDistance",
        e.hp ? (e.normal ? "" : e.hp + " / " + e.maxHp + " HP  ·  ") + Math.round(p.dist) + " M" : "",
      );
      const left = timeLeft(g);
      $("followUp").hidden = !left;
      if (left) {
        write("followFrom", g.opening.part);
        write("followTime", (Math.ceil(left * 10) / 10).toFixed(1) + "s");
        bar("followBar", left / g.opening.duration);
      }
      const defense = napeDefense(e, p);
      const lock = partPanel(g, touch, pad, defense);
      for (let i = 0; i < e.maxHp; i++) $("segments").children[i].classList.toggle("live", i < e.hp);
      write("hp", Math.ceil(p.health));
      bar("hpBar", p.health * 0.01);
      tank(p.gas);
      write("pace", Math.round(p.vel.length()) + " M/S");
      write(
        "lock",
        p.pin && !p.primaryPin
          ? "Anchored"
          : p.primaryPin
            ? p.pin.wall
              ? "Wall line"
              : p.pin.tree
                ? "Tree line"
                : "Roof line"
            : p.free
              ? "Free look"
              : p.cable === "roof"
                ? g.forest
                  ? "Tree line"
                  : "Roof line"
                : p.cable === "titan"
                  ? "Grappled"
                  : "Tracking",
      );
      mark(g, cam, needle, p.ready && !keepDodge, hints, defense);
      const automatic = g.assisted && p.aim?.source !== "manual";
      if (p.pass || counter || armed || warnDodge) {
        cue = "";
      } else if (lock && !p.pass && !p.stun) {
        cue = "Recovering  ·  Switch part";
      } else if (automatic && !p.zone && (defense === "hand" || defense === "stance") && !p.stun) {
        const part = defense === "hand" ? "Guarding arm" : "Weak leg";
        cue = p.cable === "titan" ? "Nape covered" : (touch ? "Hook" : pad ? "RT" : "Space") + "  ·  " + part;
        color = "guarded";
      } else if (!p.zone && defense === "stance" && !p.stun) {
        cue = touch ? "Tap Nape  ·  Target leg" : (pad ? "→" : "T") + "  ·  Target leg to topple";
        color = "guarded";
      } else if (!p.zone && defense === "hand" && !p.stun) {
        const arm = pad ? (s ? "View" : "→") + "  Arm" : touch ? "Tap Nape" : "T  Target arm";
        const use = pad ? "↓  Cyclone" : touch ? "Cyclone" : "3  Cyclone";
        cue =
          rear && sweep < 0.43
            ? ""
            : p.queue?.index === 1
              ? "Crosscut queued"
              : !hints
                ? "Nape covered"
                : !p.cooldowns[2] && p.gas >= moves[2].gas
                  ? arm + "  ·  " + use
                  : arm;
        color = "guarded";
      } else if (p.queue || p.relay) {
        cue =
          p.queue?.second || p.relay
            ? "Crosscut  ·  Follow-up"
            : moves[p.queue.index].name + "  ·  Reeling in";
      } else if (p.ready) {
        color = "on";
        const strike = g.assisted && p.zone ? parts[p.zone] : "Strike";
        cue =
          (touch ? "Strike" : pad ? "X" : "Click") +
          (touch && strike === "Strike" ? "" : "  ·  " + strike) +
          (p.precision ? "  ✦" : "");
      } else if (!p.gas) {
        cue = "Out of gas";
        color = "hot";
      } else if (
        hints &&
        !automatic &&
        !p.zone &&
        left &&
        g.opening.part === "arm" &&
        !p.stun &&
        !p.dash &&
        (p.hookDown || p.cable === "titan") &&
        !e.guard
      ) {
        const key = pad ? (s ? "View" : "→") : "T";
        cue = (touch ? "Tap Nape" : key) + "  ·  Target weak leg";
        color = "guarded";
      } else if (!p.zone && defense && p.cable === "titan" && hints && !p.stun && !p.dash) {
        cue = "Close in behind";
      } else if (
        hints &&
        !p.free &&
        p.grappleAssist &&
        line === "open" &&
        shot !== "titan" &&
        !p.ground &&
        !p.plunge &&
        !p.dash &&
        !p.swing &&
        p.dist > titanReach &&
        p.pos.y - e.nape.y > Math.max(titanReach * 0.8, p.dist * 0.6)
      ) {
        // Forward motion will not close a vertical gap. Give this hint
        // even while climbing so the pilot can cut thrust in time.
        cue = touch ? "Dive into range" : (pad ? "R3" : "X") + "  ·  Dive into range";
      } else if (p.pin || p.jet || p.dash || p.plunge || p.skate || p.kick) {
        cue = "";
      } else if (!p.grip && !p.stun && e.hp > 0 && hints && !p.swing) {
        if (p.cable === "titan") {
          if (!g.hits && !g.partHits && !p.flightState?.cork && !p.flightState?.rollAngle)
            cue = "Wait for blue";
        } else if (!p.cable && g.total > 0.38) {
          const trigger = touch ? "Hook" : pad ? "RT" : "Space";
          const first = g.hits + g.partHits < 2;
          if (line === "release") cue = "Release " + trigger + " to hook again";
          else if (automatic && p.aim?.over && p.zone && p.grappleAssist) cue = "";
          else if (!p.grappleAssist) {
            if (shot === "surface") cue = trigger + "  ·  Swing";
            else if (!g.hits) cue = g.forest ? "Aim at a trunk" : "Aim at a roof or wall";
          } else if (shot === "titan") {
            if (!p.free || first) cue = "Hold " + trigger + (touch ? "" : " to grapple");
          } else if (!p.free) cue = "Close in on the Titan";
          else if (first)
            cue =
              g.hits || g.partHits
                ? "Aim at a Titan"
                : shot === "surface"
                  ? trigger + "  ·  Swing"
                  : "Aim at a Titan or anchor";
        }
      }
      $("tStrike").classList.toggle("ready", p.ready && !keepDodge);
      $("tStrike").classList.toggle("gold", !!counter);
    } else {
      bar("youBar", you.hp / you.maxHp);
      bar("enemyBar", e.hp / e.maxHp);
      bar("power", you.stamina * 0.01);
      write("powerValue", Math.round(you.stamina));
      write(
        "signature",
        (you.equipped?.name || you.move) +
          " · " +
          (you.special > 0 ? you.special.toFixed(1) + "s" : you.stamina < 26 ? "Recharging" : "Ready"),
      );
      if (you.ward > 0) cue = "Shielded";
      else if (you.brace) cue = "Guarding";
      else if (you.wind && !you.resolved) {
        cue = you.move;
        color = "on";
      } else if (you.id === "war" && hints && g.elapsed > 0.31 && g.elapsed < 6 && !g.swings)
        cue = touch
          ? "Forge to draw  ·  Skill to create"
          : pad
            ? "Y to draw  ·  LB / RB to choose  ·  RT to cast"
            : "R to draw  ·  1–4 to choose  ·  Space to cast";
      else if (
        hints &&
        g.elapsed > 1 &&
        g.elapsed < 6 &&
        g.hits === 0 &&
        !g.next &&
        !you.attackTime &&
        !you.light &&
        you.pos.distanceTo(e.pos) > 14
      )
        cue = touch ? "Move in and punch" : pad ? "Move in and press X" : "Hold W to close in  ·  J to punch";
      $("tHook").classList.toggle("ready", !you.special && you.stamina >= 26);
    }
    if (g.practice) coach(g, touch, pad, write);
    $("cue").hidden = !cue;
    if (cue) {
      write("cue", cue);
      $("cue").className = color;
    }
  }
  return { draw, reset };
}
