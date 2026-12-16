// Rehearse the real controller against a live opponent. Advancing the same
// 120 Hz inputs makes a paused pose independent of the viewer's frame rate.
import { Run } from "../simulation.mjs";
import { V, clamp, lerp, smooth } from "../shared.mjs";
export const demos = [
  { name: "Vault", button: "Vault", start: 0, lead: 15 / 120, duration: 3.62, yaw: 1.25 },
  { name: "Crosscut", button: "Crosscut", start: 1, lead: 111 / 120, duration: 3.41, yaw: 2.16 },
  { name: "Cyclone", button: "Cyclone", start: 0, lead: 13 / 120, duration: 3.17, yaw: 1.05 },
  { name: "Hard landing", button: "Land", start: 0, lead: 5.59, duration: 3.49, yaw: 1.43 },
  { name: "Knockdown", button: "Fall", start: 0, lead: 5.59, duration: 3.51, yaw: 1.29 },
  { name: "Roof swing", button: "Swing", start: 0, lead: 0, duration: 2.81, yaw: 1.64 },
];
// Two deliberate catches separated by free flight. Keep this as input
// on the live controller so the landing tests the real surface and boots.
function swingInputs(tick) {
  return {
    jump: tick === 13,
    left: tick >= 25 && tick < 75,
    right: tick >= 137 && tick < 203,
    x: tick < 25 ? 0 : tick < 75 ? -0.6 : tick < 203 ? 0.72 : 0,
    z: tick < 218 ? 1 : 0,
  };
}
function begin(index) {
  const clip = demos[index],
    g = new Run({ start: clip.start, mode: index === 2 ? "swarm" : "hunt" });
  // Same grab on the launch terrace in both takes. The scout in the
  // second take has one hit left, so the rig takes over on release.
  if (index === 4) g.p.health = 1;
  return { g, index, frame: 0 };
}
export function scoutStudy(stage) {
  const i = stage.demo,
    clip = demos[i],
    t = stage.clock % clip.duration;
  const frames = Math.floor((t + clip.lead) * 120 + 1e-7),
    warm = Math.floor(clip.lead * 120);
  let sim = stage.sequence;
  if (!sim || sim.index !== i || sim.frame > frames) sim = stage.sequence = begin(i);
  const g = sim.g;
  while (sim.frame < frames) {
    const fire = i < 3 && !sim.frame;
    g.step(
      1 / 120,
      i === 5
        ? swingInputs(sim.frame)
        : {
            skill: fire ? i + 1 : 0,
            strike: i === 0 && g.p.ready && g.p.contact >= 0.09,
          },
    );
    if (++sim.frame === warm) g.take();
  }
  return g;
}
// The inspection lens follows the actual playing model and its moving
// skull. Stay above the roof when the viewer drags below the horizon.
export function scoutPortrait(hero, stage, cam, key) {
  const portrait = stage.rest === "face";
  const aim = hero.root.position.clone();
  if (portrait) {
    hero.bones.head.getWorldPosition(aim);
    aim.y += 0.018;
    aim.z += 0.019;
  } else aim.y += 0.846;
  const span = portrait ? 0.575 : 2.98;
  const range = (span * Math.max(1, (portrait ? 0.61 : 0.82) / cam.aspect)) / stage.zoom;
  const yaw = stage.yaw + (portrait ? 0.074 : 0.192);
  const pitch = clamp(
    stage.pitch + (portrait ? 0.025 : 0.068),
    Math.asin(Math.max(-1, (hero.root.position.y + 0.1 - aim.y) / range)),
    1.26,
  );
  const dir = new V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  cam.position.copy(aim).addScaledVector(dir, range);
  cam.up.set(0, 1, 0);
  cam.lookAt(aim);
  cam.fov = 49;
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  key.visible = true;
  key.intensity = 1.13;
  key.position.copy(aim).addScaledVector(dir, 6);
  key.position.x -= 3;
  key.position.y += 4;
  key.target.position.copy(aim);
  return range;
}

export function scoutLens(g, stage, cam, key) {
  const i = stage.demo,
    clip = demos[i],
    t = stage.clock % clip.duration;
  const pilot = g.p,
    down = g.down;
  const aim = pilot.pos.clone();
  aim.y += 0.97 - (pilot.land ? 0.27 * Math.sin((Math.PI * pilot.land) / pilot.impactDuration) : 0);
  if (down) aim.lerpVectors(down.hip.p, down.chest.p, 0.47);
  let yaw = clip.yaw + stage.yaw;
  // Pass around the *outside* shoulder at the apex. Cyclone crosses
  // a second runner on its way out, so keep the camera on the street side.
  if (i === 0) yaw += 1.23 * smooth((t - 0.37) / 0.88);
  if (i === 1) yaw += 0.81 * smooth((t - 0.14) / 0.89);
  if (i === 2) yaw += 0.45 * smooth((t - 0.25) / 0.81) - 0.67 * smooth((t - 1.29) / 0.81);
  // Follow the second catch across the street. Finish looking along
  // the ridge so the tiles cannot obscure the crouch and boots.
  if (i === 5) yaw += 0.23 * smooth((t - 0.57) / 0.81) - 2 * smooth((t - 1.12) / 1.46);
  const fall = smooth((t - 0.63) / 1.4);
  const size = i === 5 ? 3.92 : i === 2 ? 3.94 : i < 3 ? 3.57 : 3.28;
  const aspect = Math.max(1, 0.82 / cam.aspect);
  const distance = (size * aspect) / stage.zoom;
  const follow = i === 2 ? 0.35 * smooth((t - 1.28) / 0.92) : 0;
  const pitch = clamp(
    (i === 5
      ? 0.129 + 0.307 * smooth((t - 1.47) / 0.96)
      : i < 3
        ? 0.17 + follow
        : lerp(0.13, down ? 0.46 : 0.28, fall)) + stage.pitch,
    -0.19,
    1.38,
  );
  const dir = new V(Math.sin(yaw), 0, Math.cos(yaw));
  let tilt = pitch;
  // Lift the lens above a roof edge during the drop while preserving zoom.
  for (let k = 0; k < 6; k++) {
    let extra = 0;
    for (let j = 1; j <= 16; j++) {
      const d = (j * distance) / 16,
        span = d * Math.cos(tilt);
      const floor = g.district.surface(aim.x + dir.x * span, aim.z + dir.z * span, 0.08);
      extra = Math.max(extra, (floor + 0.08 - aim.y - d * Math.sin(tilt)) / d);
    }
    if (extra <= 0.001 || tilt > 1.4) break;
    tilt = Math.min(1.46, tilt + clamp(extra, 0.03, 0.29));
  }
  cam.position.copy(aim).addScaledVector(dir, distance * Math.cos(tilt));
  cam.position.y += distance * Math.sin(tilt);
  cam.up.set(0, 1, 0);
  cam.lookAt(aim);
  cam.fov = 46;
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  key.visible = true;
  key.position.copy(aim).addScaledVector(dir, 8);
  key.position.y += 8;
  key.target.position.copy(aim);
  return { range: distance, center: aim };
}
