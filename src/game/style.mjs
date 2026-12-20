// Award the finish, never the animation. Steering in circles or cutting
// empty air cannot generate a score. The ordinary strike, follow-up and
// speed bonuses stay outside the multiplier in both control schemes.
export function makeStyle() {
  return { air: 0, perfect: 0, best: 1, turns: 0, through: -1, points: 0 };
}

export function groundStyle(style) {
  style.air = style.perfect = 0;
  style.through = -1;
}

export function trackStyle(g) {
  const { style: s, p } = g;
  const turns = p.flightState.turns || 0;
  if (p.ground || p.stun || p.land || p.skate || g.swarm?.interlude) groundStyle(s);
  else if (turns > s.turns) s.through = g.time + 2.15;
  s.turns = turns;
}

export function finishStyle(g, perfect) {
  const s = g.style;
  if (g.p.ground || g.p.stun || g.practice || g.swarm?.shift) {
    groundStyle(s);
    return null;
  }
  s.air++;
  s.perfect = perfect ? s.perfect + 1 : 0;
  const multiplier = s.perfect >= 3 ? 3 : s.air >= 2 ? 2 : 1;
  const cork = g.time <= s.through;
  s.through = -1;
  s.best = Math.max(s.best, multiplier);
  const points = (multiplier - 1) * 350 + (cork ? 300 : 0);
  if (!points) return null;
  s.points += points;
  const label = multiplier === 3 ? "Flawless ×3" : multiplier === 2 ? "Air chain ×2" : "Corkscrew";
  return { label, points, cork, multiplier };
}
