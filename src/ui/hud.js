import { turnNeedle, aimGuide, showBearing } from "./sightline.mjs";
import { bladeReward, pulseReward, showReward } from "./reward.mjs";
import { coach } from "./school.js";
import { paintStrikeCue, strikeCue } from "./strike-cue.mjs";
import { focusRemaining } from "../game/blade.mjs";
import { returnTarget } from "../game/follow-cut.mjs";
import { timeLeft } from "../game/openings.mjs";
import { canRefuel } from "../game/supply.mjs";
import { sat } from "../shared.mjs";
import { releaseAt, counterWindow, clearedSwipe } from "../game/rival.mjs";
import { parts, guidedPoint, integrity, strength, downed, priorityPart } from "../game/zones.mjs";
import { braced, napeDefense } from "../game/vulnerability.mjs";
import { inSweep, sweepTime } from "../game/nape.mjs";
import { fastestThreat } from "../game/swarm.mjs";
import { radar } from "./radar.js";
import { fullCharge, canShift, shiftForm, shiftRadius } from "../game/shift.mjs";
import { horizontal } from "../characters/giant.mjs";
import { titanReach } from "../game/grapple.mjs";
import { dashGas } from "../game/traversal.mjs";
import { wagonStrength } from "../game/campaign.mjs";
import { moves } from "../game/skills.mjs";
import { activeGate, flightTime } from "../game/trial.mjs";
import { featherCount } from "../world/woodland.mjs";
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
// Put the relevant injury state at the crosshair. The Titan's name doubles
// as the optional touch override, without a second target selector.
function partStatus(g, touch, defense) {
  const { p, e } = g;
  const zone = p.zone;
  const lock = e.refractory?.[zone] || 0;
  const down = downed(e);
  const guarded = defense === "hand" || defense === "stance";
  $("targetName").disabled = !touch || !e.hp || !!p.pass || down || !!g.down || !!g.swarm?.shift;
  $("segments").classList.toggle("guarded", guarded);
  $("partLabel").hidden = !zone;
  write("partLabel", parts[zone]);
  let status = "";
  if (zone) {
    const bars = integrity(e, zone);
    status = lock ? Math.ceil(lock) + "s" : "◆".repeat(bars) + "◇".repeat(strength(e, zone) - bars);
  } else if (down) status = e.pose.rise ? "Rising" : "Down";
  else if (guarded) status = defense === "stance" ? "Sealed" : "Guarded";
  write("partBars", status);
  return lock;
}
function mark(g, cam, needle, ready = g.p.ready, hints = false, defense = "") {
  const { e, p } = g;
  const aim = g.trial ? activeGate(g.trial).center : guidedPoint(p, e);
  const point = aim.clone().project(cam);
  const liningUp = p.pass?.drive?.high && p.pass.age < p.pass.duration - 0.61;
  let outside = Math.abs(point.x) > 0.93 || Math.abs(point.y) > 0.84 || point.z > 1 || point.z < 0;
  let visible =
    ready ||
    p.aim?.over ||
    p.order ||
    liningUp ||
    p.zone ||
    downed(e) ||
    ((p.dist > 10 || defense) && Math.abs(p.angle) > 1.41 && p.cable !== "roof");
  // The target name also lives in the corner. Give the blades and the
  // first part of the reaction the centre of the screen to themselves.
  const cutting = !g.trial && (!!p.pass || g.time - e.cuts?.at(-1)?.time < 0.4);
  let target = $("track");
  target.hidden = !!g.trial || (cutting && !liningUp) || outside || e.hp <= 0 || !visible;
  target.classList.toggle("tracking", !!liningUp);
  let arrow = $("trailMarker");
  // The reticle is authoritative. When a fresh hook would catch a Titan,
  // don't tell the player to turn toward another one or its hidden nape.
  const guide = hints && !cutting && aimGuide(g);
  const bearing = hints && showBearing(g, cam, point);
  arrow.hidden = cutting || (!outside && !guide && !bearing) || e?.hp <= 0 || !!p.preview?.titan;
  if (!target.hidden) {
    target.style.transform =
      "translate(" + ((1 + point.x) * innerWidth) / 2 + "px," + ((1 - point.y) * innerHeight) / 2 + "px)";
    target.classList.toggle("open", ready);
    target.classList.toggle("aligned", ready && p.aligned);
    if (ready) target.style.setProperty("--focus-arc", Math.round(360 * focusRemaining(p)) + "deg");
    const guarded = !p.zone && (defense === "hand" || defense === "stance");
    target.classList.toggle("covered", guarded);
    // Leave the actual hand visible. Put the shield opposite the elbow,
    // flipping it in toward the playfield near the edge of the view.
    const edge = innerWidth < 540 ? 0.44 : 0.64;
    target.classList.toggle("west", guarded && (point.x > edge || (point.x > -edge && e.guard?.side < 0)));
    target.classList.toggle("limb", !!p.zone);
    write("aimRange", p.zone || guarded || ready || liningUp || downed(e) ? "" : Math.round(p.dist) + " m");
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
  let rewardAt = null;
  const needle = turnNeedle();
  const chart = radar($("radar"), $("contacts"));
  const skills = moves.map((move) => {
    const button = $(move.id);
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
      const key = pad ? move.pad : String(i + 1);
      if (kbd.textContent !== key) kbd.textContent = key;
      if (button.disabled) continue;
      const time = p.cooldowns[i];
      const active = move.id === "strike" ? p.pass?.quickStrike : p.pass?.move === move.id;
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
    clearReward();
    for (const [i, { button, move, timer, line }] of skills.entries()) {
      const owned = move.owner === g.p.scout.name;
      button.disabled = !owned;
      button.classList.toggle("signature", owned);
      button.classList.remove("held");
      button.title = owned
        ? move.name + " · " + move.gas + " gas · " + move.cooldown + "s · " + g.p.scout.detail
        : move.name + " · " + move.owner + " only";
      button.setAttribute("aria-label", button.title);
      if (owned) button.setAttribute("aria-keyshortcuts", String(i + 1));
      else button.removeAttribute("aria-keyshortcuts");
      button.dataset.state = owned ? "ready" : "locked";
      timer.textContent = owned ? "" : move.owner;
      line.style.transform = "";
    }
    touch = isTouch;
    lastEnemy = padKnown = null;
    $("objective").classList.remove("learned");
    until = 0;
    $("assistHint").hidden = !!g.you || !!g.trial;
    delete $("reticle").dataset.hook;
    delete $("lock").dataset.line;
    document.body.classList.toggle("duel", !!g.you);
    document.body.classList.toggle("defending", !!g.swarm);
    document.body.classList.toggle("racing", !!g.trial);
    $("progress").hidden = !g.trial;
    if (g.trial) {
      $("gates").replaceChildren(
        ...Array.from({ length: g.trial.finishAt }, () => document.createElement("i")),
      );
      $("danger").hidden = $("glare").hidden = true;
    }
    document.body.classList.remove("shifting");
    $("charge").hidden = $("tShift").hidden = true;
    for (const id of ["contacts", "radar", "defense", "tCycle"]) $(id).hidden = !g.swarm;
    $("touch").hidden = !touch;
    $("scope").hidden = !!g.you;
    $("followUp").hidden = true;
    $("targetName").disabled = true;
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
  function clearReward() {
    if (rewardAt == null) return;
    const box = $("toast");
    box.classList.remove("reward");
    box.style.transform = box.style.opacity = "";
    rewardAt = null;
  }
  function reward(g, receipt) {
    $("toast").classList.remove("intercept");
    showReward($("toast"), receipt);
    rewardAt = g.total;
    until = g.total + (receipt.detail ? 1.05 : 0.78);
  }
  function popup(g, title, subtitle, duration = 1.27, intercept = false) {
    clearReward();
    let box = $("toast");
    box.classList.toggle("intercept", intercept);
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
        [pad ? "X" : "Click", "Boost"],
        [pad ? "B" : "Shift", "Dash / slide"],
        [pad ? "← →" : "R", "Reset"],
      ]);
    }
    $("shortcuts").hidden = !hints;
    $("reticle").hidden = p.cable !== "";
    $("reticle").classList.toggle("attach", !pad && !touch && !!p.sight && !p.pinDown);
    mark(g, cam, needle);
    if (!g.story) write("objective", "Flight trial   ·   " + (g.night ? "Nightfall" : "Daylight"));
    write("targetName", "Gate " + Math.min(t.index + 1, t.finishAt) + " / " + t.finishAt);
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
    if (!g.story)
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
    $("split").className = g.story || delta == null ? "" : delta < 0 ? "ahead" : "behind";
    write("pace", Math.round(p.vel.length()) + " m/s");
    write("lock", p.pin ? "Anchored" : "Free look");
    tank(p.gas);
    const launch = touch ? "Hold Hook" : pad ? "Hold RT" : "Hold Space";
    const boost = touch ? "Boost" : pad ? "X  ·  Boost" : "Click  ·  Boost";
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
  function draw(g, cam, events, hints, usingPad, reduced, input = {}) {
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
      const value = String(p.grappleAssist);
      if ($("assistHint").getAttribute("aria-checked") !== value)
        $("assistHint").setAttribute("aria-checked", value);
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
            String(g.targets.length).padStart(2, "0"),
        );
        $("segments").replaceChildren(...Array.from({ length: e.maxHp }, () => document.createElement("i")));
      } else {
        write("youName", you.name);
        write("enemyName", e.name);
      }
    }
    for (let k of events) {
      if (k.type === "hit" || k.type === "break") {
        if (you)
          popup(
            g,
            k.type === "break" ? e.name + " down" : k.id === "heavy" ? you.move : "Direct hit",
            k.number + " damage",
            0.74,
          );
        else if (k.data?.blade && !g.practice) reward(g, bladeReward(k));
        else
          popup(
            g,
            k.type === "break" ? e.name + " down" : k.id === "perfect" ? "Perfect cut" : "Nape strike",
            null,
            0.8,
          );
      } else if (k.type === "wound")
        popup(g, k.id, k.number + " more " + (k.number === 1 ? "hit" : "hits"), 0.8);
      else if (k.type === "topple")
        popup(
          g,
          k.data?.cut?.diving ? "Diving slash" : "Knockdown",
          k.data?.exposed ? "Arm gave way  ·  Extra time" : k.id + " gave way",
          1.04,
        );
      else if (k.type === "arm")
        popup(g, k.id + " disabled", e.guard ? "Guard still up" : parts[priorityPart(e)] + " exposed", 0.91);
      else if (k.type === "daze") popup(g, "Dazed", braced(e) ? "Cut a leg" : "Nape exposed", 0.88);
      else if (k.type === "resist") popup(g, "Recovering", "Switch targets", 0.75);
      else if (k.type === "hurt") popup(g, "−" + k.number + " HP", null, 0.69);
      else if (k.type === "lifeline")
        popup(g, "Levi blocked the hit", k.number + " damage prevented", 2.1, true);
      else if (k.type === "slipstream") popup(g, "Slipstream", "+" + Math.round(k.number) + " gas", 1.2);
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
      else if (k.type === "evade") {
        if (k.number && !g.practice) reward(g, { label: "Perfect dodge", points: k.number });
        else popup(g, "Perfect dodge", null, 0.83);
      } else if (k.type === "counter")
        reward(g, { label: k.id === "stone" ? "Boulder shattered" : "Parry", points: k.number });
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
        popup(
          g,
          "Blocked",
          braced(e)
            ? "Cut a leg"
            : p.scout.move === "cyclone"
              ? "Wait for blue or use Cyclone"
              : "Wait for blue",
          0.83,
        );
      else if (k.type === "disarm") {
        const detail = k.number ? parts[k.number] + " disabled" : "Cyclone";
        if (k.data?.bonus) reward(g, { label: "Guard broken", points: k.data.bonus, detail });
        else popup(g, "Guard broken", detail, 0.91);
      } else if (k.type === "empty")
        popup(
          g,
          "Out of gas",
          g.district.supply.spent ? "Jump and blades still work" : "Follow the gas marker",
          1.6,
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
    if (rewardAt != null) {
      if (g.total >= until) clearReward();
      else pulseReward($("toast"), g.total - rewardAt, until - g.total, reduced);
    }
    if (g.story) {
      const m = g.story;
      write("score", g.swarm ? m.saved + " / 300" : g.defeated + " / " + g.targets.length);
      write("chain", g.swarm ? "Evacuated" : "Titans down");
    } else {
      write("score", String(g.score).padStart(5, "0"));
      write("chain", g.combo > 1 ? "×" + g.combo + " chain" : "Score");
    }
    const threat = fastestThreat(g);
    const counter = !(p.zone && p.ready) && counterWindow(g, threat);
    const armed = !you && p.counter && threat === p.counter.attacker;
    const shot = g.stones.find((s) => s.sender === threat);
    const sweep = sweepTime(threat);
    const incoming = !threat?.guard?.check || inSweep(p, threat, 0.11 * threat.h, g.district);
    const rear = incoming && Number.isFinite(sweep) && (!shot || sweep < shot.duration - shot.age);
    const danger =
      threat?.hp > 0 &&
      (rear || (threat.wind > 0 && !threat.resolved) || (shot && !Number.isFinite(shot.stop)));
    let keepDodge = false,
      warnDodge = false;
    $("danger").hidden = !danger;
    if (danger) {
      const duration = rear ? (threat.guard.check?.time ?? 0.97) : shot ? shot.duration : releaseAt(threat);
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
          ? (threat.guard.check?.name ?? "Backhand")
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
      technique = null,
      color = "";
    if (!you) {
      const s = g.swarm;
      const sight = $("reticle");
      sight.hidden = !!p.pass || !!(p.grip && p.swing) || (p.ready && (p.aligned || keepDodge));
      sight.classList.toggle("focus", p.ready);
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
        const name = touch ? "Shift" : "Hammer";
        const action = touch ? name : (pad ? "↑" : "V") + "  ·  " + name;
        write("chargeLabel", ready ? action + "    ×" + count : name + "  " + s.charge + " / " + fullCharge);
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
              ? g.story
                ? !s.alive && g.story.wagon && g.story.lastRepair && s.strength < wagonStrength + 8
                  ? "✦  Bell +8 · Wagon moving"
                  : "✦  Repair used"
                : "✦  Bonus secured"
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
        write("followTo", g.story?.team === "knee" ? "Knee" : "Nape");
        write("followTime", (Math.ceil(left * 10) / 10).toFixed(1) + "s");
        bar("followBar", left / g.opening.duration);
      }
      const defense = napeDefense(e, p);
      const lock = partStatus(g, touch, defense);
      for (let i = 0; i < e.maxHp; i++) {
        const bar = $("segments").children[i];
        bar.classList.toggle("live", i < e.hp);
        bar.classList.toggle("half", i + 0.5 === e.hp);
      }
      write("hp", Math.ceil(p.health));
      bar("hpBar", p.health * 0.01);
      tank(p.gas);
      write("pace", Math.round(p.vel.length()) + " M/S");
      write(
        "lock",
        p.lineBrake > 0.4 && p.cable
          ? "Braking"
          : p.pin && !p.primaryPin
            ? "Anchored"
            : p.primaryPin
              ? p.pin.wall
                ? "Wall line"
                : p.pin.tree
                  ? "Tree line"
                  : "Roof line"
              : p.cable === "roof"
                ? g.forest
                  ? "Tree line"
                  : "Roof line"
                : p.cable === "titan"
                  ? "Grappled"
                  : "Free look",
      );
      mark(g, cam, needle, p.ready && !keepDodge, hints, defense);
      const attackable = shot === "titan" || returnTarget(g);
      if (p.pass || p.order || counter || armed || warnDodge) {
        // Keep the reticle clear from the accepted press through the cut.
      } else if (!p.zone && e.guard?.riposte && !e.guard.done && !p.stun && !p.ready && hints) {
        cue = touch || pad ? "Steer to the arm" : "Backhand  ·  A or D to target arm";
        color = "hot";
      } else if (lock && !p.pass && !p.stun) {
        cue = parts[p.zone] + " recovering";
      } else if (
        !p.zone &&
        (defense === "hand" || defense === "stance") &&
        !p.stun &&
        p.cable !== "roof" &&
        (shot !== "surface" || attackable)
      ) {
        const part = defense === "hand" ? "Guarding arm" : "Weak leg";
        if (hints && !g.practice && attackable) {
          technique = strikeCue(g, touch, pad);
          if (technique) {
            technique.combo = "";
            technique.title = part;
          }
        } else
          cue =
            !hints || p.cable === "titan"
              ? "Nape covered"
              : (touch ? "Hook" : pad ? "RT" : "Space") + "  ·  " + part;
        color = "guarded";
      } else if (p.queue || p.relay) {
        cue =
          p.queue?.second || p.relay
            ? "Crosscut  ·  Follow-up"
            : moves[p.queue.index].name + "  ·  Reeling in";
      } else if (p.ready) {
        color = "on";
        const strike = p.zone ? parts[p.zone] : "Strike";
        cue =
          (touch ? "Strike" + (p.zone ? "  ·  " + strike : "") : pad ? "X  ·  " + strike : strike) +
          (p.precision || p.aligned ? "  ✦" : "");
        if (p.technique && hints) {
          cue = "";
          technique = strikeCue(g, touch, pad);
        }
      } else if (!p.gas) {
        cue = "Out of gas";
        color = "hot";
      } else if (!p.zone && defense && p.cable === "titan" && hints && !p.stun && !p.dash) {
        cue = "Close in behind";
      } else if (
        hints &&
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
        cue = touch ? "Dive into range" : (pad ? "R3" : "S + Right click") + "  ·  Dive into range";
      } else if (hints && p.technique && !p.swing && !p.plunge) {
        if (p.lineBrake > 0.4) cue = "Braking";
        else if (g.practice) cue = "Wait for blue";
        else technique = strikeCue(g, touch, pad, input);
      } else if (p.braking && hints && !p.ground && !p.ready && !p.pass) {
        cue = "Feet first";
      } else if (p.pin || p.jet || p.dash || p.plunge || p.skate || p.kick) {
        cue = "";
      } else if (!p.grip && !p.stun && e.hp > 0 && hints && !p.swing) {
        if (p.cable === "titan") {
          if (p.lineBrake > 0.4) cue = "Braking";
          else if (!g.hits && !g.partHits && !p.flightState?.cork && !p.flightState?.rollAngle) {
            cue = "Wait for blue";
          }
        } else if (!p.cable && (shot === "titan" || g.total > 0.38)) {
          const trigger = touch ? "Hook" : pad ? "RT" : "Space";
          const first = g.hits + g.partHits < 2;
          if (line === "release") cue = "Release " + trigger + " to hook again";
          else if (shot === "surface" && !attackable) cue = trigger + "  ·  Swing";
          else if (p.aim?.over && p.zone && p.grappleAssist && shot !== "titan") cue = "";
          else if (!p.grappleAssist) {
            if (!g.hits) cue = g.forest ? "Aim at a trunk" : "Aim at a roof or wall";
          } else if (attackable) {
            if (g.practice) cue = "Hold " + trigger;
            else if (!(input.z < -0.4)) technique = strikeCue(g, touch, pad, input);
          } else if (first) cue = "Aim at a Titan or anchor";
        }
      }
      $("tStrike").classList.toggle(
        "ready",
        (p.ready && !keepDodge) || (touch && technique?.key === "Strike"),
      );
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
        cue = touch
          ? "Move in and punch"
          : pad
            ? "Move in and press X"
            : "Hold W to close in  ·  Click to punch";
      $("tHook").classList.toggle("ready", !you.special && you.stamina >= 26);
    }
    if (padKnown !== pad) {
      padKnown = pad;
      $("actionKeys").innerHTML = keys(
        you
          ? [
              [pad ? "X" : "Click", "Punch"],
              [pad ? "RT" : "Space", "Skill"],
              [pad ? "A" : "Right click", "Guard"],
              [pad ? "B" : "Shift", "Dodge"],
            ]
          : [
              [pad ? "RT" : "Space", "Grapple"],
              ...(pad ? [["X", "Strike"]] : []),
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
    if (g.practice) coach(g, touch, pad, write);
    if (technique && !technique.key && !technique.combo && !technique.title) technique = null;
    $("cue").hidden = !cue && !technique;
    if (technique) paintStrikeCue($("cue"), technique);
    else if (cue) {
      write("cue", cue);
      $("cue").removeAttribute("data-power");
      $("cue").className = color;
    }
  }
  return { draw, reset };
}
