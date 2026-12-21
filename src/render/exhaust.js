// All exhaust follows the two outlets in world space. A packet keeps
// its old heading after a turn and drifts up as it loses pressure.
import * as T from "three";
import { V, lerp, sat, smooth, tau } from "../shared.mjs";
import { through } from "./spline.js";

const length = 0.448,
  steps = 48,
  jetSteps = 18,
  segments = 72;
const up = new V(0, 1, 0);
const { sin, cos, min, max } = Math;

function plume(scene) {
  // Belt jets, two curved trails and two compression fronts share a
  // single dynamic buffer. Each pair stores signed distance from the
  // centreline and a phase in the emitted gas.
  const vertices = 4 * (steps + jetSteps + segments + 1);
  const geo = new T.BufferGeometry();
  const points = new T.BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(T.DynamicDrawUsage);
  const ink = new T.BufferAttribute(new Float32Array(vertices * 4), 4).setUsage(T.DynamicDrawUsage);
  const index = new T.BufferAttribute(new Uint16Array(vertices * 3), 1).setUsage(T.DynamicDrawUsage);
  geo.setIndex(index);
  geo.setAttribute("position", points);
  geo.setAttribute("ink", ink);
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `attribute vec4 ink; varying vec4 vapor;
    void main(){vapor=ink;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec4 vapor;
    void main(){
      float a=vapor.x, p=vapor.y, pulse=vapor.w;
      float bend=.14*sin(p*1.9)+.13*sin(p*3.15+.1);
      float y=a+bend*(.7+pulse);
      float soft=1.-smoothstep(.03,1.,abs(y));
      float fold=1.-smoothstep(.03,.28,abs(y+.15+.17*sin(p*2.4)));
      float mist=.81+.19*cos(p)+.13*sin(p*5.6+y*4.)+.09*cos(p*13.2+y*7.);
      float rim=1.-smoothstep(.035,.108,abs(y-.56-.19*sin(2.7*p)));
      float alpha=(soft*(.58+.31*pulse)+.47*fold+.34*rim)*mist;
      alpha*=1.-smoothstep(.68,1.,abs(a));
      gl_FragColor=vec4(mix(vec3(.72,.84,1.),vec3(1.),fold+.26*pulse),clamp(alpha*vapor.z,0.,.89));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.visible = false;
  scene.add(mesh);
  let n = 0,
    used = 0;
  return {
    add(v, side, width, phase, alpha, ring, first) {
      if (!first) {
        const i = index.array;
        i[used++] = n - 2;
        i[used++] = n - 1;
        i[used++] = n;
        i[used++] = n;
        i[used++] = n - 1;
        i[used++] = n + 1;
      }
      for (let j = -1; j <= 1; j += 2) {
        const w = j * width;
        points.setXYZ(n, v.x + side.x * w, v.y + side.y * w, v.z + side.z * w);
        ink.setXYZW(n, j, phase, alpha, ring);
        n++;
      }
    },
    draw() {
      mesh.visible = n > 0;
      if (n) {
        points.needsUpdate = ink.needsUpdate = geo.index.needsUpdate = true;
        geo.setDrawRange(0, used);
        used = n = 0;
      }
    },
  };
}

export function exhaust(scene) {
  const pen = plume(scene),
    track = [],
    pool = [],
    fronts = [];
  const pt = new V(),
    v = new V(),
    side = new V(),
    radial = new V(),
    view = new V(),
    edge = new V();
  const sight = new V(),
    offset = new V();
  // A line of vapor between the lens and the belt can erase both knees.
  // Feather only packets in that cone. Gas clear of the actor stays dense.
  function visibility(eye, pos) {
    const distance = sight.lengthSq();
    const along = offset.subVectors(pos, eye).dot(sight) / Math.max(0.001, distance);
    if (along > 1.14 || along < 0) return 1;
    const r = offset.addScaledVector(sight, -along).length();
    return 0.12 + 0.88 * smooth((r - 0.19) / 0.71);
  }
  let pending = 0,
    last = -1,
    live = -1;
  function event(g, { type, data }) {
    if (g.you) return;
    // The last paid charge still fires if the tank just ran dry.
    if (type === "propel") pending = 0.81;
    if (type === "slash" && data?.launch && !data.drive) pending = 1.29;
    if (!g.p.gas) return;
    if (type === "sling" || type === "dash") pending = type === "sling" ? 1.23 : 1.1;
    if ((type === "jet" || type === "grapple" || type === "roof") && g.time - last > 0.4)
      pending = max(pending, 0.83);
  }
  function reset() {
    pool.push(...track);
    track.length = fronts.length = 0;
    pending = 0;
    last = live = -1;
    pen.draw();
  }
  function record(hero, p, t, amount, burst) {
    if (
      track.length &&
      (t < track[0].t || t > track[0].t + 0.15 || p.pos.distanceToSquared(track[0].pos) > 100)
    )
      reset();
    if (track.length && t < track[0].t + 0.0038) return;
    const k = pool.pop() || { pos: new V(), left: new V(), right: new V(), vel: new V(), belt: new V() };
    k.pos.copy(p.pos);
    k.vel.copy(p.vel);
    k.w = amount;
    k.burst = burst;
    k.t = t;
    hero.sides[0].vent.getWorldPosition(k.left);
    hero.sides[1].vent.getWorldPosition(k.right);
    k.belt.subVectors(k.right, k.left).normalize();
    track.unshift(k);
    if (amount > 0) live = t;
    while (track.length > 2 && track.at(-2).t < t - length) pool.push(track.pop());
    if (pending) {
      const forward = p.vel.clone();
      if (forward.lengthSq() < 1) forward.set(sin(p.yaw), 0, -cos(p.yaw));
      forward.normalize();
      const x = forward
        .clone()
        .cross(Math.abs(forward.y) > 0.95 ? side.set(0, 0, 1) : up)
        .normalize();
      fronts.push({
        center: k.left.clone().lerp(k.right, 0.5).addScaledVector(forward, -0.14),
        x,
        y: x.clone().cross(forward),
        forward,
        t,
        scale: pending,
        strike: !!p.pass?.drive,
      });
      if (fronts.length > 2) fronts.shift();
      pending = 0;
      last = t;
    }
  }
  // The two jets diverge along the actual reel axis. This very short
  // high-pressure core stays attached to the vent even at low frame
  // rates. The expelled vapor below keeps its own heading in the world.
  function nozzle(k, s, key, eye, power, t) {
    v.copy(k.vel)
      .normalize()
      .multiplyScalar(-1)
      .addScaledVector(k.belt, s * 0.46);
    v.y -= 0.22;
    v.normalize();
    view.subVectors(eye, k[key]);
    edge.crossVectors(v, view).normalize();
    for (let i = 0; i < jetSteps; i++) {
      const u = i / (jetSteps - 1);
      const phase = 10 * u - t * 51 + s * 1.76;
      pt.copy(k[key]).addScaledVector(v, u * (0.24 + 1.54 * power));
      pt.addScaledVector(edge, 0.045 * u * Math.sin(phase * 1.14));
      const width = 0.043 + 0.22 * u * (1 + 0.21 * Math.cos(phase));
      const clear = smooth((pt.distanceTo(eye) - 0.67) / 1.6) * visibility(eye, pt);
      pen.add(pt, edge, width, phase, power * clear * (1 - smooth((u - 0.35) / 0.65)), 1, !i);
    }
  }
  function draw(g, cam, hero, reduced, sparks) {
    const { p, time: t } = g;
    if (!hero || g.you || g.down || g.swarm?.shift || g.swarm?.failure) return reset();
    const speed = p.vel.length();
    const a = p.flightState?.action;
    let valve = a?.drive
      ? smooth((a.age - a.drive.burst + 0.025) / 0.045) *
        (1 - smooth((a.age - a.drive.burst - 0.087) / 0.195))
      : 1;
    // Let the first part of the charge lift the harness, then give
    // the main plume to the instant the tucked legs open down the line.
    if (a?.drive?.overhead) {
      const lift = smooth((a.age - 0.03) / 0.09) * (1 - smooth((a.age - 0.19) / 0.22));
      valve = max(valve, lift * 0.68);
    }
    const burst =
      a?.launch && a.cancel == null && (p.pass || a.exit)
        ? valve * (1 - smooth((a.age - a.duration + 0.046) / 0.213)) * (reduced ? 0.47 : 1)
        : 0;
    const drive = p.gas && p.air && (p.cable || p.jet || p.boost) ? 1 : 0;
    const power = max(
      burst,
      drive * (a?.drive && p.pass ? 0.19 : p.jet || p.dash ? 1 : 0.29 + 0.71 * sat(speed / 25)),
    );
    record(hero, p, t, power, burst);
    const eye = cam.position;
    sight.subVectors(p.pos, eye);
    sight.y += 0.94;
    if (t - live <= length && track.length > 1) {
      for (let s = -1; s <= 1; s += 2) {
        const key = s < 0 ? "left" : "right";
        if (power) sparks.add(track[0][key], 0.19 + 0.17 * burst, 0.53, 0.84, 1.27, power * 0.74);
        if (burst) nozzle(track[0], s, key, eye, burst, t);
        let j = 0;
        for (let i = 0; i < steps; i++) {
          const u = i / (steps - 1);
          const at = t - u * length;
          while (j < track.length - 2 && track[j + 1].t > at) j++;
          const a = track[j],
            b = track[j + 1],
            r = sat((a.t - at) / (a.t - b.t));
          const w = lerp(a.w, b.w, r);
          const jet = lerp(a.burst, b.burst, r);
          through(pt, track, j, key, r);
          const age = min(t - track.at(-1).t, u * length);
          const phase = (t - age) * 19 + s * 2.8;
          v.lerpVectors(a.vel, b.vel, r);
          // Keep a soft puff visible even under vertical lift.
          if (v.lengthSq() < 1) v.copy(up);
          v.normalize();
          view.subVectors(eye, pt);
          side.crossVectors(v, view).normalize();
          const curl = u * (0.105 * sin(phase * 1.73) + 0.071 * cos(phase * 3.38));
          pt.addScaledVector(v, -age * (1.52 + w * 2.1)).addScaledVector(side, curl);
          if (jet) {
            radial.lerpVectors(a.belt, b.belt, r);
            pt.addScaledVector(radial, s * jet * (1 - Math.exp(-9 * age)) * 1.13);
            pt.y -= 1.7 * jet * age;
          }
          pt.y += age * age * 2.45 + u * 0.075 * sin(phase * 2.1);
          const clear = smooth((view.length() - 0.84) / 2.38);
          const alpha =
            w *
            (reduced ? 0.35 : g.trial ? 0.47 : 0.66) *
            clear *
            (1 - u) ** 1.39 *
            visibility(eye, pt) *
            (0.54 + 0.46 * smooth(u / 0.2));
          const width = 0.043 + (0.32 + 0.18 * w + 0.89 * jet) * u * (1 + 0.21 * sin(phase));
          pen.add(pt, side, width, phase, alpha * (1 + 0.53 * jet), jet, !i);
        }
      }
    }
    for (let j = fronts.length - 1; j >= 0; j--) {
      const k = fronts[j],
        u = (t - k.t) / (k.strike ? 0.23 : 0.365);
      if (u >= 1 || u < 0) {
        fronts.splice(j, 1);
        continue;
      }
      if (reduced) continue;
      const radius = (0.21 + u * (3.36 - 1.2 * u)) * k.scale;
      const fade = smooth((u + 0.04) / 0.15) * (1 - smooth((u - 0.17) / 0.8)) * (k.strike ? 0.54 : 1);
      for (let i = 0; i <= segments; i++) {
        const a = (tau * i) / segments;
        const p0 = 5 * a + k.t * 6.71;
        const curl = 0.16 * sin(p0 + 2 * u) + 0.124 * sin(11 * a - u * 4) + 0.078 * cos(17 * a + u * 5);
        radial.copy(k.x).multiplyScalar(cos(a)).addScaledVector(k.y, sin(a));
        pt.copy(k.center)
          .addScaledVector(radial, radius * (1 + 0.32 * curl))
          .addScaledVector(k.forward, u * (-1.3 + 2.24 * curl));
        edge.copy(radial).addScaledVector(k.forward, curl - 0.31);
        const clear = smooth((eye.distanceTo(pt) - 0.63) / 2.43);
        const width = 0.074 + u * (0.26 + 0.72 * curl);
        pen.add(pt, edge, width, p0 + u, fade * clear * visibility(eye, pt) * (0.57 + 1.23 * curl), 1, !i);
      }
    }
    pen.draw();
  }
  return { event, reset, draw };
}
