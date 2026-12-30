import { test } from "node:test";
import assert from "node:assert/strict";
import { Run } from "../../src/simulation.mjs";
import { moves } from "../../src/game/skills.mjs";
import { roster } from "../../src/characters/blueprints.mjs";

const dt = 1 / 120;
test("A special picks up the incoming line at the existing speed and heading", () => {
  for (const [start] of roster.entries())
    for (const skill of [1, 2, 3]) {
      const g = new Run({ start, scout: moves[skill - 1].owner }),
        { p } = g;
      for (let i = 0; i < 600 && !p.pass; i++) g.step(dt, { skill: i ? 0 : skill });
      assert.ok(p.pass?.move);
      const vel = p.vel.clone();
      g.step(dt);
      assert.ok(p.vel.distanceTo(vel) < 1, g.e.id + " impulse on " + skill);
      assert.ok(p.vel.angleTo(vel) < 0.065, g.e.id + " reset the direction");
    }
});

test("Both crossing cuts keep their hit tick and the outgoing line carries a continuous arc", () => {
  for (const [start] of roster.entries())
    for (const x of [-1, 1]) {
      const g = new Run({ start, scout: "Levi" }),
        { p } = g;
      let age = 0,
        steps = 0,
        last,
        first,
        contacts = [];
      for (let i = 0; i < 660; i++) {
        const pass = p.pass;
        const vel = p.vel.clone(),
          pos = p.pos.clone(),
          before = g.time;
        g.step(dt, { skill: i ? 0 : 2, x });
        if (!pass) continue;
        age++;
        for (const k of g.take()) if (k.type === "hit" || k.type === "break") contacts.push(age);
        const elapsed = g.time - before;
        if (pass.arc && elapsed > 0) {
          steps++;
          const v = p.pos.clone().sub(pos).divideScalar(elapsed);
          first ??= v;
          assert.ok(v.angleTo(vel) < 0.59, g.e.id + " reversed at " + age);
          assert.ok(v.length() > 8, g.e.id + " stalled at " + age);
          last = v;
        }
        if (!p.pass) break;
      }
      assert.deepEqual(contacts, [32, 102]);
      assert.equal(g.hits, 2);
      assert.ok(steps > 13 && first.angleTo(last) > 1.1);
      assert.ok(last.distanceTo(p.vel) < 1.9, g.e.id + " changed direction at release");
    }
});

test("Cyclone carves across the moving neck without stalling or changing velocity on release", () => {
  for (const [start] of roster.entries())
    for (const x of [-1, 1]) {
      const g = new Run({ start, scout: "Hange" });
      const { p } = g;
      let steps = 0,
        contact = 0;
      for (let i = 0; i < 600; i++) {
        const a = p.pass,
          vel = p.vel.clone(),
          pos = p.pos.clone(),
          t = g.time;
        g.step(dt, { skill: i ? 0 : 3, x });
        if (!a) continue;
        steps++;
        if (g.take().some((e) => e.type === "hit")) contact = steps;
        if (a.progress < 0.64) continue;
        const v = p.pos
          .clone()
          .sub(pos)
          .divideScalar(g.time - t);
        const id = g.e.id + " at " + steps;
        assert.ok(v.length() > 19, "lost momentum " + id);
        assert.ok(v.angleTo(vel) < 0.24, "reversed " + id);
        assert.ok(v.distanceTo(vel) < 8.6, "speed jumped " + id);
        if (!p.pass) {
          assert.ok(v.distanceTo(p.vel) < 1.8, "changed line on release " + id);
          break;
        }
      }
      assert.equal(contact, [118, 116, 110, 118, 119, 123, 145][start]);
      assert.equal(contact, steps);
      assert.equal(g.hits, 1);
    }
});
