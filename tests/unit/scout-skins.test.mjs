import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { FrontSide, Group, PerspectiveCamera, Vector2, Vector3 } from "three";
import { scoutPose } from "../../src/animation/scout-pose.mjs";
import { scoutStudy } from "../../src/animation/scout-study.mjs";
import { figureRig } from "../../src/animation/rig.mjs";
import { scoutFitting } from "../../src/characters/scout-fitting.mjs";
import { suit } from "../../src/characters/costume.js";
import { loadScoutSkin } from "../../src/characters/scouts/skin.mjs";
import { placeScout } from "../../src/render/scout-placement.mjs";
import { clearStrand } from "../../src/render/cable-clearance.mjs";
import { approachInput } from "../helpers/hunt-input.mjs";
import { companion } from "../../src/render/companion.js";
import { mission, missionOptions, readCampaign } from "../../src/game/campaign.mjs";
import { Run } from "../../src/simulation.mjs";

function driver(scout) {
  const actor = figureRig("rider");
  scoutFitting(actor);
  actor.scout = scout;
  actor.root.add(actor.bones.hips);
  actor.root.scale.setScalar(actor.profile.height / 1.8);
  const userData = { eyelid: { value: 0 }, partLips: { value: 0 }, gaze: { value: new Vector2() } };
  actor.mesh = { material: { userData } };
  return suit(actor);
}

// Node has no bitmap decoder. Only stub the bitmap surface. Browser QA loads
// the same embedded PNGs, compressed geometry, joints and morph targets.
globalThis.self = globalThis;
globalThis.createImageBitmap = async (blob) => {
  assert.equal(blob.type, "image/png");
  return { width: 1, height: 1 };
};

// The two short cuts share a grain direction across overlapping hair cards.
for (const name of ["Armin", "Levi"]) {
  test(name + "'s overlapping locks share a continuous strand texture", () => checkStrands(name));
}

async function checkStrands(name) {
  const file = new URL("../../assets/scouts/" + name.toLowerCase() + ".glb", import.meta.url);
  const { root } = await loadScoutSkin(await readFile(file), name);
  root.updateMatrixWorld(true);
  const samples = new Map();
  const point = new Vector3(),
    texel = new Vector2();
  let pairs = 0,
    largestJump = 0;
  root.traverse((mesh) => {
    if (mesh.material?.name !== "Hair") return;
    const { position, uv } = mesh.geometry.attributes;
    const map = mesh.material.map;
    map.updateMatrix();
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      // Compare the outer locks in 1 mm cells, away from the crown where strands converge.
      if (Math.hypot(point.x, point.z) < 0.075) continue;
      const cell = point.multiplyScalar(1000).round().toArray().join(",");
      const u = texel.fromBufferAttribute(uv, i).applyMatrix3(map.matrix).x;
      if (samples.has(cell)) {
        const delta = u - samples.get(cell);
        // One full repeat of the grain is the same strand.
        largestJump = Math.max(largestJump, Math.abs(delta - Math.round(delta)));
        pairs++;
      } else samples.set(cell, u);
    }
  });
  assert.ok(pairs > 100, "expected overlapping locks");
  assert.ok(largestJump < 0.02, "strand texture jump " + largestJump);
}

