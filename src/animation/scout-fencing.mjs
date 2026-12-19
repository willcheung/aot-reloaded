import { joint, armPose } from "./articulation.mjs";
import { motionTrack } from "./tracks.mjs";
import { setAnkle } from "./acrobatics.mjs";
import { lerp, smooth } from "../shared.mjs";
import { strikeDuration } from "../game/flight.mjs";

// Seconds from the start of an untethered cut. Blade contact is at 158 ms.
// Push from the rear leg, send the hand first, land on the front heel, then
// finish the cut as the knee and the back arm check forward momentum.
const motion = motionTrack({
  enter: [
    [0, 0],
    [0.02, 0.059, 6.03],
    [0.05, 0.332, 9.88],
    [0.1, 0.788, 6.66],
    [0.13, 0.955, 4.6],
    [0.15, 1],
  ],
  follow: [
    [0, 0],
    [0.118, 0],
    [0.164, 0.12],
    [0.222, 1],
    [0.262, 0.92],
    [0.405, 0],
  ],
  cross: [
    [0, 0],
    [0.066, 0.03],
    [0.161, 0.99],
    [0.2, 1],
    [0.224, 0.77],
    [0.287, 0],
  ],

  high: [
    [0, 0.23],
    [0.049, 0.45],
    [0.093, 0.85],
    [0.139, 1.29],
    [0.199, 1.13],
    [0.251, 0.92],
    [0.332, 0.67],
    [0.43, 0.18],
  ],
  low: [
    [0, 0.16],
    [0.052, 0.19],
    [0.096, 0.31],
    [0.141, 1.19],
    [0.176, 1.46],
    [0.225, 1.39],
    [0.3, 1.12],
    [0.384, 0.43],
    [0.47, 0.26],
  ],
  trace: [
    [0, 0.16],
    [0.067, 0.08],
    [0.16, -0.13],
    [0.226, -0.36],
    [0.257, -0.29],
    [0.329, -0.1],
    [0.456, 0.12],
  ],
  raise: [
    [0, 0.07],
    [0.074, 0.06],
    [0.139, 0.165],
    [0.202, 0.016],
    [0.251, -0.18],
    [0.31, -0.095],
    [0.401, 0.24],
  ],

  turn: [
    [0, 0.02],
    [0.076, 0.35],
    [0.14, 0.03],
    [0.218, -0.52],
    [0.271, -0.63],
    [0.364, -0.29],
    [0.48, -0.03],
  ],
  brace: [
    [0, 0],
    [0.081, 0.61],
    [0.191, 1],
    [0.251, 0.96],
    [0.36, 0.36],
    [0.44, 0],
  ],
  drive: [
    [0, 0],
    [0.024, -0.014],
    [0.098, 0.086],
    [0.152, 0.201],
    [0.205, 0.278],
    [0.251, 0.266],
    [0.339, 0.078],
    [0.428, 0],
  ],
  reach: [
    [0, 0],
    [0.061, 0.31],
    [0.15, 0.99],
    [0.189, 0.975],
    [0.27, 0.58],
    [0.362, 0.34],
    [0.48, 0],
  ],
  sweep: [
    [0, 0.03],
    [0.097, 0.02],
    [0.144, 0.27],
    [0.201, 0.87],
    [0.253, 1],
    [0.339, 0.61],
    [0.45, 0.21],
  ],
  elbow: [
    [0, 0.72],
    [0.07, 1.11],
    [0.148, 0.34],
    [0.186, 0.23],
    [0.255, 0.46],
    [0.35, 0.99],
    [0.47, 0.77],
  ],
  edge: [
    [0, 0.21],
    [0.072, 0.79],
    [0.123, 0.43],
    [0.193, -0.36],
    [0.244, -0.46],
    [0.337, -0.13],
    [0.46, 0.02],
  ],
  step: [
    [0, 0],
    [0.025, 0],
    [0.113, 0.69],
    [0.154, 1],
    [0.254, 1],
    [0.409, 0],
  ],
  lift: [
    [0, 0],
    [0.029, 0],
    [0.094, 1],
    [0.155, 0],
    [0.241, 0],
    [0.321, 0.83],
    [0.405, 0],
  ],
});
const pose = {};

