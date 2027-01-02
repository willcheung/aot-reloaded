import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { FrontSide, Group, Line3, PerspectiveCamera, Vector2, Vector3 } from "three";
import { scoutPose } from "../../src/animation/scout-pose.mjs";
import { scoutPortrait } from "../../src/animation/scout-study.mjs";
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

test("roster framing moves the portrait on screen without skewing the face", () => {
  const actor = driver("Levi");
  scoutPose(actor, 1.1, { menu: true, selection: "face" });
  const head = actor.bones.head.getWorldPosition(new Vector3());
  const cam = new PerspectiveCamera();
  const key = { position: new Vector3(), target: new Group() };
  const stage = { rest: "face", pilot: "Levi", pitch: 0.128, zoom: 1, yaw: 0 };
  for (const aspect of [16 / 9, 21 / 9, 4 / 3, 390 / 844]) {
    cam.aspect = aspect;
    const stacked = aspect < 1;
    const shot = { ...stage, stacked, zoom: stacked ? 0.54 : 1 };
    scoutPortrait(actor, shot, cam, key);
    // Both temples must be the same distance from the lens, on phones
    // as well as wide screens. The menu still needs its half of the frame.
    assert.ok(Math.abs(cam.position.x - head.x) < 1e-6);
    assert.ok(cam.position.z - head.z > 0.9);
    const screen = head.clone().project(cam);
    if (stacked) assert.ok(Math.abs(screen.x) < 1e-6 && screen.y > 0.4);
    else assert.ok(screen.x > 0.4 && Math.abs(screen.y) < 0.05);
    assert.ok(screen.unproject(cam).distanceTo(head) < 1e-6);
  }
  scoutPortrait(actor, { ...stage, pilot: undefined }, cam, key);
  assert.equal(cam.projectionMatrix.elements[8], 0);
  assert.equal(cam.projectionMatrix.elements[9], 0);
});

