import bank from "../../assets/audio/blades.s16le";
import { foley } from "./foley.js";

export function bladeFoley(ctx, bus, random) {
  const { clips, play } = foley(ctx, bus, bank, 32000, Array(7).fill(10240));
  const [left, right, first, second, third, body, steel] = clips;
  const edges = [first, second, third];
  let hand = 1,
    edge = 0;
  return {
    sweep(fast) {
      hand *= -1;
      play(hand < 0 ? left : right, fast ? 0.31 : 0.45, (fast ? 1.19 : 0.95) + random() * 0.1, hand * 0.23);
    },
    cut(weight, speed = 24) {
      // The strike window can slow the simulation after the draw. Start
      // these on the actual hit event, never on a wall-clock timeout.
      edge = (edge + (random() < 0.5 ? 1 : 2)) % edges.length;
      const pitch = 0.86 + 0.14 * random() + Math.min(0.14, speed * 0.003);
      play(edges[edge], 0.87 + 0.18 * weight, pitch, hand * 0.12);
      play(body, weight, 1.08 - weight * 0.3);
    },
    metal(gain) {
      play(steel, gain, 0.94 + random() * 0.16);
    },
  };
}
