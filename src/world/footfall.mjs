import { V, clamp } from "../shared.mjs";
import { pawFloor } from "../characters/claw-shape.mjs";
import { ballDistance } from "../characters/foot-shape.mjs";

const heel = new V(),
  toe = new V(),
  rim = new V();

// Keep the pressure in the simulation. Replaying a step without drawing
// the intermediate frames must leave the same dent in the broken tiles.
function leavePrint(district, lock, radius) {
  const prior = lock.print;
  if (
    prior &&
    prior.a.distanceToSquared(heel) < 0.08 * radius * radius &&
    prior.b.distanceToSquared(toe) < 0.08 * radius * radius
  ) {
    prior.last = district.clock;
    return;
  }
  // At most one impression per patch of loose material, even if a
  // stationary foot shifts weight many times during a long duel.
  const marks = (district.footprints ??= new Map());
  const key = Math.round(heel.x * 2) * 4096 + Math.round(heel.z * 2);
  const mark = { a: heel.clone(), b: toe.clone(), radius, at: district.clock, last: district.clock };
  lock.print = mark;
  marks.set(key, mark);
}

// A knee or hand sliding over a street carries loose grit along its path.
// Score the loose tiles with the same swept pad used for a foot plant.
export function skidMark(g, body) {
  const { at, normal, home, drift, pad, radius, speed } = body.scrape;
  body.scrape = null;
  body.nextScrape = body.age + 0.14;
  if (g.district.changed?.size && (!home || g.district.block(home).stage >= 2)) {
    heel.copy(at).addScaledVector(drift, -0.09);
    toe.copy(at);
    leavePrint(g.district, pad, radius);
  }
  g.emit("scuff", at, clamp(speed / 21, 0.26, 0.68), body.e.id, {
    heel: true,
    secondary: true,
    material: g.forest ? "leaves" : "stone",
    home,
    normal,
    drift,
    radius,
  });
}

function press(g, e, side, front) {
  const bone = front ? side.hand : side.toes || side.foot;
  const lock = e.pose.steps[bone.name];
  if (!lock) return;
  const h = e.h,
    stone = lock.stone;
  if (!stone && !lock.loaded && !lock.planted && !e.walk) return;
  let gap;
  if (e.low) {
    heel.setFromMatrixPosition(bone.matrixWorld);
    heel.y = pawFloor(e.model, side, front);
    toe.copy(heel);
    gap = heel.y - (stone?.height || 0);
  } else {
    const reach = ballDistance(e.model) * 1.25;
    heel.set(0, -bone.userData.ref.y, 0).applyMatrix4(bone.matrixWorld);
    toe.set(0, -bone.userData.ref.y, reach).applyMatrix4(bone.matrixWorld);
    const slope = (stone?.pivot || 0) * reach * e.model.root.scale.y;
    gap = Math.min(heel.y, toe.y - slope) - (stone?.height || 0);
  }
  if (gap > h * 0.012) {
    lock.loaded = false;
    lock.print = null;
    lock.lifted = true;
  }
  if (gap > h * 0.0035) return;
  const radius = h * (front ? 0.066 : e.low ? 0.05 : 0.035);
  if (stone && stone.height > 0.055) leavePrint(g.district, lock, radius);
  if (lock.loaded) return;
  lock.loaded = true;
  // Only the arrival of a previously lifted pad kicks up grit. Resting
  // feet, a new spawn and a missing contact during a leap are silent.
  if (
    !lock.lifted ||
    e.walk < 0.2 ||
    !g.emit ||
    (!stone && (e.normal || ((e.pose.run || 0) < 0.22 && e.id !== "colossal")))
  )
    return;
  const power = clamp(h * 0.013 + (e.pose.run || 0) * 0.37 + (stone?.height ? 0.18 : 0), 0.23, 1);
  rim.lerpVectors(heel, toe, 0.29);
  rim.x += radius * side.s * Math.cos(e.yaw) * 0.72;
  rim.z -= radius * side.s * Math.sin(e.yaw) * 0.72;
  g.emit("scuff", rim, power, e.id, {
    heel: true,
    material: g.forest ? "leaves" : "stone",
    secondary: true,
    radius,
    normal: new V(0, 1, 0),
    drift: e.vel.clone().setY(0).clampLength(0, 12),
  });
}

export function footfall(g, e) {
  if (!e.pose.steps || !g?.district || e.fall) return;
  if (!g.district.changed?.size && (e.normal || ((e.pose.run || 0) < 0.1 && e.id !== "colossal"))) return;
  for (const side of e.model.sides) {
    press(g, e, side, false);
    if (e.low) press(g, e, side, true);
  }
}
