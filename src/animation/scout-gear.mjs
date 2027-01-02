import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  DoubleSide,
} from "three";
import { tipDistance } from "./articulation.mjs";
import { cablePoint } from "../game/cables.mjs";
import { V, clamp, lerp, smooth, tau } from "../shared.mjs";

// Two articulated sheaths, hoses from the reels to the pommels and
// the cropped jacket hem. The soft parts share a single indexed draw.
// Rebuild their centre lines from the live joints and sampled wind,
// so a seek in the animation viewer doesn't leave the old pose behind.
const segments = 18,
  sides = 6,
  rows = 9,
  columns = 36;
const ring = Array.from({ length: sides }, (_, i) => {
  const u = (tau * i) / sides;
  return [0.0074 * Math.cos(u), 0.0074 * Math.sin(u)];
});
const tube = sides * (segments + 1);
const leather = tube * 2;
const size = leather + (rows + 1) * (columns + 1);
const inverse = new Matrix4(),
  local = new Matrix4(),
  waist = new Matrix4();
const rotation = new Quaternion(),
  counter = new Quaternion();
const start = new V(),
  end = new V(),
  tangent = new V(),
  out = new V(),
  drop = new V();
const side = new V(),
  up = new V(),
  breeze = new V(),
  normal = new V(),
  offset = new V();
const points = Array.from({ length: segments + 1 }, () => new V());

