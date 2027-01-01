// All transformations are local deltas, so rest proportions survive
// retargeting and the engine's contact, hit and attachment bones stay untouched.
import { Euler, Quaternion, Vector3 } from "three";
import { bindBootSupport, fieldClearance, fitBreeches, fitLine, fitSleeve } from "./fitting.mjs";
import { strokeTime, firstContact } from "../../game/flight.mjs";
import { defaultGrip } from "../../animation/articulation.mjs";

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const radians = Math.PI / 180;
const smooth = (t) => t * t * (3 - 2 * t);
const rotation = ([y, x, z]) =>
  new Quaternion().setFromEuler(new Euler(x * radians, y * radians, z * radians, "YXZ"));

function scarfWind(time, weight = 0) {
  const load = clamp(weight);
  return load * (0.88 + 0.12 * Math.sin(12.7 * time + 0.6)) + 0.04 * (1 - load) * (1 + Math.sin(3 * time));
}

/** Airborne load and wave phase in cycles. The same controller tick always
 * produces the same cut, irrespective of playback rate or the previous seek.
 * A run, a landing and a stopped Scout all return exactly to the basis. */
function jacketFlow(p, time = 0) {
  if (!p || p.ground || !(p.air > 0)) return { Flight: 0, Ripple: 0 };
  const wind = p.flightState?.wind?.[1] ?? p.vel;
  const speed = Math.hypot(wind?.x ?? 0, wind?.y ?? 0, wind?.z ?? 0);
  const fall = Math.max(0, -(p.vel?.y ?? 0));
  const height = Number.isFinite(p.floor) && p.pos ? p.pos.y - p.floor : Infinity;
  const landing = smooth(clamp(height / (0.12 + 0.108 * fall)));
  const load = smooth(clamp(p.air)) * landing * (0.28 + 0.72 * smooth(clamp(speed / 21)));
  return { Flight: load, Ripple: 2.18 * time + 0.009 * Math.min(56, speed) };
}

function jacketWeights(load = 0, phase = 0) {
  return [0, 1, 2].map((index) => (clamp(load) * (1 + Math.cos(2 * Math.PI * (phase - index / 3)))) / 3);
}

const airKeys = ["FlightA", "FlightB", "FlightC"];

function expression(source) {
  const { eyelid, partLips, gaze } = source.mesh.material.userData;
  return {
    Blink: clamp(eyelid.value),
    Part: clamp(partLips.value),
    Resolve: clamp(Math.abs(source.bones.browLeft.rotation.z) / 0.089),
    LookLeft: clamp(-gaze.value.x),
    LookRight: clamp(gaze.value.x),
    LookUp: clamp(gaze.value.y),
    LookDown: clamp(-gaze.value.y),
  };
}

// GLTFLoader removes dots from bone names. Restore only the digit suffixes.
const sourceName = (name) => name.replace(/^(glove|pad)(-?1)\.?([0-4])$/, "$1$2.$3");

// Copy the bow of the real Scout hose. The compressed GLB keeps ten joints
// per line, sampled on alternate rings of the 18-segment controller tube.
function lineOffsets(source, side, points, scale) {
  const soft = source.root.children.find((o) => o.name === "Hoses and jacket hem");
  if (!soft?.visible) return false;
  const position = soft.geometry.attributes.position;
  const offset = side < 0 ? 0 : 19 * 6;
  const v = new Vector3(),
    inv = source.bones.hips.quaternion.clone().invert();
  if (position.count < offset + 19 * 6) throw Error("Unexpected Scout hose topology");
  for (let i = 0; i < 10; i++) {
    const point = points[i].setScalar(0);
    for (let j = 0; j < 6; j++) point.add(v.fromBufferAttribute(position, offset + i * 12 + j));
    point.multiplyScalar(scale / 6).applyQuaternion(inv);
  }
  for (let i = 1; i < 9; i++) points[i].sub(v.lerpVectors(points[0], points[9], i / 9));
  points[0].setScalar(0);
  points[9].setScalar(0);
  return true;
}
export const gearScale = 0.906;

