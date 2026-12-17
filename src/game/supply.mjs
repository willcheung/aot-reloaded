import { V } from "../shared.mjs";
import { gates, clearingStart } from "../world/woodland.mjs";
import { launch } from "../world/ward.mjs";

// One physical spare in the district, independent of the Swarm reward menu.
// Stay to the right of the main route so a scout can run straight past it.
export function placeCanister(g) {
  const base = g.trial ? gates[9].center : g.forest ? clearingStart : launch;
  const x = base.x + 1.45,
    z = base.z - (g.trial ? 0 : 11);
  const y = g.district.surface(x, z);
  g.district.supply = {
    pos: new V(x, y, z),
    collider: { x, z, r: 0.29, lo: y - 0.09, hi: y + 1.08 },
    spent: false,
  };
}

export function canRefuel(g) {
  const {
    p,
    district: { supply },
  } = g;
  return !!(
    supply &&
    !supply.spent &&
    p.gas < 100 &&
    p.ground &&
    !p.stun &&
    !p.pass &&
    !p.grip &&
    !p.dash &&
    !p.cable &&
    !p.swing &&
    !p.queue &&
    !g.down &&
    !g.swarm?.shift &&
    !g.swarm?.interlude &&
    !g.swarm?.failure &&
    !g.result &&
    Math.abs(p.pos.y - supply.pos.y) < 1.2 &&
    p.pos.distanceToSquared(supply.pos) <= 2.4 ** 2
  );
}

export function refuel(g) {
  if (!canRefuel(g)) return;
  const supply = g.district.supply;
  supply.spent = true;
  const amount = 100 - g.p.gas;
  g.p.gas = 100;
  g.emit("refuel", supply.pos, amount);
}
