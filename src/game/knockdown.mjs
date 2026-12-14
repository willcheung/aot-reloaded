import { buildGiant } from "../characters/giant.mjs";
import { scoutPose } from "../animation/motion.mjs";
import { startFall } from "../animation/fall.mjs";
import { pilotMotion } from "../animation/acrobatics.mjs";
import { V, pi } from "../shared.mjs";
import { castSilk, drape } from "../animation/drape.mjs";
import { Quaternion } from "three";

// Carry momentum through a lethal hit. Sample the last live pose so the
// scout doesn't snap to a standing pose before leaving the cable.
export function knockDown(g) {
  const p = g.p,
    yaw = pi - p.yaw;
  const scout = buildGiant({ id: "rider", hp: 0 }, -1, p.pos.x, p.pos.z, yaw);
  scout.pos.copy(p.pos);
  scout.vel.copy(p.vel);
  scout.model.root.position.copy(p.pos);
  let wind;
  scout.model.scarf = (...state) => {
    wind = state;
  };
  for (const side of scout.model.sides) side.blade = { quaternion: new Quaternion() };
  scoutPose(scout.model, g.time, p.releaseMotion ?? pilotMotion(p));
  scout.model.root.updateMatrixWorld(true);
  // A reaction above the pelvis imparts torque as well as linear speed.
  const kick = new V(p.vel.x, 0, p.vel.z).clampLength(0, 3.8);
  if (kick.lengthSq() < 0.1) kick.set(1.7, 0, 1.2);
  g.down = startFall(g, scout, kick);
  castSilk(g.down, wind, p.vel);
  p.cable = "";
  p.ready = p.precision = p.ground = false;
  p.intent = p.swing = p.boost = p.air = 0;
  p.pass = null;
  g.emit("down", p.pos);
}
export function followFall(g) {
  const { p, down: b } = g;
  drape(b, g.district);
  p.pos.copy(b.hip.p);
  p.floor = Math.min(b.hip.p.y, g.district.surface(p.pos.x, p.pos.z, 0));
  p.pos.y = Math.max(p.floor, b.hip.p.y - 0.76);
  p.vel.copy(b.hip.v);
  const contact = b.core.some((a) => b.age - a.lastTouch < 0.06 && a.normal.y > 0.32);
  if (contact && !b.firstLanding) {
    b.firstLanding = b.age;
    g.emit("land", b.hip.p, 1);
  }
  // A wall scrape can precede a much longer drop into the street.
  if (b.still || (contact && b.age - b.firstLanding > 0.52 && p.vel.length() < 2.8) || b.age > 4.2)
    g.end("lost");
}
