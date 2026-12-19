import assert from "node:assert/strict";
import { test } from "node:test";
import { Run } from "../../src/simulation.mjs";
import { giant, poseGiant } from "../../src/characters/giant.mjs";
import { V } from "../../src/shared.mjs";
import { roster } from "../../src/characters/blueprints.mjs";
import { track, scoutStudy, attackStudy } from "../helpers/motion-metrics.mjs";
import { DirectionalLight, Line3, Matrix4, PerspectiveCamera, Quaternion } from "three";
import { suit } from "../../src/characters/costume.js";
import { study } from "../../src/ui/gallery.js";
import { bareFoot } from "../../src/characters/feet.js";
import { fist } from "../../src/characters/fists.js";
import { rig } from "../../src/animation/rig.mjs";
import { crestZ } from "../../src/animation/ivory.mjs";
import { cameraRig } from "../../src/render/camera.mjs";
import { frameOpening, frameExtra, openingCrowd } from "../../src/ui/title.mjs";
import { huntInput } from "../helpers/hunt-input.mjs";

const dt = 1 / 120;
test("Title • faces and hands clear the scout and menu throughout the idle in both locations", () => {
  const hero = rig("rider");
  hero.root.add(hero.bones.hips);
  hero.root.scale.setScalar(hero.profile.height / 1.8);
  const sizes = [
    0.42,
    390 / 844,
    320 / 568,
    500 / 730,
    768 / 1024,
    1,
    1.001,
    1.18,
    4 / 3,
    1.5,
    1.6,
    16 / 9,
    844 / 390,
    21 / 9,
  ];
  for (const start of [0, 1, 2, 3, 4]) {
    const { model } = giant(start, 0, 0);
    for (const forest of [false, true])
      for (const aspect of sizes) {
        const cam = new PerspectiveCamera(54, aspect, 0.1, 512);
        const project = (bone, offset = new V()) => {
          const p = offset.multiplyScalar(model.scale).applyMatrix4(bone.matrixWorld).project(cam);
          return { x: (1 + p.x) / 2, y: (1 - p.y) / 2 };
        };
        for (let frame = 0; frame <= 20; frame++) {
          const t = frame / 2;
          const id = [model.id, forest ? "Elderwood" : "Ward", aspect, t].join(" / ");
          frameOpening(t, cam, hero, model, forest);
          hero.root.updateMatrixWorld(true);
          model.root.updateMatrixWorld(true);
          const face = project(model.bones.head),
            scout = project(hero.bones.head);
          const portrait = aspect <= 1;
          const bottom = portrait ? 0.43 : 0.8;
          const left = portrait ? 0.01 : 0.44;
          assert.ok(face.x > left && face.y > 0.1 && face.y < bottom, id + " face");
          assert.ok(scout.x < 0.9 && scout.x - face.x > 0.14 && scout.y < bottom, id + " scout");
          for (const { hand, s } of model.sides) {
            // Follow the outer claw tip (talons.js) or the center of the
            // fingers. A visible wrist alone does not guarantee a visible fist.
            const point =
              model.id === "jaw" ? new V(s * 95.7, -110, 136) : new V(0, -2.1 * model.profile.hand, 0);
            const { x, y } = project(hand, point);
            assert.ok(
              x > left && scout.x - x > 0.062 && y > 0.08 && y < bottom,
              id + " hand " + s + " at " + [x, y],
            );
          }
        }
      }
  }
});

test("Swarm title • the crowd's hands stay outside the featured Titan's limbs and torso", () => {
  const actor = (id) => {
    const m = rig(id, 0, true);
    m.root.add(m.bones.hips);
    m.root.scale.setScalar(m.profile.height / 1.8);
    return m;
  };
  const hero = actor("rider"),
    extras = openingCrowd.map(actor);
  const point = (bone) => bone.getWorldPosition(new V());
  const nearest = new V();
  for (const start of [0, 1, 2, 3, 4]) {
    const { model } = giant(start, 0, 0);
    const { hips, chest } = model.bones;
    // Conservative capsules around the selected pose, scaled to its height.
    // War Hammer used to have a hand coming through the near thigh.
    const spans = [[hips, chest, 2.6]];
    for (const { arm, fore, hand, thigh, shin, foot } of model.sides)
      spans.push([arm, fore, 1.25], [fore, hand, 1], [thigh, shin, 1.65], [shin, foot, 1.24]);
    for (const aspect of [390 / 844, 1, 1.001, 1.4, 1.5, 16 / 9, 21 / 9]) {
      const cam = new PerspectiveCamera(54, aspect, 0.1, 512);
      for (let t = 0; t < 16; t += 0.5) {
        frameOpening(t, cam, hero, model);
        const parts = spans.map(([a, b, r]) => [
          new Line3(point(a), point(b)),
          (r * model.profile.height) / 21,
          a.name,
        ]);
        for (const unit of extras) {
          frameExtra(t, cam, model, unit);
          for (const { hand, fingers } of unit.sides) {
            for (const joint of [hand, ...fingers.map((f) => f.tip ?? f.knuckle)]) {
              const tip = point(joint);
              for (const [line, r, name] of parts) {
                const distance = line.closestPointToPoint(tip, true, nearest).distanceTo(tip);
                if (distance <= r + (joint === hand ? 0.5 : 0.26))
                  assert.fail([aspect, t, model.id, name, unit.id, joint.name, distance].join(" / "));
              }
            }
          }
        }
      }
    }
  }
});

