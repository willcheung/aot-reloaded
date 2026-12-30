import { test } from "node:test";
import assert from "node:assert/strict";
import { Line3, Quaternion } from "three";
import { Run } from "../../src/simulation.mjs";
import { moves } from "../../src/game/skills.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { V, pi, tau } from "../../src/shared.mjs";
import { replayScoutInput, shoulderApproach } from "../helpers/scout-input.mjs";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { scoutStudy } from "../../src/animation/scout-study.mjs";
import { scoutPose } from "../../src/animation/motion.mjs";
import { suit } from "../../src/characters/costume.js";
import { vault, cyclone } from "../../src/animation/choreography.mjs";
import { massCenter, propPoint } from "../../src/animation/articulation.mjs";
import { roster } from "../../src/characters/blueprints.mjs";

const dt = 1 / 120;
const world = (bone) => bone.getWorldPosition(new V());
const relative = (m, bone) => world(bone).sub(m.root.position);
function rider(full = false) {
  const m = rig("rider");
  m.root.add(m.bones.hips);
  m.root.scale.setScalar(m.profile.height / 1.8);
  if (full) suit(m);
  return m;
}
function draw(m, { p, time }) {
  m.root.rotation.set(0, pi - p.yaw, 0);
  m.root.position.copy(p.pos);
  scoutPose(m, time, pilotMotion(p));
  m.root.updateMatrixWorld(true);
}
test("Elderwood release lifts one hand to head height and unfolds the tucked leg", () => {
  const { game: g, step } = shoulderApproach(true);
  const m = rider();
  for (let i = 0; i <= 620; i++) {
    step(i);
    if (i !== 590 && i !== 620) continue;
    draw(m, g);
    const [reach, tuck] = m.sides;
    if (i === 590) {
      assert.ok(world(reach.hand).y > world(m.bones.head).y - 0.09);
      assert.ok(world(reach.hand).y - world(tuck.hand).y > 0.35);
      assert.ok(tuck.shin.rotation.x > 1.1);
    } else assert.ok(tuck.shin.rotation.x < 0.6);
  }
});

// Remove controller translation only. Sample the whole skeleton in world
// axes so a sudden change in facing cannot hide behind the root transform.
function continuity(m, limits) {
  const previous = new Map();
  const peak = {};
  return () => {
    for (const bone of [m.bones.head, ...m.sides.flatMap((s) => [s.hand, s.foot, s.tip].filter(Boolean))]) {
      const key = bone.name.replace(/-?1$/, "") || "tip";
      const now = relative(m, bone);
      const last = previous.get(bone);
      if (last) {
        const d = last.distanceTo(now);
        peak[key] = Math.max(d, peak[key] ?? 0);
        assert.ok(d < limits[key], key + " moved " + d + " m in a single tick");
      }
      previous.set(bone, now);
    }
    return peak;
  };
}
test("A hooked scout hangs upright, leans into forward drive and can swing both boots through", () => {
  const sample = (forward, brake) => {
    const g = Run.play({ intro: true });
    const m = rider();
    const measure = continuity(m, { hand: 0.19, foot: 0.21, head: 0.11 });
    const point = (bone) => m.root.worldToLocal(world(bone)).sub(m.root.worldToLocal(world(m.bones.hips)));
    let lean, speed;
    for (let i = 0; i <= 112; i++) {
      g.step(dt, {
        hook: i >= 32,
        z: forward && i >= 32 ? 1 : 0,
        dash: brake && i === 76,
        dashHeld: brake && i >= 76,
      });
      draw(m, g);
      if (i >= 62) measure();
      if (i === 76) {
        const head = point(m.bones.head);
        lean = Math.atan2(head.z, head.y);
        speed = g.p.vel.length();
      }
    }
    assert.equal(g.p.cable, "titan");
    return { lean, speed, feet: m.sides.map((s) => point(s.foot).z), exit: g.p.vel.length() };
  };
  const swing = sample(false, false);
  const drive = sample(true, false);
  assert.ok(swing.lean > 0 && swing.lean < 0.45);
  assert.ok(drive.lean > swing.lean + 0.3 && drive.speed > swing.speed);
  for (const forward of [false, true]) {
    const approach = forward ? drive : swing;
    const slide = sample(forward, true);
    assert.ok(approach.feet.every((z) => z < 0));
    assert.ok(slide.feet.every((z) => z > 0.25));
    assert.ok(Math.abs(slide.feet[1] - slide.feet[0]) > 0.08);
    assert.ok(slide.exit < approach.exit);
  }
});

