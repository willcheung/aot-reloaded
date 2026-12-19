// Keep the last loaded stride across an edge. Walking off it, jumping
// off it and kicking upward a beat later all inherit the same heel.
import { paceChange, loadStride } from "./scout-stride.mjs";
import { lerp, decay, smooth } from "../shared.mjs";
import { motionTrack } from "./tracks.mjs";
import { armPose, joint, legs } from "./articulation.mjs";

const departure = motionTrack({
  // Shift over the support before the hip opens. The wrist finishes
  // its path after the elbow, and the heel follows the knee.
  power: [
    [0, 0],
    [0.151, 1],
    [0.205, 0.91],
    [0.324, 0.83],
    [0.51, 0.24],
    [0.651, 0],
  ],
  pitch: [
    [0, 0.59],
    [0.069, 0.46],
    [0.195, 0.17],
    [0.298, 0.54],
    [0.422, 0.78],
    [0.561, 0.25],
  ],
  twist: [
    [0, 0.21],
    [0.105, -0.23],
    [0.186, -0.39],
    [0.347, 0.05],
    [0.498, 0.42],
    [0.59, 0.23],
  ],
  roll: [
    [0, -0.09],
    [0.134, -0.32],
    [0.257, 0.14],
    [0.39, 0.37],
    [0.562, -0.32],
  ],
  knee: [
    [0, 0.4],
    [0.086, 0.93],
    [0.173, 1.84],
    [0.275, 1.32],
    [0.369, 1.03],
    [0.494, -0.09],
    [0.63, 0.38],
  ],
  boot: [
    [0, 0.64],
    [0.058, 0.44],
    [0.161, 1.58],
    [0.252, 1.34],
    [0.391, 1.96],
    [0.52, 0.31],
    [0.63, 0.21],
  ],
  drive: [
    [0, 0.43],
    [0.092, 0.08],
    [0.216, -0.2],
    [0.354, 0.64],
    [0.518, 1.71],
    [0.61, 1.56],
  ],
  heel: [
    [0, 0.77],
    [0.106, 1.34],
    [0.161, 0.87],
    [0.259, 1.52],
    [0.349, 1.55],
    [0.456, 1.86],
    [0.595, 1.43],
  ],
  point: [
    [0, 0.09],
    [0.121, 0.66],
    [0.222, 0.07],
    [0.433, 0.68],
    [0.537, 0.43],
  ],
  reach: [
    [0, -0.47],
    [0.069, 0.29],
    [0.143, 1.19],
    [0.169, 1.07],
    [0.271, 0.79],
    [0.371, -0.31],
    [0.516, -0.63],
  ],
  elbow: [
    [0, 0.55],
    [0.116, 1.21],
    [0.264, 0.7],
    [0.371, 0.74],
    [0.578, 1.13],
  ],
  counter: [
    [0, -0.26],
    [0.11, -1.04],
    [0.227, -0.81],
    [0.331, -0.32],
    [0.529, 1.34],
    [0.62, 1.21],
  ],
});
const pose = {};
export function strideStep(f, p, dt, district) {
  const v = p.vel;
  const near =
    p.ground &&
    !p.skate &&
    !p.land &&
    !p.swing &&
    !p.stun &&
    Math.hypot(v.x, v.z) > 3 &&
    p.floor > 1 &&
    district?.surface &&
    district.surface(p.pos.x + v.x * 0.147, p.pos.z + v.z * 0.147, 0.29) < p.floor - 1.23;
  // The toe spots the edge before the shoulders settle back. Both
  // keep moving if the support disappears mid-stride.
  f.edgeCue = lerp(f.edgeCue || 0, near ? 1 : 0, decay(23, dt));
  f.edgeLoad = lerp(f.edgeLoad || 0, f.edgeCue, decay(38, dt));
  paceChange(f, p, dt);
  // A sloped ridge can briefly lose support and then touch again.
  // Keep the first swing until its residual motion has died away.
  if (f.push && p.ground) f.push.power *= Math.exp(-dt * 24);
  if (
    f.age === dt &&
    f.weight < 0.24 &&
    !p.pass &&
    !p.stun &&
    !p.kick &&
    !p.dash &&
    (!f.push || f.push.power < 0.055 || f.push.age > 0.587)
  ) {
    const activeJump = p.ignition > 0;
    const speed = smooth((f.strideSpeed - 0.9) / 6);
    if (activeJump || speed > 0.04) {
      // The leg recovering past the hip drives the jump. The planted
      // leg opens beneath the departing body and sweeps behind it.
      const step = activeJump && f.run > 0.56;
      const side = step ? (Math.cos(f.gait - 1.08) > 0 ? -1 : 1) : Math.cos(f.gait + 0.19) > 0 ? 1 : -1;
      if (step) f.jumpSide = side;
      f.push = {
        age: 0,
        side,
        power: activeJump ? 1 : speed,
        jump: activeJump,
        gait: f.gait,
        cruise: step ? f.strideSpeed : activeJump ? 0 : 0.394 * f.strideSpeed,
        run: f.run,
      };
    }
  }
  if (f.push) {
    f.push.age += dt;
    if (f.push.age > 0.875) f.push = null;
  }
}

