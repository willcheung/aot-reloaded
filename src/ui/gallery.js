import { V, clamp, lerp, pi, smooth, decay } from "../shared.mjs";
import { cast, roster } from "../characters/blueprints.mjs";
import { demos, cutTakes, takeFor } from "../animation/scout-study.mjs";
import { streetTitans } from "../characters/swarm-cast.mjs";
import { groupTilt } from "../characters/procession.js";
import { gripCenter } from "../animation/ivory.mjs";
import { titanPose } from "../animation/motion.mjs";
import { stoneFrame, stonePose, releasePhase } from "../animation/boulder.mjs";
import { creations } from "../game/forge.mjs";
import * as T from "three";
const $ = (id) => document.getElementById(id);
const modes = ["fullBody", "portrait", "perform", "groupRun", "fallPose"];
const sites = ["rooftops", "bellTower", "avenue"];
const openingAngles = { attack: 0.089, female: 0.018, jaw: 0.113, war: 0.101 };
function startingPitch(view, id) {
  if (view === 3) return -0.154;
  if (view === 4) return 0;
  if (view === 1) return 0.013;
  return view === 0 && id === "jaw" ? 0.149 : 0.032;
}
export function gallery({ select, exit, touch, onChange, imprint }) {
  const surface = $("turntable");
  const buttons = modes.map((id) => ({ node: $(id), text: $(id).textContent, title: $(id).title }));
  const active = new Map();
  let index = 0,
    boss = 0,
    street = 0,
    swarm = false,
    view,
    drag,
    stage,
    paused,
    site = 0,
    slow = false,
    available = [];
  function standingYaw() {
    return swarm ? 0.107 : (openingAngles[roster[index].id] ?? 0.323);
  }
  function reset(i, keep = false, crowd = false) {
    swarm = crowd;
    if (swarm) street = i;
    else boss = i;
    index = i;
    $("gallery").classList.remove("scout");
    $("studyScout").setAttribute("aria-pressed", "false");
    for (const { node, text, title } of buttons) {
      node.textContent = text;
      node.title = title;
    }
    for (const id of sites) $(id).hidden = false;
    setReplayLabels(false);
    if (!keep || (!swarm && view === 3)) view = 0;
    stage = {
      site,
      revision: 0,
      yaw: view === 4 ? -0.21 : view === 3 ? 0 : view === 2 && !swarm ? 0.858 : standingYaw(),
      pitch: startingPitch(view, !swarm && roster[i].id),
      zoom: 1,
      clock: 0,
      distance: 0,
      face: +(view === 1),
      mode: view,
      index,
      actor: swarm ? streetTitans[i] : null,
    };
    active.clear();
    play(true);
    const { name, move, id } = stage.actor ?? roster[i];
    available = id === "war" ? [imprint(), ...creations].filter(Boolean) : [];
    $("studyIndex").textContent =
      "0" + (i + 1) + " / 0" + (swarm ? streetTitans : roster).length + "  ·  " + (stage.actor?.gait ?? move);
    $("studyName").textContent = name + " Titan";
    $("studySwarm").setAttribute("aria-pressed", swarm);
    $("studyBosses").setAttribute("aria-pressed", !swarm);
    $("perform").textContent = swarm ? "Run" : "Attack";
    $("groupRun").hidden = !swarm;
    highlight();
  }
  function hasGrip() {
    return !stage?.scout && !swarm && roster[index].id === "war";
  }
  function hint(pad) {
    if (stage?.grip) {
      $("viewerHints").textContent = pad
        ? "Sticks to orbit and zoom  ·  L3 to turn around"
        : touch
          ? "Drag to rotate  ·  Tap Grip again to turn around"
          : "Drag to rotate  ·  Press 4 to turn around";
      return;
    }
    $("viewerHints").textContent = pad
      ? "Sticks to orbit and zoom  ·  A view  ·  R3 collection  ·  X pause  ·  B back"
      : touch
        ? "Drag to rotate  ·  Pinch to zoom"
        : "Drag to rotate  ·  Scroll to zoom";
  }
  function play(start) {
    paused = !start;
    $("holdPose").setAttribute("aria-label", paused ? "Play animation" : "Pause animation");
    $("holdPose").title = (paused ? "Play" : "Pause") + " animation (Space)";
    $("holdPose")
      .querySelector("use")
      .setAttribute("href", paused ? "#play" : "#pause");
    onChange();
  }
  function replay(i = site) {
    if (stage.scout) {
      stage.sequence = null;
      stage.clock = 0;
      play(true);
      return;
    }
    if (view !== 4) return;
    stage.site = site = i;
    stage.clock = 0;
    stage.revision++;
    play(true);
    highlight();
  }
  function halfSpeed() {
    if (stage.rest || (view !== 4 && !stage.scout)) return;
    slow = !slow;
    highlight();
  }
  function highlight() {
    hint(document.body.classList.contains("controller"));
    for (const [i, key] of ["scoutFace", "scoutBody"].entries()) {
      $(key).hidden = !stage.scout;
      $(key).setAttribute("aria-pressed", stage.rest === (i ? "body" : "face"));
    }
    for (const [id, demo] of [
      ["scoutSwing", 5],
      ["scoutCut", 6],
    ]) {
      $(id).hidden = !stage.scout;
      $(id).setAttribute("aria-pressed", !!stage.scout && stage.demo === demo && !stage.rest);
    }
    $("replayTime").hidden = !stage.scout || !!stage.rest;
    $("cutViews").hidden = !showingCut();
    if (showingCut()) {
      for (const [i, shot] of cutTakes.entries())
        $("cut" + shot.label).setAttribute("aria-pressed", i === (stage.take ?? 0));
      $("cutWide").setAttribute("aria-pressed", !!stage.wide);
    }
    $("halfSpeed").hidden = $("replayFall").hidden = !!stage.rest;
    $("studyGrip").hidden = !hasGrip();
    $("studyGrip").setAttribute("aria-pressed", !!stage.grip);
    $("viewerHints").hidden = view === 4 || !!stage.scout;
    $("fallControls").hidden = view !== 4 && !stage.scout;
    $("halfSpeed").setAttribute("aria-pressed", slow);
    for (const [i, key] of sites.entries()) $(key).setAttribute("aria-pressed", i === site);
    for (let [i, key] of modes.entries())
      $(key).setAttribute(
        "aria-pressed",
        !stage.grip && !stage.rest && i === (stage.scout ? stage.demo : view),
      );
  }
  function setReplayLabels(scout) {
    for (const dir of ["Left", "Right"]) {
      const el = $("study" + dir);
      el.title = (dir === "Left" ? "Previous " : "Next ") + (scout ? "replay" : "Titan");
      el.setAttribute("aria-label", el.title);
    }
    const button = $("replayFall"),
      label = scout ? "Replay move" : "Replay fall";
    button.title = label + " (R)";
    button.setAttribute("aria-label", label);
    $("fallControls").setAttribute("aria-label", scout ? "Scout replay" : "Fall replay");
  }
  function demonstrate(n, rest = n == null ? "face" : null) {
    active.clear();
    stage = { scout: true, demo: n ?? demos.length - 1, rest, clock: 0, yaw: 0, pitch: 0, zoom: 1 };
    $("gallery").classList.add("scout");
    $("studyBosses").setAttribute("aria-pressed", "false");
    $("studySwarm").setAttribute("aria-pressed", "false");
    $("studyScout").setAttribute("aria-pressed", "true");
    $("studyIndex").textContent = rest ? "Survey Corps" : "Mikasa  ·  0" + (n + 1) + " / 0" + demos.length;
    $("studyName").textContent = rest ? "Mikasa Ackerman" : demos[n].name;
    $("groupRun").hidden = false;
    for (const [i, { node }] of buttons.entries()) {
      node.textContent = demos[i].button;
      node.title = demos[i].name + " (" + (i + 1) + ")";
    }
    for (const id of sites) $(id).hidden = true;
    setReplayLabels(true);
    if (rest) $("fallControls").setAttribute("aria-label", "Inspect Mikasa");
    play(true);
    highlight();
  }
  function gripView() {
    if (!hasGrip()) return;
    // Keep the exact animation frame while changing sides, even on pause.
    const reverse = stage.grip && Math.cos(stage.yaw) >= 0;
    stage.mode = view = 0;
    stage.grip = true;
    stage.study = null;
    stage.face = 0;
    stage.yaw = reverse ? pi : standingYaw();
    stage.pitch = startingPitch(0);
    stage.zoom = 1;
    highlight();
    onChange();
  }
  function switchMode(n) {
    if (stage.scout) return demonstrate(n);
    if (n === 3 && !swarm) return gripView();
    if (stage.grip && n !== 0) stage.yaw = standingYaw();
    stage.grip = false;
    if (view === 3 || n === 3) stage.yaw = n === 3 ? 0 : 0.107;
    if (view === 4 && n !== 4) {
      stage.yaw = standingYaw();
      stage.study = null;
    }
    if (n === 4 && view !== 4) stage.yaw = -0.21;
    stage.mode = view = n;
    stage.pitch = startingPitch(n, !swarm && roster[index].id);
    stage.zoom = 1;
    if (n === 4) {
      stage.pitch = 0;
      replay();
      return;
    }
    if (swarm) {
      if (n === 3) stage.clock = 0.21;
    } else if (n === 2) {
      stage.clock = 0.21;
      if (stage.yaw === standingYaw()) stage.yaw = 0.858;
    } else if (stage.yaw === 0.858) stage.yaw = standingYaw();
    play(true);
    highlight();
  }
  function cycle(d) {
    if (stage.scout)
      return demonstrate(
        stage.rest ? (d === 1 ? 0 : demos.length - 1) : (stage.demo + d + demos.length) % demos.length,
      );
    const n = swarm ? streetTitans.length : roster.length;
    const i = (index + d + n) % n;
    if (!swarm) select(i);
    reset(i, true, swarm);
  }
  function collection(next = !swarm) {
    if (next !== swarm || stage.scout) reset(next ? street : boss, true, next);
  }
  function portrait(rest) {
    if (!stage.rest) return demonstrate(undefined, rest);
    stage.rest = rest;
    stage.zoom = 1;
    stage.pitch = 0;
    highlight();
    onChange();
  }
  function cycleView() {
    if (stage.scout) return portrait(stage.rest === "face" ? "body" : "face");
    replay((site + 1) % sites.length);
  }
  const showingCut = () => stage.scout && stage.demo === 6 && !stage.rest;
  function switchShot(take) {
    if (!showingCut()) return;
    stage.take = take;
    stage.yaw = stage.pitch = 0;
    stage.zoom = 1;
    replay();
    highlight();
  }
  function toggleWide() {
    if (!showingCut()) return;
    stage.wide = !stage.wide;
    stage.yaw = stage.pitch = 0;
    stage.zoom = 1;
    highlight();
    onChange();
  }
  for (const [i, shot] of cutTakes.entries())
    $("cut" + shot.label).addEventListener("click", () => switchShot(i));
  $("cutWide").addEventListener("click", toggleWide);
  const scrub = $("poseScrub");
  function seek(frame) {
    if (!stage.scout || stage.rest) return;
    const end = Math.ceil(takeFor(stage).duration * 120) - 1;
    stage.clock = clamp(frame, 0, end) / 120;
    stage.seeking = true;
    play(false);
  }
  // On portrait screens the collection controls sit above the image.
  // Leave room for them and the controls under the character's boots.
  function frameSize() {
    if (!showingCut() || !stage.wide) return;
    const safe = stage.safe;
    if (safe?.width === innerWidth && safe.height === innerHeight) return;
    const bound = innerWidth <= innerHeight ? "cutViews" : "lineups";
    const top = $(bound).getBoundingClientRect().bottom / innerHeight;
    const bottom = $("viewerControls").getBoundingClientRect().top / innerHeight;
    stage.safe = {
      width: innerWidth,
      height: innerHeight,
      span: Math.max(0.36, bottom - top),
      center: (top + bottom) * 0.5,
    };
  }
  function timeBar() {
    frameSize();
    const duration = takeFor(stage).duration;
    const now = stage.clock % duration;
    scrub.max = Math.ceil(duration * 120) - 1;
    scrub.value = Math.floor(now * 120 + 1e-7);
    scrub.setAttribute("aria-valuetext", now.toFixed(2) + " seconds");
    $("replayClock").textContent = now.toFixed(2);
    $("replayEnd").textContent = duration.toFixed(2);
  }
  scrub.addEventListener("input", () => seek(+scrub.value));
  $("scoutCut").addEventListener("click", () => demonstrate(6));
  $("scoutSwing").addEventListener("click", () => demonstrate(5));
  $("scoutFace").addEventListener("click", () => portrait("face"));
  $("scoutBody").addEventListener("click", () => portrait("body"));
  $("studyGrip").addEventListener("click", gripView);
  $("studyScout").addEventListener("click", () => demonstrate());
  $("studySwarm").addEventListener("click", () => collection(true));
  $("studyBosses").addEventListener("click", () => collection(false));
  for (let [i, id] of modes.entries()) $(id).addEventListener("click", () => switchMode(i));
  sites.forEach((key, i) => $(key).addEventListener("click", () => replay(i)));
  $("replayFall").addEventListener("click", () => replay());
  $("halfSpeed").addEventListener("click", halfSpeed);
  $("studyLeft").addEventListener("click", () => cycle(-1));
  $("studyRight").addEventListener("click", () => cycle(1));
  $("galleryBack").addEventListener("click", exit);
  $("holdPose").addEventListener("click", () => play(paused));
  function zoom(f) {
    stage.zoom = clamp(stage.zoom * f, 0.554, stage.grip ? 1.39 : stage.mode === 1 ? 1.86 : 2.35);
    onChange();
  }
  function tiltBy(amount) {
    const bias = stage.mode === 3 ? groupTilt(innerWidth / innerHeight) : 0;
    const low = stage.mode === 1 || stage.rest ? -0.79 : -0.32;
    stage.pitch = clamp(stage.pitch + amount, low - bias, (bias ? 1.28 : 1.11) - bias);
  }
  surface.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      zoom(Math.exp(-clamp(e.deltaY, -190, 190) * 0.0018));
    },
    { passive: false },
  );
  const gap = () => {
    const [a, b] = active.values();
    return Math.max(6, Math.hypot(b.x - a.x, b.y - a.y));
  };
  surface.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    surface.setPointerCapture(e.pointerId);
    active.set(e.pointerId, { x: e.clientX, y: e.clientY });
    drag = active.size > 1 ? gap() : 0;
  });
  surface.addEventListener("pointermove", (e) => {
    if (!active.has(e.pointerId)) return;
    const old = active.get(e.pointerId),
      x = e.clientX,
      y = e.clientY;
    active.set(e.pointerId, { x, y });
    if (active.size > 1) {
      let next = gap();
      zoom(next / drag);
      drag = next;
    } else {
      const gain = 5.61 / Math.min(innerWidth, innerHeight);
      stage.yaw -= (x - old.x) * gain;
      tiltBy((y - old.y) * gain * 0.62);
      onChange();
    }
  });
  surface.addEventListener("lostpointercapture", (e) => active.delete(e.pointerId));
  surface.addEventListener("dblclick", () => (stage.scout ? replay() : switchMode(view === 1 ? 0 : 1)));
  return {
    reset,
    hint,
    pad({ axes, tap, dt }) {
      if (tap(1) || tap(3)) return exit();
      if (tap(7)) return stage.scout ? collection(swarm) : demonstrate();
      if (tap(11)) showingCut() ? toggleWide() : collection();
      if (tap(4) || tap(14)) cycle(-1);
      if (tap(5) || tap(15)) cycle(1);
      const views = stage.scout
        ? demos.map((_, i) => i)
        : swarm || hasGrip()
          ? [0, 1, 2, 3, 4]
          : [0, 1, 2, 4];
      const at = views.indexOf(stage.scout ? stage.demo : stage.grip ? 3 : view);
      if (tap(0) || tap(13)) switchMode(views[(at + 1) % views.length]);
      if (tap(12)) switchMode(views[(at + views.length - 1) % views.length]);
      if (tap(10)) stage.grip ? gripView() : stage.scout && !stage.rest ? replay() : cycleView();
      if (showingCut()) {
        if (tap(6)) switchShot(((stage.take ?? 0) + 1) % cutTakes.length);
      }
      if (tap(8)) halfSpeed();
      if (tap(2) || tap(9)) play(paused);
      stage.yaw -= dt * (axes[0] || 0) * 2.72;
      tiltBy(dt * (axes[1] || 0) * 1.62);
      if (axes[3]) zoom(Math.exp(-axes[3] * dt * 1.2));
    },
    tick(dt) {
      if (stage.scout) {
        if (!paused) stage.clock += dt * (slow ? 0.5 : 1);
        if (!stage.rest) timeBar();
        return stage;
      }
      if (!paused) {
        stage.clock += dt * (view === 4 && slow ? 0.5 : 1);
        if (swarm && view === 2) {
          const strideSpeed = stage.actor.id === "slender" ? 0.346 : 0.211;
          stage.distance += dt * strideSpeed * stage.actor.height;
        }
      }
      stage.face = lerp(stage.face, +(view === 1), decay(10.6, dt));
      if (available.length) {
        const form = view === 2 ? available[Math.floor(stage.clock / 3.65) % available.length] : null;
        if (stage.form !== form) {
          stage.form = form;
          $("studyIndex").textContent =
            "0" + (index + 1) + " / 0" + roster.length + "  ·  " + (form?.name || roster[index].move);
        }
      }
      return stage;
    },
    key(ev) {
      const code = ev.code;
      if (ev.target === scrub && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(code)) return;
      const keys = {
        Escape: exit,
        KeyI: exit,
        KeyS: () => {
          if (!ev.repeat) collection();
        },
        ArrowLeft: () => cycle(-1),
        ArrowRight: () => cycle(1),
        Digit1: () => switchMode(0),
        Digit2: () => switchMode(1),
        Digit3: () => switchMode(2),
        Digit4: () => {
          if (!ev.repeat) switchMode(3);
        },
        Digit5: () => switchMode(4),
        Digit6: () => {
          if (!ev.repeat) stage.scout ? collection(swarm) : demonstrate();
        },
        Digit7: () => {
          if (!ev.repeat && stage.scout) demonstrate(5);
        },
        Digit8: () => {
          if (!ev.repeat && stage.scout) demonstrate(6);
        },
        Comma: () => seek(+scrub.value - 1),
        Period: () => seek(+scrub.value + 1),
        KeyW: () => {
          if (!ev.repeat) toggleWide();
        },
        KeyT: () => {
          if (!ev.repeat && showingCut()) switchShot(((stage.take ?? 0) + 1) % cutTakes.length);
        },
        KeyC: cycleView,
        KeyR: () => replay(),
        KeyL: halfSpeed,
        Space: () => play(paused),
        KeyA: () => (stage.yaw += 0.19),
        KeyD: () => (stage.yaw -= 0.19),
        Equal: () => zoom(1.13),
        Minus: () => zoom(0.87),
      };
      if (keys[code]) {
        ev.preventDefault();
        keys[code]();
        onChange();
      }
    },
  };
}
export function studioKey(scene) {
  const key = new T.DirectionalLight(0xffefda, 1.76);
  scene.add(key, key.target);
  key.visible = false;
  return key;
}
export function study(m, cam, key, stage) {
  const { clock: t, mode, face, distance = 0, pitch, zoom } = stage;
  let yaw = stage.yaw;
  let info = stage.actor ?? cast[m.id],
    low = m.id === "jaw",
    beast = m.id === "beast";
  m.root.position.set(0, 0, 0);
  m.root.rotation.set(0, 0, 0);
  m.root.scale.setScalar(info.height / 1.8);
  const time = t % 3.65;
  const perform = mode === 2 && !stage.actor;
  const wind = perform
    ? clamp((time - 0.28) / 1.32, 0, 1) * (1 - smooth((time - 2.45) / (beast ? 0.19 : 0.22)))
    : 0;
  const smash = perform && time >= 1.6 && time < 2.64 ? (time - 1.6) / 1.04 : 0;
  let release;
  if (beast && smash >= releasePhase && smash < 0.94) {
    // Sample the instant of separation even if the viewer skips over that frame.
    titanPose(m, 1.6 + releasePhase * 1.04, { wind: 1, smash: releasePhase, aim: 0.033 });
    release = stonePose(m, stoneFrame());
  }
  if (low) m.root.position.y = info.height * 0.079 * Math.sin(smash * pi);
  if (stage.actor) {
    const walk = mode === 2 ? 1 : 0;
    // Track a lap of the square. The camera keeps its bearing relative
    // to the runner and the ground moves at the speed of the planted foot.
    const radius = 24,
      a = distance / radius;
    yaw += a;
    m.root.position.set(radius * (1 - Math.cos(a)), 0, radius * Math.sin(a));
    m.root.rotation.y = a;
    titanPose(m, t, {
      normal: true,
      walk,
      run: walk,
      phase: (distance * info.cadence) / info.height,
      aim: 0.012,
      portrait: face,
    });
  } else
    titanPose(m, t, {
      wind,
      smash,
      pounceRest: low && perform && time >= 2.64 ? time - 2.64 : null,
      // Face is a continuous camera zoom. Keep the stance throughout, even
      // while the camera is returning from a close-up.
      show: !perform && m.id in openingAngles ? 1 : 0,
      aim: low ? 0.07 : 0.033,
    });
  let h = info.height,
    ht = info.joints[0] - info.top;
  const point = m.bones.head.localToWorld(
    new V(0, (ht * 0.466 - info.head * 0.37) * m.scale, info.head * m.scale * (beast ? 0.78 : 0.178)),
  );
  const center = new V(
    m.root.position.x,
    h * (low ? (mode === 2 ? 0.38 : 0.231) : perform ? 0.48 : 0.495),
    low ? h * (perform ? 0.206 : 0.14) : m.root.position.z,
  ).lerp(point, face);
  // Preserve room on the hammer side of the frame. A centered portrait
  // crop would otherwise cut through the head of the hammer.
  let clearance = 0;
  if (m.id === "war") {
    const narrowFrame = (1 - smooth((cam.aspect - 0.75) / 0.65)) * (1 - face);
    if (perform) {
      const lift = smooth((time - 0.24) / 1.1) * (1 - smooth((time - 1.58) / 0.55));
      const follow = smooth((time - 1.59) / 0.47) * (1 - smooth((time - 2.16) / 0.52));
      clearance = 0.16 * lift;
      center.x += h * (0.095 + 0.093 * lift) * (1 - face);
      center.z += stage.form ? 5.6 * (1 - lift) : h * 0.21 * follow;
      center.y += lift * h * 0.212;
    } else {
      center.x += 0.067 * h * narrowFrame;
      center.y += 0.051 * h * (1 - face);
      center.z -= 0.031 * h * narrowFrame;
      if (stage.grip) {
        m.sides[1].hand.localToWorld(gripCenter(m, center));
        center.y += h * 0.01;
      }
    }
  }
  const narrow = clamp(0.88 - cam.aspect, 0, 0.63);
  let display = low ? (perform ? 0.64 : 0.626) : perform || stage.actor ? 1 : m.id === "war" ? 1.114 : 1.039,
    travel = mode === 2 ? (low ? 1.52 : m.id === "war" ? 1.32 + clearance : 1.128) : 1;
  let height =
    Math.max(
      display * 1.39,
      ((stage.actor?.normal
        ? mode === 2 && info.gait === "Bank"
          ? 1.065
          : 0.96
        : low
          ? 0.91
          : beast
            ? 0.843
            : m.id === "war"
              ? perform
                ? 1.27
                : 1.14
              : 0.642) +
        0.06) /
        cam.aspect,
    ) * h;
  const faceHeight =
    ht * m.scale * m.root.scale.y * Math.max(low ? 2.37 : 2.09, (low ? 1.96 : 1.36) / cam.aspect);
  let scale = Math.exp(lerp(Math.log(height * travel), Math.log(faceHeight), face));
  if (stage.grip) scale /= 13;
  cam.fov = 38 + 9 * narrow;
  const range = scale / (2 * Math.tan((cam.fov * pi) / 360)) / zoom;
  cam.position
    .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    .multiplyScalar(range)
    .add(center);
  cam.position.y = Math.max(1.1, cam.position.y);
  cam.up.set(0, 1, 0);
  cam.lookAt(center);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  key.visible = true;
  key.position.set(
    Math.sin(yaw - 0.83) * 44 + m.root.position.x,
    center.y + 31,
    Math.cos(yaw - 0.83) * 44 + m.root.position.z,
  );
  key.target.position.copy(center);
  const solo = stage.actor && mode === 2 ? { model: m, h } : null;
  return { range, wind, smash, release, crowd: solo ? { swarm: { units: [solo] }, e: solo } : null };
}
