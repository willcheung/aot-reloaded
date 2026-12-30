import { test } from "node:test";
import assert from "node:assert/strict";
import { Line3, PerspectiveCamera } from "three";
import { Run } from "../../src/simulation.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { scoutPose } from "../../src/animation/scout-pose.mjs";
import { cameraRig } from "../../src/render/camera.mjs";
import { sightline } from "../../src/ui/sightline.mjs";
import { guidedPoint } from "../../src/game/zones.mjs";
import { clearShot } from "../../src/world/anchors.mjs";
import { inSwipeLane } from "../../src/game/swipe.mjs";
import { V } from "../../src/shared.mjs";

function launch(start, aspect = 16 / 9) {
  const g = new Run({ start, mode: "hunt", intro: true });
  g.toggleLook();
  const cam = new PerspectiveCamera(60, aspect, 0.065, 800);
  const lens = cameraRig(cam);
  const render = () => {
    lens.update(g);
    sightline(g, cam);
  };
  render();
  return { g, cam, render };
}

test("A launch view frames the high throw, steam and Jaw's low approach over the terrace", () => {
  for (const aspect of [16 / 9, 390 / 844])
    for (const id of [2, 5, 6]) {
      const { g, cam, render } = launch(id, aspect);
      assert.equal(g.p.preview?.titan, g.e);
      for (let i = 0; i < 360 && !g.e.smash; i++) {
        g.step(1 / 60);
        render();
        const at = g.e.face.clone().project(cam);
        assert.ok(
          Math.abs(at.y) < 0.86 && Math.abs(at.x) < 0.93 && at.z < 1,
          g.e.id + " " + g.time + " " + at.toArray(),
        );
        assert.ok(clearShot(g.district, cam.position, g.e.face), "roof hides " + g.e.id + " at " + g.time);
      }
    }
});

test("Taking over the launch shot gives the mouse permanent control of its pitch", () => {
  const { g, render } = launch(2);
  for (let i = 0; i < 180; i++) {
    g.step(1 / 60);
    render();
  }
  const from = g.p.pitch;
  g.step(1 / 60, { dy: 0.32 });
  render();
  assert.equal(g.p.perch, false);
  assert.ok(Math.abs(g.p.pitch - from - 0.32) < 1e-5);
  const aimed = g.p.pitch;
  for (let i = 0; i < 88; i++) {
    g.step(1 / 60);
    render();
    assert.equal(g.p.pitch, aimed);
  }
});

test("Full-body boot and hand clearance through both leg strikes at desktop scale", () => {
  const { g, cam, render } = launch(0);
  const { p } = g,
    hero = rig("rider");
  hero.root.add(hero.bones.hips);
  const at = new V();
  let now = 1000,
    read = 0;
  const heights = [];
  for (let i = 0; i < 187; i++) {
    const last = now;
    now += 1000 / 60;
    g.step((now - last) / 1000, { part: +(i === 2), hook: i >= 3, strike: i === 72 || i === 165 });
    render();
    if (!p.pass && !p.ready) continue;
    hero.root.position.copy(p.pos);
    hero.root.rotation.set(0, Math.PI - p.yaw, 0);
    scoutPose(hero, g.time, pilotMotion(p));
    hero.root.updateMatrixWorld(true);
    let high = -Infinity,
      low = Infinity;
    for (const joint of hero.list) {
      at.setFromMatrixPosition(joint.matrixWorld).project(cam);
      assert.ok(
        at.z < 1 && Math.abs(at.x) < 0.97 && Math.abs(at.y) < 0.97,
        joint.name + " " + i + " " + at.toArray(),
      );
      high = Math.max(high, at.y);
      low = Math.min(low, at.y);
    }
    heights.push((high - low) * 540);
    read++;
  }
  assert.ok(read >= 36 && g.partHits === 2);
  // Measure posed joints on a 1080-high frame, not the model's bind height.
  assert.ok(heights.sort((a, b) => a - b)[Math.floor(read / 2)] > 195);
});

