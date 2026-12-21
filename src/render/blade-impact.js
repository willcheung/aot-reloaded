// A blade draws a line of light through a moving point. Chips leave the
// surface at contact and travel independently. Keep both in two fixed
// buffers so swarms don't spawn meshes or compile shaders during a hit.
import * as T from "three";
import { collarPosition } from "../characters/collar.mjs";
import { V, clamp, random, smooth, sat } from "../shared.mjs";

const segments = 10;
function streaks(parent, glow) {
  // Two simultaneous impacts. Per impact, reserve three bands per
  // blade plus room for the spark fan and eight two-layer rays.
  const capacity = glow ? 2 * (6 * segments + 58) : 48;
  const geo = new T.BufferGeometry();
  const pos = new T.BufferAttribute(new Float32Array(capacity * 12), 3).setUsage(T.DynamicDrawUsage);
  const color = new T.BufferAttribute(new Float32Array(capacity * 16), 4).setUsage(T.DynamicDrawUsage);
  const indices = [];
  const uv = new T.BufferAttribute(new Float32Array(capacity * 8), 2).setUsage(T.DynamicDrawUsage);
  for (let i = 0; i < capacity; i++) {
    const n = i * 4;
    indices.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
  }
  geo.setAttribute("position", pos);
  geo.setAttribute("ink", color);
  geo.setAttribute("uv", uv);
  geo.setIndex(indices);
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: glow ? T.AdditiveBlending : T.NormalBlending,
    vertexShader: `attribute vec4 ink;
      varying vec4 tint; varying vec2 offset;
      void main(){
        offset=uv; tint=ink;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `varying vec4 tint; varying vec2 offset;
      void main(){
        // MSAA can extrapolate UVs past a triangle at the silhouette.
        vec2 q=min(vec2(1.),abs(offset));
        float beam=${
          glow
            ? "pow(max(0.,1.-q.x),.86)*pow(1.-q.y,2.6)"
            : "1.-smoothstep(.51,1.,dot(q,q)+.24*offset.y*sin(5.*q.x))"
        };
        gl_FragColor=vec4(tint.rgb,tint.a*beam);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = glow ? 5 : 4;
  mesh.visible = false;
  parent.add(mesh);
  const side = new V(),
    eye = new V();
  let n = 0;
  const track = Array.from({ length: segments + 1 }, () => ({ center: new V(), side: new V() }));
  const bend = new V(),
    tangent = new V();
  function band(rgb, alpha, width) {
    for (let i = 0; i < segments; i++) {
      for (let j = i; j <= i + 1; j++) {
        const { center, side } = track[j];
        const u = (2 * j) / segments - 1;
        const w = width * (1 - u * u * 0.83);
        for (let s = -1; s <= 1; s += 2) {
          pos.setXYZ(n, center.x + s * w * side.x, center.y + s * w * side.y, center.z + s * w * side.z);
          uv.setXY(n, u, s);
          color.setXYZW(n, rgb[0], rgb[1], rgb[2], alpha);
          n++;
        }
      }
    }
  }
  return {
    // Sweep toward the edge of the skin and taper off in the wrist's
    // plane. Adjacent quads share the same center, tangent and UV at
    // their join, so a pause never reveals a chain of individual dots.
    sweep(cam, at, along, outward, across, span, width, power, fade, reverse, hard, rake = false) {
      if (fade <= 0.008 || n + segments * 12 > capacity * 4) return;
      bend
        .copy(outward)
        .multiplyScalar(-0.24)
        .addScaledVector(across, reverse ? 0.245 : -0.22);
      for (let i = 0; i <= segments; i++) {
        const t = (2 * i) / segments - 1,
          { center, side } = track[i];
        center
          .copy(at)
          .addScaledVector(along, t * span)
          .addScaledVector(bend, span * t * t);
        tangent.copy(along).addScaledVector(bend, 2 * t);
        side.crossVectors(tangent, eye.subVectors(cam.position, center)).normalize();
        if (i && side.dot(track[i - 1].side) < 0) side.negate();
      }
      const w = width * (0.66 + 0.34 * power) * (reverse ? 0.81 : 1);
      band(hard ? ice : rake ? crimson : fire, fade * 0.82, w * 0.414 * fade);
      band(hard ? steel : rake ? rose : flare, fade * 1.23, w * 0.13);
      band(white, fade * 1.35, w * 0.046);
    },
    line(cam, at, along, length, width, rgb, alpha) {
      if (alpha <= 0.008 || n === capacity * 4) return;
      side.crossVectors(along, eye.subVectors(cam.position, at)).normalize();
      for (const a of [-length, length])
        for (const s of [-width, width]) {
          pos.setXYZ(
            n,
            at.x + a * along.x + s * side.x,
            at.y + a * along.y + s * side.y,
            at.z + a * along.z + s * side.z,
          );
          uv.setXY(n, a < 0 ? -1 : 1, s < 0 ? -1 : 1);
          color.setXYZW(n, ...rgb, alpha);
          n++;
        }
    },
    flush() {
      mesh.visible = !!n;
      if (!n) return;
      geo.setDrawRange(0, n * 1.5);
      pos.needsUpdate = color.needsUpdate = uv.needsUpdate = true;
      n = 0;
    },
  };
}

const ice = [0.14, 0.48, 1.15],
  steel = [1.67, 2.18, 2.95];
const flare = [3.8, 1.56, 0.54],
  fire = [1.8, 0.238, 0.023],
  crimson = [2.4, 0.019, 0.043],
  rose = [4.2, 0.43, 0.25],
  white = [4, 3.85, 2.37];
const fleck = [0.102, 0.003, 0.004],
  shadow = [0.029, 0.002, 0.003],
  shard = [0.43, 0.39, 0.26];

export function bladeImpact(scene) {
  const hot = streaks(scene, true),
    dark = streaks(scene, false);
  const active = [];
  const other = new V(),
    fork = new V(),
    crossing = new V();
  const flareBase = new V(),
    ray = new V(),
    tip = new V();
  const at = new V(),
    edge = new V(),
    normal = new V(),
    across = new V(),
    v = new V();
  function event(g, k) {
    const cut = k.data.cut;
    const { outward, sweep, force, hard } = cut;
    const spark = k.data.power ? ice : fire;
    const seed = random(147 + Math.round(cut.time * 1000) + cut.zone);
    const width = clamp(0.67 + cut.extent * 0.48, 0.86, 1.47);
    const points = [];
    // A low-refresh display can receive a cut and a manual target
    // switch in one batch. The effect belongs to the original joint.
    const source = g.swarm?.units.find((unit) => unit.cuts?.includes(cut)) ?? g.e;
    const bone = source.model.bones[cut.bone];
    across.crossVectors(sweep, outward).normalize();
    for (let i = 0; i < 38; i++) {
      const light = i < 16;
      const speed = (0.49 + seed() * 0.93) * (6.2 + force * 5.3);
      const main = seed() > 0.21 ? 1 : -0.47;
      const travel = seed() - 0.5;
      const velocity = sweep
        .clone()
        .multiplyScalar(main * speed)
        .addScaledVector(outward, (0.24 + seed() * 0.53) * speed)
        .addScaledVector(across, travel * speed * (light ? 2.43 : 1.04));
      const start = k.point
        .clone()
        .addScaledVector(outward, 0.16 * width)
        .addScaledVector(sweep, (seed() - 0.5) * 1.61 * width)
        .addScaledVector(across, travel * 0.19 * width);
      points.push({
        light,
        velocity,
        start,
        ink: light ? (i % 3 ? spark : flare) : hard ? shard : i % 5 ? fleck : shadow,
        length: (light ? 0.11 : 0.06) + seed() ** 2 * (light ? 0.84 : 0.31),
        size: (light ? 0.034 : 0.017) + seed() ** 2 * (light ? 0.083 : 0.076),
        life: (light ? 0.14 : 0.27) + 0.23 * seed(),
      });
    }
    // Scatter the glints along the two cutting edges. A round flash
    // as wide as the neck can hide both wrists during hit-stop.
    const rays = [];
    if (cut.zone === 0)
      for (let j = 0; j < 8; j++) {
        const angle = (j % 2) * Math.PI + (seed() - 0.5) * 1.04 + (j % 4 < 2 ? 0 : 0.21);
        rays.push({
          second: !!cut.second && j % 4 >= 2,
          x: Math.cos(angle),
          y: Math.sin(angle),
          z: 0.16 + 0.51 * seed(),
          length: (j < 2 ? 1.26 : 0.56) + seed() * 0.83,
          delay: 0.013 * seed(),
          size: 0.017 + 0.029 * seed(),
        });
      }
    if (active.length >= 2) active.shift();
    active.push({ cut, bone, model: source.model, points, rays, start: k.time, width });
  }

  function draw(g, cam, reduced) {
    const amount = reduced ? 0.42 : 1;
    for (let i = active.length - 1; i >= 0; i--) {
      const { cut, bone, model, points, rays, start, width } = active[i];
      // A little motion continues through hit stop. The world-space wake
      // still holds still on pause and during a paused inspection replay.
      const age = Math.max(0, 0.57 * (g.time - cut.time) + 0.43 * (g.total - start));
      if (age > 0.57) {
        active.splice(i, 1);
        continue;
      }
      const accent = cut.form && !reduced;
      const tail = cut.move === "crosscut" ? 0.37 : accent ? 0.216 : cut.zone ? 0.182 : 0.139;
      const fade = 1 - smooth(age / tail);
      if (fade > 0) {
        edge.copy(cut.edge).transformDirection(bone.matrixWorld);
        normal.copy(cut.normal).transformDirection(bone.matrixWorld);
        across.crossVectors(edge, normal);
        const u = smooth((age + 0.037) / 0.129);
        if (cut.skin) collarPosition(model, cut.skin, crossing);
        else crossing.copy(cut.center).sub(bone.userData.ref).applyMatrix4(bone.matrixWorld);
        crossing.addScaledVector(normal, width * 0.26);
        at.copy(crossing)
          .addScaledVector(across, cut.offset * cut.extent)
          .addScaledVector(edge, (u - 0.34) * width);
        const span = width * (1.61 + 1.78 * u) * (accent ? 1.21 : cut.zone ? 0.79 : 0.92);
        const opacity = amount * fade * (accent || cut.zone || cut.move === "crosscut" ? 1 : 0.78);
        hot.sweep(
          cam,
          at,
          edge,
          normal,
          across,
          span,
          width,
          cut.force,
          opacity,
          false,
          cut.hard,
          cut.form === "rake",
        );
        if (cut.second) {
          other.copy(cut.second).transformDirection(bone.matrixWorld);
          fork.crossVectors(other, normal);
        }
        if (!reduced && rays.length && age < 0.114) {
          flareBase.copy(crossing).addScaledVector(normal, 0.087 * width);
          for (const r of rays) {
            const t = age - r.delay;
            if (t <= 0) continue;
            const u = smooth(t / 0.05);
            const burn = (1 - smooth((t - 0.021) / 0.076)) * (0.31 + 0.69 * smooth(t / 0.026));
            const length = width * r.length * (0.32 + u * 0.68);
            ray
              .copy(r.second ? other : edge)
              .multiplyScalar(r.x)
              .addScaledVector(r.second ? fork : across, r.y)
              .addScaledVector(normal, r.z)
              .normalize();
            tip.copy(flareBase).addScaledVector(ray, length * (0.26 + t * 4.6));
            hot.line(cam, tip, ray, length * 0.59, r.size * width * 2.7, cut.hard ? ice : fire, burn * 0.79);
            hot.line(cam, tip, ray, length * 0.52, r.size * width * 0.79, white, burn * 1.45);
          }
        }
        if (!cut.second) hot.line(cam, at, across, 0.87 * width, 0.11 * width, flare, opacity * 0.86);
        // One video frame after the first edge, the second crosses it.
        // During the contact hold the effect clock moves at 43% speed.
        if (cut.second && age > 0.007) {
          const travel = smooth((age - 0.007) / 0.054);
          crossing
            .addScaledVector(fork, cut.secondOffset * cut.extent)
            .addScaledVector(other, (travel - 0.45) * width * 0.73);
          const acrossSpan = width * (1.14 + 1.91 * travel) * (accent ? 1.23 : 0.84);
          hot.sweep(
            cam,
            crossing,
            other,
            normal,
            fork,
            acrossSpan,
            width,
            cut.force,
            opacity,
            true,
            cut.hard,
          );
        }
        if (!reduced) {
          at.addScaledVector(across, 0.106 * width).addScaledVector(edge, -0.16 * span);
          hot.line(cam, at, edge, span * 0.79, 0.031 * width, fire, fade);
        }
      }
      if (reduced) continue;
      for (const pt of points) {
        const t = age + 0.022,
          k = 1 - sat(t / pt.life);
        if (k <= 0) continue;
        at.copy(pt.start).addScaledVector(pt.velocity, t * (0.61 + 0.39 * k));
        at.y -= 12 * t * t;
        if (at.y < 0) continue;
        v.copy(pt.velocity);
        v.y -= 24 * t;
        (pt.light ? hot : dark).line(
          cam,
          at,
          v.normalize(),
          pt.length * k * width,
          pt.size * width * sat(2 * k),
          pt.ink,
          pt.light ? k * 1.47 : sat(2 * k),
        );
      }
    }
    dark.flush();
    hot.flush();
  }
  return {
    event,
    draw,
    clear() {
      active.length = 0;
      dark.flush();
      hot.flush();
    },
  };
}