function bounded(name, peaks, step, jerk, turn) {
  for (const [key, limit] of Object.entries({ step, jerk, turn })) {
    assert.ok(peaks[key] < limit, name + " " + key + " " + peaks[key] + " at " + peaks[key + "At"]);
  }
}
for (const start of [0, 1]) {
  const name = roster[start].name;
  test(name + " • opening silhouette and planted feet through two breathing cycles", () => {
    const e = giant(start, 2, -6, 0.3),
      m = e.model;
    const local = (bone) => m.root.worldToLocal(bone.getWorldPosition(new V()));
    e.pose.show = 1;
    const feet = [];
    for (let tick = 0; tick < 360; tick++) {
      e.aim = tick < 180 ? 0.21 : 0.44;
      poseGiant(e, tick / 45);
      const head = local(m.bones.head);
      for (const [index, { s, hand, fore, shin, foot }] of m.sides.entries()) {
        const fist = local(hand),
          elbow = local(fore),
          knee = local(shin),
          sole = local(foot);
        const facing = hand
          .getWorldQuaternion(new Quaternion())
          .premultiply(m.root.quaternion.clone().invert());
        const knuckles = new V(0, -1, 0).applyQuaternion(facing),
          thumb = new V(0, 0, 1).applyQuaternion(facing);
        feet[index] ??= sole;
        assert.ok(sole.distanceTo(feet[index]) < 1e-6);
        if (start === 1 && s === -1) {
          assert.ok(sole.y > foot.userData.ref.y + 0.04);
        } else {
          assert.ok(Math.abs(sole.y - foot.userData.ref.y) < 1e-6);
        }
        if (start === 0) {
          const hips = local(m.bones.hips);
          assert.ok(sole.x * s > 0.26 && sole.x * s < 0.31 && sole.z * s < -0.1);
          assert.ok(knee.z > sole.z && knee.x * s < sole.x * s);
          assert.ok(Math.abs(fist.y - hips.y) < 0.035 && fist.x * s > 0.24 && fist.x * s < 0.34);
          const bend = (elbow.x - fist.x) * s;
          assert.ok(Math.abs(bend) < 0.021 && elbow.z < fist.z - 0.055);
          assert.ok(knuckles.y < -0.91 && knuckles.x * s < -0.12 && thumb.z > 0.78 && thumb.x * s < -0.23);
        } else {
          const offset = fist.sub(head);
          assert.ok(offset.x * s > 0.14 && offset.x * s < 0.17 && offset.z > 0.1);
          assert.ok(offset.y > 0.028 && offset.y < 0.069);
          assert.ok((elbow.x - head.x) * s > 0.258 && elbow.y < head.y - 0.14);
          assert.ok(sole.z * s > 0.11 && sole.x * s < 0.14);
          assert.ok(s > 0 ? knee.z > 0.2 : knee.x < -0.16);
          assert.ok(knuckles.x * s < -0.48 && knuckles.z > 0.55);
          assert.ok(thumb.x * s < -0.53 && thumb.y < -0.5);
        }
      }
    }
  });
}
for (const start of [0, 1, 2, 4]) {
  const name = roster[start].name;
  test(name + " • first stride unwinds the stance without snapping to the walk cycle", () => {
    for (const forest of [false, true]) {
      const g = new Run({ start, forest, intro: true }),
        e = g.e;
      const sample = track(e.model, e.h);
      let peak = sample(0);
      assert.ok(e.pose.opening);
      for (let i = 1; i <= 137; i++) {
        g.step(dt);
        peak = sample(i);
      }
      assert.ok(!e.pose.opening);
      bounded(name, peak, 0.016, 0.005, 0.058);
    }
  });
}
test("Closed hands • knuckles clear the palm and the thumb wraps across the curled fingers", () => {
  for (const id of ["attack", "female"]) {
    const { profile, sides } = rig(id, 0, true);
    const { hand: h, arm, joints } = profile;
    const D = arm[6],
      wrist = joints[8];
    for (const { s, hand, fingers } of sides) {
      // Sample the palm's profile rings and all five digit paths in the
      // same wrist-local frame. Joint positions alone miss a protruding palm.
      const parts = [];
      fist({
        id,
        s,
        hand,
        fingers,
        h,
        D,
        G: arm[7],
        wrist,
        sweep(n, steps, rows, emit) {
          parts.push([]);
          const rings = rows.length > 2 ? rows : Array.from({ length: steps + 1 }, (_, i) => [i / steps]);
          for (const row of rings)
            for (let j = 0; j < n; j++) {
              const angle = (j * Math.PI * 2) / n;
              emit(row, Math.sin(angle), Math.cos(angle), row[0], angle);
            }
        },
        bodyPoint(x, y, z) {
          parts.at(-1).push(new V((x * s - D) / h, (y - wrist) / h, (z - 3) / h));
        },
      });
      const [palm, ...digits] = parts;
      const thumb = digits.pop();
      const far = (points) => points.reduce((a, b) => (a.y > b.y ? a : b));
      const row = digits.map(far);
      for (const [i, knuckle] of row.entries()) {
        assert.ok(knuckle.y > far(palm).y + 0.21);
        if (i) assert.ok(row[i - 1].z > knuckle.z + 0.4);
        assert.ok(digits[i].at(-1).y < knuckle.y - 0.75);
      }
      const tip = thumb.at(-1);
      assert.ok(tip.x < -0.84 && tip.z < row[1].z && tip.z > row[2].z);
      assert.ok(digits[2].some((point) => point.distanceTo(tip) < 0.15));
    }
  }
});

