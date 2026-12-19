import {
  stepSplay,
  plantedStep,
  shortenStep,
  pushOff,
  touchdown,
  sprintLength as stride,
} from "./scout-pace.mjs";
import { runningLanding } from "./scout-landing.mjs";
import { turnBoot } from "./scout-turn.mjs";
import { finishStride } from "./scout-stride.mjs";
import { fence } from "./scout-fencing.mjs";
import { rollOverToe } from "./scout-sole.mjs";
import { motionTrack } from "./tracks.mjs";
import { V, tau, lerp, smooth } from "../shared.mjs";
import { Quaternion } from "three";
import { groundHeight } from "./terrain.mjs";
import { firstContact, strikeDuration, strokeWeight, strokeTime } from "../game/flight.mjs";
import { setAnkle } from "./acrobatics.mjs";
import { propPoint, joint } from "./articulation.mjs";

// During stance the sole travels backwards by the controller's forward
// distance. A high heel recovery gives the knee time to pass the hip.
const heelRise = 0.131;
const low = 0.129,
  high = 0.25,
  upSpeed = 1.87;
const recovery = motionTrack({
  z: [
    [pushOff, touchdown - stride * pushOff, -stride],
    [0.322, -0.748],
    [0.488, -0.428],
    [0.681, 0.055],
    [0.786, 0.508],
    [0.873, 0.674],
    [1, touchdown, -stride],
  ],
  y: [
    [pushOff, high, upSpeed],
    [0.351, 0.534],
    [0.456, 0.724],
    [0.62, 0.594],
    [0.849, 0.455],
    [0.927, 0.213],
    [1, low, -0.92],
  ],
  pitch: [
    [pushOff, 0.56],
    [0.38, 1.17],
    [0.488, 1.3],
    [0.659, 0.75],
    [0.878, -0.214],
    [0.923, -0.112],
    [1, 0],
  ],
});
const boot = {};

function step(m, p, b, phase, weight, yaw, load, lead, slope, cadence) {
  const part = phase % 1;
  const u = !cadence
    ? part
    : part <= cadence.support
      ? (part / cadence.support) * pushOff
      : pushOff + (1 - pushOff) * ((part - cadence.support) / (1 - cadence.support));
  if (u <= pushOff) {
    const t = Math.max(0, 1 + (u - pushOff) / heelRise);
    const toe = smooth(t);
    boot.z = touchdown - u * stride;
    boot.pitch = 0.56 * toe;
    boot.y = lerp(low, high, toe) - upSpeed * heelRise * t * t * (1 - t);
  } else {
    recovery(u, boot);
    // On steep tiles take a shorter step and reach for the uphill
    // surface sooner. The final ankle angle follows the local normal.
    const plant = smooth((u - 0.55) / 0.22) * slope;
    boot.y = lerp(boot.y, low, 0.68 * plant);
    boot.z *= 1 - 0.24 * plant * (1 - smooth((u - 0.91) / 0.09));
  }
  if (cadence) shortenStep(cadence, part, boot);
  const release = 1 - smooth((u - 0.156) / 0.156);
  const contact = release * (1 - slope);
  const across = cadence ? cadence.across * cadence.weight : 0;
  const along = cadence ? lerp(1, cadence.along, cadence.weight) : 1;
  const flex = 0.34 * smooth((u - 0.079) / 0.112) * contact * Math.max(0, along);
  b.toeFlex = flex * weight;
  if (b.forefoot) b.forefoot.rotation.x = -b.toeFlex;
  boot.z /= m.root.scale.y;
  let width = 0.107 + 0.061 * load + 0.226 * Math.abs(across) * (cadence?.span || 0) + b.s * boot.z * across;
  boot.z *= along;
  rollOverToe(boot, flex, contact);
  const f = p.flightState;
  if (f.cutback && b.s !== f.cutback.side) {
    const t = f.cutback;
    boot.y +=
      0.083 * t.fade * smooth((t.poseTime - 0.012) / 0.036) * (1 - smooth((t.poseTime - 0.047) / 0.054));
  }
  if (f.plant) width = plantedStep(f.plant, b, boot, width, m.root.scale.y, (1 - slope) * (1 - load));
  setAnkle(
    m,
    b,
    weight,
    width,
    boot.y,
    boot.z + (0.01 + 0.045 * lead) * load,
    0.155 + 0.14 * load,
    yaw,
    boot.pitch,
    stepSplay,
    cadence ? 0.042 - 0.028 * cadence.weight * cadence.walk : undefined,
  );
}

