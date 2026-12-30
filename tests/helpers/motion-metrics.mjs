// 120 Hz joint audit. Controller translation is removed, but not the
// rotation of the body. All distances are fractions of standing height.
import { Run } from "../../src/simulation.mjs";
import { moves } from "../../src/game/skills.mjs";
import { V, pi } from "../../src/shared.mjs";
import { rig } from "../../src/animation/rig.mjs";
import { scoutPose } from "../../src/animation/scout-pose.mjs";
import { pilotMotion } from "../../src/animation/acrobatics.mjs";
import { startWind } from "../../src/game/rival.mjs";
import { roster } from "../../src/characters/blueprints.mjs";

const dt = 1 / 120;
export function track(m, height) {
  const before = new Map(),
    peaks = { step: 0, jerk: 0, turn: 0 };
  const watch = [m.bones.head, ...m.sides.flatMap((s) => [s.hand, s.fore, s.foot, s.shin])];
  const remember = (k, n, b, i) => {
    if (n <= peaks[k]) return;
    peaks[k] = n;
    peaks[k + "At"] = b.name + "@" + i;
  };
  return (i) => {
    for (const b of watch) {
      const p = new V().setFromMatrixPosition(b.matrixWorld).sub(m.root.position).divideScalar(height);
      const last = before.get(b);
      let v;
      if (last) {
        v = p.clone().sub(last.p);
        remember("step", v.length(), b, i);
        if (last.v) remember("jerk", v.distanceTo(last.v), b, i);
        remember("turn", b.quaternion.angleTo(last.q), b, i);
      }
      before.set(b, { p, v, q: b.quaternion.clone() });
    }
    return peaks;
  };
}
export function attackStudy(start, interrupt = false) {
  const g = new Run({ start }),
    { e, p } = g;
  p.free = true;
  p.pos.set(0, 0, 39);
  p.floor = p.surface = 0;
  p.invuln = 20;
  const watch = track(e.model, e.h);
  const target = new V(2, e.h * 0.46, 39);
  let peak;
  startWind(g, e, target, e.delay);
  for (let i = 0; i < 350; i++) {
    if (interrupt && i === Math.round((e.attackLength + 0.174) * 120)) {
      e.hp = Math.max(2, e.hp);
      g.damageTarget(e);
    }
    g.step(dt);
    peak = watch(i);
  }
  return peak;
}
export function scoutStudy(name) {
  const g = new Run({ start: 6, forest: name === "steer", scout: moves[+name - 1]?.owner }),
    { p } = g;
  const m = rig("rider");
  m.root.add(m.bones.hips);
  m.root.scale.setScalar(m.profile.height / 1.8);
  const watch = track(m, m.profile.height);
  p.free = true;
  let peak;
  for (let i = 0; i < 420; i++) {
    const input =
      name === "steer"
        ? { z: i < 170 ? 1 : i < 250 ? -1 : 0, x: i > 80 && i < 315 ? 1 : 0, dx: i > 270 ? 0.023 : 0 }
        : name === "dive"
          ? { z: 1, jump: i === 12, rise: i > 12 && i < 100, dive: i > 143 && i < 264, dash: i === 81 }
          : name === "release"
            ? { hook: i < 212, left: i > 265, x: i > 90 && i < 202 ? -1 : 0 }
            : { hook: true, strike: p.ready, skill: i === 0 ? +name : 0 };
    g.step(dt, input);
    m.root.position.copy(p.pos);
    m.root.rotation.set(0, pi - p.yaw, 0);
    scoutPose(m, g.time, pilotMotion(p));
    m.root.updateMatrixWorld(true);
    peak = watch(i);
  }
  return peak;
}
if (import.meta.main) {
  const report = (tag, o) =>
    console.log(tag.padEnd(16), ...["step", "jerk", "turn"].map((k) => o[k].toFixed(4) + " " + o[k + "At"]));
  for (const [i, e] of roster.entries())
    for (const hit of [false, true]) report(e.id + (hit ? "-hit" : ""), attackStudy(i, hit));
  for (const name of ["steer", "dive", "release", "0", "1", "2", "3"])
    report("scout-" + name, scoutStudy(name));
}
