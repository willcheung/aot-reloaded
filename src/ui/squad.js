import { scouts } from "../game/scouts.mjs";
import { chapters, supportingRole } from "../game/campaign.mjs";
import { moves } from "../game/skills.mjs";

const $ = (id) => document.getElementById(id);

// Preview the same actor used in the run, even before earning the kit.
// Browsing the roster has no effect on the equipped pilot.
export function squadView({ story, interact, change, returnTo, device }) {
  let stage, chapter, selection, drag;
  const buttons = scouts.map((scout, i) => {
    const button = document.createElement("button");
    button.innerHTML =
      '<i aria-hidden="true" class="likeness" data-scout="' +
      scout.name +
      '"></i><span>' +
      scout.name +
      "</span><small></small>";
    button.onfocus = () => {
      if (selection !== i) preview(i);
    };
    button.onclick = () => {
      interact();
      if (selection !== i) preview(i);
      button.focus({ preventScroll: true });
    };
    $("candidates").append(button);
    return button;
  });
  function preview(i) {
    selection = (i + scouts.length) % scouts.length;
    const scout = scouts[selection],
      locked = selection > story.unlocked();
    const role = supportingRole(scout, chapter);
    const wearing = story.pilot(chapter) === scout;
    stage.pilot = scout.name;
    stage.yaw = -0.27;
    $("pilotName").textContent = scout.full;
    for (const [index, button] of buttons.entries()) {
      button.setAttribute("aria-pressed", index === selection);
      button.querySelector("small").textContent =
        index > story.unlocked()
          ? "Locked"
          : supportingRole(scouts[index], chapter)
            ? "On duty"
            : scouts[index] === story.pilot(chapter)
              ? "Equipped"
              : "Ready";
    }
    for (const [index, stat] of [...$("pilotStats").children].entries()) {
      const value = Math.round(100 * (index ? scout.agility : scout.speed));
      stat.querySelector("b").textContent = value + "%";
      stat.querySelector("i").style.width = value / 1.25 + "%";
    }
    const move = moves.find((m) => m.id === scout.move);
    const { pad, touch } = device();
    const key = pad
      ? "Press " + (move?.pad ?? "X")
      : touch
        ? "Tap " + (move?.name ?? "Strike")
        : move
          ? "Press " + (moves.indexOf(move) + 1)
          : "Click";
    $("scoutTechnique").querySelector("strong").textContent = scout.technique + "  ·  " + key;
    $("scoutTechnique").querySelector("p").textContent = scout.detail;
    $("equip").disabled = locked || !!role;
    $("equip")
      .querySelector("use")
      .setAttribute("href", locked || role ? "#padlock" : "#play");
    $("equip").querySelector("span").textContent = locked
      ? "Finish " + chapters[selection - 1].title
      : role || (wearing ? "Continue with " : "Equip ") + scout.name;
    $("pilotStatus").textContent = locked
      ? "Unlock in Campaign · Mission " + selection
      : role
        ? "Choose another Scout for this mission."
        : selection
          ? "Scout modes · Personal records only"
          : "Standard kit · Eligible for global scores in Arcade";
  }
  const back = () => {
    interact();
    drag = null;
    returnTo();
  };
  $("backSquad").onclick = back;
  $("equip").onclick = () => {
    if ($("equip").disabled) return;
    story.equip(scouts[selection].name);
    back();
  };
  $("closeUp").onclick = () => {
    interact();
    stage.rest = stage.rest === "face" ? "body" : "face";
    $("closeUp").querySelector("span").textContent = stage.rest === "face" ? "Outfit" : "Face";
  };
  const turn = $("spinScout");
  turn.onpointerdown = (e) => {
    drag = { id: e.pointerId, x: e.clientX, start: stage.yaw };
    turn.setPointerCapture(e.pointerId);
  };
  turn.onpointermove = (e) => {
    if (e.pointerId === drag?.id) stage.yaw = drag.start + (drag.x - e.clientX) * 0.011;
  };
  turn.onlostpointercapture = () => {
    drag = null;
  };
  return {
    open(index, scout = story.pilot(index)) {
      interact();
      chapter = index;
      $("squad").scrollTop = 0;
      stage = { clock: 1.1, rest: "body", yaw: 0, pitch: 0.128, zoom: 1 };
      $("closeUp").querySelector("span").textContent = "Face";
      change("squad");
      preview(scouts.indexOf(scout));
      buttons[selection].focus({ preventScroll: true });
    },
    tick(dt) {
      if (!device().reduced) stage.clock += dt;
      stage.stacked = innerHeight >= innerWidth;
      stage.zoom = stage.stacked ? (stage.rest === "face" ? 0.63 : 0.57) : 1;
      return stage;
    },
    refresh() {
      const angle = stage.yaw;
      preview(selection);
      stage.yaw = angle;
    },
    key(e) {
      if (e.code === "Escape") back();
      else if (["ArrowLeft", "ArrowRight"].includes(e.code)) {
        e.preventDefault();
        preview(selection + (e.code === "ArrowRight" ? 1 : -1));
        buttons[selection].focus({ preventScroll: true });
      } else if (e.code === "Enter" && $("candidates").contains(document.activeElement)) {
        e.preventDefault();
        $("equip").click();
      }
    },
    pad(input) {
      if (input.tap(1)) back();
      else if (input.tap(3)) $("closeUp").click();
      else if (input.tap(0) || input.tap(9)) $("equip").click();
      else if (input.tap(14) || input.tap(15) || input.tap(4) || input.tap(5)) {
        preview(selection + (input.tap(15) || input.tap(5) ? 1 : -1));
        buttons[selection].focus({ preventScroll: true });
      }
      if (Math.abs(input.axes[2]) > 0.15) stage.yaw += input.axes[2] * input.dt * 2;
    },
  };
}