function groundWeight(a, w) {
  return a?.move === "strike" && !a.locked ? w : 0;
}
export function footwork(m, p, yaw) {
  for (const leg of m.sides) {
    leg.toeFlex = 0;
    if (leg.forefoot) leg.forefoot.rotation.x = 0;
  }
  const f = p.flightState;
  if (!f) return;
  const { hips } = m.bones;
  // An interrupted lunge can still be carrying a live foot target.
  // Fade it out as the landing takes the load over the first few ticks.
  const landing = f.unplant
    ? smooth(f.unplant) *
      smooth(f.landing / 0.071) *
      (1 - smooth((f.landing / p.impactDuration - 0.49) / 0.51))
    : 0;
  const recoil = p.recoil ? Math.sin((Math.PI * p.recoil) / 0.52) : 0;
  const rolling = runningLanding(f);
  const stance =
    (1 - smooth(f.weight / 0.93)) * (1 - landing * (1 - (f.approach?.stop?.run || 0))) * (1 - recoil);
  if (stance <= 0 && !rolling) return;
  const a = f.action,
    last = f.outgoing;
  const draw = strokeWeight(a);
  const release = strokeWeight(last);
  const incoming = groundWeight(a, draw);
  const outgoing = groundWeight(last, release) * (1 - incoming);
  const loaded = incoming + outgoing;
  // Carry the running phase into the first few frames of a jump.
  // As the rear heel leaves, the leading knee is still advancing.
  const lift = f.push?.cruise ? f.push : null;
  const active = lift ? 1 - smooth((lift.age - 0.039) / 0.096) : 0;
  const run = Math.max(f.cadence?.weight || 0, smooth(active ? lerp(f.run, lift.run, active) : f.run));
  const phase = active
    ? lerp(f.gait / tau, lift.gait / tau + (lift.cruise * lift.age) / stride, active)
    : f.gait / tau;
  if (loaded < 0.00001 && run < 0.001 && !f.paceChange && !rolling && !f.gatherStep) return;
  // Blend the step itself. Changing the leading leg at the first
  // tick of a new input would exchange the two feet under load.
  const mix = loaded ? incoming / loaded : 1;
  const side = lerp(last?.dir ?? 1, a?.dir ?? 1, mix);
  const drive = lerp(
    last ? smooth((last.age - 0.064) / 0.14) : 0,
    a ? smooth((a.age - 0.064) / 0.14) : 0,
    mix,
  );

  const stepIn = loaded * (1 - run);
  if (loaded) {
    hips.position.y -= stance * loaded * ((0.161 + 0.048 * drive) * (1 - run) + 0.038 * run);
    const shift = stance * stepIn * (drive - 0.5);
    hips.position.x += side * 0.117 * shift;
    hips.position.z += 0.133 * shift;
    const q = 0.48 * loaded * stance;
    joint(hips, q, 0.17 + 0.27 * drive, yaw + side * (0.23 - 0.5 * drive), -0.12 * side);
    joint(m.bones.spine, q, 0.083, side * (0.25 - 0.47 * drive), 0.085 * side);
  }
  const g = f.footing;
  const slope = g ? smooth(Math.max(g.pitchX, g.pitchZ) / 0.45) * smooth(g.support) : 0;
  for (const limb of m.sides) {
    const lead = limb.s * side;
    if (stepIn) {
      const advance = 0.0275 + 0.2685 * lead;
      // The stepping boot clears the roof before the hips drive across.
      // The rear boot stays down until it can push off at the toe.
      const leadLift = 4 * stepIn * (1 - stepIn) * (0.5 + 0.5 * lead);
      const pivot = drive * stepIn * (0.5 - 0.5 * lead);
      setAnkle(
        m,
        limb,
        stance * smooth(stepIn * 1.94),
        0.126 + 0.099 * stepIn,
        0.127 + 0.057 * leadLift + 0.026 * pivot,
        advance * stepIn,
        0.35 + 0.18 * stepIn,
        yaw,
        0.2 * pivot - 0.12 * leadLift,
      );
    }
    // A running touchdown transfers the load to one boot immediately.
    // The free heel is already recovering as the trunk comes down.
    const early = rolling * smooth((f.landing + 0.004) / (limb.s === p.plant ? 0.037 : 0.089));
    const strideWeight = Math.max(stance * run, early * (1 - smooth(loaded / 0.48)) * (1 - recoil));
    if (strideWeight)
      step(m, p, limb, phase + (limb.s < 0 ? 0.5 : 0), strideWeight, yaw, loaded, lead, slope, f.cadence);
    finishStride(m, limb, f, stance * (1 - loaded), yaw);
    turnBoot(m, limb, p, stance * (1 - loaded), yaw);
  }
  fence(m, f, stance, run, yaw, draw, release * (1 - draw));
}

