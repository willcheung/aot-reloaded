import { gripAtRest } from "./grip.mjs";
import { Quaternion } from "three";
import { V, smooth, lerp } from "../shared.mjs";
import { footprint, treeClearance } from "../world/streets.mjs";
import { follow, reachArc } from "./limbs.mjs";

// Place the feet under the new centre of mass, staying on the same side
// of the nearest obstruction. Never stand a fallen giant inside a building.
function regainFooting(g, body) {
  const { e, hip } = body;
  const origin = e.pos.clone().setY(0);
  const goal = hip.p.clone().setY(0);
  const x = goal.x - origin.x,
    z = goal.z - origin.z;
  const margin = g.forest ? treeClearance(e) : footprint(e);
  const n = Math.ceil(Math.hypot(x, z) / 0.4);
  for (let i = 1; i <= n; i++) {
    const u = origin.x + (x * i) / n,
      v = origin.z + (z * i) / n;
    if (
      Math.hypot(u, v) > 138 ||
      (g.forest ? g.district.treeAt(u, v, margin) : g.district.surface(u, v, margin))
    )
      break;
    e.pos.x = u;
    e.pos.z = v;
  }
  e.pos.y = 0;
  e.path = null;
}

// The camera starts rounding an obstruction before the head comes up.
export const riseTime = (body) =>
  Math.min(
    4.29,
    Math.max(Math.min(3.78, 1.24 + 1.16 * body.tempo), body.landedAt ? body.landedAt + 0.65 : Infinity),
  );

// Handoff from the world solver to the normal upright, yaw-only root.
// Re-express the *same* hip frame in its new parent before blending.
export function standUp(g, body) {
  const { e, age, tempo } = body;
  if (!body.temporary || !e.hp || age < riseTime(body)) return false;
  const m = e.model,
    {
      root,
      bones: { hips },
    } = m;
  const pos = hips.getWorldPosition(new V()),
    q = hips.getWorldQuaternion(hips.quaternion.clone());
  regainFooting(g, body);
  root.position.copy(e.pos);
  root.rotation.set(0, e.yaw, 0, "YXZ");
  hips.position.copy(root.worldToLocal(pos));
  hips.quaternion.copy(root.quaternion).invert().multiply(q);
  root.updateMatrixWorld(true);
  const duration = 1.34 * tempo + (e.low ? 0.02 : 0.36);
  e.pose.rise = {
    age: 0,
    duration,
    side: body.response.buckle,
    grip: gripAtRest(body),
    from: m.list.map((b) => ({ name: b.name, q: b.quaternion.clone() })),
    hips: hips.position.clone(),
  };
  e.pose.groundBodies = null;
  e.stun = duration;
  e.timeout = duration + 0.46;
  e.walk = e.turn = e.hit = e.dead = e.reaction = 0;
  e.vel.set(0, 0, 0);
  e.fall = null;
  e.age += age;
  g.emit("rise", e.heart, 0, e.id);
  return true;
}

export function advanceInjury(e, dt) {
  const { pose } = e;
  for (const key of ["flinch", "rise"]) {
    const state = pose[key];
    if (state && (state.age += dt) >= state.duration) pose[key] = null;
  }
  if (e.openTime) e.openTime = Math.max(0, e.openTime - dt);
  if (e.refractory)
    for (let i = 1; i < e.refractory.length; i++) e.refractory[i] = Math.max(0, e.refractory[i] - dt);
}

// Buckle into the injured side before the planted-foot solver runs.
export function recoil(m, p) {
  const a = p.flinch;
  if (!a) return;
  const { hips, spine, chest, neck, head } = m.bones;
  const u = a.age / a.duration;
  const load = smooth(u / 0.21) * (1 - smooth((u - 0.32) / 0.68));
  const lag = smooth((u - 0.058) / 0.24) * (1 - smooth((u - 0.39) / 0.61));
  if (a.kind === "leg") {
    hips.position.y -= load * (m.id === "jaw" ? 0.094 : 0.166);
    hips.position.x += a.side * load * 0.067;
    hips.rotation.z -= a.side * load * 0.14;
    spine.rotation.x += lag * 0.14;
    chest.rotation.z -= a.side * lag * 0.12;
  } else if (a.kind === "face") {
    head.rotation.x -= 0.39 * load;
    neck.rotation.y += 0.42 * load * a.side;
    chest.rotation.x -= 0.24 * load;
    spine.rotation.x += 0.43 * lag;
    head.rotation.x += 0.42 * lag;
  } else {
    chest.rotation.y += a.side * load * 0.26;
    spine.rotation.z += a.side * lag * 0.14;
    neck.rotation.y -= a.side * load * 0.25;
  }
}
const target = new V(),
  pole = new V();
const brace = new Quaternion(),
  elbowAxis = new V(1, 0, 0),
  rollAxis = new V(0, 0, 1);
