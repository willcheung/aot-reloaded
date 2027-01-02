// Directions and targets live in actor space, independent of the camera and game loop.
import { figureRig } from "../src/animation/rig.mjs";
import { titanHinges } from "../src/characters/titan-hinges.mjs";
import { armVolume, shoulderCap } from "../src/animation/arm-volume.mjs";
import { flexTitan } from "../src/animation/titan-muscles.mjs";
import { Euler, Quaternion, Vector3, Vector4 } from "three";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { reach } from "../src/animation/reach.mjs";
import { rotationLayer } from "../src/animation/retarget.mjs";
import tracks from "../src/animation/quaternius.json" with { type: "json" };
// Capture one frame after the actor's detail pass, in actor space.
// Pass a THREE.Matrix4 in bind units for travel relative to a chosen origin.
export function sample(actor, travel = null) {
  const joints = actor.list.map((bone) => {
    const position = bone.position.clone();
    const rotation = bone.quaternion.clone();
    const scale = bone.scale.clone();
    if (travel && bone === actor.bones.hips) {
      const local = bone.matrix.clone().compose(position, rotation, scale);
      local.premultiply(travel).decompose(position, rotation, scale);
    }
    return [bone.name, position.sub(bone.userData.rest).toArray(), rotation.toArray(), scale.toArray()];
  });
  const load = actor.skinLoad?.value.toArray();
  return load ? { joints, load } : { joints };
}

