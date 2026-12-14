import { test } from "node:test";
import assert from "node:assert/strict";
import { DirectionalLight, PerspectiveCamera } from "three";
import { V } from "../../src/shared.mjs";
import { buildGiant, poseGiant } from "../../src/characters/giant.mjs";
import { streetTitan, streetTitans } from "../../src/characters/swarm-cast.mjs";
import { procession } from "../../src/characters/procession.js";
import { study } from "../../src/ui/gallery.js";

const giant = (profile) => buildGiant({ id: profile.id, slot: profile.slot, normal: true, hp: 1 }, 0, 0, 0);
const direction = (bone, x, y, z) => new V(x, y, z).transformDirection(bone.matrixWorld);
test("Each street Titan has a unique face, gait and shared rig profile", () => {
  assert.equal(streetTitans.length, 9);
  assert.deepEqual(streetTitans.map((p) => p.face).sort(), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(new Set(streetTitans.map((p) => p.gait)).size, 9);
  for (const profile of streetTitans) {
    assert.equal(streetTitan(profile.id, profile.slot), profile);
    const g = giant(profile);
    assert.equal(g.model.profile, profile);
    assert.equal(g.h, profile.height);
    assert.equal(!!g.model.bones.locks, profile.gait === "Sway");
  }
});

test("Barefoot steps lift and plant without skating for each proportion and cadence", () => {
  for (const profile of streetTitans) {
    const g = giant(profile);
    g.walk = 1;
    const planted = new Map(),
      lifts = [0, 0];
    for (let i = 0; i <= 180; i++) {
      g.phase = (i * Math.PI) / 45;
      g.pos.z = (g.phase * g.h) / profile.cadence;
      poseGiant(g, i / 30);
      for (const [j, { s, foot }] of g.model.sides.entries()) {
        const sole = new V(0, -foot.userData.ref.y, 0).applyMatrix4(foot.matrixWorld);
        if (Math.cos(g.phase) * s <= 0) {
          assert.ok(Math.abs(sole.y) < 0.002 * g.h, profile.gait + " support heel off the ground");
          if (planted.has(s))
            assert.ok(planted.get(s).distanceTo(sole) < 0.001 * g.h, profile.gait + " foot slid");
          else planted.set(s, sole);
        } else {
          planted.delete(s);
          lifts[j] = Math.max(lifts[j], sole.y / g.h);
        }
      }
    }
    assert.ok(
      lifts.every((n) => n > 0.045),
      profile.gait + " did not pick up both feet",
    );
  }
});

test("The skyward prance, overhead flail, dangling trudge and airplane arms persist through the run", () => {
  for (const profile of streetTitans) {
    const { gait } = profile,
      g = giant(profile);
    g.walk = 1;
    const jaw = [];
    for (let i = 0; i < 90; i++) {
      g.phase = (i * Math.PI) / 45;
      poseGiant(g, i / 30);
      const { head, mandible } = g.model.bones;
      jaw.push(mandible.rotation.x);
      if (gait === "Prance") assert.ok(direction(head, 0, 0, 1).y > 0.75);
      for (const { s, hand, arm } of g.model.sides) {
        const reach = hand.getWorldPosition(new V()).sub(arm.getWorldPosition(new V())).divideScalar(g.h);
        if (gait === "Prance" || gait === "Howl" || (gait === "Waddle" && s === 1))
          assert.ok(direction(hand, 0, -1, 0).y > 0.79);
        if (gait === "Bank" || gait === "Sway") assert.ok(s * reach.x > 0.21);
        if (gait === "Howl") assert.ok(reach.y > 0.035);
        if (gait === "Trudge") assert.ok(reach.y < -0.24);
      }
    }
    assert.ok(Math.max(...jaw) - Math.min(...jaw) > 0.006, gait + " jaw froze");
  }
});

test("Run follows the feet, hands and head around a lap and holds a pose without drift", () => {
  const key = new DirectionalLight();
  for (const aspect of [360 / 844, 390 / 844, 16 / 9, 1, 844 / 390]) {
    const cam = new PerspectiveCamera(55, aspect, 0.065, 800);
    for (const actor of streetTitans) {
      const m = giant(actor).model;
      for (let k = 0; k <= 48; k++) {
        const angle = (k * Math.PI) / 24;
        for (const yaw of [0.107, Math.PI * 0.5, Math.PI, 1.5 * Math.PI]) {
          const stage = {
            actor,
            clock: k * 0.31,
            mode: 2,
            face: 0,
            pitch: 0.032,
            zoom: 1,
            distance: 24 * angle,
            yaw,
          };
          const { crowd } = study(m, cam, key, stage);
          assert.equal(crowd.e.model, m);
          assert.ok(Math.abs(m.root.position.z - 24 * Math.sin(angle)) < 0.0001);
          m.root.updateMatrixWorld(true);
          const ends = [
            [m.bones.head, new V(0, actor.head * 0.0016, 0)],
            ...m.sides.flatMap(({ foot, hand }) => [
              [foot, new V(0, -foot.userData.ref.y, 0)],
              [hand, new V(0, -actor.hand * 0.0041, 0)],
            ]),
          ];
          for (const [bone, pt] of ends) {
            pt.applyMatrix4(bone.matrixWorld).project(cam);
            assert.ok(
              Math.abs(pt.x) < 0.99 && Math.abs(pt.y) < 0.89 && Math.abs(pt.z) < 1,
              actor.gait + " cropped " + bone.name,
            );
          }
          if (m.bones.belly) {
            const held = m.bones.belly.position.clone();
            study(m, cam, key, stage);
            assert.ok(held.equals(m.bones.belly.position));
          }
        }
      }
    }
  }
});

test("Group tracks the lead and keeps the nine heads in frame through a lap on wide and narrow displays", () => {
  const group = procession((id, slot) => giant(streetTitan(id, slot)).model);
  const key = new DirectionalLight();
  for (const aspect of [
    360 / 844,
    390 / 844,
    320 / 568,
    3 / 4,
    1,
    1.145,
    4 / 3,
    16 / 10,
    16 / 9,
    844 / 390,
  ]) {
    const cam = new PerspectiveCamera(50, aspect, 0.1, 240);
    for (const [index, profile] of streetTitans.entries()) {
      for (let frame = 0; frame < 100; frame++) {
        const t = frame * 0.4;
        const { crowd } = group(cam, key, { clock: t, index, yaw: 0, pitch: -0.154, zoom: 1 });
        assert.equal(crowd.swarm.units.length, 9);
        assert.equal(crowd.e.model.profile, profile);
        for (const { model } of crowd.swarm.units) {
          const p = model.bones.head.getWorldPosition(new V()).project(cam);
          assert.ok(
            Math.abs(p.x) < 0.962 && Math.abs(p.y) < 0.8 && Math.abs(p.z) < 1,
            model.profile.gait + " cropped at " + aspect + " while following " + profile.gait,
          );
        }
        const { bones, root } = crowd.e.model;
        const base = root.position.clone().project(cam);
        const face = bones.head.getWorldPosition(new V()).project(cam);
        assert.ok(Math.abs(base.x) < 0.001 && Math.abs(base.y) < 0.89);
        assert.ok(
          Math.abs(face.x) < 0.23 && Math.abs(face.y) < 0.91 && Math.abs(face.z) < 1,
          profile.gait + " out of frame",
        );
      }
    }
  }
});
