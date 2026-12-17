import assert from "node:assert/strict";
import { PerspectiveCamera } from "three";
import { Run } from "../../src/simulation.mjs";
import { cameraRig } from "../../src/render/camera.mjs";
import { roster } from "../../src/characters/blueprints.mjs";
import { approachInput } from "../helpers/hunt-input.mjs";
import { V } from "../../src/shared.mjs";

// Follow each fall until the first standing frame. The scout takes
// the leg hits and deliberately lets the nape window expire.
// Exercise exact physics ticks as well as the millisecond deltas received
// from a render clock, starting after the menu hold in the gameplay clip.
// A fractional frame can expose a tight gap between the recovering
// shoulder and the eaves even when a 60 Hz pass has room to spare.
for (const cadence of [0, 20, 30, 60, 75, 120, 144])
  for (const aspect of [16 / 9, 390 / 844]) {
    const hz = cadence || 60;
    let closest = Infinity,
      maxJump = 0;
    let runs = 0,
      samples = 0,
      ready = 0;
    for (const [start, boss] of roster.entries())
      for (const zone of [1, 2])
        for (const forest of [false, true]) {
          const g = new Run({ start, forest, intro: true });
          const { e, p, district } = g;
          const cam = new PerspectiveCamera(60, aspect, 0.065, 800),
            rig = cameraRig(cam);
          const location = boss.name + " leg " + zone + " in " + (forest ? "Elderwood" : "Vesper Ward");
          const check = (q, what) => {
            const pt = q.clone().project(cam);
            assert.ok(
              Math.abs(pt.x) < 0.95 && Math.abs(pt.y) < 0.95 && pt.z < 1,
              location + " " + what + " clipped at " + g.total,
            );
          };
          const path = new V(),
            last = new V(),
            head = new V();
          const { profile, scale, bones } = e.model;
          const radius = (e.h * profile.head) / (profile.bottom - profile.top);
          let mark = 1000;
          for (let j = 0; j < 84; j++) mark += 1000 / hz;
          g.toggleLook();
          let timing = 0,
            fallen = false,
            up = false,
            openings = 0;
          if (cadence) rig.update(g);
          for (let i = 0; i < 14 * hz; i++) {
            const was = mark;
            mark += 1000 / hz;
            timing = p.ready ? timing + 1 : 0;
            g.step(cadence ? (mark - was) / 1000 : 1 / hz, {
              part: i < zone ? 1 : 0,
              ...(i >= 0.4 * hz ? approachInput(g) : {}),
              strike: !fallen && timing === Math.ceil(hz * 0.15),
            });
            rig.update(g);
            if (!e.fall && !e.pose.rise) {
              if (!fallen) continue;
              up = true;
              break;
            }
            const lens = cam.position;
            // Just fitting both points in the viewport missed a cut through
            // the hair as Attack stood back up beside a roof.
            head
              .set(0, (profile.joints[0] - profile.top) * scale * 0.37, -0.008)
              .applyMatrix4(bones.head.matrixWorld);
            const gap = head.distanceTo(lens) / radius;
            closest = Math.min(closest, gap);
            const tightCorner = e.id === "attack" && !forest && zone === 1 && e.pose.rise;
            assert.ok(gap > (tightCorner ? 6 : 3.25), location + " lens near head at " + g.total);
            if (fallen) {
              const jump = last.distanceTo(lens);
              maxJump = Math.max(maxJump, jump);
              assert.ok(jump < 1.05 + 62 / hz, location + " abrupt zoom at " + g.total);
            }
            last.copy(lens);
            fallen = true;
            samples++;
            assert.ok(lens.y >= district.surface(lens.x, lens.z, 0), location + " lens inside terrain");
            check(p.pos.clone().add(new V(0, 1, 0)), "scout");
            if (!p.ready) continue;
            check(e.nape, "nape");
            // Sample independently from the camera's own collision test.
            for (let j = 1; j < 25; j++) {
              path.lerpVectors(lens, e.nape, j / 25);
              assert.ok(
                district.surface(path.x, path.z, 0.07) <= path.y,
                location + " hidden nape at " + g.total,
              );
            }
            openings++;
            ready++;
          }
          assert.ok(up && openings > 0.3 * hz, location + " incomplete recovery or no follow-up");
          assert.equal(e.hp, e.maxHp, location + " lost HP on a leg hit");
          runs++;
        }
    console.log(
      "BODY CAMERA",
      cadence ? cadence + "Hz" : "fixed",
      aspect.toFixed(2),
      runs,
      "recoveries",
      samples,
      "frames",
      ready,
      "clear prompts",
      closest.toFixed(2),
      "head radii min",
      maxJump.toFixed(2),
      "m max step",
    );
  }
