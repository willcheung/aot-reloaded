// Dress the skin and equipment around the authoritative controller pose.
// Corrections are in metres, evaluated from the current frame so seeking is deterministic.
import { Quaternion, Vector3 } from "three";
import { sole, solePoint } from "../../animation/scout-sole.mjs";

function ease(low, high, t) {
  const a = Math.min(1, Math.max(0, (t - low) / (high - low)));
  return a * a * (3 - 2 * a);
}
const v = () => new Vector3();

// Two extra cosmetic joints slide only the top of the trousers and the straps,
// keeping the named hip, knee and foot pivots fixed as the thigh folds against the belt.
export function fitBreeches(bones, rest, source, s) {
  const bone = bones["fold" + s];
  if (!bone) return;
  const leg = source.bones["thigh" + s].quaternion;
  const forward = v().set(0, -1, 0).applyQuaternion(leg);
  const pressure = ease(-0.32, 0.72, forward.y) * ease(0.11, 0.54, forward.z);
  const shift = v()
    .set(0.009 * s, -0.068, 0.078)
    .multiplyScalar(pressure);
  const crossed = ease(0.36, 0.7, s * forward.x) * ease(-0.5, -0.14, forward.y) * ease(0.4, 0.71, forward.z);
  shift.y -= 0.033 * crossed;
  shift.applyQuaternion(leg.clone().invert()).applyQuaternion(rest.get(bone).inv);
  bone.position.add(shift);
}

// Give the sleeve a little space over the breast webbing as the arm sweeps
// across the front. Shoulder, elbow, wrist and weapon stay on their tracks.
export function fitSleeve(bones, s) {
  const fold = bones["sleeve" + s];
  if (!fold) return;
  const q = bones["arm" + s].quaternion;
  const dir = bones["fore" + s].position.clone().applyQuaternion(q).normalize();
  const cross = ease(0.045, 0.285, -s * dir.x) * ease(0.18, 0.51, dir.z);
  if (!cross) return;
  const slip = v()
    .set(0.026 * s, -0.002, 0.037)
    .multiplyScalar(cross);
  fold.position.add(slip.applyQuaternion(q.clone().invert()));
}