test("A committed street swipe misses a departed target in its nominal radius", () => {
  const g = new Run({ mode: "swarm", night: true });
  const e = g.swarm.units[1];
  e.yaw = 0;
  e.pos.set(0, 0, 0);
  e.target.set(6, 11, 5);
  g.p.pos.set(-6, 10, 5);
  assert.ok(!inSwipeLane(e, g.p));
  g.p.pos.copy(e.target);
  assert.ok(inSwipeLane(e, g.p));
  g.p.pos.x -= e.model.root.scale.y * 0.35;
  g.p.pos.y -= e.model.root.scale.y * 0.14;
  assert.ok(inSwipeLane(e, g.p));
});

test("Crosscut clears a bent hammer shoulder and can transfer through an already committed swipe", () => {
  for (const [mode, start, x] of [
    ["hunt", 4, -1],
    ["hunt", 4, 1],
    ["swarm", 0, 1],
  ]) {
    const g = new Run({ mode, start, night: true, scout: "Levi" });
    for (let tick = 0; tick < 700 && g.hits < 2; tick++) {
      g.step(1 / 120, { skill: tick === 0 ? 2 : 0, x });
      assert.ok(!g.take().some((k) => k.type === "missedMove"));
    }
    assert.equal(g.hits, 2, mode + " " + x);
    assert.equal(g.p.health, 100);
    assert.ok(g.p.gas < 100);
  }
});

function playInjury({ zone = 5, aspect = 16 / 9, manual = -1, steer = -1, assist = true } = {}) {
  const { g, cam, render } = launch(0, aspect);
  const { p, e } = g;
  p.hookAssist = assist;
  const strike = zone === 5 ? 85 : 76;
  let now = 1000;
  const frames = [],
    last = cam.quaternion.clone();
  for (let i = 0; i <= 196; i++) {
    const before = now;
    now += 1000 / 60;
    g.step((now - before) / 1000, {
      part: +(2 <= i && i < zone + 2),
      hook: i >= 2 + zone && i < strike + 25,
      strike: i === strike,
      dx: i === manual ? 0.31 : 0,
      x: i === steer ? 1 : 0,
    });
    render();
    const rider = p.pos
      .clone()
      .add(new V(0, 1, 0))
      .project(cam);
    const face = e.face.clone().project(cam);
    const rate = cam.quaternion.angleTo(last) * 60;
    last.copy(cam.quaternion);
    frames.push({ rider, face, rate, guided: p.guided, reaction: !!p.cutLook, bearing: p.view });
  }
  return { g, frames };
}

test("A guided face or arm pass reveals the recoil while keeping the scout clear of the hand", () => {
  for (const zone of [3, 5])
    for (const aspect of [16 / 9, 960 / 1080, 390 / 844]) {
      const { g, frames } = playInjury({ zone, aspect });
      assert.equal(g.partHits, 1);
      const hold = frames.slice(116, 141);
      let separation = 0;
      for (const { face, rider, guided, reaction } of hold) {
        assert.ok(guided && reaction);
        for (const pt of [face, rider]) assert.ok(pt.z < 1 && Math.abs(pt.x) < 0.83 && Math.abs(pt.y) < 0.83);
        separation += Math.abs(face.x - rider.x);
      }
      assert.ok(separation / hold.length > 0.18);
      assert.ok(!frames.at(-1).reaction);
      if (zone === 3)
        assert.ok(
          frames.slice(171).every((f) => f.rate < 7.5),
          "empty street retracted the camera on landing",
        );
    }
});

test("Look, movement and Manual camera assist take precedence over the exit shot", () => {
  const manual = playInjury({ manual: 124 }).frames;
  assert.ok(manual[123].reaction);
  assert.ok(Math.abs(manual[124].bearing - manual[123].bearing - 0.31) < 1e-5);
  for (const f of manual.slice(124)) {
    assert.equal(f.guided, false);
    assert.equal(f.reaction, false);
    assert.equal(f.bearing, manual[124].bearing);
  }
  assert.equal(playInjury({ steer: 125 }).frames[125].reaction, false);
  assert.ok(playInjury({ assist: false }).frames.every((f) => !f.reaction));
});

