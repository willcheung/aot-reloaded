// Pilot the public Run.step controls. The test scout reacts to the same
// incoming blows as the HUD, never mutating the encounter or the clock.
import { sweepTime } from "../../src/game/nape.mjs";
import { releaseAt } from "../../src/game/rival.mjs";

export function huntInput(g, x = 0, react = true, crosscut = false) {
  const { p, e } = g;
  let eta = sweepTime(e);
  if (e.wind && !e.resolved && e.id !== "beast") eta = Math.min(eta, releaseAt(e) - e.attackTime);
  for (const s of g.stones) eta = Math.min(eta, s.duration - s.age);
  const skill = crosscut && p.ready && e.hp > 1 && !p.cooldowns[1] && p.gas >= 36 ? 2 : 0;
  return {
    x,
    hook: true,
    skill,
    strike: !skill && p.ready && p.contact >= 0.11,
    dash: react && eta > 0 && eta < 0.3 && p.invuln < eta && !p.ready && !p.pass && !p.cd,
  };
}
