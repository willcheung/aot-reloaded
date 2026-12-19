import { test } from "node:test";
import assert from "node:assert/strict";
import { V } from "../../src/shared.mjs";
import { Run } from "../../src/simulation.mjs";
import { respond, advanceReactions } from "../../src/animation/reaction.mjs";
import { roster } from "../../src/characters/blueprints.mjs";
import { District } from "../../src/world/ward.mjs";
import { buildGiant, giant, advanceGiant, poseGiant, cancel } from "../../src/characters/giant.mjs";
import { titanDetail } from "../../src/animation/titan-detail.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { throwingDigits } from "../../src/animation/boulder.mjs";
import { crestZ } from "../../src/animation/ivory.mjs";
import { titanPose } from "../../src/animation/motion.mjs";
import { titanHinges } from "../../src/characters/titan-hinges.mjs";
import { pawFloor } from "../../src/characters/claw-shape.mjs";
import { suit } from "../../src/characters/costume.js";
import { streetTitans } from "../../src/characters/swarm-cast.mjs";
import { sockets } from "../../src/characters/swarm-gaze.mjs";
import { streetMaterial } from "../../src/characters/swarm-skin.js";
import { swarmHead } from "../../src/characters/swarm-head.js";

const dt = 1 / 120;
const point = (bone) => bone.getWorldPosition(new V());

test("A street gait has a heavy foot and a light foot, with the head crossing the loaded hip", () => {
  for (const profile of streetTitans) {
    const e = buildGiant(profile, 0, 0, 0);
    const end = [0, 0];
    const peaks = new V(-Infinity, -Infinity, -Infinity);
    const troughs = new V(Infinity, Infinity, Infinity);
    e.walk = 1;
    for (let k = 0; k < 120; k++) {
      e.phase = (k * Math.PI) / 60;
      poseGiant(e, k * dt);
      peaks.max(e.face);
      troughs.min(e.face);
      for (const [i, { foot }] of e.model.sides.entries()) {
        const sole = new V(0, -foot.userData.ref.y, 0).applyMatrix4(foot.matrixWorld);
        end[i] = Math.max(end[i], sole.y / e.h);
      }
    }
    const span = peaks.sub(troughs).divideScalar(e.h);
    assert.ok(span.x > 0.119, profile.gait + " has no weight shift");
    assert.ok(Math.abs(end[0] - end[1]) > 0.011, profile.gait + " has a symmetrical kick");
  }
});

test("Only the tethered street Titan checks the arm swing, without snapping either wrist", () => {
  for (const profile of streetTitans) {
    const e = buildGiant(profile, 0, 0, 0);
    const p = { pos: new V(0, 10, 20), cable: "titan", hooked: {} };
    const world = { p, e: p.hooked, district: new District(true) };
    const wrists = [e.handL, e.palm];
    const past = wrists.map((v) => v.clone());
    e.walk = 1;
    e.vel.z = 0.27 * e.h;
    for (let i = 0; i < 170; ++i) {
      if (i === 52) world.e = p.hooked = e;
      if (i === 97) p.hooked = p.cable = null;
      e.pos.addScaledVector(e.vel, dt);
      advanceGiant(e, i * dt, dt, world);
      const { loose } = e.pose;
      if (i < 52 || i >= 150) assert.equal(loose, 1);
      if (i >= 80 && i < 97) assert.equal(loose, 0);
      if (i === 65 || i === 121) assert.ok(loose > 0.25 && loose < 0.75);
      for (const [j, wrist] of wrists.entries()) {
        if (i) assert.ok(past[j].distanceTo(wrist) < 0.031 * e.h, profile.gait + " wrist at " + i);
        past[j].copy(wrist);
      }
    }
  }
});

test("At hunting speed a posted fist and a probing guard advance over planted feet", () => {
  for (const index of [0, 1, 3, 4, 5, 6]) {
    const e = giant(index, 0, 0);
    const world = { p: { pos: new V(0, 15, 240) }, district: new District(true) };
    const support = new Map();
    const wrist = e.model.sides[1].hand;
    let reach = 0,
      withdraw = 1,
      peak = 0;
    for (let i = 0; i < 918; i++) {
      e.vel.z = e.id === "colossal" ? 2.21 : 4.1;
      e.pos.z += e.vel.z * dt;
      advanceGiant(e, i * dt, dt, world);
      if (i < 180) continue;
      assert.ok(e.pose.pursuit > 0.999 && e.pose.run < 0.001);
      for (const { s, foot } of e.model.sides) {
        const sole = new V(0, -foot.userData.ref.y, 0).applyMatrix4(foot.matrixWorld);
        peak = Math.max(peak, sole.y / e.h);
        if (Math.cos(e.phase) * s > 0) {
          support.delete(foot);
          continue;
        }
        assert.ok(Math.abs(sole.y) < e.h * 0.002, e.id + " support");
        if (support.has(foot)) assert.ok(sole.distanceTo(support.get(foot)) < e.h * 0.002, e.id + " slip");
        else support.set(foot, sole);
      }
      if (index === 0) assert.ok(e.handL.y > e.h * 0.625, "lost the posted fist");
      if (index === 1) {
        const d = (point(wrist).z - e.pos.z) / e.h;
        reach = Math.max(reach, d);
        withdraw = Math.min(withdraw, d);
        assert.ok(e.handL.distanceTo(e.face) > 0.11 * e.h, "fist entered the jaw");
      }
    }
    if (index === 1) assert.ok(reach - withdraw > 0.11, "lead hand stayed fixed");
    assert.ok(peak > 0.042, e.id + " shuffled");
    world.p.cable = "titan";
    advanceGiant(e, 918 * dt, dt, world);
    assert.ok(e.pose.pursuit > 0.83 && e.pose.pursuit < 1);
    for (let i = 1; i < 110; i++) advanceGiant(e, (918 + i) * dt, dt, world);
    assert.ok(e.pose.pursuit < 0.001, "keep the arm free under the hook");
  }
});