test("Reeling back into an armored forearm carries the current framing across the new hook", () => {
  for (const aspect of [16 / 9, 960 / 1080, 390 / 844]) {
    const { g, cam, render } = launch(3, aspect);
    const { p } = g;
    let catches = 0;
    const eye = new V(),
      projected = new V(),
      pilot = new V();
    for (let i = 0; i < 344; i++) {
      const returning = p.cutLook?.open > 0.7;
      eye.copy(cam.position);
      projected
        .copy(p.pos)
        .add(new V(0, 1, 0))
        .project(cam);
      g.step(1 / 120, { part: +(i >= 4 && i <= 8 && i % 2 === 0), hook: i >= 10, strike: i === 164 });
      render();
      if (!returning || p.cable !== "titan") continue;
      catches++;
      assert.ok(p.guided && !p.cutLook);
      pilot
        .copy(p.pos)
        .add(new V(0, 1, 0))
        .project(cam);
      assert.ok(
        Math.hypot((projected.x - pilot.x) * aspect, projected.y - pilot.y) < 0.037,
        "the scout jumped on screen",
      );
      assert.ok(eye.distanceTo(cam.position) < 0.43, "the lens jumped across the line");
    }
    assert.equal(catches, 1);
  }
});

test("The nape pass keeps the pilot framed while the lens crosses the gable behind her", () => {
  for (const aspect of [16 / 9, 960 / 1080, 390 / 844]) {
    const { g, cam, render } = launch(0, aspect);
    const last = new V(),
      at = new V();
    for (let i = 0; i < 455; i++) {
      g.step(1 / 120, { part: +(i === 4), hook: i >= 6, strike: i === 144 || i === 330 });
      render();
      at.copy(g.p.pos);
      at.y += 1;
      at.project(cam);
      if (i >= 397) {
        assert.ok(g.e.fall?.temporary);
        assert.ok(at.distanceTo(last) < 0.09, "screen snap on the recovery at " + i);
        assert.ok(Math.abs(at.y) < 0.69 && at.z < 1, "lost the pilot on the eave");
      }
      last.copy(at);
    }
  }
});

test("The camera leads a rising guard without losing the wrist or the Scout", () => {
  for (const aspect of [16 / 9, 390 / 844]) {
    const g = Run.play({ start: 5, intro: true });
    const cam = new PerspectiveCamera(58, aspect, 0.065, 800);
    const lens = cameraRig(cam);
    const hits = [];
    let samples = 0;
    for (let i = 0; i < 215; i++) {
      g.step(1 / 60, { hook: i >= 16, x: i >= 16 ? 1 : 0, strike: i === 90 || i === 172 });
      lens.update(g);
      sightline(g, cam);
      for (const e of g.take()) if (e.data?.cut) hits.push(e.data.cut.zone);
      const p = g.p;
      if (p.zone !== 4 || !(p.ready || p.pass)) continue;
      samples++;
      const scout = new V(0, 1.05, 0).add(p.pos);
      for (const point of [p.zonePoint, scout]) {
        const { x, y, z } = point.clone().project(cam);
        assert.ok(
          z < 1 && z > 0 && Math.max(Math.abs(x), Math.abs(y)) < 0.89,
          "lost the return at frame " + i,
        );
      }
      if (!p.pass) continue;
      // Both points can project to the center while the upper arm
      // fills the picture. Check the view all the way to the harness.
      const m = g.e.model;
      const { arm, fore } = m.sides[0];
      const shoulder = new V().setFromMatrixPosition(arm.matrixWorld);
      const elbow = new V().setFromMatrixPosition(fore.matrixWorld);
      const radius = m.profile.arm[1] * m.scale * m.root.scale.x;
      const view = new Line3(cam.position, scout);
      for (const t of [0.2, 0.4, 0.6, 0.8]) {
        const center = shoulder.clone().lerp(elbow, t);
        const gap = view.closestPointToPoint(center, true, new V()).distanceTo(center);
        assert.ok(gap > radius + 0.24, "upper arm obscures the pass at frame " + i);
      }
    }
    assert.ok(samples > 20);
    assert.deepEqual(hits, [0, 4]);
  }
});