// During a roll a hand or a shin can be the lowest support. Lifting the
// pelvis along that support leaves the joint angles intact. Rotating a
// straight ankle to the nearest point on a sphere flips it at the pole.
function groundLimbs(m, u) {
  if (u > 0.86) return;
  const pad = m.root.scale.y * smooth(u / 0.064) * (1 - smooth((u - 0.68) / 0.18));
  const { hips, head } = m.bones;
  m.root.updateMatrixWorld(true);
  let gap = 0.069 * pad - head.matrixWorld.elements[13];
  for (const { fore, hand, shin, foot } of m.sides) {
    gap = Math.max(
      gap,
      0.056 * pad - shin.matrixWorld.elements[13],
      0.052 * pad - foot.matrixWorld.elements[13],
      0.051 * pad - fore.matrixWorld.elements[13],
      0.051 * pad - hand.matrixWorld.elements[13],
    );
  }
  if (gap > 0) hips.position.y += gap / m.root.scale.y;
}

export function releaseArm(m, state) {
  const { age, duration, side } = state;
  const k = smooth(age / 0.35) * (1 - smooth((age / duration - 0.44) / 0.56));
  const { arm, fore, hand } = m.sides[side > 0 ? 1 : 0];
  arm.quaternion
    .multiply(brace.setFromAxisAngle(rollAxis, side * 0.43 * k))
    .multiply(brace.setFromAxisAngle(elbowAxis, -0.52 * k));
  fore.quaternion.premultiply(brace.setFromAxisAngle(elbowAxis, -0.48 * k));
  hand.quaternion.multiply(brace.setFromAxisAngle(elbowAxis, 0.19 * k));
}

// Roll over a bracing palm, bring one knee underneath, then extend the
// loaded leg. Shoulders and head arrive last. Do not slerp the entire
// body about its feet, which would lift the loose limbs in a rigid arc.
export function recover(m, rise) {
  const {
    root,
    bones: { hips, spine, chest, neck },
  } = m;
  const u = rise.age / rise.duration,
    side = rise.side;
  const plant = smooth((u - 0.02) / 0.53),
    stand = smooth((u - 0.41) / 0.55);
  const lever = plant * (1 - stand),
    crawl = m.id === "jaw";
  const rock = 1 - smooth((u - 0.045) / 0.54);
  hips.position.lerp(rise.hips, rock);
  hips.position.y = lerp(hips.position.y, crawl ? 0.36 : 0.455, lever);
  hips.position.x += side * 0.068 * lever;
  hips.position.z -= 0.059 * lever;
  hips.rotation.x += lever * (crawl ? -0.24 : 0.31);
  spine.rotation.x += lever * 0.34;
  chest.rotation.x += lever * 0.23;
  chest.rotation.z -= side * lever * 0.16;
  neck.rotation.x -= lever * 0.33;
  for (const frame of rise.from) {
    const limb = /^(foot|shin|thigh|toes)/.test(frame.name);
    const t = limb ? smooth(u / 0.51) : smooth((u - 0.018) / 0.61);
    follow(m.bones[frame.name], frame, 1 - t);
  }
  if (crawl) return groundLimbs(m, u);
  const frames = (rise.support ??= {});
  const weight = plant * (1 - smooth((u - 0.78) / 0.22));
  for (const limb of m.sides) {
    const { s, arm, fore, foot } = limb;
    const loaded = s !== side;
    const y = foot.userData.ref.y;
    // The bent rear knee loads the toes. Let the heel descend as the
    // hips come up, using the same toe length as the visible foot.
    const heel = loaded ? 0 : 1.08 * (1 - stand);
    const toe = 1.8 * (m.id === "beast" ? 0.164 : 0.146) - m.profile.leg[7] * 1.12 * m.scale;
    root.localToWorld(
      target.set(
        foot.userData.ref.x * (m.profile.stance ?? 1) + s * 0.084 * (1 - stand),
        y * Math.cos(heel) + toe * Math.sin(heel),
        lerp(loaded ? 0.241 : -0.398, s * 0.032, stand),
      ),
    );
    pole.set(s * 0.44, 0.12, 1).applyQuaternion(root.quaternion);
    reachArc(root, limb, target, pole, weight, frames, { leg: true, support: true, tilt: heel, soft: 0.046 });
    if (!loaded) {
      root.localToWorld(target.set(s * 0.414, 0.121 + 0.74 * stand, 0.49));
      pole.set(s * 0.51, 0.04, -1).applyQuaternion(root.quaternion);
      reachArc(root, limb, target, pole, lever, frames, { support: true, soft: 0.046 });
    } else {
      // Follow returns a quaternion. Its Euler representation can change
      // branches at a right angle during the roll off a collapsed leg.
      arm.quaternion.multiply(brace.setFromAxisAngle(rollAxis, s * 0.51 * lever));
      fore.quaternion.multiply(brace.setFromAxisAngle(elbowAxis, -0.37 * lever));
    }
  }
  groundLimbs(m, u);
}
