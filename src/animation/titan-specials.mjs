import { V, clamp, decay, lerp, smooth } from "../shared.mjs";
import { motionTrack } from "./tracks.mjs";

// Wind-up runs from -1 to 0. Release runs from 0 to 1. These layers
// sit above the gait, before the contact, joint-limit and injury passes.
// All values reach zero at both ends, including on a held last frame.
const impulse = motionTrack({
  draw: [
    [-1, 0],
    [-0.74, 0],
    [-0.24, 1],
    [-0.03, 0.86],
    [0.25, 0],
    [1, 0],
  ],
  leg: [
    [-1, 0],
    [-0.24, 0],
    [0.18, 1],
    [0.46, 0.63],
    [0.73, 0],
    [1, 0],
  ],
  hand: [
    [-1, 0],
    [-0.09, 0],
    [0.12, 0.21],
    [0.39, 1],
    [0.52, 0.98],
    [0.84, 0],
    [1, 0],
  ],
  carry: [
    [-1, 0],
    [0.25, 0],
    [0.59, 1],
    [0.72, 0.52],
    [1, 0],
  ],
  brake: [
    [-1, 0],
    [0.47, 0],
    [0.78, 1],
    [1, 0],
  ],
});
const action = {};

export function releaseTime(p) {
  return p.smash > 0 ? p.smash : (p.wind || 0) - 1;
}

// The arm folds at the elbow, then opens along the shoulder's arc.
// Anatomical rest axes and wrist limits are applied by articulateArms.
function fold(limb, k, lift, flare, bend, turn = 0) {
  const { s, arm, fore } = limb;
  arm.rotation.x = lerp(arm.rotation.x, -lift, k);
  arm.rotation.y = lerp(arm.rotation.y, s * turn, k);
  arm.rotation.z = lerp(arm.rotation.z, s * flare, k);
  fore.rotation.x = lerp(fore.rotation.x, -bend, k);
  fore.rotation.z = lerp(fore.rotation.z, -0.1 * s, k);
}

function sweep(m, a, normal, t, low) {
  const { hips, spine, chest, neck, head } = m.bones;
  const [off, arm] = m.sides;
  const { draw, leg, hand, carry, brake } = a;
  const w = normal ? 0.61 : 1;
  // Shoulder blade comes round the back. The free fist stays beside
  // the chin as the grabbing hand scoops across the target.
  hips.position.y -= w * (0.076 * draw + 0.046 * hand + 0.063 * brake);
  hips.position.z += w * (0.047 * leg - 0.033 * brake);
  hips.rotation.y += w * (0.16 * draw - 0.23 * leg);
  spine.rotation.x += w * (0.128 * draw + 0.149 * carry - 0.063 * brake);
  chest.rotation.y += w * (0.21 * draw - 0.238 * carry);
  chest.rotation.z -= w * (0.126 * draw - 0.185 * hand);
  neck.rotation.x -= w * (0.112 * draw + 0.116 * carry);
  head.rotation.y -= w * (0.27 * draw - 0.17 * hand - 0.159 * carry);
  if (!normal) {
    // Stack over the rear knee, then let the pelvis unwind ahead of
    // the shoulder. Keep the head turned until the fist clears the chin.
    const gather = low * smooth((t + 0.83) / 0.55) * (1 - smooth((t + 0.28) / 0.44));
    const snap = low * smooth((t + 0.128) / 0.271) * (1 - smooth((t - 0.143) / 0.225));
    const catchWeight = low * smooth((t - 0.405) / 0.215) * (1 - smooth((t - 0.61) / 0.345));
    hips.position.x += 0.075 * gather - 0.062 * snap;
    hips.position.z += 0.059 * snap - 0.061 * gather;
    hips.position.y -= 0.073 * gather + 0.079 * catchWeight;
    hips.rotation.y += 0.204 * gather - 0.103 * snap;
    spine.rotation.z -= 0.084 * gather - 0.123 * snap;
    chest.rotation.x -= 0.115 * gather - 0.131 * catchWeight;
    chest.rotation.y += 0.179 * gather - 0.154 * snap;
    neck.rotation.x += 0.098 * gather - 0.099 * catchWeight;
    head.rotation.y -= 0.25 * gather - 0.132 * snap;
  }
  fold(off, w * Math.max(draw, leg, hand, carry, 0.56 * brake), 0.8, 0.11, 1.9, -0.27);
  fold(arm, draw, -0.54, 0.98, 1.43, 0.35);
  fold(arm, 0.73 * brake, 0.24, 0.13, 1.32, -0.1);
}