test("A run has a tucked heel and a flight interval while a walking foot is always in support", () => {
  for (const index of [0, 1, 3, 4, 5, 6]) {
    const e = giant(index, 0, 0);
    e.pose.link = 0;
    const sweep = (speed) => {
      e.vel.z = speed * e.h;
      let lift = 0,
        flight = 0,
        highKnee = 0;
      for (let tick = 0; tick < 540; tick++) {
        e.pos.addScaledVector(e.vel, dt);
        advanceGiant(e, tick * dt, dt);
        if (tick < 180) continue;
        const feet = e.model.sides.map(({ foot, shin }) => {
          highKnee = Math.max(highKnee, point(shin).y / e.h);
          return new V(0, -foot.userData.ref.y, 0).applyMatrix4(foot.matrixWorld).y / e.h;
        });
        assert.ok(Math.min(...feet) > -0.001, e.id + " dug into the ground");
        lift = Math.max(lift, ...feet);
        if (Math.min(...feet) > 0.001) flight++;
      }
      return { lift, flight, highKnee };
    };
    const walk = sweep(0.17);
    const run = sweep(0.55);
    assert.equal(walk.flight, 0);
    assert.ok(run.flight > 30 && run.flight < 130, e.id + " flight interval");
    assert.ok(run.lift > walk.lift + 0.095, e.id + " heel recovery");
    assert.ok(run.highKnee > walk.highKnee + 0.056, e.id + " knee drive");
    assert.ok(e.pose.run > 0.98);
    e.vel.set(0, 0, 0);
    for (let i = 0; i < 120; i++) advanceGiant(e, i * dt, dt);
    assert.ok(e.pose.run < 0.001);
  }
});

test("Specials wind and release the free wrist in the plane of each fighter's shoulder", () => {
  const sample = (index, t) => {
    const e = giant(index, 0, 0, -0.82);
    e.pose.link = 0;
    e.wind = t < 0 ? 1 + t : 1;
    e.smash = Math.max(0, t);
    poseGiant(e, 1 + t);
    const { root, sides } = e.model;
    return sides.map(({ arm, fore, hand }) => {
      const wrist = root.worldToLocal(point(hand));
      return wrist
        .sub(root.worldToLocal(point(arm)))
        .divideScalar(fore.position.length() + hand.position.length());
    });
  };
  const [guard] = sample(0, 0.4);
  assert.ok(guard.y > 0.15 && guard.z > 0.46, "Attack dropped his guard");
  const [near, far] = sample(1, 0.4);
  assert.ok(near.y > 0.14 && far.x > 0.62 && far.z < -0.23, "kick lacked a counter-arm");
  const [rear, shield] = sample(3, 0.4);
  assert.ok(rear.z < -0.5 && shield.x < -0.22 && shield.z > 0.23, "unbraced shoulder rush");
  const [guide] = sample(4, -0.05);
  assert.ok(guide.z > 0.73 && sample(4, 0.4)[0].z < -0.23, "guide hand stayed by the hammer");
  const [aim] = sample(5, -0.05);
  assert.ok(aim.z > 0.86 && sample(5, 0.4)[0].y < -0.3, "throw lacked a sighting arm");
  const [left, right] = sample(6, 0.4);
  assert.ok(
    sample(6, -0.05).every((arm) => arm.y < -0.38 && arm.z > 0.21),
    "gather the wrists below the shoulders before opening the chest",
  );
  assert.ok(
    [left, right].every((arm) => arm.y < -0.26 && arm.z < -0.13),
    "wrists should trail the shoulders at release",
  );
  assert.ok(left.x < -0.61 && right.x > 0.63 && left.y > right.y + 0.12, "symmetric steam pose");
});

test("The gaze stays on a moving rival through the cross and the high kick", () => {
  for (const start of [0, 1]) {
    const g = new Run({ mode: "clash", start, rival: 3 });
    const { you: e, e: b } = g;
    const { head, chest } = e.model.bones;
    let seen = 0;
    for (let i = 0; i < 225; i++) {
      g.step(dt, { z: 1, hook: start === 1 && i === 48, strike: !start && i > 0 && i % 42 === 0 });
      g.take();
      const beat = start ? e.smash : e.link === 2 ? e.pose.punch : 0;
      if (beat < 0.34 || beat > 0.45) continue;
      const target = b.face.clone().sub(e.face);
      const eyes = head.getWorldDirection(new V());
      assert.ok(eyes.angleTo(target) < 0.54, e.id + " lost sight of opponent");
      assert.ok(eyes.angleTo(chest.getWorldDirection(new V())) > 0.3, e.id + " head fixed to rib cage");
      seen++;
    }
    assert.ok(seen >= 4, e.id + " failed to strike");
  }
});

test("Gaze follows a tall opponent without a flip as the chest turns under the target", () => {
  const e = giant(0, 0, 0);
  const { head } = e.model.bones;
  const last = head.quaternion.clone();
  Object.assign(e.pose, {
    link: 3,
    focus: new V(0, e.h * 2.25, e.h * 0.23),
    contact: new V(0, e.h * 0.7, e.h * 0.33),
  });
  for (let i = 0; i <= 60; i++) {
    e.pose.punch = i / 60;
    poseGiant(e, i * dt);
    if (i) assert.ok(head.quaternion.angleTo(last) < 0.22, "neck snap on tick " + i);
    last.copy(head.quaternion);
  }
});

