import { strokeTime } from "../game/flight.mjs";
import { bolt } from "./bolt.js";
import { manifestations } from "./hardening.js";
import { fieldstone } from "../world/roost.js";
import { stonePose, stoneFrame, stoneFlight } from "../animation/boulder.mjs";
import { footprintOf } from "../game/forge.mjs";
import * as T from "three";
import { V, pi, tau, clamp, smooth, sat, lerp, random } from "../shared.mjs";
import { attackRadius } from "../game/rival.mjs";
const { abs, min, max, pow, cos, sin } = Math;
const UP = new V(0, 1, 0),
  eye = new V(),
  right = new V(),
  zero = new V(),
  dir = new V();
const rng = random(951923);

function ribbon(scene, count, color, fade, add = true, edge = false) {
  const geo = new T.BufferGeometry();
  const pts = new T.BufferAttribute(new Float32Array(count * 6), 3);
  let uv = [],
    indices = [];
  for (let i = 0; i < count; i++) {
    uv.push(i / (count - 1), -1, i / (count - 1), 1);
    let s = 2 * i;
    if (i) indices.push(s - 2, s - 1, s, s - 1, s, s + 1);
  }
  geo.setIndex(indices);
  geo.setAttribute("position", pts);
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  const uniforms = { rgb: { value: new T.Color(color) }, power: { value: 1 }, trailing: { value: fade } };
  let mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: add ? T.AdditiveBlending : T.NormalBlending,
    uniforms,
    vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    defines: edge ? { BLADE_TRAIL: 1 } : {},
    fragmentShader: `varying vec2 v;uniform vec3 rgb;uniform float power,trailing;
 void main(){
  #ifdef BLADE_TRAIL
  float rim=1.-smoothstep(.02,.17,abs(v.y-.51));
  float k=.67*rim+.45*(1.-smoothstep(.05,1.,abs(v.y)));
  #else
  float k=1.-smoothstep(.28,1.,abs(v.y));
  #endif
  float a=k*power*mix(1.,pow(max(0.,1.-v.x),1.65),trailing);
  gl_FragColor=vec4(rgb,a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return {
    mesh,
    pts,
    draw(a) {
      uniforms.power.value = a;
      mesh.visible = a > 0.002;
      pts.needsUpdate = true;
    },
  };
}
function line(scene) {
  const n = 15;
  let base = ribbon(scene, n, 0x161a20, 0, false),
    shine = ribbon(scene, n, 0xf4fbff, 0);
  return (a, b, q, t) => {
    if (!b) {
      base.draw(0);
      shine.draw(0);
      return;
    }
    let height = a.distanceTo(b);
    dir.copy(b).sub(a).normalize();
    right.copy(dir).cross(zero.copy(eye).sub(a)).normalize();
    for (let i = 0; i < n; i++) {
      let u = (i / (n - 1)) * q;
      let pos = zero.lerpVectors(a, b, u);
      pos.y -= sin(pi * u) * (0.023 * height * (1 - q) + 0.018 + 0.021 * sin(56 * t + u * 11));
      const w = clamp(pos.distanceTo(eye) * 0.00257, 0.016, 0.076);
      for (let j = 0; j < 2; j++) {
        let s = j ? 1 : -1,
          r = w * s;
        base.pts.setXYZ(2 * i + j, pos.x + right.x * r, pos.y + right.y * r, pos.z + right.z * r);
        r = w * (0.44 + s * 0.45);
        shine.pts.setXYZ(2 * i + j, pos.x + right.x * r, pos.y + right.y * r, pos.z + right.z * r);
      }
    }
    base.draw(1);
    shine.draw(0.48);
  };
}
// The two marks follow the moving neck, so a second pass crosses the
// first even when a staggering target takes a step in between.
function strokeMarks(scene) {
  const n = 28;
  const strokes = [1, -1].map((sign) => ({
    sign,
    light: ribbon(scene, n, 0xffedaf, 0),
    glow: ribbon(scene, n, 0xff9c49, 0),
  }));
  const gusts = [0, 1, 2].map(() => ribbon(scene, 56, 0x7deadd, 0.6));
  let vortex = null;
  return {
    clear() {
      vortex = null;
      for (const s of strokes) s.target = null;
    },
    event(g, k) {
      if (k.type === "arc") {
        const s = strokes[k.number === 1 ? 0 : 1];
        s.start = g.time;
        s.target = g.e;
      }
      if (k.type === "gust") vortex = { t: g.time, target: g.e, center: k.point, dir: g.p.dir };
    },
    draw(t) {
      for (const s of strokes) {
        const e = s.target,
          age = t - s.start;
        if (!e || age > 0.81) {
          s.light.draw(0);
          s.glow.draw(0);
          s.target = null;
          continue;
        }
        const k = 1 - smooth(age / 0.81),
          c = e.nape;
        const x = cos(e.yaw),
          z = -sin(e.yaw);
        for (let i = 0; i < n; i++) {
          const u = i / (n - 1),
            h = (u * 2 - 1) * min(1.18 + age * 2, 1.94);
          const w = sin(u * pi) * (0.086 + 0.046 * k);
          const px = c.x - x * s.sign * h + z * 0.35,
            pz = c.z - z * s.sign * h - x * 0.35;
          const py = c.y - h * 0.86;
          for (let j = 0; j < 2; j++) {
            const off = (j ? 1 : -1) * w;
            s.light.pts.setXYZ(2 * i + j, px, py + off, pz);
            s.glow.pts.setXYZ(2 * i + j, px, py + off * 3.6, pz);
          }
        }
        s.glow.draw(0.36 * k);
        s.light.draw(1.3 * k);
      }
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
// A short track through the measured positions, with continuous tangents
// even when a render frame covers several simulation ticks.
function through(out, hist, i, field, t) {
  const a = hist[max(i - 1, 0)],
    b = hist[i],
    c = hist[i + 1],
    d = hist[min(hist.length - 1, i + 2)];
  const span = b.t - c.t;
  const s = 1 - t,
    left = (t * s * s * span) / max(0.001, a.t - c.t),
    right = (s * t * t * span) / max(0.001, b.t - d.t);
  return out
    .lerpVectors(b[field], c[field], t * t * (3 - 2 * t))
    .addScaledVector(c[field], left)
    .addScaledVector(a[field], -left)
    .addScaledVector(d[field], -right)
    .addScaledVector(b[field], right);
}
function trail(scene, isSlash, blade = false) {
  const n = blade ? 36 : 24,
    len = blade ? 0.122 : isSlash ? 0.143 : 0.354;
  const strip = ribbon(scene, n, isSlash ? 0xffe3a7 : 0xeff4ff, 1, true, blade);
  const hist = [];
  return (pt, other, t, weight, tint) => {
    if (isSlash) strip.mesh.material.uniforms.rgb.value.setHex(tint || 0xffe3a7);
    if (!pt) {
      hist.length = 0;
      strip.draw(0);
      return;
    }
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
      if (isSlash) {
        if (blade) through(right, hist, j, "other", k);
        else right.lerpVectors(h.other, r.other, k);
        right.sub(pos).multiplyScalar((blade ? 0.46 : 0.65) * w);
        strip.pts.setXYZ(2 * i, pos.x + right.x, pos.y + right.y, pos.z + right.z);
        strip.pts.setXYZ(2 * i + 1, pos.x - right.x * 0.22, pos.y - right.y * 0.22, pos.z - right.z * 0.22);
      } else {
        right.subVectors(h.pt, r.pt).cross(dir.copy(eye).sub(pos)).normalize();
        const clear = smooth((pos.distanceTo(eye) - 0.56) / 2.19);
        let width = (0.021 + u * 0.172) * w * clear * (0.9 + 0.133 * sin(u * 42 + t * 21));
        for (let sign of [-1, 1]) {
          strip.pts.setXYZ(
            2 * i + (sign + 1) / 2,
            pos.x + right.x * width * sign,
            pos.y + right.y * width * sign + u * u * 0.43,
            pos.z + right.z * width * sign,
          );
        }
      }
    }
    strip.draw(blade ? 1.02 : isSlash ? 1.45 : 0.29);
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
      m.instanceMatrix.needsUpdate = true;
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
export function effects(host) {
  let scene = new T.Group();
  host.add(scene);
  scene.visible = false;
  const lightning = bolt(scene);
  const streaks = [line(scene), line(scene)],
    vapor = [trail(scene, false), trail(scene, false)],
    slash = [trail(scene, true, true), trail(scene, true, true)];
  const sparks = sprites(scene, 320, true),
    smoke = sprites(scene, 240, false);
  const forge = manifestations(scene),
    rings = Array.from({ length: 22 }, () => halo(scene));
  const spin = trail(scene, true);
  const strokes = strokeMarks(scene);
  let glint = new T.PointLight(0xffa232, 0, 16, 1.3);
  scene.add(glint);
  const glitter = pile(
    scene,
    new T.OctahedronGeometry(),
    new T.MeshBasicMaterial({ color: new T.Color(3.1, 1.39, 0.32) }),
    320,
  );
  const chip = fieldstone(true);
  const rubble = pile(scene, chip.geo, chip.material, 128, true);
  const field = fieldstone();
  const rock = stoneFrame();
  let stone = pile(scene, field.geo, field.material, 5, true);
  let pieces = [],
    waves = [],
    lastJet = -1,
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
  function jetRing(p, t, scale) {
    const origin = p.pos.clone().addScaledVector(UP, 0.92);
    const forward = p.vel.clone();
    if (forward.lengthSq() < 1) forward.set(sin(p.yaw), 0.08, -cos(p.yaw));
    forward.normalize();
    const side = forward
      .clone()
      .cross(Math.abs(forward.y) > 0.91 ? right.set(0, 0, 1) : UP)
      .normalize();
    const up = new V().crossVectors(side, forward);
    for (let i = 0; i < 26; i++) {
      const a = (tau * (i + rng() * 0.48)) / 26;
      const out = side.clone().multiplyScalar(cos(a)).addScaledVector(up, sin(a));
      const loc = origin.clone().addScaledVector(out, 0.31).addScaledVector(forward, -0.24);
      const v = out.multiplyScalar((6 + 2.6 * rng()) * scale).addScaledVector(forward, -1 - rng());
      pieces.push({ loc, v, t, life: 0.23 + rng() * 0.19, w: (0.52 + rng() * 0.4) * scale, kind: "vapor" });
    }
  }
  function event(g, k) {
    const { point: pt, type, number } = k,
      t = g.time;
    if (type === "sling") jetRing(g.p, t, 1.21);
    if (
      !g.you &&
      (type === "dash" || type === "grapple" || type === "roof" || type === "jet") &&
      (type === "dash" || t - lastJet > 0.38)
    ) {
      lastJet = t;
      jetRing(g.p, t, type === "dash" ? 1.09 : 0.77);
    }
    if (!pt) return;
    strokes.event(g, k);
    if (type === "gust") {
      waves.push({ p: pt, t, r: number, type: "gust" });
      for (const unit of g.swarm?.units ?? [g.e])
        if (unit.hp && unit.stun) spawn(unit.nape, t, 13, "dust", 1.39);
    }
    if (type === "crest" || type === "skill") {
      spawn(pt, t, 12, "spark", 0.68);
      spawn(pt, t, 12, "dust", 0.88);
    }
    if (type === "ice" && k.data) forge.event(k, t);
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
    if (type === "counter") {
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
    if (type === "topple" || type === "daze" || type === "wound" || type === "arm") {
      spawn(pt, t, type === "wound" ? 18 : 38, "spark", 1.1);
      spawn(pt, t, 12, "dust", 0.93);
      glint.position.copy(pt);
      decay = 0.76;
      waves.push({ p: pt, t, r: type === "topple" ? 3.51 : 2.16, type: "cut" });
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
      spawn(pt, t, 43, "rock", 1.77);
      spawn(pt, t, 29, "dust", 3.32);
      waves.push({ p: pt, t, r: number, type });
    }
    if (type === "land" || type === "dash" || type === "jump" || type === "spring" || type === "slide")
      spawn(pt, t, 11, "dust", g.you ? 2.38 : 0.49);
    if (type === "spawn" && g.you) spawn(pt, t, 26, "dust", 3);
  }
  function clear() {
    forge.clear();
    strokes.clear();
    spin(null);
    scene.visible = false;
    for (let i = 0; i < 2; i++) {
      vapor[i](null);
      slash[i](null);
    }
    waves = [];
    pieces = [];
    lastJet = lastPuff = -1;
    last = 0;
    decay = 0;
    glint.intensity = 0;
  }
  function draw(g, cam, hero, closeUp = false) {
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
    strokes.draw(t);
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
      const puff = t - lastPuff >= 0.02;
      if (puff) lastPuff = t;
      if (p.skate && puff && p.slide > 0.22) {
        spawn(position.copy(p.pos).addScaledVector(UP, 0.07), t, 2, "dust", 0.31);
      }
      for (let i = 0; i < 2; i++) {
        let side = hero.sides[i],
          b =
            p.cable === "titan"
              ? p.zone
                ? p.zonePoint
                : e.fall
                  ? e.nape
                  : other.lerpVectors(e.collar[i], e.pins[i], smooth((Math.abs(p.angle) - 1.32) / 1.32))
              : p.cable === "roof"
                ? p.roof[i]
                : null;
        const q = smooth((b?.line?.age ?? p.hookTime) / 0.132);
        streaks[i](side.port.getWorldPosition(position), b, q, t);
        if (b && q > 0.94) sparks.add(b, p.cable === "roof" ? 0.5 : 0.41, 2.11, 1.31, 0.6, 0.93);
        let weight =
          sat(p.vel.length() * 0.042) * p.air * (p.cable || p.boost || p.jet ? 1 : p.glide ? 0.44 : 0);
        weight *= p.pass?.move || p.glide ? 0.35 : 0.79;
        vapor[i](side.vent.getWorldPosition(position), null, t, weight);
        if (weight > 0.06) {
          sparks.add(position, 0.36, 0.31, 0.66, 1.61, weight * 1.21);
          if (puff) {
            const v = p.vel.clone().multiplyScalar(-0.11);
            v.x += rng() - 0.5;
            v.y += rng();
            v.z += rng() - 0.5;
            pieces.push({
              loc: position.clone(),
              v,
              t,
              life: 0.38 + rng() * 0.18,
              w: weight * (0.42 + rng() * 0.27),
              kind: "vapor",
            });
          }
        }
        const a = p.flightState?.action;
        const move = a?.move;
        const spin = move === "vault" || move === "cyclone";
        const spinHeat = spin ? sin(pi * sat(a.age / a.duration)) ** 0.73 : 0;
        const time = a ? strokeTime(a) : 0;
        const throughHit =
          a && move !== "vault" ? smooth((time + 0.137) / 0.125) * (1 - smooth((time - 0.009) / 0.155)) : 0;
        const lead = a?.dir * (a?.double && a.age > a.duration * 0.5 ? -1 : 1);
        const heat = max(spinHeat * 0.69, throughHit * (lead === side.s ? 1 : 0.31));
        if (heat && dt > 0) {
          const pt = side.tip.getWorldPosition(position);
          const frost = move !== "crosscut";
          sparks.add(pt, 0.31, frost ? 0.26 : 1.94, 1.1, frost ? 1.77 : 0.46, heat);
        }
        slash[i](
          side.tip.getWorldPosition(position),
          side.blade.getWorldPosition(other),
          t,
          heat * (move === "vault" ? 0.47 : move === "cyclone" ? 0.76 : 0.91),
          move === "vault" ? 0x83dfff : move === "cyclone" ? 0x76f2d9 : 0xffe3a7,
        );
      }
      if (!g.swarm?.shift && e?.hp && p.dist < 36) {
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
        streaks[i](null, null);
        vapor[i](null);
        slash[i](null);
      }
    }
    for (const ent of g.swarm?.units || (you ? [e, you] : e ? [e] : [])) {
      let { id, wind } = ent;
      if (ent.hp > 0 && wind > 0.01 && !ent.resolved) {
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
        if (id === "beast") stone.place(stonePose(ent.model, rock, smooth(wind / 0.16)));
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
      let u = sat(age / (type === "cut" ? 0.27 : type === "ice" ? 1.25 : 0.88));
      if (u >= 1) {
        waves.splice(i, 1);
        continue;
      }
      let ring = rings[n++];
      if (!ring) continue;
      ring.visible = true;
      ring.position.copy(p);
      ring.position.y += 0.15;
      if (type === "cut") ring.quaternion.copy(cam.quaternion);
      else ring.rotation.set(-pi / 2, 0, 0);
      ring.material.color.setHex(type === "ice" ? 0x95e3ff : type === "gust" ? 0x86f2dc : 0xffb25a);
      ring.scale.setScalar(r * (1 - (1 - u) ** 2));
      ring.material.opacity = 0.74 * (1 - u) ** 2;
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
      if (u >= 1) {
        pieces.splice(i, 1);
        continue;
      }
      position.copy(b.loc).addScaledVector(b.v, age * (1 - u * 0.32));
      let k = b.w * (1 - u);
      if (b.kind === "dust" || b.kind === "vapor") {
        const vapor = b.kind === "vapor";
        position.y += age * 1.51;
        const gray = vapor ? 1.17 : b.w < 0.65 ? 0.84 : 0.56;
        const delta = other.subVectors(position, eye);
        const ahead = delta.dot(sight);
        const off = delta.addScaledVector(sight, -ahead).length();
        const clear = smooth((off - 0.23) / (0.61 + b.w * 0.31));
        const behind = smooth((ahead - span + 0.31) / (closeUp ? 1.67 : 1.03));
        const cover = you ? 1 : smooth((ahead - 0.31) / 1.54) * (0.08 + 0.92 * max(clear, behind));
        const radius = (vapor ? 1.08 + u * 3.34 : 1.2 + u * 4.5) * b.w;
        smoke.add(
          position,
          radius,
          gray,
          gray + (vapor ? 0.088 : 0),
          gray + (vapor ? 0.21 : 0.021),
          cover * (vapor ? (g.trial ? 0.32 : 0.63) : 0.49) * (1 - u) ** 1.61,
        );
      } else {
        position.y -= 13.8 * age * age;
        if (position.y < 0) continue;
        if (b.kind === "spark") {
          sparks.add(position, 0.28 * k, 3, 0.83, 0.17, 0.97);
          glitter.add(position, 0.029 * k, 0.161 * k, 0.026 * k, b.a + u * 2, b.a - u * 6, u * 5);
        } else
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
    for (let batch of [sparks, smoke, glitter, stone, rubble]) batch.finish();
  }
  return { draw, event, clear };
}