function kick(m, a, t, low, room) {
  const { hips, spine, chest, neck, head } = m.bones;
  const { draw, leg, hand, carry, brake } = a;
  // Wind on the standing hip. Show the back of the shoulder when the
  // leg whips through, then take the knee down before returning to guard.
  hips.position.y -= 0.029 * draw + 0.064 * brake;
  hips.position.x -= 0.053 * leg - 0.042 * carry;
  hips.rotation.y += 0.16 * draw - 0.48 * leg - 0.24 * hand;
  spine.rotation.x += 0.136 * draw - 0.138 * hand + 0.223 * carry;
  chest.rotation.y += 0.17 * draw - 0.26 * hand - 0.21 * carry;
  neck.rotation.y += 0.283 * hand - 0.183 * draw;
  head.rotation.y += 0.41 * leg + 0.21 * hand + 0.14 * carry;
  head.rotation.x -= 0.103 * draw - 0.12 * hand + 0.111 * carry;
  // Transfer onto the standing leg while the heel is still folded.
  // Fold under the returning knee before setting it down. Keep a
  // higher guard for a mark that was already level with the head.
  const chamber = 0.85 * low * smooth((t + 0.69) / 0.57) * (1 - smooth((t + 0.12) / 0.46));
  const sweep = room * smooth((t - 0.39) / 0.214) * (1 - smooth((t - 0.62) / 0.327));
  const catchWeight = room * smooth((t - 0.52) / 0.22) * (1 - smooth((t - 0.76) / 0.24));
  hips.position.x -= 0.068 * chamber + 0.036 * catchWeight;
  hips.position.y -= 0.037 * catchWeight;
  hips.rotation.z += 0.083 * chamber + 0.114 * sweep;
  hips.rotation.y += 0.12 * chamber - 0.11 * sweep;
  spine.rotation.z += 0.13 * sweep - 0.07 * catchWeight;
  chest.rotation.y -= 0.114 * sweep;
  neck.rotation.z -= 0.17 * sweep;
  head.rotation.y += 0.15 * sweep - 0.133 * chamber;
  // Duel uses the shoulder-relative guard. The scout hunt solves the
  // wrists separately in figure space to cover a low or flying target.
  fold(m.sides[0], Math.max(draw, leg, hand, carry), 0.79, 0.18, 1.72, -0.33);
  fold(
    m.sides[1],
    Math.max(draw, leg, hand),
    0.62 - 1.17 * hand,
    0.13 + 0.49 * hand,
    1.6 - 1.09 * hand,
    -0.18,
  );
}

function pounce(m, t) {
  const { hips, spine, neck, head, mandible } = m.bones;
  // Rock back between the hind claws as the second front paw sets,
  // then push the shoulders out ahead of the hips on takeoff.
  const coil = smooth((t + 0.557) / 0.475) * (1 - smooth((t + 0.082) / 0.203));
  hips.position.z -= 0.115 * coil;
  hips.rotation.x += 0.083 * coil;
  neck.rotation.x -= 0.064 * coil;
  head.rotation.x -= 0.036 * coil;
  // Release one rear leg behind the body while folding the opposite
  // knee. The belly reaches full extension before the claws rake down.
  if (t <= 0) return;
  const fly = smooth(t / 0.39) * (1 - smooth((t - 0.53) / 0.38));
  const catchUp = smooth((t - 0.42) / 0.24) * (1 - smooth((t - 0.68) / 0.27));
  hips.rotation.x += 0.226 * fly;
  hips.rotation.z += 0.086 * fly - 0.095 * catchUp;
  spine.rotation.x -= 0.087 * fly;
  neck.rotation.x -= 0.086 * fly;
  head.rotation.x += 0.159 * catchUp;
  mandible.rotation.x = Math.max(0, mandible.rotation.x - 0.41 * catchUp);
}

