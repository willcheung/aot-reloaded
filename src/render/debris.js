import { breakage } from "./breakage.js";
import { fragmentShapes } from "./fragments.js";
import * as T from "three";
import { V, pi, random, smooth, clamp } from "../shared.mjs";
import { mist } from "./weather.js";
import { nearby } from "../world/ward.mjs";
import { houseContact } from "../animation/contact.mjs";
import { fadeAt, clearAt } from "../animation/fall.mjs";

const d = new T.Object3D(),
  color = new T.Color();
const norm = new V(),
  up = new V(0, 1, 0),
  houses = new Set();
const slate = [0xf0be98, 0xd8b790, 0xead1b9, 0xdda593],
  stone = [0xabad9c, 0xd5bf99, 0xdbccb1, 0xb5a58e, 0x88776b, 0xe2d7c7],
  wood = [0xd8bf9f, 0xaf9a7a, 0xc49778, 0xf2daa7];
const limit = 320,
  maxDust = 120,
  dt = 1 / 90;
function chipStep(s, district) {
  if (s.sleep === district.version) return;
  s.vel.y -= 23 * dt;
  s.pos.addScaledVector(s.vel, dt);
  s.rotation.x += s.spin.x * dt;
  s.rotation.z += s.spin.z * dt;
  function bounce(n, depth) {
    if (depth <= 0) return;
    s.pos.addScaledVector(n, depth);
    const velocity = s.vel.dot(n);
    if (velocity >= 0) return;
    s.vel
      .addScaledVector(n, -velocity)
      .multiplyScalar(0.61)
      .addScaledVector(n, -velocity * 0.245);
    s.spin.multiplyScalar(0.52);
    if (n.y > 0.85 && s.vel.lengthSq() < 0.43) {
      s.sleep = district.version;
      s.vel.set(0, 0, 0);
      s.rotation.z = Math.round(s.rotation.z / pi) * pi;
      s.rotation.x = Math.round(s.rotation.x / pi) * pi;
    }
  }
  bounce(up, s.r - s.pos.y);
  nearby(s.pos.x - s.r, s.pos.z - s.r, s.pos.x + s.r, s.pos.z + s.r, houses, district);
  for (const home of houses) bounce(norm, houseContact(district.block(home), s.pos, s.r, norm));
}
export function debris(scene, onBellImpact) {
  const shadows = contactShadows(scene);
  const fractures = breakage(scene);
  const haze = mist(scene, maxDust + 96);
  haze.geo.instanceCount = 0;
  const shapes = fragmentShapes();
  function batch(geo) {
    const mesh = new T.InstancedMesh(geo, geo.userData.paint, limit);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.receiveShadow = mesh.castShadow = true;
    scene.add(mesh);
    return mesh;
  }
  const shards = batch(shapes.stone),
    boards = batch(shapes.beam),
    roof = batch(shapes.clay);
  let chips = [],
    dust = [],
    current = null,
    last = 0;
  function spawn(
    { point: at, number: load, data: { home, normal: n, stage = 0, tree, shop, secondary, material } },
    t,
    quiet,
  ) {
    if (home?.trunk) tree = home;
    const rand = random(Math.floor(at.x * 231 + at.z * 787 + t * 741));
    const rate = (quiet ? 0.47 : 1) * (secondary ? 0.48 : tree ? 1.45 : stage >= 2 ? 0.68 : 1);
    const count = Math.round(rate * (home ? 17 + stage * 15 : 10) * (0.54 + load * 0.62));
    const collapse = stage >= 2 && !secondary;
    const base = at.clone();
    if (collapse) {
      // Secondary break-up comes from the unsupported roof, even when
      // the first crack started at the bottom of the wall.
      base.lerp(new V(home.x, home.h, home.z), 0.39);
      base.y = stage === 2 ? home.h + home.rise * 0.44 : at.y;
    }
    for (let i = 0; i < count; i++) {
      const upper = collapse && i % 4 !== 0;
      const pos = (upper ? base : at).clone();
      if (upper) {
        pos.x += (rand() - 0.5) * home.w * 0.73;
        pos.z += (rand() - 0.5) * home.d * 0.73;
        if (stage === 2) pos.y += rand() * home.rise * 0.57;
      } else pos.addScaledVector(n, 0.17 + rand() * 0.43);
      const long = material === "beam" || shop || tree || (upper && i % 7 === 0),
        red = material === "tile" || (upper && !home.tower && stage === 2 && i % 3 > 0 && !long);
      const size = (0.071 + rand() ** 2 * 0.38) * (home ? 1.14 : 0.55);
      const scale = new V(
        long ? size * 6 : red ? size * 1.73 : size,
        red ? size * 0.36 : long ? 0.166 : size * 0.83,
        long ? 0.188 : size,
      );
      if (tree || shop) scale.set(size * 3, 0.043, 0.068);
      const a = rand() * pi * 2,
        speed = (1.8 + rand() * 7.36) * (0.5 + 0.52 * load);
      const vel = new V(Math.cos(a) * speed, 1.85 + rand() * 7.35, Math.sin(a) * speed);
      vel.addScaledVector(n, (upper ? 1.18 : 3.69) * rand());
      if (secondary) vel.multiplyScalar(0.53);
      const palette = long ? wood : red ? slate : stone;
      chips.push({
        pos,
        vel,
        scale,
        c: palette[Math.floor(rand() * palette.length)],
        r: scale.y * 0.46,
        rotation: new T.Euler(rand() * pi, a, rand() * pi),
        spin: new V((rand() - 0.5) * 17, 0, (rand() - 0.5) * 18),
        mesh: red ? roof : long ? boards : shards,
        start: t,
        life: 2.42 + rand() * 1.53,
      });
    }
    for (let i = 0; i < Math.round((8 + stage * 5) * rate); i++) {
      const a = rand() * pi * 2,
        speed = 1.1 + rand() * 6;
      const vel = new V(Math.sin(a) * speed, rand() * 1.7 - 0.44, Math.cos(a) * speed).addScaledVector(
        n,
        1.82,
      );
      const origin = (collapse && i % 2 ? base : at).clone().addScaledVector(vel, rand() * 0.16);
      dust.push({
        origin,
        vel,
        start: t + rand() * 0.13,
        life: 1.13 + rand() * 1.62,
        size: (secondary ? 1.8 + rand() * 3.1 : 4.3 + rand() * 5.2) * (0.55 + 0.58 * load),
        factor: rand() * 0.2 + (collapse ? 0.28 : secondary ? 0.22 : 0.41),
      });
    }
    if (chips.length > limit) chips.splice(0, chips.length - limit);
    if (dust.length > maxDust) dust.splice(0, dust.length - maxDust);
  }

  function draw(world = null, events = [], quiet = false, keep = false) {
    shadows(world, keep);
    const district = world?.district;
    if (district !== current) {
      chips.length = dust.length = 0;
      current = district;
      last = district?.clock || 0;
    }
    const t = district?.clock || 0;
    for (const e of events) {
      if (e.type === "impact" || e.type === "timber") spawn(e, t, quiet);
      if (e.type === "settle") {
        // Air squeezed out between floors escapes along the exterior walls.
        const b = e.data.home;
        for (let i = 0; i < 4; i++) {
          const a = (i * pi) / 2,
            nx = Math.cos(a),
            nz = Math.sin(a);
          const point = e.point.clone().add(new V(nx * b.w * 0.516, 0, nz * b.d * 0.516));
          if (district.surface(point.x, point.z, 0) > point.y + 0.15) continue;
          spawn(
            { point, number: e.number, data: { secondary: true, normal: new V(nx, 0.18, nz) } },
            t,
            quiet,
          );
        }
      }
    }
    let bursts = 0;
    fractures(world, (at, material, speed) => {
      // The particle budget must never swallow a physical contact sound.
      if (material === "bell") onBellImpact?.(at, speed);
      if (++bursts > (quiet ? 2 : 4)) return;
      spawn(
        {
          point: new V().copy(at),
          number: Math.min(0.85, speed / 20),
          data: { secondary: true, material, normal: up },
        },
        t,
        quiet,
      );
    });
    while (last + dt <= t) {
      last += dt;
      for (const s of chips) if (last >= s.start) chipStep(s, district);
    }
    roof.count = boards.count = shards.count = 0;
    for (let i = chips.length - 1; i >= 0; i--) {
      const s = chips[i],
        remain = s.life - (t - s.start);
      if (remain <= 0) {
        chips.splice(i, 1);
        continue;
      }
      d.position.copy(s.pos);
      d.rotation.copy(s.rotation);
      d.scale.copy(s.scale).multiplyScalar(smooth(remain * 2.15));
      d.updateMatrix();
      s.mesh.setMatrixAt(s.mesh.count, d.matrix);
      s.mesh.setColorAt(s.mesh.count++, color.set(s.c));
    }
    for (const m of [boards, shards, roof]) {
      m.visible = m.count > 0;
      if (m.visible) m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
    }
    const { mat, geo, position, tint } = haze;
    mat.uniforms.t.value = t;
    let j = 0;
    for (let i = dust.length - 1; i >= 0; i--) {
      const s = dust[i],
        q = (t - s.start) / s.life;
      if (q >= 1) {
        dust.splice(i, 1);
        continue;
      }
      if (q <= 0) continue;
      const u = (1 - Math.exp(-q * 4)) * 0.94;
      const { x, y, z } = s.origin;
      position.setXYZW(
        j,
        x + s.vel.x * u,
        Math.max(0.09, y + s.vel.y * u + q * q * 1.85),
        z + s.vel.z * u,
        s.size * (0.17 + u),
      );
      tint.setXYZW(j++, 0.47, 0.343, 0.233, s.factor * (1 - q) * smooth(q * 12));
    }
    if (world && !keep)
      for (const body of world.falls) {
        const q = clamp((body.age - fadeAt + 0.47) / (clearAt - fadeAt + 0.47), 0, 1);
        if (q <= 0) continue;
        for (const { p, r } of body.nodes) {
          if (j >= maxDust + 96) break;
          const phase = Math.sin(q * pi);
          position.setXYZW(
            j,
            p.x + q * 3,
            p.y + q * q * body.e.h * 0.36,
            p.z + Math.sin(j) * q,
            r * (3 + q * 6),
          );
          tint.setXYZW(j++, 0.97, 0.87, 0.73, phase * 0.73);
        }
      }
    geo.instanceCount = j;
    if (j) position.needsUpdate = tint.needsUpdate = true;
  }
  return draw;
}