for (const name of ["Armin", "Mikasa", "Levi"]) {
  test(name + " keeps the exported hair finish and follows the lip control", async () => {
    const file = new URL("../../assets/scouts/" + name.toLowerCase() + ".glb", import.meta.url);
    const bytes = await readFile(file);
    const skin = await loadScoutSkin(bytes, name);
    let hair, face;
    skin.root.traverse((o) => {
      if (o.material?.name === "Hair") hair = o.material;
      if (o.material?.name === "Complexion" && o.morphTargetDictionary?.Part !== undefined) face = o;
    });
    // Compare against the GLB, so a new Blender finish needs no change to this test.
    const json = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
    const finish = json.materials.find((m) => m.name === "Hair");
    assert.ok(hair.map && hair.normalMap);
    assert.equal(hair.side, FrontSide, "the backs of overlapping locks must not catch the sun");
    assert.equal(hair.roughness, finish.pbrMetallicRoughness.roughnessFactor);
    assert.equal(hair.normalScale.x, finish.normalTexture.scale ?? 1);

    const actor = driver(name);
    for (const value of [0, 0.5, 1, 0]) {
      actor.mesh.material.userData.partLips.value = value;
      skin.pose(actor, 1.1, null, true);
      assert.equal(face.morphTargetInfluences[face.morphTargetDictionary.Part], value);
    }
  });

  test(name + " keeps the hip cables, blades and jacket fitted through a grapple", async () => {
    const file = new URL("../../assets/scouts/" + name.toLowerCase() + ".glb", import.meta.url);
    const skin = await loadScoutSkin(await readFile(file), name);
    const actor = driver(name);
    const run = new Run({ mode: "hunt", start: 0, scout: name });
    const jackets = [];
    skin.root.traverse((o) => {
      if (o.morphTargetDictionary?.FlightA !== undefined) jackets.push(o);
    });
    assert.ok(jackets.length);
    const load = () =>
      jackets.map((o) =>
        ["FlightA", "FlightB", "FlightC"].reduce(
          (sum, key) => sum + o.morphTargetInfluences[o.morphTargetDictionary[key]],
          0,
        ),
      );
    function draw(player) {
      placeScout(actor, run.p, run.time);
      const hips = actor.bones.hips.matrixWorld.clone();
      skin.pose(actor, run.time, player);
      assert.ok(skin.root.position.equals(actor.root.position));
      assert.ok(actor.bones.hips.matrixWorld.equals(hips));
      assert.equal(skin.sides.length, 2);
      for (const side of skin.sides) {
        const hip = side.port.getWorldPosition(new Vector3());
        const tip = side.tip.getWorldPosition(new Vector3());
        const path = Array.from({ length: 25 }, (_, i) => hip.clone().lerp(tip, i / 24));
        clearStrand(path, side);
        assert.ok(path[0].equals(hip) && path.at(-1).distanceTo(tip) < 1e-6);
        assert.ok(path.every((point) => Number.isFinite(point.length())));
        const reach = tip.distanceTo(side.blade.getWorldPosition(new Vector3()));
        assert.ok(reach > 0.75 && reach < 1, "blade length " + reach);
        assert.ok(side.vent && side.foot);
      }
    }
    draw(run.p);
    assert.ok(load().every((weight) => weight === 0));
    let lifted = false;
    for (let frame = 0; frame < 144; frame++) {
      run.step(1 / 120, { hook: true });
      if (frame % 12) continue;
      draw(run.p);
      if (load().every((weight) => weight > 0.1)) lifted = true;
    }
    assert.ok(lifted, "the leather responds to flight");
    draw(null);
    assert.ok(load().every((weight) => weight === 0));
    const scarf = skin.root.getObjectByName("Flight scarf");
    assert.equal(!!scarf?.visible, name === "Mikasa");
    if (scarf) {
      skin.pose(actor, run.time, null, true);
      assert.equal(scarf.visible, false);
      draw(run.p);
      assert.equal(scarf.visible, true);
    }
  });

  test(name + " brings the rendered blade through the scored aerial cut", async () => {
    const file = new URL("../../assets/scouts/" + name.toLowerCase() + ".glb", import.meta.url);
    const skin = await loadScoutSkin(await readFile(file), name);
    const actor = driver(name);
    for (const direction of [-1, 1]) {
      const game = new Run({ start: 0, intro: true, scout: name });
      let hit;
      for (let frame = 0; frame < 740 && !hit; frame++) {
        game.step(1 / 120, { ...approachInput(game, direction), strike: game.p.ready && game.p.precision });
        hit = game.take().find((event) => event.data?.cut);
      }
      assert.ok(hit);
      placeScout(actor, game.p, game.time);
      const original = actor.root.position.clone();
      skin.pose(actor, game.time, game.p);
      const action = game.p.flightState.action;
      for (const [i, side] of actor.sides.entries()) {
        if (!action.paired && side.s !== action.dir) continue;
        const tip = (limb) => limb.tip.getWorldPosition(new Vector3());
        const distance = tip(skin.sides[i]).distanceTo(tip(side));
        assert.ok(distance < 0.05, "tip offset " + distance);
      }
      assert.ok(actor.root.position.equals(original));
      const atHit = skin.root.position.clone();
      skin.pose(actor, game.time, game.p);
      assert.ok(skin.root.position.equals(atHit), "seeking must not accumulate correction");
    }
  });
}

