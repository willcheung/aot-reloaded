import { ejectDust, skim } from "./pressure.js";
import { breakage } from "./breakage.js";
import { fragmentShapes } from "./fragments.js";
import { updateBatch } from "./instances.js";
import * as T from "three";
import { V, pi, random, smooth, clamp } from "../shared.mjs";
import { mist } from "./weather.js";
import { nearby } from "../world/ward.mjs";
import { isSlate } from "../world/shingles.mjs";
import { roofTaper } from "../world/tower.mjs";
import { houseContact } from "../animation/contact.mjs";
import { fadeAt, clearAt } from "../animation/fall.mjs";

const d = new T.Object3D(),
  color = new T.Color();
const norm = new V(),
  up = new V(0, 1, 0),
  houses = new Set();
const roofStone = [0x536478, 0x7d929f, 0x657b93],
  slate = [0xf0be98, 0xd8b790, 0xead1b9, 0xdda593],
  stone = [0xabad9c, 0xd5bf99, 0xdbccb1, 0xb5a58e, 0x88776b, 0xe2d7c7],
  wood = [0xd8bf9f, 0xaf9a7a, 0xc49778, 0xf2daa7],
  foliage = [0x83905b, 0x515f38, 0x98a361, 0x776339, 0x89744b];
const limit = 320,
  maxDust = 120,
  dt = 1 / 90;
