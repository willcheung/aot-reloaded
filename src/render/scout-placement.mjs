import { pilotMotion } from "../animation/acrobatics.mjs";
import { scoutPose } from "../animation/scout-pose.mjs";
import { smooth } from "../shared.mjs";

// The octagonal ridge cap stands above both pitched faces. Continue its
// outer bevel to the tiles to roll a sole over the narrow vertical edge.
function ridge(plane, x, z) {
  const dx = Math.abs(plane.dx + x),
    dz = Math.abs(plane.dz + z);
  const across = plane.pitchX > plane.pitchZ ? dx : dz;
  if (across > 0.29) return 0;
  const pitch = Math.max(plane.pitchX, plane.pitchZ);
  const cap = 0.055 + Math.min(0.158 - across * (Math.SQRT2 - 1), (0.158 - across) * (Math.SQRT2 + 1));
  const tile = plane.tileFace - pitch * across;
  return Math.max(0, cap - tile) * plane.tileContact;
}

function tilePlane(plane) {
  if (!plane?.tileSlope) return plane;
  const ratio = 1 - plane.tileSlope;
  return { ...plane, pitchX: plane.pitchX * ratio, pitchZ: plane.pitchZ * ratio };
}

// A stationary capsule can stop 29 cm past a wall. Keep the resting
// stance on the visible eave without moving the harness or a running step.
function inset(offset, half) {
  return -Math.sign(offset) * Math.min(0.19, Math.max(0, Math.abs(offset) + 0.212 - half));
}

// Keep the controller, combat sockets and replay path in world space.
// Move the render rig and its contact plane together before solving the
// boots, swords and hip-mounted launchers. A seek needs no previous draw.
export function placeScout(hero, p, time) {
  const root = hero.root;
  root.position.copy(p.pos);
  root.rotation.set(0, Math.PI - p.yaw, 0);
  const motion = pilotMotion(p);
  const ground = motion.flightState?.footing;
  if (ground?.tileLift) {
    root.position.y += ground.tileLift;
    motion.pos = root.position;
    motion.surface += ground.tileLift;
    motion.floor += ground.tileLift;
    const tileContact = smooth(ground.tileLift / 0.05);
    const footing = {
      ...tilePlane(ground),
      previous: tilePlane(ground.previous),
      ridge,
      tileContact,
      insetX: tileContact * inset(ground.dx, ground.tileX),
      insetZ: tileContact * inset(ground.dz, ground.tileZ),
    };
    motion.flightState = { ...motion.flightState, footing };
  }
  scoutPose(hero, time, motion);
}
