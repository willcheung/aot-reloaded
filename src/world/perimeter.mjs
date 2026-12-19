// The half-buried masonry around the old square is part of the map,
// including each stone's original tilt. Keep the same placements in
// the instanced batch and in the contact solver, even without a renderer.
import { Box3, Euler, Matrix4, Quaternion } from "three";
import { V, random, tau } from "../shared.mjs";
import { nearby } from "./ward.mjs";
import { houseContact } from "../animation/contact.mjs";

export const perimeterStart = 53;
let stones;
export function perimeter() {
  if (stones) return stones;
  const roll = random(3491286109);
  const transform = new Matrix4();
  const homes = new Set(),
    normal = new V(),
    square = { arena: true };
  stones = [];
  for (let i = 0; i < 480; i++) {
    const yaw = roll() * tau,
      radius = 57 + roll() * 24,
      h = 0.49 + roll() ** 2 * 5;
    const color = roll() < 0.6 ? 0x99806b : 0xa8a299,
      w = 1.3 + roll() * 2.7,
      d = 1 + roll() * 2,
      pitch = roll();
    const start = new V(radius * Math.sin(yaw), h * 0.21, radius * Math.cos(yaw));
    const rot = new Quaternion().setFromEuler(new Euler(pitch, yaw, 0, "YXZ"));
    const size = new V(w, h, d).multiplyScalar(0.5);
    const box = new Box3(size.clone().negate(), size.clone()).applyMatrix4(
      transform.makeRotationFromQuaternion(rot).setPosition(start),
    );
    // A handful of decorative stones were built into distant walls.
    // Keep them mortared in place instead of expelling them on release.
    const r = Math.min(1.19, Math.min(size.x, size.z) + 0.12);
    nearby(start.x - r, start.z - r, start.x + r, start.z + r, homes, square);
    let anchored = false;
    for (const home of homes)
      if (houseContact(home, start, r, normal) > 0) {
        anchored = true;
        break;
      }
    const part = { type: "masonry", start, rot, size, box, yaw, pitch, color, radius: r };
    stones.push({ kind: "masonry", id: i, box, chunks: [part], anchored });
  }
  return stones;
}