// Keep the standard hip cases clear of the leg, jacket and passing sword hand.
// In case coordinates X goes out, Y up, and the spare tangs emerge along +Z.
// Find one lateral displacement for the complete rigid case. A second slide lets
// the guard and pommel pass over the rear bottle in a two-handed streamline.
export function fieldClearance(line, bones) {
  const { carrier, blade, s, corrections } = line;
  const basis = carrier.getWorldQuaternion(new Quaternion()).multiply(corrections[1][2].clone().invert());
  const inverse = basis.clone().invert();
  const centre = carrier.getWorldPosition(v());
  const local = (p) => p.sub(centre).applyQuaternion(inverse);
  const point = (j) => local(bones[j].getWorldPosition(v()));
  const from = point("fold" + s),
    knee = point("shin" + s);
  const swivel = point("swivel" + s),
    port = point("port" + s);
  const u = v();
  let open = 0,
    drop = 0,
    tilt = 0;
  function avoid(p, r) {
    const end = Math.max(0, Math.abs(p.z) - 0.168);
    const along = Math.max(0, Math.abs(p.y) - 0.106);
    const r2 = r * r - along * along - end * end;
    if (r2 <= 0) return;
    const prevent = p.x * s + 0.046 + Math.sqrt(r2);
    // Blend into the clearance region instead of switching on the case edges.
    open = Math.max(open, prevent * ease(0, 0.42, r2 / (r * r)));
  }
  for (let i = 1; i <= 9; i++) {
    avoid(u.lerpVectors(from, knee, i / 10), i < 5 ? 0.089 : 0.076);
  }
  for (let i = 0; i <= 3; i++) {
    avoid(u.lerpVectors(swivel, port, i / 3), 0.038);
  }
  const hip = point("hips");
  const axes = bones.hips.getWorldQuaternion(new Quaternion()).premultiply(inverse);
  const waist = (x, y, z, r) =>
    avoid(
      u
        .set(x * s, y, z)
        .applyQuaternion(axes)
        .add(hip),
      r,
    );
  waist(0.123, 0.017, 0, 0.046);
  waist(0.127, 0.045, -0.047, 0.041);
  waist(0.134, 0.056, -0.109, 0.035);
  waist(0.153, 0.043, -0.057, 0.034);
  waist(0.155, 0.047, -0.027, 0.034);
  // Cover the low, backward-turned arms of the waist reel. The visual shell
  // spans the otherwise open notch between the frame and the diagonal support.
  waist(0.15, -0.037, -0.17, 0.024);
  waist(0.151, -0.037, -0.139, 0.027);
  waist(0.155, -0.029, -0.111, 0.026);
  waist(0.153, 0.017, -0.096, 0.025);
  waist(0.147, 0.076, -0.092, 0.026);
  // The standard reel has two long curved braces below the belt.
  waist(0.218, -0.027, -0.078, 0.018);
  waist(0.197, -0.013, -0.086, 0.018);
  waist(0.175, -0.007, -0.097, 0.018);
  open = Math.min(0.099, Math.max(0, open));

  const pommel = local(blade.localToWorld(line.inlet.clone()));
  const handle = local(blade.getWorldPosition(v())),
    tip = point("tip" + s);
  function under(p, r) {
    const dx = Math.max(0, Math.abs(s * p.x - open - 0.026) - 0.075);
    const dz = Math.max(0, Math.abs(p.z) - 0.168);
    const near = ease(r + 0.062, 0.006, Math.hypot(dx, dz));
    const above = ease(-0.079, 0.045, p.y);
    drop = Math.max(drop, (0.111 + r - p.y) * near * above);
  }
  const elbow = point("fore" + s),
    wrist = point("hand" + s);
  for (let i = 0; i <= 6; i++) under(u.lerpVectors(elbow, wrist, i / 6), 0.056 - i * 0.001);
  under(pommel, 0.031);
  under(handle, 0.069);
  for (let i = 0; i <= 12; i++) under(u.lerpVectors(handle, tip, i / 12), i < 2 ? 0.048 : 0.026);
  // During the roof catch the hand passes behind the case, so the heel
  // of the grip can swing lower than the guard. Let the back of the case
  // pitch down on its stays. Ease in before the hand enters the silhouette.
  const rear = ease(0.038, -0.145, pommel.z) * ease(-0.565, -0.331, pommel.z);
  const close = ease(0.23, 0.091, Math.abs(pommel.x * s - open));
  const load = rear * close * ease(0.195, 0.015, pommel.y);
  drop = Math.min(0.084, Math.max(0.073 * load, drop + 0.027 * load));
  tilt = Math.min(0.48, load * 0.49);
  // Compose the rotation in the equipment's own frame, then put it back
  // in the rig's local coordinates. Only this visual mount moves.
  if (tilt > 0.00001) {
    const ref = corrections[1][2];
    const pitch = new Quaternion().setFromAxisAngle(u.set(1, 0, 0), -tilt);
    carrier.quaternion.multiply(ref.clone().invert()).multiply(pitch).multiply(ref);
  }
  u.set(s * open, -drop, 0).applyQuaternion(basis);
  u.applyQuaternion(carrier.parent.getWorldQuaternion(new Quaternion()).invert());
  carrier.position.add(u);
  line.correction = [open, drop, tilt];
}