function lunge(m, a, amount, stance, run, yaw) {
  const s = a.dir;
  const w = stance * amount;
  const {
    enter,
    follow,
    cross,
    high,
    low,
    trace,
    raise,
    turn: coil,
    brace,
    drive,
    reach,
    sweep,
    elbow,
    edge,
    step,
    lift,
  } = motion(a.age, pose);
  const { hips, spine, chest, neck, head } = m.bones;
  // A running cut uses the same shoulder sequence over the normal stride.
  // Avoid stepping forward twice as a moving player comes to a stop.
  const still = (1 - run) * (1 - smooth((a.speed - 0.43) / 5));
  const rising = s === -1;
  const turn = coil * (1 - 0.41 * run);
  const guide = rising ? low + 0.56 * follow : high;
  const sweepOff = (rising ? 0.35 : 0.127) + 0.291 * run;

  const front = w * still;
  // Advance the hips in the direction of the stroke. The controller
  // stays at the rear heel so recovery returns to the starting guard.
  const x = s * (-0.042 + 0.089 * brace);
  const z = drive * 1.72;
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  hips.position.x = lerp(hips.position.x, x * cos + z * sin, front);
  hips.position.z = lerp(hips.position.z, z * cos - x * sin, front);
  hips.position.y = lerp(hips.position.y, hips.userData.rest.y - 0.04 - 0.171 * brace, front);
  joint(
    hips,
    w,
    0.071 + 0.12 * brace + 0.185 * run,
    yaw + s * (0.52 * turn - 0.05),
    s * (0.17 * turn - 0.058),
  );
  joint(spine, w, 0.052 + 0.06 * brace, s * 0.51 * turn, -s * 0.12 * turn);
  joint(chest, w, -0.052 + 0.085 * brace, s * (0.77 * turn + 0.09), s * (0.091 - 0.23 * sweep));
  joint(neck, w, -0.064 - 0.136 * brace, -s * 0.77 * turn, s * 0.04);
  joint(head, w, -0.053 - 0.029 * brace, -s * 0.86 * turn, -s * 0.065);
  // Complete the foot plant before committing full body weight and
  // leave the sole there until the pelvis has started its return.
  const sole = still * stance * (1 - (1 - amount) ** 6);
  // Give the hand time to come up from behind the runner's back.
  // Carry the elbow and guard out around the reel on the way past it.
  const arm = Math.min(w, stance * enter);
  const around = run * (1 - reach);
  for (const b of m.sides) {
    const lead = b.s === s;
    if (lead) {
      armPose(
        b,
        arm,
        guide + 0.12 * run + 0.19 * around,
        0.68 - 0.55 * reach + 0.06 * sweep + 0.32 * run * sweep + 0.88 * around,
        elbow - 0.096 * edge,
        (rising ? raise : trace) + 0.45 * around + 0.32 * run * sweep - cross * sweepOff,
        -0.24 + 0.31 * sweep,
        0.68 - 0.39 * reach + 0.11 * around,
        (rising ? 0.11 : -0.19) - 0.07 * edge + 0.29 * sweep,
        0.078,
      );
    } else {
      armPose(
        b,
        arm,
        -0.245 - 0.83 * reach + 0.12 * turn,
        0.74 + 0.115 * brace + 0.044 * run,
        0.566 - 0.26 * reach,
        0.11,
        -0.26,
        1.29 - 0.29 * reach,
        0.11 - 0.26 * reach,
        0.13,
      );
    }
    if (sole < 0.001) continue;
    if (lead) {
      setAnkle(
        m,
        b,
        sole,
        0.148 + 0.032 * step,
        0.127 + 0.062 * lift,
        0.025 * s + 0.746 * step,
        0.36,
        yaw,
        -0.14 * lift,
        0.14 - 0.073 * step,
      );
    } else {
      // Rotate round the heel. A stationary rear ankle would drag the
      // sole sideways by the width of the boot as the toe turns out.
      const toe = 0.14 + 0.77 * brace;
      const width = 0.148 + 0.041 * (Math.sin(toe) - Math.sin(0.14));
      const depth = -0.025 * s + 0.041 * (Math.cos(toe) - Math.cos(0.14));
      setAnkle(m, b, sole, width, 0.127, depth, 0.43 + 0.51 * brace, yaw, 0, toe);
    }
  }
}

export function freeCut(a) {
  return a?.ground && !a.zone && !a.locked && a.move === "strike" && a.duration === strikeDuration;
}

export function fence(m, f, stance, run, yaw, enter, leave) {
  const incoming = freeCut(f.action) ? enter : 0;
  const outgoing = freeCut(f.outgoing) ? leave : 0;
  const lead = 1 - 0.51 * run;
  if (outgoing) lunge(m, f.outgoing, outgoing * (1 + lead * (1 - outgoing)), stance, run, yaw);
  if (incoming) lunge(m, f.action, incoming * (1 + lead * (1 - incoming)), stance, run, yaw);
}
