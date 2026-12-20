// Only confirmed nape contacts can cash in a turn or a setup. No points
// for inputs, animation ticks, swinging at empty air or repeated stunts.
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

export function cutStyle(g, perfect, final, follow) {
  const s = g.style;
  if (g.practice || g.swarm?.shift) return null;
  if (g.p.ground || g.p.stun) groundStyle(s);
  else if (final) {
    s.air++;
    s.perfect = perfect ? s.perfect + 1 : 0;
  }
  const multiplier = !final ? 1 : s.perfect >= 3 ? 3 : s.air >= 2 ? 2 : 1;
  const cork = g.time <= s.through;
  s.through = -1;
  s.best = Math.max(s.best, multiplier);
  // Interrupt the supporting arm, buckle that knee, then reach the nape
  // inside its opening. The first hit consumes it, even on Crosscut.
  const setup = follow?.exposed ? 250 : 0;
  const streak = g.combo && g.combo % 3 === 0 ? Math.min(g.combo / 3, 3) * 100 : 0;
  const points = (multiplier - 1) * 350 + (cork ? 300 : 0) + setup + streak;
  if (!points) return null;
  s.points += points;
  const label = setup
    ? "Takedown"
    : cork
      ? "Corkscrew cut"
      : multiplier === 3
        ? "Flawless ×3"
        : multiplier === 2
          ? "Air chain ×2"
          : g.combo + " hit combo";
  return { label, points, cork, multiplier, setup, streak };
}