const muzzle = new V();
// A scout can pass overhead to the nape in a fraction of a second.
// Ease the snout back to neutral as she leaves the field of view.
export function trackScout(e, scout, dt) {
  const lock = (e.pose.muzzle ??= { pitch: -e.aim, yaw: 0, focus: 1 });
  const dx = scout.x - e.face.x,
    dz = scout.z - e.face.z;
  const c = Math.cos(e.yaw),
    s = Math.sin(e.yaw);
  const depth = dx * s + dz * c,
    side = dx * c - dz * s;
  const range = Math.hypot(dx, dz),
    rate = decay(7.5, dt);
  const yaw = Math.atan2(side, Math.max(0.12 * e.h, depth));
  const pitch = Math.atan2(scout.y + 0.91 - e.face.y, Math.max(0.09 * e.h, range));
  lock.pitch = lerp(lock.pitch, clamp(pitch, -0.46, 1.097), rate);
  lock.yaw = lerp(lock.yaw, 0.585 * Math.tanh(yaw / 0.585), rate);
  lock.focus = lerp(lock.focus, smooth((depth / Math.max(0.12 * e.h, range) + 0.39) / 0.79), rate);
}

export function watchScout(m, p) {
  if (!p.muzzle && p.aim === undefined) return;
  const { head, neck, mandible } = m.bones;
  const { aim, wind = 0, smash = 0, hit = 0, tuck = 0 } = p;
  // The hunter sees over a parapet even as the shoulders drop between
  // the planted paws. Keep some of the gait pitch and the head roll.
  head.getWorldDirection(muzzle);
  const level = Math.asin(clamp(muzzle.y, -1, 1));
  const gaze = p.muzzle?.pitch ?? -aim;
  const high = smooth(gaze / 0.64);
  const dive = smooth((smash - 0.17) / 0.27) * (1 - smooth((smash - 0.61) / 0.36));
  const weight = (1 - 0.88 * hit) * (1 - 0.65 * tuck);
  const focus = (p.muzzle?.focus ?? 1) * (1 - dive);
  const change = clamp((gaze - level) * 0.88 * focus - 0.504 * dive, -0.54, 1.026) * weight;
  neck.rotation.x -= 0.34 * change;
  head.rotation.x -= 0.66 * change;
  head.rotation.y += (p.muzzle?.yaw || 0) * focus * weight;
  mandible.rotation.x += (0.125 + 0.091 * smooth(wind)) * high * focus * weight;
}

// Rotate the solved body as a unit in flight. Steering the hips alone
// would push one wrist through its own shoulder on a sharp turn.
export function steerPounce(m, p) {
  if (p.smash && p.contact) {
    const { hips, neck, head } = m.bones;
    const fly = smooth((p.smash - 0.1) / 0.38) * (1 - smooth((p.smash - 0.57) / 0.27));
    // Bank toward the opposing shoulder while loading the bite. Use a
    // bounded correction, so an evasive step can still beat the pounce.
    const { position, rotation, scale } = m.root;
    const x = p.contact.x - position.x,
      z = p.contact.z - position.z;
    const side = (x * Math.cos(rotation.y) - z * Math.sin(rotation.y)) / scale.y;
    const steer = Math.tanh(side * 3.1) * fly;
    hips.position.x += 0.143 * steer;
    hips.position.z += 0.076 * fly;
    hips.rotation.y += 0.42 * steer;
    neck.rotation.y += 0.186 * steer;
    head.rotation.y += 0.16 * steer;
  }
}

