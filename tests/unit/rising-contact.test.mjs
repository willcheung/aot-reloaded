import { test } from "node:test";
import assert from "node:assert/strict";
import { PerspectiveCamera } from "three";
import { Run } from "../../src/simulation.mjs";
import { clamp, V } from "../../src/shared.mjs";
import { cameraRig } from "../../src/render/camera.mjs";
import { sightline } from "../../src/ui/sightline.mjs";
import { carryFromNeck, upperBody } from "../../src/world/upper-body.mjs";

// Match the public inputs in the shoulder capture. Keep the line taut
// through the whole rise instead of taking the first available nape hit.
test("A held grapple follows a rising shoulder without burying the scout in the chest", () => {
  const g = new Run({ mode: "hunt", intro: true, start: 5 }),
    { e, p } = g;
  const cam = new PerspectiveCamera(60, 960 / 1080, 0.065, 800),
    lens = cameraRig(cam);
  g.toggleLook();
  lens.update(g);
  sightline(g, cam);
  const last = p.pos.clone(),
    corner = cam.position.clone();
  let now = 1000,
    rising = 0,
    ready = 0,
    moving = 0,
    settled = 0,
    visible = 0,
    touched = 0;
  for (let i = 0; i < 550; i++) {
    const t = now;
    now += 1000 / 60;
    g.step((now - t) / 1000, {
      part: +(i === 52 || i === 53),
      hook: i >= 54,
      strike: i === 120 || i === 217,
    });
    lens.update(g);
    sightline(g, cam);
    g.take();
    if (e.fall || e.pose.rise) assert.ok(cam.position.distanceTo(corner) < 1.3, "camera jumped at " + i);
    if (e.fall && p.ready && p.vel.length() < 2.1) {
      const top = p.pos
        .clone()
        .add(new V(0, 1.8, 0))
        .project(cam);
      const foot = p.pos.clone().project(cam);
      // The previous overhead shot shrank the figure to the width of the
      // aiming reticle. Reach a readable size once she stops reeling in.
      settled++;
      if (Math.hypot((top.x - foot.x) * 480, (top.y - foot.y) * 540) > 125) visible++;
    }
    if (e.pose.rise) {
      rising++;
      if (p.ready) ready++;
      assert.ok(last.distanceTo(p.pos) < 0.82, "unbounded push at " + i);
      const v = carryFromNeck(p, e);
      if (v?.length() > 8) moving++;
      assert.equal(carryFromNeck({ dist: 14 }, e), undefined);
      for (const { at, r, bone } of upperBody(e)) {
        const y = clamp(at.y, p.pos.y + 0.29, p.pos.y + 1.51);
        const gap = Math.hypot(at.x - p.pos.x, at.y - y, at.z - p.pos.z) - r - 0.29;
        if (gap < 0.01) touched++;
        assert.ok(gap > -0.035, bone.name + " overlap at " + i + " by " + -gap);
      }
    }
    last.copy(p.pos);
    corner.copy(cam.position);
  }
  assert.equal(g.partHits, 2);
  assert.ok(settled > 55 && visible > settled * 0.9, "figure too small");
  assert.ok(touched > 4 && moving > 32, "test needs both phases of contact");
  assert.ok(rising > 99 && ready > rising * 0.9, "line lost the nape during ascent");
});