const degrees = Math.PI / 180;
const vec = (x, y, z) => new Vector3(x, y, z);
const rotation = () => new Quaternion();
function direction(axis) {
  if (!Array.isArray(axis) || axis.length !== 3 || !axis.every(Number.isFinite))
    throw Error("Expected an XYZ direction");
  const d = vec(...axis);
  if (d.lengthSq() < 1e-10) throw Error("A zero direction cannot orient a joint");
  return d.normalize();
}
function orient(bone, global) {
  const parent = bone.parent.getWorldQuaternion(rotation());
  bone.quaternion.copy(parent.invert().multiply(global));
}
function angles(bone, xyz) {
  orient(bone, rotation().setFromEuler(new Euler(...xyz.map((a) => degrees * a), "YXZ")));
}
// Match a bone axis first, then place its front plane with an independent roll.
function aim(bone, restAxis, target, front, roll = 0) {
  const axis = direction(target);
  const q = rotation().setFromUnitVectors(restAxis.clone().normalize(), axis);
  const zero = vec(0, 0, 1).applyQuaternion(q).projectOnPlane(axis).normalize();
  const goal = vec(...front)
    .projectOnPlane(axis)
    .normalize();
  if (goal.lengthSq() < 0.5 || zero.lengthSq() < 0.5) throw Error("Ambiguous twist for " + bone.name);
  const cosine = zero.dot(goal);
  const sine = zero.cross(goal).dot(axis);
  orient(
    bone,
    rotation()
      .setFromAxisAngle(axis, Math.atan2(sine, cosine) + roll * degrees)
      .multiply(q),
  );
}
const length = (side) => side.shin.userData.rest.length() + side.foot.userData.rest.length();
function plant(side, leg) {
  const { thigh, shin, foot } = side;
  const [x, z] = leg.offset;
  const a = shin.userData.rest.length(),
    b = foot.userData.rest.length();
  const target = vec(x * (a + b), foot.userData.ref.y, z * (a + b));
  const delta = target.clone().sub(thigh.getWorldPosition(vec()));
  const d = delta.length();
  if (d >= a + b || d <= Math.abs(a - b))
    throw Error(foot.name + " cannot reach its mark. Lower the pelvis or narrow the stride.");
  const axis = delta.clone().normalize();
  const pitch = leg.knee * degrees;
  const pole = vec(Math.sin(pitch), 0, Math.cos(pitch)).projectOnPlane(axis).normalize();
  if (pole.lengthSq() < 0.5) throw Error("Knee direction coincides with leg axis");
  const along = (d * d + a * a - b * b) / (2 * d);
  const knee = axis
    .clone()
    .multiplyScalar(along)
    .addScaledVector(pole, Math.sqrt(a * a - along * along));
  aim(thigh, shin.userData.rest, knee.toArray(), pole.toArray(), leg.thighRoll);
  aim(shin, foot.userData.rest, delta.sub(knee).toArray(), pole.toArray(), leg.shinRoll);
  angles(foot, [0, leg.yaw, 0]);
  if (foot.getWorldPosition(vec()).distanceTo(target) > 1e-6) throw Error("Foot moved off its mark");
}
// Wrist target offsets are relative to the shoulder, in arm lengths.
// The pole sets the elbow's plane. Solve the wrist first, then distribute
// roll from the elbow through the forearm to the knuckles.
function solveArm(side, arm) {
  if (!arm.target) return arm;
  const { arm: upper, fore, hand } = side;
  const at = upper.getWorldPosition(vec());
  const length = fore.userData.rest.length() + hand.userData.rest.length();
  const aim = vec(...arm.target).multiplyScalar(length);
  const pole = direction(arm.pole);
  if (aim.length() < 1e-6 || aim.clone().normalize().cross(pole).length() < 0.01)
    throw Error("Ambiguous elbow pole for " + upper.name);
  const goal = at.clone().add(aim);
  reach(upper, fore, hand, goal, 1, pole);
  const elbow = fore.getWorldPosition(vec()),
    wrist = hand.getWorldPosition(vec());
  if (wrist.distanceTo(goal) > 0.0001) throw Error("Wrist target beyond natural reach at " + upper.name);
  const line = wrist.sub(elbow).normalize();
  const tilt = arm.wristLift || 0;
  const hinge = vec(0, 1, 0).projectOnPlane(line).normalize();
  const knuckles = line
    .clone()
    .addScaledVector(hinge, Math.tan(tilt * degrees))
    .normalize();
  return { ...arm, upper: elbow.sub(at).toArray(), forearm: line.toArray(), hand: knuckles.toArray() };
}
function poseArm(side, arm) {
  aim(side.arm, side.fore.userData.rest, arm.upper, arm.forearm, arm.upperRoll);
  const roll = rotation().setFromAxisAngle(direction(arm.hand), degrees * arm.palmRoll);
  const edge = vec(...arm.thumb)
    .applyQuaternion(roll)
    .toArray();
  aim(side.fore, side.hand.userData.rest, arm.forearm, edge, arm.forearmRoll);
  aim(side.hand, vec(0, -1, 0), arm.hand, edge);
}
// Shape the pose on a fresh display skeleton. Leave every existing actor alone.
export function poseRig(id, design) {
  const actor = figureRig(id);
  titanHinges(actor);
  actor.root.add(actor.bones.hips);
  const { bones, sides } = actor;
  if (sides[0].scapula) actor.skinLoad = { value: new Vector4() };
  for (const name of ["hips", "spine", "chest", "neck", "head"]) angles(bones[name], design.core[name]);
  if (design.layer) {
    const { clip, weight, phase, mirror = false } = design.layer;
    const channels = tracks[clip];
    if (!channels || Object.keys(channels.tracks).some((n) => n !== "chest" && n !== "spine"))
      throw Error("Choose a torso layer from the game bank");
    if (![weight, phase].every((v) => v >= 0 && v <= 1)) throw Error("Invalid blend or phase");
    rotationLayer(channels)(actor, phase, weight, mirror);
    for (const key of ["neck", "head"]) angles(bones[key], design.core[key]);
  }
  bones.hips.position.y = sides[0].foot.userData.ref.y + design.height * length(sides[0]);
  for (const side of sides) {
    const settings = side.s < 0 ? design.negative : design.positive;
    poseArm(side, solveArm(side, settings.arm));
    plant(side, settings.leg);
    if (side.olecranon) armVolume(side, actor.scale, actor.profile);
    if (side.deltoid) shoulderCap(side, actor.scale, actor.profile);
  }
  if (sides[0].scapula) flexTitan(actor, 0.5, design.effort || {});
  // Finger chains, hair pivots and surface channels vary across the cast.
  const local = design.details?.[id];
  if (local) {
    for (const [name, values] of Object.entries(local.rotation || {})) {
      const bone = bones[name];
      if (!bone) throw Error("Missing detail joint " + name);
      bone.rotation.set(...values);
    }
    if (local.load && actor.skinLoad) actor.skinLoad.value.fromArray(local.load);
  }
  actor.root.updateMatrixWorld(true);
  for (const bone of actor.list) {
    if (!bone.matrixWorld.elements.every(Number.isFinite)) throw Error("Invalid joint " + bone.name);
    if (
      bone !== bones.hips &&
      bone.position.distanceTo(bone.userData.rest) > 1e-8 &&
      /^(fore|hand|foot|shin)-?1$/.test(bone.name)
    )
      throw Error("Changed limb length at " + bone.name);
  }
  return actor;
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [id, path] = process.argv.slice(2);
  if (!id || !path) throw Error("Supply a profile ID and pose JSON");
  const actor = poseRig(id, JSON.parse(readFileSync(path)));
  console.log(JSON.stringify([sample(actor)]));
}