function charge(m, a, t, low) {
  const { hips, spine, chest, neck, head } = m.bones;
  const { draw, leg, hand, carry, brake } = a;
  // Gather over the back foot while the free arm cocks high. Torque
  // through the ribs, then slip the head inside the driving shoulder.
  const brace = smooth((t + 0.76) / 0.37) * (1 - smooth((t + 0.39) / 0.42));
  const launch = smooth((t + 0.39) / 0.342) * (1 - smooth((t + 0.048) / 0.354));
  hips.position.x += 0.083 * brace - 0.077 * launch;
  hips.position.y -= 0.036 * brace + 0.087 * launch;
  hips.position.z -= 0.132 * brace + 0.061 * launch;
  hips.rotation.y += 0.18 * brace - 0.165 * launch;
  spine.rotation.x += 0.133 * launch - 0.082 * brace;
  chest.rotation.y += 0.273 * brace - 0.209 * launch;
  chest.rotation.z -= 0.227 * brace - 0.117 * launch;
  neck.rotation.x += 0.108 * brace - 0.076 * launch;
  head.rotation.y -= 0.34 * brace - 0.28 * launch;
  // Spring low, turn side-on and put the near shoulder through the
  // obstacle. The rear arm trails in a bent arc until the braking step.
  hips.position.y -= 0.113 * draw + 0.091 * hand + 0.066 * brake;
  hips.position.z += 0.062 * hand;
  hips.rotation.x += 0.108 * draw + 0.108 * hand;
  hips.rotation.y -= 0.197 * leg;
  spine.rotation.x += 0.104 * leg + 0.014 * hand + 0.086 * brake;
  chest.rotation.y -= 0.19 * leg + 0.36 * hand;
  chest.rotation.z -= 0.135 * leg + 0.112 * hand;
  neck.rotation.x -= 0.148 * leg + 0.086 * hand;
  head.rotation.x -= 0.068 * draw + 0.137 * hand;
  head.rotation.y += 0.241 * leg + 0.188 * hand;
  // At contact the leading shoulder drops, the pelvis travels past
  // it, then the rear leg steps under the plates to absorb the stop.
  const drive = low * smooth((t + 0.18) / 0.29) * (1 - smooth((t - 0.146) / 0.271));
  const check = low * smooth((t - 0.68) / 0.154) * (1 - smooth((t - 0.84) / 0.16));
  hips.position.x += 0.051 * drive - 0.057 * check;
  hips.position.y -= 0.073 * check;
  hips.position.z += 0.056 * drive - 0.049 * check;
  hips.rotation.y += 0.113 * check - 0.118 * drive;
  spine.rotation.x += 0.154 * drive - 0.097 * check;
  chest.rotation.z -= 0.176 * drive - 0.063 * check;
  head.rotation.z += 0.114 * drive;
  neck.rotation.x -= 0.087 * drive - 0.067 * check;
  const ready = Math.max(draw, leg, hand, carry, 0.57 * brake);
  fold(m.sides[0], ready, 0.32 - 0.83 * hand, 0.12 + 0.18 * hand, 1.42 - 0.47 * hand, -0.17);
  fold(m.sides[1], ready, 0.32 + 0.063 * hand, 0.21, 1.88 - 0.25 * hand, -0.35);
}

