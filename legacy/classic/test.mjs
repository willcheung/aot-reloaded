import { yard, surface, anchor } from "./simulation.mjs";
import { Vector3 as V } from "three";
import assert from "node:assert/strict";
const block = { x: 0, z: -10, w: 8, d: 10, h: 9, rise: 3, axis: "z" };
assert.equal(surface([block], new V(0, 0, -10)), 12.12);
assert.equal(surface([block], new V(7, 0, -10)), 0);
assert.equal(anchor([block], new V(0, 3, 0), new V(0, 0, -1), 0).y, 13);
function run(g, n, input = {}) {
  for (let i = 0; i < n; i++) g.tick(1 / 60, { x: 0, y: 0, ...input });
}
{
  let g = yard();
  run(g, 24, { attack: true });
  assert.equal(g.a.hits, 0);
  run(g, 100, { grab: true });
  assert.ok(g.a.armed);
  run(g, 1, { attack: true });
  assert.equal(g.a.hits, 1);
  run(g, 160);
  assert.equal(g.a.stage, 1);
  run(g, 177, { grab: true });
  assert.ok(g.a.near && !g.a.armed);
  run(g, 1, { grab: true, attack: true });
  assert.equal(g.a.hits, 1);
  assert.ok(g.a.stun > 0);
}
{
  let g = yard();
  run(g, 310);
  assert.ok(g.a.enemy.charge > 0.8);
  run(g, 1, { dash: true });
  run(g, 16);
  assert.equal(g.a.life, 100);
  run(g, 3300);
  assert.equal(g.a.end, "lost");
}
for (let hard of [false, true]) {
  let g = yard([], () => {}, hard),
    a = g.a,
    dodges = 0;
  for (let i = 0; i < 4200 && !a.end; i++) {
    let dash = a.enemy.charge > 0.84 && a.cd === 0;
    if (dash) dodges++;
    run(g, 1, { grab: true, x: a.range < 19 ? a.side : 0, attack: a.armed, dash });
    assert.ok(a.gas >= 0 && a.gas <= 100);
  }
  assert.equal(a.end, "won");
  assert.equal(a.hits, hard ? 15 : 9);
  if (hard) assert.ok(dodges > 3);
  console.log(hard ? "Night" : "Day", a.hits, "strikes", dodges, "dodges", a.time.toFixed(2) + "s");
}
console.log("Passed movement, guards, range, recovery, victory and defeat");

{
  let g = yard([], () => {}, true);
  g.a.time = 74.99;
  run(g, 3);
  assert.equal(g.a.end, "lost");
}