test("Precision needs a correction on this cable, with or without camera follow", () => {
  for (const follow of [true, false]) {
    const g = Run.play({ intro: true });
    const { p, e } = g;
    const cam = new PerspectiveCamera(58, 16 / 9, 0.065, 800);
    const aimed = () => {
      cam.position.copy(p.pos);
      cam.lookAt(guidedPoint(p, e));
      cam.updateMatrixWorld();
      sightline(g, cam);
      return p.aligned;
    };
    p.hookAssist = follow;
    for (let i = 0; i < 220 && !p.ready; i++) g.step(1 / 60, { hook: i >= 16 });
    assert.ok(p.ready);
    p.lookHold = 0.12;
    assert.equal(aimed(), false);
    g.step(1 / 60, { hook: true, dx: 0.024 });
    assert.equal(aimed(), true);
    assert.equal(p.guided, false);
  }
});

test("A penultimate Swarm cut keeps the next grapple in a wide view through recovery", () => {
  function lensAfterCut(remaining) {
    const g = Run.play({ mode: "swarm" });
    const cam = new PerspectiveCamera(58, 16 / 9, 0.065, 800);
    const lens = cameraRig(cam);
    let strike, contact;
    for (let i = 0; i < 420; i++) {
      lens.update(g);
      sightline(g, cam);
      if (!strike && g.p.ready) {
        // Compare the same line and contact as the last or next-to-last cut.
        const others = g.swarm.units.filter((e) => e !== g.e);
        for (const e of others.slice(remaining - 1)) e.hp = 0;
        g.swarm.alive = remaining;
        strike = i + 10;
      }
      if (g.p.flightState.action?.exit) contact ??= i;
      if (i === contact + 14) {
        assert.equal(g.swarm.alive, remaining - 1);
        assert.ok(g.p.flightState.action.exit);
        return cam.fov;
      }
      g.step(1 / 120, { hook: i >= 5, strike: i === strike });
    }
    assert.fail("Scout never reached the opening");
  }
  const wide = lensAfterCut(2);
  assert.ok(wide > 52);
  assert.ok(wide - lensAfterCut(1) > 8);
});

test("The last Swarm fall clears the tiles until resupply or a switch to free look", () => {
  for (const aspect of [16 / 9, 390 / 844]) {
    for (const takeOver of [false, true]) {
      const g = new Run({ mode: "swarm", start: 4, night: false });
      const cam = new PerspectiveCamera(58, aspect, 0.065, 800);
      const lens = cameraRig(cam);
      // A five-cut route from the public game. The last Heavy goes
      // down in the street while the scout lands beyond the ridge.
      g.toggleLook();
      const last = new V();
      const rotation = cam.quaternion.clone();
      for (let i = 0; i < 352; i++) {
        if (i === 1 || (takeOver && i === 331)) g.toggleLook();
        last.copy(cam.position);
        rotation.copy(cam.quaternion);
        g.step(1 / 30, {
          hook: i >= 2 && i < 271 && ![75, 125, 207].includes(i),
          strike: [54, 104, 186, 250, 275].includes(i),
          dash: i === 99 || i === 182,
        });
        lens.update(g);
        sightline(g, cam);
        g.take();
        if (i < 303) continue;
        assert.equal(g.swarm.alive, 0);
        const scout = g.p.pos
          .clone()
          .add(new V(0, 1, 0))
          .project(cam);
        assert.ok(Math.abs(scout.x) < 0.8 && Math.abs(scout.y) < 0.76 && scout.z < 1);
        assert.ok(last.distanceTo(cam.position) < 1.95, "lens jumped on the landing");
        assert.ok(rotation.angleTo(cam.quaternion) < 0.27, "view snapped on the landing");
        if (g.p.free) continue;
        const { head, chest } = g.e.fall;
        for (const at of [head.p, chest.p]) {
          assert.ok(clearShot(g.district, cam.position, at), "roof hid the impact");
          const pt = at.clone().project(cam);
          assert.ok(Math.abs(pt.x) < 0.85 && Math.abs(pt.y) < 0.79 && pt.z < 1);
        }
      }
      assert.equal(g.p.free, takeOver);
      assert.ok(g.swarm.interlude);
    }
  }
});