// Project soft contact shadows along the individual limbs, especially
// important when the low quality preset disables the live sun shadows.
function contactShadows(scene) {
  const shade = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 v;
      varying float amount;
      void main(){
        v=uv*2.-1.;
        amount=instanceColor.r;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 v;
      varying float amount;
      void main(){
        gl_FragColor=vec4(.031,.016,.015,amount*(1.-smoothstep(.02,1.,dot(v,v))));
      }`,
  });
  const batch = new T.InstancedMesh(new T.PlaneGeometry(), shade, 310);
  batch.frustumCulled = false;
  batch.visible = false;
  scene.add(batch);
  const axis = new V(0, 0, 1),
    normal = new V();
  return (world, keep) => {
    batch.count = 0;
    if (world)
      for (const body of world.falls) {
        const visible = keep ? 1 : 1 - smooth((body.age - fadeAt) / (clearAt - fadeAt));
        for (const { at, r } of body.contacts) {
          if (batch.count >= 310) break;
          const floor = world.district.surface(at.x, at.z, 0.01);
          const gap = (at.y - floor - r) / r;
          if (gap >= 1.6 || gap < -0.8) continue;
          const w = 3.71 * r * (1 + Math.max(0, gap) * 0.44);
          d.position.set(at.x, floor + 0.033, at.z);
          normal.copy(up);
          if (floor) {
            const x = world.district.surface(at.x + 0.05, at.z, 0),
              z = world.district.surface(at.x, at.z + 0.05, 0);
            if (Math.abs(x - floor) < 0.12 && Math.abs(z - floor) < 0.12)
              normal.set(floor - x, 0.05, floor - z).normalize();
            d.position.y += 0.13;
          }
          d.quaternion.setFromUnitVectors(axis, normal);
          d.scale.set(w, w, 1);
          d.updateMatrix();
          batch.setMatrixAt(batch.count, d.matrix);
          const opacity = 0.47 * visible * (1 - smooth(gap / 1.6));
          batch.setColorAt(batch.count++, color.setRGB(opacity, 0, 0));
        }
      }
    batch.visible = batch.count > 0;
    if (batch.visible) batch.instanceMatrix.needsUpdate = batch.instanceColor.needsUpdate = true;
  };
}