export function bindScout(root) {
  const bones = {},
    base = new Map(),
    expressions = [],
    leather = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (o.isBone) {
      bones[o.name] = o;
      const parent = o.parent.getWorldQuaternion(new Quaternion());
      base.set(o, { p: o.position.clone(), q: o.quaternion.clone(), parent, inv: parent.clone().invert() });
    }
    if (!o.morphTargetDictionary) return;
    if (airKeys.every((key) => key in o.morphTargetDictionary)) {
      leather.push({ mesh: o, indices: airKeys.map((key) => o.morphTargetDictionary[key]) });
    } else expressions.push(o);
  });
  // Reject incomplete assets while the loader can still use the procedural
  // model. Cable clearance and blade trails need both sides on the first hit.
  const keys = ["hips", "spine", "chest", "head", "neck", "napeLocks", "bobLeft", "bobRight"];
  for (const s of [-1, 1]) {
    for (const part of [
      "arm",
      "fore",
      "hand",
      "thigh",
      "shin",
      "foot",
      "blade",
      "tip",
      "carrier",
      "port",
      "swivel",
      "ear",
      "nape",
      "fold",
    ])
      keys.push(part + s);
  }
  for (const required of keys) {
    if (!bones[required]) throw new Error("Scout joint is missing — " + required);
  }
  const support = bindBootSupport(root, bones);
  const joints = Object.values(bones).map((to) => ({ to, key: sourceName(to.name), rest: base.get(to) }));
  const delta = new Vector3(),
    orient = new Quaternion();
  const lines = [];
  for (const s of [-1, 1]) {
    const carrier = bones["carrier" + s],
      blade = bones["blade" + s],
      swivel = bones["swivel" + s];
    const links = Array.from({ length: 10 }, (_, i) => bones["line" + s + "_0" + i]);
    const local = (node, link) => node.worldToLocal(link.getWorldPosition(new Vector3()));
    const corrections = [
      [blade, "blade", defaultGrip(s).clone().invert()],
      [carrier, "carrier", new Quaternion().setFromEuler(new Euler(0.32, 0, s * 0.04)).invert()],
      [swivel, "swivel", new Quaternion()],
    ];
    const path = links.map(() => new Vector3());
    const directions = links.map((_, i) =>
      new Vector3()
        .subVectors(links[Math.min(i + 1, 9)].position, links[Math.max(i - 1, 0)].position)
        .normalize(),
    );
    lines.push({
      s,
      carrier,
      blade,
      links,
      path,
      directions,
      corrections,
      outlet: local(carrier, links[0]),
      inlet: local(blade, links[9]),
    });
  }
  function rotate(joint, value) {
    const rest = base.get(joint);
    joint.quaternion.copy(rest.inv).multiply(value).multiply(rest.parent).multiply(rest.q);
  }
  function hoses(source) {
    root.updateMatrixWorld(true);
    const a = new Vector3(),
      b = new Vector3(),
      bend = new Vector3();
    for (const line of lines) {
      const { s, carrier, blade, links, path, directions } = line;
      const hips = bones.hips;
      hips.worldToLocal(carrier.localToWorld(a.copy(line.outlet)));
      hips.worldToLocal(blade.localToWorld(b.copy(line.inlet)));
      const live = lineOffsets(source, s, path, gearScale);
      if (!live) {
        bend.set(s * 0.04, -0.115, -0.022).applyQuaternion(orient.copy(hips.quaternion).invert());
        path.forEach((v, i) => v.copy(bend).multiplyScalar((4 * i * (9 - i)) / 81));
      }
      for (let i = 0; i < 10; i++) {
        path[i].add(delta.lerpVectors(a, b, i / 9));
      }
      if (live) fitLine(line, bones);
      for (let i = 0; i < 10; i++) {
        links[i].position.copy(path[i]);
        delta.subVectors(path[Math.min(i + 1, 9)], path[Math.max(i - 1, 0)]).normalize();
        links[i].quaternion.setFromUnitVectors(directions[i], delta).multiply(base.get(links[i]).q);
      }
    }
    root.updateMatrixWorld(true);
  }
  // Nine cross sections share the controller's wind, drum clearance and
  // landing pose. Constrain the distance between them so a short fold in
  // the streamer can't turn the much broader embroidered panel inside out.
  const cape = joints
    .filter(({ key }) => /^cape\d+$/.test(key))
    .sort((a, b) => +a.key.slice(4) - +b.key.slice(4))
    .map(({ to, rest }) => ({ to, rest, target: rest.p.clone() }));
  const widthAxis = new Vector3(1, 0, 0),
    slope = new Vector3();
  function drape(source, player) {
    if (!cape.length) return;
    const grid = source.cape;
    const load = player ? clamp(source.silk?.weight ?? 0) : 0;
    const end = cape.length - 1;
    for (let i = 1; i <= end; i++) cape[i].to.scale.x = 1 + (0.29 * load * i) / end;
    if (!grid || (!player && !source.fallen)) return;
    const { widthSegments: cols, heightSegments: rows } = grid.parameters;
    for (let i = 1; i <= end; i++) {
      const { rest, target } = cape[i];
      const t = i / end;
      const row = Math.round(t * rows);
      delta.fromBufferAttribute(grid.attributes.position, row * (cols + 1) + (cols >> 1));
      delta.multiplyScalar(gearScale);
      delta.z -= 0.037 * t;
      delta.applyQuaternion(rest.inv).add(bones.neck.position);
      target.copy(rest.p).lerp(delta, smooth(clamp(t / 0.3)) * (0.46 + 0.54 * load));
    }
    for (let i = 1; i <= end; i++) {
      const { to, rest, target } = cape[i],
        prev = cape[i - 1];
      const span = rest.p.distanceTo(prev.rest.p);
      delta.subVectors(target, prev.target);
      if (i < end) delta.lerp(slope.subVectors(cape[i + 1].target, prev.target).multiplyScalar(0.5), 0.43);
      if (i > 1) delta.lerp(slope.subVectors(target, cape[i - 2].target).multiplyScalar(0.5), 0.43);
      // At the free edge there is no next row. Span the last three rows
      // so a tight curl of the streamer cannot flip the hem in one tick.
      if (i === end && i >= 3) {
        const chord = slope.subVectors(target, cape[i - 3].target).multiplyScalar(1 / 3);
        delta.lerp(chord, 0.75 * load);
      }
      // Lift the train off the gas reel before letting it turn across the back.
      delta.z = Math.min(delta.z, -load * (i < 4 ? 0.047 : 0.023));
      delta.setLength(span);
      to.position.copy(prev.to.position).add(delta);
      // Rotate the folds and the raised crest with the tangent of the fabric.
      const pitch = Math.atan2(-delta.z, -delta.y);
      orient.setFromAxisAngle(widthAxis, pitch * load);
      rotate(to, orient);
    }
  }
  function cloth(load = 0, phase = 0) {
    if (!leather.length) return;
    const weights = jacketWeights(load, phase);
    for (const { mesh, indices } of leather)
      for (let k = 0; k < 3; k++) mesh.morphTargetInfluences[indices[k]] = weights[k];
  }
  function face(values) {
    const blink = clamp(values.Blink ?? 0);
    const pose = { ...values, LidFollow: 4 * blink * (1 - blink) };
    for (const mesh of expressions) {
      for (const [key, index] of Object.entries(mesh.morphTargetDictionary)) {
        mesh.morphTargetInfluences[index] = clamp(pose[key] ?? 0);
      }
    }
  }
  function liftLocks(pitch, yaw, lean) {
    const lift = clamp((-pitch - 2) / 14);
    for (const [key, side] of [
      ["bobLeft", -1],
      ["bobRight", 1],
      ["napeLocks", 0],
    ]) {
      if (!bones[key]) continue;
      const swing = clamp((side * yaw) / 48);
      const tilt = clamp((-side * lean) / 4);
      const roll = side * (6.2 * lift + 16 * swing + 2.2 * swing * (1 - swing) + 2.1 * tilt);
      const reach = clamp((-side * yaw - 45) / 16);
      bones[key].position.y +=
        0.015 * swing + 0.006 * tilt + 0.011 * reach + Math.abs(side) * (0.009 * clamp(pitch / 16));
      bones[key].quaternion.multiply(rotation([0, 12 * lift, roll]));
    }
  }
  function dressScarf(yaw, pitch, roll, breeze, slip = 0) {
    const wrap = bones.muffler;
    if (!wrap) return;
    const nod = clamp((pitch - 1) / 15);
    const swing = clamp(Math.abs(yaw) / 48);
    // The inside of the folded left sleeve passes within millimetres of the
    // fringe at full reach. Give the knot a little more side travel there.
    const through = clamp((slip - 0.86) / 0.14);
    const clear = smooth(through);
    rotate(wrap, rotation([0, 5.1 * nod, 0.28 * roll - 0.042 * yaw * nod]));
    wrap.position.y -= 0.001 * nod * (4.2 + 5.9 * swing);
    for (const [sign, id] of [
      [-1, "L"],
      [1, "R"],
    ]) {
      const knot = bones["knot" + id],
        tail = bones["tail" + id];
      if (knot)
        rotate(knot, rotation([0, -4.25 * breeze, (1.25 * sign - 1) * breeze + 10.5 * slip + 4.75 * clear]));
      if (tail)
        rotate(
          tail,
          rotation([
            1.35 * sign * breeze,
            -11.3 * breeze,
            (1.96 * sign - 2.23) * breeze + 10.1 * slip + 1.55 * clear,
          ]),
        );
    }
  }
  // The game leans the entire chest up to 70 degrees at speed. The film-style
  // high stand leaves less room behind the skull than the game's short cut.
  // Keep the look direction. Pivot mostly at the base of the skull, opening
  // space above the roll as the runner extends the neck.
  function neckline(source, wind) {
    const sight = source.bones.neck.quaternion.clone().multiply(source.bones.head.quaternion);
    const a = new Euler().setFromQuaternion(sight, "YXZ");
    const pitch = a.x / radians,
      yaw = a.y / radians,
      lean = a.z / radians;
    const lift = clamp((-pitch - 13) / 55);
    const drop = clamp((pitch - 15) / 21);
    const tilt = clamp((Math.abs(lean) - 5) / 30);
    const baseTilt = rotation([yaw * 0.24, clamp(pitch * 0.24, -6.5, 4), clamp(lean * 0.28, -3, 3)]);
    rotate(bones.neck, baseTilt);
    rotate(bones.head, baseTilt.clone().invert().multiply(sight));
    const rise = 0.037 * lift + 0.011 * drop + 0.015 * tilt;
    delta.set(0, rise, 0.005 * lift + 0.007 * drop).applyQuaternion(baseTilt.invert());
    bones.head.position.add(delta);
    // Short fibres carry a fraction of the game's longer guide motion. The
    // roll at the back turns upwards to clear the higher field collar.
    for (const id of [
      "bobLeft",
      "bobRight",
      "napeLocks",
      "temple1",
      "temple-1",
      "cheek1",
      "cheek-1",
      "nape1",
      "nape-1",
      "ear1",
      "ear-1",
    ]) {
      const strand = bones[id];
      if (strand) strand.quaternion.slerp(base.get(strand).q, 0.63);
    }
    // A cropped undercut already clears the collar.
    if (cape.length) return;
    liftLocks(pitch, yaw, lean);
    if (bones.muffler) {
      // As a sword arm crosses the sternum, let the cloth flatten
      // against the shirt and slip to the other side of the elbow.
      let slip = 0;
      for (const side of [-1, 1]) {
        const fore = bones["fore" + side];
        const arm = bones["arm" + side];
        const dir = delta.copy(fore.position).applyQuaternion(arm.quaternion).normalize();
        slip -= side * smooth(clamp((-side * dir.x - 0.045) / 0.27)) * smooth(clamp((dir.z - 0.12) / 0.4));
      }
      dressScarf(yaw, pitch, lean, wind * (1 - Math.abs(slip)), slip);
    }
    // On the banked follow-through the bob rides up the lower shoulder. Use
    // the lean in the chest frame, separate from the user's manual head turn.
    const bank = clamp((Math.abs(lean) - 6) / 17);
    const lowSide = lean > 0 ? -1 : 1;
    const skirt = bones[lowSide < 0 ? "bobLeft" : "bobRight"];
    skirt.position.add(
      delta
        .set(lowSide * 0.014, 0.027, 0)
        .multiplyScalar(bank)
        .applyQuaternion(sight.clone().invert()),
    );
    // As the crown banks and the chin drops, a world-space lift points
    // into the cheek in head space. Keep the inner tips outside the jaw.
    const clearance = smooth(clamp((Math.abs(lean) - 12) / 12)) * smooth(clamp((pitch + 11) / 10));
    skirt.position.x += lowSide * 0.018 * clearance;
    skirt.position.z += 0.004 * clearance;
    const sideTurn = clamp((Math.abs(yaw) - 25) / 19);
    bones.napeLocks.position.add(
      delta.set(0, 0.009, -0.011).multiplyScalar(sideTurn).applyQuaternion(sight.clone().invert()),
    );
    if (lift > 0) {
      // At maximal sprint lean the head is nearly horizontal. Sweep the lower
      // nape past the back stand in chest space, maintaining the scalp root.
      // Start the sweep before the lower nape meets the rear corner
      // of the stand during recovery. Soften the lift at intermediate pitch.
      const slide = clamp((-pitch - 21) / 34);
      const aft = delta.set(0, 0.002 * slide, -0.029 * slide).applyQuaternion(sight.clone().invert());
      bones.napeLocks.position.add(aft);
      bones.napeLocks.position.y += 0.063 * lift + 0.005 * Math.sin(Math.PI * lift) ** 2;
      bones.napeLocks.position.z += 0.006 * lift;
      bones.napeLocks.rotateX(0.32 * lift);
      for (const s of [-1, 1]) {
        const side = bones[s < 0 ? "bobLeft" : "bobRight"];
        side.position.y += 0.011 * lift;
        bones["ear" + s].position.addScaledVector(aft, 0.48);
        side.rotateZ(0.14 * lift * s);
        bones["ear" + s].position.y += 0.023 * lift;
        bones["nape" + s].position.y += 0.007 * lift;
      }
    }
  }

  // In a locked aerial pass the shorter Scout can otherwise swing behind
  // the scored cut. Carry the body with the striking edge through contact.
  // Share the correction across paired blades and ease out before recovery.
  const marker = new Vector3(),
    shift = new Vector3();
  function fitCut(source, player) {
    const action = player?.flightState?.action;
    if (!action?.locked || action.move === "vault" || action.cancel != null || player.ground) return;
    const t = strokeTime(action);
    const weight = smooth(clamp((0.154 - Math.abs(t)) / 0.134)) * smooth(clamp(action.age / 0.1));
    if (!weight) return;
    const back = action.double && action.age > 2 * firstContact(action);
    const lead = back ? -action.dir : action.dir;
    shift.setScalar(0);
    for (const side of source.sides) {
      if (!action.paired && side.s !== lead) continue;
      const s = side.s;
      // Sample the outer half of the finite edge, where the contact solver aims.
      shift.addScaledVector(side.blade.getWorldPosition(marker), 0.28);
      shift.addScaledVector(side.tip.getWorldPosition(marker), 0.72);
      shift.addScaledVector(bones["blade" + s].getWorldPosition(marker), -0.28);
      shift.addScaledVector(bones["tip" + s].getWorldPosition(marker), -0.72);
    }
    root.position.addScaledVector(shift, weight * (action.paired ? 0.5 : 1));
  }

  function place(source, time, player) {
    source.root.updateMatrixWorld(true);
    root.position.copy(source.root.position);
    root.quaternion.copy(source.root.quaternion);
    for (const { to, key, rest } of joints) {
      to.position.copy(rest.p);
      const from = source.bones[key];
      if (!from) {
        to.quaternion.copy(rest.q);
        continue;
      }
      // The Blender joints may point along the limbs. Scout's rest frame is Y up.
      rotate(to, from.quaternion);
      if (from.userData.rest) {
        delta.subVectors(from.position, from.userData.rest).applyQuaternion(rest.inv);
        to.position.addScaledVector(delta, gearScale);
      }
    }
    neckline(source, scarfWind(time, player ? source.silk?.weight : 0));
    face(expression(source));
    const flow = jacketFlow(player, time);
    cloth(flow.Flight, flow.Ripple);
    drape(source, player);
    for (const line of lines) {
      const limb = source.sides[line.s < 0 ? 0 : 1];
      fitBreeches(bones, base, source, line.s);
      fitSleeve(bones, line.s);
      for (const [joint, kind, rebase] of line.corrections) {
        const part = limb[kind];
        if (part) rotate(joint, orient.copy(part.quaternion).multiply(rebase));
      }
    }
    root.updateMatrixWorld(true);
    support?.(source, player?.floor);
    for (const line of lines) fieldClearance(line, bones);
    fitCut(source, player);
    hoses(source);
  }
  return { bones, place, lines };
}
