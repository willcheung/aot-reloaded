// The intact section carries the Titan at 120 Hz (District.settle). Once
// detached, the smaller pieces can be tossed aside by the same moving
// limbs, but they can't launch the Titan back into the air.
import { supportAt } from "./bearing.mjs";
import { roofFrame } from "./shingles.mjs";
import { roofTaper, towerParts } from "./tower.mjs";
import { Body, Box, Cylinder, World, SAPBroadphase, Quaternion, Vec3, Plane, Sphere } from "cannon-es";
import { V, clamp, random, pi } from "../shared.mjs";
import { nearby, roofs, floorLevels } from "./ward.mjs";

const dt = 1 / 90;
export const pieceLimit = 112;
const fragments = 1,
  fixed = 2,
  limbs = 4;
const diagonal = new Quaternion().setFromEuler(0, pi / 4, 0);
const alongPitch = new Quaternion().setFromEuler(0, pi * 0.5, 0);
const box = (w, h, d) => new Box(new Vec3(w / 2, h / 2, d / 2));

// Propagate the fracture from the contact side. Long timbers come loose
// after the covering tiles. Window openings travel with the masonry.
export function fracturePlan(b, damage, previous, emit, chimney) {
  const { x, z, w, h, d, rise, type } = b;
  const { point, normal, course } = damage;
  const { swap, ridge: len, half, yaw, angle, span } = roofFrame(b);
  const rand = random(Math.floor(8911 * x + 73 * z + damage.stage));
  function panel(kind, px, py, pz, a, e, c, turn, pitch, uv, nx, nz) {
    const dx = px - point.x,
      dz = pz - point.z;
    const dist = Math.hypot(dx, dz);
    const force = clamp(Math.sqrt(damage.stress / 100), 0.63, 2.38);
    const proximity = 1 - Math.min(1, dist / 13);
    const spread = force * (0.65 + rand() * 0.8) * (0.42 + proximity * 0.75);
    const side = kind === "wall" || kind === "trim" || kind === "ashlar" || kind === "arch";
    const support = supportAt(b, damage.frame, px, pz, course);
    // Side walls kick out around the opening. Panels still under the
    // opposite lintel tip after the first ones have folded in.
    const loose = 1 - support;
    const speed = spread * (side ? 2.45 + 2.1 * loose : 1.62 + 1.3 * loose);
    const kick = (spread * (side ? 0.47 : 1.3)) / Math.max(1, dist);
    const scale = 1 / Math.max(a, e, c);
    const v = new Vec3(
      nx * speed + dx * kick - normal.x * spread,
      -(0.8 + spread * (side ? 1.4 : 2.6)),
      nz * speed + dz * kick - normal.z * spread,
    );
    // The load drives the exposed course in the direction of travel.
    // Each lower storey absorbs part of the shear.
    const carry = (0.16 + 0.43 * proximity) * (0.37 + 0.21 * course);
    if (damage.drift) {
      v.x += damage.drift.x * carry;
      v.z += damage.drift.z * carry;
      v.y += Math.min(0, damage.drift.y * carry);
    }
    const spin = new Vec3(
      nz * (side ? 1.7 : -1.2) + (rand() - 0.5) * 2,
      (rand() - 0.5) * 2,
      -nx * (side ? 1.7 : -1.2) + (rand() - 0.5) * 2,
    );
    spin.scale(Math.min(2, scale * 4) * (0.36 + spread * 0.63), spin);
    const delay =
      dist * (0.009 + (b.tower ? 0 : 0.014 * support)) + (kind === "beam" ? 0.048 : 0) + rand() * 0.022;
    if (!b.tower) {
      // The near tiles peel up under the blow while their rafters dive
      // beneath them. A distant panel stays hinged to its outer edge.
      const blow = proximity * proximity * force;
      if (kind === "tile") v.y += 9.6 * blow;
      const roll = (side ? 1.3 : -2.9) * blow;
      spin.x += nz * roll;
      spin.z -= nx * roll;
      if (kind === "wall") {
        v.y += 3.6 * blow;
        spin.y += (dx * nz - dz * nx) * 0.53 * blow;
      }
    }
    if (b.tower) {
      // The force arrives from the struck wall. The slender crown tips
      // away from the normal while heavier bells resist sideways motion.
      const high = clamp((py - h) / rise, 0, 1);
      const push = (kind === "bell" ? 0.21 : 0.8 + high * 3.2) * force;
      v.x -= normal.x * push;
      v.z -= normal.z * push;
      if (kind === "bell") {
        v.scale(0.54, v);
        spin.scale(0.64, spin);
      } else if (high) {
        spin.x -= normal.z * high * 1.35;
        spin.z += normal.x * high * 1.35;
      }
    }
    emit({
      kind,
      position: new Vec3(px, py, pz),
      size: new V(a, e, c),
      turn,
      pitch,
      uv,
      v,
      spin,
      delay,
      life: kind === "bell" ? Infinity : (b.tower ? 3.32 : 2.1) + rand() * 0.58,
    });
  }
  if (b.tower) {
    towerParts(b, (tier, kind, px, py, pz, a, e, c, yaw) => {
      if (tier > course && tier <= previous) {
        const radius = Math.max(1, Math.hypot(px - x, pz - z));
        panel(kind, px, py, pz, a, e, c, yaw, 0, null, (px - x) / radius, (pz - z) / radius);
      }
    });
    return;
  }
  if (previous > 3) {
    for (const s of [-1, 1]) {
      // Two original texture repeats along the ridge. Divide each repeat
      // at its midpoint and each pitch into an upper and lower course.
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 2; j++) {
          const u = len * ((i + 0.5) / 4 - 0.5),
            v = s * half * (0.25 + j * 0.5);
          panel(
            "tile",
            x + (swap ? v : u),
            h + rise * (0.75 - j * 0.5) - 0.025,
            z + (swap ? -u : v),
            len / 4,
            0.166,
            span / 2,
            yaw,
            s * angle,
            [(i % 2) * 0.247 + 0.003, 0.503 + (s > 0 ? 1 - j : j) * 0.247, 0.247, 0.247],
            swap ? s : 0,
            swap ? 0 : s,
          );
        }
      for (const f of [-1, 1]) {
        const u = f * len * 0.37,
          v = s * half * 0.5;
        panel(
          "beam",
          x + (swap ? v : u),
          h + rise * 0.5 - 0.235,
          z + (swap ? -u : v),
          0.21,
          0.21,
          span,
          yaw,
          s * angle,
          null,
          swap ? s : 0,
          swap ? 0 : s,
        );
      }
    }
    const c = chimney;
    if (c)
      panel(
        "brick",
        c.x,
        h + rise + 0.12,
        c.z,
        0.71,
        1.54,
        0.88,
        yaw,
        0,
        [0.577, 0.714, 0.091, 0.124],
        0,
        0.7,
      );
  }
  for (let floor = course; floor < Math.min(3, previous); floor++) {
    const lo = floorLevels[floor],
      hi = floorLevels[floor + 1],
      y = (lo + hi) * h * 0.5;
    for (let face = 0; face < 4; face++) {
      const turn = pi * 0.5 * face,
        nx = Math.sin(turn),
        nz = Math.cos(turn);
      const width = face % 2 ? d : w,
        offset = (face % 2 ? w : d) * 0.5 - 0.13;
      for (let i = 0; i < 3; i++) {
        const u = ((i - 1) * width) / 3;
        panel(
          "wall",
          x + nx * offset + nz * u,
          y,
          z + nz * offset - nx * u,
          width / 3,
          h * (hi - lo),
          0.41,
          turn,
          0,
          [
            (type % 2) * 0.5 + 0.003 + (0.494 * i) / 3,
            (type < 2 ? 0.5 : 0) + 0.003 + 0.494 * lo,
            0.494 / 3,
            0.494 * (hi - lo),
          ],
          nx,
          nz,
        );
      }
    }
    // Split the suspended floor along three joists. Stagger the seam
    // so each half can tilt and drop into the course below independently.
    for (let j = -1; j <= 1; j++) {
      const seam = (rand() - 0.5) * 0.23 * w;
      for (const s of [-1, 1]) {
        const reach = w * 0.49 - s * seam;
        panel(
          "beam",
          x + seam + s * reach * 0.5,
          hi * h - 0.26,
          z + j * d * 0.32,
          reach,
          0.21,
          0.38,
          0,
          0,
          null,
          s * 0.66,
          j * 0.34,
        );
      }
    }
  }
}

