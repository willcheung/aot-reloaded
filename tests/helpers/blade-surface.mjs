import { Ray, Triangle, Vector3 as V } from "three";
import { collarPosition } from "../../src/characters/collar.mjs";
import { createActor, loadTextures } from "../../src/characters/actor.js";
import { roster } from "../../src/characters/blueprints.mjs";
import { streetTitans } from "../../src/characters/swarm-cast.mjs";
import { buildGiant, poseGiant } from "../../src/characters/giant.mjs";
import { select } from "../../src/game/swarm.mjs";
import { hands as poseHands } from "../../src/animation/grip.mjs";
import { titanDetail } from "../../src/animation/titan-detail.mjs";
import { scoutPose } from "../../src/animation/scout-pose.mjs";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { Run } from "../../src/simulation.mjs";
import { approachInput } from "./hunt-input.mjs";
import { shoulderApproach } from "./scout-input.mjs";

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
  titanDetail(actor, game.time, e.pose, e.fall);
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
  const samples = scout ? scout.sides.map((s) => check(s.hand, 0.05)) : [];
  if (street || stats.shoulder)
    for (const b of [scout.bones.chest, scout.bones.head, scout.bones.hips]) samples.push(check(b, 0.15));
  if (stats.shoulder) {
    for (const side of scout.sides)
      samples.push(check(side.shin, 0.091), check(side.foot, 0.09), check(side.fore, 0.064));
  }
  const blades = (scout?.sides ?? []).map((s) => {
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
  if (!scout) return error;
  if (error > 0.205) throw Error(label + " flash offset " + error);
  const touches = blades.filter((s) => s.touched).length;
  if (touches !== (hit.data.cut.second ? 2 : 1)) throw Error(label + " blade contacts " + touches);
  stats.passes++;
  stats.contacts += touches;
  stats.maxError = Math.max(stats.maxError, error);
  return error;
}

// Measure against the rendered atlas mesh, independently of the strips
// used by the controller. Check the contact and the same material point
// during recoil, even when the pose has moved well past the first flash.
function checkCollar(game, actor, scout, hit, label, initial, stats) {
  const { skin } = hit.data.cut;
  if (!skin) throw Error(label + " missing collar binding");
  const at = collarPosition(game.e.model, skin, new V());
  if (hit.point.distanceTo(at) > 0.001) throw Error(label + " binding misses flash");
  stats.maxError = Math.max(stats.maxError, initial);
  stats.cuts++;
  for (let i = 1; i <= 32; i++) {
    game.step(1 / 120, {});
    game.take();
    if (i % 8) continue;
    pose(game, actor, scout);
    collarPosition(game.e.model, skin, at);
    const d = probe(actor.mesh, null, { point: at }, label, stats, false);
    if (d > 0.008) throw Error(label + " drift from collar at " + i + " by " + d);
    stats.maxError = Math.max(stats.maxError, d);
    stats.samples++;
  }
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

// These two passes come from actual tree and roof hooks. A clean blade
// hit can still hide the knee going through the shoulder several frames
// earlier. Check every simulation tick on the way in and the first turn out.
function shoulderPasses(scout) {
  const stats = { shoulder: true, passes: 0, contacts: 0, maxError: 0, minHand: Infinity };
  for (const [id, start, end] of [
    ["pursuit", 345, 414],
    ["breach", 85, 181],
  ]) {
    const { game, step } = shoulderApproach(id === "pursuit");
    const actor = createActor(game.e.id);
    for (let i = 0; i <= end; i++) {
      step(i);
      const hit = game.take().find((ev) => ev.data?.cut);
      if (i < start) continue;
      pose(game, actor, scout);
      probe(actor.mesh, scout, hit, id + " at " + i, stats, false, !hit);
    }
  }

  // The outside shoulder can reach the scout while the line is still
  // reeling. Check the long hold, then both boots through contact.
  const game = new Run({ start: roster.findIndex((s) => s.id === "beast"), intro: true });
  const actor = createActor(game.e.id);
  for (let i = 0; i < 360; i++) {
    game.step(1 / 120, { ...approachInput(game, 1), strike: game.p.ready && game.p.contact >= 0.2 });
    const hit = game.take().find((ev) => ev.data?.cut);
    if (i < 230) continue;
    pose(game, actor, scout);
    probe(actor.mesh, scout, hit, "lateral hold at " + i, stats, false, !hit);
    if (hit) break;
  }
  return stats;
}

// Real guided inputs, including an immediate click before the line
// settles and a late one after the guard. Check both sides of the hit.
function drivenPasses(scout) {
  const stats = { shoulder: true, passes: 0, contacts: 0, maxError: 0, minHand: Infinity };
  for (const id of ["attack", "female", "armored", "beast", "colossal", "swarm"]) {
    const street = id === "swarm";
    const options = street ? { mode: "swarm" } : { start: roster.findIndex((s) => s.id === id) };
    let actor;
    for (const delay of [0, 16, 68]) {
      const game = Run.play({ ...options, intro: true });
      actor ??= createActor(game.e.id);
      let waiting = 0,
        press,
        contact;
      for (let i = 0; i < 610; i++) {
        const strike = game.p.ready && waiting++ === delay;
        if (strike) press = i;
        game.step(1 / 120, { hook: i >= 32, strike });
        const hit = game.take().find((ev) => ev.data?.cut);
        if (press == null || i - press < 6) continue;
        if (hit) contact = i;
        if (i - contact > 29) break;
        pose(game, actor, scout);
        probe(actor.mesh, scout, hit, id + " delay " + delay + " at " + i, stats, street, !hit);
      }
    }
  }
  return stats;
}

// Follow each transfer as well as the hit. The elbow crosses the reel
// before the second draw and the shoulder falls into the last approach.
function guardedReturn(scout) {
  const stats = { shoulder: true, passes: 0, contacts: 0, maxError: 0, minHand: Infinity };
  const game = Run.play({ start: roster.findIndex((s) => s.id === "armored"), intro: true });
  const actor = createActor(game.e.id);
  const clicks = new Set([178, 422, 564, 720]);
  for (let i = 0; i < 800; i++) {
    game.step(1 / 120, { hook: i >= 32 && i < 790, strike: clicks.has(i) });
    const hit = game.take().find((event) => event.data?.cut);
    if (i < 280) continue;
    pose(game, actor, scout);
    probe(actor.mesh, scout, hit, "guard return at " + i, stats, false, !hit);
  }
  return stats;
}

// Levi uses his own blades and pilot. Sample every tick of the approach
// against the posed Armored mesh, including both edges on the hit frame.
function teamReturn() {
  const scout = createActor("rider", 0, "Levi"),
    actor = createActor("armored");
  const stats = { passes: 0, contacts: 0, maxError: 0, minHand: Infinity };
  const game = Run.play({
    forest: true,
    start: roster.findIndex((s) => s.id === "armored"),
    story: { index: 2, rescued: true },
  });
  game.escape.departed = true;
  for (let i = 0; i < 1000; i++) {
    game.step(1 / 120, { hook: true, strike: game.p.ready && !game.e.guard, shift: !!game.e.guard });
    const hit = game.take().find((e) => e.type === "arm");
    if (!game.escape.guard) continue;
    pose({ p: game.escape.p, e: game.e, time: game.time }, actor, scout);
    probe(actor.mesh, scout, hit, "Levi " + i, stats, false, !hit);
    if (hit) return stats;
  }
  throw Error("Levi missed the guard");
}

export async function run() {
  await loadTextures();
  const scout = createActor("rider").poseAt(0, { menu: true });
  // Standalone posing must work without Run or a renderer, including
  // two independently timed instances of the same character.
  const first = createActor("attack").poseAt(0.25, { walk: 1 });
  if (!first.mesh.geometry.hasAttribute("color")) throw Error("Attack model failed to load");
  const hand = world(first.bones.hand1);
  const other = createActor("attack").poseAt(0.75, { walk: 1 });
  if (
    first.mesh.skeleton === other.mesh.skeleton ||
    !world(first.bones.hand1).equals(hand) ||
    hand.distanceTo(world(other.bones.hand1)) < 0.01
  )
    throw Error("shared or frozen rig");
  const stats = { passes: 0, contacts: 0, maxError: 0, minHand: Infinity };
  const timing = { ...stats };
  const night = { ...stats, shoulder: true };
  const collar = { cuts: 0, samples: 0, maxError: 0 };
  for (const [start, spec] of [...roster, ...streetTitans].entries()) {
    const actor = createActor(spec.id, spec.slot).poseAt(0.25, { walk: 1 });
    if (
      !actor.mesh.isSkinnedMesh ||
      !actor.mesh.skeleton.bones.every((b) => b.matrixWorld.elements.every(Number.isFinite))
    )
      throw Error(spec.id + " invalid actor");
    for (let zone = 0; zone <= 5; zone++)
      for (const dir of [-1, 1]) {
        // An early reach can go through the upper arm even when
        // the same approach on the precision cue comes out clean.
        const checkArm = spec.normal && (zone === 3 || zone === 4);
        const checkNeck = !zone && !!actor.profile.collar;
        const delays = checkArm ? [null, 0, 0.155] : checkNeck ? [null, 0.05] : [null];
        for (const delay of delays) {
          const group = delay == null ? stats : checkNeck ? night : timing;
          const game = spec.normal
              ? soloSwarm(spec)
              : new Run({ start, intro: true, night: group === night }),
            { p } = game;
          const label = [spec.gait || spec.id, zone, dir, delay ?? "precision"].join("/");
          for (let i = 0; i < 740; i++) {
            game.step(1 / 120, {
              ...approachInput(game, dir),
              part: i < zone ? 1 : 0,
              strike: p.ready && (delay == null ? p.precision : p.contact >= delay),
            });
            const hit = game.take().find((ev) => ev.data?.cut);
            const remaining =
              p.pass?.duration != null ? Math.round((p.pass.duration - p.pass.age) * 120) : Infinity;
            if (!hit && remaining > 7) continue;
            pose(game, actor, scout);
            const error = probe(actor.mesh, scout, hit, label + " at " + i, group, spec.normal);
            if (!hit) continue;
            if (hit.data.cut.zone !== zone) throw Error(label + " wrong zone");
            if (checkNeck) checkCollar(game, actor, scout, hit, label, error, collar);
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
  return {
    ...stats,
    timing,
    night,
    collar,
    shoulder: shoulderPasses(scout),
    driven: drivenPasses(scout),
    guard: guardedReturn(scout),
    team: teamReturn(),
  };
}
