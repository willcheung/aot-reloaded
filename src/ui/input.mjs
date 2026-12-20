import { canRefuel } from "../game/supply.mjs";
import { mouseLook } from "./pointer.mjs";
const keys = {
  KeyB: "refuel",
  KeyJ: "strike",
  KeyT: "part",
  ShiftLeft: "dash",
  ShiftRight: "dash",
  KeyC: "jump",
  KeyX: "dive",
  KeyG: "pin",
  Space: "hook",
  KeyQ: "left",
  KeyE: "right",
  KeyF: "look",
  KeyK: "heavy",
  KeyV: "shift",
  KeyR: "forge",
  Digit1: "recipe",
  Digit2: "recipe",
  Digit3: "recipe",
  Digit4: "recipe",
  Digit5: "recipe",
};
const valid = new Set([
  ...Object.keys(keys),
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ArrowRight",
  "ArrowLeft",
  "ArrowDown",
  "ArrowUp",
]);
export function controller({
  canvas,
  camera,
  prefs,
  active,
  pause,
  menu,
  interact,
  getGame,
  toggleGrapple,
  toggleFreeLook,
  padMenu,
  padChanged,
}) {
  const held = new Map();
  const pointer = mouseLook({ canvas, active, pause, getGame });
  let cursor = null,
    stamp = 0;
  let padX = 0,
    padZ = 0,
    stick = -1,
    dx = 0,
    dy = 0,
    pressed = {},
    controllerActive = false;
  const pad = document.querySelector("#pad");
  // Looking with a second finger should leave the stick and Hook finger
  // alone. Only a drag that started on the world requests this temporary view.
  let swipe = null,
    borrowedView = null,
    recenter = 0;
  function restoreView() {
    if (borrowedView && borrowedView === getGame() && borrowedView.p.free) borrowedView.toggleLook();
    borrowedView = null;
    swipe = null;
    recenter = 0;
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (!active() || e.pointerType !== "touch" || !document.body.classList.contains("touch")) return;
    const g = getGame();
    if (!g || g.you || g.down || g.swarm?.shift) return;
    e.preventDefault();
    if (swipe) return;
    canvas.setPointerCapture(e.pointerId);
    swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  });
  canvas.addEventListener("pointermove", (e) => {
    if (swipe?.id !== e.pointerId || !active()) return;
    const g = getGame();
    if (!g || g.down || g.you || g.swarm?.shift) return restoreView();
    const x = e.clientX - swipe.x,
      y = e.clientY - swipe.y;
    if (!swipe.moved && Math.hypot(x, y) < 4) return;
    if (!g.p.free) {
      g.toggleLook();
      borrowedView = g;
      // Start at the live viewing angle, even halfway around a large target.
      const m = camera.matrixWorld.elements;
      g.p.view = Math.atan2(-m[8], m[10]);
      g.p.pitch = Math.asin(Math.max(-1, Math.min(1, -m[9])));
    }
    const scale = 3.15 / Math.max(315, Math.min(innerWidth, innerHeight));
    dx += x * scale;
    dy -= y * scale;
    swipe.x = e.clientX;
    swipe.y = e.clientY;
    swipe.moved = true;
  });
  function stopSwipe(e) {
    if (swipe?.id !== e.pointerId) return;
    swipe = null;
    recenter = getGame()?.p.cable === "titan" ? 0.14 : 0.48;
  }
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"])
    canvas.addEventListener(name, stopSwipe);
  function usingPad(enabled) {
    if (enabled === controllerActive) return;
    controllerActive = enabled;
    document.body.classList.toggle("controller", enabled);
    padChanged(enabled);
  }
  window.addEventListener(
    "pointerdown",
    (event) => {
      if (event.button !== 2) usingPad(false);
    },
    true,
  );
  function hold(code, key) {
    if (held.has(code)) return;
    // A fast release and second press can both arrive between rendered
    // frames. Count that edge, but never synthesize one for key repeat
    // or a second device holding the same action.
    if (!digital(key)) {
      if (key === "hook") pressed.hookStart = true;
      if (key === "left" || key === "right")
        pressed.sideStart = (pressed.sideStart || 0) | (key === "left" ? 1 : 2);
    }
    held.set(code, key);
    if (!getGame()?.you) {
      if (key === "recipe" && /^Digit[1-3]$/.test(code)) pressed.skill = Number(code.slice(-1));
      if (/^skill[1-3]$/.test(key)) pressed.skill = Number(key.slice(-1));
      if (code === "pad6") pressed.skill = 1;
    }
    if (key === "part") pressed.part = 1;
    if (getGame()?.mode === "hunt") {
      if (key === "target" || key === "previous") pressed.part = key === "target" ? 1 : -1;
      if (key === "forge") pressed.nape = true;
    }
    if (key === "hook" && getGame()?.you) pressed.heavy = true;
    if (getGame()?.trial && (key === "forge" || key === "target" || key === "previous"))
      pressed.rewind = true;
    if (getGame()?.swarm && (key === "forge" || key === "target" || key === "previous"))
      pressed.cycle = key === "previous" ? -1 : 1;
    if (["dash", "strike", "jump", "look", "heavy", "shift", "refuel"].includes(key)) pressed[key] = true;
    if (getGame()?.you?.id === "war") {
      if (key === "recipe") pressed.recipe = Number(code.slice(-1)) - 1;
      if (key === "left" || key === "right") pressed.cycle = key === "left" ? -1 : 1;
      if (key === "forge") pressed.forge = true;
    }
  }
  const release = (code) => held.delete(code);
  let viewTime = null;
  function clear() {
    cursor = null;
    viewTime = null;
    restoreView();
    held.clear();
    dx = dy = padX = padZ = 0;
    stick = -1;
    pressed = {};
    pad.firstElementChild.style.transform = "";
    for (let a of document.querySelectorAll(".held")) a.classList.remove("held");
  }
  function digital(name) {
    for (let v of held.values()) if (v === name) return true;
    return false;
  }
  window.addEventListener("keydown", (e) => {
    if (e.metaKey || e.altKey || e.ctrlKey) return;
    usingPad(false);
    if (!active()) {
      if (!e.repeat) menu(e);
      return;
    }
    if (e.code === "Escape" || e.code === "KeyP") {
      e.preventDefault();
      if (!e.repeat) pause();
      return;
    }
    if (!valid.has(e.code)) return;
    e.preventDefault();
    if (!e.repeat) {
      if (e.code === "KeyF") {
        restoreView();
        dx = dy = 0;
        return toggleFreeLook();
      }
      if (e.code === "KeyG" && !getGame()?.trial) return toggleGrapple();
      hold(e.code, keys[e.code] || e.code);
    }
  });
  window.addEventListener("keyup", (e) => release(e.code));
  window.addEventListener("contextmenu", (e) => {
    if (active()) e.preventDefault();
  });
  canvas.addEventListener("mousedown", (e) => {
    if (!active()) return;
    if (e.button !== 0 && !(e.button === 1 && getGame()?.trial)) return;
    e.preventDefault();
    pointer.retry();
    interact();
    hold("mouse" + e.button, e.button === 1 ? "pin" : "strike");
  });
  window.addEventListener("mouseup", (e) => release("mouse" + e.button));
  canvas.addEventListener(
    "wheel",
    (e) => {
      if (!active() || !(getGame()?.swarm || getGame()?.mode === "hunt") || !e.deltaY || e.ctrlKey) return;
      e.preventDefault();
      if (e.timeStamp - wheelTime < 145) return;
      wheelTime = e.timeStamp;
      usingPad(false);
      if (getGame()?.swarm) pressed.cycle = Math.sign(e.deltaY);
      else pressed.part = Math.sign(e.deltaY);
    },
    { passive: false },
  );
  let wheelTime = -Infinity;
  window.addEventListener("mousemove", (e) => {
    if (!active()) return;
    const g = getGame();
    if (g?.assisted && e.target === canvas && !e.sourceCapabilities?.firesTouchEvents) {
      const r = canvas.getBoundingClientRect();
      if (
        cursor &&
        !g.p.free &&
        !cursor.free &&
        cursor.x === (2 * (e.clientX - r.left)) / r.width - 1 &&
        cursor.y === 1 - (2 * (e.clientY - r.top)) / r.height
      )
        return;
      cursor = {
        x: g.p.free ? 0 : (2 * (e.clientX - r.left)) / r.width - 1,
        y: g.p.free ? 0 : 1 - (2 * (e.clientY - r.top)) / r.height,
        stamp: ++stamp,
        free: g.p.free,
        life: 0.32,
      };
    } else cursor = null;
    if (g?.p.free) {
      dx += e.movementX * 0.0031;
      dy -= e.movementY * 0.0031;
    }
  });
  canvas.addEventListener("mouseleave", () => {
    cursor = null;
  });
  function steer(e) {
    if (stick !== e.pointerId) return;
    const rect = pad.getBoundingClientRect(),
      radius = rect.width * 0.38;
    let x = (e.clientX - rect.left - rect.width * 0.5) / radius,
      z = (rect.top + rect.height * 0.5 - e.clientY) / radius;
    let k = Math.max(1, Math.hypot(x, z));
    padX = x / k;
    padZ = z / k;
    pad.firstElementChild.style.transform = "translate(" + padX * radius + "px," + -padZ * radius + "px)";
  }
  pad.addEventListener("pointerdown", (e) => {
    if (!active() || e.button !== 0 || stick !== -1) return;
    e.preventDefault();
    pad.setPointerCapture(e.pointerId);
    stick = e.pointerId;
    steer(e);
  });
  pad.addEventListener("pointermove", steer);
  pad.addEventListener("lostpointercapture", (e) => {
    if (e.pointerId !== stick) return;
    stick = -1;
    padX = padZ = 0;
    pad.firstElementChild.style.transform = "";
  });
  for (let b of document.querySelectorAll("#touch button, #skills button, #partSelect, #refuel")) {
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      if (!active() || e.button !== 0) return;
      b.setPointerCapture(e.pointerId);
      hold("finger" + e.pointerId, b.dataset.key);
      b.classList.add("held");
    });
    const off = (e) => {
      release("finger" + e.pointerId);
      if (!digital(b.dataset.key)) b.classList.remove("held");
    };
    for (let k of ["pointercancel", "pointerup", "lostpointercapture"]) b.addEventListener(k, off);
  }
  // A connected standard gamepad mirrors the same held and edge-triggered actions.
  const map = {
    0: "jump",
    1: "dash",
    2: "strike",
    3: "look",
    4: "left",
    5: "right",
    6: "heavy",
    7: "hook",
    8: "part",
    10: "skill2",
    11: "dive",
    12: "shift",
    13: "skill3",
    14: "previous",
    15: "target",
  };
  let previous = 0,
    consumed = 0;
  const dead = (v) => (Math.abs(v) > 0.19 ? v : 0);
  function gamepad(dt) {
    let pad;
    try {
      pad = Array.from(navigator.getGamepads?.() || []).find((p) => p?.mapping === "standard");
    } catch {} // An embedded browser may restrict the Gamepad API.
    if (!pad) {
      for (let i in map) release("pad" + i);
      viewTime = null;
      previous = consumed = 0;
      usingPad(false);
      return [0, 0];
    }
    const axes = pad.axes.map(dead);
    const bits = pad.buttons.reduce((v, b, i) => (b.pressed ? v | (1 << i) : v), 0);
    const edges = bits & ~previous;
    previous = bits;
    consumed &= bits;
    if (edges || axes.some((v) => Math.abs(v) > 0.35)) usingPad(true);
    if (!active()) {
      // Do not carry the menu's confirm button or drawing trigger into combat.
      consumed = bits;
      if (controllerActive)
        padMenu({ dt, axes, tap: (i) => !!(edges & (1 << i)), down: (i) => !!(bits & (1 << i)) });
      return [0, 0];
    }
    if (edges & (1 << 9)) {
      pause();
      consumed = bits;
      return [0, 0];
    }
    // View still switches body parts on tap. Only a deliberate hold
    // that starts AND stays beside the spare can use it.
    const view = 1 << 8;
    if (edges & view && canRefuel(getGame())) viewTime = 0;
    if (viewTime !== null) {
      if (!(bits & view)) {
        if (viewTime < 0.5) pressed.part = 1;
        viewTime = null;
      } else {
        consumed |= view;
        if (!canRefuel(getGame())) viewTime = null;
        else if ((viewTime += dt) >= 0.5) {
          pressed.refuel = true;
          viewTime = null;
        }
      }
    }
    for (let i in map) {
      const code = "pad" + i,
        key = i === "3" && getGame()?.you?.id === "war" ? "forge" : map[i];
      if (bits & ~consumed & (1 << i)) hold(code, key);
      else release(code);
    }
    dx += (axes[2] || 0) * dt * 2.9;
    dy -= (axes[3] || 0) * dt * 2.1;
    return [axes[0] || 0, -axes[1] || 0];
  }
  return {
    clear,
    pointer,
    usingPad: () => controllerActive,
    sample(dt) {
      let [cx, cz] = gamepad(dt);
      if (
        cursor &&
        (controllerActive || cursor.free !== getGame()?.p.free || (cursor.free && (cursor.life -= dt) <= 0))
      )
        cursor = null;
      if (borrowedView && (pressed.look || (!swipe && (recenter -= dt) <= 0))) restoreView();
      if (swipe?.moved && borrowedView) {
        borrowedView.p.lookHold = 0.46;
        if (borrowedView.trial) borrowedView.trial.manual = 0.46;
      }
      const rate = prefs.lookSpeed / 100;
      dx *= rate;
      dy *= prefs.invertY ? -rate : rate;
      let x = Number(held.has("KeyD")) - Number(held.has("KeyA")) + padX + cx;
      let z = Number(held.has("KeyW")) - Number(held.has("KeyS")) + padZ + cz;
      dx += (Number(held.has("ArrowRight")) - Number(held.has("ArrowLeft"))) * dt * 2.62;
      dy += (Number(held.has("ArrowUp")) - Number(held.has("ArrowDown"))) * dt * 2.02;
      const o = {
        x: Math.min(1, Math.max(-1, x)),
        z: Math.min(1, Math.max(-1, z)),
        dx,
        dy,
        ...pressed,
        cursor,
        jump: getGame()?.you ? digital("jump") : !!pressed.jump,
        rise: digital("jump"),
        dive: digital("dive"),
        pin: digital("pin"),
        hook: digital("hook"),
        right: digital("right"),
        left: digital("left"),
      };
      pressed = {};
      dx = dy = 0;
      return o;
    },
  };
}