test("Levi’s cape stays pinned through Crosscut, the landing roll and a roster reset", async () => {
  const file = new URL("../../assets/scouts/levi.glb", import.meta.url);
  const skin = await loadScoutSkin(await readFile(file), "Levi");
  const actor = driver("Levi");
  const stays = Array.from({ length: 9 }, (_, i) => skin.bones["cape" + i]);
  const rest = stays.map((joint) => joint.position.clone());
  const stage = { demo: 1, clock: 0 };
  const hem = stays.at(-1);
  const pose = (clock) => {
    stage.clock = clock;
    const g = scoutStudy(stage);
    placeScout(actor, g.p, g.time);
    skin.pose(actor, g.time, g.p);
    assert.ok(stays[0].position.equals(rest[0]), "anchored at collar");
    for (let i = 1; i < stays.length; i++) {
      const span = stays[i].position.distanceTo(stays[i - 1].position);
      const length = rest[i].distanceTo(rest[i - 1]);
      assert.ok(Math.abs(span - length) < 0.001, "stretched stay " + i + " at " + clock);
    }
    return hem.position.clone();
  };
  const lifted = pose(0.74);
  assert.ok(lifted.z < rest.at(-1).z - 0.18);
  assert.ok(hem.scale.x > 1);
  assert.ok(new Vector3(0, 0, -1).applyQuaternion(stays[4].quaternion).y > 0.65, "crest turns with cloth");
  for (const clock of [0.97, 1.22, 1.47, 1.85, 2.14, 2.8]) pose(clock);
  assert.ok(pose(0.74).distanceTo(lifted) < 1e-5, "rewind must repeat the same fold");

  // The end of the narrow streamer reverses during the hard landing roll.
  // A broad hem should follow the fold over several simulation ticks.
  stage.demo = 3;
  pose(93 / 120);
  const previous = hem.quaternion.clone();
  for (let tick = 94; tick <= 103; tick++) {
    pose(tick / 120);
    assert.ok(previous.angleTo(hem.quaternion) < Math.PI / 5, "hem snapped on tick " + tick);
    previous.copy(hem.quaternion);
  }
  skin.pose(actor, 1.1, null, true);
  for (const [i, joint] of stays.entries()) {
    assert.ok(joint.position.equals(rest[i]));
    assert.equal(joint.scale.x, 1);
    assert.ok(Math.abs(joint.quaternion.w) > 0.9999);
  }
});

test("Levi lowers his reverse grip for the close-up and switches back to both combat grips", async () => {
  const skin = await loadScoutSkin(
    await readFile(new URL("../../assets/scouts/levi.glb", import.meta.url)),
    "Levi",
  );
  const actor = driver("Levi");
  const t = 1.1;
  const gaze = actor.mesh.material.userData.gaze.value;
  function draw(reverseGrip, viewYaw) {
    scoutPose(actor, t, { menu: true, reverseGrip, viewYaw });
    skin.pose(actor, t, null, true);
    const { blade, tip } = skin.sides[0];
    const grip = blade.getWorldPosition(new Vector3());
    return { grip, edge: tip.getWorldPosition(new Vector3()).sub(grip) };
  }
  draw("face", Math.PI / 2);
  assert.equal(gaze.length(), 0, "eyes relax at profile");
  const body = draw("body", 0.4);
  assert.ok(gaze.x > 0 && gaze.y > 0);
  assert.ok(body.edge.x > 0.55, "edge crosses the chest");
  const face = draw("face", -0.4);
  assert.ok(gaze.x < 0 && gaze.y > 0);
  assert.ok(face.grip.y < body.grip.y - 0.07, "wrist clears the portrait");
  const player = new Run({ mode: "hunt", start: 0, scout: "Levi" }).p;
  const clean = driver("Levi");
  for (const rig of [actor, clean]) placeScout(rig, player, t);
  assert.deepEqual(gaze, clean.mesh.material.userData.gaze.value, "gameplay takes back the gaze");
  for (const [i, { blade }] of actor.sides.entries()) {
    assert.ok(blade.quaternion.angleTo(clean.sides[i].blade.quaternion) < 1e-6);
  }
});

test("Levi can return from the roster as the race and rescue partner with either skin", async () => {
  const bytes = await readFile(new URL("../../assets/scouts/levi.glb", import.meta.url));
  const hero = driver("Levi");
  const book = readCampaign({ flight: 2400, saved: 300, complete: true });
  const cam = new PerspectiveCamera();
  const sparks = { add() {} };
  for (const avatar of [await loadScoutSkin(bytes, "Levi"), hero]) {
    const host = new Group();
    const partner = companion(host, { hero, avatar });
    for (const chapter of [0, 2]) {
      const g = Run.play({ ...missionOptions(mission(book, chapter)), intro: true });
      const other = g.levi ?? g.escape;
      cam.position.copy(other.p.pos).z += 10;
      host.add(avatar.root);
      avatar.root.visible = false;
      partner.draw(g, cam, true, sparks);
      assert.ok(avatar.root.visible && avatar.root.parent.visible);
      assert.notEqual(avatar.root.parent, host);
      assert.ok(avatar.root.position.distanceTo(other.p.pos) < 0.1);
      partner.clear();
      assert.equal(avatar.root.parent.visible, false);
    }
  }
});
