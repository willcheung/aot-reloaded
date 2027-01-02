import { shapeJacket } from "./scout-back.mjs";
import { Quaternion } from "three";
import { strokeWeight } from "../game/flight.mjs";
import { V, clamp, pi, smooth } from "../shared.mjs";

const local = new Quaternion(),
  drag = new V(),
  gust = new V();
// The upper lid closes quickly. The lower lid relaxes more slowly.
// Keep both on the pose clock so a paused replay stays completely still.
export function blinkAt(t) {
  const tick = t % 8.37;
  const age = tick - (tick < 5 ? 2.39 : 6.97);
  return smooth(age / 0.068) * (1 - smooth((age - 0.083) / 0.104));
}

// Use velocity history sampled on simulation ticks. Rotating the inspection
// camera, skipping a frame or scrubbing a replay must not move the hair.
export function animateHead(m, t, f, land = 0, fallen = 0, resolve = 0) {
  const { head, bobLeft, bobRight, fringe, napeLocks } = m.bones;
  if (fallen) m.mesh?.material.userData.gaze?.value.set(0, 0);
  if (!fringe) return;
  shapeJacket(m);
  express(m, f, 1 - smooth(fallen / 0.36), resolve);
  const lid = m.mesh?.material.userData.eyelid;
  if (lid) {
    // Keep the eyes on the target during a committed cut. Narrow the
    // upper lids in the slipstream, then blink again on recovery.
    const focus = f ? smooth(Math.abs(f.prep) + f.burst + strokeWeight(f.action) + 0.38 * f.pull) : 0;
    const gust = f ? smooth((f.wind[0].length() - 13) / 31) : 0;
    const recoil = f ? smooth(f.flinch / 0.64) : 0;
    const open = Math.max((1 - focus) * blinkAt(t), 0.139 * focus + 0.082 * gust, 0.85 * recoil);
    lid.value = fallen ? smooth(fallen / 0.16) : open;
  }
  const active = 1 - smooth(fallen / 0.36);
  head.getWorldQuaternion(local).invert();
  drag.set(0, 0, 0);
  if (f) drag.copy(f.wind[2]).lerp(f.wind[1], 0.28);
  drag.multiplyScalar(active / 36).applyQuaternion(local);
  gust.set(0, 0, 0);
  if (f)
    gust
      .subVectors(f.wind[0], f.wind[2])
      .applyQuaternion(local)
      .multiplyScalar(active / 26);
  const sweep = clamp(drag.z, -0.32, 1);
  const roll = clamp(
    -drag.x * 0.13 - gust.x * 0.065 + active * (f?.shoulderLoad || 0) * 0.083,
    -0.156,
    0.156,
  );
  const step = f ? f.run * Math.sin(2 * f.gait - 1.3) : 0;
  const bounce =
    active * (0.031 * step + 0.009 * Math.sin(t * 2.4) + 0.075 * Math.sin(2 * pi * smooth(land / 0.32)));
  const lift = 0.248 * sweep + 0.065 * clamp(-drag.y, -0.6, 1) + 0.049 * clamp(gust.z, -1, 1);
  const turn = active * 0.007 * (f?.turn || 0);
  // Wind separates the locks on the inside and outside of a turn.
  // The root is sewn into the scalp and the ends trail the head.
  const flutter = active * smooth(drag.length()) * 0.038 * Math.sin(13 * t + 1.3 * drag.x);
  bobLeft.rotation.set(
    clamp(lift + bounce + turn + flutter, -0.24, 0.261),
    -turn * 0.6,
    roll - 0.61 * bounce,
  );
  bobRight.rotation.set(
    clamp(lift + bounce - turn - flutter, -0.24, 0.261),
    -turn * 0.6,
    roll + 0.61 * bounce,
  );
  napeLocks.rotation.set(clamp(1.22 * lift + 0.82 * bounce, -0.24, 0.319), -turn, roll * 0.77 - flutter);
  // The fringe rests on the forehead. Allow it to lift but never drive it in.
  fringe.rotation.set(-Math.max(0, 0.32 * lift - bounce), turn * 0.46, roll * 0.43);
  looseEnds(m.bones, t, f, active, step, bounce);
}

