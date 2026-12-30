import { Run } from "../../src/simulation.mjs";
import { random } from "../../src/shared.mjs";

// Drive two shoulder approaches through Run.step at 120 Hz. Use the same
// initial camera and button edges for the skeleton and the rendered mesh.
export function shoulderApproach(forest) {
  const game = new Run({ mode: "hunt", start: 3, forest, intro: true });
  if (!game.p.free) game.toggleLook();
  function step(tick) {
    if (forest) {
      game.step(1 / 120, {
        z: Number(tick < 396),
        jump: tick === 248,
        rise: tick >= 248 && tick < 300,
        left: tick >= 326 && tick < 396,
        right: tick >= 484 && tick < 560,
        sideStart: tick === 326 ? 1 : tick === 484 ? 2 : 0,
        look: tick === 366 || tick === 484,
        strike: tick === 366,
      });
    } else {
      game.step(1 / 120, {
        x: tick < 102 ? -1 : 0,
        z: Number(tick < 110),
        right: tick >= 36 && tick < 102,
        sideStart: tick === 36 ? 2 : 0,
        look: tick === 102,
        strike: tick === 130,
      });
    }
  }
  return { game, step };
}

// Preserve the input draw order so a tick found in a wider search can
// be reproduced exactly across the articulation and controller tests.
export function replayScoutInput(seed, powered, ticks, sample, scout, powerKey) {
  const rng = random(seed + 5384),
    g = new Run({ scout, start: seed % 7, mode: seed % 4 === 0 ? "swarm" : "hunt" });
  let keys,
    change = 0;
  for (let j = 0; j < ticks; j++) {
    if (j >= change) {
      const i = Math.floor(rng() * 9);
      keys = {
        x: rng() > 0.5 ? (rng() > 0.5 ? -1 : 1) : 0,
        z: rng() > 0.5 ? (rng() > 0.3 ? 1 : -1) : 0,
        hook: i <= 2,
        left: i === 3,
        right: i === 4,
      };
      change = j + Math.floor(15 + 74 * rng());
      if (powered) {
        keys.rise = i === 6;
        keys.dive = i === 7;
      }
    }
    // Keep the original draw even if a replay assigns all power taps to
    // one Scout’s button. A zero override uses a regular attack instead.
    const tap = rng() < 0.009 ? 1 + Math.floor(rng() * 3) : 0;
    g.step(1 / 120, {
      ...keys,
      skill: tap && (powerKey ?? tap),
      dash: rng() < 0.005,
      jump: rng() < 0.007,
      strike: rng() < 0.024 || (tap > 0 && powerKey === 0),
      part: powered && rng() < 0.006 ? 1 : 0,
    });
    g.take();
    sample(g, j);
  }
}
