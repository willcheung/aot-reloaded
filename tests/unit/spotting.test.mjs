import { test } from "node:test";
import assert from "node:assert/strict";
import { Quaternion, Vector2 } from "three";
import { rig } from "../../src/animation/rig.mjs";
import { scoutPose } from "../../src/animation/scout-pose.mjs";
import { scoutStudy } from "../../src/animation/scout-study.mjs";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { V, pi, deltaAngle } from "../../src/shared.mjs";
import { Run } from "../../src/simulation.mjs";
import { moves } from "../../src/game/skills.mjs";
import { strokeWeight } from "../../src/game/flight.mjs";

function scout() {
  const hero = rig("rider");
  hero.root.add(hero.bones.hips);
  hero.root.scale.setScalar(hero.profile.height / 1.8);
  hero.eyes = new Vector2();
  hero.mesh = { material: { userData: { gaze: { value: hero.eyes } } } };
  return hero;
}
function draw(hero, g) {
  const { p } = g;
  hero.root.position.copy(p.pos);
  hero.root.rotation.set(0, pi - p.yaw, 0);
  scoutPose(hero, g.time, pilotMotion(p));
  return hero.bones.head.getWorldQuaternion(new Quaternion());
}
function heading(bone) {
  const v = new V(0, 0, 1).applyQuaternion(bone.getWorldQuaternion(new Quaternion()));
  return Math.atan2(v.x, -v.z);
}

test("A full sprint holds a steady gaze as the shoulders trade the lead", () => {
  const hero = scout(),
    game = new Run({ forest: true });
  if (!game.p.free) game.toggleLook();
  const pitch = [],
    bank = [],
    yaw = [];
  const { head, chest } = hero.bones;
  const range = (values) => Math.max(...values) - Math.min(...values);
  for (let i = 0; i < 216; i++) {
    game.step(1 / 120, { z: 1 });
    const q = draw(hero, game);
    if (i < 47) continue;
    const face = new V(0, 0, 1).applyQuaternion(q);
    pitch.push(Math.asin(face.y));
    yaw.push(heading(head));
    bank.push(new V(1, 0, 0).applyQuaternion(chest.getWorldQuaternion(new Quaternion())).y);
  }
  assert.ok(range(bank) > 0.39, "shoulders locked");
  assert.ok(range(pitch) < 0.074 && range(pitch) > 0.012, "head nod");
  assert.ok(range(yaw) < 0.092, "head swings with the free leg");
  assert.ok(Math.max(...pitch) < -0.058 && Math.min(...pitch) > -0.188, "chin lifted off the course");
});

test("The head leads the shoulders into a second catch, then holds the exit through the hip turn", () => {
  const stage = { demo: 5 },
    hero = scout();
  let lead = 0,
    settled = 0,
    prev;
  const at = (tick) => {
    stage.clock = tick / 120;
    return draw(hero, scoutStudy(stage));
  };
  for (let i = 129; i < 208; i++) {
    const q = at(i);
    if (prev) assert.ok(q.angleTo(prev) < 0.19, "head jump at " + i);
    const head = heading(hero.bones.head),
      chest = heading(hero.bones.chest);
    if (i >= 138 && i < 165 && deltaAngle(chest, head) > 0.32) lead++;
    if (i > 175 && Math.abs(deltaAngle(head, 2.52)) < 0.39) settled++;
    assert.ok(Math.max(Math.abs(hero.eyes.x), Math.abs(hero.eyes.y)) <= 1);
    prev = q;
  }
  assert.ok(lead >= 9 && settled > 16);
  const pose = at(153),
    eyes = hero.eyes.clone();
  at(163);
  assert.ok(pose.angleTo(at(153)) < 1e-6 && eyes.distanceTo(hero.eyes) < 1e-6);
});

test("A full inversion keeps the chin tucked and a target behind the scout cannot wrench the head around", () => {
  const hero = scout();
  for (const skill of [0, 1, 2, 3]) {
    const g = new Run({ start: 6, scout: moves[skill - 1]?.owner }),
      { p } = g;
    p.free = true;
    let prev,
      tucked = 0;
    for (let i = 0; i < 420; i++) {
      g.step(1 / 120, { hook: true, strike: p.ready, skill: i === 0 ? skill : 0 });
      const q = draw(hero, g);
      if (prev) assert.ok(prev.angleTo(q) < 0.28, "head turn for " + skill + " at " + i);
      prev = q;
      const a = p.flightState.action;
      if (skill && strokeWeight(a) === 1 && a.move !== "strike") {
        assert.ok(hero.eyes.length() < 1e-6);
        tucked++;
      }
    }
    if (skill) assert.ok(tucked > 16);
  }
});
