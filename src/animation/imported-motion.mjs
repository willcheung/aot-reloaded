import { Quaternion, Vector3 } from "three";
import { rotationLayer } from "./retarget.mjs";
import { smooth, tau } from "../shared.mjs";
import bank from "./quaternius.json" with { type: "json" };

const land = rotationLayer(bank.land);
const launch = rotationLayer(bank.launch);
const arms = rotationLayer(bank.arms);
const run = rotationLayer(bank.run);
const punches = [null, rotationLayer(bank.jab), rotationLayer(bank.cross), rotationLayer(bank.hook)];
const flare = new Quaternion(),
  forward = new Vector3(0, 0, 1);
const dodge = rotationLayer(bank.dodge);
const climb = rotationLayer(bank.climb);
const recoil = rotationLayer(bank.stagger);
const stand = rotationLayer(bank.stand);
const guard = rotationLayer(bank.guard);
const drop = rotationLayer(bank.drop);
const coast = rotationLayer(bank.coast);
const pitch = rotationLayer(bank.throw);
const basis = new Quaternion(),
  correction = new Quaternion();

// Let the shoulder sockets move with the ribs, but keep both swords on
// their authored paths. The grips and cables are solved later.
function keepBladeAngles(m) {
  correction.copy(m.bones.chest.quaternion).invert().multiply(basis);
  for (const { arm } of m.sides) arm.quaternion.premultiply(correction);
}

export function sliding(m, p, action) {
  const f = p.flightState;
  // The boots start braking before touchdown. The same skid weight
  // trails off for a few frames after a jump, dash or hook out.
  if (!f?.skid || !f.slideAge || p.stun || p.pass) return;
  const t = f.slideAge,
    weight = f.skid * (1 - smooth(action / 0.46)),
    flip = f.slideSide < 0;
  basis.copy(m.bones.chest.quaternion);
  drop(m, t / 0.48, weight * 0.26, flip);
  coast(m, (Math.max(0, t - 0.38) % bank.coast.duration) / bank.coast.duration, weight * 0.85, flip);
  keepBladeAngles(m);
  m.bones.neck.rotation.x += weight * 0.16 * smooth(t / 0.25);
}

// Lift the ribs after the airborne mass correction so the takeoff foot
// and both reel outlets stay on the running stride's original arc.
export function runningJump(m, p, action) {
  const f = p.flightState;
  if (!f?.push?.jump || !f.push.cruise || f.push.age >= 0.37 || p.ground || p.land) return;
  if (p.stun || p.pass || f.rebound?.weight || f.facade?.approach) return;
  const free = 1 - smooth(action / 0.32);
  const { age, side } = f.push;
  const lift = smooth(age / 0.075) * (1 - smooth((age - 0.19) / 0.18));
  const space = (1 - smooth(f.pull)) * (1 - smooth(f.burst)) * (1 - smooth(f.climb));
  basis.copy(m.bones.chest.quaternion);
  launch(m, age / 0.64, 0.56 * lift * free * space, side < 0);
  keepBladeAngles(m);
}

export function landing(m, p, action) {
  // Follow the boot release if a dash or a roof edge interrupts the crouch.
  const f = p.flightState;
  if (!f?.unplant || f.skim || p.stun || f.landing >= p.impactDuration) return;
  const t = f.landing / p.impactDuration;
  const k =
    smooth(f.unplant) * smooth(t / 0.32) * (1 - smooth((t - 0.53) / 0.47)) * (1 - smooth(action / 0.32));
  // The ribs meet the landing first. Let the shoulder sockets descend
  // with them while the blades keep their approach over the roof.
  const { spine, chest } = m.bones;
  basis.multiplyQuaternions(spine.quaternion, chest.quaternion);
  land(m, t, k * 0.28);
  basis.premultiply(correction.copy(spine.quaternion).invert());
  keepBladeAngles(m);
  m.bones.neck.rotation.x -= k * 0.18;
}
export function running(m, p, busy) {
  if (!p.normal || m.profile.face !== 0 || !p.walk || p.rise) return;
  // A Normal in Swarm advances below the generic sprint threshold.
  const chase = p.contact ? 0.46 * smooth((p.walk - 0.55) / 0.35) : 0;
  const k = Math.max(p.run || 0, chase) * p.walk * (1 - busy) * (p.loose ?? 1);
  const phase = ((p.phase || 0) / tau + 0.05) % 1;
  run(m, phase, k * 0.24);
  arms(m, phase, k * 0.46);
  m.bones.neck.rotation.x -= k * 0.14;
}