test("Vault folds into a single turn and Cyclone varies the rate through two turns", () => {
  for (const [spin, turns] of [
    [vault, 1],
    [cyclone, 2],
  ]) {
    const delta = Array.from({ length: 100 }, (_, i) => spin.phase((i + 1) / 100) - spin.phase(i / 100));
    assert.ok(delta.every((v) => v >= 0));
    assert.ok(Math.abs(spin.phase(1) - turns * tau) < 1e-8);
    const rate = (a, b) => (spin.phase(b) - spin.phase(a)) / (b - a);
    assert.ok(rate(0.33, 0.48) > rate(0.05, 0.17) * 1.4);
    assert.ok(rate(0.28, 0.43) > rate(0.78, 0.95) * 1.5);
    assert.ok(Math.max(...delta) < 0.27);
  }
});

test("the moving rig turns around its centre of mass, with a leading knee and a trailing boot", () => {
  const m = rider();
  for (const demo of [0, 2]) {
    const stage = { demo };
    let samples = 0,
      inverted = false,
      spread = 0;
    for (let j = 0; j < 194; j++) {
      stage.clock = j * dt;
      const g = scoutStudy(stage),
        a = g.p.pass;
      if (!a?.move || a.age < 0.18 || a.age > a.duration - 0.19) continue;
      draw(m, g);
      const center = m.root.worldToLocal(massCenter(m, new V()));
      assert.ok(center.distanceTo(new V(0, 0.946, 0.023)) < 0.003);
      const { head, hips } = m.bones;
      inverted ||= world(head).y < world(hips).y - 0.15;
      spread = Math.max(spread, world(m.sides[0].foot).distanceTo(world(m.sides[1].foot)));
      samples++;
    }
    assert.ok(samples > 44 && inverted && spread > 0.65, "inversion and opening in demo " + demo);
  }
});

test("all three studies retain the original hit frames and blend through every release", () => {
  const m = rider(true);
  for (const [demo, expected] of [
    [0, [198]],
    [1, [136, 206]],
    [2, [158]],
  ]) {
    const stage = { demo },
      hits = [],
      prev = new Map();
    const sample = continuity(m, { hand: 0.19, foot: 0.21, head: 0.105, tip: 0.5 });
    let releases = 0;
    const grip = m.sides.map(() => new Quaternion());
    let last = null;
    for (let j = 0; j <= 360; j++) {
      stage.clock = j * dt;
      const g = scoutStudy(stage);
      draw(m, g);
      sample();
      const { p } = g;
      if (last && !p.pass) releases++;
      for (const [i, s] of m.sides.entries()) {
        if (!j) grip[i].copy(s.blade.quaternion);
        assert.ok(grip[i].angleTo(s.blade.quaternion) < 1e-6);
        assert.ok(propPoint(s, new V()).distanceTo(world(s.tip)) < 1e-6);
        const point = relative(m, s.hand);
        if (last && !p.pass) assert.ok(point.distanceTo(prev.get(i)) < 0.14);
        prev.set(i, point);
      }
      last = p.pass;
      if (g.take().some((ev) => ev.type === "hit" || ev.type === "break")) hits.push(j);
    }
    assert.deepEqual(hits, expected);
    assert.equal(releases, demo === 0 ? 2 : 1);
  }
});

