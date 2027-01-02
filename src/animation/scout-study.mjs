// Rehearse the real controller against a live opponent. Advancing the same
// 120 Hz inputs makes a paused pose independent of the viewer's frame rate.
import { Run } from "../simulation.mjs";
import { moves } from "../game/skills.mjs";
import { V, clamp, lerp, smooth } from "../shared.mjs";
// One rehearsal, three different lines through a moving target. The leg
// needs a second approach. Keep holding the original hook until it buckles.
export const cutTakes = [
  { label: "Arm", zone: 3, hits: 1, duration: 3.62, yaw: 1.22 },
  { label: "Leg", zone: 1, hits: 2, duration: 5.12, yaw: 0.9 },
  { label: "Nape", zone: 0, hits: 1, duration: 4.45, yaw: 1.91 },
];
// Offset each owner’s approach so contact stays on the original review frame.
export const demos = [
  { name: "Vault", button: "Vault", start: 0, lead: 11 / 120, duration: 3.62, yaw: 1.25 },
  { name: "Crosscut", button: "Crosscut", start: 1, lead: 108 / 120, duration: 3.41, yaw: 2.16 },
  { name: "Cyclone", button: "Cyclone", start: 0, lead: 15 / 120, duration: 3.17, yaw: 1.05 },
  { name: "Hard landing", button: "Land", start: 0, lead: 5.59, duration: 3.49, yaw: 1.43 },
  { name: "Knockdown", button: "Fall", start: 0, lead: 5.59, duration: 3.51, yaw: 1.29 },
  { name: "Roof swing", button: "Swing", start: 0, lead: 0, duration: 2.81, yaw: 1.64 },
  { name: "Perfect cut", button: "Perfect cut", start: 0, lead: 0, ...cutTakes[0] },
];
export function takeFor(stage) {
  return stage.demo === 6 ? cutTakes[stage.take ?? 0] : demos[stage.demo];
}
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
function perfectInputs(sim, take) {
  const { g, frame } = sim;
  const hook = frame >= take.zone && g.partHits + g.hits < take.hits;
  return { part: frame < take.zone ? 1 : 0, hook, strike: hook && g.p.precision };
}
function begin(index, take) {
  const clip = demos[index],
    g = new Run({
      start: clip.start,
      mode: index === 2 ? "swarm" : "hunt",
      scout: index < 3 ? moves[index].owner : undefined,
    });
  // Same grab on the launch terrace in both takes. The scout in the
  // second take has one hit left, so the rig takes over on release.
  if (index === 4) g.p.health = 1;
  return { g, index, take, frame: 0 };
}
export function scoutStudy(stage, sample) {
  const i = stage.demo,
    clip = demos[i],
    take = takeFor(stage),
    t = stage.clock % take.duration;
  const frames = Math.floor((t + clip.lead) * 120 + 1e-7),
    warm = Math.floor(clip.lead * 120);
  let sim = stage.sequence;
  if (!sim || sim.index !== i || sim.take !== take || sim.frame > frames)
    sim = stage.sequence = begin(i, take);
  const g = sim.g;
  while (sim.frame < frames) {
    const fire = i < 3 && !sim.frame;
    g.step(
      1 / 120,
      i === 6
        ? perfectInputs(sim, take)
        : i === 5
          ? swingInputs(sim.frame)
          : {
              skill: fire ? i + 1 : 0,
              strike: i === 0 && g.p.ready && g.p.contact >= 0.09,
            },
    );
    if (++sim.frame === warm) g.take();
    // Reconstruct recent paths on a seek. No render or sound is needed
    // for each skipped tick. Trails expire in under half a second.
    if (sample && sim.frame > warm && sim.frame < frames && frames - sim.frame <= 84 && sim.frame % 3 === 0)
      sample(g);
  }
  return g;
}
// Camera targets are in metres from the posed chest. The dive needs
// room for the trailing boot, the guard for the two rising blades.
const rosterShots = {
  Levi: { x: -0.046, y: -0.283, z: -0.118, height: 1.648, pitch: 0.112, fov: 36 },
  Armin: { x: -0.011, y: -0.09, z: 0.042, height: 1.381, pitch: 0.034, fov: 33 },
  Mikasa: { x: 0.071, y: -0.2, z: 0.039, height: 1.982, pitch: 0.174, fov: 36 },
  Hange: { x: -0.111, y: -0.153, z: -0.121, height: 2.108, pitch: 0.135, fov: 35 },
};

