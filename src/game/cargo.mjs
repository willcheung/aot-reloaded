import { Euler, Matrix4, Quaternion } from "three";
import { V, pi, random, smooth, clamp } from "../shared.mjs";
import { market } from "../world/market.mjs";
import { nearby, topAt } from "../world/ward.mjs";
import { houseContact } from "../animation/contact.mjs";

const point = new V(),
  vel = new V(),
  direction = new V(),
  n = new V(),
  up = new V(0, 1, 0);
const rot = new Matrix4(),
  turn = new Quaternion(),
  close = new Set();

// The broad boxes also include empty space under the awnings. Require
// contact with one of the actual counters, posts or pieces of canvas.
function strike(g, body, item) {
  for (const c of body.contacts) {
    point.lerpVectors(c.a.p, c.b.p, c.t);
    if (item.box.distanceToPoint(point) > c.r) continue;
    const hit = item.chunks.find((part) => part.box.distanceToPoint(point) < c.r);
    if (!hit) continue;
    vel.lerpVectors(c.a.v, c.b.v, c.t);
    if (vel.lengthSq() < 0.9 && body.age < 0.07) continue;
    const power = clamp(vel.length() / 15, 0.24, 1.32);
    direction.subVectors(hit.start, point).setY(0).normalize();
    direction.addScaledVector(n.copy(vel).setY(0).normalize(), 0.73);
    if (direction.lengthSq() < 0.0001) direction.set(1, 0, 0);
    direction.normalize();
    shatter(g, item, hit, power, body.e.id);
    return;
  }
}
function shatter(g, item, hit, power, id) {
  const rng = random(873 * item.id + 17);
  const pieces = item.chunks.map((part) => scatter(part, rng, power));
  g.district.wrecks.set(item, pieces);
  g.district.loose.push(...pieces);
  g.emit("timber", hit.start, power, id, { shop: item.kind, normal: direction.clone() });
}

// When the ground floor gives way, the foot of the facade kicks out.
// Only strike an actual post, wheel or board within the advancing ridge.
// Upper-storey fragments alone cannot topple the entire stall.
export function spillMarket(g, home, d) {
  if (d.course !== 0 || !d.spill?.length) return;
  for (const item of market.stock) {
    if (g.district.wrecks.has(item)) continue;
    for (const ridge of d.spill) {
      const near = (box) =>
        box.min.y < 1.15 &&
        box.min.x < ridge.x + ridge.w * 0.5 &&
        box.max.x > ridge.x - ridge.w * 0.5 &&
        box.min.z < ridge.z + ridge.d * 0.5 &&
        box.max.z > ridge.z - ridge.d * 0.5;
      if (!near(item.box)) continue;
      const hit = item.chunks.find((chunk) => near(chunk.box));
      if (!hit) continue;
      point.set(ridge.x, 0.6, ridge.z);
      direction.set(ridge.x - home.x, 0, ridge.z - home.z).normalize();
      vel.copy(direction).multiplyScalar(3);
      vel.y = -d.crush;
      shatter(g, item, hit, clamp(d.crush / 16, 0.42, 1.2), "");
      break;
    }
  }
}
export function crushMarket(g, body) {
  const { district } = g;
  if (district.arena || body.box.min.y > 3.5) return;
  for (const shop of market.stock) {
    if (!shop.box.intersectsBox(body.box) || district.wrecks.has(shop)) continue;
    strike(g, body, shop);
  }
}

function scatter(part, rng, power) {
  const { size, start, yaw, rot } = part;
  const v = new V().subVectors(start, point).setY(0).normalize().multiplyScalar(1.8);
  v.addScaledVector(direction, 1.1 + rng() * 2.9);
  v.y = 0.91 + rng() * 3.9;
  const inertia = clamp(size.length(), 0.35, 1.7);
  v.multiplyScalar((0.43 + power * 0.81) / Math.sqrt(inertia));
  v.addScaledVector(vel, 0.051).clampLength(0, 13);
  const axis = new V(v.z, rng() * 1.7 - 0.85, -v.x).normalize();
  // Let a crate land flat, a cask go over onto its side and a wheel
  // wobble to rest on its hub. Keep the entire assembly on one pivot.
  const roll = part.type === "cask" || size.z < Math.min(size.x, size.y);
  const tip = !roll && size.x < size.y;
  const rest = new Quaternion().setFromEuler(
    new Euler(roll ? pi / 2 : 0, yaw + (rng() - 0.5) * 2.2, tip ? pi / 2 : 0, "YXZ"),
  );
  const radius = clamp(Math.min(size.x, size.z) + 0.12, 0.082, 0.55);
  return {
    part,
    pos: start.clone(),
    vel: v,
    rotation: rot.clone(),
    axis,
    spin: (rng() - 0.5) * 5 + 4 / inertia,
    rest,
    radius,
    age: 0,
    revision: 0,
  };
}
function bounce(b, n, depth) {
  if (depth <= 0) return;
  b.pos.addScaledVector(n, depth);
  const v = b.vel.dot(n);
  if (v >= 0) return;
  const grip = b.part.type === "cask" || b.part.type === "wheel" ? 0.81 : 0.61;
  b.vel
    .addScaledVector(n, -v)
    .multiplyScalar(grip)
    .addScaledVector(n, -0.26 * v);
  b.spin *= 0.76;
}
function drop(b, district, dt) {
  b.age += dt;
  b.vel.y -= 23 * dt;
  b.pos.addScaledVector(b.vel, dt);
  b.rotation.premultiply(turn.setFromAxisAngle(b.axis, b.spin * dt));
  b.rotation.slerp(b.rest, smooth((b.age - 0.23) / 0.81));
  // Vertical support of the oriented piece, including long falling poles.
  const { size } = b.part;
  const m = rot.makeRotationFromQuaternion(b.rotation).elements;
  const resting = Math.abs(m[1]) * size.x + Math.abs(m[5]) * size.y + Math.abs(m[9]) * size.z;
  let floor = resting;
  const { x, z } = b.pos,
    r = b.radius;
  nearby(x - r, z - r, x + r, z + r, close, district);
  for (const home of close) {
    if (home.rubble) {
      // Resting cargo can lie on the slope. Leaving it wedged between
      // the rubble and an imaginary flat street keeps it awake forever.
      if (Math.abs(x - home.x) <= home.w * 0.5 && Math.abs(z - home.z) <= home.d * 0.5)
        floor = Math.max(floor, resting + topAt(home, x, z));
      continue;
    }
    const depth = houseContact(district.block(home), b.pos, r, n);
    if (depth > 0) bounce(b, n, depth);
  }
  bounce(b, up, floor - b.pos.y);
  b.revision++;
  return b.age > 1.04 && b.pos.y <= floor + 0.002 && b.vel.lengthSq() < 0.037;
}

export function dropMarket(district, dt) {
  const active = district.loose;
  for (let i = active.length - 1; i >= 0; i--)
    if (drop(active[i], district, dt)) {
      active[i].vel.set(0, 0, 0);
      active[i] = active[active.length - 1];
      active.pop();
    }
}
