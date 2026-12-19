// Opponents decide from visible animation and ring position. They have
// the same stamina, attack windows and collision rules as the player.
import { clamp, smooth } from "../shared.mjs";
import { releaseAt } from "./rival.mjs";
import { reach } from "./striking.mjs";

// Short openings scale with arm reach. Ranged limits are world units.
const opening = {
  attack: { entry: 0.98, pace: 1, jab: 0.82, pause: 1.48, ready: 1.18 },
  female: { entry: 1.56, pace: 0.91, jab: 0.98, pause: 1.39, ready: 1.23 },
  armored: { entry: 1.2, pace: 0.87, jab: 1.24, pause: 1.54, ready: 24 },
  jaw: { entry: 1.08, pace: 1, jab: 0.75, pause: 1.32, ready: 23 },
  war: { entry: 1.48, pace: 0.88, jab: 1.18, pause: 1.42, ready: 83 },
  beast: { entry: 1.07, pace: 0.81, jab: 1.24, pause: 1.46, ready: 88 },
  colossal: { entry: 1.82, pace: 0.94, jab: 1.43, pause: 1.82, ready: 30 },
};

export function approachDelay(a) {
  return opening[a.id].entry;
}

export function restAfterPunch(a, fierce) {
  const style = opening[a.id];
  return (a.link === 3 ? style.pause : style.jab) * (fierce ? 0.81 : 1);
}

// Read a committed strike, never a buffered input. The guard has a
// reaction delay and cooldown, leaving room to punish it with a second
// strike. No one can parry during a windup, a stagger or a recovery.
function protect(g, a, b, d, plan) {
  if (a.stun || a.attackTime || a.light || a.sprint || !a.hp) {
    plan.cover = 0;
    return;
  }
  if (a.stamina < 9) plan.cover = 0;
  if (a.recover || a.ward || plan.reset || a.stamina < 24 || a.timeout > 0.59) return;
  const technical = a.id === "female";
  const tank = a.id === "armored";
  const close = a.id === "attack" && a.hp <= 42;
  if (!technical && !tank && !close) return;
  const heavy = b.attackTime && !b.resolved;
  const impact = heavy ? releaseAt(b) - b.attackTime : Infinity;
  const visible = b.light > (technical ? 0.16 : 0.225) && b.light < 0.41;
  const inRange = d < reach(b, a) * 1.15;
  const stepIn = b.low || b.id === "armored";
  const danger = stepIn ? 22 : b.id === "colossal" ? 31 : b.id === "war" ? 18 : reach(b, a) * 1.4;
  if (visible && inRange && (technical || (tank && b.link === 3))) {
    plan.cover = 0.31;
  } else if (impact > 0.065 && impact < 0.34 && b.id !== "beast" && d < danger) {
    plan.cover = impact + 0.16;
  } else if (
    g.stones.some(
      (s) => s.sender === b && s.duration - s.age < 0.3 && Math.hypot(a.pos.x - s.to.x, a.pos.z - s.to.z) < 9,
    )
  ) {
    plan.cover = 0.37;
  } else return;
  plan.reset = (technical ? 2.24 : 3.55) * (g.night ? 0.82 : 1);
  plan.side *= -1;
}

export function readOpponent(g, a, b, d, r, dt) {
  const plan = (a.tactics ??= { cover: 0, reset: 0, side: a.id === "female" ? -1 : 1 });
  plan.cover = Math.max(0, plan.cover - dt);
  plan.reset = Math.max(0, plan.reset - dt);
  protect(g, a, b, d, plan);
  const style = opening[a.id];
  const ratio = d / r;
  const ranged = a.id === "beast" || a.id === "war";
  const ready = !a.special && a.stamina >= 26;
  const outside = smooth((ratio - 0.85) / 0.72);
  let range = 0.79,
    sideways = 0,
    reverse = 0.35;
  switch (a.id) {
    case "attack":
      // Step through the jab. Open a short angle after the hook.
      range = a.link === 3 && a.timeout > 0.7 ? 0.93 : 0.72;
      sideways = (a.link === 2 ? -0.33 : 0.22) * (1 - 0.8 * outside);
      break;
    case "female":
      // Keep a lead foot outside the rival's stance and pivot away
      // after catching a strike. Close during the recovery.
      range = plan.cover ? 1.02 : a.recover ? 0.97 : 0.863;
      sideways = plan.side * (plan.cover ? 0.76 : 0.35 + 0.17 * outside);
      break;
    case "armored":
      // Make a straight lane for the shoulder, then stand ground.
      range = ready ? 0.94 : 0.73;
      reverse = 0.07;
      break;
    case "jaw":
      range = ready ? 0.99 : 0.7;
      sideways = (a.sequence % 2 ? -1 : 1) * (0.38 + 0.54 * outside);
      break;
    case "beast":
      range = ready || a.special < 1.3 ? 1.68 : 0.9;
      sideways = (a.sequence % 2 ? -1 : 1) * 0.29;
      reverse = 0.59;
      break;
    case "war":
      range = ready ? (a.sequence % 4 === 3 ? 0.89 : 1.38) : 0.89;
      sideways = (a.sequence % 2 ? -1 : 1) * 0.24;
      break;
    case "colossal":
      range = 0.8;
      reverse = 0;
      break;
  }

  // Ease a retreat into a side step toward the open centre before the
  // ring boundary. Never give a ranged fighter unlimited retreat.
  let forward = clamp((d - r * range) * 0.34, -reverse, style.pace);
  const edge = smooth((Math.hypot(a.pos.x, a.pos.z) - 40) / 12);
  if (edge && (ranged || a.low || a.id === "female")) {
    const inward = a.pos.x * b.pos.z - a.pos.z * b.pos.x;
    if (forward < 0) forward *= 1 - edge;
    sideways += (clamp(inward * 0.009, -0.6, 0.6) - sideways) * edge;
  }
  plan.forward = forward;
  plan.lateral = sideways;
  plan.guard = plan.cover > 0;
  if (!plan.guard && !a.timeout && !a.attackTime && !a.light && !a.stun && !a.recover && b.hp) {
    const distance = style.ready < 2 ? style.ready * r : style.ready;
    // A brawler connects a combination before committing to a heavy.
    const combo = a.id === "attack" && a.link > 0 && a.link < 3 && a.chain && d < r;
    if (ready && d < distance && !combo) a.bufferSpecial = 0.09;
    else if (d < r * 0.993 && a.stamina >= 12) a.buffer = 0.09;
  }
  return plan;
}
