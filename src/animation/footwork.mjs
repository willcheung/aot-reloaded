import { V, tau, lerp, smooth } from "../shared.mjs";
import { Quaternion } from "three";
import { groundHeight } from "./terrain.mjs";
import { strokeWeight } from "../game/flight.mjs";
import { setAnkle } from "./acrobatics.mjs";
import { propPoint, joint } from "./articulation.mjs";

// During stance the sole travels backwards by the controller's forward
// distance. A high heel recovery gives the knee time to pass the hip.
const stride = tau / 1.49;
const touchdown = 0.34,
  pushOff = 0.21,
  heelRise = 0.131;
const low = 0.129,
  high = 0.25,
  upSpeed = 1.84;
// Phase, forward, height, boot pitch and the two travel derivatives.
// Begin braking the shank before contact. Leave the knee slightly bent,
// then roll off the toe with upward velocity instead of locking the leg.
const flight = [
  [pushOff, touchdown - stride * pushOff, high, 0.56, -stride, upSpeed],
  [0.36, -0.673, 0.521, 1.01, 0, 0],
  [0.475, -0.469, 0.599, 1.26, 3.14, 0],
  [0.65, -0.032, 0.437, 0.78, 3.58, 0],
  [0.797, 0.392, 0.296, 0.18, 2.13, 0],
  [0.89, 0.446, 0.245, -0.165, 0, 0],
  [1, touchdown, low, 0, -stride, -0.94],
];
function step(m, b, phase, weight, yaw, load, lead) {
  const u = phase % 1;
  let dz = touchdown - u * stride,
    dy = low,
    tilt = 0;
  if (u <= pushOff) {
    const t = Math.max(0, 1 + (u - pushOff) / heelRise);
    const toe = smooth(t);
    tilt = 0.56 * toe;
    dy = lerp(low, high, toe) - upSpeed * heelRise * t * t * (1 - t);
  } else {
    let i = 1;
    while (flight[i][0] < u) i++;
    const a = flight[i - 1],
      c = flight[i],
      span = c[0] - a[0],
      f = (u - a[0]) / span,
      k = smooth(f),
      slopeA = span * f * (1 - f) * (1 - f),
      slopeB = span * f * f * (1 - f);
    dz = lerp(a[1], c[1], k) + slopeA * a[4] - slopeB * c[4];
    dy = lerp(a[2], c[2], k) + slopeA * a[5] - slopeB * c[5];
    tilt = lerp(a[3], c[3], k);
  }
  setAnkle(
    m,
    b,
    weight,
    0.107 + 0.061 * load,
    dy,
    dz + (0.01 + 0.045 * lead) * load,
    0.155 + 0.14 * load,
    yaw,
    tilt,
    0.094,
  );
}

function groundWeight(a) {
  return a?.move === "strike" && !a.locked ? strokeWeight(a) : 0;
}
export function footwork(m, p, yaw) {
  const f = p.flightState;
  if (!f) return;
  const { hips } = m.bones;
  const landing = f.unplant
    ? smooth(f.unplant) * (1 - smooth((f.landing / p.impactDuration - 0.49) / 0.51))
    : 0;
  const recoil = p.recoil ? Math.sin((Math.PI * p.recoil) / 0.52) : 0;
  const stance = (1 - smooth(f.weight / 0.93)) * (1 - landing) * (1 - recoil);
  if (stance <= 0) return;
  const a = f.action,
    last = f.outgoing;
  const incoming = groundWeight(a);
  const outgoing = groundWeight(last) * (1 - incoming);
  const loaded = incoming + outgoing;
  const run = smooth(f.run);
  if (loaded < 0.00001 && run < 0.001) return;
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
    joint(hips, q, 0.17 + 0.27 * drive, side * (0.23 - 0.5 * drive), -0.12 * side);
    joint(m.bones.spine, q, 0.083, side * (0.25 - 0.47 * drive), 0.085 * side);
  }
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
    if (run) step(m, limb, f.gait / tau + (limb.s < 0 ? 0.5 : 0), stance * run, yaw, loaded, lead);
  }
}

const from = new V(),
  to = new V(),
  outward = new V(),
  origin = new V(),
  rotation = new Quaternion(),
  correction = new Quaternion();
// Ground strikes and low landings must clear the roof under the scout.
// Lift the entire hand and prop together while keeping the wrist attached.
export function clearGround(m, p) {
  // A tumbling limb can pass under the flight path for a single
  // instant. It supports a foot, but is not a flat roof under both arms.
  const surface = p.surface ?? p.floor;
  if (surface == null || p.pos.y - surface > 0.96) return;
  const footing = p.flightState?.footing;
  for (const side of m.sides) {
    const { arm, s } = side;
    propPoint(side, from);
    const slope = groundHeight(footing, from.x - p.pos.x, from.z - p.pos.z);
    const floor = surface + 0.044 + Math.max(0, slope) * smooth(footing?.support || 0);
    // Start the deflection before contact. A hard clamp would instantly
    // stop the downward swing and send the tip sideways on a deep landing.
    const band =
      0.135 + 0.24 * (p.compression || 0) * Math.sin(Math.PI * (p.land ? p.land / p.impactDuration : 0));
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
    correction.setFromUnitVectors(from.normalize(), to.normalize());
    arm.parent.getWorldQuaternion(rotation);
    correction.multiply(rotation).premultiply(rotation.invert());
    arm.quaternion.premultiply(correction);
  }
}