// Wait for the actual precision window. Focus speed changes the approach,
// while the recoil, turn and release intervals are all relative to the cut.
function reachPrecision(g, render) {
  for (let i = 0; i < 540 && !g.p.precision; i++) {
    g.step(1 / 120, { hook: i >= 6 });
    render();
  }
  assert.ok(g.p.ready && g.p.precision);
}

test("Rising or diving after the cut immediately returns pitch control to the player", () => {
  for (const action of ["rise", "dive"]) {
    const { g, render, cam } = launch(0);
    const { p } = g;
    reachPrecision(g, render);
    for (let i = 0; i < 71; i++) {
      g.step(1 / 120, { hook: i < 40, strike: i === 0 });
      render();
    }
    assert.ok(p.guided && p.cutLook);
    const pitch = p.pitch;
    for (let i = 0; i < 107; i++) {
      g.step(1 / 120, { [action]: true });
      render();
      assert.ok(!p.guided && !p.cutLook);
      assert.ok(Math.abs(p.pitch - pitch) < 0.001);
    }
    if (action === "dive") {
      assert.ok(p.ground);
      assert.ok(cam.getWorldDirection(new V()).y < 0, "looking up on landing");
    }
  }
});

test("A guided aerial exit holds the wounded neck and the rolling scout until the player turns", () => {
  for (const aspect of [16 / 9, 960 / 1080, 390 / 844]) {
    for (const turn of [false, true]) {
      const { g, cam, render } = launch(0, aspect);
      const { p, e } = g;
      const hero = rig("rider");
      hero.root.add(hero.bones.hips);
      hero.root.scale.setScalar(hero.profile.height / 1.8);
      const at = new V(),
        sizes = [];
      let separation = 0;
      reachPrecision(g, render);
      for (let i = 0; i < 179; i++) {
        const last = p.pos.clone(),
          before = g.time,
          bearing = p.view;
        const steer = turn && i === 71;
        g.step(1 / 120, { hook: i < 40, strike: i === 0, dx: steer ? 0.24 : 0 });
        render();
        if (steer) {
          assert.ok(Math.abs(p.view - bearing - 0.24) < 1e-5);
          assert.ok(!p.cutLook && !p.guided);
          break;
        }
        if (i < 20 || i > 126) continue;
        assert.equal(p.cutLook?.zone, 0);
        // The Titan crouches on impact. A standing collision volume
        // can otherwise jump almost a metre on the first moving frame.
        const release = last.addScaledVector(p.vel, g.time - before);
        assert.ok(release.distanceTo(p.pos) < 0.042, "discontinuity on tick " + i);
        if (p.cutLook.open < 0.72) continue;
        hero.root.position.copy(p.pos);
        hero.root.rotation.set(0, Math.PI - p.yaw, 0);
        scoutPose(hero, g.time, pilotMotion(p));
        hero.root.updateMatrixWorld(true);
        let lo = 1,
          hi = -1;
        for (const bone of hero.list) {
          at.setFromMatrixPosition(bone.matrixWorld).project(cam);
          assert.ok(at.z < 1 && Math.abs(at.x) < 0.92 && Math.abs(at.y) < 0.92, bone.name);
          lo = Math.min(lo, at.y);
          hi = Math.max(hi, at.y);
        }
        sizes.push((hi - lo) * 540);
        const x = at.setFromMatrixPosition(hero.bones.hips.matrixWorld).project(cam).x;
        at.copy(e.nape).project(cam);
        assert.ok(at.z < 1 && Math.abs(at.x) < 0.84 && Math.abs(at.y) < 0.84);
        separation += Math.abs(x - at.x);
      }
      assert.equal(g.hits, 1);
      assert.ok(!p.cutLook);
      if (turn) continue;
      assert.ok(sizes.length > 75 && separation / sizes.length > 0.25);
      const height = sizes.sort((a, b) => a - b)[Math.floor(sizes.length / 2)];
      assert.ok(height > Math.min(205, 215 * aspect), "scout too small to read the release");
    }
  }
});