const from = new V(),
  to = new V(),
  outward = new V(),
  origin = new V(),
  rotation = new Quaternion(),
  correction = new Quaternion();

function raiseArm(arm) {
  correction.setFromUnitVectors(from.normalize(), to.normalize());
  arm.parent.getWorldQuaternion(rotation);
  correction.multiply(rotation).premultiply(rotation.invert());
  arm.quaternion.premultiply(correction);
}

function freeReturn(action, side) {
  if (action?.move !== "strike" || action.dir !== side || action.locked || action.duration !== strikeDuration)
    return 0;
  const age = action.age;
  return smooth((age - 0.128) / 0.07) * (1 - smooth((age - 0.315) / 0.181));
}

// The regular lunge in scout-fencing already opens both arms. During
// an aimed cut the trailing blade needs its own path past the hip.
function runningDraw(action, side, run = 0) {
  if (!action?.zone || !action.ground || action.locked || action.move !== "strike") return 0;
  if (action.dir === side || action.duration !== strikeDuration) return 0;
  // On a fast touchdown the new sprint can still be blending in while
  // the scout is already crossing tiles at the incoming flight speed.
  const speed = action.speed || 0;
  const effort = smooth(Math.max(run, (speed - 3.2) / 5.4));
  const opening = 0.32 - 0.08 * smooth((speed - 10) / 20);
  const phase = action.age / action.duration;
  return effort * smooth(phase / opening) * (1 - smooth((phase - 0.36) / 0.36));
}

// A blade pointed straight down has no unique direction along a roof.
// Begin the return in a low guard before reaching that position. This
// rotates the whole arm in the shoulder plane, keeping the wrist aligned.
function carryEdge(side, f, weight, running) {
  const { arm, s } = side;
  const a = f.action;
  // A new lock can arrive mid-recovery. Let the old shoulder finish
  // releasing well before the contact solver needs the new blade.
  const fade = a ? 1 - smooth(a.age / Math.min(0.116, firstContact(a) * 0.6)) : 1;
  const load = weight * Math.max(freeReturn(a, s), fade * freeReturn(f.outgoing, s));
  const draw = running * Math.max(runningDraw(a, s, f.run), fade * runningDraw(f.outgoing, s, f.run));
  if (Math.max(load, draw) < 0.001) return 0;
  arm.getWorldPosition(origin);
  // Start opening the running shoulder while the tip is still behind
  // the glove. The forward lean makes the hip-to-shoulder line point
  // straight into the sweep, so use the chest's lateral axis instead.
  const drop = origin.y - from.y;
  const guard = Math.max(load * smooth((drop - 0.025) / 1.27), draw * smooth(drop + 0.4));
  if (guard < 0.001) return 0;
  from.sub(origin);
  arm.parent.getWorldQuaternion(rotation);
  const returning = load / (load + draw);
  outward
    .set(s, 0, 0.36 * returning)
    .applyQuaternion(rotation)
    .setY(0);
  // Foreshorten the horizontal reach as the shoulder line turns through vertical.
  outward.multiplyScalar(0.777 / Math.sqrt(outward.lengthSq() + 0.08)).y = -0.63 * returning;
  to.copy(from).normalize().lerp(outward, guard);
  raiseArm(arm);
  propPoint(side, from);
  return draw;
}