test("A guard and three different punch arcs keep the same contact beat", () => {
  const e = giant(0, 0, 0);
  const p = e.pose;
  p.link = 0;
  p.contact = new V(0, 0.67 * e.h, 0.34 * e.h);
  poseGiant(e, 0);
  const hips = e.model.bones.hips.position.y;
  for (const { hand } of e.model.sides) assert.ok(point(hand).y > 0.7 * e.h, "low guard");
  const sweep = [];
  for (const link of [1, 2, 3]) {
    const { hand, s } = e.model.sides[link === 2 ? 0 : 1];
    p.link = link;
    const sample = (time) => {
      p.punch = time;
      poseGiant(e, time);
      return point(hand);
    };
    sample(0.15);
    assert.ok(e.model.bones.hips.position.y < hips - 0.035, "loaded leg");
    assert.ok(sample(0.43).distanceTo(p.contact) < 0.012 * e.h, "missed contact");
    sweep.push((s * sample(0.59).x) / e.h);
    assert.ok(sample(1).y > 0.7 * e.h, "guard missing on return");
  }
  assert.ok(
    sweep[0] > sweep[1] + 0.016 && sweep[1] > sweep[2] + 0.03,
    "cross and hook should follow through",
  );
});

test("The elbow stays outside the arc of a short hook across the body", () => {
  for (const index of [0, 1, 3, 5, 6]) {
    const e = giant(index, 0, 0);
    e.pose.link = 3;
    e.pose.contact = new V(0.1, 0.69, 0.22).multiplyScalar(e.h);
    const { arm } = e.model.sides[1];
    const previous = arm.quaternion.clone();
    for (let tick = 0; tick <= 66; tick++) {
      e.pose.punch = tick / 66;
      poseGiant(e, tick * dt);
      if (tick) assert.ok(arm.quaternion.angleTo(previous) < 0.35, e.id + " at tick " + tick);
      previous.copy(arm.quaternion);
    }
  }
});

function detailed(id, slot = 0) {
  const m = rig(id, slot, true);
  titanHinges(m);
  m.root.add(m.bones.hips);
  m.root.scale.setScalar(m.profile.height / 1.8);
  return m;
}

test("The brow tightens before release and the lower jaw opens under effort without changing the skull", () => {
  const peaks = {};
  for (const id of ["attack", "female", "armored", "beast", "colossal"]) {
    const m = detailed(id);
    const { head, jawFlex, browLeft, browRight, beard } = m.bones;
    const skull = point(head);
    titanDetail(m, 0, {});
    const closed = jawFlex.rotation.x;
    titanDetail(m, 0.8, { wind: 0.88 });
    assert.ok(browLeft.rotation.z < -0.11 && browRight.rotation.z > 0.11);
    const loading = jawFlex.rotation.x;
    const whiskers = beard?.quaternion.clone();
    titanDetail(m, 1.4, { wind: 1, smash: 0.45 });
    peaks[id] = jawFlex.rotation.x;
    assert.ok(peaks[id] > Math.max(loading, closed) + 0.029, id);
    assert.ok(point(head).equals(skull));
    if (beard) {
      assert.equal(beard.parent, jawFlex);
      assert.ok(whiskers.angleTo(beard.quaternion) > 0.1);
    }
    titanDetail(m, 0, {});
    assert.ok(Math.abs(jawFlex.rotation.x - closed) < 1e-8, "seek reset");
  }
  assert.ok(peaks.colossal > 0.23 && peaks.attack > 0.23);
  assert.ok(peaks.armored < 0.06 && peaks.female < 0.08);
  assert.equal(detailed("war").bones.jawFlex, undefined);
});

test("Beast's beard rides up the front of his chest as he guards his face", () => {
  const m = detailed("beast");
  const { beard, chest } = m.bones;
  for (let i = 0; i < 58; ++i) {
    const age = 0.25 + i * dt;
    const hit = { kind: "face", side: 1, power: 1, duration: 1.56, mass: 1, age, across: 1, broken: true };
    titanPose(m, 0.544 + age, { impacts: [hit] });
    // Middle lock tip in the atlas. Interpolate the two collar rings
    // in forms.js at Y 151 and 193 with chest origin at Y 306.
    const end = beard.localToWorld(new V(0, -69, 50).multiplyScalar(m.scale));
    chest.worldToLocal(end).divideScalar(m.scale);
    const surface = 89 + ((306 - end.y - 151) * (113 - 89)) / (193 - 151);
    assert.ok(end.z > surface + 4, "lock buried in the collar at " + age);
  }
});

test("Beast’s outer coat follows the throwing shoulder, recoils and settles independently of the grip", () => {
  const m = detailed("beast");
  const arm = m.bones.mantle1;
  const far = m.bones["mantle-1"];
  const wrist = () => point(m.sides[1].hand);
  const start = wrist();
  const sample = (smash) => titanDetail(m, 0, { wind: 1, smash });
  sample(0.13);
  const initial = arm.quaternion.clone();
  assert.ok(arm.rotation.y < -0.07);
  sample(0.41);
  assert.ok(arm.rotation.y > 0.15 && arm.rotation.z > -far.rotation.z + 0.055);
  sample(0.75);
  assert.ok(arm.rotation.y < -0.06);
  sample(1);
  assert.ok(Math.abs(arm.rotation.y) < 0.001);
  sample(0.13);
  assert.ok(arm.quaternion.angleTo(initial) < 1e-6);
  assert.ok(wrist().equals(start));
});

test("Beast sits over the rear leg and clenches the empty throwing hand for the hook", () => {
  const m = detailed("beast");
  const h = m.profile.height;
  const p = { link: 3, punch: 0, contact: new V(0.03, 0.61, 0.31).multiplyScalar(h) };
  titanPose(m, 0, p);
  const rest = m.bones.hips.position.z;
  p.punch = 0.43;
  titanPose(m, 0.24, p);
  const { hand, fingers } = m.sides[1];
  assert.ok(m.bones.hips.position.z < rest - 0.105);
  assert.ok(point(hand).distanceTo(p.contact) < 0.014 * h);
  for (let j = 0; j < fingers.length; j++) {
    for (let i = 0; i < 3; i++)
      assert.ok(fingers[j].links[i].quaternion.angleTo(throwingDigits[j].joints[i].fist) < 1e-6);
  }
  p.punch = 1;
  titanPose(m, 0.55, p);
  assert.ok(fingers[2].tip.quaternion.angleTo(throwingDigits[2].joints[2].open) < 1e-6);
});

