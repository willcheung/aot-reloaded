import { titanDetail } from "../animation/titan-detail.mjs";
import { fallStudy, frameFall } from "../animation/fall-study.mjs";
import { scoutLens, scoutPortrait, scoutStudy } from "../animation/scout-study.mjs";
import { animateHead } from "../animation/scout-detail.mjs";
import { hands } from "../animation/grip.mjs";
import { debris } from "./debris.js";
import { fadeAt, clearAt } from "../animation/fall.mjs";
import { cameraRig } from "./camera.mjs";
import { effects } from "./effects.js";
import * as T from "three";
import { V, smooth, pi } from "../shared.mjs";
import { skinCuts } from "./cuts.js";
import { crowdVeil } from "./crowd-frame.mjs";
import { lens, targetLight, scoutLight, bodyLabels } from "./lens.js";
import { breach } from "./breach.js";
import { lanterns } from "./lanterns.js";
import { flares } from "./flares.js";
import { haze } from "./weather.js";
import { steamFlow } from "./steam.mjs";
import { makeWorld } from "./sky.js";
import { frameOpening, openingCrowd, frameExtra } from "../ui/title.mjs";
import { roost } from "../world/roost.js";
import { study, studioKey } from "../ui/gallery.js";
import { procession } from "../characters/procession.js";
import { manifestations } from "./hardening.js";
import { createActor } from "../characters/actor.js";
import { fallenGear } from "../characters/costume.js";
import { placeScout } from "./scout-placement.mjs";
import { roster } from "../characters/blueprints.mjs";
import { launch } from "../world/ward.mjs";
import { startPoint, clearingStart } from "../world/woodland.mjs";
import { pacePilot } from "./ghost.js";
import { canister } from "../world/canister.js";
import { belfry } from "../world/belfry.js";
import { shiftTiming, shiftPose } from "../game/shift.mjs";
export function viewport(canvas, playSound, skins = new Map()) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
    alpha: false,
  });
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.16;
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(56, 1, 0.065, 800);
  const world = makeWorld(scene),
    film = lens(renderer, world),
    weather = haze(scene, world.chimneys, world.dusk);
  const props = roost(scene);
  const scouts = new Map();
  // Keep the animation rig authoritative for gameplay, replays and controls.
  // Only the visible actor contributes geometry, cable ports and blade trails.
  let hero, avatar, pace, edge;
  function poseSkin(time, player, portrait = false) {
    if (avatar === hero) return;
    avatar.root.visible = hero.root.visible;
    if (hero.root.visible) avatar.pose(hero, time, player, portrait);
  }
  function rider(name) {
    if (!scouts.has(name)) {
      const model = createActor("rider", 0, name);
      const view = skins.get(name) ?? model;
      const rim = { value: 0 };
      if (view === model) scoutLight(model.mesh.material, rim);
      else {
        const materials = new Set();
        view.root.traverse((o) => {
          if (o.isMesh && o.material.isMeshStandardMaterial) materials.add(o.material);
        });
        for (const material of materials) scoutLight(material, rim);
      }
      scouts.set(name, { hero: model, avatar: view, pace: pacePilot(scene, model), edge: rim });
    }
    return scouts.get(name);
  }
  function dress(name = "Mikasa") {
    if (hero?.scout === name) return;
    if (hero) {
      avatar.root.visible = false;
      pace.clear();
    }
    ({ hero, avatar, pace, edge } = rider(name));
    if (avatar.root.parent !== scene) scene.add(avatar.root);
    avatar.root.visible = hero.root.visible = true;
    edge.value = 0;
    demo = null;
  }
  const inspectionLight = studioKey(scene);
  const preview = manifestations(scene);
  let previewForm = null;
  function previewForge(stage) {
    const form = stage?.form;
    const age = form ? (stage.clock % 3.65) - 1.976 : -1;
    if (previewForm && (!form || age < 0 || form !== previewForm)) {
      preview.clear();
      previewForm = null;
    }
    if (age < 0) return;
    if (!previewForm) {
      previewForm = form;
      const point = new V(0, 0, form.type === "wall" ? 0 : 13.4);
      preview.event({ point, data: { form, height: 15.41, yaw: form.type === "sketch" ? 0.858 : 0 } }, 0);
    }
    preview.draw(age * (form.type === "wall" ? 1.51 : 1.08));
  }

  const castCache = {};
  const tower = belfry(scene, world.sight);
  const spare = canister(scene);
  let foe, signals, lights, gate;
  const camera = cameraRig(cam),
    fx = effects(scene, world.sight, () => rider("Levi")),
    fragments = debris(scene, (at, speed) => {
      const strength = Math.min(1, 0.48 + speed / 24);
      playSound?.("bellDrop", { gain: strength / (1 + cam.position.distanceTo(at) * 0.018) });
    });
  let flash = 0,
    hurt = 0,
    last = 0,
    still = false;
  let playing = false;
  const sight = world.sight;
  const opening = new T.Vector3();
  function model(id, slot = 0) {
    const key = slot ? id + slot : id;
    if (!castCache[key]) {
      castCache[key] = createActor(id, slot);
      const m = castCache[key];
      // The skin atlas can also be used by a living actor (the conjured
      // form). Keep opacity local and keep the artist's shader hooks.
      const original = m.mesh.material;
      m.mesh.material = original.clone();
      m.mesh.material.onBeforeCompile = original.onBeforeCompile;
      m.cuts = skinCuts(m.mesh.material, m.profile.normal);
      m.veil = { value: 0 };
      bodyLabels(m);
      m.focus = { value: -2 };
      m.rim = targetLight(m.mesh.material, sight, opening, m.veil, m.focus);
      m.mesh.material.alphaHash = true;
      scene.add(m.root);
    }
    return castCache[key];
  }
  function resetCast() {
    signals?.clear();
    lights?.clear();
    gate?.clear();
    pace.clear();
    hero.fallen = null;
    for (const m of Object.values(castCache)) {
      m.root.visible = false;
      m.fallen = null;
      hands(m, null);
      m.cuts();
      m.mesh.material.opacity = 1;
      m.mesh.castShadow = true;
    }
    fragments();
  }
  function select(id, slot = 0) {
    if (foe) foe.root.visible = false;
    foe = model(id, slot);
    foe.root.visible = true;
    return foe;
  }
  function resize(quality = 1) {
    const w = innerWidth,
      h = innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, Math.sqrt(2290000 / (w * h))) * quality);
    renderer.setSize(w, h, false);
    renderer.shadowMap.enabled = quality > 0.75;
    film.resize(quality > 0.75);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  }
  function title(t, idx = 0, swarm = false, trial = false, night = false, forest = false, scout) {
    dress(scout);
    demo = null;
    inspectionLight.visible = false;
    tower(null);
    spare(null);
    if (playing) {
      previewForge(null);
      resetCast();
      playing = false;
      fx.clear();
      hero.root.visible = true;
      world.stage(false);
      world.damage(null);
    }
    world.stage(trial ? "forest" : forest ? "glade" : false);
    if (trial) {
      for (const m of Object.values(castCache)) m.root.visible = false;
      props(null);
      previewForge(null);
      hero.root.position.copy(startPoint);
      hero.root.rotation.set(0, pi + 0.08, 0);
      hero.root.visible = true;
      hero.poseAt(t, { menu: true });
      poseSkin(t);
      const mobile = cam.aspect <= 1;
      cam.fov = mobile ? 60 : 51;
      cam.position.set(mobile ? -0.54 : -1.21, startPoint.y + (mobile ? 1.06 : 1.26), 117.6);
      cam.lookAt(mobile ? 0.41 : -5.1, startPoint.y + (mobile ? 0.14 : 2.29), 101);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      world.tick(t, cam, startPoint, { index: 0, last: -5, radius: night ? 4.04 : 5.32 });
      weather(t, hero, null, startPoint.y);
      film.draw(scene, cam, t);
      return;
    }
    const f = select(roster[idx].id);
    frameOpening(t, cam, hero, f, forest);
    poseSkin(t);
    for (const id of openingCrowd) {
      if (castCache[id]) castCache[id].root.visible = false;
      if (!swarm) continue;
      const unit = model(id);
      unit.root.visible = true;
      frameExtra(t, cam, f, unit);
    }
    if (forest) {
      props(f.id === "jaw" ? null : f);
      world.tick(t, cam, clearingStart);
      weather(t, hero, f, 0, 0, 0, false, null, true);
      film.draw(scene, cam, t);
      return;
    }
    props(f);
    world.tick(t, cam, launch);
    weather(t, hero, f, launch.y);
    film.draw(scene, cam, t);
  }

  function sync(m, a, t, keep = false) {
    m.root.visible = true;
    m.root.position.copy(a.model.root.position);
    m.root.rotation.copy(a.model.root.rotation);
    m.root.scale.copy(a.model.root.scale);
    m.fallen = a.fall ? a : null;
    hands(m, a.fall, a.pose.rise);
    const visibility = keep ? 1 : 1 - smooth((a.dead - fadeAt) / (clearAt - fadeAt));
    m.mesh.material.opacity = visibility;
    if (m.veil) m.veil.value = 0;
    m.cuts?.(a.cuts, t, a.bruises);
    m.mesh.castShadow = visibility > 0.41;
    // Display the exact skeleton used for contacts, including the
    // follow-through saved on a parry. Only the high-detail rig has
    // individual fingers and the hand-held relic.
    for (const bone of a.model.list) {
      const dest = m.bones[bone.name];
      dest.position.copy(bone.position);
      dest.quaternion.copy(bone.quaternion);
    }
    if (m.id !== "rider") titanDetail(m, t, a.pose, a.fall);
  }
  function launchGame(g, reduced, savedFlight = null, pilot = g.p.scout.name) {
    dress(pilot);
    previewForge(null);
    inspectionLight.visible = false;
    props(null);
    playing = true;
    resetCast();
    if (g.trial) pace.start(g.trial, savedFlight);
    camera.reset();
    still = reduced;
    fx.clear();
    hero.root.visible = !g.you;
    world.stage(g.trial ? "forest" : g.forest ? "glade" : !!g.you);
    world.damage(g.district);
    // The rescue takes place at dusk, without imposing Arcade Nightfall rules.
    world.lighting(g.night || !!(g.story && (g.forest || g.swarm?.wave === 3)));
    if (!g.trial && !g.forest) fragments.prepare(film, cam, fx.impacts);
    flash = hurt = last = 0;
  }
  function poseScout(g) {
    const { p, time } = g;
    hero.root.visible = true;
    hero.fallen = null;
    placeScout(hero, p, time);
  }
  function frame(g, events = [], reduced = still, studyView = null) {
    const { p, e, you, time: t } = g;
    let dt = Math.max(0, g.total - last);
    last = g.total;
    still = reduced;
    world.damage(g.district);
    fragments(g, events, still);
    for (const m of Object.values(castCache)) m.root.visible = false;
    const a = e ? model(e.id, e.slot) : null;
    if (g.swarm) {
      for (const unit of g.swarm.units) if (unit.hp && !unit.fall) sync(model(unit.id, unit.slot), unit, t);
    } else if (e?.hp && !e.fall) sync(a, e, t);
    for (const { e: body } of g.falls) if (body.id !== "rider") sync(model(body.id, body.slot), body, t);
    tower(g, still);
    let actor = hero;
    const shift = g.swarm?.shift;
    if (g.down) {
      sync(hero, g.down.e, t, true);
      animateHead(hero, t, p.flightState, 0, g.down.age);
      hero.scarf?.(t, 0, 0, 0, false, null, g.down);
      fallenGear(hero, g.down, g.district);
    } else if (shift?.age >= shiftTiming.appear) {
      actor = model("war", 1);
      actor.root.visible = true;
      actor.root.position.copy(shift.pos);
      actor.root.rotation.set(0, shift.yaw, 0);
      actor.poseAt(t, shiftPose(shift));
      hero.root.visible = false;
    } else if (you) {
      actor = model(you.id);
      if (you.hp) sync(actor, you, t);
      hero.root.visible = g.arrival >= 0 && g.arrival < 0.62;
      if (hero.root.visible) {
        hero.root.position.copy(you.pos);
        hero.root.rotation.set(0, pi, 0);
        hero.poseAt(t, { lean: 0.31, hit: smooth(g.arrival * 2) });
      }
      actor.root.visible = !hero.root.visible;
    } else {
      poseScout(g);
    }
    poseSkin(t, g.down || you ? null : p);
    flash *= Math.exp(-dt * 9.41);
    hurt *= Math.exp(-dt * 3.99);
    for (let k of events) {
      if (k.type === "skip") {
        flash = 0;
        fx.clear();
        camera.reset();
      }
      fx.event(g, k);
      switch (k.type) {
        case "sling":
          flash = 0.073;
          camera.shake(0.28);
          break;
        case "rewind":
          fx.clear();
          camera.reset();
          break;
        case "return":
          camera.reset();
          flash = 0.61;
          break;
        case "burst":
          camera.shake(1.55);
          break;
        case "shift":
          flash = 0.78;
          camera.shake(1.58);
          break;
        case "break":
        case "hit":
          flash = k.type === "break" ? (you ? 0.38 : 0.172) : 0.118;
          camera.shake(k.type === "break" ? 1.38 : 0.94);
          break;
        case "hurt":
          hurt = 0.82;
          camera.shake(1.36);
          break;
        case "breach":
          camera.shake(0.62);
          break;
        case "ice":
          if (shift && k.data?.form === shift.form) flash = 0.37;
          camera.shake(0.84);
          break;
        case "pulse":
        case "rock":
        case "steam":
          camera.shake(0.84);
          break;
        case "dash":
          camera.shake(0.25);
          break;
        case "evade":
          flash = 0.128;
          break;
        case "settle":
        case "impact": {
          const range = cam.position.distanceTo(k.point);
          camera.shake(
            (Math.min(1, k.number) * (k.type === "settle" ? 0.39 : you ? 0.58 : 1.3)) / (1 + range * 0.031),
          );
          break;
        }
        case "land":
          camera.shake(0.17 + 0.42 * k.number);
          break;
        case "spring":
          camera.shake(0.32);
          break;
        case "counter":
          camera.shake(0.68);
          flash = 0.19;
          break;
      }
    }
    const inspection = studyView ? scoutLens(g, studyView, cam, inspectionLight) : null;
    if (!inspection) camera.update(g, still);
    spare(studyView ? null : g.district.supply, p.pos, cam.position);
    if (g.trial) pace.frame(g, cam, still);
    world.tick(t, cam, actor.root.position, g.trial, still);
    if (g.story) {
      (signals ??= flares(scene)).draw(g);
      if (g.swarm) {
        (lights ??= lanterns(scene)).draw(g);
        (gate ??= breach(scene, world.gate)).draw(g);
      }
    }
    weather(
      t,
      hero.root.visible ? hero : actor,
      a,
      you ? 0 : p.floor,
      steamFlow(e),
      you?.id !== "colossal" ? 0 : g.arrival >= 0.5 ? smooth((2.1 - g.arrival) / 1.36) : steamFlow(you),
      false,
      g.swarm ? g : null,
      g.forest,
      cam.position,
    );
    fx.draw(g, cam, avatar, !!inspection, still);
    if (!you && !inspection && !g.down && !shift && !g.swarm?.failure) {
      // The collision root can be half a body length below a banked
      // scout. Centre the visibility cone on the animated harness.
      hero.bones.hips.getWorldPosition(sight);
      sight.applyMatrix4(cam.matrixWorldInverse);
    }
    const marked =
      !g.swarm?.failure &&
      !you &&
      !inspection &&
      !g.down &&
      !shift &&
      e?.hp > 0 &&
      (g.swarm || p.cable === "titan" || p.ready || p.pass || (g.assisted && p.aim?.over));
    const rim = a?.rim;
    if (marked) {
      if (g.assisted && !p.pass && (p.zone || p.aim?.over || p.ready)) a.focus.value = p.zone;
      if (g.swarm) {
        const pilot = opening.copy(p.pos);
        pilot.y += 0.99 - p.slide * 0.34;
        for (const unit of g.swarm.units) {
          if (unit !== e && unit.hp)
            model(unit.id, unit.slot).veil.value = crowdVeil(unit, cam.position, pilot);
        }
        opening.copy(p.zone ? p.zonePoint : e.nape).applyMatrix4(cam.matrixWorldInverse);
      }
      const bright = p.ready || p.pass;
      const intensity = p.pass?.drive
        ? 1.13 - 0.77 * smooth(p.pass.age / 0.13)
        : bright
          ? 1.13
          : p.cable === "titan"
            ? 0.96
            : 0.72;
      if (bright) rim.set(0.19, 1.46, 2.09, 0);
      else rim.set(1.94, 0.92, 0.27, 0);
      rim.multiplyScalar(intensity);
      rim.w = film.outline ? 1 : 0;
    }
    // During the turnover the rooftops can sit directly behind the
    // boots. Keep the nape sharp and lose only the more distant tiles.
    const drop = !still && !inspection && !you && !shift && (!p.free || p.guided) && p.pass?.drive?.overhead;
    const focus = drop
      ? smooth((p.pass.age - 0.09) / 0.26) * smooth((p.pass.duration - p.pass.age - 0.18) / 0.25)
      : 0;
    const range = focus > 0 ? (cam.position.distanceTo(e.nape) + 0.65) / Math.max(0.05, focus) : 0;
    edge.value = inspection || you || shift ? 0 : 0.42 + 0.53 * p.air + 0.41 * focus;
    film.draw(
      scene,
      cam,
      t,
      still || you || inspection ? 0 : p.vel.length(),
      still || inspection ? flash * 0.22 : flash,
      inspection ? 0 : hurt,
      inspection?.range ?? range,
      rim,
      still || inspection || you ? 0 : p.flightState?.focusLoad || 0,
    );
    edge.value = 0;
    rim?.setScalar(0);
    if (a) a.focus.value = -2;
    sight.setScalar(0);
    opening.setScalar(0);
  }
  const parade = procession(model);
  let grouping = false,
    fallView = false,
    demo = null;
  function inspect(stage, reduced = false) {
    dress(stage.pilot);
    // The white shell catches the afternoon sun from behind. Hold detail
    // in its ridges as the user turns the figure towards the key light.
    inspectionLight.intensity =
      !stage.scout && !stage.actor && stage.mode < 2 && roster[stage.index].id === "war"
        ? 1.39 - 0.92 * smooth(-Math.cos(stage.yaw))
        : 1.76;
    if (stage.rest) {
      if (demo !== stage) {
        demo = stage;
        playing = true;
        grouping = fallView = false;
        previewForge(null);
        resetCast();
        world.damage(null);
        world.stage(false);
        fx.clear();
        props(null);
        tower(null);
        spare(null);
        hero.root.visible = true;
        if (stage.pilot) world.lighting(false);
        hero.root.position.copy(launch);
        hero.root.rotation.set(0, 0, 0);
      }
      hero.poseAt(stage.clock, {
        menu: true,
        selection: stage.pilot && stage.rest,
        viewYaw: stage.yaw,
      });
      poseSkin(stage.clock, null, !(stage.pilot === "Mikasa" && stage.rest === "body"));
      const range = scoutPortrait(avatar, stage, cam, inspectionLight);
      world.tick(stage.clock, cam, launch);
      weather(stage.clock, hero, null, launch.y, 0, 0, true);
      film.draw(scene, cam, stage.clock, 0, 0, 0, range);
      return [];
    }
    if (stage.scout) {
      const seeking = stage.seeking;
      stage.seeking = false;
      function prepare(g) {
        if (g === demo) return;
        // The move can be borrowed from another kit. Keep the gallery's
        // selected Scout in view for the entire replay, including seeks.
        launchGame(g, reduced, null, hero.scout);
        demo = g;
        fallView = grouping = false;
        last = g.total;
      }
      function visibleEvents(g) {
        return g.take().filter((k) => k.type !== "lost" && (!seeking || g.total - k.time < 0.036));
      }
      function sample(g) {
        prepare(g);
        if (!g.down) poseScout(g);
        for (const k of visibleEvents(g)) fx.event(g, k);
        poseSkin(g.time, g.down ? null : g.p);
        fx.draw(g, cam, avatar, true, reduced);
      }
      const g = scoutStudy(stage, seeking ? sample : null);
      prepare(g);
      const events = visibleEvents(g);
      frame(g, events, reduced, stage);
      return seeking ? null : events;
    }
    if (demo) {
      demo = null;
      playing = false;
      world.damage(null);
    }
    if (!playing) {
      playing = true;
      resetCast();
      props(null);
      fx.clear();
      tower(null);
      spare(null);
    }
    avatar.root.visible = hero.root.visible = false;
    if (stage.mode === 4) {
      fallView = true;
      previewForge(null);
      props(null);
      for (const m of Object.values(castCache)) m.root.visible = false;
      grouping = false;
      world.stage(false);
      const g = fallStudy(stage);
      const f = select(g.e.id, g.e.slot);
      sync(f, g.e, g.clock, true);
      world.damage(g.district);
      fragments(g, g.events, reduced, true);
      const shot = frameFall(g, stage, cam, inspectionLight);
      world.tick(g.clock, cam, shot.center);
      weather(g.clock, hero, f, 0, 0, 0, true);
      // An orbit around a taller body can begin a hundred metres away.
      // Cap haze at the focus plane, preserving it beyond the subject.
      const fog = scene.fog.density;
      scene.fog.density = Math.min(fog, 0.14 / shot.range);
      try {
        film.draw(scene, cam, g.clock, 0, 0, 0, shot.range);
      } finally {
        scene.fog.density = fog;
      }
      return g.events;
    }
    if (fallView) {
      resetCast();
      world.damage(null);
      fallView = false;
    }
    world.stage(true);
    if (grouping && stage.mode !== 3) for (const m of Object.values(castCache)) m.root.visible = false;
    grouping = stage.mode === 3;
    const f = stage.actor ? select(stage.actor.id, stage.actor.slot) : select(roster[stage.index].id);
    const motion = grouping ? parade(cam, inspectionLight, stage) : study(f, cam, inspectionLight, stage);
    previewForge(stage);
    props(f, motion);
    world.tick(stage.clock, cam, f.root.position);
    weather(
      stage.clock,
      hero,
      f,
      0,
      steamFlow({ id: f.id, hp: 1, wind: motion.wind, smash: motion.smash }),
      0,
      true,
      motion.crowd,
      false,
      cam.position,
    );
    let fog = scene.fog.density;
    scene.fog.density = 0.0038;
    film.draw(scene, cam, stage.clock, 0, 0, 0, motion.range);
    scene.fog.density = fog;
  }
  dress();
  hero.root.position.copy(launch);
  resize();
  return {
    scene,
    cam,
    renderer,
    world,
    film,
    weather,
    get hero() {
      return hero;
    },
    bestFlight: (time) => pace.finish(time),
    select,
    resize,
    title,
    launchGame,
    frame,
    inspect,
  };
}