// The source guide already accounts for gravity and wind. Run a final contact
// pass in the fitted character's hip space, with both ferrules pinned in place.
export function fitLine(line, bones) {
  const { path, s } = line;
  const hips = bones.hips;
  const at = (name) => hips.worldToLocal(bones[name + s].getWorldPosition(v()));
  const elbow = at("fore"),
    wrist = at("hand"),
    shoulder = at("arm");
  const thigh = at("fold"),
    knee = at("shin"),
    ankle = at("foot");
  const p = v(),
    offset = v(),
    edge = v(),
    push = v();
  function margin(a, b, steps, r1, r2) {
    let largest = 0,
      index = 0;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      p.lerpVectors(a, b, t);
      const r = r1 + (r2 - r1) * t;
      for (let i = 0; i < 9; i++) {
        edge.subVectors(path[i + 1], path[i]);
        offset.subVectors(path[i], p);
        const u = Math.max(0, Math.min(1, -offset.dot(edge) / Math.max(1e-8, edge.lengthSq())));
        offset.addScaledVector(edge, u);
        if (offset.lengthSq() >= r * r) continue;
        const d = r - offset.length();
        if (d > largest) {
          index = Math.max(1, Math.min(8, i + u));
          largest = d;
          push.copy(offset);
        }
      }
    }
    if (!largest) return false;
    if (push.lengthSq() < 1e-7) push.set(s, 0, 0);
    push.setLength(largest * 1.08);
    for (let j = 1; j < 9; j++) {
      const share = j < index ? j / index : (9 - j) / (9 - index);
      path[j].addScaledVector(push, ease(0.04, 0.88, share));
    }
    return true;
  }
  for (let k = 0; k < 4; k++) {
    const leg = margin(thigh, knee, 11, 0.086, 0.107);
    const calf = margin(knee, ankle, 11, 0.107, 0.058);
    // Leave room for the raised sleeve pleat on the inside of a bent elbow.
    const arm = margin(shoulder, elbow, 8, 0.08, 0.07);
    const fore = margin(elbow, wrist, 10, 0.07, 0.053);
    if (!arm && !fore && !leg && !calf) return;
  }
}

// The fitted boot has a longer toe than the game's tread. Retarget foot
// support to the game IK samples as the sole approaches the floor. A small
// subset of actual sole vertices keeps the probe current at every detail.
export function bindBootSupport(root, bones) {
  const points = [new Map(), new Map()];
  const p = v(),
    direction = new Quaternion();
  const height = bones.foot1.getWorldPosition(p).y;
  root.traverse((o) => {
    if (!o.isSkinnedMesh || o.material.name !== "Boot") return;
    for (let i = 0; i < o.geometry.attributes.position.count; i++) {
      o.getVertexPosition(i, p).applyMatrix4(o.matrixWorld);
      if (p.y > height * 0.52) continue;
      const foot = points[Number(p.x > 0)];
      const key = Math.round(p.x * 120) + ":" + Math.round(p.z * 120);
      if (!foot.has(key) || p.y < foot.get(key).y) foot.set(key, { o, i, y: p.y });
    }
  });
  const feet = points.map((group) => [...group.values()]);
  if (!feet[0].length || !feet[1].length) return null;
  return (source, floor) => {
    if (!Number.isFinite(floor)) return;
    for (const leg of source.sides) {
      let low = Infinity;
      for (const vertex of sole) {
        solePoint(p, vertex, leg.toeFlex || 0).applyMatrix4(leg.foot.matrixWorld);
        low = Math.min(low, p.y);
      }
      const h = low - floor;
      const contact = ease(0.116, 0.02, h) * ease(-0.18, -0.055, h);
      if (contact <= 0) continue;
      let tread = Infinity;
      for (const { o, i } of feet[Number(leg.s > 0)]) {
        o.getVertexPosition(i, p).applyMatrix4(o.matrixWorld);
        tread = Math.min(tread, p.y);
      }
      const shift = contact * Math.max(-0.035, Math.min(0.05, low - tread));
      const foot = bones["foot" + leg.s];
      foot.parent.getWorldQuaternion(direction).invert();
      foot.position.add(p.set(0, shift, 0).applyQuaternion(direction));
    }
  };
}
