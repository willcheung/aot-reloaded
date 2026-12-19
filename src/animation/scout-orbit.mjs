// Two stages in one manoeuvre. The harness leads a hooked turn.
// A forward flip after release has its own clock and can overlap it.
import { V, smooth } from "../shared.mjs";
import { armPose } from "./articulation.mjs";
import { stepSpring } from "./spring.mjs";
import { motionTrack } from "./tracks.mjs";

const turn = motionTrack({
  hip: [
    [0.154, 0],
    [0.446, 1],
    [0.52, 1],
    [1.04, 0],
  ],
  elbow: [
    [0.222, 0],
    [0.567, 1],
    [0.633, 1],
    [1.108, 0],
  ],
  reach: [
    [0.415, 0],
    [0.837, 1],
    [1.147, 0],
  ],
  wrist: [
    [0.735, 0],
    [0.967, 1],
    [0.97, 1],
    [1.224, 0],
  ],
});
const guide = {},
  goal = new V();

export function stepOrbit(a, f, p, fast, dt) {
  // Only fold the outside elbow on a sustained oblique pull. Let
  // a straight run-in, a shoulder skim or a dive keep its own line.
  const pull =
    p.cable === "titan"
      ? fast *
        smooth((Math.abs(f.sidePull) - 0.15) / 0.47) *
        smooth(a.guard / 0.53) *
        (1 - a.close) *
        (1 - a.edge.value.x) *
        (1 - a.dive)
      : 0;
  if (pull) {
    turn(f.lineAge, guide);
    goal.set(guide.hip, guide.elbow, guide.reach).multiplyScalar(pull);
  } else goal.setScalar(0);
  const reel = stepSpring(a.orbit, goal, dt);

  // Keep the edge and the leg clear of the line. Lengthen from the
  // hip before the ankle passes a shoulder. Float the inside wrist
  // around the wire as the arm opens, independently of the elbow.
  const brush = p.brush || 0;
  const edge = stepSpring(a.edge, goal.set(brush, a.edge.value.x, pull ? pull * guide.wrist : 0), dt);
  a.skim = edge.x;
  return reel;
}

// Hilt positions follow the shoulder, elbow, then forearm rotation.
// Keep each pose in the arm's rest frame so both directions use the
// same swing and we can redirect through a fractional weight.
export function turnBlades(b, w, a, near, trail, stretch) {
  // On the way out of a tuck, clear one blade over the high hip
  // while keeping the other hand tucked beneath the ribs.
  const fly = near * stretch;
  const gather = (1 - near) * a.open * (1 - a.tuck);
  if (fly) armPose(b, w * fly, -1.37, 1.168, 0.303, 0.68, -0.69, 1.047, 0.539, -0.352);
  if (gather) armPose(b, w * gather, -1.368, 0.843, 1.591, -0.157, 0.422, 1.172, 0.655, -0.048);

  const fold = trail * a.orbit.value.y;
  const reach = (1 - trail) * a.orbit.value.z;
  const lift = (1 - trail) * a.edge.value.z;
  if (fold > 0.0001) armPose(b, w * fold, 0.397, 1.469, 1.938, 0.643, 0.385, 1.272, 0.595, 0.127);
  if (reach > 0.0001) armPose(b, w * reach, -0.963, 0.685, 0.79, 0.682, 0.318, 1.608, 0.655, 0.453);
  if (lift > 0.0001) armPose(b, w * lift, -0.942, 1.65, 0.764, 0.21, -0.197, 0.608, -0.164, 0.524);
}