// The knee under the belt bends before the ledge. Keep the wrists
// back until the body clears the front boot.
export function stepDown(m, f) {
  loadStride(m, f);
  const w = f?.edgeLoad;
  if (!w || w < 0.001) return;
  const { hips, spine, chest } = m.bones;
  const side = Math.sin(f.gait);
  hips.position.y -= 0.118 * w;
  hips.position.z += 0.055 * w;
  joint(hips, w * 0.73, 0.59, -0.29 * side, 0.044 * side);
  joint(spine, w * 0.62, 0.057, 0.23 * side, -0.15 * side);
  joint(chest, w * 0.64, 0.093, 0.19 * side, 0.079 * side);
  for (const b of m.sides) {
    const lead = 0.5 + 0.5 * b.s * side;
    armPose(
      b,
      w * 0.71,
      -0.715 - 0.31 * lead,
      0.61 + 0.14 * lead,
      0.39 - 0.24 * lead,
      0.13,
      -0.2,
      1.25,
      0.22 + 0.06 * lead,
    );
  }
}

export function pushOff(m, f) {
  const lift = f.push;
  if (!lift) return;
  const t = lift.age,
    s = lift.side;
  const { power, pitch, twist, roll, knee, boot, drive, heel, point, reach, elbow, counter } = departure(
    t,
    pose,
  );
  const free = lift.power * (1 - f.pull) * (1 - f.burst) * (1 - f.unplant * smooth(f.landing / 0.12));
  const w = power * free;
  if (free < 0.001) return;
  const { hips, spine, chest, neck, head } = m.bones;
  const carry = lift.jump ? smooth((lift.run - 0.069) / 0.425) : 1;
  const rise = w * (1 - carry);
  // The near shin was already swinging forward over the tiles.
  // Carry it through the normal extension of the airborne knee.
  const step = lift.jump ? 0 : smooth(t / 0.054) * (1 - smooth((t - 0.081) / 0.083));
  const press = carry * smooth(t / 0.093) * (1 - smooth((t - 0.288) / 0.17));
  const hang = (lift.jump ? 0 : 0.213) + 0.16 * press;
  const fold = smooth(t / 0.217) * (1 - smooth((t - 0.312) / 0.181));
  joint(hips, w, pitch + hang, twist * s, roll * s);
  joint(spine, w, 0.081 + 0.09 * fold + 0.11 * press, -0.68 * twist * s, -0.46 * roll * s);
  joint(chest, w, -0.166 + 0.13 * fold, -0.95 * twist * s, -0.28 * roll * s);
  joint(neck, w, -0.24 * pitch - 0.08 - 0.17 * press, 0.23 * twist * s, -0.09 * roll * s);
  joint(head, w, -0.41 * pitch - 0.11 * fold - 0.16 * press, 0.34 * twist * s, -0.11 * roll * s);
  for (const b of m.sides) {
    if (b.s === s) {
      legs(b, w, knee + 1.19 * step, boot + 0.437 * step, 0.19 + 0.11 * fold, point, -0.21 + 0.17 * step);
      if (rise)
        armPose(
          b,
          rise,
          counter,
          0.67 + 0.29 * fold,
          0.37 + 0.49 * fold,
          0.14,
          -0.19,
          1.36,
          0.13 - 0.32 * fold,
        );
    } else {
      legs(b, w, drive, heel, 0.13 + 0.13 * fold, 0.3 + 0.53 * fold - 0.16 * point, -0.13);
      if (rise)
        armPose(
          b,
          rise,
          reach,
          0.47 + 0.14 * fold,
          elbow,
          0.13,
          -0.34,
          0.63 + 0.54 * point,
          -0.32 + 0.55 * point,
          -0.11,
        );
    }
  }
  // Running past an eave is still a stride. As each knee takes
  // the lead let that elbow float up, outside the hip ports.
  // The hands never reach for the hook or thrust the swords.
  const coast = carry * free * smooth(t / 0.081) * (1 - smooth((t - 0.582) / 0.293));
  if (!coast) return;
  for (const b of m.sides) {
    const lead = b.s * s * (1 - 2 * smooth((t - 0.184) / 0.27));
    const sweep = 0.5 + 0.5 * lead;
    const brake = smooth((t - 0.52) / 0.35);
    armPose(
      b,
      coast,
      -0.767 - 0.19 * sweep + 0.054 * fold + 0.15 * brake,
      0.673 - 0.161 * sweep + 0.09 * fold + 0.135 * brake,
      0.527 - 0.198 * sweep,
      0.148 - 0.08 * sweep,
      -0.186,
      1.18 + 0.14 * sweep,
      0.236 - 0.083 * sweep,
      0.11 - 0.14 * sweep,
    );
  }
}

export function leaveSurface(hips, f, free) {
  const lift = f?.push;
  if (!lift?.jump) return;
  // The controller responds on the input tick. Absorb the first few
  // centimetres in the legs while the upper body is still rising.
  const w = lift.power * free * smooth(lift.age / 0.048) * (1 - smooth((lift.age - 0.05) / 0.118));
  hips.position.y -= 0.145 * w;
  hips.position.z += 0.076 * w;
}