function forge(m, a) {
  const { hips, spine, chest, neck, head } = m.bones;
  const { draw, leg, hand, carry, brake } = a;
  // Carry the hammer over the loaded leg and pull the off arm back
  // through the downswing. The forward knee yields when the head lands.
  hips.position.y -= 0.064 * draw + 0.083 * hand + 0.045 * carry;
  hips.position.x += 0.036 * draw - 0.038 * hand;
  hips.rotation.x += 0.094 * leg;
  spine.rotation.x += 0.117 * hand + 0.109 * carry - 0.057 * draw;
  chest.rotation.y += 0.12 * draw - 0.147 * hand;
  neck.rotation.x -= 0.078 * leg + 0.096 * carry;
  head.rotation.y += 0.162 * hand - 0.072 * draw;
  fold(
    m.sides[0],
    Math.max(draw, leg, hand, carry, 0.38 * brake),
    0.97 * draw - 0.64 * hand - 0.27 * carry,
    0.12 + 0.195 * hand,
    0.74 + 0.42 * leg,
    -0.34 * draw,
  );
}

function pitch(m, a, t, source, close) {
  const { hips, spine, chest, neck, head } = m.bones;
  const { draw, leg, hand, carry, brake } = a;
  // The free palm sights the target, then pulls toward the opposite
  // hip as the ball comes over. Let the wrist and trunk finish late.
  hips.position.y -= 0.031 * draw + 0.075 * carry;
  // The rear lane stays open as the throwing shoulder draws back.
  // Save the angular acceleration for the stride through release.
  hips.rotation.y += 0.029 * draw - 0.132 * leg;
  const push = smooth((t - 0.068) / 0.242) * (1 - smooth((t - 0.43) / 0.26));
  const scoop = smooth((t + 1) / 0.235) * (1 - smooth((t + 0.725) / 0.31));
  hips.position.y -= 0.185 * scoop;
  hips.position.z -= 0.067 * scoop;
  hips.rotation.x += 0.14 * scoop;
  spine.rotation.x += 0.32 * scoop;
  chest.rotation.z -= 0.3 * scoop;
  neck.rotation.x -= 0.12 * scoop;
  head.rotation.z += 0.146 * scoop;
  if (source?.cross) {
    // A corner blocks the outside and rear. Transfer weight to the
    // other foot and turn the throwing shoulder across the knees.
    hips.position.x -= 0.18 * scoop;
    spine.rotation.y -= 0.59 * scoop;
    chest.rotation.y -= 0.93 * scoop;
    chest.rotation.z += 0.12 * scoop;
    neck.rotation.y += 0.52 * scoop;
  }
  spine.rotation.x += 0.133 * carry + 0.083 * brake - 0.261 * push;
  neck.rotation.x += 0.101 * push;
  chest.rotation.y += 0.017 * draw - 0.147 * hand;
  chest.rotation.z -= 0.042 * draw - 0.113 * carry;
  neck.rotation.x -= 0.085 * hand;
  head.rotation.y -= 0.065 * draw - 0.19 * hand;
  // Pitch off the back leg. Keep the throwing lane open on the
  // way up, then let the long arm pull the spine over the lead knee.
  const follow = (1 - close) * smooth((t - 0.545) / 0.191) * (1 - smooth((t - 0.74) / 0.26));
  hips.position.x += -0.094 * follow;
  hips.position.z += 0.078 * follow;
  hips.position.y -= 0.052 * follow;
  spine.rotation.z += 0.16 * follow;
  spine.rotation.x += 0.18 * follow;
  chest.rotation.y -= 0.134 * follow;
  neck.rotation.x -= 0.135 * follow;
  head.rotation.z -= 0.146 * follow;
  const arm = m.sides[0];
  fold(
    arm,
    Math.max(draw, 0.85 * leg, 0.97 * hand, 0.62 * carry),
    1.33 * draw - 0.49 * hand,
    0.12 + 0.15 * hand,
    0.46 + 0.67 * leg + 0.33 * hand,
    -0.37 * draw,
  );
}

