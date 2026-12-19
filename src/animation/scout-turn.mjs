// The pivot and the passing leg have different jobs. Keep the ball of
// the support foot at its mark as the ankle sweeps round it. Bring the
// other knee past the belt so the first step out can open into a run.
import { clamp, deltaAngle, lerp, smooth } from "../shared.mjs";
import { armPose, joint } from "./articulation.mjs";
import { setAnkle } from "./acrobatics.mjs";
import { rollOverToe, soleLength } from "./scout-sole.mjs";

export function loadTurn(m, t) {
  if (!t?.load) return;
  const { hips, spine, chest, neck, head } = m.bones;
  const side = Math.sign(t.arc),
    w = t.load;
  const exit = smooth((t.poseTime - t.brake + 0.04) / 0.119);
  // Bend under the swords. Look down the new lane as the chest
  // unwinds, a little before the belt and the recovering heel.
  hips.position.y = lerp(hips.position.y, hips.userData.rest.y - 0.295 + 0.118 * exit, w);
  hips.position.x = lerp(hips.position.x, -side * (0.058 - 0.047 * exit), w);
  joint(hips, w, 0.528 + 0.189 * exit, 0.066 * side, 0.183 * side);
  joint(spine, w, 0.173, -0.159 * side, -0.073 * side);
  joint(chest, w, 0.127 + 0.031 * exit, -0.094 * side, 0.058 * side);
  joint(neck, w, -0.443 - 0.104 * exit, -0.116 * side);
  joint(head, w, -0.413 - 0.079 * exit, -0.134 * side);
  for (const b of m.sides) {
    const outer = side * b.s;
    armPose(
      b,
      w,
      -0.715 + 0.226 * exit - 0.048 * outer,
      0.557 + 0.039 * outer,
      0.257 - 0.042 * outer,
      0.083,
      -0.175,
      1.41,
      0.569 + 0.064 * exit,
      -0.08 - 0.052 * outer,
    );
  }
}

const boot = {};
export function turnBoot(m, b, p, stance, yaw) {
  if (!stance) return;
  const f = p.flightState;
  if (f.setoff) firstStep(m, b, p, stance, yaw, f.setoff);
  else if (f.cutback) pivotBoot(m, b, p, stance, yaw);
  if (f.gatherStep) gatherBoot(m, b, p, stance, yaw);
}

// Close the stance around the predicted stop or push off again if
// the input changed direction. The old support leaves last.
function gatherBoot(m, b, p, stance, yaw) {
  const f = p.flightState,
    stop = f.gatherStep;
  const a = stop.release ?? stop.age,
    first = stop.first === b.s;
  const mark = stop.marks[b.s > 0 ? 1 : 0];
  const running = stop.redirect;
  const facing = stop.frame ?? f.yaw;
  const reach = running
    ? first
      ? smooth(a / (0.075 + stop.hold))
      : 0
    : smooth((a - (first ? 0 : 0.042)) / (first ? 0.116 : 0.153));
  const w =
    stance * stop.weight * smooth(a / 0.023) * (running && !first ? 1 - smooth((a - 0.062) / 0.084) : 1);
  if (!w) return;
  const push = first ? 0 : smooth(a / 0.064) * (1 - smooth((a - 0.065) / 0.084));
  let lift = mark.lift * (1 - reach) + (first ? 0.094 : 0.126) * 4 * reach * (1 - reach);
  const across = 0.164 * b.s,
    along = running ? 0.18 : 0.115 + b.s * 0.025;
  const c = Math.cos(stop.yaw),
    s = Math.sin(stop.yaw);
  const dx = lerp(mark.x, stop.x - across * c + along * s, reach) - (stop.beltX ?? p.pos.x);
  const dz = lerp(mark.z, stop.z - across * s - along * c, reach) - (stop.beltZ ?? p.pos.z);
  const out = lerp(clamp(b.s * deltaAngle(mark.heading, facing), -0.45, 0.72), 0.14, reach);
  const flex = lerp(mark.flex, 0, reach) + 0.238 * push;
  b.toeFlex = lerp(b.toeFlex, flex, w);
  if (b.forefoot) b.forefoot.rotation.x = -b.toeFlex;
  let width = -b.s * (dx * Math.cos(facing) + dz * Math.sin(facing));
  let ahead = dx * Math.sin(facing) - dz * Math.cos(facing);
  if (running) {
    if (first) {
      lift += 0.177 * smooth((a - stop.hold - 0.116) / 0.078);
      width = Math.max(0.096, width);
    } else {
      const pick = smooth((a - 0.013) / 0.069);
      lift = lerp(lift, 0.334, pick);
      width = lerp(Math.max(0.11, width), 0.142, pick);
      ahead = lerp(ahead, -0.364, pick);
    }
  }
  pressToe(m, b, w, yaw, width, ahead, out, lerp(mark.pitch, 0, reach) + 0.43 * push, flex, lift);
}