test("Open, catch, recover and seek the same grab without changing physical anchors", () => {
  const model = detailed("attack"),
    e = giant(0, 0, 0);
  const { fingers } = model.sides[1];
  const pose = (smash) => {
    e.smash = smash;
    e.wind = 1;
    poseGiant(e, smash);
    titanPose(model, smash, { wind: 1, smash });
    for (const b of e.model.list) assert.ok(point(model.bones[b.name]).distanceTo(point(b)) < 1e-6, b.name);
  };
  pose(0.31);
  const first = fingers[0].tip.quaternion.clone();
  const locks = model.bones.hairBack.quaternion.clone();
  assert.ok(fingers[0].tip.rotation.z > 1.35);
  assert.ok(fingers[4].knuckle.rotation.x < -0.95, "thumb did not oppose the fingers");
  pose(0.44);
  assert.ok(fingers[3].tip.rotation.z < fingers[0].tip.rotation.z, "little finger closes first");
  pose(0.59);
  assert.ok(fingers[0].tip.rotation.z < 0.15);
  assert.ok(locks.angleTo(model.bones.hairBack.quaternion) > 0.1, "hair stayed fixed through grab");
  pose(0.31);
  assert.ok(first.angleTo(fingers[0].tip.quaternion) < 1e-6);
  assert.ok(locks.angleTo(model.bones.hairBack.quaternion) < 1e-6);
});

// Tip coordinates come from the end ring of the rendered talons,
// relative to each front knuckle and the rear toe hinge.
function lowestTalon(m, { s, toes, claws }) {
  let low = Infinity;
  for (let j = -2; j <= 2; j++) {
    const len = [118, 158, 169, 155, 136][j + 2];
    const toe = [142, 151, 147, 135, 122][j + 2];
    const front = claws[j + 2].localToWorld(
      new V(s * (28.85 * j - (j === -2 ? 14 : 0)), -45, len - (j === -2 ? 19 : 36)).multiplyScalar(m.scale),
    );
    const back = toes.localToWorld(new V(s * 33 * j, -23, 0.892 * toe - 51).multiplyScalar(m.scale));
    low = Math.min(low, front.y, back.y);
  }
  return low;
}

test("Jaw keeps the loaded claws planted as the opposite paw rakes across a high target", () => {
  const m = detailed("jaw");
  for (const link of [1, 2, 3]) {
    const side = link === 2 ? -1 : 1;
    const contact = new V(-side * 1.1, 2.7, 5);
    let peak = 0;
    for (let i = 0; i <= 80; i++) {
      titanPose(m, i * dt, { link, punch: i / 80, contact });
      for (const limb of m.sides) {
        assert.ok(lowestTalon(m, limb) > -0.002, "rake " + link + " at " + i);
        if (limb.s === side) peak = Math.max(peak, limb.claws[2].rotation.x);
        else assert.ok(Math.abs(limb.claws[2].rotation.x) < 1e-6, "supporting hand curled");
      }
    }
    assert.ok(peak > 0.26, "raised claw did not close");
  }
});

test("Jaw's opening keeps the tips above the street through the first slow paw lift", () => {
  const game = new Run({ start: 2, intro: true });
  const m = detailed("jaw");
  for (let i = 0; i < 132; i++) {
    game.step(dt);
    const { model, pose } = game.e;
    m.root.position.copy(model.root.position);
    m.root.quaternion.copy(model.root.quaternion);
    for (const bone of model.list) {
      m.bones[bone.name].position.copy(bone.position);
      m.bones[bone.name].quaternion.copy(bone.quaternion);
    }
    titanDetail(m, game.time, pose);
    for (const limb of m.sides) assert.ok(lowestTalon(m, limb) > -1e-5, "paw scraped at " + i);
  }
});

test("Jaw resets one pad at a time and coils behind both claws without folding knee into elbow", () => {
  const m = detailed("jaw");
  const h = m.profile.height;
  const steps = [];
  const anchors = new Map();
  let initial;
  for (let i = 0; i <= 120; i++) {
    titanPose(m, i * dt, { wind: i / 120, link: 0 });
    const head = point(m.bones.head);
    initial ??= head;
    let up = 0;
    for (const side of m.sides) {
      const { s, hand, fore, shin } = side;
      assert.ok(Math.abs(pawFloor(m, side, false)) < 0.001 * h, "hind toes floated");
      if (pawFloor(m, side, true) > 0.044 * h) {
        up++;
        if (steps.at(-1) !== s) steps.push(s);
      }
      if (i < 96) continue;
      if (!anchors.has(s)) anchors.set(s, point(hand));
      assert.ok(point(hand).distanceTo(anchors.get(s)) < 0.002 * h, "palm slid");
      assert.ok(point(shin).distanceTo(point(fore)) > 0.107 * h, "knee through elbow");
    }
    assert.ok(up <= 1, "both front claws took off early");
    if (i === 110) assert.ok(head.z < initial.z - 0.06 * h, "missing weight transfer");
  }
  assert.deepEqual(steps, [1, -1]);
});

test("Pounce opens all ten front claws, clears the ground and keeps the near paw below the bite", () => {
  const m = detailed("jaw"),
    { height } = m.profile;
  for (let i = 0; i <= 120; i++) {
    const smash = i / 120;
    m.root.position.y = 0.079 * height * Math.sin(Math.PI * smash);
    titanPose(m, smash, { wind: 1, smash });
    for (const limb of m.sides) {
      const { s, claws, hand } = limb;
      assert.equal(claws.length, 5);
      assert.ok(lowestTalon(m, limb) > -1e-5, "pavement at phase " + smash);
      if (i === 48) {
        assert.ok(s * (claws[4].rotation.y - claws[0].rotation.y) > 0.25);
        if (s > 0) assert.ok(point(hand).y < point(m.bones.head).y - 0.05 * height);
      }
      if (i === 120) for (const claw of claws) assert.equal(claw.quaternion.w, 1);
    }
  }
});