function vent(m, a, t, room) {
  const { hips, spine, chest, neck, head } = m.bones;
  const { draw, leg, hand, carry, brake } = a;
  // Brace on the rear leg as the other heel rises. Bring the pelvis
  // under the lifted rib cage to keep the nape above the planted feet.
  const inhale = smooth((t + 0.48) / 0.59) * (1 - smooth((t - 0.14) / 0.27));
  const chin = smooth((t + 0.23) / 0.42) * (1 - smooth((t - 0.22) / 0.28));
  const blast = smooth((t - 0.28) / 0.19) * (1 - smooth((t - 0.49) / 0.24));
  hips.position.x += 0.022 * draw - 0.015 * blast;
  hips.position.y += 0.013 * inhale - 0.027 * draw - 0.061 * hand - 0.035 * blast - 0.058 * brake;
  hips.position.z += 0.057 * inhale - 0.025 * blast;
  spine.rotation.x += 0.086 * draw + 0.092 * carry - 0.096 * inhale + 0.061 * blast;
  chest.rotation.x += 0.131 * carry - 0.081 * leg - 0.128 * inhale + 0.076 * blast;
  chest.rotation.z -= 0.047 * inhale;
  // The chin trails the sternum on both the intake and the collapse.
  neck.rotation.x += 0.037 * draw - 0.131 * leg + 0.181 * carry - 0.085 * chin;
  head.rotation.x += 0.119 * draw - 0.17 * hand + 0.155 * brake - 0.134 * chin;
  // As the steam clears the knees take the load first. Leave the
  // upper body hanging for another beat before raising the head.
  // Keep the neck braced against a high cable during this release.
  const collapse = 0.46 * room * smooth((t - 0.431) / 0.184) * (1 - smooth((t - 0.637) / 0.363));
  const hang = 0.86 * room * smooth((t - 0.488) / 0.197) * (1 - smooth((t - 0.739) / 0.261));
  hips.position.y -= 0.062 * collapse;
  hips.position.z -= 0.056 * collapse;
  hips.rotation.x += 0.112 * collapse;
  spine.rotation.x += 0.102 * hang;
  chest.rotation.z += 0.086 * hang;
  head.rotation.x += 0.091 * hang;
  for (const side of m.sides) {
    const offset = side.s * 0.113;
    fold(
      side,
      Math.max(draw, leg, hand, carry, 0.51 * brake),
      0.73 * draw - 0.35 * hand + offset * leg,
      0.156 + 1.06 * hand - 0.146 * carry,
      1.64 * draw + 0.36 + 0.11 * leg,
      -0.38 * draw,
    );
  }
}

function lowerStrike(m, p, a) {
  if (!p.contact) return;
  const ramp = m.id === "armored";
  const { position, scale } = m.root;
  const height = (p.contact.y - position.y) / (scale.y * 1.8);
  // A crawling rival or a scout can pass under a high clinch.
  // Lower the shoulder with the legs, keeping the spine long.
  const low = smooth((0.537 - height) / 0.312);
  if (!low) return;
  const sink = low * (0.15 * a.draw + 0.25 * a.leg + 0.76 * a.hand + 0.24 * a.carry);
  const { hips, spine, chest, neck, head } = m.bones;
  hips.position.y -= (ramp ? 0.258 : 0.343) * sink;
  hips.position.z -= (ramp ? 0.03 : 0.128) * sink;
  if (!ramp) {
    hips.position.x += 0.064 * sink;
    hips.rotation.y += 0.23 * sink;
    chest.rotation.y += 0.17 * sink;
  }
  hips.rotation.x += 0.18 * sink;
  spine.rotation.x += 0.273 * sink;
  chest.rotation.x += 0.134 * sink;
  neck.rotation.x -= 0.25 * sink;
  head.rotation.x -= 0.18 * sink;
}

const target = new V(),
  socket = new V();
