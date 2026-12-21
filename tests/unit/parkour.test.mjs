import test from "node:test";
import assert from "node:assert/strict";
import { PerspectiveCamera } from "three";
import { Run } from "../../src/simulation.mjs";
import { cameraRig } from "../../src/render/camera.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { scoutPose } from "../../src/animation/scout-pose.mjs";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { propPoint } from "../../src/animation/articulation.mjs";
import { V, pi } from "../../src/shared.mjs";

// Use the public hunt controls. All times below are simulation ticks.
function fly(end, keys, sample, hz = 120, start = 0) {
  const g = Run.play({ intro: true, start });
  for (let i = 0; i < end; i += 120 / hz) {
    g.step(1 / hz, keys(i));
    sample(g.p, g.p.flightState, i, g);
  }
  return g;
}

function line(left, right, edge) {
  return { left, right, sideStart: edge ? (left && !right ? 1 : 2) : 0 };
}

test("Catching the opposite hip carries one turn through release, overlapping both hooks stays upright", () => {
  for (const side of [-1, 1]) {
    let turn,
      casts = 0;
    const g = fly(
      224,
      (i) => {
        const first = i >= 32 && i < 92,
          second = i >= 104 && i < 204;
        return line(side === 1 ? first : second, side === 1 ? second : first, i === 32 || i === 104);
      },
      (p, f, i) => {
        if (i === 104) assert.ok(p.vel.length() > 30 && p.cable === "roof");
        if (f.cork && turn !== f.cork) {
          casts++;
          turn = f.cork;
          assert.ok(turn.transfer && !turn.crest);
          assert.equal(turn.side, side);
          assert.ok(p.roof[side > 0 ? 1 : 0]?.line.load > 0);
        }
      },
    );
    assert.equal(casts, 1);
    assert.ok(!turn.stop && !g.p.flightState.cork && !g.p.flightState.turns);
    assert.equal(g.score, 0);
  }
  let pair = false;
  fly(
    210,
    (i) => line(i >= 32 && i < 110, i >= 92 && i < 176, i === 32 || i === 92),
    (p, f) => {
      if (p.roof[0] && p.roof[1]) pair = true;
      assert.ok(!f.cork);
    },
  );
  assert.ok(pair);
});

test("A rising release needs headroom and yields immediately to the next line", () => {
  for (const hz of [30, 60, 120]) {
    for (const open of [false, true]) {
      let flip,
        caught = false;
      fly(
        212,
        (i) => ({
          z: 1,
          ...line(
            open && i >= 32 && i < 80,
            open ? i >= 156 : i >= 32 && i < 80,
            i === 32 || (open && i === 156),
          ),
        }),
        (p, f, i) => {
          if (f.cork) flip = f.cork;
          if (open && i === 156) caught = !!p.roof[1] && f.cork?.stop != null;
        },
        hz,
      );
      assert.equal(!!flip, open);
      if (open) assert.ok(caught && flip.crest);
    }
  }
});

test("A side dodge can catch a hook on the way out without starting a second spin", () => {
  for (const side of [-1, 1]) {
    let caught = false,
      far = 0;
    fly(
      204,
      (i) => ({
        jump: i === 4,
        rise: i >= 4 && i < 76,
        z: +(i < 88),
        x: i < 90 ? 0 : i < 122 ? side : i < 178 ? -side : 0,
        dash: i === 92,
        ...line(side === 1 && i >= 122, side === -1 && i >= 122, i === 122),
      }),
      (p, f, i) => {
        if (i === 122) {
          assert.ok(p.cable === "roof");
          caught = f.catchRoll?.side === side;
        }
        far = Math.max(far, Math.abs(f.rollAngle));
        assert.ok(!f.cork);
        if (i >= 192) assert.ok(!f.catchRoll && !f.rollAngle);
      },
    );
    assert.ok(caught && far > pi);
  }
});

