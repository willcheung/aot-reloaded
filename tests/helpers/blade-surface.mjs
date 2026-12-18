import { Ray, Triangle, Vector3 as V } from "three";
import { loadTextures } from "../../src/render/assets.js";
import { makeFigure } from "../../src/characters/forms.js";
import { roster } from "../../src/characters/blueprints.mjs";
import { streetTitans } from "../../src/characters/swarm-cast.mjs";
import { buildGiant, poseGiant } from "../../src/characters/giant.mjs";
import { select } from "../../src/game/swarm.mjs";
import { hands as poseHands } from "../../src/animation/grip.mjs";
import { curlFingers } from "../../src/animation/boulder.mjs";
import { suit } from "../../src/characters/costume.js";
import { scoutPose } from "../../src/animation/scout-pose.mjs";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { Run } from "../../src/simulation.mjs";
import { approachInput } from "./hunt-input.mjs";

// A blade can pass the target-point test while both hands are already
// inside a thick forearm. Intersect finite blade segments with the
// actual triangles at contact, and check the hands during the reach.
const world = (bone) => bone.getWorldPosition(new V());
function pose(game, actor, scout) {
  const { model } = game.e,
    { p } = game;
  actor.root.position.copy(model.root.position);
  actor.root.quaternion.copy(model.root.quaternion);
  actor.root.scale.copy(model.root.scale);
  for (const joint of model.list) {
    const copy = actor.bones[joint.name];
    copy.position.copy(joint.position);
    copy.quaternion.copy(joint.quaternion);
  }
  const { e } = game;
  poseHands(actor, e.fall, e.pose.rise);
  if (e.id === "beast" && !e.fall && !e.pose.rise) curlFingers(actor.sides[1], e.wind, e.smash, e.pose.show);
  actor.root.updateMatrixWorld(true);
  scout.root.position.copy(p.pos);
  scout.root.rotation.set(0, Math.PI - p.yaw, 0);
  scoutPose(scout, game.time, pilotMotion(p));
  scout.root.updateMatrixWorld(true);
}

function probe(mesh, scout, hit, label, stats, street, exit = false) {
  const { geometry: geo } = mesh,
    { position, portrait } = geo.attributes;
  const check = (joint, radius) => ({
    name: joint.name,
    at: world(joint),
    radius,
    near: Infinity,
    outward: new V(),
  });
  const samples = scout.sides.map((s) => check(s.hand, 0.05));
  if (street)
    for (const b of [scout.bones.chest, scout.bones.head, scout.bones.hips]) samples.push(check(b, 0.15));
  const blades = scout.sides.map((s) => {
    const ray = new Ray(world(s.blade));
    ray.direction.subVectors(world(s.tip), ray.origin);
    const length = ray.direction.length();
    ray.direction.normalize();
    return { ray, length, touched: false };
  });
  const vertices = new Float32Array(position.count * 3);
  const tri = new Triangle(),
    point = new V(),
    normal = new V();
  const center = hit?.point ?? world(scout.bones.chest);
  const near = new Uint8Array(position.count);
  for (let i = 0; i < position.count; i++) {
    if (street ? portrait.getZ(i) < -0.05 : portrait.getZ(i) >= 1.5) continue; // Exclude hair, as in the skin material.
    mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
    if (point.distanceToSquared(center) > 16) continue;
    near[i] = 1;
    point.toArray(vertices, i * 3);
  }
  let error = Infinity;
  const indices = geo.index.array;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i],
      b = indices[i + 1],
      c = indices[i + 2];
    if (!near[a] || !near[b] || !near[c]) continue;
    tri.a.fromArray(vertices, 3 * a);
    tri.b.fromArray(vertices, 3 * b);
    tri.c.fromArray(vertices, 3 * c);
    for (const sample of samples) {
      const d = tri.closestPointToPoint(sample.at, point).distanceTo(sample.at);
      // A point closest to a shared edge can be behind one of its
      // triangles but outside the mesh. Average the adjacent normals.
      if (d > sample.near + 1e-6) continue;
      if (d < sample.near - 1e-6) sample.outward.setScalar(0);
      sample.near = Math.min(d, sample.near);
      sample.outward.add(tri.getNormal(normal));
      sample.inside = sample.outward.dot(point.sub(sample.at)) > 0;
    }
    if (!hit) continue;
    error = Math.min(error, tri.closestPointToPoint(hit.point, point).distanceTo(hit.point));
    for (const blade of blades) {
      const { ray, length } = blade;
      if (blade.touched || !ray.intersectTriangle(tri.a, tri.b, tri.c, false, point)) continue;
      if (ray.origin.distanceTo(point) <= length) blade.touched = true;
    }
  }
  for (const sample of samples) {
    // A distant fingertip normal can't tell which side of an open
    // knuckle seam the scout is on. Check exits within a metre of
    // the skin, wider than the thickest Swarm forearm radius.
    if (exit && sample.near > 1) continue;
    if (!Number.isFinite(sample.near) || sample.near < sample.radius || sample.inside)
      throw Error(label + " " + sample.name + " against skin " + sample.near + " inside " + sample.inside);
    if (sample.name.startsWith("hand")) stats.minHand = Math.min(stats.minHand, sample.near);
  }
  if (!hit) return;
  if (error > 0.205) throw Error(label + " flash offset " + error);
  const touches = blades.filter((s) => s.touched).length;
  if (touches !== (hit.data.cut.second ? 2 : 1)) throw Error(label + " blade contacts " + touches);
  stats.passes++;
  stats.contacts += touches;
  stats.maxError = Math.max(stats.maxError, error);
}