// Keep wall plants, attacks and the independent grapple outlets in control.
// Only the ribs fold during a dodge. Ignore the climb clip's root flip.
export function airborne(m, p, action) {
  const f = p.flightState;
  if (!f || p.ground || p.stun || p.pass || f.rebound?.weight || f.facade?.approach) return;
  const free = 1 - smooth(action / 0.32);
  // The jet can still be coasting when a dodge starts. Finish its arc
  // under the new impulse instead of cutting off the previous pose.
  if (f.climb && f.climbAge < bank.climb.duration) {
    const turn = f.jetSide ?? 1;
    climb(m, f.climbAge / bank.climb.duration, free * f.climb * 0.48 * Math.abs(turn), turn < 0);
  }
  if (p.dash) {
    const t = 1 - p.dash / 0.173;
    const side = p.thrust?.impulse ?? p.vel;
    const left = side.x * Math.cos(p.view) + side.z * Math.sin(p.view) < 0;
    const tuck = free * smooth(t / 0.3) * (1 - smooth((t - 0.56) / 0.44));
    dodge(m, t, 0.28 * tuck, left);
    // Open the elbows before the ribs cross the hip cases.
    for (const { arm, s } of m.sides)
      arm.quaternion.premultiply(flare.setFromAxisAngle(forward, s * 0.19 * tuck));
  }
}

// Keep the pelvis on its planted step. The imported track contains
// only rotation above it. Draw back on a straight and let the open
// part of the hook carry the ribs across the rear leg.
const styles = {
  attack: { load: 0.078, recovery: 0.105 },
  armored: { load: 0.201, recovery: 0.16 },
  female: { load: 0.101, recovery: 0.091 },
};
const coil = [0, 0.27, 0.3, 0.22];
export function combo(m, p) {
  const t = p.punch,
    power = styles[m.id];
  if (!power || !p.link || !t || p.kick || p.rise || !punches[p.link]) return;
  const k = (1 - (p.hit || 0)) * (1 - (p.block || 0));
  const hook = p.link === 3;
  // Leave the final extension to the contact solver, including the
  // brief pause before the arm folds back into guard.
  if (t < 0.4) {
    const load = smooth(t / 0.18);
    const weight = load * (1 - smooth((t - 0.14) / 0.26));
    punches[p.link](m, coil[p.link] * (0.74 + 0.26 * load), (hook ? 1.3 : 1) * power.load * k * weight, true);
  } else if (t > 0.47) {
    const u = (t - 0.47) / 0.53;
    const settle = power.recovery * k * smooth(u / 0.53);
    if (hook) guard(m, 0.2 + 0.8 * u, 1.27 * settle, true);
    else punches[p.link](m, 0.46 + 0.54 * u, settle);
  }
}

export function staggerChest(m, age, strength) {
  if (m.id === "jaw" || age >= 0.42) return;
  // A small change at the shoulder carries the full length of the haft.
  const amount = m.id === "war" ? 0.14 : 0.48;
  recoil(m, Math.max(0, age - 0.06) / 0.36, amount * strength * smooth(age / 0.064));
}

export function riseChest(m, u, side) {
  // Leave the roll and palm plant alone. Carry the shoulder over the
  // bracing knee as the hand unloads, then square up for the next step.
  if (u > 0.56) stand(m, 0.5 + (0.5 * (u - 0.56)) / 0.44, 0.28 * smooth((u - 0.56) / 0.14), side < 0);
}

