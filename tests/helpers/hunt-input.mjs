// Pilot the public Run.step controls. The test scout reacts to the same
// incoming blows as the HUD, never mutating the encounter or the clock.
import { aimHook } from "../../src/game/grapple.mjs";
import { deltaAngle } from "../../src/shared.mjs";
import { sweepTime } from "../../src/game/nape.mjs";
import { braced } from "../../src/game/vulnerability.mjs";
import { releaseAt } from "../../src/game/rival.mjs";

// Fly to the next approach under player controls. A new Titan requires a
// new trigger press, and distant or screened enemies need a running start.
export function approachInput(g, x = 0) {
  const { p, e } = g;
  if (!e?.hp || g.next || p.stun || !p.gas || g.swarm?.shift) return {};
  if (p.hooked === e || p.pass || p.queue || p.assist) return { hook: true, x };
  if (p.grip || p.hookDown) return {};
  const point = p.zone ? p.zonePoint : e.pivot;
  const pitch = Math.atan2(
    Math.min(16, point.y - p.pos.y - 1.05),
    Math.hypot(point.x - p.pos.x, point.z - p.pos.z),
  );
  const dx = p.free ? deltaAngle(p.view, Math.atan2(point.x - p.pos.x, p.pos.z - point.z)) : 0;
  const dy = p.free ? pitch - p.pitch : 0;
  if (aimHook(g, dx, dy)?.titan === e) return { x, hook: true, dx, dy };
  const climb = p.pos.y < 20 && p.gas > 16;
  return { dx, dy, z: 1, jump: p.ground, rise: climb, dash: !p.cd && p.gas > 35 && p.dist > 38 };
}
export function huntInput(g, x = 0, react = true, crosscut = false) {
  const { p, e } = g;
  let eta = sweepTime(e);
  if (e.wind && !e.resolved && e.id !== "beast") eta = Math.min(eta, releaseAt(e) - e.attackTime);
  for (const s of g.stones) eta = Math.min(eta, s.duration - s.age);
  const reserve = g.night && g.remaining < 10 ? 6 : 36;
  const skill =
    crosscut && p.scout.move === "crosscut" && p.ready && e.hp > 1 && !p.cooldowns[1] && p.gas >= reserve
      ? 2
      : 0;
  const approach = approachInput(g, x);
  return {
    ...approach,
    part: braced(e) && !p.zone ? 1 : 0,
    skill,
    strike: !skill && p.ready && p.contact >= 0.11,
    dash: approach.dash || (react && eta > 0 && eta < 0.3 && p.invuln < eta && !p.ready && !p.pass && !p.cd),
  };
}