test("Female • rolled rear foot pivots onto the toe pads without sinking into the street", () => {
  const e = giant(1, 2, -6, 0.3),
    m = e.model;
  const { top, bottom, joints, leg } = m.profile,
    foot = m.sides[0].foot;
  e.pose.show = 1;
  poseGiant(e, 0.4);
  let floor = Infinity;
  bareFoot({
    side: -1,
    bone: foot,
    center: leg[6],
    radius: leg[7],
    ankle: joints[10],
    top,
    bottom,
    sweep(n, steps, rows, emit) {
      if (rows.length !== 2) return;
      // The bottommost point on each toe ring, before surface grain.
      for (let i = 0; i <= steps; i++) emit([], 0, -1, i / steps);
    },
    bodyPoint(x, y, z) {
      const pad = new V(x * m.scale, (bottom - y) * m.scale, z * m.scale).sub(foot.userData.ref);
      floor = Math.min(floor, m.root.worldToLocal(foot.localToWorld(pad)).y);
    },
  });
  assert.ok(Math.abs(floor) < 0.0001, "sole height " + floor);
});

test("Attack and Armored share a standing height in the viewer and in a hunt", () => {
  const attack = giant(0, 0, 0, 0),
    armored = giant(3, 0, 0, 0);
  assert.equal(attack.h, armored.h);
  assert.equal(attack.model.profile.height, armored.model.profile.height);
  assert.equal(attack.model.root.scale.y, armored.model.root.scale.y);
});

// Measure the outer and centre talons, including the offset from the
// new toe joint. The ankle is free to rise while the pads remain flat.
function clawFloor(m, { s, hand, toes }, front) {
  const points = front
    ? [
        [95.7, -110, 133],
        [0, -110, 166],
        [-62, -110, 111],
      ]
    : [
        [66, -23, 122 * 0.892 - 51],
        [0, -23, 147 * 0.892 - 51],
        [-66, -23, 142 * 0.892 - 51],
      ];
  const heights = points.map(
    ([x, y, z]) =>
      new V(s * x, y, z).multiplyScalar(m.scale).applyMatrix4((front ? hand : toes).matrixWorld).y,
  );
  assert.ok(Math.max(...heights) - Math.min(...heights) < 1e-5, "claws rolling off the pad");
  return Math.min(...heights);
}