function chipStep(s, district) {
  if (s.sleep === district.version) return;
  if (s.leaf) {
    s.vel.multiplyScalar(0.981);
    s.vel.y -= 6.4 * dt;
  } else s.vel.y -= 23 * dt;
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
  const fragments = new T.Group();
  scene.add(fragments);
  const fractures = breakage(fragments);
  const haze = mist(scene, maxDust + 96);
  haze.geo.instanceCount = 0;
  const shapes = fragmentShapes();
  function batch(geo) {
    const mesh = new T.InstancedMesh(geo, geo.userData.paint, limit);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.receiveShadow = mesh.castShadow = true;
    mesh.setColorAt(0, color);
    fragments.add(mesh);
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
    {
      point: at,
      number: load,
      data: { home, normal: n, stage = 0, tree, shop, secondary, material, drift, radius = 0.58, heel },
    },
    t,
    quiet,
  ) {
    if (home?.trunk) tree = home;
    // The bell platform and arcade piers are solid. A passing palm
    // chips the facing, without ejecting blocks or covering the fight.
    const graze = home?.platform || home?.pier;
    const rand = random(Math.floor(at.x * 231 + at.z * 787 + t * 741));
    const burst = secondary && material;
    const splinter = material === "beam" || material === "timber";
    const leaf = material === "leaves";
    const slateRoof = !!roofTaper[material];
    const shatter = (0.51 + 0.43 * load) * (slateRoof ? 1 + radius * 0.55 : 1);
    const rate =
      (quiet ? 0.47 : 1) *
      (graze ? 0.53 : burst ? shatter : secondary ? 0.48 : tree ? 1.45 : stage >= 2 ? 0.68 : 1);
    const floor = !home && !shop && !tree && !secondary && n.y > 0.92 && at.y < 0.3;
    const count = Math.round(
      (heel ? 0.35 : 1) * rate * (home ? 17 + stage * 15 : floor ? 29 : 10) * (0.54 + load * 0.62),
    );
    const collapse = stage >= 2 && !secondary;
    const shingle =
      !secondary && home?.axis && !home.rubble && stage < 2 && n.y > 0.24 && at.y > home.h + 0.02;
    const tileColor = home && isSlate(home) ? roofStone : slate;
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
      } else pos.addScaledVector(n, burst ? 0.096 : 0.17 + rand() * 0.43);
      const long = splinter || shop || tree || ((upper || shingle) && i % 7 === 0),
        tile =
          material === "tile" ||
          (shingle && !long) ||
          (upper && !home.tower && stage === 2 && i % 3 > 0 && !long);
      const size =
        (0.071 + rand() ** 2 * 0.38) * (graze ? 0.28 : home ? 1.14 : floor ? 0.94 : burst ? 0.87 : 0.55);
      const scale = new V(
        long ? size * 6 : tile ? size * 1.73 : size,
        tile ? size * 0.36 : long ? 0.166 : size * 0.83,
        long ? 0.188 : size,
      );
      if (tree || shop || splinter || (shingle && long)) scale.set(size * 3, 0.043, 0.068);
      if (leaf) scale.set(size * 1.28, 0.021, size * 0.68);
      if (slateRoof) {
        // The tower sheds broad, thin slates. With the material
        // already split, the smaller edges skip under the larger ones.
        const width = size * (0.97 + radius * 0.87);
        scale.set(width * 1.46, 0.05 + width * 0.18, width);
      }
      const a = rand() * pi * 2,
        speed = (1.8 + rand() * 7.36) * (0.5 + 0.52 * load);
      const vel = new V(Math.cos(a) * speed, 1.85 + rand() * 7.35, Math.sin(a) * speed);
      vel.addScaledVector(n, (upper ? 1.18 : 3.69) * rand());
      if (floor) {
        // The nearest cobbles skid and the outer ones leave the ground.
        pos.x += Math.cos(a) * radius;
        pos.z += Math.sin(a) * radius;
        vel.x *= 1.7;
        vel.z *= 1.7;
        vel.y *= 0.45 + rand() * 0.65;
      }
      if (shingle) {
        // Pitch the loose tiles out of the broken course and carry
        // them through the downslope slide of the landing arm or heel.
        pos.addScaledVector(vel, 0.15).addScaledVector(n, 0.14 - 0.15 * vel.dot(n));
        vel.addScaledVector(n, 2.7 + 4.1 * rand() - vel.dot(n));
        if (drift) vel.addScaledVector(drift, 0.18 + rand() * 0.33);
      } else if (burst || graze) {
        skim(vel, n, drift, load, rand);
        if (graze) vel.multiplyScalar(0.64);
        if (slateRoof) pos.addScaledVector(vel, rand() * 0.13);
      } else {
        if (drift) vel.addScaledVector(drift, (0.17 + 0.47 * rand()) * (upper ? 0.75 : 1));
        if (secondary) vel.multiplyScalar(0.53);
      }
      const palette = long ? wood : tile ? tileColor : slateRoof ? roofStone : leaf ? foliage : stone;
      chips.push({
        leaf,
        pos,
        vel,
        scale,
        c: palette[Math.floor(rand() * palette.length)],
        r: scale.y * 0.46,
        rotation: new T.Euler(rand() * pi, a, rand() * pi),
        spin: new V((rand() - 0.5) * 17, 0, (rand() - 0.5) * 18),
        mesh: tile ? roof : long ? boards : shards,
        start: t,
        life: 2.42 + rand() * 1.53,
      });
    }
    for (let i = 0; i < Math.round((heel ? 5 : 8 + stage * 5) * rate); i++) {
      const a = rand() * pi * 2,
        speed = 1.1 + rand() * 6;
      const vel = new V(Math.sin(a) * speed, rand() * 1.7 - 0.44, Math.cos(a) * speed).addScaledVector(
        n,
        1.82,
      );
      if (graze) {
        vel.multiplyScalar(0.47);
        if (drift) vel.addScaledVector(drift, 0.21);
      } else if (burst) {
        vel.addScaledVector(n, 1.87 - vel.dot(n)).multiplyScalar(0.64);
        vel.addScaledVector(drift, 0.28);
      }
      const origin = (collapse && i % 2 ? base : at).clone().addScaledVector(vel, rand() * 0.16);
      if (heel) {
        // A short ground-hugging sheet peels off the outside of the foot.
        origin.x += Math.sin(a) * radius * 0.57;
        origin.z += Math.cos(a) * radius * 0.57;
        vel.y *= 0.43;
        vel.addScaledVector(drift, -0.42);
      }
      dust.push({
        origin,
        vel,
        start: t + rand() * 0.13,
        secondary,
        life: graze ? 0.29 + rand() * 0.33 : (burst ? 0.67 : 1.13) + rand() * (burst ? 0.64 : 1.62),
        size:
          (heel
            ? 1.3 + rand() * 1.68
            : graze
              ? 1.2 + rand() * 1.38
              : secondary
                ? 1.8 + rand() * 3.1
                : 4.3 + rand() * 5.2) *
          (0.55 + 0.58 * load),
        factor: rand() * 0.2 + (collapse ? 0.28 : burst ? 0.36 : secondary ? 0.22 : 0.41),
      });
    }
    if (floor || collapse || (slateRoof && radius > 2) || (home && !secondary && !home.fixture && !graze)) {
      ejectDust(dust, rand, t, at, n, drift, load, radius, floor, quiet);
    }
    if (chips.length > limit) chips.splice(0, chips.length - limit);
    // Preserve the main pressure front when several tiles break together.
    if (dust.length > maxDust) {
      let extra = dust.length - maxDust,
        write = 0;
      for (const puff of dust) {
        if (extra && (puff.secondary || t - puff.start > puff.life * 0.72)) extra--;
        else dust[write++] = puff;
      }
      dust.length = write;
      if (extra) dust.splice(0, extra);
    }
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
      if (e.type === "impact" || e.type === "timber" || e.type === "scuff" || e.type === "bough")
        spawn(e, t, quiet);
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
    fractures(world, (at, material, speed, surface) => {
      // The particle budget must never swallow a physical contact sound.
      if (material === "bell") onBellImpact?.(at, speed);
      if (++bursts > (quiet ? 2 : 4) && !(roofTaper[material] && surface.radius > 2)) return;
      spawn(
        {
          point: at,
          number: Math.min(1.08, speed / 17),
          data: {
            secondary: true,
            material,
            normal: surface.normal,
            drift: surface.drift,
            radius: surface.radius,
          },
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
      if (m.visible) updateBatch(m);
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
      const u = (1 - Math.exp(-q * (s.lift ? 5.7 : 4))) * 0.94;
      const { x, y, z } = s.origin;
      position.setXYZW(
        j,
        x + s.vel.x * u,
        Math.max(0.09, y + s.vel.y * u + (s.lift ? q * s.lift : q * q * 1.85)),
        z + s.vel.z * u,
        s.size * (0.17 + u),
      );
      const tintScale = s.shade || 1;
      tint.setXYZW(
        j++,
        0.47 * tintScale,
        0.343 * tintScale,
        0.233 * tintScale,
        s.factor * (1 - q) * smooth(q * (s.lift ? 21 : 12)),
      );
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
  const prepared = new Set();
  let queued = false;
  draw.prepare = (film, camera, impacts) => {
    if (queued || prepared.has(film.outline)) return;
    queued = true;
    const warm = () => {
      queued = false;
      fractures.prepare();
      film.prepare(fragments, scene, camera);
      film.prepare(impacts, scene, camera);
      prepared.add(film.outline);
    };
    if (typeof requestIdleCallback === "function") requestIdleCallback(warm, { timeout: 900 });
    else setTimeout(warm, 48);
  };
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
    if (batch.visible) updateBatch(batch);
  };
}
