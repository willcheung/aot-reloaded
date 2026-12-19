import { Euler, Matrix4, Quaternion } from "three";
import { V, pi, random, smooth, clamp } from "../shared.mjs";
import { market } from "../world/market.mjs";
import { perimeter, perimeterStart } from "../world/perimeter.mjs";
import { propContact, propsAt } from "../world/props.mjs";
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
    const hit = item.chunks.find((part) => propContact(part, point, c.r, n));
    if (!hit) continue;
    vel.lerpVectors(c.a.v, c.b.v, c.t);
    if (vel.lengthSq() < 0.9 && body.age < 0.07) continue;
    if (item.kind === "masonry" && vel.dot(n) < 1.3 && body.mass * c.weight < 0.41) continue;
    const power = clamp(vel.length() / 15, 0.24, 1.32);
    direction.subVectors(hit.start, point).setY(0).normalize();
    direction.addScaledVector(n.copy(vel).setY(0).normalize(), 0.73);
    if (direction.lengthSq() < 0.0001) direction.set(1, 0, 0);
    direction.normalize();
    shatter(g, item, hit, power, body.e.id);
    return;
  }
}
// The velocity is from the rendered joint, after the clearance pass.
// A fast miss, a retreat from an overlap, and a stationary foot do
// not shatter a counter behind the hand.
export function strikeProps(g, id, at, radius, velocity) {
  if (g.district.trunks || !g.district.wrecks) return;
  for (const item of propsAt(g.district.arena, at, radius)) {
    if (item.anchored || g.district.wrecks.has(item) || item.box.distanceToPoint(at) >= radius) continue;
    let speed = item.kind === "masonry" ? 4.1 : 2.5,
      hit;
    for (const part of item.chunks) {
      const depth = propContact(part, at, radius, n);
      if (!depth) continue;
      const approach = velocity.dot(n);
      if (approach <= speed) continue;
      speed = approach;
      direction.copy(n);
      point.copy(at).addScaledVector(n, radius - depth);
      hit = part;
    }
    if (!hit) continue;
    vel.copy(velocity);
    direction.setY(0).addScaledVector(n.copy(vel).setY(0).normalize(), 0.74);
    if (direction.lengthSq() < 0.001) direction.subVectors(hit.start, at).setY(0);
    if (direction.lengthSq() < 0.001) direction.set(1, 0, 0);
    direction.normalize();
    shatter(g, item, hit, clamp(speed / 17, 0.28, 1.32), id);
  }
}
function shatter(g, item, hit, power, id) {
  const rng = random(873 * item.id + 17);
  const pieces = item.chunks.map((part) => scatter(part, rng, power));
  g.district.wrecks.set(item, pieces);
  g.district.loose.push(...pieces);
  if (item.kind === "masonry") {
    const site = hit.box.clampPoint(point, new V());
    site.y = Math.max(0.08, site.y);
    // A heel can disturb a cluster at once. Only the initial break
    // carries a hard camera impulse. Each neighbour keeps its own dust.
    const district = g.district;
    const audible = district.jolt === undefined || district.clock - district.jolt > 0.29;
    if (audible) district.jolt = district.clock;
    g.emit(audible ? "impact" : "scuff", site, power, id, {
      material: "stone",
      normal: direction.clone().setY(0.49).normalize(),
      drift: pieces[0].vel.clone().setY(0),
      radius: hit.size.length(),
      stage: 1,
    });
  } else g.emit("timber", hit.start, power, id, { shop: item.kind, normal: direction.clone() });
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
  const { min, max } = body.box;
  if (min.y > (district.arena ? 4.5 : 3.5)) return;
  if (
    district.arena &&
    Math.max(min.x ** 2, max.x ** 2) + Math.max(min.z ** 2, max.z ** 2) < perimeterStart ** 2
  )
    return;
  for (const shop of district.arena ? perimeter() : market.stock) {
    if (shop.anchored || !shop.box.intersectsBox(body.box) || district.wrecks.has(shop)) continue;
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
  const stone = part.type === "masonry";
  if (stone) {
    const mass = Math.sqrt(clamp(size.x * size.y * size.z, 0.68, 6));
    v.multiplyScalar(1.51 / mass);
    v.y = Math.min(7, 2.4 + v.y * 0.74);
  }
  const radius = part.radius ?? clamp(Math.min(size.x, size.z) + 0.12, 0.082, 0.55);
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
function drop(b, district, dt, g) {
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
  // Half-buried stones tear free of the ground gradually. Their low
  // starting pivots must not teleport up by half a storey on release.
  if (b.part.type === "masonry" && b.age < 0.5)
    floor -= Math.max(0, resting - b.part.start.y) * (1 - smooth(b.age / 0.5));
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
  if (g && b.part.type === "masonry" && !b.landed && b.vel.y < -3.2 && b.pos.y < floor) {
    b.landed = true;
    g.emit("scuff", b.pos.clone().setY(Math.max(0.04, floor - resting)), clamp(-b.vel.y / 11, 0.3, 1), "", {
      secondary: true,
      material: "stone",
      normal: up.clone(),
      drift: b.vel.clone().setY(0),
      radius: b.radius,
    });
  }
  bounce(b, up, floor - b.pos.y);
  b.revision++;
  return b.age > 1.04 && b.pos.y <= floor + 0.002 && b.vel.lengthSq() < 0.037;
}

export function dropMarket(district, dt, g) {
  const active = district.loose;
  for (let i = active.length - 1; i >= 0; i--)
    if (drop(active[i], district, dt, g)) {
      active[i].vel.set(0, 0, 0);
      active[i] = active[active.length - 1];
      active.pop();
    }
}
