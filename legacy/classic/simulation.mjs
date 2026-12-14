import { Vector3 as V, MathUtils } from "three";
const clamp = MathUtils.clamp;
export const names = ["The Sexton", "Ash Cantor", "The High Bell"];
export const spawns = [
  [0, 22],
  [26, -26],
  [-26, -26],
];
export const reach = 6.25;
export function surface(blocks, p, pad = 0) {
  let h = 0;
  for (let b of blocks) {
    if (Math.abs(b.x - p.x) > b.w / 2 + pad || Math.abs(b.z - p.z) > b.d / 2 + pad) continue;
    let offset = b.axis === "x" ? Math.abs(b.x - p.x) / b.w : Math.abs(b.z - p.z) / b.d;
    h = Math.max(h, b.h + 0.12 + b.rise * Math.max(0, 1 - 2 * offset));
  }
  return h;
}
export function yard(blocks = [], emit = () => {}, hard = false) {
  let a = {
    hard,
    p: new V(0, 15.12, 60),
    v: new V(),
    life: 100,
    gas: 100,
    stage: 0,
    score: 0,
    hits: 0,
    time: 0,
    ground: true,
    focus: true,
    yaw: 0,
    pitch: 0,
    lean: 0,
    immune: 0,
    slash: 0,
    boost: 0,
    stun: 0,
    cd: 0,
    freeze: 0,
    delay: 0,
    buffer: 0,
    hook: null,
    end: null,
    enemy: null,
    range: 0,
    armed: false,
  };
  function spawn() {
    let [x, z] = spawns[a.stage],
      scale = [1, 1.15, 1.38][a.stage];
    a.enemy = {
      pos: new V(x, 0, z),
      core: new V(),
      yaw: 0,
      scale,
      hp: [1, 3, 5][a.stage] + (hard ? 2 : 0),
      max: [1, 3, 5][a.stage] + (hard ? 2 : 0),
      charge: 0,
      shield: false,
      cool: hard ? 2.7 : 3.6,
      hit: 0,
      walk: 0,
      flash: 0,
    };
    aim();
    a.focus = true;
    face(1);
    emit("spawn");
  }
  function aim() {
    let e = a.enemy,
      d = a.p.clone().sub(e.pos);
    d.y = 0;
    e.yaw = Math.atan2(d.x, d.z);
    e.core.copy(e.pos).addScaledVector(d.normalize(), 3.54 * e.scale);
    e.core.y = (17.33 + Math.sin(a.time * 1.8) * 0.18) * e.scale;
    a.range = e.core.distanceTo(center());
    a.side = !a.stage || e.hp === 1 ? 0 : (e.hp % 2 ? 1 : -1) * (a.stage === 1 ? -1 : 1);
  }
  function center() {
    return a.p.clone().add(new V(0, 1, 0));
  }
  function face(k) {
    let target = a.enemy.core.clone().sub(center());
    let y = Math.atan2(target.x, -target.z);
    a.yaw += Math.atan2(Math.sin(y - a.yaw), Math.cos(y - a.yaw)) * k;
    a.pitch += (clamp(Math.atan2(target.y, Math.hypot(target.x, target.z)), -1.13, 1.17) - a.pitch) * k;
  }
  function aligned() {
    return !a.side || a.lean * a.side > 0.38;
  }
  function strike() {
    let e = a.enemy;
    a.buffer = 0;
    a.slash = 0.36;
    emit("slash");
    if (a.range > reach || a.delay || e.hit > 0) return;
    if (e.shield || !aligned()) {
      a.stun = 0.38;
      a.hook = null;
      e.cool = Math.min(e.cool, 0.3);
      a.v.copy(a.p).sub(e.pos).setY(0).normalize().multiplyScalar(28);
      a.v.y = 8;
      emit("guard");
      return;
    }
    a.hits++;
    a.score += Math.round((100 + Math.min(50, a.v.length()) * 4) * (a.stage + 1));
    e.hp--;
    e.charge = 0;
    e.cool = 1.66;
    e.hit = 0.78;
    a.stun = 0.42;
    a.immune = 0.91;
    a.freeze = 0.115;
    a.gas = Math.min(100, a.gas + 23);
    a.hook = null;
    a.v.copy(a.p).sub(e.pos).setY(0).normalize().multiplyScalar(24);
    a.v.y = 11;
    if (!e.hp) {
      a.delay = 2.15;
      a.score += 500 * (a.stage + 1);
      emit("break");
    } else {
      if (hard && e.hp % 2 === 0) {
        e.shield = true;
        e.charge = 0.001;
        emit("warn");
      }
      emit("hit");
    }
  }
  function damage() {
    if (a.immune > 0) return;
    a.life = Math.max(0, a.life - (hard ? 40 : 24) - a.stage * 5);
    a.immune = 1.04;
    a.stun = 0.32;
    a.hook = null;
    a.v.copy(a.p).sub(a.enemy.pos).setY(0).normalize().multiplyScalar(21);
    a.v.y = 12;
    emit("hurt");
    if (a.life === 0) {
      a.end = "lost";
      emit("lost");
    }
  }
  function advance(dt, input) {
    if (a.end) return;
    let e = a.enemy;
    a.time += dt;
    if (hard && a.time >= 75 && !a.delay) {
      a.end = "lost";
      emit("lost");
      return;
    }
    for (let k of ["cd", "boost", "slash", "stun", "immune", "buffer"]) a[k] = Math.max(0, a[k] - dt);
    e.hit = Math.max(0, e.hit - dt);
    e.flash = Math.max(0, e.flash - dt);
    if (a.delay > 0) {
      a.delay = Math.max(0, a.delay - dt);
      if (!a.delay) {
        if (a.stage === 2) {
          a.score += Math.round(Math.max(0, 90 - a.time) * 25);
          a.end = "won";
          emit("won");
          return;
        }
        a.life = Math.min(100, a.life + (hard ? 10 : 20));
        a.gas = 100;
        a.stage++;
        spawn();
        e = a.enemy;
      }
    }
    let delta = a.p.clone().sub(e.pos).setY(0),
      dist = delta.length();
    e.walk = dist > 12 && !a.delay && !e.charge && !e.hit ? 1 : 0;
    if (e.walk) {
      let step = (1.58 + a.stage * 0.32) * dt;
      // The wardens patrol the two intersecting avenues.
      if (Math.abs(delta.z) > 1 && Math.abs(e.pos.x % 26) < 0.01) e.pos.z += Math.sign(delta.z) * step;
      else if (Math.abs(delta.x) > 1 && Math.abs(e.pos.z % 26) < 0.01) e.pos.x += Math.sign(delta.x) * step;
      else e.walk = 0;
    }
    aim();
    if (a.focus && !a.delay) face(1 - Math.exp(-9 * dt));
    if (!a.delay) {
      e.cool = Math.max(0, e.cool - dt);
      if (!e.cool && !e.charge) {
        e.charge = 0.001;
        emit("warn");
      }
      if (e.charge) {
        e.charge += dt / (hard ? 1.52 : 1.88 - a.stage * 0.17);
        if (e.charge >= 1) {
          e.shield = false;
          e.charge = 0;
          e.cool = 3.2 - a.stage * 0.39;
          e.flash = 0.55;
          emit("pulse");
          if (dist < 41 + 4 * a.stage) damage();
        }
      }
    }
    if (a.end) return;
    let f = new V(Math.sin(a.yaw), 0, -Math.cos(a.yaw)),
      side = new V(-f.z, 0, f.x);
    let move = f.clone().multiplyScalar(input.y).addScaledVector(side, input.x);
    if (move.length() > 1) move.normalize();
    a.lean += (input.x - a.lean) * Math.min(1, dt * 7);
    if (input.dash && a.cd <= 0 && a.gas >= 18 && !a.stun) {
      a.cd = 0.8;
      a.boost = 0.26;
      a.immune = 0.47;
      a.gas -= 18;
      let dir = move.length() > 0.1 ? move.normalize() : f;
      a.v.copy(dir).multiplyScalar(31);
      a.v.y = 9;
      emit("dash");
    }
    if (input.jump && a.ground) {
      a.v.y = 12;
      a.ground = false;
    }
    if (input.attack) a.buffer = 0.25;
    if (a.buffer && a.slash <= 0 && !a.stun && (a.range <= reach || a.buffer < 0.09)) strike();
    let was = a.hook;
    if ((!input.grab && !input.roof) || a.stun || a.boost || a.delay || a.gas <= 0) a.hook = null;
    else if (a.gas > 6 || was) {
      if (input.roof) {
        if (!was || was === e.core) a.hook = anchor(blocks, center(), f, a.pitch);
      } else {
        a.hook = e.core;
        a.focus = true;
      }
    }
    if (a.hook && !was) emit("grapple");
    if (a.hook) {
      let r = a.hook.clone().sub(center()),
        length = r.length(),
        core = a.hook === e.core;
      r.normalize();
      let speed = core ? clamp((length - 2.9) * 3.4, -7, 41) : clamp(length * 2, 0, 36);
      let desired = r.multiplyScalar(speed).addScaledVector(side, input.x * (core && length < 10 ? 6 : 13));
      desired.y += clamp(length * 0.36, 0, 10) + input.y * 2;
      if (!core && length < 4) {
        desired.y = 12;
        desired.addScaledVector(f, 10);
      }
      a.v.lerp(desired, 1 - Math.exp(-dt * (length < 9 ? 10 : 5)));
      a.gas = Math.max(0, a.gas - dt * 13.5);
    } else if (!a.stun && !a.boost) {
      let accel = a.ground ? 14 : 1.9,
        speed = a.ground ? 9 : 14;
      for (let k of ["x", "z"]) a.v[k] += (move[k] * speed - a.v[k]) * (1 - Math.exp(-dt * accel));
      a.gas = Math.min(100, a.gas + dt * (a.ground ? 33 : 13));
    }
    if (!a.hook) a.v.y -= dt * 21;
    let prev = a.p.clone();
    a.p.addScaledVector(a.v, dt);
    for (let axis of ["x", "z"]) a.p[axis] = clamp(a.p[axis], -138, 138);
    let floor = surface(blocks, a.p, 0.18);
    if (floor > a.p.y + 0.64 && prev.y < floor - 0.45) {
      let saved = a.p.x;
      a.p.x = prev.x;
      if (surface(blocks, a.p, 0.18) > a.p.y + 0.64) {
        a.p.x = saved;
        a.p.z = prev.z;
        a.v.z = 0;
      } else a.v.x = 0;
      if (surface(blocks, a.p, 0.18) > a.p.y + 0.64) {
        a.p.x = prev.x;
        a.p.z = prev.z;
      }
      if (a.hook) a.v.y = Math.max(18, a.v.y);
      floor = surface(blocks, a.p, 0.18);
    }
    a.ground = a.p.y <= floor + 0.025 && a.v.y <= 0;
    if (a.ground) {
      if (a.v.y < -12) emit("land");
      a.v.y = 0;
      a.p.y = floor;
    }
    if (!a.delay) {
      let radial = a.p.clone().sub(e.pos).setY(0);
      if (radial.length() < 4.12 * e.scale && a.p.y < 24 * e.scale) {
        let push = radial.normalize().multiplyScalar(4.12 * e.scale);
        a.p.x = e.pos.x + push.x;
        a.p.z = e.pos.z + push.z;
      }
    }
    aim();
    a.near = !a.delay && !e.hit && !a.stun && a.range <= reach;
    a.armed = a.near && !e.shield && aligned();
  }
  function tick(dt, input) {
    if (a.freeze > 0) {
      a.freeze -= dt;
      return;
    }
    if (a.armed && a.hook) dt *= 0.59;
    let n = Math.ceil(dt * 120);
    for (let i = 0; i < n; i++) {
      advance(dt / n, i ? { ...input, dash: false, jump: false, attack: false } : input);
      if (a.freeze > 0) break;
    }
  }
  spawn();
  return { a, tick };
}
export function anchor(blocks, p, forward, pitch) {
  let best = null,
    score = Infinity;
  for (let b of blocks) {
    let target = new V(b.x, b.h + b.rise + 1, b.z),
      dir = target.clone().sub(p),
      len = dir.length();
    if (len < 6 || len > 74) continue;
    let alignment = dir.normalize().dot(forward) * Math.cos(pitch) + dir.y * Math.sin(pitch);
    let cost = (1 - alignment) * 47 + len * 0.21;
    if (alignment > 0.22 && cost < score) {
      best = target;
      score = cost;
    }
  }
  return best;
}