test("the gear stays clear of the skull, torso, knees and boots throughout the three studies", () => {
  const m = rider(true);
  for (const demo of [0, 1, 2]) {
    const stage = { demo };
    for (let j = 0; j < 360; j++) {
      stage.clock = j * dt;
      draw(m, scoutStudy(stage));
      const { head, neck, chest, spine, hips } = m.bones;
      const samples = [
        [world(head), 0.12],
        [world(neck), 0.097],
        [world(chest), 0.16],
        [world(spine), 0.119],
        [world(hips), 0.177],
      ];
      for (const s of m.sides) {
        const knee = world(s.shin),
          boot = world(s.foot);
        samples.push(
          [knee, 0.077],
          [boot, 0.067],
          [knee.clone().lerp(boot, 0.5), 0.071],
          [knee.clone().lerp(world(s.thigh), 0.5), 0.1],
        );
      }
      for (const s of m.sides) {
        const line = new Line3(world(s.blade), world(s.tip)),
          hand = world(s.hand);
        line.start.lerp(line.end, 0.125);
        for (const [centre, r] of samples) {
          assert.ok(line.closestPointToPoint(centre, true, new V()).distanceTo(centre) > r + 0.021);
          assert.ok(hand.distanceTo(centre) > r + 0.046);
        }
      }
    }
  }
});

test("repeated grounded attacks change sides without swapping the feet or striking the roof", () => {
  const m = rider(true),
    g = new Run(),
    seen = [];
  const sample = continuity(m, { hand: 0.17, foot: 0.078, head: 0.052, tip: 0.5 });
  let old;
  const lifted = [false, false];
  for (let j = 0; j < 202; j++) {
    g.step(dt, { strike: j % 10 === 3 });
    draw(m, g);
    sample();
    const { p } = g,
      action = p.flightState.action;
    if (action && old !== action) seen.push(action.dir);
    old = action;
    assert.ok(p.ground);
    let support = Infinity;
    for (const [i, s] of m.sides.entries()) {
      const y = world(s.foot).y - p.floor;
      assert.ok(y > 0.08 && y < 0.19);
      support = Math.min(y, support);
      lifted[i] ||= y > 0.16;
      assert.ok(world(s.tip).y - p.floor > 0.043);
    }
    assert.ok(support < 0.151);
  }
  assert.deepEqual(seen, [1, -1, 1, -1, 1]);
  assert.ok(lifted.every(Boolean));
});

test("a sprinting strike can flow into a landing and a running dash can leave it", () => {
  const m = rider();
  for (const dash of [false, true]) {
    const g = new Run({ start: dash ? 1 : 0 });
    const sample = continuity(m, { hand: 0.22, foot: 0.2, head: 0.12 });
    let landed = false;
    for (let j = 0; j < (dash ? 320 : 195); j++) {
      const input = dash
        ? { strike: j % 47 === 1, z: j % 160 < 75 ? 1 : -1, x: j % 90 < 45 ? -0.5 : 1, dash: j % 100 === 60 }
        : { strike: j % 47 === 0, z: 1 };
      g.step(dt, input);
      draw(m, g);
      sample();
      landed ||= !!g.p.land && !!g.p.flightState.action;
    }
    assert.ok(landed);
  }
});

test("Vault ignores locked powers and flows into a regular nape cut without resetting the pose", () => {
  const m = rider(true);
  for (const next of [2, 3, 4]) {
    const g = new Run({ start: 1, scout: "Armin" });
    const sample = continuity(m, { hand: 0.18, foot: 0.19, head: 0.102, tip: 0.51 });
    const sequence = new Set();
    let hits = 0;
    for (let j = 0; j < 410; j++) {
      g.step(dt, { skill: j === 0 ? 1 : j === 136 ? next : 0, strike: g.p.ready && !hits });
      assert.equal(g.p.bufferMove, 0);
      draw(m, g);
      sample();
      if (g.p.pass) sequence.add(g.p.pass.move ?? "strike");
      if (g.take().some((k) => ["hit", "break"].includes(k.type))) hits++;
    }
    assert.deepEqual([...sequence], ["vault", "strike"]);
    assert.equal(hits, 1);
  }
});