test("Long locks and the bob follow the turn, then whip past the slowing roots and settle", () => {
  for (const id of ["attack", "female"]) {
    const actor = detailed(id);
    const { endsLeft, endsRight, endsBack, endsFront, hairRight } = actor.bones;
    const sample = (smash) => titanDetail(actor, 0.91, { smash });
    assert.equal(endsRight.parent, hairRight);
    sample(0);
    const ends = [endsLeft, endsRight, endsBack, endsFront];
    const rest = ends.map((b) => b.quaternion.clone());
    sample(0.22);
    assert.ok(hairRight.rotation.z > 0.25 && endsRight.rotation.z < -0.19, id + " missed initial drag");
    sample(0.41);
    assert.ok(endsRight.rotation.z > 0.28, id + " ends stayed fixed");
    assert.ok(Math.abs(endsFront.rotation.z) < 0.12);
    sample(1);
    ends.forEach((b, j) => assert.ok(rest[j].angleTo(b.quaternion) < 1e-6, b.name + " did not settle"));
  }
});

test("Jaw's crest trails the head on takeoff while the chin hair follows the bite and resets on seek", () => {
  const m = detailed("jaw");
  const { ruff, mandible, hairBack, head, crest } = m.bones;
  assert.equal(ruff.parent, mandible);
  assert.equal(crest.parent, head);
  const pose = (smash) => titanPose(m, smash, { wind: 1, smash });
  pose(0.21);
  assert.ok(crest.rotation.x < -0.026 && hairBack.rotation.x > 0.13);
  pose(0.41);
  const open = ruff.quaternion.clone();
  const raised = crest.quaternion.clone();
  assert.ok(mandible.rotation.x > 0.57 && ruff.rotation.x < -0.21);
  assert.ok(hairBack.rotation.x > 0.11 && crest.rotation.x > 0.17);
  pose(0.67);
  assert.ok(mandible.rotation.x < 0.16 && ruff.rotation.x > 0.098);
  assert.ok(crest.rotation.x < 0);
  pose(0.41);
  assert.ok(ruff.quaternion.angleTo(open) < 1e-6);
  assert.ok(crest.quaternion.angleTo(raised) < 1e-6);
});

test("Jaw looks up at the terrace, bares the lower teeth and dives through the pounce", () => {
  const game = new Run({ start: 2, intro: true });
  const { e } = game,
    { head, mandible } = e.model.bones;
  let loading = 0,
    strike = 0;
  const direction = new V();
  for (let i = 0; i < 780; i++) {
    game.step(dt);
    head.getWorldDirection(direction);
    if (e.wind > 0.83 && !e.smash) {
      loading++;
      assert.ok(direction.y > 0.72);
      assert.ok(mandible.rotation.x > 0.48);
    }
    if (e.smash > 0.43 && e.smash < 0.56) {
      strike++;
      assert.ok(direction.y < -0.19);
    }
  }
  assert.ok(loading > 10 && strike > 5);
});

test("An interrupted swipe cannot anchor an airborne paw as a footprint", () => {
  const e = giant(2, 0, 0);
  e.walk = 1;
  e.phase = Math.PI;
  const contact = new V(-0.21, 0.5, 0.47).multiplyScalar(e.h);
  Object.assign(e.pose, { link: 2, punch: 0.45, contact });
  poseGiant(e, 0);
  assert.ok(e.handL.y > 0.4 * e.h);
  cancel(e);
  e.pose.punch = 0;
  for (let i = 1; i < 36; i++) {
    advanceGiant(e, i * dt, dt);
    const pad = e.pose.steps["hand-1"];
    if (e.pose.release) assert.equal(pad.planted, false);
    else {
      assert.ok(pad.planted);
      assert.ok(Math.abs(pad.anchor.y - (110 * e.h * e.model.scale) / 1.8) < 0.002);
    }
  }
});

test("War Hammer strikes the ground with the lowest tooth and keeps the hand socket rigid", () => {
  const m = suit(detailed("war"));
  const { relic } = m,
    handle = relic.position.clone(),
    local = new V();
  const positions = relic.children[0].geometry.attributes.position;
  let contact = 0;
  for (let i = 0; i <= 60; i++) {
    titanPose(m, 1.6 + i / 60, { wind: 1, smash: i / 60 });
    m.root.updateMatrixWorld(true);
    let lowest = Infinity;
    for (let j = 0; j < positions.count; j++) {
      local.fromBufferAttribute(positions, j).applyMatrix4(relic.matrixWorld);
      lowest = Math.min(lowest, local.y);
    }
    assert.ok(lowest > -0.001, "crest sank at " + i);
    if (Math.abs(lowest) < 0.003) contact++;
    assert.ok(relic.position.equals(handle));
  }
  assert.ok(contact >= 2 && contact < 18, "brief ground contact");
});