test("Running along a wall loads real footholds, leaves the lens level and releases into a kick or hook", () => {
  for (const exit of ["kick", "line", "coast"]) {
    const cam = new PerspectiveCamera(60, 16 / 9, 0.065, 800),
      lens = cameraRig(cam);
    let prev,
      run,
      steps = new Set(),
      left = false;
    fly(
      320,
      (i) => ({
        z: 1,
        jump: i === 4 || (exit === "kick" && i === 250),
        ...line(
          exit === "line" && i >= 252,
          i >= 130 && i < 238,
          i === 130 || (exit === "line" && i === 252),
        ),
      }),
      (p, f, i, g) => {
        lens.update(g);
        const offset = cam.position.clone().sub(p.pos);
        if (i > 155 && i < 280) assert.ok(offset.distanceTo(prev) < 0.32, exit + " camera jumped at " + i);
        prev = offset;
        const wall = f.wall;
        if (wall && wall.end == null) {
          assert.ok(!left && !p.cable && !p.ground);
          run = wall;
          const gap = p.pos.dot(wall.n) - wall.plane;
          assert.ok(gap >= 0.26 && gap <= 0.63);
          assert.ok(Math.abs(wall.plant.dot(wall.n) - wall.plane) < 1e-6);
          if (wall.index >= 0) steps.add(wall.index);
        } else if (run) left = true;
        if (exit === "kick" && i === 250) assert.ok(left && p.kick && p.vel.dot(run.n) > 8 && p.vel.y > 8);
        if (exit === "line" && i === 252) assert.ok(left && p.roof[0]);
        if (exit === "coast" && i === 282) assert.ok(left && p.vel.y < 0);
      },
    );
    assert.ok(steps.size >= 2 && steps.size <= 3);
  }
});

test("A boot can vault a narrow roof under forward input, spending speed and leaving gas alone", () => {
  for (const forward of [false, true]) {
    let prior,
      gas,
      lifts = 0;
    fly(
      225,
      (i) => ({ z: +(forward || i < 170), ...line(i >= 52 && i < 138, false, i === 52) }),
      (p, f) => {
        if (f.vault?.age === 0) {
          lifts++;
          assert.ok(f.vault.foot.equals(p.pos) && p.pos.y === p.floor && !p.ground);
          assert.ok(f.vault.weight > 0.6 && p.vel.y > 4 && p.vel.length() < prior);
          assert.equal(p.gas, gas);
        }
        prior = p.vel.length();
        gas = p.gas;
      },
    );
    assert.equal(lifts, +forward);
  }
});

test("A shallow fast street pass carries into a slide unless forward was released", () => {
  for (const hz of [30, 60, 120])
    for (const forward of [true, false]) {
      let skim = false,
        slide = false;
      fly(
        258,
        (i) => ({ x: -1, z: +(forward || i < 220), ...line(false, i >= 132 && i < 192, i === 132) }),
        (p, f) => {
          if (f.travel?.skirt.value.x > 0.35) skim = true;
          if (p.skate) {
            assert.ok(p.ground);
            slide = true;
          }
        },
        hz,
      );
      assert.ok(skim);
      assert.equal(slide, forward);
    }
});

test("Approaching a wall on a sloping roof leads the blade around without a wrist snap", () => {
  const m = rig("rider");
  m.root.add(m.bones.hips);
  m.root.scale.setScalar(m.profile.height / 1.8);
  const old = new Map();
  let slide = false;
  fly(
    260,
    (i) => ({ z: 1, ...line(false, i >= 32 && i < 78, i === 32) }),
    (p, f, i, g) => {
      if (i < 220) return;
      if (p.skate && f.facade?.approach) slide = true;
      m.root.position.copy(p.pos);
      m.root.rotation.set(0, pi - p.yaw, 0);
      scoutPose(m, g.time, pilotMotion(p));
      for (const b of m.sides) {
        const tip = propPoint(b, new V()).sub(p.pos),
          prev = old.get(b);
        const step = prev && tip.clone().sub(prev.tip);
        if (prev?.step) assert.ok(step.distanceTo(prev.step) < 0.2, "blade changed direction at " + i);
        old.set(b, { tip, step });
      }
    },
  );
  assert.ok(slide);
});

test("The first nape hit hands its recovery to a roof hook or dive without a second strike", () => {
  for (const dive of [false, true]) {
    let hits = 0,
      braced = false,
      redirected = false;
    const g = fly(
      548,
      (i) => ({
        strike: i === 84,
        dive: dive && i >= 448 && i < 496,
        ...line(!dive && i >= 448 && i < 520, false, !dive && i === 448),
      }),
      (p, f, i, game) => {
        hits += game.take().filter((event) => event.type === "hit").length;
        if (i === 448) {
          assert.equal(hits, 1);
          assert.ok(dive ? p.plunge : p.roof[0]);
          redirected = f.action?.redirect === f.action?.age;
        }
        if (dive && i >= 496 && !p.ground && f.preparation > 0.65) braced = true;
      },
      120,
      1,
    );
    assert.ok(redirected);
    assert.equal(hits, 1);
    if (dive) assert.ok(braced && g.p.ground);
  }
});