function fabric(map, back) {
  const geometry = new BufferGeometry();
  const tint = new BufferAttribute(new Float32Array(size * 3), 3);
  const uv = new BufferAttribute(new Float32Array(size * 2), 2);
  const index = [];
  const color = new Color();
  for (let i = 0; i < leather; i++) {
    const j = i % tube;
    color.set(j < sides || j >= tube - sides ? 0x493631 : 0x211f20);
    uv.setXY(i, -1, -1);
    tint.setXYZ(i, color.r, color.g, color.b);
    if (j < sides) continue;
    const b = (i + 1) % sides ? i + 1 : i + 1 - sides;
    index.push(i - sides, b - sides, i, b - sides, b, i);
  }
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      const k = leather + j * (columns + 1) + i;
      const x = (2 * i) / columns - 1;
      if (map) {
        // Sample only the painted lower seam. The crest stays on the
        // skin above this panel and follows the spine.
        uv.setXY(k, (back - 84 * x) / map.image.width, 1 - (364 + (41 * j) / rows) / map.image.height);
        color.setScalar(j === rows ? 0.48 : 0.94);
      } else color.set(j === rows ? 0x402a23 : j === rows - 1 ? 0x795947 : 0x614334);
      color.multiplyScalar(0.92 + 0.08 * Math.sin(i * 1.9 + j * 0.45));
      tint.setXYZ(k, color.r, color.g, color.b);
      if (!i || !j) continue;
      const prev = k - columns - 1;
      index.push(prev - 1, prev, k, prev - 1, k, k - 1);
    }
  }
  geometry.setIndex(index);
  geometry.setAttribute("color", tint);
  geometry.setAttribute("uv", uv);
  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(size * 3), 3).setUsage(DynamicDrawUsage),
  );
  const pieces = new Mesh(
    geometry,
    new MeshStandardMaterial({
      map: map || null,
      vertexColors: true,
      roughness: 0.79,
      side: DoubleSide,
    }),
  );
  if (map)
    pieces.material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
       if(vMapUv.y > 0.) {
         #include <map_fragment>
       }
    `,
      );
    };
  pieces.name = "Hoses and jacket hem";
  pieces.frustumCulled = false;
  pieces.visible = false;
  return pieces;
}

// A pull takes slack out of the line. The loop hangs below the glove at
// rest and trails the direction of travel when the harness is moving.
// Route the hose outside the jacket, belt and collar. Find one bow
// for the entire tube so both ends stay seated and the bend stays smooth.
const padding = [
  ["hips", 0.192],
  ["spine", 0.151],
  ["chest", 0.168],
  ["neck", 0.129],
  ["head", 0.141],
];
const body = padding.map(([name, r]) => ({ name, r, center: new V() }));
function route(s) {
  let bow = 0;
  for (let i = 1; i < segments; i++) {
    const u = i / segments;
    const curve = Math.max(0.43, 4 * u * (1 - u));
    for (const { r, center } of body) {
      offset.subVectors(points[i], center);
      const lateral = s * offset.dot(side);
      const across = (offset.lengthSq() - lateral * lateral) / (r * r);
      if (across >= 3.14) continue;
      const distance = r * (1 - 0.5 * across) - lateral;
      if (distance <= 0) continue;
      bow = Math.max(bow, (distance * (1 - smooth((across - 1) / 2.14))) / curve);
    }
  }
  return Math.min(bow, 0.48);
}
const base = new V(),
  axis = new V(),
  chord = new V(),
  outward = new V();
// Project each span normal to an edge or wire. With a joint as the
// obstacle there is no projection. Locate the nearest crossing, then
// spread the bend to both fittings so the hose stays seated and round.
function separate(origin, destination, radius) {
  let length = 0;
  if (destination) {
    length = axis.subVectors(destination, origin).length();
    if (length < 0.0001) return false;
    axis.divideScalar(length);
  }
  let closest = radius * radius,
    peak = 0;
  for (let i = 0; i < segments; i++) {
    offset.subVectors(points[i], origin);
    chord.subVectors(points[i + 1], points[i]);
    let along = 0,
      rate = 0;
    if (destination) {
      along = offset.dot(axis);
      rate = chord.dot(axis);
      offset.addScaledVector(axis, -along);
      chord.addScaledVector(axis, -rate);
    }
    const local = clamp(-offset.dot(chord) / Math.max(0.000001, chord.lengthSq()), 0, 1);
    const projection = along + rate * local;
    if (projection < 0 || projection > length) continue;
    const gap = offset.addScaledVector(chord, local).lengthSq();
    if (gap >= closest) continue;
    closest = gap;
    peak = clamp(i + local, 1, segments - 1);
    outward.copy(offset);
    if (gap < 1e-8) outward.crossVectors(destination ? axis : side, chord);
  }
  if (!peak) return false;
  outward.setLength(radius - Math.sqrt(closest));
  for (let i = 1; i < segments; i++) {
    const u = i < peak ? i / peak : (segments - i) / (segments - peak);
    points[i].addScaledVector(outward, smooth(1.15 * u));
  }
  return true;
}

function clearJoint(bone, radius) {
  bone.getWorldPosition(base).applyMatrix4(inverse);
  // A loop bent around an elbow can touch it on both sides.
  if (separate(base, null, radius)) separate(base, null, radius);
}

function clearEdge(blade) {
  blade.localToWorld(base.set(0, 0, 0.077)).applyMatrix4(inverse);
  normal.set(0, 0, tipDistance).applyMatrix4(blade.matrixWorld).applyMatrix4(inverse);
  separate(base, normal, 0.026);
}

const rest = new Quaternion();
const barrel = new V(0, 0, 1);
const across = new V(),
  baseAxis = new V();
const direction = new V();
function aim(hips, limb, sockets, p, hipAxis) {
  // Q is the left line, +X on the rig. On an orbit the two destination
  // sockets can exchange sides. Match by the span of the harness.
  const { swivel, s } = limb;
  const left = s > 0;
  let anchor = null;
  if (p?.cable === "roof") anchor = p.roof[left ? 0 : 1];
  if (p?.cable === "titan" && sockets) {
    const opposite = across.subVectors(sockets[1], sockets[0]).dot(hipAxis) < 0;
    anchor = sockets[left !== opposite ? 1 : 0];
  }
  // Hold the outgoing bearing as the free end returns, then settle
  // each guide independently. The hose has no load once detached.
  const spool = !anchor && p?.flightState?.takeup?.[left ? 1 : 0];
  const point = anchor ? (anchor.line?.guide ?? anchor) : spool && (spool.bent ? spool.guide : spool.tip);
  if (point) {
    hips.worldToLocal(direction.copy(point)).sub(swivel.position);
    direction.normalize();
    // Cant as far as the stop. At a side-on catch the inboard wire
    // runs over the lip of the guide instead of firing through the waist.
    const inboard = smooth((-s * direction.x - 0.24) / 0.45) * smooth((direction.z + 0.63) / 0.51);
    direction.x += inboard * (s * 0.02 - direction.x);
    direction.y *= 1 - 0.72 * inboard;
    direction.z += 1.05 * inboard;
    swivel.quaternion.setFromUnitVectors(barrel, direction.normalize());
    if (spool) swivel.quaternion.slerp(rest, smooth((spool.age - 0.012) / (spool.duration + 0.06)));
  } else swivel.quaternion.identity();
  return anchor;
}

function hose(pos, first, limb, other, wind, floor, pressure, p, t, anchor) {
  const { carrier, blade, s } = limb;
  carrier.localToWorld(start.set(0.128 * s, 0, 0.12)).applyMatrix4(inverse);
  blade.localToWorld(end.copy(limb.inlet)).applyMatrix4(inverse);
  // The reel takes up the loop under a trailing glove. Carry the
  // remaining slack aft in the slipstream as the scout accelerates.
  const run = (p?.flightState?.run || 0) * smooth(wind / 0.32);
  // Take up the excess loop between a raised guard and the hip.
  const spanLength = start.distanceTo(end);
  const reel = p?.selection ? 0.16 + 0.36 * smooth(spanLength / 0.75) : 1;
  const slack = (1 - smooth(spanLength / 1.28)) * (1 - 0.45 * run) * reel;
  drop
    .set(0, -1, 0)
    .addScaledVector(side, (0.38 - 0.19 * run) * s)
    .addScaledVector(breeze, 1.43 * wind + 0.71 * run);
  // Pull the loop across the span. A vertical glove above the
  // canister would otherwise fold both sides into a sharp V.
  // When the wrist passes the reel there may be only a few cm
  // between the couplers. Fade the projection there so a small
  // reversal cannot whip the entire loop through half a turn.
  tangent.subVectors(end, start);
  tangent.multiplyScalar(1 / Math.sqrt(0.096 + tangent.lengthSq()));
  out.copy(side).multiplyScalar(s);
  out.addScaledVector(tangent, -out.dot(tangent));
  const along = drop.dot(tangent);
  drop.addScaledVector(tangent, -0.88 * along).addScaledVector(out, 0.49 * Math.abs(along));
  drop.multiplyScalar((0.055 + 0.39 * slack) / Math.sqrt(0.12 + drop.lengthSq()));
  // Keep slack outside a raised elbow. In a hard reversal the old wind
  // can blow straight in across the glove. As the hand clears the reel,
  // guide its hose along the outside of the arm until the wind turns.
  const span = s * offset.subVectors(end, start).dot(side);
  const guide = smooth((span + 0.055) / 0.5) * Math.max(0, 0.05 - s * drop.dot(side));
  drop.addScaledVector(side, s * guide * pressure);
  // With crossed forearms, both pommels are beyond the centreline. Feed
  // the hoses around the front of the belt, under the opposite sleeve.
  const crossed = p?.selection && s * end.x < -0.05;
  for (let i = 0; i <= segments; i++) {
    const u = i / segments,
      curve = 4 * u * (1 - u);
    const p = points[i];
    p.lerpVectors(start, end, u);
    if (crossed) {
      // The reel on the far hip feeds around the outside of the
      // belt first. Take up the near loop before it reaches the glove.
      p.x += s * ((s > 0 ? 0.16 : 0.305) - 0.34 * u) * curve;
      p.y -= (0.123 + 0.164 * u) * curve;
      p.z += (s > 0 ? 0.306 - 0.153 * u : 0.31 - 0.197 * u) * curve;
    } else {
      p.addScaledVector(drop, curve);
      p.addScaledVector(out, (0.13 - 0.19 * u) * curve);
    }
    // Do not move either attachment when the scout kneels.
    p.y = Math.max(p.y, Math.min(floor, start.y, end.y));
  }
  clearJoint(limb.arm, 0.08);
  clearJoint(limb.fore, 0.063);
  clearJoint(limb.shin, 0.094);
  clearEdge(blade);
  clearEdge(other.blade);
  if (anchor) {
    limb.port.getWorldPosition(base);
    cablePoint(normal, base, anchor, p, 0.05, t, s);
    separate(base.applyMatrix4(inverse), normal.applyMatrix4(inverse), 0.022);
  }
  const clearance = crossed ? 0 : route(s);
  const ground = Math.min(floor, start.y, end.y);
  for (let i = 1; i < segments; i++) {
    const u = i / segments;
    points[i].addScaledVector(side, s * clearance * 4 * u * (1 - u));
    points[i].y = Math.max(points[i].y, ground);
  }
  up.set(1, 0, 0);
  for (let i = 0; i <= segments; i++) {
    const p = points[i];
    tangent.subVectors(points[Math.min(i + 1, segments)], points[Math.max(0, i - 1)]).normalize();
    out.crossVectors(tangent, up);
    if (out.lengthSq() < 0.00001) out.crossVectors(tangent, up.set(0, 1, 0));
    out.normalize();
    up.crossVectors(out, tangent).normalize();
    for (let k = 0; k < sides; k++) {
      const [x, y] = ring[k];
      offset.copy(p).addScaledVector(up, x).addScaledVector(out, y);
      pos.setXYZ(first + i * sides + k, offset.x, offset.y, offset.z);
    }
  }
}
// The crop sits over the shirt. Interpolate the seam between the
// chest and the waist, then let pressure and turn lift each side of it.
function hem(pos, chest, t, wind, turn) {
  chest.updateWorldMatrix(true, false);
  local.multiplyMatrices(inverse, chest.matrixWorld);
  waist.multiplyMatrices(inverse, chest.parent.matrixWorld);
  normal.copy(breeze).applyQuaternion(rotation.setFromRotationMatrix(local).invert());
  const gust = wind * normal.x;
  const back = wind * (0.71 - 0.29 * normal.z);
  for (let i = 0; i <= columns; i++) {
    const x = (2 * i) / columns - 1;
    const a = 1.59 * x;
    const ripple = 0.13 * Math.sin(9 * a - 15 * t) + 0.056 * Math.sin(17 * a - 19 * t);
    const flap = clamp(
      0.19 + 0.69 * back + 0.29 * gust * x + 0.29 * turn * x + ripple * (0.19 + wind),
      0.11,
      1.33,
    );
    const edge = 0.003 * Math.cos(17 * a) + 0.008 * (1 - smooth(Math.abs(x) * 7));
    const along = Math.cos(a),
      across = Math.sin(a);
    for (let j = 0; j <= rows; j++) {
      const v = j / rows;
      const curl = flap * smooth(v);
      const lift = 0.046 * v * (1 - Math.cos(curl));
      const wave = 0.047 * v * Math.sin(curl) + 0.003 * v * Math.sin(9 * a - 4 * t);
      const width = 0.134 - 0.015 * v + wave;
      const z = 0.079 - 0.008 * v + wave;
      offset.set(width * across, -0.003 - 0.067 * v + lift + edge * v * v, -z * along);
      normal.copy(offset).applyMatrix4(local);
      offset.add(chest.position).applyMatrix4(waist);
      normal.lerp(offset, 0.52 * v);
      pos.setXYZ(leather + j * (columns + 1) + i, normal.x, normal.y, normal.z);
    }
  }
}

export function scoutGear(m) {
  const soft = fabric(m.mesh?.material?.map, m.profile.back);
  m.root.add(soft);
  const { geometry } = soft;
  const pos = geometry.attributes.position;
  return (t, f, floor = 0.022, p) => {
    const { hips, chest } = m.bones;
    soft.visible = true;
    m.root.getWorldQuaternion(rotation).invert();
    inverse.copy(m.root.matrixWorld).invert();
    for (const { name, center } of body) m.bones[name].getWorldPosition(center).applyMatrix4(inverse);
    hips.getWorldQuaternion(counter);
    const hipAxis = baseAxis.set(1, 0, 0).applyQuaternion(counter);
    side.copy(hipAxis).applyQuaternion(rotation);
    if (f) breeze.copy(f.wind[1]).lerp(f.wind[2], 0.43).negate().applyQuaternion(rotation);
    else breeze.set(0, 0, 0);
    const wind = smooth(breeze.length() / 23);
    const turn = f ? clamp(f.bankLoad - 0.63 * f.shoulderLoad, -1, 1) : 0;
    breeze.normalize();
    for (const limb of m.sides) {
      const { carrier, thigh, s } = limb;
      // The upper strap takes most of the weight. Let a high knee swing
      // the lower strap without rotating the entire case into the belly.
      counter.copy(thigh.quaternion).invert();
      const bounce = f ? s * f.run * Math.sin(f.gait - 0.31) * 0.057 + f.recoil * 0.13 : 0;
      // As a wire pays out under load the forward end lifts and turns
      // away from the reel fitting. Keep the hose seated on its ferrule.
      const motor = s === 1 ? f?.reels?.left : f?.reels?.right;
      const pull = motor ? motor.load * (0.51 + 0.49 * motor.strain) : 0;
      carrier.rotation.set(
        lerp(0.32, 0.13, wind) + bounce - 0.31 * pull,
        -0.11 * turn + 0.205 * s * pull,
        s * 0.04 + 0.09 * turn,
      );
      carrier.quaternion.premultiply(rotation.identity().slerp(counter, 0.56));
      const other = m.sides[s === 1 ? 0 : 1];
      const anchor = aim(hips, limb, f?.sockets, p, hipAxis);
      hose(pos, s < 0 ? 0 : tube, limb, other, wind, floor, f?.reels?.manual || 0, p, t, anchor);
    }
    hem(pos, chest, t, wind, turn);
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
  };
}