test("both flanks align the moving prop with the existing hit marker on all seven bosses", () => {
  const m = rider(true);
  let count = 0,
    maxGap = 0;
  for (const skill of [0, 1, 2, 3, 4])
    for (const [start, entry] of roster.entries())
      for (const dir of [-1, 1]) {
        const g = new Run({ start, scout: moves[skill - 1]?.owner }),
          { p } = g;
        p.side = dir;
        let hits = 0,
          triggered = false;
        for (let j = 0; j < 490; j++) {
          const strike = skill <= 1 && p.ready && p.contact > 0.08 && !triggered;
          g.step(dt, { strike, hook: !skill && !triggered, skill: j === 0 ? skill : 0 });
          triggered ||= strike;
          if (g.down || g.result) break;
          if (!g.take().some((k) => k.type === "hit" || k.type === "break")) continue;
          draw(m, g);
          const a = p.flightState.action;
          const lead = a.dir * (a.double && a.age > a.duration * 0.5 ? -1 : 1);
          const s = m.sides.find((s) => s.s === lead);
          const path = new Line3(world(s.blade), world(s.tip));
          const gap = path.closestPointToPoint(g.e.nape, true, new V()).distanceTo(g.e.nape);
          assert.ok(gap < 0.28, entry.id + " skill " + skill + " gap " + gap);
          maxGap = Math.max(maxGap, gap);
          hits++;
          count++;
          if (!a.double || hits === 2) break;
        }
        assert.ok(hits > 0, entry.id + " skill " + skill + " flank " + dir);
      }
  assert.equal(count, roster.length * 2 * 6); // Crosscut lands both passes on every boss.
  assert.ok(maxGap > 0);
});

test("Crosscut follows a retreating neck during the Colossal steam intake on both sides at night", () => {
  const m = rider(true);
  for (const x of [-1, 1])
    for (const hz of [30, 45, 60, 90, 100, 120]) {
      const g = new Run({ start: roster.findIndex((t) => t.id === "colossal"), night: true, scout: "Levi" }),
        { p, e } = g;
      const events = [];
      let paid = 0;
      for (let i = 0; i < 4 * hz; i++) {
        g.step(1 / hz, { skill: i === 0 ? 2 : 0, x });
        const cues = g.take();
        if (cues.some((c) => c.type === "skill")) {
          paid++;
          assert.equal(p.pass.move, "crosscut");
          assert.ok(e.wind > 0 && !e.resolved, "late entry");
          assert.ok(p.dist < 4.65 + e.h * 0.033 && Math.abs(p.angle) > 2.07, "out of range");
        }
        if (!cues.some((c) => c.type === "hit")) continue;
        draw(m, g);
        const a = p.flightState.action;
        const side = m.sides.find((s) => s.s === (events.length ? -a.dir : a.dir));
        const edge = new Line3(world(side.blade), world(side.tip));
        const gap = edge.closestPointToPoint(e.nape, true, new V()).distanceTo(e.nape);
        events.push(gap);
      }
      assert.equal(paid, 1);
      assert.equal(events.length, 2);
      assert.ok(
        events.every((d) => d < 0.18),
        x + " at " + hz + " Hz, blade distance " + events,
      );
    }
});