function express({ bones, mesh }, f, active, resolve) {
  if (!bones.chin) return;
  const effort = f?.expression?.muscles.value;
  const brow = (effort?.x ?? resolve) * active;
  const cheek = (effort?.z ?? 0) * active;
  const jaw = (effort?.y ?? 0) * active;
  const lips = mesh?.material.userData.partLips;
  if (lips) lips.value = jaw;
  bones.chin.rotation.x = 0.119 * jaw;
  for (const s of [-1, 1]) {
    const ridge = s < 0 ? bones.browLeft : bones.browRight;
    const malar = bones["malar" + s];
    ridge.position.x = ridge.userData.rest.x - s * brow * 0.00131;
    ridge.rotation.z = s * 0.089 * brow;
    malar.position.y = malar.userData.rest.y + 0.00184 * cheek;
  }
}

// The curl at the ends lags the shorter cut. Gravity here is in head
// space, so an inverted roll lets the locks peel away from the shoulders.
// The near temple stays close to the cheek even in a strong crosswind.
const gravity = new V(),
  trail = new V();
function looseEnds(bones, t, f, active, step, bounce) {
  if (!bones.temple1) return;
  gravity.set(0, -1, 0).applyQuaternion(local);
  if (f)
    trail
      .copy(f.wind[2])
      .applyQuaternion(local)
      .multiplyScalar(1 / 33);
  else trail.set(0, 0, 0);
  const guides = f?.locks;
  const twistLoad = guides?.turn.value;
  // Both winds are sampled in world space. Convert the filtered
  // one too so a westbound run lifts the same strands as an eastbound one.
  if (guides) trail.lerp(drag.copy(guides.air.value).applyQuaternion(local), 0.77);
  const pressure = smooth(trail.length());
  const acceleration = clamp(gust.z * 0.165, -0.12, 0.16);
  const lift = clamp(
    0.375 * trail.z - 0.158 * gravity.z - 0.18 * trail.y + 0.54 * acceleration + (twistLoad?.x || 0),
    -0.24,
    0.61,
  );
  const sweep = clamp(-0.3 * trail.x + 0.22 * gravity.x - 0.075 * gust.x + (twistLoad?.z || 0), -0.52, 0.52);
  // The lower layer hugs the cheek. Let the exposed locks behind
  // the ear feather out as local air flows over the crown.
  const stream = smooth((trail.z - 0.146) / 0.89);
  const part = 0.121 * pressure + 0.19 * stream + 0.117 * (1 + gravity.y);
  for (const s of [-1, 1]) {
    const wave = pressure * (0.061 * Math.sin(16.5 * t + 1.34 * s) + 0.04 * Math.sin(21.3 * t + 0.64 * s));
    const pitch = lift + 0.19 * bounce + (1 + stream) * wave + 0.058 * step;
    const sway = sweep + 0.11 * step + 0.46 * wave;
    const up = s * part;
    const twist = s * 0.092 * pressure + 0.07 * wave + (twistLoad?.y || 0);
    bones["nape" + s].rotation.set(
      active * (pitch + 0.49 * stream),
      active * (twist + s * 0.16 * stream),
      active * (0.85 * sway + 0.74 * up),
    );
    bones["ear" + s].rotation.set(
      active * (pitch * 0.86 + stream * 0.55 - 2.04 * wave),
      active * (0.47 * twist),
      active * (up + 0.74 * sway),
    );
    bones["cheek" + s].rotation.set(
      active * (0.83 * pitch + 0.34 * stream - 2.62 * wave),
      -active * twist,
      active * (up + 0.53 * sway),
    );
    bones["temple" + s].rotation.set(
      active * (0.4 * stream - 0.73 * wave - 0.23 * part),
      active * twist,
      active * (1.32 * up + 0.32 * sweep),
    );
  }
}
