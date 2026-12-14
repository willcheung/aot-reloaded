import * as T from "three";
import {
  cam,
  scene,
  renderer,
  lighting,
  atmosphere,
  night,
  V,
  ready,
  blocks,
  clamp,
  pi,
  size,
  light,
  mesh,
  shadow,
  glow,
} from "./stage.js";
import { pilot, colossus } from "./actors.js";
import { yard, surface, names } from "./simulation.mjs";
import { audio, breeze, sound, mute, muted } from "./sound.js";
const el = (id) => document.getElementById(id),
  canvas = renderer.domElement;
let hero = pilot(),
  giants = [0, 1, 2].map(colossus),
  spot = shadow(scene, 2.9);
let hard = false;
let status = "title",
  game,
  a,
  clock = 0,
  last = 0,
  q = 1,
  record = 0,
  shake = 0,
  flash = 0,
  toast = 0,
  swing = 0;
try {
  record = Number(localStorage.getItem("bellfall-best")) || 0;
} catch {}
const cables = [0, 1].map(() => mesh(scene, new T.CylinderGeometry(0.015, 0.015, 1, 6), light(0xbbfffd)));
const arc = mesh(
  scene,
  new T.RingGeometry(1.8, 1.94, 48, 1, 0, pi * 1.4),
  new T.MeshBasicMaterial({
    color: 0xadffff,
    transparent: true,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
  }),
);
let pulse = mesh(
  scene,
  new T.SphereGeometry(1, 48, 24),
  new T.MeshBasicMaterial({
    color: 0xff4719,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
    side: T.DoubleSide,
    wireframe: true,
    blending: T.AdditiveBlending,
  }),
);
const sparks = new T.InstancedMesh(new T.OctahedronGeometry(0.115), light(0xffcf72), 110),
  sparkData = [];
scene.add(sparks);
sparks.frustumCulled = false;
let dummy = new T.Object3D(),
  burstTime = 0,
  burst = glow(scene, 0xff8532, 0, 0, 0, 15);
function burstAt(p) {
  burstTime = 0.87;
  burst.position.copy(p);
  for (let i = 0; i < 110; i++)
    sparkData[i] = new V(Math.random() - 0.5, Math.random() - 0.4, Math.random() - 0.5)
      .normalize()
      .multiplyScalar(4 + Math.random() * 19);
}
function effects(dt) {
  burstTime = Math.max(0, burstTime - dt);
  sparks.visible = burst.visible = burstTime > 0;
  if (burstTime) {
    let dur = 0.87 - burstTime;
    burst.material.opacity = Math.max(0, 1 - dur * 3);
    sparkData.forEach((v, i) => {
      dummy.position.copy(burst.position).addScaledVector(v, dur);
      dummy.position.y -= dur * dur * 12;
      dummy.scale.set(burstTime, burstTime, burstTime * 5);
      dummy.lookAt(dummy.position.clone().add(v));
      dummy.updateMatrix();
      sparks.setMatrixAt(i, dummy.matrix);
    });
    sparks.instanceMatrix.needsUpdate = true;
  }
  flash = Math.max(0, flash - dt * 2.2);
  shake = Math.max(0, shake - dt * 1.22);
  el("impact").style.opacity = flash;
  arc.visible = a.slash > 0;
  if (arc.visible) {
    arc.position.copy(a.p);
    arc.position.y += 1.25;
    arc.rotation.set(pi * 0.39, -a.yaw, swing * 9, "YXZ");
    arc.material.opacity = a.slash * 2.1;
    arc.scale.setScalar(1 + (0.36 - a.slash) * 4);
    swing += dt;
  }
  let e = a.enemy;
  pulse.visible = e.flash > 0;
  if (pulse.visible) {
    pulse.position.copy(e.core);
    pulse.scale.setScalar(2 + (0.55 - e.flash) * 100);
    pulse.material.opacity = e.flash * 0.65;
  }
  for (let i = 0; i < 2; i++) {
    let line = cables[i];
    line.visible = !!a.hook;
    if (!a.hook) continue;
    let p = new V((i ? 1 : -1) * 0.25, 1.18, 0).applyQuaternion(hero.root.quaternion).add(a.p);
    let dir = a.hook.clone().sub(p);
    line.position.copy(p).addScaledVector(dir, 0.5);
    line.scale.y = dir.length();
    line.quaternion.setFromUnitVectors(new V(0, 1, 0), dir.normalize());
  }
}
function note(text, len = 1.4) {
  el("toast").textContent = text;
  toast = len;
}
function event(s) {
  sound(s);
  if (s === "warn") note("Dodge the toll", 0.93);
  if (s === "guard") note("Guarded", 0.72);
  if (s === "spawn" && a) note(names[a.stage], 1.22);
  if (s === "hurt") {
    shake = 0.42;
    flash = 0.92;
    el("impact").style.setProperty("--color", "#ff2914");
    note("Hit  −" + ((hard ? 40 : 24) + a.stage * 5), 0.72);
  }
  if (s === "hit" || s === "break") {
    burstAt(a.enemy.core);
    shake = 0.21;
    flash = 0.42;
    el("impact").style.setProperty("--color", "#ffba4d");
    note(s === "hit" ? "Core fractured" : "Warden fallen", s === "hit" ? 0.57 : 1.69);
  }
  if (s === "dash") shake = 0.066;
  if (s === "won" || s === "lost") finish(s);
}
const keys = new Set(),
  once = new Set();