test("War Hammer carries the haft clear of the head, free fist, hip and both knees in a duel", () => {
  // Use the actual socket on the animated hand. The long pointed end
  // can cross a raised knee while the hand itself has plenty of room.
  for (const [rival, heavy] of [
    [0, false],
    [2, false],
    [1, true],
  ]) {
    const game = new Run({ mode: "clash", start: 4, rival });
    const m = suit(game.you.model);
    const { sides, relic, bones, scale, profile } = m;
    const at = new V();
    const clearance = (bone, y = 0, z = 0) => {
      relic.worldToLocal(bone.localToWorld(at.set(0, y, z)));
      return Math.hypot(at.x, at.y, Math.max(0, -1.1575 - at.z, at.z - crestZ));
    };
    for (let i = 0; i < 320; ++i) {
      game.step(dt, { z: 1, hook: heavy && i === 48, strike: !heavy && i > 0 && i % 42 === 0 });
      game.take();
      assert.ok(clearance(bones.head, 1.41 * scale * profile.head, 0.021) > 0.085, "crown at " + i);
      assert.ok(clearance(bones.hips) > 0.16, "hip at " + i);
      assert.ok(clearance(sides[0].hand, -1.52 * scale * profile.hand) > 0.055, "free fist at " + i);
      for (const side of sides) assert.ok(clearance(side.shin) > 0.076, "raised knee at " + i);
    }
  }
});

test("War Hammer drives the haft across the ribs, then rotates it to check a high guard", () => {
  const m = suit(detailed("war"));
  const grip = m.relic.position.clone(),
    arm = m.sides[1].arm;
  const last = arm.quaternion.clone();
  // A tall rival stepping inside the reach still leaves one continuous
  // shoulder arc. A normal opponent is struck by the transverse handle.
  for (const link of [1, 3]) {
    for (const [x, y, z] of [
      [0.03, 1.36, 0.21],
      [0.075, 1.28, 0.51],
      [0.13, 1.29, 0.435],
      [0.081, 1.414, 0.525],
    ]) {
      const contact = new V(x, y, z).multiplyScalar(m.root.scale.y);
      const pose = { link, contact, punch: 0 };
      for (let i = 0; i <= 66; i++) {
        pose.punch = i === 28 ? 0.43 : i / 66;
        titanPose(m, i * dt, pose);
        if (i) assert.ok(arm.quaternion.angleTo(last) < 0.35, "shoulder flipped at " + [x, y, z, i]);
        last.copy(arm.quaternion);
        if (i !== 28 || z < 0.3) continue;
        assert.ok(grip.equals(m.relic.position));
        const line = m.relic.worldToLocal(contact.clone());
        assert.ok(
          Math.hypot(line.x, line.y) < 0.014 && line.z > -1.15 && line.z < 0.83,
          "missed haft " + [link, x, y, z],
        );
        const blade = m.relic.getWorldDirection(new V());
        assert.ok(link === 1 ? Math.abs(blade.x) > 0.84 : blade.y > 0.93);
      }
    }
  }
});

test("Street brows and locks react to a blow, then return to the same running pose on seek", () => {
  for (const actor of streetTitans) {
    const m = detailed(actor.id, actor.slot);
    const { browLeft, browRight, hairBack, hairFront, locks, tongue, mandible } = m.bones;
    const running = { normal: true, phase: 2.4, walk: 1, run: 1 };
    titanPose(m, 0.55, running);
    titanDetail(m, 0.55, running);
    if (actor.gait === "Drift") assert.equal(hairBack, undefined);
    else assert.ok(hairBack.rotation.x > hairFront.rotation.x + 0.16, actor.gait);
    if (actor.gait === "Sway") {
      assert.ok(locks.quaternion.angleTo(hairBack.quaternion) > 0.05);
    }
    if (actor.gait === "Bank") {
      assert.equal(tongue.parent, mandible);
      assert.ok(tongue.rotation.y > 0.16);
    }
    const driven = [browLeft, browRight, hairBack, hairFront, tongue].filter(Boolean);
    const saved = driven.map((b) => b.quaternion.clone());
    const flinch = { kind: "face", side: 1, shock: 1, cover: 0 };
    titanDetail(m, 1.23, { normal: true, flinch });
    assert.ok(browRight.rotation.z > -browLeft.rotation.z + 0.12);
    titanDetail(m, 0.55, running);
    driven.forEach((b, j) => assert.ok(saved[j].angleTo(b.quaternion) < 1e-6, b.name + " on " + actor.gait));
  }
});

test("The two Heavy gestures open for a grab and hook the index finger on contact", () => {
  for (const slot of [0, 1]) {
    const m = detailed("bulky", slot);
    const [brace, sweep] = m.sides;
    const run = { normal: true, phase: 2.4, walk: 1, run: 1 };
    titanDetail(m, 0.55, run);
    assert.ok(sweep.fingers[1].tip.rotation.z < 0.11);
    titanDetail(m, 0.69, { normal: true, smash: 0.235 });
    assert.ok(sweep.fingers[1].tip.rotation.z > 1.3, "hand stayed closed");
    if (slot === 0) assert.ok(brace.fingers[2].tip.rotation.z < -0.73, "free hand still points");
    titanDetail(m, 0.98, { normal: true, smash: 0.62 });
    assert.ok(sweep.fingers[0].tip.rotation.z < -0.81, "index finger stayed straight");
    assert.ok(sweep.fingers[4].knuckle.rotation.x > 0.56, "thumb did not fold");
  }
});

test("Each visible eye pair shares a gaze and retains its own eyelid geometry", () => {
  for (const actor of streetTitans) {
    const pair = sockets(actor.face);
    if (actor.gait === "Prance") {
      assert.equal(pair, null); // Lids closed in the laugh.
      continue;
    }
    assert.ok(pair, actor.gait);
    assert.ok(pair.left[0] < pair.right[0]);
    const [offset, , radius] = pair.gaze;
    assert.ok(Math.abs(offset) + radius < Math.min(pair.left[2], pair.right[2]));
    assert.ok(pair.lids.every((y) => y > 0));
    assert.ok(pair.aspect >= 1 && pair.aspect < 1.5);
  }
});