function pivotBoot(m, b, p, stance, yaw) {
  const f = p.flightState,
    t = f.cutback;
  const weight = b.s === t.side ? t.grip : t.load * smooth((t.poseTime - 0.025) / 0.051);
  if (weight < 0.001) return;
  const w = weight * stance;
  const drive = smooth((t.poseTime - t.brake + 0.024) / 0.11);
  const lift = smooth((t.poseTime - t.brake - 0.046) / 0.07);
  const flex = b.s === t.side ? drive * 0.34 : 0;
  b.toeFlex = lerp(b.toeFlex, flex, w);
  if (b.forefoot) b.forefoot.rotation.x = -b.toeFlex;
  if (b.s !== t.side) {
    setAnkle(
      m,
      b,
      w,
      0.229 - 0.098 * drive,
      0.405 + 0.114 * drive + 0.32 * (1 - w),
      -0.417 + 0.816 * drive + 0.19 * (1 - w),
      0.29,
      yaw,
      (1.074 - 0.998 * drive) * (0.43 + 0.57 * w),
      0.143,
    );
    return;
  }
  const height = 0.19 * lift + 0.148 * (1 - t.grip) + 0.035 * smooth((1 - t.grip) / 0.14);
  pinToe(
    m,
    b,
    w,
    t.bearing ?? f.yaw,
    yaw,
    t.plantX - t.beltX,
    t.plantZ - t.beltZ,
    0.142 + 0.172 * drive,
    0.61 * drive,
    flex,
    height,
  );
}

// A sprint from rest has a support foot on the street already. Hold
// that point while the other leg opens into the chosen lane, then pivot
// over the new toe as the trailing foot rises.
function firstStep(m, b, p, stance, yaw, t) {
  const f = p.flightState,
    a = t.poseTime,
    s = b.s;
  const front = s === t.side;
  const place = front ? smooth(a / 0.086) : 0;
  const out = smooth((a - (front ? 0.112 : 0.05)) / (front ? 0.055 : 0.071));
  const w = t.fade * stance * smooth(a / 0.017) * (1 - out);
  if (w < 0.001) return;
  const swing = 4 * place * (1 - place);
  const roll = smooth((a - (front ? 0.093 : 0.021)) / (front ? 0.067 : 0.056));
  const advance = 0.475 + 0.108 * smooth(Math.abs(t.arc) / 2.54);
  // The standing guard has one boot slightly ahead of the other.
  const across = s * 0.156 + 0.013,
    along = 0.115 - s * 0.017;
  const x =
    t.x -
    t.beltX +
    lerp(
      -across * Math.cos(t.from) + along * Math.sin(t.from),
      -s * 0.16 * Math.cos(t.target) + advance * Math.sin(t.target),
      place,
    );
  const z =
    t.z -
    t.beltZ +
    lerp(
      -across * Math.sin(t.from) - along * Math.cos(t.from),
      -s * 0.16 * Math.sin(t.target) - advance * Math.cos(t.target),
      place,
    );
  const lift = 0.169 * swing + (front ? 0.14 : 0.342) * out;
  const flex = 0.32 * roll;
  b.toeFlex = lerp(b.toeFlex, flex, w);
  if (b.forefoot) b.forefoot.rotation.x = -b.toeFlex;
  pinToe(m, b, w, t.bearing ?? f.yaw, yaw, x, z, 0.14, 0.61 * roll - 0.17 * swing, flex, lift);
}

function pinToe(m, b, w, facing, yaw, dx, dz, out, pitch, flex, lift) {
  const c = Math.cos(facing),
    s = Math.sin(facing);
  pressToe(m, b, w, yaw, -b.s * (dx * c + dz * s), dx * s - dz * c, out, pitch, flex, lift);
}

function pressToe(m, b, w, yaw, wide, forward, out, pitch, flex, lift) {
  const scale = m.root.scale.y;
  const z = forward / scale;
  boot.z = -soleLength;
  boot.y = 0.129;
  boot.pitch = pitch;
  rollOverToe(boot, flex, 1);
  const width = wide / scale + boot.z * Math.sin(out);
  setAnkle(m, b, w, width, boot.y + lift, z + boot.z * Math.cos(out), 0.327, yaw, boot.pitch, out, 0.015);
}