function key(k, on) {
  if (on) {
    if (!keys.has(k)) once.add(k);
    keys.add(k);
  } else keys.delete(k);
}
function clear() {
  keys.clear();
  once.clear();
}
function start() {
  try {
    audio();
  } catch {
    el("audio").hidden = true;
  }
  if (status !== "pause") {
    a = null;
    game = yard(blocks, event, hard);
    night(hard);
    a = game.a;
    clock = 0;
    cam.fov = 64;
    shake = flash = burstTime = toast = 0;
  }
  status = "playing";
  clear();
  el("menu").hidden = true;
  el("hud").hidden = false;
  if (matchMedia("(pointer:fine)").matches) canvas.requestPointerLock?.()?.catch(() => {});
  last = performance.now();
}
function menu(mode, title, description, label) {
  status = mode;
  clear();
  breeze(0);
  document.exitPointerLock?.();
  el("menu").hidden = false;
  el("hud").hidden = true;
  el("start").textContent = label;
  el("result").textContent = description;
  el("night").hidden = mode === "pause";
  el("night").textContent = hard ? "Day hunt" : "Night hunt";
  el("quit").hidden = mode !== "pause";
  el("quit").textContent = "End hunt";
  document.querySelector("h1").textContent = title;
  el("best").textContent = record ? "Best  /  " + record.toLocaleString() + " pts" : "";
}
function home() {
  hard = false;
  night(false);
  a = null;
  game = yard(blocks);
  a = game.a;
  flash = burstTime = shake = 0;
  menu(
    "title",
    "Bellfall",
    "Three wardens walk the city. Grapple into the air and shatter their golden cores.",
    "Begin hunt",
  );
}
function finish(mode) {
  if (a.score > record) {
    record = a.score;
    try {
      localStorage.setItem("bellfall-best", record);
    } catch {}
  }
  let desc = a.hits + " strikes  ·  " + a.time.toFixed(1) + " s  ·  " + a.score.toLocaleString() + " pts. ";
  menu(
    mode,
    mode === "won" ? "Victory" : "Fallen",
    desc +
      (mode === "won"
        ? "The bells are silent."
        : hard && a.time >= 75
          ? "Time expired. Strike earlier on the approach."
          : "Dash just before the red bar fills."),
    hard ? "Night retry" : "Hunt again",
  );
}
function pause() {
  if (status === "playing")
    menu(
      "pause",
      "Paused",
      matchMedia("(pointer:coarse)").matches
        ? "Hold Grapple and steer with the arrows. Tap Strike as the core turns blue."
        : "Hold Space to grapple. Follow the guard arrow with A or D, then click to strike.",
      "Resume",
    );
}
el("night").onclick = () => {
  hard = !hard;
  start();
};
el("start").onclick = start;
el("quit").onclick = home;
el("learn").onclick = () => el("manual").showModal();
el("close").onclick = () => el("manual").close();
el("audio").onclick = () => {
  mute();
  el("audio").textContent = "Sound · " + (muted ? "Off" : "On");
};
el("quality").onclick = () => {
  redraw = true;
  q = q === 1 ? 0.69 : 1;
  size(q);
  renderer.shadowMap.enabled = q === 1;
  el("quality").textContent = "Graphics · " + (q === 1 ? "High" : "Low");
};
if (!document.fullscreenEnabled) el("full").hidden = true;
el("full").onclick = () =>
  document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();