// Isolate the same street corner for each gait so another Titan cannot
// steal the lock and turn this into a test of the wave director.
function soloSwarm(spec) {
  const game = new Run({ mode: "swarm" });
  const { swarm } = game;
  const { pace, delay, move, loss, impact } = swarm.units.find((u) => u.id === spec.id);
  const { id, name, slot } = spec;
  const e = buildGiant({ id, name, slot, normal: true, hp: 1, pace, delay, move, loss, impact }, 0, 0, 30);
  e.order = 0;
  e.phase = swarm.units[0].phase;
  e.goal = new V();
  e.sieging = false;
  poseGiant(e, game.time);
  swarm.units = [e];
  swarm.count = swarm.alive = 1;
  select(game, e);
  return game;
}

export async function run() {
  await loadTextures();
  const scout = makeFigure("rider");
  suit(scout);
  const stats = { passes: 0, contacts: 0, maxError: 0, minHand: Infinity };
  const timing = { ...stats };
  for (const [start, spec] of [...roster, ...streetTitans].entries()) {
    const actor = makeFigure(spec.id, spec.slot);
    for (let zone = 0; zone <= 5; zone++)
      for (const dir of [-1, 1]) {
        // An early reach can go through the upper arm even when
        // the same approach on the precision cue comes out clean.
        const checkArm = spec.normal && (zone === 3 || zone === 4);
        for (const delay of checkArm ? [null, 0, 0.155] : [null]) {
          const group = delay == null ? stats : timing;
          const game = spec.normal ? soloSwarm(spec) : new Run({ start, intro: true }),
            { p } = game;
          const label = [spec.gait || spec.id, zone, dir, delay ?? "precision"].join("/");
          for (let i = 0; i < 740; i++) {
            game.step(1 / 120, {
              ...approachInput(game, dir),
              part: i < zone ? 1 : 0,
              strike: p.ready && (delay == null ? p.precision : p.contact >= delay),
            });
            const hit = game.take().find((ev) => ev.data?.cut);
            const remaining = p.pass ? Math.round((p.pass.duration - p.pass.age) * 120) : Infinity;
            if (!hit && remaining > 7) continue;
            pose(game, actor, scout);
            probe(actor.mesh, scout, hit, label + " at " + i, group, spec.normal);
            if (!hit) continue;
            if (hit.data.cut.zone !== zone) throw Error(label + " wrong zone");
            // On a wide swing the returning fist can cross the same lane
            // after both blades have already cleared the forearm.
            if (checkArm) {
              for (let tick = 1; tick <= 27; tick++) {
                game.step(1 / 120, approachInput(game, dir));
                game.take();
                if (tick % 3) continue;
                pose(game, actor, scout);
                probe(actor.mesh, scout, null, label + " exit " + tick, group, true, true);
              }
            }
            break;
          }
        }
      }
  }
  return { ...stats, timing };
}
