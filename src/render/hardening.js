import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { V, tau, pi, smooth, clamp, random } from "../shared.mjs";
import { foregroundClearance } from "./lens.js";
const { sin, cos, min, max } = Math;
// Closed outlines catch a second, translucent skin of crystal. Keep the
// ridge on the original path, even for a non-convex silhouette. Open lines
// and lines that cross themselves still work as freestanding strands.
function facets(points, width, vertices) {
  if (points.length < 4) return;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  if (distance(points[0], points.at(-1)) > width * 2.8) return;
  const rim = [];
  for (const p of points.slice(0, -1)) {
    if (rim.length && distance(p, rim.at(-1)) < width * 0.65) continue;
    rim.push(p);
  }
  if (rim.length < 3) return;
  const flat = rim.map((v) => new T.Vector2(v.x, v.y));
  const triangles = T.ShapeUtils.triangulateShape(flat, []);
  if (triangles.length !== rim.length - 2) return;
  for (const tri of triangles) {
    const [a, b, c] = tri.map((i) => rim[i]);
    const middle = a
      .clone()
      .add(b)
      .add(c)
      .multiplyScalar(1 / 3);
    const area = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
    middle.z += min(width * 1.7, 0.124 * Math.sqrt(area));
    for (const v of [a, b, middle, b, c, middle, c, a, middle]) vertices.push(v.x, v.y, v.z);
  }
}
// Build each manifestation once, at the caster's locked position and bearing.
// Strands are profiled in a transported frame, so they survive a full orbit.
function crystallize({ form, height: h, supportHeight = 0 }, sight, onRoot) {
  const parts = [],
    tips = [],
    faceted = [],
    rng = random(7006);
  const dir = new V(),
    q = new V();
  let offset = 0;
  function strand(points, width, delay = 0, length = 0.8, detail = 12, end = 0) {
    const curve = new T.CatmullRomCurve3(points, false, "centripetal");
    const n = clamp(points.length * 3, 11, 384),
      geom = new T.TubeGeometry(curve, n, 1, detail);
    const pos = geom.attributes.position,
      core = new T.BufferAttribute(new Float32Array(pos.count * 3), 3),
      rgb = [],
      growth = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      curve.getPointAt(t, q);
      const profile =
        end === 2
          ? (t < 0.18 ? t / 0.18 : t < 0.54 ? 1 - (t - 0.18) * 0.53 : (0.81 * (1 - t)) / 0.46) + 0.003
          : end === 1
            ? 0.47 + 0.53 * Math.sin(t * pi) ** 0.3
            : Math.pow(1 - t, 0.66) + 0.008;
      let thick = width * profile;
      for (let j = 0; j <= detail; j++) {
        const a = (j * tau) / detail,
          k = i * (detail + 1) + j;
        const groove = Math.cos(4 * a + 3.9 * t);
        dir
          .fromBufferAttribute(pos, k)
          .sub(q)
          .multiplyScalar(thick * (1 + 0.119 * groove + 0.025 * sin(10 * a + 14 * t)));
        pos.setXYZ(k, q.x + dir.x, q.y + dir.y, q.z + dir.z);
        core.setXYZ(k, q.x, q.y, q.z);
        const shade =
          (0.93 + 0.066 * groove) * (0.68 + 0.32 * t) * (end === 2 ? 0.87 + 0.13 * cos(3 * a) : 1);
        if (end === 2) {
          const glint = Math.max(0, Math.cos(a * 3 + 0.24)) ** 4;
          rgb.push(
            shade * (0.31 + 0.69 * glint),
            shade * (0.68 + 0.39 * glint),
            shade * (1.14 + 0.38 * glint),
          );
        } else rgb.push(shade * 0.98, shade, shade * 1.08);
        growth.push(delay + t * length);
      }
    }
    geom.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
    geom.setAttribute("growth", new T.Float32BufferAttribute(growth, 1));
    geom.setAttribute("strand", core);
    geom.computeVertexNormals();
    parts.push(geom);
    tips.push({ offset, step: detail + 1, rings: n, delay, length });
    offset += pos.count;
    if (onRoot) {
      if (points[0].y < 0) onRoot(points[0], delay);
      else if (points.at(-1).y < 0) onRoot(points.at(-1), delay + length);
    }
  }
  let type = form.type,
    life = 1.39;
  if (type === "spire") {
    // For an actual launch the central tooth pushes up under the
    // pelvis. Splay the others outward, then retract before landing.
    if (supportHeight) life = 0.79;
    const lift = Math.min(14, supportHeight * 0.68) * 0.56;
    for (let i = 0; i < 23; i++) {
      let a = i * 2.3999,
        d = i ? 1.7 + 7.3 * rng() : 0,
        b = sin(a),
        c = cos(a),
        height = h * (i ? 0.23 + 0.51 * rng() : 1.18);
      if (supportHeight) {
        height = i ? Math.min(height, lift * (0.48 + 0.108 * d)) : lift;
        if (i) d += 1.22;
      }
      const v = d * 0.55;
      strand(
        [
          new V(b * v, -1.13, c * v),
          new V(b * d * 0.68, height * 0.35, c * d * 0.68),
          new V(b * d, height * 0.78, c * d),
          new V(b * d * 1.09, height, c * d * 1.09),
        ],
        i ? 0.66 + rng() * 0.83 : 2.03,
        0.012 * i,
        0.48 + rng() * 0.16,
      );
    }
  } else if (type === "bind") {
    life = 1.65;
    for (let i = 0; i < 13; i++) {
      let points = [],
        j = (i * tau) / 13,
        turn = i % 3 ? 1 : -1;
      const height = h * (0.46 + 0.49 * rng());
      for (let k = 0; k < 10; k++) {
        let t = k / 9,
          a = j + turn * (3.3 * t - 0.29 * sin(t * 7)),
          r = 4.6 + 3.3 * (1 - t) ** 5 + 1.17 * sin(6 * t + j);
        points.push(new V(r * sin(a), t * height - 0.5, r * cos(a)));
      }
      strand(points, 0.55 + 0.54 * rng(), 0.12 * rng(), 0.74, 10);
      if (i % 2) {
        let v = points[5];
        strand(
          [
            v,
            v.clone().multiplyScalar(1.19),
            v
              .clone()
              .multiplyScalar(1.42)
              .add(new V(0, 1, 0)),
          ],
          0.57,
          0.43,
          0.33,
          8,
        );
      }
    }
  } else if (type === "wall") {
    life = 2.44;
    for (let i = -14; i <= 14; i++) {
      const u = i / 14,
        a = u * 1.71,
        dx = sin(a),
        dz = cos(a);
      const h = (11.6 + 5.4 * cos(1.41 * u)) * (i % 2 ? 0.88 : 1.07);
      strand(
        [
          new V(dx * 3, -1, dz * 3),
          new V(dx * 6.6, 3, dz * 6.6),
          new V(dx * 7.8, h * 0.77, dz * 7.8),
          new V(dx * 6.23, h, dz * 6.23),
        ],
        1.27,
        0.29 * Math.abs(u),
        0.56,
      );
    }
  } else if (type === "rain") {
    life = 1.11;
    for (let j = 0; j < 42; j++) {
      let d = 10.5 * Math.sqrt(rng()),
        a = j * 2.4,
        q = (0.6 + 0.54 * rng()) * (j % 4 === 0 ? 1 : 0.68);
      let x = d * Math.sin(a),
        z = d * Math.cos(a),
        y = h * q;
      const tilt = (0.15 + 0.31 * rng()) * y;
      strand(
        [new V(x + tilt, y * 0.81, z + 1), new V(x + tilt * 0.5, y * 0.42, z + 0.51), new V(x, -0.64, z)],
        (0.029 + 0.042 * rng()) * min(y, 16),
        0.172 * rng(),
        0.49,
        8,
        2,
      );
    }
  } else {
    // A player's strokes become real, ridged tubes with slight depth offsets
    // at crossings. Preserve their aspect and center the drawing on the target.
    life = 1.78;
    const [cx, cy] = form.origin;
    const scale = clamp(h * 0.91, 12, 24) / form.span;
    const count = form.strokes.length;
    for (let i = 0; i < count; i++) {
      const path = form.strokes[i],
        w = clamp(0.022 * scale * form.span, 0.29, 0.69);
      const points = path.map(
        ([x, y], j) =>
          new V(
            (x - cx) * 1.5 * scale,
            (cy - y) * scale + clamp(h * 0.51, 6.4, 15.1),
            w * 1.3 * sin((j / path.length) * 5 + i) + 2.78,
          ),
      );
      facets(points, w, faceted);
      strand(points, w, (0.32 * i) / count, 0.59, 12, 1);
      // Grow upward to the lowest tip of each stroke. Connecting to the
      // first sample can bisect closed figures starting at their upper edge.
      const root = points.reduce((lowest, v) => (v.y < lowest.y ? v : lowest), points[0]);
      const base = new V(root.x * 0.97, -0.35, root.z - 0.7);
      strand([base, new V(root.x + 0.33, root.y * 0.34, root.z - 0.57), root], 0.26, 0.019, 0.3, 7);
    }
  }
  const geo = mergeGeometries(parts);
  const progress = { value: 0 };
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.39,
    metalness: 0.056,
    flatShading: type === "rain",
    side: T.DoubleSide,
    emissive: 0x85dcff,
  });
  function reveal(shader) {
    shader.uniforms.reveal = progress;
    // Taper the leading rings to their centreline. Cutting the surface
    // alone exposed a hollow, flat-ended pipe while the spike grew.
    shader.vertexShader =
      "attribute float growth; attribute vec3 strand; uniform float reveal; varying float g;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         g = growth;
         transformed = mix(strand, transformed, smoothstep(0., .135, reveal - growth));`,
      );
    shader.fragmentShader =
      "uniform float reveal; varying float g;\n" +
      shader.fragmentShader
        .replace(
          "#include <clipping_planes_fragment>",
          "#include <clipping_planes_fragment>\nif(g>reveal)discard;",
        )
        .replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(.18,.67,1.37)*(1.-smoothstep(0.,.26,reveal-g));",
        );
  }
  if (sight) {
    // Keep the roots and silhouette as a warning without looking down
    // the inside of a luminous spike. The depth pass still grows in full.
    foregroundClearance(mat, sight, 3.6, 1.86);
    const aperture = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader) => {
      reveal(shader);
      aperture(shader);
    };
  } else mat.onBeforeCompile = reveal;
  let mesh = new T.Mesh(geo, mat);
  // Grow the shadow at the same speed as the visible crystal.
  mesh.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  mesh.customDepthMaterial.onBeforeCompile = reveal;
  mesh.castShadow = mesh.receiveShadow = true;
  let glass;
  if (faceted.length) {
    const surface = new T.BufferGeometry();
    surface.setAttribute("position", new T.Float32BufferAttribute(faceted, 3));
    surface.computeVertexNormals();
    const glaze = new T.MeshStandardMaterial({
      color: 0x9cdbf9,
      roughness: 0.24,
      metalness: 0.11,
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      opacity: 0,
    });
    glaze.forceSinglePass = true;
    glass = new T.Mesh(surface, glaze);
    mesh.add(glass);
  }
  return { mesh, mat, tips, progress, life, type, glass };
}
export function manifestations(scene, sight) {
  const pool = [];
  const tip = new V();
  function release(i) {
    let { mesh, glass } = pool.splice(i, 1)[0];
    if (glass) {
      glass.geometry.dispose();
      glass.material.dispose();
    }
    scene.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
    mesh.customDepthMaterial.dispose();
  }
  return {
    event(k, t, onRoot) {
      let asset = crystallize(k.data, sight, onRoot);
      asset.t = t;
      asset.mesh.rotation.y = k.data.yaw;
      asset.mesh.position.copy(k.point);
      asset.y = k.point.y;
      asset.h = k.data.height;
      scene.add(asset.mesh);
      pool.push(asset);
    },
    clear() {
      while (pool.length) release(0);
    },
    draw(t, sparks) {
      for (let i = pool.length - 1; i >= 0; i--) {
        const { mesh, mat, glass, life, progress, tips, type, t: start, y, h } = pool[i];
        const age = Math.max(0, t - start);
        if (age >= life) {
          release(i);
          continue;
        }
        const grow = smooth(age / (type === "sketch" ? 0.41 : 0.29));
        const cool = smooth((life - age) / 0.39);
        let rain = type === "rain",
          drawing = type === "sketch";
        progress.value = (age / (drawing ? 0.44 : 0.31)) * 1.24 + 0.04;
        mesh.scale.set(
          cool ** 0.33,
          max(0.004, cool * (drawing || rain ? 1 : 0.28 + grow * 0.72)),
          cool ** 0.33,
        );
        mesh.position.y = y + (rain ? h * 1.19 * (1 - grow) : 0);
        mat.emissiveIntensity =
          0.089 + 0.75 * (1 - grow) + 0.32 * (1 - cool) + (drawing ? 0.369 : rain ? 0.18 : 0);
        if (glass)
          glass.material.opacity =
            smooth((age - 0.29) / 0.17) * cool * (0.19 + 0.13 * Math.exp(-Math.abs(age - 0.5) * 9));
        mesh.updateWorldMatrix(true, false);
        if (sparks)
          for (let { offset, step, rings, delay, length } of tips) {
            const u = (progress.value - delay) / length;
            if (u <= 0) continue;
            const pulse = smooth(u) * max(0, 1 - Math.abs(progress.value - delay - length) * 1.56);
            if (!pulse) continue;
            const ring = Math.min(rings, Math.floor(u * rings));
            tip
              .fromBufferAttribute(mesh.geometry.attributes.strand, offset + ring * step)
              .applyMatrix4(mesh.matrixWorld);
            sparks.add(tip, 3.5, 0.49, 1.19, 2.11, pulse);
          }
      }
    },
  };
}