// Copy the surface point while Cannon owns the contact equation. A rotating
// rafter can hit a wall metres from its centre. Its advancing end also
// carries a different velocity from the centre of mass.
function chipContact(body, other, contact, speed) {
  const first = contact.bi === body;
  const normal = new V().copy(contact.ni).multiplyScalar(first ? -1 : 1);
  const point = new V().copy(other.position).add(first ? contact.rj : contact.ri);
  const spin = new V().crossVectors(body.angularVelocity, first ? contact.ri : contact.rj);
  const drift = spin.add(body.velocity);
  drift.addScaledVector(normal, -normal.dot(drift)).clampLength(0, 14);
  return { point, speed, normal, drift };
}

function space() {
  const world = new World({ gravity: new Vec3(0, -23, 0), allowSleep: true });
  world.broadphase = new SAPBroadphase(world);
  world.solver.iterations = 6;
  world.defaultContactMaterial.friction = 0.68;
  world.defaultContactMaterial.restitution = 0.115;
  const street = new Body({
    shape: new Plane(),
    collisionFilterGroup: fixed,
    collisionFilterMask: fragments,
  });
  street.quaternion.setFromEuler(-pi / 2, 0, 0);
  world.addBody(street);
  return world;
}

export class Fractures {
  constructor() {
    this.world = space();
    this.pieces = [];
    this.solids = new Map();
    this.targets = new Map();

    this.near = new Set();
    this.lag = 0;
  }
  support(district, b) {
    const damage = district.changed.get(b);
    const height = b.h * floorLevels[damage?.course ?? 3];
    const rise = damage?.stage >= 2 ? 0 : b.rise || 0;
    const old = this.solids.get(b);
    if (old?.height === height && old.rise === rise) return;
    if (old) this.world.removeBody(old.body);
    const body = new Body({
      shape: box(b.w, height, b.d),
      position: new Vec3(b.x, height / 2, b.z),
      collisionFilterGroup: fixed,
      collisionFilterMask: fragments,
    });
    // A neighbouring roof catches, deflects and sheds fragments. Its
    // two pitches disappear when its own rafters break, even if every
    // floor below them is still intact.
    if (rise && b.tower) {
      // The rotated four-sided hull follows topAt on both diagonals.
      body.addShape(
        new Cylinder(0.01, b.w * Math.SQRT1_2, rise, 4),
        new Vec3(0, (height + rise) / 2, 0),
        diagonal,
      );
    } else if (rise) {
      const across = b.axis === "x";
      const run = (across ? b.w : b.d) * 0.5,
        length = across ? b.d : b.w;
      const tilt = Math.atan2(rise, run),
        yaw = across ? pi * 0.5 : 0;
      const span = Math.hypot(run, rise);
      const thickness = Math.min(0.28, rise);
      for (const sign of [-1, 1]) {
        const offset = sign * run * 0.5;
        const mid = height * 0.5 + rise * 0.5 - thickness / (2 * Math.cos(tilt));
        body.addShape(
          box(length, thickness, span),
          new Vec3(across ? offset : 0, mid, across ? 0 : offset),
          new Quaternion().setFromEuler(tilt * sign, yaw, 0, "YXZ"),
        );
      }
    }
    this.world.addBody(body);
    this.solids.set(b, { body, height, rise });
    if (old) for (const p of this.pieces) p.body.wakeUp();
  }
  split(district, b, damage, prev = 4) {
    if (damage.stage < 2 || damage.course >= prev) return;
    nearby(b.x - 15, b.z - 15, b.x + 15, b.z + 15, this.near, district);
    for (const home of this.near) if (!home.fixture) this.support(district, home);
    const chimney = roofs.get(b)?.chimney;
    fracturePlan(
      b,
      damage,
      prev,
      (p) => {
        if (this.pieces.length >= pieceLimit) {
          // The tower bell remains in the street even after settling.
          // Recycle spent pieces first, then the oldest temporary piece.
          let spent = this.pieces.findIndex(
            (piece) => piece.life !== Infinity && (piece.split || piece.body.sleepState === Body.SLEEPING),
          );
          if (spent < 0) spent = this.pieces.findIndex((piece) => piece.life !== Infinity);
          if (spent < 0) return;
          this.remove(spent);
        }
        const rafter = p.kind === "beam" && p.size.z > p.size.x;
        if (rafter) p.size.set(p.size.z, p.size.y, p.size.x);
        const { x, y, z } = p.size;
        const taper = roofTaper[p.kind];
        const shape = taper
          ? new Cylinder(x * taper * 0.68, x * 0.68, y * 0.96, 4)
          : p.kind === "bell"
            ? new Cylinder(0.24 * x, 0.49 * x, 0.95 * y, 12)
            : box(x * 0.94, y * 0.94, z * 0.94);
        const body = new Body({
          mass: x * y * z * (p.kind === "wall" || p.kind === "ashlar" ? 2.8 : taper ? 0.19 : 1),
          position: p.position,
          shape,
          collisionFilterGroup: fragments,
          collisionFilterMask: fixed | limbs | fragments,
          linearDamping: 0.06,
          angularDamping: 0.18,
          sleepSpeedLimit: 0.38,
          sleepTimeLimit: 0.27,
        });
        if (taper) body.shapeOrientations[0].copy(diagonal);
        body.quaternion.setFromEuler(p.pitch, p.turn, 0, "YXZ");
        // Long rafters share the timber model's local +X grain.
        if (rafter) body.quaternion.mult(alongPitch, body.quaternion);
        body.velocity.copy(p.v);
        body.angularVelocity.copy(p.spin);
        p.age = -p.delay;
        p.body = body;
        body.addEventListener("collide", (event) => {
          if (p.age < 0.167 || p.hit || event.body.collisionFilterGroup === fragments) return;
          const speed = event.contact.getImpactVelocityAlongNormal();
          if (speed > 5.5) p.hit = chipContact(body, event.body, event.contact, speed);
        });
        this.pieces.push(p);
      },
      district.broken.has(chimney) ? null : chimney,
    );
  }
  remove(i) {
    const p = this.pieces[i];
    if (p.active) this.world.removeBody(p.body);
    this.pieces.splice(i, 1);
  }
  follow(falls, span) {
    for (const body of this.targets.values()) body.seen = false;
    for (const f of falls) {
      if (f.e.id === "rider" || f.solid < 0.5) continue;
      for (const n of f.nodes) {
        if (n.r < 0.48 || n.p.y > 46 + n.r) continue;
        let target = this.targets.get(n);
        if (!target) {
          target = new Body({
            type: Body.KINEMATIC,
            shape: new Sphere(n.r * 0.91),
            collisionFilterGroup: limbs,
            collisionFilterMask: fragments,
          });
          target.position.copy(n.p);
          this.world.addBody(target);
          this.targets.set(n, target);
        }
        target.seen = true;
        target.velocity.set(
          (n.p.x - target.position.x) / span,
          (n.p.y - target.position.y) / span,
          (n.p.z - target.position.z) / span,
        );
      }
    }
    for (const [n, body] of this.targets)
      if (!body.seen) {
        this.world.removeBody(body);
        this.targets.delete(n);
      }
  }
  advance(elapsed, falls, burst) {
    if (!this.pieces.length || elapsed <= 0) return;
    // A bronze bell stays in the ruins. Once it settles, avoid stepping
    // an otherwise idle physics world until something else disturbs it.
    if (
      !falls.length &&
      !this.targets.size &&
      this.pieces.every((p) => p.life === Infinity && p.active && p.body.sleepState === Body.SLEEPING)
    )
      return;
    this.lag += elapsed;
    const steps = Math.floor((this.lag + 1e-9) / dt);
    if (!steps) return;
    this.lag -= steps * dt;
    this.follow(falls, steps * dt);
    for (let step = 0; step < steps && this.pieces.length; step++) {
      for (let i = this.pieces.length - 1; i >= 0; i--) {
        const p = this.pieces[i];
        p.age += dt;
        if (p.age >= p.life) {
          this.remove(i);
          continue;
        }
        if (!p.active && p.age >= 0) {
          this.world.addBody(p.body);
          p.active = true;
        }
      }
      this.world.step(dt);
      for (const p of this.pieces) {
        const body = p.body;
        // A panel trapped between a moving shoulder and a wall fractures
        // under compression. Do not let a correction become a projectile.
        if (body.velocity.lengthSquared() > 25 ** 2)
          body.velocity.scale(25 / body.velocity.length(), body.velocity);
        if (body.angularVelocity.lengthSquared() > 12 ** 2)
          body.angularVelocity.scale(12 / body.angularVelocity.length(), body.angularVelocity);
        if (p.split) continue;
        if (!p.hit) {
          // A high panel can ride other fragments before starting its own
          // descent. Let it reach a surface before it fades. Still bound
          // the lifetime of a spinning piece wedged against moving limbs.
          if (p.life - p.age < 0.22 && p.age < 5.1 && body.velocity.lengthSquared() > 3.24)
            p.life = p.age + 0.34;
          continue;
        }
        p.split = true;
        if (p.kind !== "bell") p.life = Math.min(p.life, p.age + 0.21);
        p.hit.radius = Math.min(3.6, Math.max(p.size.x, p.size.z) * 0.5);
        burst?.(p.hit.point, p.kind, p.hit.speed, p.hit);
      }
    }
  }
}