// The inspection lens follows the actual playing model and its moving
// skull. Stay above the roof when the viewer drags below the horizon.
export function scoutPortrait(hero, stage, cam, key) {
  const portrait = stage.rest === "face";
  const aim = hero.root.position.clone();
  const roster = !!stage.pilot;
  let range, offset;
  let yaw = stage.yaw;
  if (roster) {
    // A longer lens keeps the nose and jaw in proportion. Frame the
    // current pose by height, leaving room for the panel on narrow tablets.
    let height;
    if (portrait) {
      hero.bones.head.getWorldPosition(aim);
      aim.z += 0.037;
      cam.fov = 25;
      height = 0.436;
      offset = -0.094;
    } else {
      hero.bones.chest.getWorldPosition(aim);
      const shot = rosterShots[stage.pilot];
      // In profile the trailing boot swings nearer the lens.
      const side = Math.sin(yaw) ** 2;
      aim.x += shot.x;
      aim.y += shot.y - 0.04 * side;
      aim.z += shot.z;
      cam.fov = shot.fov;
      height = shot.height * (1 + 0.135 * side + 0.047 * (1 - Math.cos(yaw)));
      offset = shot.pitch - 0.128;
      if (!stage.stacked) height *= Math.max(1, 1.58 / cam.aspect);
    }
    range = height / (2 * Math.tan((cam.fov * Math.PI) / 360) * stage.zoom);
  } else {
    cam.fov = 49;
    if (portrait) {
      hero.bones.head.getWorldPosition(aim);
      aim.y += 0.018;
      aim.z += 0.019;
    } else aim.y += 0.846;
    const span = portrait ? 0.575 : 2.98;
    range = (span * Math.max(1, (portrait ? 0.61 : 0.82) / cam.aspect)) / stage.zoom;
    yaw += portrait ? 0.074 : 0.192;
    offset = portrait ? 0.025 : 0.068;
  }
  const pitch = clamp(
    stage.pitch + offset,
    Math.asin(Math.max(-1, (hero.root.position.y + 0.1 - aim.y) / range)),
    1.26,
  );
  const dir = new V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  cam.position.copy(aim).addScaledVector(dir, range);
  cam.up.set(0, 1, 0);
  cam.lookAt(aim);
  cam.updateProjectionMatrix();
  if (roster) {
    // Shift the portrait on the sensor. Moving the camera sideways to make
    // room for the menu skews close faces as the screen gets wider.
    cam.projectionMatrix.elements[8] = stage.stacked ? 0 : portrait ? -0.438 : -0.462;
    cam.projectionMatrix.elements[9] = stage.stacked ? (portrait ? -0.48 : -0.536) : 0;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }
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
    clip = takeFor(stage),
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
  // After the return cut, trail the outside boot down the roof seam.
  // Start the arc before the near parapet can push the lens straight up.
  if (i === 1) yaw += 0.81 * smooth((t - 0.14) / 0.89) - 2.88 * smooth((t - 1.76) / 1.39);
  if (i === 2) yaw += 0.45 * smooth((t - 0.25) / 0.81) - 0.67 * smooth((t - 1.29) / 0.81);
  // Follow the second catch across the street. Finish looking along
  // the ridge so the tiles cannot obscure the crouch and boots.
  if (i === 5) yaw += 0.23 * smooth((t - 0.57) / 0.81) - 2 * smooth((t - 1.12) / 1.46);
  const wide = i === 6 && stage.wide;
  let cutSize = 4.37,
    cutPitch = lerp(0.13, 0.28, smooth((t - 0.63) / 1.4));
  if (i === 6) {
    const leg = clip.zone === 1,
      nape = clip.zone === 0;
    if (wide) {
      // Watch weight transfer and recovery from street side. Keep the
      // moving cut in the focus plane as the arm leaves the silhouette.
      const subject = g.e;
      const drop = smooth((t - 2.86) / 1.65);
      const drift = smooth(t / clip.duration);
      if (leg) {
        aim.set(0.68 + 0.71 * subject.pivot.x, 1.32 + 0.529 * subject.pivot.y, 32.3 + 3.09 * drop);
        yaw = stage.yaw + 1.44 + 0.137 * drift - 0.181 * drop;
        cutPitch = 0.11 + 0.576 * drop;
        cutSize = 38.6 - 1.2 * drift - 5.68 * drop;
      } else if (nape) {
        aim.copy(subject.pos).add(new V(0, 16.72, -0.33));
        yaw = stage.yaw + 2.31 + drift * 1.09;
        cutPitch = 0.16;
        cutSize = 16.9;
      } else {
        aim.copy(subject.pos).add(new V(1.68, 14.49, 0.06));
        yaw = stage.yaw + 1.79 - 0.57 * drift;
        cutPitch = 0.08;
        cutSize = 21.9;
      }
    } else if (leg) {
      yaw +=
        0.65 * smooth((t - 0.36) / 1.09) -
        1.02 * smooth((t - 1.85) / 0.85) -
        2.16 * smooth((t - 2.86) / 0.92);
      cutPitch += 0.26 * (1 - smooth((t - 0.33) / 0.75)) + 0.19 * smooth((t - 3.04) / 1.17);
      cutSize = 4.82;
    } else if (nape) {
      yaw += 1.23 * smooth((t - 0.68) / 1.57) + 1.25 * smooth((t - 2.7) / 1.53);
      cutPitch = 0.21 + 0.11 * smooth((t - 2.7) / 1.28);
      cutSize = 4.57;
    } else yaw -= 0.88 * smooth((t - 0.44) / 0.89) + 1.1 * smooth((t - 1.47) / 1.18);
  }
  const fall = smooth((t - 0.63) / 1.4);
  const size = i === 6 ? cutSize : i === 5 ? 3.92 : i === 2 ? 3.94 : i < 3 ? 3.57 : 3.28;
  const aspect = Math.max(1, (wide ? 0.57 : 0.82) / cam.aspect);
  const fit = wide && stage.safe ? Math.max(0.9, 0.68 / stage.safe.span) : 1;
  // Fit the view by changing focal length once the street runs out.
  // Backing up the camera any farther would put the canopy in the shot.
  const framing = (size * Math.max(aspect, fit)) / stage.zoom;
  const distance = Math.min(framing, wide ? size * 0.827 : 8.75);
  const follow = i === 2 ? 0.35 * smooth((t - 1.28) / 0.92) : i === 1 ? 0.143 * smooth((t - 1.97) / 0.71) : 0;
  const pitch = clamp(
    (i === 6
      ? cutPitch
      : i === 5
        ? 0.129 + 0.307 * smooth((t - 1.47) / 0.96)
        : i < 3
          ? 0.17 + follow
          : lerp(0.13, down ? 0.46 : 0.28, fall)) + stage.pitch,
    -0.19,
    1.38,
  );
  const dir = new V(Math.sin(yaw), 0, Math.cos(yaw));
  if (wide && stage.safe) {
    const shift = (stage.safe.center - 0.5) * framing * 0.849;
    aim.addScaledVector(dir, -Math.sin(pitch) * shift);
    aim.y += Math.cos(pitch) * shift;
  }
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
  cam.fov =
    distance < framing
      ? (360 * Math.atan((Math.tan((23 * Math.PI) / 180) * framing) / distance)) / Math.PI
      : 46;
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  key.visible = true;
  key.position.copy(aim).addScaledVector(dir, 8);
  key.position.y += 8;
  key.target.position.copy(aim);
  return { range: distance, center: aim };
}