test("the scarf follows the air through inversions and resets on replay", () => {
  const m = rider(true);
  for (const demo of [0, 1, 2]) {
    let stage = { demo },
      last = null,
      travel = 0,
      n = 0;
    for (let j = 0; j < 360; j++) {
      stage.clock = j * dt;
      const g = scoutStudy(stage);
      draw(m, g);
      if (!m.silk || m.silk.weight < 0.28 || g.p.flightState.wind[1].length() < 3) {
        last = null;
        continue;
      }
      const { paths, bounds } = m.silk;
      for (const path of paths) {
        for (const knot of path.slice(2)) {
          assert.ok(Math.abs(knot.edge.length() - 1) < 1e-5);
          for (const b of bounds) assert.ok(knot.p.distanceTo(b.center) > b.r);
        }
      }
      const tail = m.bones.neck.localToWorld(paths[0].at(-1).p.clone()).sub(world(m.bones.neck));
      travel -= tail.dot(g.p.flightState.wind[1].clone().normalize());
      if (last) assert.ok(last.distanceTo(tail) < 0.32);
      last = tail;
      n++;
    }
    assert.ok(n > 175 && travel / n > 0.86);
    // Clock and controls are identical even if rendering skipped over
    // poses. Seek back through a turn, then compare to a fresh replay.
    const capture = () => {
      stage.clock = 1.13;
      draw(m, scoutStudy(stage));
      return [
        ...m.list.map((b) => world(b)),
        ...m.silk.paths.flatMap((path) => path.map((q) => q.p.clone())),
      ];
    };
    const expected = capture();
    for (const fps of [30, 60, 144]) {
      stage = { demo };
      for (let f = 0; f / fps < 1.13; f++) {
        stage.clock = f / fps;
        draw(m, scoutStudy(stage));
      }
      capture().forEach((point, i) => assert.ok(point.distanceTo(expected[i]) < 1e-6));
    }
  }
});

test("regression sequences for switching cables, catching a fall and brushing a roof during a roll", () => {
  const m = rider();
  // Seeds found in the mixed-input sweep. Each goes through public Run
  // inputs including controls issued between an approach and its recovery.
  // 33 and 204 strike through opposite sides of a dodge. The powered
  // cases dive just after a clean pass or across a steep roof edge.
  // 695 re-jumps on a ridge, 720 crosses an eave in Cyclone, 757
  // boosts through the first step, and 816 hits a wall. 519 and 860
  // start a free cut at the bottom of a powered dive, in opposite turns.
  // 332 brakes into a skid under residual thrust and a sharp turn.
  // 86, 111 and 543 hook in the final degrees of a barrel roll.
  const runs = [
    [
      false,
      [
        6, 33, 35, 45, 51, 86, 88, 111, 133, 139, 186, 204, 227, 273, 282, 285, 388, 490, 524, 543, 618, 757,
        881,
      ],
    ],
    [
      true,
      [
        8, 37, 51, 128, 165, 179, 194, 201, 249, 272, 332, 379, 444, 457, 519, 542, 552, 616, 624, 695, 720,
        816, 857, 860,
      ],
    ],
  ];
  for (const [powered, seeds] of runs)
    for (const seed of seeds) {
      const sample = continuity(m, { hand: 0.32, foot: 0.32, head: 0.14 });
      // Keep the Cyclone entries and the Vault in these recorded input sequences.
      const scout = [285, 490, 720].includes(seed) ? "Hange" : seed === 201 ? "Armin" : "Mikasa";
      replayScoutInput(
        seed,
        powered,
        665,
        (g) => {
          draw(m, g);
          sample();
        },
        scout,
      );
    }
});

test("Cyclone folds both boots to the ribs before the long second revolution", () => {
  const m = rider(),
    stage = { demo: 2 };
  let closed = 0,
    opened = 0;
  for (let i = 0; i < 140; i++) {
    stage.clock = i * dt;
    const g = scoutStudy(stage),
      t = g.p.pass?.progress;
    if (!(t > 0.18 && t < 0.68)) continue;
    draw(m, g);
    const feet = m.sides.map((b) => world(b.foot));
    const span = feet[0].distanceTo(feet[1]);
    if (t < 0.4 && span < 0.43 && feet.every((foot) => foot.distanceTo(world(m.bones.head)) < 0.99)) closed++;
    if (t > 0.41 && span > 0.88) opened++;
  }
  assert.ok(closed >= 6 && opened >= 6, [closed, opened].join("/"));
});