document.onpointerlockchange = () => {
  if (!document.pointerLockElement) pause();
};
// Dispatch touch activation to the original button, avoiding compatibility
// mouse events retargeted after layout or focus changes.
for (let button of document.querySelectorAll("button:not([data-k])")) {
  button.addEventListener(
    "touchend",
    (event) => {
      event.preventDefault();
      const finger = event.changedTouches[0];
      const rect = button.getBoundingClientRect();
      if (
        finger.clientX >= rect.left &&
        finger.clientX <= rect.right &&
        finger.clientY >= rect.top &&
        finger.clientY <= rect.bottom
      )
        button.click();
    },
    { passive: false },
  );
}
el("pause").onclick = pause;
window.onblur = pause;
document.onvisibilitychange = () => {
  if (document.hidden) pause();
};
window.onkeydown = (e) => {
  if (el("manual").open || e.repeat) return;
  if (e.code === "KeyP" || e.code === "Escape") {
    if (status === "playing") pause();
    else if (status === "pause" && e.code === "KeyP") start();
    return;
  }
  if (status !== "playing") return;
  if (e.code === "KeyF") a.focus = !a.focus;
  e.preventDefault();
  key(e.code, true);
};
window.onkeyup = (e) => key(e.code, false);
window.oncontextmenu = (e) => e.preventDefault();
canvas.onpointerdown = (e) => {
  if (status === "playing" && e.pointerType === "mouse") key(e.button === 2 ? "Mouse2" : "KeyJ", true);
};
window.addEventListener("pointerup", (e) => {
  if (e.pointerType === "mouse") key(e.button === 2 ? "Mouse2" : "KeyJ", false);
});
function look(x, y) {
  if (status !== "playing" || a.focus) return;
  a.yaw += x * 0.00265;
  a.pitch = clamp(a.pitch - y * 0.00265, -1.22, 1.22);
}
window.onmousemove = (e) => look(e.movementX, e.movementY);
for (let b of document.querySelectorAll("[data-k]")) {
  b.onpointerdown = (e) => {
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    key(b.dataset.k, true);
  };
  b.onlostpointercapture = () => key(b.dataset.k, false);
}
function update(dt) {
  let has = (k) => +keys.has(k);
  let dx = has("ArrowRight") - has("ArrowLeft"),
    dy = has("ArrowDown") - has("ArrowUp");
  if (dx || dy) {
    a.focus = false;
    look(dx * dt * 820, dy * dt * 640);
  }
  game.tick(dt, {
    x: has("KeyD") - has("KeyA"),
    y: has("KeyW") - has("KeyS"),
    grab: has("Space") || has("Mouse2"),
    roof: has("KeyQ"),
    jump: once.has("KeyE"),
    attack: once.has("KeyJ"),
    dash: once.has("ShiftLeft") || once.has("ShiftRight"),
  });
  once.clear();
  clock = a.time;
  toast = Math.max(0, toast - dt);
  breeze(a.v.length());
}
function camera(dt) {
  if (status === "title") {
    hero.root.visible = true;
    let portrait = cam.aspect < 1;
    cam.fov = portrait ? 73 : 60;
    let k = clamp(cam.aspect / 1.6, 0.6, 1.25);
    cam.position.set(portrait ? -0.86 : -1.26 * k, 16.55, portrait ? 64.4 : 63.7);
    cam.lookAt(portrait ? -0.48 : -4.08 * k + Math.sin(clock * 0.34) * 0.17, portrait ? 12.8 : 16.6, 50);
  } else {
    let speed = a.v.length(),
      dir = new V(
        Math.sin(a.yaw) * Math.cos(a.pitch),
        Math.sin(a.pitch),
        -Math.cos(a.yaw) * Math.cos(a.pitch),
      );
    let pivot = a.p.clone().add(new V(0, 1.44, 0)),
      side = new V(Math.cos(a.yaw), 0, Math.sin(a.yaw));
    let distance = 4.9 + Math.min(2.4, speed * 0.063);
    cam.fov += (64 + Math.min(speed * 0.41, 18) + (a.boost ? 8 : 0) - cam.fov) * (1 - Math.exp(-dt * 5));
    let offset = dir
      .clone()
      .multiplyScalar(-distance)
      .addScaledVector(side, 1.04 + (a.hook ? 0.58 : 0));
    offset.y += 1.05;
    cam.position.copy(pivot);
    for (let i = 1; i <= 20; i++) {
      let next = pivot.clone().addScaledVector(offset, i / 20);
      let obstruction = surface(blocks, next, 0.18) + 0.38;
      if (next.y < obstruction) {
        if (obstruction > pivot.y + 1.4) break;
        next.y = obstruction;
      }

      cam.position.copy(next);
    }
    hero.root.visible = cam.position.distanceTo(pivot) > 0.79;
    cam.position.x += (Math.random() - 0.5) * shake;
    cam.position.y += (Math.random() - 0.5) * shake;
    cam.lookAt(pivot.addScaledVector(dir, Math.max(4, a.focus ? a.range : 15)));
    cam.rotateZ(a.lean * 0.061);
  }
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
}
function hud() {
  let e = a.enemy;
  el("count").textContent = a.stage + Number(!!a.delay) + " / 3";
  el("name").textContent = names[a.stage];
  el("timer").textContent = hard ? Math.max(0, 75 - a.time).toFixed(1) + " s" : "";
  if (el("hp").dataset.hp !== e.hp + "-" + e.max) {
    el("hp").dataset.hp = e.hp + "-" + e.max;
    el("hp").innerHTML = Array.from({ length: e.max }, (_, i) =>
      i < e.hp ? "<i></i>" : '<i class="empty"></i>',
    ).join("");
  }
  el("warn").hidden = !e.charge;
  el("warn").firstElementChild.style.transform = "scaleX(" + e.charge + ")";
  el("toast").style.opacity = clamp(toast * 4, 0, 1);
  el("life").style.width = a.life + "%";
  el("gas").style.width = a.gas + "%";
  el("health").textContent = a.life;
  el("energy").textContent = Math.round(a.gas);
  el("mode").textContent = a.focus ? "Free look" : "Focus";
  el("aim").hidden = a.focus;
  let proj = e.core.clone().project(cam),
    mark = el("mark");
  mark.hidden = !!a.delay || proj.z > 1 || Math.abs(proj.x) > 1 || Math.abs(proj.y) > 1;
  mark.style.left = (proj.x + 1) * 50 + "%";
  mark.style.top = (1 - proj.y) * 50 + "%";
  mark.style.color = a.armed ? "var(--mint)" : "var(--gold)";
  mark.lastElementChild.textContent = Math.round(a.range) + " m";
  let touch = matchMedia("(pointer:coarse)").matches;
  let side = a.side < 0 ? (touch ? "◀ Left" : "◀ Hold A") : touch ? "Right ▶" : "Hold D ▶";
  let cue = a.delay
    ? ""
    : e.shield
      ? e.charge > 0.72
        ? touch
          ? "Dash!"
          : "Shift  ·  Dash!"
        : "Shielded  ·  Ready dash"
      : a.armed
        ? touch
          ? "Strike!"
          : "Click  ·  Strike!"
        : a.gas < 7
          ? "Release to recharge"
          : e.charge > 0.67
            ? touch
              ? "Dash!"
              : "Shift  ·  Dash!"
            : a.side && a.lean * a.side < 0.38 && a.range < 22
              ? side
              : a.stun
                ? ""
                : a.hook
                  ? a.hook === e.core
                    ? "Closing in"
                    : "Roof tether"
                  : touch
                    ? "Hold Grapple"
                    : "Hold Space  ·  Grapple";
  el("cue").hidden = !cue;
  el("cue").textContent = cue;
  el("cue").style.color = a.armed ? "var(--mint)" : "var(--gold)";
}
function draw(dt) {
  let e = a.enemy,
    g = giants[a.stage];
  giants.forEach((m) => (m.root.visible = m === g));
  g.root.position.copy(e.pos);
  g.root.rotation.y = e.yaw;
  let fall = a.delay ? 1 - a.delay / 2.15 : 0;
  g.root.rotation.x = -fall * 1.3;
  g.root.position.y = -fall * fall * 21;
  g.guard.visible = e.shield;
  g.pose(clock, e.walk, e.charge, e.hit);
  hero.root.position.copy(a.p);
  hero.root.rotation.y = -a.yaw;
  hero.pose(clock, a.v.length(), !a.ground, !!a.hook, a.slash ? a.slash / 0.36 : 0, a.lean, a.boost);
  let floor = surface(blocks, a.p);
  spot.position.set(a.p.x, floor + 0.025, a.p.z);
  spot.material.opacity = 0.96 / (1 + Math.abs(a.p.y - floor));
  camera(dt);
  effects(dt);
  atmosphere(clock);
  lighting(a.p);
  if (status === "playing") hud();
  renderer.render(scene, cam);
}
function frame(now) {
  let dt = clamp((now - last) * 0.001, 0, 0.08);
  last = now;
  if (ready()) {
    if (status === "playing") {
      update(dt);
      redraw = true;
    } else if (status === "title") clock += dt;
    if (status === "title" || status === "playing" || !document.body.dataset.ready || redraw) {
      draw(dt);
      redraw = false;
    }
    if (!document.body.dataset.ready) {
      document.body.dataset.ready = "1";
      el("start").disabled = false;
    }
  }
  requestAnimationFrame(frame);
}
let redraw = true;
window.onresize = () => {
  size(q);
  redraw = true;
};
home();
requestAnimationFrame(frame);