// A shield break supplies the shoulder roll only after the last block
// empties a guard. A ward has its own response and never spends stamina.
const openGuard = rotationLayer(bank.break);
const shoulder = rotationLayer(bank.charge);
const headHit = rotationLayer(bank.face);
const knockback = rotationLayer(bank.knock);
const waiting = rotationLayer(bank.idle);

export function brokenGuard(m, blow, busy) {
  if (!blow.exhausted || m.id === "jaw") return;
  const u = blow.age / (0.4 * blow.tempo);
  if (u >= 1) return;
  const weight = (blow.strength / blow.force) * (1 - smooth(busy / 0.64));
  openGuard(m, u, 0.31 * weight * smooth(u / 0.21) * (1 - smooth((u - 0.55) / 0.45)), blow.side < 0);
}

export function staggerHead(m, t, strength, side) {
  if (t >= bank.face.duration || m.id === "jaw") return;
  const u = t / bank.face.duration;
  headHit(m, u, 0.33 * strength * smooth(t / 0.077) * (1 - smooth((u - 0.55) / 0.45)), side < 0);
}

// Use just the recorded weight shift before the source falls. The
// simulation has already chosen the catch foot and its landing point.
export function staggerHeavy(m, t, strength, side) {
  if (m.id === "jaw" || t >= 0.42) return;
  const soften = m.id === "war" ? 0.32 : m.id === "colossal" ? 0.65 : 1;
  const weight = smooth(t / 0.064) * (1 - smooth((t - 0.175) / 0.21));
  knockback(m, smooth(t / 0.18), 0.29 * strength * soften * weight, side < 0);
}

export function startCharge(m, p) {
  if (!p.wind || p.rise || p.tuck || p.bracedPull) return;
  const t = p.smash || 0;
  if (p.wind <= 0.54 || t >= 0.36) return;
  // Bring the leading plate forward after the feet gather. The
  // planted shoulder takes over before impact, even on a low check.
  const load = smooth((p.wind - 0.54) / 0.39);
  const weight = load * (1 - smooth((t - 0.09) / 0.27)) * (1 - smooth((p.hit || 0) / 0.36));
  const { chest, neck } = m.bones;
  basis.copy(chest.quaternion);
  shoulder(m, 0.7 * smooth((p.wind - 0.51) / 0.49) + 0.3 * smooth(t / 0.21), 0.34 * weight, true);
  correction.copy(basis).invert().multiply(chest.quaternion);
  correction.set(0, correction.y, 0, correction.w).normalize();
  chest.quaternion.copy(basis).multiply(correction);
  neck.quaternion.premultiply(correction.invert());
}

export function runnerIdle(m, p, time) {
  if (m.id !== "slender" || !p.normal || p.rise || p.tuck || p.portrait) return;
  const active = Math.max(
    (p.walk || 0) / 0.37,
    (p.wind || 0) / 0.21,
    (p.hit || 0) / 0.24,
    (p.smash || 0) / 0.18,
  );
  if (active >= 1) return;
  // Offset each runner in a group. The first and last rotations match,
  // so entering walk or rewinding the crowd needs no new playback state.
  const { slot } = m.profile;
  const phase = (time * (0.86 + 0.05 * slot)) / bank.idle.duration + slot / 3;
  waiting(m, phase - Math.floor(phase), 0.94 * (1 - smooth(active)), slot === 1);
}

const reach = rotationLayer(bank.reach);
const brace = rotationLayer(bank.brace);
// The quick gaits load late. Give the heavier ones more time to gather.
// Keep the chin closer to the mark on the taller, upright silhouettes.
const grabs = {
  Pout: { load: 0.35, turn: 0.28, chin: 0.21 },
  Sway: { load: 0.4, turn: 0.24, chin: 0.19 },
  Howl: { load: 0.32, turn: 0.3, chin: 0.22 },
  Prance: { load: 0.48, turn: 0.22, chin: 0.18 },
  Drift: { load: 0.39, turn: 0.26, chin: 0.2 },
  Trudge: { load: 0.28, turn: 0.32, chin: 0.24 },
  Waddle: { load: 0.31, turn: 0.29, chin: 0.21 },
  Scuttle: { load: 0.5, turn: 0.24, chin: 0.16 },
  Bank: { load: 0.42, turn: 0.23, chin: 0.17 },
  attack: { load: 0.45, turn: 0.21, chin: 0.15 },
};
const cover = {
  armored: { turn: 0.38, chin: 0.08 },
  attack: { turn: 0.32, chin: 0.07 },
  female: { turn: 0.26, chin: 0.055 },
};