test("The two pupils project at the same height on a level skull, including the narrow squint", () => {
  for (const actor of streetTitans) {
    const pair = sockets(actor.face);
    if (!pair) continue;
    const [dx, dy] = pair.gaze;
    let face, u, v;
    swarmHead({
      p: actor,
      bones: {},
      sweep(n, steps, rows, sample) {
        face ??= sample;
      },
      emit(x, y, z, tx, ty) {
        u = tx;
        v = ty;
      },
    });
    const heights = [pair.left, pair.right].map(([x, y, width, rise], j) => {
      const [top, bottom] = pair.lids.slice(2 * j);
      const centre = 0.5 * (bottom - top) + dy;
      const fraction = dx / width;
      const lid = centre - fraction * rise;
      const span = 1 - fraction * fraction;
      assert.ok(lid + top * span ** 0.64 > 4 && bottom * Math.sqrt(span) - lid > 4, actor.gait);
      // Invert the actual mesh projection at the painted pupil centre.
      // Only the lateral coordinate and height affect the portrait UV.
      const at = (t, q) => face([t, 1, 1, 0], q, Math.sqrt(1 - q * q));
      at(0.5, 0);
      const mid = u;
      at(0.5, 0.5);
      const q = (0.5 * (x + dx - mid)) / (u - mid);
      let low = 0.3,
        high = 0.65;
      for (let i = 0; i < 14; i++) {
        const t = (low + high) / 2;
        at(t, q);
        if (v < y + centre) low = t;
        else high = t;
      }
      assert.ok(Math.abs(v - y - centre) < 0.12 && Math.abs(u - x - dx) < 0.1, actor.gait);
      return high;
    });
    assert.ok(Math.abs(heights[0] - heights[1]) < 0.006, actor.gait + " split its gaze");
  }
});

test("An interrupted grab can flinch and shelter the injured eye while the free hand relaxes", () => {
  const actor = detailed("attack");
  const [far, near] = actor.sides;
  const p = {
    flinch: { kind: "face", side: 1, shock: 1, cover: 0 },
    release: { gesture: { wind: 1, smash: 0.58 }, age: 0.042, duration: 0.265 },
  };
  titanDetail(actor, 0.14, p);
  const { jawFlex, browLeft, browRight } = actor.bones;
  assert.ok(jawFlex.rotation.x > 0.26 && browRight.rotation.z > -browLeft.rotation.z + 0.12);
  assert.ok(near.fingers[0].tip.rotation.z > 1.45);
  const shock = jawFlex.rotation.x;
  p.flinch.shock = 0;
  p.flinch.cover = 1;
  p.release = null;
  titanDetail(actor, 0.51, p);
  assert.ok(jawFlex.rotation.x < shock * 0.25);
  assert.ok(near.fingers[0].tip.rotation.z > near.fingers[3].tip.rotation.z + 0.44);
  assert.ok(Math.abs(far.fingers[0].tip.rotation.z) < 0.5);
  const grip = near.fingers[0].tip.quaternion.clone();
  p.flinch.kind = "arm";
  titanDetail(actor, 0.51, p);
  assert.ok(grip.angleTo(near.fingers[0].tip.quaternion) > 0.49);
  p.cover = 1;
  p.guardSide = 1;
  titanDetail(actor, 0.51, p);
  const guard = near.fingers[0].tip.quaternion.clone();
  p.flinch = null;
  titanDetail(actor, 0.51, p);
  assert.ok(guard.angleTo(near.fingers[0].tip.quaternion) < 1e-6, "guard slipped");
});

test("A flinch cannot steal a rock, release a shaft or disturb a planted claw", () => {
  for (const id of ["beast", "war", "jaw"]) {
    const actor = detailed(id);
    const hand = actor.sides[1];
    const digits = hand.claws || hand.fingers.map((finger) => finger.tip);
    const p = { show: 1 };
    titanDetail(actor, 0, p);
    const grip = digits.map((digit) => digit.quaternion.clone());
    p.flinch = { kind: "arm", side: 1, shock: 1, cover: 0.7 };
    titanDetail(actor, 0, p);
    digits.forEach((digit, i) => assert.ok(grip[i].angleTo(digit.quaternion) < 1e-6, id));
  }
});

test("A moving brace gathers outside the ribs and carries the wounded wrist across the palm", () => {
  for (const spec of [...roster, ...streetTitans]) {
    if (spec.id === "war" || spec.id === "jaw") continue;
    for (const zone of [3, 4]) {
      const e = buildGiant(spec, 0, 0, 0);
      const { bones, sides, profile, scale } = e.model;
      const hurt = sides[zone === 3 ? 1 : 0],
        sound = sides[zone === 3 ? 0 : 1];
      const label = profile.gait || spec.id;
      respond(e, { zone, force: 1, sweep: new V(1, -0.4, 0.11).normalize(), outward: new V(0, 0, 1) }, true);
      const mass = e.pose.impacts[0].mass;
      for (let tick = 1; tick <= 144; ++tick) {
        e.walk = 0.73;
        e.phase = tick * 0.035 + Math.PI;
        advanceReactions(e.pose, dt * mass);
        poseGiant(e, tick * dt);
        if (tick < 40) continue;
        const elbow = bones.chest.worldToLocal(point(sound.fore));
        const clearance = Math.hypot(elbow.x, elbow.z / 0.68) / (profile.body[2] * scale);
        assert.ok(clearance > 1.01, label + " elbow at " + tick);
        if (tick !== 84) continue;
        // +Z is the edge by the thumb, -Y points down the fingers.
        const wrist = sound.hand.worldToLocal(point(hurt.hand)).divideScalar(profile.hand * scale);
        const depth = -sound.s * wrist.x;
        assert.ok(depth > 0.54 && depth < 2.16, label + " palm faces away");
        assert.ok(wrist.y < -0.4 && wrist.y > -2.1 && Math.abs(wrist.z) < 1.25, label + " outside the palm");
      }
    }
  }
});

