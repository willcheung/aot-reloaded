import { companion } from "./companion.js";
import { tethers } from "./tethers.js";
import { ribbon } from "./ribbon.js";
import { traceBlow, strikeSpray } from "./duel-fx.mjs";
import { vaporRing } from "./steam.mjs";
import { through } from "./spline.js";
import { exhaust } from "./exhaust.js";
import { bladeImpact } from "./blade-impact.js";
import { bootContact, scuff } from "./boot-dust.mjs";
import { strokeTime, turnPhase } from "../game/flight.mjs";
import { bolt } from "./bolt.js";
import { manifestations } from "./hardening.js";
import { updateBatch } from "./instances.js";
import { fieldstone } from "../world/roost.js";
import { pickupStone, stoneFrame, stoneFlight } from "../animation/boulder.mjs";
import { footprintOf } from "../game/forge.mjs";
import * as T from "three";
import { V, pi, tau, clamp, smooth, sat, lerp, random } from "../shared.mjs";
import { targetRange } from "../game/grapple.mjs";
import { attackRadius } from "../game/rival.mjs";
const { abs, min, max, pow, cos, sin } = Math;
const UP = new V(0, 1, 0),
  eye = new V(),
  right = new V(),
  zero = new V();

function gustTrails(scene) {
  const gusts = [0, 1, 2].map(() => ribbon(scene, 56, 0x7deadd, 0.6));
  let vortex = null;
  return {
    clear() {
      vortex = null;
    },
    event(g, k) {
      if (k.type === "gust") vortex = { t: g.time, target: g.e, center: k.point, dir: g.p.dir };
    },
    draw(t) {
      const age = vortex ? t - vortex.t : 2;
      for (const [j, trail] of gusts.entries()) {
        if (age > 1.02) {
          trail.draw(0);
          continue;
        }
        const { dir, center: c, target: e } = vortex;
        const phase = t - vortex.t;
        for (let i = 0; i < 56; i++) {
          const u = i / 55,
            a = dir * (phase * 9.3 - u * 3.13) + (j * tau) / 3;
          const r = e.h * 0.105 + 1.76 + u * 2.64 + 10 * phase ** 1.8;
          const y = c.y + (phase - 0.41) * 4.87 - u * 1.7 + sin(a + j) * 0.91;
          const w = 0.17 * sin(u * pi) ** 0.62;
          for (let q = 0; q < 2; q++) {
            const k = q ? 1 : -1;
            trail.pts.setXYZ(i * 2 + q, c.x + sin(a) * (r + w * k), y + k * w, c.z + cos(a) * (r + w * k));
          }
        }
        trail.draw((1 - smooth((age - 0.29) / 0.73)) * 0.84);
      }
      if (age > 1.02) vortex = null;
    },
  };
}
function trail(scene, blade = false) {
  const n = blade ? 36 : 24,
    len = blade ? 0.122 : 0.143;
  const strip = ribbon(scene, n, 0xffe3a7, 1, true, blade);
  const hist = [];
  return (pt, other, t, weight, tint, power = 1.45) => {
    strip.mesh.material.uniforms.rgb.value.setHex(tint || 0xffe3a7);
    if (!pt) {
      hist.length = 0;
      strip.draw(0);
      return;
    }
    if (hist.length && (t < hist[0].t || t - hist[0].t > 0.17 || pt.distanceToSquared(hist[0].pt) > 81))
      hist.length = 0;
    if (!hist.length || t > hist[0].t + 0.004)
      hist.unshift({ pt: pt.clone(), other: other?.clone(), t, w: weight });
    if (hist.length > 60) hist.pop();
    if (hist.length < 2) {
      strip.draw(0);
      return;
    }
    let j = 0;
    for (let i = 0; i < n; i++) {
      let u = i / (n - 1),
        age = t - len * u;
      while (j < hist.length - 2 && hist[j + 1].t > age) j++;
      const h = hist[j],
        r = hist[j + 1],
        k = sat((h.t - age) / max(0.001, h.t - r.t));
      let pos = blade ? through(zero, hist, j, "pt", k) : zero.lerpVectors(h.pt, r.pt, k),
        w = lerp(h.w, r.w, k);
      if (blade) through(right, hist, j, "other", k);
      else right.lerpVectors(h.other, r.other, k);
      right.sub(pos).multiplyScalar((blade ? 0.46 : 0.65) * w);
      strip.pts.setXYZ(2 * i, pos.x + right.x, pos.y + right.y, pos.z + right.z);
      strip.pts.setXYZ(2 * i + 1, pos.x - right.x * 0.22, pos.y - right.y * 0.22, pos.z - right.z * 0.22);
    }
    strip.draw(blade ? 1.02 : power);
  };
}
function sprites(scene, capacity, glow) {
  const g = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry());
  let p = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  let c = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  g.setAttribute("off", p);
  g.setAttribute("colorA", c);
  g.instanceCount = 0;
  let mat = new T.ShaderMaterial({
    depthWrite: false,
    transparent: true,
    blending: glow ? T.AdditiveBlending : T.NormalBlending,
    vertexShader: `attribute vec4 off,colorA;varying vec4 paint;varying vec2 v;
  void main(){
   vec4 x=modelViewMatrix*vec4(off.xyz,1.);
   x.xy+=position.xy*off.w;v=uv*2.-1.;paint=colorA;
   gl_Position=projectionMatrix*x;
  }`,
    fragmentShader: `varying vec4 paint;varying vec2 v;
  void main(){
   float d=length(v);
   float op=pow(max(0.,1.-d),2.1);
   gl_FragColor=vec4(paint.rgb,paint.a*op);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`,
  });
  let m = new T.Mesh(g, mat);
  m.renderOrder = glow ? 6 : 3;
  m.frustumCulled = false;
  scene.add(m);
  let n = 0;
  return {
    add(pos, w, r, g, b, a) {
      if (n >= capacity) return;
      p.setXYZW(n, pos.x, pos.y, pos.z, w);
      c.setXYZW(n, r, g, b, a);
      n++;
    },
    finish() {
      p.needsUpdate = c.needsUpdate = true;
      g.instanceCount = n;
      m.visible = n > 0;
      n = 0;
    },
  };
}
function pile(scene, geo, material, num, shadow = false) {
  const m = new T.InstancedMesh(geo, material, num);
  m.castShadow = shadow;
  m.receiveShadow = shadow;
  m.frustumCulled = false;
  scene.add(m);
  const dummy = new T.Object3D();
  let n = 0;
  return {
    place({ position, quaternion, scale }) {
      if (n < num) m.setMatrixAt(n++, dummy.matrix.compose(position, quaternion, scale));
    },
    add(pos, w, h, d, rx, ry, rz) {
      if (n >= num) return;
      dummy.position.copy(pos);
      dummy.rotation.set(rx, ry, rz);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      m.setMatrixAt(n++, dummy.matrix);
    },
    finish() {
      m.visible = n > 0;
      m.count = n;
      n = 0;
      if (m.visible) updateBatch(m);
    },
  };
}
function halo(scene) {
  const obj = new T.Mesh(
    new T.RingGeometry(0.943, 1, 92, 1),
    new T.MeshBasicMaterial({
      transparent: true,
      side: T.DoubleSide,
      depthWrite: false,
      blending: T.AdditiveBlending,
      color: 0xfec67b,
    }),
  );
  obj.rotation.x = -pi / 2;
  obj.visible = false;
  scene.add(obj);
  return obj;
}
export function effects(host, scoutSight, partnerRig) {
  let rng = random(951923),
    boot = random(47957);
  let scene = new T.Group();
  host.add(scene);
  scene.visible = false;
  let partner;
  const lightning = bolt(scene);
  const lines = tethers(scene),
    wake = exhaust(scene),
    slash = [trail(scene, true), trail(scene, true)];
  const sparks = sprites(scene, 320, true),
    smoke = sprites(scene, 240, false);
  const forge = manifestations(scene, scoutSight),
    rings = Array.from({ length: 22 }, () => halo(scene));
  const spin = trail(scene);
  const playerBlow = trail(scene),
    rivalBlow = trail(scene);
  const gust = gustTrails(scene),
    contact = bladeImpact(scene);
  let glint = new T.PointLight(0xffa232, 0, 16, 1.3);
  scene.add(glint);
  const impacts = new T.Group();
  scene.add(impacts);
  const glitter = pile(
    impacts,
    new T.OctahedronGeometry(),
    new T.MeshBasicMaterial({ color: new T.Color(3.1, 1.39, 0.32) }),
    320,
  );
  const chip = fieldstone(true);
  const rubble = pile(impacts, chip.geo, chip.material, 128, true);
  const field = fieldstone();
  const rock = stoneFrame();
  let stone = pile(impacts, field.geo, field.material, 5, true);
  let pieces = [],
    waves = [],
    lastPuff = -1,
    decay = 0,
    last = 0;
  const velocity = new V(),
    position = new V(),
    other = new V();
  function spawn(loc, start, count, kind, size = 1) {
    for (let i = 0; i < count; i++) {
      let a = rng() * tau,
        k = rng(),
        r = kind === "dust" ? 1.3 : kind === "rock" ? 6.7 : 12.3;
      let v = new V(sin(a) * k, (rng() - 0.18) * 1.1, cos(a) * k).multiplyScalar(r * size);
      let len = kind === "dust" ? 0.7 + rng() * 0.5 : 0.31 + rng() * 0.64;
      pieces.push({ loc: loc.clone(), v, t: start, life: len, kind, w: (0.51 + rng()) * size, a });
    }
    if (pieces.length > 490) pieces.splice(0, pieces.length - 490);
  }
  function event(g, k) {
    const { point: pt, type, number } = k,
      t = g.time;
    wake.event(g, k);
    if (!pt) return;
    gust.event(g, k);
    if (type === "gust") {
      waves.push({ p: pt, t, r: number, type: "gust" });
      for (const unit of g.swarm?.units ?? [g.e])
        if (unit.hp && unit.stun) spawn(unit.nape, t, 13, "dust", 1.39);
    }
    if (type === "crest" || type === "skill") {
      spawn(pt, t, 12, "spark", 0.68);
      spawn(pt, t, 12, "dust", 0.88);
    }
    if (type === "ice" && k.data) {
      // A cage emerges in a ring around the target. Throw chips and
      // dust from the base of each growing strand instead of obscuring
      // the player with every particle at the centre of the ring.
      forge.event(k, t, (root, delay) => {
        position.copy(root).setY(0.11).applyAxisAngle(UP, k.data.yaw).add(pt);
        const at = t + 0.25 * delay;
        spawn(position, at, 2, "rock", 1.21);
        spawn(position, at, 1, "dust", 2.4);
      });
    }
    if (type === "splinter" || type === "bellDrop") {
      spawn(pt, t, number === 1 ? 8 : 27, "dust", number === 1 ? 0.6 : 1.14);
      if (type === "bellDrop") spawn(pt, t, 9, "spark", 0.62);
    }
    if (type === "breach") {
      spawn(pt, t, 18, "rock", 1.79);
      spawn(pt, t, 25, "dust", 1.63);
      waves.push({ p: pt, t, r: 6, type });
    } else if (type === "resonate") {
      waves.push({ p: pt, t, r: number, type: "ice" });
      for (const e of g.swarm.units) if (e.normal && e.hp && e.stun) spawn(e.nape, t, 9, "spark", 1.27);
    }
    if (type === "shatter" || type === "return") {
      spawn(pt, t, 38, "spark", 2.07);
      spawn(pt, t, 24, "dust", 2.45);
    }
    if (type === "ward") waves.push({ p: pt, t, r: 8, type: "ice" });
    if (type === "deflect" || type === "disarm") {
      spawn(pt, t, type === "deflect" ? 9 : 28, "spark", 1.13);
    }
    if (type === "counter" || type === "rescueCut") {
      glint.position.copy(pt);
      decay = 0.61;
      spawn(pt, t, 42, "spark", 0.86);
      if (k.id === "stone") {
        // Split to either side of the scout. Keep the first frame clear of
        // the torso even during hit stop, when all debris is stationary.
        const side = new V(Math.cos(g.p.yaw), 0, Math.sin(g.p.yaw));
        const forward = new V(-side.z, 0, side.x);
        for (let i = 0; i < 39; i++) {
          const a = (tau * (i + 0.5)) / 39 + (rng() - 0.5) * 0.24;
          const off = side.clone().multiplyScalar(cos(a)).addScaledVector(UP, sin(a));
          const loc = pt
            .clone()
            .addScaledVector(off, 0.74 + 0.88 * rng())
            .addScaledVector(forward, -0.43);
          const v = off.multiplyScalar(7 + 7 * rng()).addScaledVector(forward, 2 - 7 * rng());
          pieces.push({ loc, v, t, life: 0.58 + rng() * 0.54, kind: "rock", w: 0.28 + rng() ** 2 * 1.15, a });
        }
      }
      waves.push({ p: pt, t, r: 2.6, type: "cut" });
    }
    if (type === "shift") {
      glint.position.copy(pt);
      glint.position.y += 4;
      decay = 1.32;
      spawn(pt, t, 86, "spark", 3.72);
      spawn(pt, t, 47, "dust", 3.21);
      spawn(pt, t, 34, "rock", 2.17);
      waves.push({ p: pt, t, r: 26, type: "shift" });
    }
    if (k.data?.cut) {
      contact.event(g, k);
      glint.position.copy(pt).addScaledVector(k.data.cut.outward, 0.71);
      decay = type === "break" ? 0.94 : 0.59;
      return;
    }
    if (k.data?.impact) {
      const { impact } = k.data;
      const size = strikeSpray(pieces, rng, t, pt, impact);
      glint.position.copy(pt);
      glint.color.setHex(impact.blocked ? 0x98ddff : 0xffa232);
      decay = impact.blocked ? 0.27 : impact.heavy ? 0.91 : 0.54;
      waves.push({
        p: pt,
        t,
        r: size * (impact.blocked ? 3.32 : 5.26),
        type: impact.blocked ? "guard" : "blow",
      });
      return;
    }
    if (type === "break" || type === "hit" || type === "block" || type === "hurt") {
      let big = g.you ? 2.19 : 1;
      spawn(pt, t, 70, "spark", big);
      spawn(pt, t, 19, "dust", big);
      spawn(pt, t, 12, "rock", big * 0.63);
      glint.position.copy(pt);
      decay = 1;
      waves.push({ p: pt, t, r: big * 4.15, type: "cut" });
    }
    if (type === "pulse" || type === "steam" || type === "ice" || type === "rock") {
      if (type !== "steam" && !(type === "ice" && k.data)) {
        spawn(pt, t, 43, "rock", 1.77);
        spawn(pt, t, 29, "dust", 3.32);
      }
      waves.push({ p: pt, t, r: number, type });
    }
    if (bootContact(pieces, boot, g, k)) return;
    if (type === "scoop") spawn(pt, t, 7, "dust", 1.27);
    if (type === "land" || type === "dash" || type === "jump" || type === "spring" || type === "slide")
      spawn(pt, t, 11, "dust", g.you ? 2.38 : 0.49);
    if (type === "spawn" && g.you) spawn(pt, t, 26, "dust", 3);
  }
  function clear() {
    rng = random(951923);
    boot = random(47957);
    partner?.clear();
    forge.clear();
    gust.clear();
    contact.clear();
    lines.clear();
    playerBlow(null);
    rivalBlow(null);
    spin(null);
    scene.visible = false;
    for (let i = 0; i < 2; i++) {
      slash[i](null);
    }
    waves = [];
    pieces = [];
    wake.reset();
    lastPuff = -1;
    last = 0;
    decay = 0;
    glint.color.setHex(0xffa232);
    glint.intensity = 0;
  }
  function draw(g, cam, hero, closeUp = false, reduced = false) {
    scene.visible = true;
    eye.copy(cam.position);
    let { time: t, p, e, you } = g,
      dt = max(0, t - last);
    last = t;
    decay *= Math.exp(-dt * 16);
    glint.intensity = decay * (you ? 176 : 54);
    let n = 0;
    for (let a of rings) a.visible = false;
    lightning(g, sparks);
    forge.draw(t, sparks);
    gust.draw(t);
    contact.draw(g, cam, reduced);
    if (g.levi || g.escape) (partner ??= companion(scene, partnerRig())).draw(g, cam, reduced, sparks);
    wake.draw(g, cam, hero, reduced, sparks);
    if (you || g.down) lines.clear();
    else lines.draw(p, e, hero, eye, t, sparks, reduced);
    if (you) {
      traceBlow(playerBlow, you, t, reduced);
      traceBlow(rivalBlow, e, t, reduced);
    }
    const kicker =
      g.swarm?.captain?.id === "female"
        ? g.swarm.captain
        : e?.id === "female"
          ? e
          : you?.id === "female"
            ? you
            : null;
    if (kicker?.smash) {
      let leg = kicker.model.sides[1];
      spin(
        leg.foot.getWorldPosition(position),
        leg.shin.getWorldPosition(other),
        t,
        0.61 * sin(pi * kicker.smash),
      );
    } else spin(null);
    if (!you) {
      if (p.skate && !g.down && p.slide > 0.22 && t - lastPuff >= 0.033) {
        lastPuff = t;
        hero.sides[0].foot.getWorldPosition(position);
        hero.sides[1].foot.getWorldPosition(other);
        if (other.y < position.y) position.copy(other);
        position.y = p.pos.y;
        scuff(pieces, boot, g, position, (p.slide * Math.hypot(p.vel.x, p.vel.z)) / 29, true);
      }
      const { cork, action: a } = p.flightState;
      const spinPhase = cork
        ? cork.age / cork.duration
        : a?.exit?.cork || a?.exit?.sweep || (a?.form && a.exit?.roll)
          ? turnPhase(a)
          : 0;
      // A cold, narrow wake from the tips. Reserve the wide gold trail
      // and sparks for a real cut, even if it interrupts the roll.
      const arc =
        a?.drive && !a.cancel
          ? smooth((a.age - a.drive.burst) / 0.082) * smooth((a.duration - a.age - 0.049) / 0.09)
          : 0;
      const airTrail = reduced
        ? 0
        : max(
            arc * (a?.drive?.name === "spiral" ? 0.48 : 0.26),
            (a?.form ? 0.46 : 0.24) *
              smooth((spinPhase - 0.07) / 0.29) *
              (1 - smooth((spinPhase - 0.61) / 0.27)),
          );
      for (let i = 0; i < 2; i++) {
        const side = hero.sides[i];
        const move = a?.move;
        const spin = move === "vault" || move === "cyclone";
        const spinHeat = spin ? sin(pi * sat(a.age / a.duration)) ** 0.73 : 0;
        const time = a ? strokeTime(a) : 0;
        const throughHit =
          a && move !== "vault" ? smooth((time + 0.137) / 0.125) * (1 - smooth((time - 0.009) / 0.155)) : 0;
        const lead = a?.dir * (a?.double && a.age > a.duration * 0.5 ? -1 : 1);
        const secondary =
          a?.locked && move === "strike"
            ? 0.62 * smooth((time + 0.055) / 0.12) * (1 - smooth((time - 0.069) / 0.145))
            : 0;
        const heat = max(
          spinHeat * 0.69,
          lead === side.s || a?.paired ? throughHit : max(throughHit * 0.31, secondary),
        );
        if (heat) {
          const pt = side.tip.getWorldPosition(position);
          const frost = move !== "crosscut";
          sparks.add(pt, 0.31, frost ? 0.26 : 1.94, 1.1, frost ? 1.77 : 0.46, heat);
        }
        slash[i](
          side.tip.getWorldPosition(position),
          side.blade.getWorldPosition(other),
          t,
          max(
            airTrail,
            heat * (reduced ? 0.48 : 1) * (move === "vault" ? 0.47 : move === "cyclone" ? 0.76 : 0.91),
          ),
          airTrail > heat ? 0xb7e4fa : move === "vault" ? 0x83dfff : move === "cyclone" ? 0x76f2d9 : 0xffe3a7,
        );
      }
      if (
        !closeUp &&
        !g.swarm?.shift &&
        e?.hp &&
        p.dist < (p.aim?.over ? targetRange : 36) &&
        !p.pass &&
        !(t - e.cuts?.at(-1)?.time < 0.38)
      ) {
        const focus = p.zone ? p.zonePoint : e.nape;
        if (p.ready) {
          sparks.add(focus, e.h * 0.118, 0.21, 1.34, 2.01, 0.55 + 0.11 * sin(t * 9));
          sparks.add(focus, e.h * 0.04, 0.91, 2.6, 3, 1.25);
        } else {
          sparks.add(focus, e.h * 0.136, 1.74, 0.37, 0.018, 0.56 + 0.12 * sin(t * 9));
          sparks.add(focus, e.h * 0.046, 3, 1.03, 0.11, 1.25);
        }
      }
    } else {
      for (let i = 0; i < 2; i++) {
        slash[i](null);
      }
    }
    for (const ent of g.swarm?.units || (you ? [e, you] : e ? [e] : [])) {
      let { id, wind } = ent;
      if (!closeUp && ent.hp > 0 && wind > 0.01 && !ent.resolved) {
        let ring = rings[n++],
          center = id === "war" ? footprintOf(ent) : id === "beast" ? ent.target : ent.pos;
        let r = attackRadius(ent);
        ring.visible = true;
        ring.position.copy(center);
        ring.position.y = (you || g.forest ? 0 : g.district.surface(center.x, center.z)) + 0.061;
        ring.rotation.set(-pi * 0.5, 0, 0);
        ring.scale.setScalar(r * (0.72 + 0.28 * wind));
        ring.material.color.setHex(ent === you ? 0x61cdef : 0xff4422);
        ring.material.opacity = 0.17 + 0.39 * wind;
        if (id === "beast") stone.place(pickupStone(ent.model, rock, wind, ent.pose.stoneSource));
        else {
          if (id === "war") sparks.add(ent.handL, ent.h * 0.34, 0.49, 1.19, 2.11, wind * 1.56);
          else sparks.add(ent.palm, ent.h * 0.31, 2.84, 0.75, 0.19, wind * 0.64);
        }
      }
    }
    for (let s of g.stones) {
      stoneFlight(s.launch, rock, s.age);
      rock.position.copy(s.pos);
      stone.place(rock);
    }
    for (let i = waves.length - 1; i >= 0; i--) {
      const { p, t: start, type, r } = waves[i],
        age = t - start;
      const strike = type === "blow" || type === "guard";
      let u = sat(age / (strike ? 0.166 : type === "cut" ? 0.27 : type === "ice" ? 1.25 : 0.88));
      if (u >= 1) {
        waves.splice(i, 1);
        continue;
      }
      if (type === "steam") vaporRing(p, r, u, smoke, reduced);
      let ring = rings[n++];
      if (!ring) continue;
      ring.visible = true;
      ring.position.copy(p);
      ring.position.y += 0.15;
      if (type === "cut" || strike) ring.quaternion.copy(cam.quaternion);
      else ring.rotation.set(-pi / 2, 0, 0);
      ring.material.color.setHex(
        type === "guard"
          ? 0x9deaff
          : type === "blow"
            ? 0xffefcf
            : type === "steam"
              ? 0xfff3db
              : type === "ice"
                ? 0x95e3ff
                : type === "gust"
                  ? 0x86f2dc
                  : 0xffb25a,
      );
      ring.scale.setScalar(r * (1 - (1 - u) ** 2));
      ring.material.opacity = (strike ? 0.38 : 0.74) * (1 - u) ** 2;
    }
    // Keep a clear cone between the lens and the body. Smoke crossing it
    // fades, but the part peeling away from either side is still visible.
    const sight = velocity.subVectors(p.pos, eye).addScaledVector(UP, 0.91);
    const span = sight.length();
    sight.normalize();
    for (let i = pieces.length - 1; i >= 0; i--) {
      let b = pieces[i],
        age = t - b.t,
        u = age / b.life;
      if (age < 0) continue;
      if (u >= 1) {
        pieces.splice(i, 1);
        continue;
      }
      position.copy(b.loc).addScaledVector(b.v, age * (1 - u * 0.32));
      let k = b.w * (1 - u);
      if (b.kind === "scuff") {
        const radius = (0.51 + u * 1.66) * b.w;
        const alpha = (reduced ? 0.19 : 0.37) * (1 - u) ** 1.91;
        smoke.add(position, radius, b.tint[0], b.tint[1], b.tint[2], alpha);
      } else if (b.kind === "dust") {
        position.y += age * 1.51;
        const gray = b.w < 0.65 ? 0.84 : 0.56;
        const delta = other.subVectors(position, eye);
        const ahead = delta.dot(sight);
        const off = delta.addScaledVector(sight, -ahead).length();
        const clear = smooth((off - 0.23) / (0.61 + b.w * 0.31));
        const behind = smooth((ahead - span + 0.31) / (closeUp ? 1.67 : 1.03));
        const cover = you ? 1 : smooth((ahead - 0.31) / 1.54) * (0.08 + 0.92 * max(clear, behind));
        const radius = (1.2 + u * 4.5) * b.w;
        smoke.add(position, radius, gray, gray, gray + 0.021, cover * 0.49 * (1 - u) ** 1.61);
      } else {
        position.y -= 13.8 * age * age;
        if (position.y < 0) continue;
        if (b.kind === "spark") {
          if (b.cold) sparks.add(position, 0.34 * k, 0.49, 1.41, 2.6, 0.85);
          else sparks.add(position, 0.28 * k, 3, 0.83, 0.17, 0.97);
          glitter.add(position, 0.029 * k, 0.161 * k, 0.026 * k, b.a + u * 2, b.a - u * 6, u * 5);
        } else {
          if (!you) k *= smooth((position.distanceTo(eye) - 0.38) / 1.21);
          rubble.add(
            position,
            (0.24 + 0.08 * sin(b.a * 7)) * k,
            (0.29 + 0.09 * cos(b.a * 3)) * k,
            0.2 * k,
            b.a * 3 + u * 7,
            b.a + u * 2,
            u * 3 + b.a,
          );
        }
      }
    }
    for (let batch of [sparks, smoke, glitter, stone, rubble]) batch.finish();
  }
  return { draw, event, clear, impacts };
}
