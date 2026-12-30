import { alarmGate, convoys, warningBoosts, wagonStrength } from "../game/campaign.mjs";
import { lines } from "../audio/dispatch.js";

const $ = (id) => document.getElementById(id);
const write = (id, label) => {
  if ($(id).textContent !== label) $(id).textContent = label;
};

export function fieldSignals(sound, isMuted) {
  const radio = $("radio"),
    log = $("dialogue"),
    transcript = $("transcript");
  let mission, until, alarm, braced, found, wagon, crossed, turned, tipAt;
  const queue = [];

  function archive(g, name, text, id) {
    const item = document.createElement("li");
    const speaker = document.createElement("strong"),
      words = document.createElement("span");
    const sec = Math.floor(g.total);
    speaker.textContent = name + "  ·  " + Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
    words.textContent = text;
    item.append(speaker, words);
    if (id) {
      const button = document.createElement("button");
      button.innerHTML = '<svg aria-hidden="true"><use href="#volume"/></svg>';
      button.setAttribute("aria-label", "Replay " + name + " · " + text);
      button.title = "Replay voice";
      button.onclick = () => sound("call", id);
      item.append(button);
    }
    transcript.append(item);
    if (transcript.children.length > 100) transcript.firstChild.remove();
  }
  function openLog() {
    const muted = isMuted();
    $("logNote").hidden = !muted;
    for (const button of transcript.querySelectorAll("button")) button.hidden = muted;
    log.showModal();
    transcript.scrollTop = transcript.scrollHeight;
  }
  $("reportLog").onclick = $("pauseLog").onclick = openLog;
  $("closeLog").onclick = () => log.close();
  log.addEventListener("close", () => sound("call", null));
  log.addEventListener("keydown", (e) => e.stopPropagation());

  // Queue speech on the run clock. A pause holds the subtitle where it is.
  // Urgent in-world changes replace stale instructions but stay in the log.
  function say(g, id, caption, speaker = "Hange", urgent = false) {
    const [name, text, start, end] = lines[id] ?? [speaker, caption, 0, 0];
    if (urgent) {
      queue.length = 0;
      until = 0;
    }
    if (name !== "Tip") archive(g, name, text, id);
    // Even a boosted flight must fit the alarm, Levi's reply and the
    // confirmation before the last gate. Leave longer combat calls up.
    const minimum = g.trial && alarm ? 3.15 : 4.25;
    queue.push({ name, text, id, duration: Math.max(minimum, end - start + 0.75, 1.2 + text.length / 15) });
  }
  function captions(g) {
    if (g.total < until) return;
    const line = queue.shift();
    radio.hidden = !line;
    if (!line) return;
    radio.querySelector("i").dataset.scout = line.name;
    radio.querySelector("strong").textContent = line.name;
    radio.querySelector("span").textContent = line.text;
    until = g.total + line.duration;
    sound("call", line.id);
  }
  function reset(g) {
    if (mission !== g.story) transcript.replaceChildren();
    mission = g.story;
    queue.length = 0;
    until = 0;
    alarm = braced = found = turned = crossed = false;
    wagon = !g.swarm || g.swarm.strength >= wagonStrength;
    tipAt = g.total + 7;
    radio.hidden = true;
    $("missionGoal").hidden = !mission || !!g.trial;
    $("crossingMarks").hidden = !mission || !g.swarm;
    $("hud").classList.toggle("story", !!mission);
    $("missionGoal").classList.remove("urgent");
    if (!mission) return;
    if (g.trial) say(g, "race");
    else if (g.swarm) {
      const marks = $("crossingMarks");
      marks.replaceChildren(...convoys.map(() => document.createElement("i")));
      $("bellStatus").style.setProperty("--wagon-limit", wagonStrength + "%");
      mark(g);
      say(g, [mission.shield ? "braced" : "ring", "stretchers", "last"][g.swarm.wave - 1]);
    } else say(g, "knee");
    captions(g);
  }
  function mark(g) {
    const { wave, saved, previous } = g.story;
    for (const [i, part] of [...$("crossingMarks").children].entries()) {
      const fraction =
        i < wave - 1 || (i === wave - 1 && !g.swarm.alive)
          ? 1
          : i === wave - 1
            ? (saved - previous) / 100
            : 0;
      part.style.setProperty("--crossed", fraction * 100 + "%");
    }
  }
  function flight(g, touch, pad) {
    const m = g.story,
      i = g.trial.index;
    if (!alarm && i >= alarmGate) {
      alarm = true;
      sound("distress");
      say(g, "alarm");
    }
    if (!turned && i >= alarmGate + 2) {
      turned = true;
      say(g, "return");
    }
    if (!braced && m.warning >= warningBoosts) {
      braced = true;
      sound("ward");
      say(g, "warning");
    }
    const boost = pad ? "X" : touch ? "Boost" : "Click";
    write("objective", alarm ? "Return to the ward" : "Race Levi");
    const split = Math.min(i, g.levi.trial.index, alarmGate) - 1;
    const delta = split < 0 ? 0 : g.trial.splits[split] - g.levi.trial.splits[split];
    const race =
      split < 0
        ? "Follow the rings"
        : Math.abs(delta) < 0.005
          ? "Neck and neck"
          : (delta > 0 ? "Levi leads · " : "You lead · ") + Math.abs(delta).toFixed(2) + " s";
    write(
      "split",
      !alarm
        ? race
        : braced
          ? "Bell shield earned"
          : boost + " on gold · " + m.warning + " / " + warningBoosts,
    );
  }
  function defense(g, events) {
    const { swarm: s, story: m } = g;
    const ready = s.strength >= wagonStrength;
    if (wagon !== ready && s.alive) {
      wagon = ready;
      if (ready || (s.strength >= wagonStrength - 8 && s.precise < 2))
        say(g, ready ? "moving" : "stopped", null, "Hange", true);
      else say(g, null, "The wagon’s stuck. Keep the footbridge clear!");
    }
    if (events.some((e) => e.type === "ward")) say(g, "held");
    if (events.some((e) => e.type === "break")) mark(g);
    if (!s.alive && !crossed) {
      crossed = true;
      sound("crossing");
      say(
        g,
        null,
        convoys[s.wave - 1] + " across. " + (m.saved - m.previous) + " people safe.",
        "Bell",
        true,
      );
    }
    write(
      "missionGoal",
      convoys[s.wave - 1] +
        (s.alive
          ? ready
            ? " · Wagon safe at 75+"
            : " · Wagon needs 75"
          : " · " + (m.saved - m.previous) + " safe"),
    );
    $("missionGoal").classList.toggle("urgent", !ready && !!s.alive);
  }
  function rescue(g, events) {
    const m = g.story;
    if (m.rescued && !found) {
      found = true;
      sound("signal");
      say(g, "through", null, "Levi", true);
    }
    if (events.some((e) => e.type === "lifeline")) {
      sound("signal");
      say(g, "cover", null, "Levi", true);
    } else if (g.e.id === "armored" && events.some((e) => e.type === "spawn")) say(g, "guard");
    write(
      "missionGoal",
      !m.rescued
        ? "Free Levi · Topple or kill"
        : m.returned
          ? "Levi blocked " + m.blocked + " damage"
          : "Levi blocks next hit",
    );
  }
  function draw(g, events, touch, pad, hints) {
    if (g.trial) flight(g, touch, pad);
    else {
      if (g.swarm) defense(g, events);
      else rescue(g, events);
      if (events.some((e) => ["hit", "break", "arm", "daze", "wound", "topple"].includes(e.type)))
        tipAt = g.total + 7;
      const { p } = g;
      if (
        hints &&
        g.total >= tipAt &&
        g.total > until &&
        !queue.length &&
        !p.pass &&
        !g.next &&
        !g.down &&
        !g.swarm?.shift &&
        $("danger").hidden
      ) {
        const aim = pad ? "Right stick" : touch ? "Swipe" : "Turn";
        const tip = !p.grappleAssist
          ? "Switch on Grapple assist in Pause for guided cuts."
          : !g.swarm && !found && !p.zone
            ? (pad ? "D-pad →" : touch ? "Tap the Titan name" : "Scroll down") +
              " to select a leg. Strike it twice."
            : p.hooked
              ? "Strike on blue. Release the line after a kill."
              : p.preview?.titan
                ? "In range! " + (pad ? "Press X" : touch ? "Tap Strike" : "Click") + " to attack."
                : aim + " toward the arrow. Move closer to hook.";
        say(g, null, tip, "Tip");
        tipAt = g.total + 14;
      }
    }
    captions(g);
  }
  return { draw, reset, hasLog: () => !!transcript.childElementCount };
}