export function grabAndGuard(m, p) {
  if (p.rise || p.tuck) return;
  const grab = grabs[p.normal ? m.profile.gait : m.id];
  if (grab && !p.bracedPull && !p.hit && p.wind && !p.rakeReleased) {
    // Let the first step settle before turning the neck under a live
    // grapple. Finish loading the shoulder before the hand extends.
    const load = p.wind - 0.32;
    const k = smooth(load / grab.load) * (1 - smooth(((p.smash || 0) - 0.01) / 0.22));
    reach(m, 0.26 * p.wind, grab.turn * k);
    m.bones.neck.rotation.x += grab.chin * k * smooth(load / 0.68);
  }
  const guard = cover[m.id];
  if (guard && p.block) {
    // A blocked hit recoils on top of the raised guard. Unwind with the
    // hands when lowering it or punching out of cover.
    const k = p.block * (1 - smooth((p.punch || 0) / 0.28));
    brace(m, 0.25 * p.block, guard.turn * k, true);
    m.bones.neck.rotation.x -= guard.chin * k;
  }
}

export function throwing(m, p) {
  if (m.id !== "beast" || !p.wind || p.rise || p.bracedPull) return;
  // Load after pickup. Leave the entire release to the stone solver.
  const t = p.smash || 0;
  if (t < 0.3) {
    // In Clash the rival tracks Beast's face while the throw still
    // leads its target. Wait for the aim lock before changing that pose.
    const start = p.link === undefined ? 0.42 : 0.53;
    const k = smooth((p.wind - start) / (0.96 - start)) * (1 - smooth((t - 0.025) / 0.275));
    // Keep the balancing forearm inside the guard at clinch range.
    const room =
      p.link !== undefined && p.focus
        ? smooth(
            (Math.hypot(p.focus.x - m.root.position.x, p.focus.z - m.root.position.z) / m.root.scale.y -
              1.08) /
              0.48,
          )
        : 1;
    pitch(m, 0.2 * smooth((p.wind - 0.32) / 0.68), 0.36 * k * room, true);
  } else if (t > 0.66) {
    const u = (t - 0.66) / 0.34;
    pitch(m, 0.6 + 0.4 * u, 0.13 * smooth(u / 0.5) * (1 - smooth((u - 0.65) / 0.35)), true);
  }
}

// In the recorded loops the +X foot takes weight at frame zero.
// Sample the same footfall the leg solver used, even during a pivot,
// a variable-speed pursuit or a rewind. Keep the gaze on the mark.
const sprintCycle = rotationLayer(bank.sprint);
const jogCycle = rotationLayer(bank.jog);
const loadedCycle = rotationLayer(bank.haul);
const walkCycle = rotationLayer(bank.walk);
const strides = {
  attack: { layer: jogCycle, turn: 0.106 },
  female: { layer: sprintCycle, turn: 0.152 },
  armored: { layer: jogCycle, turn: 0.074 },
  colossal: { layer: loadedCycle, turn: 0.48 },
};

export function strideRibs(m, phase, run, strength) {
  const style = strides[m.id];
  if (!style || !strength) return;
  const { chest, neck } = m.bones;
  const cycle = phase / tau - Math.floor(phase / tau);
  const pace = style.layer === loadedCycle ? 1 : smooth((run - 0.1) / 0.77);
  basis.copy(chest.quaternion);
  if (pace < 1) walkCycle(m, cycle, 0.48 * strength * (1 - pace));
  if (pace > 0) style.layer(m, cycle, style.turn * strength * pace);
  correction.copy(chest.quaternion).invert().multiply(basis);
  neck.quaternion.premultiply(correction);
}