// Ground strikes and low landings must clear the roof under the scout.
// Lift the entire hand and prop together while keeping the wrist attached.
export function clearGround(m, p) {
  // A tumbling limb can pass under the flight path for a single
  // instant. It supports a foot, but is not a flat roof under both arms.
  if (!p.pos) return;
  // A spin can cross a second rooftop before the hit. Keep anticipating
  // the eave during that approach, yielding to exact contact near the cut.
  const f = p.flightState;
  let surface = p.surface ?? p.floor;
  if (f?.bladeGap != null) {
    const preview = p.pos.y - f.bladeGap;
    const contact = p.pass && f.action ? 1 - smooth((Math.abs(strokeTime(f.action)) - 0.073) / 0.16) : 0;
    surface = lerp(preview, surface ?? preview, contact);
  }
  const low =
    f && (f.action || f.outgoing) ? 1 - smooth((f.clearance ?? 1) / 0.94) * (1 - (f.bladeGuard || 0)) : 0;
  const guard = low * 0.87 * smooth(((f?.weight || 0) - 0.19) / 0.66) * (1 - (f?.facade?.blend || 0));
  const clear = surface == null || p.pos.y - surface > 0.96;
  if (clear && guard < 0.001) return;
  const running = 0.7 * low * (1 - smooth((f?.facade?.blend || 0) / 0.62));
  const footing = p.flightState?.footing;
  // On a slope the tip can sweep across a second face as the rear
  // boot lifts. Start the shoulder correction farther from the tile.
  const pitch = footing ? smooth(Math.max(footing.pitchX, footing.pitchZ) / 0.44) * footing.support : 0;
  for (const side of m.sides) {
    const { arm, s } = side;
    propPoint(side, from);
    const draw = guard || running ? carryEdge(side, f, guard, running) : 0;
    if (clear) continue;
    const slope = groundHeight(footing, from.x - p.pos.x, from.z - p.pos.z);
    const floor = surface + 0.044 + Math.max(0, slope) * smooth(footing?.support || 0);
    // Start the deflection before contact. A hard clamp would instantly
    // stop the downward swing and send the tip sideways on a deep landing.
    const band =
      0.135 +
      0.15 * pitch +
      0.24 * (p.compression || 0) * Math.sin(Math.PI * (p.land ? p.land / p.impactDuration : 0));
    const gap = from.y - floor;
    if (gap >= band) continue;
    const clearance = Math.max(from.y, floor) + Math.max(0, band - Math.abs(gap)) ** 2 / (4 * band);
    arm.getWorldPosition(origin);
    from.sub(origin);
    const reach = from.length();
    const lift = Math.min(reach * 0.96, clearance - origin.y);
    to.copy(from).setY(0);
    // When a sweep passes through vertical, projecting the tip straight
    // onto the roof can flip the shoulder by almost a half turn. Fade in
    // the direction away from the torso as the projection loses length.
    const width = Math.sqrt(Math.max(0, reach * reach - lift * lift));
    outward.subVectors(origin, p.pos).setY(0);
    if (outward.lengthSq() < 0.001) outward.set(s, 0, 0).applyQuaternion(m.root.quaternion);
    outward.normalize();
    const bias = width * (1 - smooth(to.length() / Math.max(width, 0.001)));
    to.addScaledVector(outward, bias);
    to.setLength(width).y = lift;
    if (pitch && draw) {
      // The lateral sweep can put the point on a higher tile. Check
      // the deflected tip once, preserving the entire arm's reach.
      const tile = groundHeight(footing, origin.x + to.x - p.pos.x, origin.z + to.z - p.pos.z);
      const rise = surface + 0.044 + Math.max(0, tile) * smooth(footing.support) - origin.y - lift;
      if (rise > 0) {
        const height = Math.min(reach * 0.96, lift + rise * smooth(draw / 0.24));
        to.setY(0).setLength(Math.sqrt(reach * reach - height * height)).y = height;
      }
    }
    raiseArm(arm);
  }
}