test("Jaw • four points of support, one folded knee and one flared knee", () => {
  const e = giant(2, 2, -6, 0.3),
    m = e.model;
  e.pose.show = 1;
  const local = (bone) => m.root.worldToLocal(bone.getWorldPosition(new V()));
  const planted = new Map();
  for (let i = 0; i < 240; i++) {
    e.aim = 0.2 + 0.2 * Math.sin(i / 40);
    poseGiant(e, i / 40);
    const hip = local(m.bones.hips),
      head = local(m.bones.head);
    assert.ok(hip.y < 0.38 && head.z > hip.z + 0.34 && head.y < 0.62);
    for (const limb of m.sides) {
      const { s, foot, toes, shin, hand, fore } = limb;
      for (const end of [foot, toes, hand]) {
        const point = local(end);
        if (!planted.has(end)) planted.set(end, point);
        assert.ok(point.distanceTo(planted.get(end)) < 1e-6);
      }
      assert.ok(Math.abs(clawFloor(m, limb, true)) < 1e-6);
      assert.ok(Math.abs(clawFloor(m, limb, false)) < 1e-6);
      const palm = local(hand),
        knee = local(shin),
        ankle = local(foot);
      assert.ok(palm.x * s > 0.29 && palm.z > 0.3 && local(fore).y > palm.y + 0.12);
      assert.ok(knee.z > ankle.z + 0.26 && ankle.y > 100 * m.scale);
      assert.ok(
        s === -1
          ? knee.y < hip.y - 0.08 && knee.x < -0.16 && ankle.x > 0
          : knee.y > hip.y && ankle.x > 0.48 && knee.x > 0.44,
      );
      // The points above are root-local. Compare the foot axis in the same frame.
      const up = new V(0, 1, 0)
        .transformDirection(foot.matrixWorld)
        .applyQuaternion(m.root.quaternion.clone().invert());
      assert.ok(up.angleTo(knee.sub(ankle)) < 0.74, "folded ankle");
    }
  }
});

test("Jaw • opposite paws stay down through the approach", () => {
  const game = new Run({ start: 2, intro: true }),
    m = game.e.model;
  let lifted = 0;
  for (let i = 0; i < 250; i++) {
    game.step(dt);
    if (game.e.pose.opening) continue;
    const [[l, h], [r, k]] = m.sides.map((limb) => [clawFloor(m, limb, false), clawFloor(m, limb, true)]);
    assert.ok(Math.min(l, h, r, k) > -1e-5);
    assert.ok(Math.max(l, k) < 1e-5 || Math.max(h, r) < 1e-5);
    if (Math.max(l, r) > 0.15) lifted++;
  }
  assert.ok(lifted > 60);
});

test("War Hammer • the prop crosses behind the shoulders with the bottom ridge resting on the floor", () => {
  const e = giant(4, 2, -6, 0.3),
    { root, relic, sides, bones } = suit(e.model);
  const positions = relic.children[0].geometry.attributes.position;
  const point = new V(),
    matrix = new Matrix4();
  const local = (bone) => root.worldToLocal(bone.getWorldPosition(new V()));
  const highest = new V(),
    lowest = new V();
  e.pose.show = 1;
  const initial = new V();
  assert.equal(relic.parent, sides[1].hand);
  for (let i = 0; i < 85; i++) {
    poseGiant(e, i / 10);
    root.updateMatrixWorld(true);
    matrix.copy(root.matrixWorld).invert().multiply(relic.matrixWorld);
    highest.y = -Infinity;
    lowest.y = Infinity;
    for (let j = 0; j < positions.count; j++) {
      point.fromBufferAttribute(positions, j).applyMatrix4(matrix);
      if (point.y > highest.y) highest.copy(point);
      if (point.y < lowest.y) lowest.copy(point);
    }
    assert.ok(Math.abs(lowest.y) < 1e-6 && lowest.x > local(sides[1].foot).x + 0.12);
    assert.ok(highest.x < -0.12 && highest.y > 1.82 && highest.z < local(bones.head).z - 0.16);
    if (!i) initial.copy(local(relic));
    assert.ok(local(relic).distanceTo(initial) < 1e-6);
  }
});