function streetReach(m, p, a) {
  if (!p.contact) return;
  const drive = 0.87 * a.hand + 0.141 * a.leg + 0.079 * a.carry;
  if (!drive) return;
  const { hips, spine, chest, head, neck } = m.bones;
  const { arm, fore, hand } = m.sides[1];
  // Follow the last committed point only. A scout who has already
  // crossed the attacking shoulder can escape the reach.
  m.root.worldToLocal(target.copy(p.contact));
  target.y = Math.max(0.155, target.y);
  const turn = clamp(Math.atan2(target.x, Math.max(0.22, target.z)), -1, 1) * drive;
  const fold = smooth((0.67 - target.y) / 0.46) * drive;
  const high = smooth((target.y - 1.17) / 0.39) * drive;
  hips.rotation.y += 0.34 * turn;
  spine.rotation.y += 0.32 * turn;
  chest.rotation.y += 0.17 * turn;
  head.rotation.y -= 0.22 * turn;
  hips.rotation.x += 0.131 * fold;
  spine.rotation.x += 0.19 * fold - 0.105 * high;
  chest.rotation.x += 0.116 * fold - 0.072 * high;
  neck.rotation.x -= 0.182 * fold - 0.08 * high;
  head.rotation.x -= 0.167 * fold - 0.04 * high;
  // Translate a fraction of any remaining deficit onto the loaded
  // foot. This is bounded by leg reach, never by stretching an arm.
  m.root.worldToLocal(arm.getWorldPosition(socket));
  target.sub(socket);
  const distance = target.length();
  const reach = fore.position.length() + hand.position.length();
  const deficit = distance - reach + 0.037;
  if (deficit <= 0) return;
  const amount = (drive * smooth(deficit / 0.081) * deficit) / distance;
  const dx = 0.216 * Math.tanh((amount * target.x) / 0.216);
  const dy = amount * target.y;
  const dz = 0.235 * Math.tanh((amount * target.z) / 0.235);
  hips.position.x += dx;
  hips.position.y += dy > 0 ? 0.061 * Math.tanh(dy / 0.061) : 0.196 * Math.tanh(dy / 0.196);
  hips.position.z += dz;
}

export function signature(m, p) {
  if (p.show || !(p.wind || p.smash)) return;
  const t = releaseTime(p);
  const a = impulse(t, action);
  // Keep the shoulders tall when catching a high approach. Only sit
  // back into a deep stance when the mark is below the collar.
  const origin = m.root.position;
  const height = m.root.scale.y * 1.8;
  const distance = p.contact ? Math.hypot(p.contact.x - origin.x, p.contact.z - origin.z) / height : 1;
  const close = smooth((0.517 - distance) / 0.198);
  const level = p.contact ? (p.contact.y - origin.y) / height : 0.392;
  const low = (1 - close) * smooth((0.705 - level) / 0.271) * smooth((level - 0.137) / 0.162);
  if (m.id === "armored" || m.id === "attack" || p.normal) lowerStrike(m, p, a);
  switch (m.id) {
    case "jaw":
      return pounce(m, t);
    case "armored":
      return charge(m, a, t, low);
    case "female":
      return kick(m, a, t, low, smooth((0.864 - level) / 0.213));
    case "war":
      return forge(m, a);
    case "beast":
      return pitch(m, a, t, p.stoneSource, smooth((1.06 - distance) / 0.358));
    case "colossal":
      return vent(m, a, t, smooth((0.72 - level) / 0.26));
    case "attack":
      return sweep(m, a, false, t, low);
    default:
      if (p.normal) {
        sweep(m, a, true, t, low);
        if (p.highSnatch) {
          // Sink first, drive up from the planted foot, then yield
          // through the chest as the hands close above the parapet.
          const { hips, spine, chest, neck } = m.bones;
          hips.position.y += 0.026 * a.hand - 0.105 * a.draw - 0.055 * a.brake;
          hips.position.z += 0.076 * a.leg;
          spine.rotation.x -= 0.19 * a.leg;
          chest.rotation.y += 0.28 * a.leg + 0.17 * a.hand - 0.28 * a.carry;
          neck.rotation.x += 0.14 * a.leg;
          fold(m.sides[1], a.draw * (1 - a.leg), 0.36, 1.43, 0.64, 0.21);
        }
        streetReach(m, p, a);
      }
  }
}