for (const name of ["Levi", "Armin", "Mikasa", "Hange"]) {
  test(name + " has a cloak-free roster pose, a clear portrait and both combat grips on exit", async () => {
    const actor = driver(name);
    const rig =
      name === "Hange"
        ? actor
        : await loadScoutSkin(
            await readFile(new URL("../../assets/scouts/" + name.toLowerCase() + ".glb", import.meta.url)),
            name,
          );
    assert.equal(!!actor.scarf, name === "Mikasa");
    assert.equal(actor.cape, undefined);
    rig.root.traverse((o) => {
      assert.doesNotMatch(o.name, /^cape[0-9]+$/i);
      assert.notEqual(o.material?.name, "Mantle");
    });
    const gaze = actor.mesh.material.userData.gaze.value;
    const position = (bone) => bone.getWorldPosition(new Vector3());
    function draw(selection, viewYaw, t = 1.1) {
      scoutPose(actor, t, { menu: true, selection, viewYaw });
      if (rig !== actor) rig.pose(actor, t, null, selection === "face");
      const chest = position(rig.bones.chest);
      return rig.sides.map(({ blade, tip }) => ({
        hand: position(blade).sub(chest),
        edge: position(tip).sub(position(blade)),
      }));
    }
    const [right, left] = draw("body", 0.4);
    assert.ok(gaze.x > 0 && gaze.y > 0);
    const [rightSide, leftSide] = rig.sides;
    const rightKnee = position(rightSide.shin),
      leftKnee = position(leftSide.shin);
    const rightBoot = position(rightSide.foot),
      leftBoot = position(leftSide.foot);
    const hips = position(rig.bones.hips),
      head = position(rig.bones.head);
    if (name === "Levi") {
      assert.ok(
        right.hand.x < -0.35 && left.hand.x < -0.14 && left.hand.z > 0.36,
        "both grips lead the turn",
      );
      assert.ok(
        right.edge.x < -0.59 && left.edge.x > 0.45 && left.edge.y < -0.54,
        "reverse cut across the foreground",
      );
      assert.ok(head.x < hips.x - 0.16 && head.z > hips.z + 0.29, "lean into the cut");
      assert.ok(rightKnee.y > leftKnee.y + 0.16 && leftBoot.y > leftKnee.y + 0.1, "tuck the trailing heel");
    } else if (name === "Armin") {
      assert.ok(
        left.hand.x < -0.22 && right.hand.x > 0.04 && left.hand.y > right.hand.y + 0.18,
        "crossed forearms",
      );
      assert.ok(
        left.edge.y > 0.37 && left.edge.z < -0.39 && right.edge.y > 0.52,
        "rear blade passes behind the shoulder",
      );
      assert.ok(
        Math.abs(rightKnee.y - leftKnee.y) < 0.06 && leftBoot.x - rightBoot.x > 0.42,
        "braced stance",
      );
      for (const s of [-1, 1]) {
        const hose = position(rig.bones["line" + s + "_05"]).sub(position(rig.bones.spine));
        assert.ok(hose.z > 0.2, "both hoses pass in front of the belt");
      }
    } else if (name === "Mikasa") {
      assert.ok(right.hand.x < -0.4 && left.hand.x > 0.5 && right.hand.z < -0.29);
      assert.ok(left.edge.y < -0.5 && right.edge.x < -0.5 && right.edge.y > 0.13);
      assert.ok(
        head.x < hips.x - 0.21 && leftBoot.x > hips.x + 0.44 && rightKnee.y > leftKnee.y + 0.11,
        "long diagonal dive",
      );
      assert.ok(rig.root.getObjectByName("Flight scarf").visible);
      const [long, short] = actor.diveSilk.paths;
      assert.ok(long.at(-1).p.y > short.at(-1).p.y + 0.25, "separate the scarf tails in the turn");
    } else {
      assert.ok(right.hand.y > 0.39 && right.edge.x > 0.74 && left.edge.y < -0.4, "high guard and low cut");
      assert.ok(
        leftKnee.y > rightKnee.y + 0.14 && leftBoot.x > rightBoot.x + 0.8,
        "lead with the raised knee",
      );
      assert.ok(actor.bones.head.getObjectByName("Spectacles")?.children[0]?.isMesh);
    }
    // Check the actual blades in three dimensions. A rear blade can cross
    // the silhouette without touching the head as the camera goes around.
    for (const t of [1.1, 1.86, 3.38]) {
      draw("body", 0, t);
      for (const { blade, tip } of rig.sides) {
        const edge = new Line3(position(blade), position(tip));
        for (const bone of [rig.bones.neck, rig.bones.head]) {
          const p = position(bone);
          assert.ok(
            edge.closestPointToPoint(p, true, new Vector3()).distanceTo(p) > 0.115,
            "blade clears the face and neck",
          );
        }
      }
    }
    for (const aspect of [1.05, 16 / 10, 390 / 844]) {
      const stacked = aspect < 1;
      const cam = new PerspectiveCamera(35, aspect);
      const stage = { pilot: name, rest: "body", yaw: 0, pitch: 0.128, stacked, zoom: stacked ? 0.466 : 1 };
      for (let i = 0; i < 16; i++) {
        stage.yaw = (i * Math.PI) / 8;
        scoutPortrait(rig, stage, cam, { position: new Vector3(), target: new Group() });
        for (const { blade, foot } of rig.sides) {
          // The standing guard is framed to the knees.
          for (const bone of name === "Armin" ? [blade] : [blade, foot]) {
            const { x, y } = position(bone).project(cam);
            assert.ok(x > (stacked ? -0.94 : 0) && x < 0.97, "hands and airborne feet clear the side panel");
            assert.ok(
              y > (stacked ? 0.08 : -0.96) && y < 0.94,
              "hands and airborne feet clear the bottom panel",
            );
          }
        }
      }
    }
    draw("face", Math.PI / 2);
    if (name === "Mikasa") assert.equal(rig.root.getObjectByName("Flight scarf").visible, false);
    assert.equal(gaze.length(), 0, "eyes relax at profile");
    const portrait = draw("face", -0.4);
    assert.ok(gaze.x < 0 && gaze.y > 0);
    for (const { hand, edge } of portrait) assert.ok(hand.y < 0.05 && edge.y < 0);
    assert.ok(draw("body", 0.4)[0].hand.distanceTo(right.hand) < 1e-6, "return to the same pose");

    const player = new Run({ mode: "hunt", start: 0, scout: name }).p;
    const clean = driver(name);
    for (const model of [actor, clean]) placeScout(model, player, 1.1);
    assert.deepEqual(gaze, clean.mesh.material.userData.gaze.value, "gameplay takes back the gaze");
    for (const [i, side] of actor.sides.entries()) {
      const other = clean.sides[i];
      assert.ok(side.blade.quaternion.angleTo(other.blade.quaternion) < 1e-6);
      for (const joint of ["fore", "hand", "shin", "foot"]) {
        assert.ok(
          position(side[joint]).distanceTo(position(other[joint])) < 1e-6,
          joint + " returns to the gameplay stance on the first frame",
        );
      }
    }
  });
}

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
