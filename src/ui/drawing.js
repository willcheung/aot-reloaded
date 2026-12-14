import { creations, drawingForm } from "../game/forge.mjs";
import { clamp } from "../shared.mjs";
const $ = (id) => document.getElementById(id);
const glyphs = [
  "M5 33l5-15 5 15 5-29 6 29 4-19 5 19 M17 20l3 4 4-4",
  "M10 34c9-10 29-8 17-29m3 29C23 24 4 26 13 6m7 0c0 10-17 20-1 28m1-28c0 10 17 20 1 28",
  "M20 4l13 6v10q-1 10-13 16Q8 30 7 20V10z M20 9v21M12 12v9l4 5m12-14v9l-4 5",
  "M24 6 9 25l-3 9 9-4 19-21M22 26l-3 8 8-5 7-10M6 20 17 6M10 25l5 5",
];
export function drawingDesk({ select, touch }) {
  const canvas = $("sketch"),
    ctx = canvas.getContext("2d");
  let lines = [],
    stroke = null,
    activeId = null,
    form = null,
    total = 0;
  const tiles = [];
  const label = $("feedback"),
    apply = $("imprint");
  const choices = $("designChoices");
  for (let [index, c] of creations.entries()) {
    let button = document.createElement("button");
    button.innerHTML =
      '<svg viewBox="0 0 40 40"><path d="' +
      glyphs[index] +
      '"/></svg><span>' +
      (touch ? "" : "<kbd>" + (index + 1) + "</kbd>") +
      c.name +
      "</span><small>" +
      c.effect +
      "</small>";
    button.title = "Equip " + c.name;
    button.addEventListener("click", () => select(index));
    choices.append(button);
    tiles.push(button);
  }
  const hint = document.querySelector(".creationHelp"),
    nib = $("padNib");
  let xPad = 0.5,
    yPad = 0.5;
  function device(pad) {
    if (!pad && activeId === "pad") finish({ pointerId: "pad" });
    hint.textContent = pad
      ? "Left stick to aim  ·  RT draw  ·  X undo  ·  Y equip"
      : touch
        ? "Tap a creation or equip a drawing. Use Skill to cast."
        : "Pick a creation or equip a drawing. Press Space to cast.";
  }
  device(false);
  function paint() {
    ctx.clearRect(0, 0, 900, 600);
    ctx.save();
    ctx.strokeStyle = "#bfe6ff33";
    ctx.lineWidth = 1;
    for (let i = -4; i <= 4; i++) {
      ctx.beginPath();
      ctx.moveTo(450 + i * 90, 0);
      ctx.lineTo(450 + i * 90, 600);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 300 + i * 90);
      ctx.lineTo(900, 300 + i * 90);
      ctx.stroke();
    }
    ctx.strokeStyle = "#a3cae244";
    for (let radius of [88, 177, 271]) {
      ctx.beginPath();
      ctx.arc(450, 300, radius, 0, 2 * Math.PI);
      ctx.stroke();
    }
    ctx.lineJoin = ctx.lineCap = "round";
    for (let line of lines) {
      ctx.beginPath();
      for (let [x, y] of line) ctx.lineTo(x * 900, y * 600);
      ctx.shadowBlur = 23;
      ctx.shadowColor = "#5cd6ff";
      ctx.strokeStyle = "#63ccefa3";
      ctx.lineWidth = 15;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#fff9e7";
      ctx.lineWidth = 7;
      ctx.stroke();
    }
    ctx.restore();
    form = drawingForm(lines);
    $("drawPrompt").hidden = !!lines.length;
    apply.disabled = !form;
    label.textContent =
      total >= 540 || lines.length >= 32
        ? "Canvas full · Undo or equip"
        : form
          ? "Imprint  ·  " + form.effect
          : "Tall shapes launch, wide shapes push, and compact shapes pin.";
    $("undoLine").disabled = $("eraseLines").disabled = !lines.length;
  }
  function sample(ev) {
    if (ev.pointerId !== activeId || !stroke || total >= 540) return;
    const r = canvas.getBoundingClientRect();
    let x = clamp((ev.clientX - r.left) / r.width, 0, 1),
      y = clamp((ev.clientY - r.top) / r.height, 0, 1);
    point(x, y);
  }
  function point(x, y) {
    if (!stroke || total >= 540) return;
    const last = stroke.at(-1);
    if (last && Math.hypot(x - last[0], y - last[1]) < 0.011) return;
    stroke.push([Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
    total++;
    paint();
  }
  function finish(e) {
    if (e.pointerId !== activeId) return;
    if (stroke?.length < 2) {
      total -= stroke.length;
      lines.pop();
    }
    stroke = null;
    activeId = null;
    paint();
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (activeId !== null || e.button !== 0 || total >= 540 || lines.length >= 32) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    activeId = e.pointerId;
    stroke = [];
    lines.push(stroke);
    sample(e);
  });
  canvas.addEventListener("pointermove", sample);
  canvas.addEventListener("pointerup", (e) => {
    sample(e);
    finish(e);
  });
  canvas.addEventListener("pointercancel", finish);
  canvas.addEventListener("lostpointercapture", finish);
  function commit() {
    if (form) select(4, form);
  }
  $("undoLine").addEventListener("click", () => {
    if (!stroke) total -= lines.pop()?.length || 0;
    paint();
  });
  $("eraseLines").addEventListener("click", () => {
    lines = [];
    total = 0;
    stroke = null;
    activeId = null;
    paint();
  });
  apply.addEventListener("click", commit);
  return {
    device,
    pad({ axes, dt, down, tap }) {
      if (activeId === null && down(7) && lines.length < 32 && total < 540) {
        activeId = "pad";
        stroke = [];
        lines.push(stroke);
        point(xPad, yPad);
      }
      xPad = clamp(xPad + dt * (axes[0] || 0) * 0.644, 0, 1);
      yPad = clamp(yPad + dt * (axes[1] || 0) * 0.966, 0, 1);
      nib.style.left = xPad * 100 + "%";
      nib.style.top = yPad * 100 + "%";
      if (activeId === "pad") {
        if (down(7)) point(xPad, yPad);
        else finish({ pointerId: "pad" });
      }
      nib.classList.toggle("inking", activeId === "pad");
      if (tap(2)) $("undoLine").click();
      if (tap(3)) apply.click();
    },
    open(a) {
      tiles.forEach((b, i) => b.setAttribute("aria-pressed", a.recipe === i));
      stroke = activeId = null;
      xPad = yPad = 0.5;
      nib.style.left = nib.style.top = "50%";
      nib.classList.remove("inking");
      lines = a.drawing?.strokes.slice() || [];
      total = lines.reduce((n, l) => n + l.length, 0);
      paint();
    },
    key(ev) {
      if (ev.code === "Enter" && document.activeElement?.tagName !== "BUTTON" && form) {
        ev.preventDefault();
        commit();
        return true;
      }
      if (/^Digit[1-4]$/.test(ev.code)) {
        ev.preventDefault();
        select(+ev.code.slice(-1) - 1);
        return true;
      }
      if (ev.code === "Backspace") {
        ev.preventDefault();
        $("undoLine").click();
        return true;
      }
      return false;
    },
  };
}