test("War Hammer • the prop clears the shoulder and torso from the first step through the cast", () => {
  const g = new Run({ start: 4, intro: true }),
    m = suit(g.e.model);
  const {
    root,
    relic,
    bones: { hips, chest, neck },
    sides,
  } = m;
  const line = new Line3(),
    inverse = new Matrix4(),
    toFigure = new Matrix4();
  const p = new V(),
    closest = new V(),
    joint = new V();
  const local = (bone) => joint.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(inverse);
  const distance = (pt) => line.closestPointToPoint(pt, true, closest).distanceTo(pt);
  const check = (i) => {
    root.updateMatrixWorld(true);
    inverse.copy(root.matrixWorld).invert();
    toFigure.multiplyMatrices(inverse, relic.matrixWorld);
    line.start.set(0, 0, -1.15).applyMatrix4(toFigure);
    line.end.set(0, 0, crestZ).applyMatrix4(toFigure);
    assert.ok(distance(local(sides[1].arm)) > 0.108, "shoulder at " + i);
    assert.ok(distance(local(sides[1].fore)) > 0.07, "elbow at " + i);
    const center = local(chest).clone();
    for (const end of [hips, neck]) {
      const other = local(end);
      for (let j = 0; j <= 10; j++)
        assert.ok(distance(p.lerpVectors(center, other, j / 10)) > 0.15, "trunk at " + i);
    }
  };
  for (let i = 0; i < 600; i++) {
    check(i);
    g.step(dt);
  }
  const cam = new PerspectiveCamera(),
    light = new DirectionalLight();
  for (let i = 0; i < 438; i++) {
    study(m, cam, light, { clock: i * dt, mode: 2, face: 0, pitch: 0.032, yaw: 0.858, zoom: 1 });
    check("cast " + i);
  }
});

test("Knockback • camera clears the eaves in the alley after Armored's rush", () => {
  const g = new Run({ start: 6, night: false });
  const lenses = [16 / 9, 390 / 844].map((aspect) => {
    const camera = new PerspectiveCamera(60, aspect, 0.065, 800);
    return { camera, rig: cameraRig(camera) };
  });
  let falling = 0;
  // This route now takes an extra pass to bring Colossal down.
  while (!g.result && g.total < 75) {
    g.step(1 / 30, huntInput(g, 0, false));
    const observe = g.e.id === "armored" && g.down;
    if (observe) falling++;
    for (const { camera, rig } of lenses) {
      rig.update(g);
      if (!observe) continue;
      const { x, y, z } = camera.position;
      assert.ok(y >= g.district.surface(x, z), camera.aspect + " at " + g.total);
    }
  }
  assert.ok(falling > 5, "route missed the knockback");
});

test("Inspect • returning from Face restores the exact pose even during camera easing", () => {
  const cam = new PerspectiveCamera(),
    light = new DirectionalLight();
  for (const i of [0, 1, 2, 4]) {
    const m = giant(i, 0, 0, 0).model;
    const stage = { clock: 0.6, mode: 0, face: 0, pitch: 0.032, yaw: 0.05, zoom: 1 };
    const points = () =>
      m.sides.flatMap(({ foot, hand, fore }) => [foot, hand, fore].map((b) => b.getWorldPosition(new V())));
    study(m, cam, light, stage);
    const before = points();
    study(m, cam, light, { ...stage, mode: 2, clock: 1.8 });
    study(m, cam, light, { ...stage, mode: 1, face: 1 });
    study(m, cam, light, { ...stage, face: 1e-9 });
    for (const [j, p] of points().entries()) assert.ok(p.distanceTo(before[j]) < 1e-5, m.id + " point " + j);
  }
});

test("Seven Titans • wind-up, contact and interrupted follow-through keep continuous transforms", () => {
  for (const [start, boss] of roster.entries())
    for (const hit of [false, true]) {
      bounded(boss.name + (hit ? " interrupted" : ""), attackStudy(start, hit), 0.055, 0.052, 0.46);
    }
});
test("Scout • steering, dive, release and four aerial moves keep continuous transforms", () => {
  for (const move of ["steer", "dive", "release", "0", "1", "2", "3"]) {
    const aerial = !Number.isNaN(+move);
    bounded(move, scoutStudy(move), aerial ? 0.09 : 0.075, 0.08, aerial ? 0.17 : 0.48);
  }
});
test("Nape guard • wrist approach and counter on both orbit directions", () => {
  for (const [start, boss] of roster.entries())
    for (const x of [-1, 0, 1]) {
      const g = new Run({ start, intro: true }),
        { p, e } = g;
      const sample = track(e.model, e.h);
      let peak,
        covered = false;
      for (let i = 0; i < 925; i++) {
        g.step(dt, { x, hook: true, strike: !g.hits && p.ready && p.contact > 0.1 });
        if (!g.hits) continue;
        peak = sample(i);
        covered ||= e.covered;
        if (!e.guard) break;
      }
      assert.ok(covered && !e.guard, boss.name + " on " + x + " did not complete a guard");
      bounded(boss.name + " guard " + x, peak, 0.065, 0.05, 0.3);
    }
});
