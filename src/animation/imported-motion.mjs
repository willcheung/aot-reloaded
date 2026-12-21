import { Quaternion, Vector3 } from "three";
import { rotationLayer } from "./retarget.mjs";
import { smooth, tau } from "../shared.mjs";
import bank from "./quaternius.json" with { type: "json" };

const land = rotationLayer(bank.land);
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

export function landing(m, p, action) {
  if (!p.land || !p.ground || p.stun || p.flightState?.skim) return;
  const t = p.land / p.impactDuration;
  const k = smooth(t / 0.22) * (1 - smooth((t - 0.53) / 0.47)) * (1 - smooth(action / 0.32));
  land(m, t, k * 0.28);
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

// Contact belongs to the reach solver. Load before extension and let the
// last hook unwind along the recovery clip back to the live guard.
const styles = { armored: 0.38, attack: 0.27, female: 0.21 };
const peak = [0, 0.28, 0.32, 0.6];
export function combo(m, p) {
  const t = p.punch,
    power = styles[m.id];
  if (!power || !p.link || !t || p.kick || p.rise || !punches[p.link]) return;
  const k = power * (1 - (p.hit || 0)) * (1 - (p.block || 0));
  const hook = p.link === 3;
  if (t < 0.4) {
    const weight = smooth(t / 0.14) * (1 - smooth((t - 0.19) / 0.21));
    punches[p.link](m, (t * peak[p.link]) / 0.43, k * weight, hook);
  } else if (t > 0.47) {
    const u = (t - 0.47) / 0.53;
    const weight = k * smooth(u / 0.32);
    if (hook) guard(m, u, weight * 0.84, true);
    else punches[p.link](m, peak[p.link] + (1 - peak[p.link]) * u, weight);
  }
}

export function staggerChest(m, age, strength) {
  if (m.id === "jaw" || age >= 0.42) return;
  recoil(m, Math.max(0, age - 0.06) / 0.36, 0.48 * strength * smooth(age / 0.064));
}

export function riseChest(m, u, side) {
  // Leave the roll and palm plant alone. Carry the shoulder over the
  // bracing knee as the hand unloads, then square up for the next step.
  if (u > 0.56) stand(m, 0.5 + (0.5 * (u - 0.56)) / 0.44, 0.28 * smooth((u - 0.56) / 0.14), side < 0);
}

const reach = rotationLayer(bank.reach);
const brace = rotationLayer(bank.brace);

export function grabAndGuard(m, p) {
  if (p.rise || p.hit || p.tuck) return;
  if (p.normal && m.profile.face === 0 && p.wind && !p.rakeReleased) {
    // Only the first rake preparation. Release the pose before contact.
    const k = smooth(p.wind / 0.35) * (1 - smooth(((p.smash || 0) - 0.01) / 0.22));
    reach(m, 0.26 * p.wind, 0.28 * k);
    m.bones.neck.rotation.x += 0.21 * k * smooth((p.wind - 0.32) / 0.68);
  }
  if (m.id === "armored" && p.block && !p.punch) {
    // Sample the shoulder turn while the game's guard solves both hands.
    brace(m, 0.25 * p.block, p.block * 0.38, true);
    m.bones.neck.rotation.x -= 0.08 * p.block;
  }
}