test("Opened fingers straighten through both creases on a shared skin and joint path", () => {
  for (const { id, slot } of [
    ...streetTitans,
    ...["attack", "female", "war", "armored", "beast", "colossal"].map((id) => ({ id })),
  ]) {
    const actor = rig(id, slot, true);
    actor.root.add(actor.bones.hips);
    const h = actor.profile.hand * actor.scale;
    for (const { hand, fingers, s } of actor.sides) {
      if (fingers[0].links || fingers[0].release) continue;
      if (fingers[0].tight) {
        // The outer fingertips return past vertical to seat against the
        // arch of the palm. Opening them must take the short route.
        const digits = fingers.slice(0, 4);
        for (const d of digits) {
          assert.ok(
            d.extend.every((r) => r >= 0 && r < 1.7),
            id + " over-rotated a finger",
          );
        }
        const tips = digits.map((d) => d.points.at(-1)[0]);
        assert.ok(tips[0] > tips[1] + 0.09 && tips[3] > tips[2] + 0.09, id + " missed the palm arch");
      }
      titanDetail(actor, 0, { flinch: { kind: "face", side: s, shock: 1, cover: 0 } });
      actor.root.updateMatrixWorld(true);
      for (const digit of fingers.slice(0, 4)) {
        const { knuckle, tip, pad, points } = digit;
        const skin = ([x, y, z]) => new V(s * x, -y, z).multiplyScalar(h).add(hand.userData.ref);
        for (const [i, bone] of [knuckle, tip, pad].entries()) {
          assert.ok(skin(points[(i + 1) * 2]).distanceTo(bone.userData.ref) < 1e-7);
        }
        const end = skin(points[8]).sub(pad.userData.ref).applyMatrix4(pad.matrixWorld);
        const span = [point(knuckle), point(tip), point(pad), end];
        for (let i = 1; i < span.length; i++) {
          const direction = span[i]
            .clone()
            .sub(span[i - 1])
            .normalize();
          assert.ok(direction.y < -0.86, id + " curled backward at joint " + i);
        }
      }
    }
  }
});

test("Street lids drive the cloned render material, keep one eye pinched and reset on seek", () => {
  const actor = detailed(streetTitans[0].id);
  actor.streetLids = { value: { x: 0, y: 0 } };
  const skin = streetMaterial(actor.profile, null, null, actor.streetLids);
  const material = skin.clone();
  material.onBeforeCompile = skin.onBeforeCompile;
  actor.mesh = { material };
  const shader = { uniforms: {}, vertexShader: "", fragmentShader: "" };
  material.onBeforeCompile(shader);
  const { value } = shader.uniforms.swBlink;
  const flinch = { kind: "face", side: -1, shock: 1, cover: 0 };
  titanDetail(actor, 0.08, { flinch });
  assert.ok(value.x === 1 && value.y === 1);
  flinch.shock = 0;
  flinch.cover = 1;
  titanDetail(actor, 0.63, { flinch });
  assert.ok(value.x > value.y && value.y > 0.5);
  titanDetail(actor, 0, {});
  assert.ok(!value.x && !value.y);
});

test("The grab and high kick can also land on a crawling opponent on the same beat", () => {
  for (const index of [0, 1]) {
    const e = giant(index, 0, 0);
    e.smash = 0.38;
    e.wind = 1;
    e.pose.link = 0;
    const limb = e.model.sides[1];
    const contact = index === 1 ? limb.foot : limb.hand;
    for (const [y, z] of [
      [0.23, 0.2],
      [0.65, 0.29],
      [0.87, 0.34],
    ]) {
      e.pose.contact = new V(0, y * e.h, z * e.h);
      poseGiant(e, 1);
      assert.ok(point(contact).distanceTo(e.pose.contact) < 0.012 * e.h, e.id + " missed at " + y);
    }
  }
});

test("All nine street attackers fold over a low scout and turn through a lateral reach", () => {
  for (const spec of streetTitans) {
    const e = buildGiant({ ...spec, hp: 1 }, 0, 0, 0);
    e.wind = 1;
    e.smash = 0.38;
    for (const [x, y, z] of [
      [0, 0.078, 0.27],
      [0, 0.078, 0.48],
      [0, 0.68, 0.38],
      [0.29, 0.55, 0.21],
      [-0.27, 0.55, 0.21],
    ]) {
      const target = (e.pose.contact = new V(x, y, z).multiplyScalar(e.h));
      poseGiant(e, 1.2);
      const tolerance = x < 0 ? 0.071 : z > 0.4 ? 0.055 : 0.031;
      assert.ok(e.palm.distanceTo(target) < tolerance * e.h, spec.gait + " missed " + [x, y, z]);
      for (const { foot } of e.model.sides) {
        const sole = new V(0, -foot.userData.ref.y, 0).applyMatrix4(foot.matrixWorld);
        assert.ok(Math.abs(sole.y) < e.h * 0.003, spec.gait + " footing");
      }
    }
  }
});

test("Interruptions carry the visible grasp into recovery, even if a render was skipped", () => {
  for (const index of [0, 5]) {
    const e = giant(index, 0, 0);
    const actor = detailed(e.id);
    const finger = actor.sides[1].fingers[0].tip;
    e.attackTime = 1;
    e.wind = 1;
    e.smash = 0.29;
    poseGiant(e, 1);
    titanDetail(actor, 1, e.pose);
    const closed = finger.quaternion.clone();
    cancel(e);
    poseGiant(e, 1);
    finger.quaternion.identity();
    titanDetail(actor, 1, e.pose);
    assert.ok(finger.quaternion.angleTo(closed) < 1e-6);
    const release = e.pose.release;
    for (let i = 1; i <= 25; i++) {
      const last = finger.quaternion.clone();
      release.age = (i * release.duration) / 25;
      titanDetail(actor, 1 + release.age, e.pose);
      assert.ok(last.angleTo(finger.quaternion) < 0.14, "finger snap at " + i);
    }
    assert.ok(finger.quaternion.angleTo(closed) > 0.26);
  }
});
