import * as T from "three";
import { V, clamp, smooth } from "../shared.mjs";
import { cablePoint, hookTravel, guideFraction, pinPair, swapPins, rewindTime } from "../game/cables.mjs";
import { ribbon } from "./ribbon.js";
import { clearStrand } from "./cable-clearance.mjs";

// One draw for both hooks. The tip is at the local origin and the
// ferrule trails the point, so a shot ends on the actual surface.
function darts(scene) {
  const points = [],
    colors = [];
  function rim(i, z, r) {
    const a = (i * Math.PI) / 3;
    return [Math.cos(a) * r, Math.sin(a) * r, z];
  }
  function layer(z0, r0, z1, r1, v) {
    for (let i = 0; i < 6; i++) {
      const a = rim(i, z0, r0),
        b = rim(i + 1, z0, r0),
        c = rim(i, z1, r1),
        d = rim(i + 1, z1, r1);
      points.push(...a, ...b, ...c, ...c, ...b, ...d);
      const k = v * (i % 2 ? 0.79 : 1);
      for (let j = 0; j < 6; j++) colors.push(k * 0.89, k * 0.95, k);
    }
  }
  layer(-0.22, 0.023, -0.12, 0.025, 0.25);
  layer(-0.2, 0.037, -0.174, 0.037, 0.91);
  layer(-0.154, 0.05, -0.12, 0.024, 0.6);
  layer(-0.12, 0.052, 0, 0, 0.89);
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new T.InstancedMesh(
    geo,
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.37, metalness: 0.46, side: T.DoubleSide }),
    2,
  );
  mesh.name = "Grapple tips";
  scene.add(mesh);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const axis = new V(0, 0, 1),
    dart = new T.Object3D();
  return {
    reset() {
      mesh.count = 0;
      mesh.visible = false;
    },
    draw(at, dir, size) {
      dart.position.copy(at);
      dart.quaternion.setFromUnitVectors(axis, dir);
      dart.scale.setScalar(size);
      dart.updateMatrix();
      mesh.setMatrixAt(mesh.count++, dart.matrix);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.visible = true;
    },
  };
}

const samples = 21;
const steps = samples - 1;
// Include a vertex on a contact even when the far segment is tiny.
function parameter(i, f, edge) {
  return i < edge ? (f * i) / edge : f + ((1 - f) * (i - edge)) / (steps - edge);
}
function strand(scene) {
  const wire = ribbon(scene, samples, 0x0a1118, 0, false),
    glint = ribbon(scene, samples, 0xcce3ed, 0);
  wire.mesh.name = "Grapple cable";
  glint.mesh.name = "Grapple glint";
  const path = Array.from({ length: samples }, () => new V());
  const tip = new V(),
    corner = new V(),
    along = new V(),
    normal = new V(),
    view = new V();
  let bent = false,
    last = -1,
    duration = 0;
  function clear() {
    wire.mesh.visible = glint.mesh.visible = false;
    last = -1;
  }
  return {
    clear,
    draw(start, anchor, limb, p, t, eye, bolts, sparks, reduced, spool) {
      const side = limb.s;
      const end = path[samples - 1];
      let strength = 1;
      if (anchor) {
        const guide = anchor.line?.guide;
        bent = !!guide;
        if (bent) corner.copy(guide);
        const f = guideFraction(start, guide, anchor);
        const edge = clamp(Math.round(f * steps), 1, steps - 1);
        for (let i = 0; i < samples; i++) {
          const v = i / steps;
          const u = bent ? parameter(i, f, edge) : p.cable === "titan" ? v * (0.24 + 0.76 * v) : v;
          cablePoint(path[i], start, anchor, p, u, t, side, f);
        }
        tip.copy(end);
        last = t;
        const length = bent ? start.distanceTo(corner) + corner.distanceTo(tip) : start.distanceTo(tip);
        duration = rewindTime(length);
        const q = hookTravel(anchor, p);
        if (q < 1) {
          if (!reduced) sparks.add(end, 0.24, 0.81, 1.36, 1.92, 0.81);
        } else {
          const age = anchor.line ? anchor.line.age - anchor.line.flight : p.hookTime - 0.132;
          const flash = 1 - smooth(age / 0.126);
          sparks.add(end, 0.24 + 0.29 * flash, 2.11, 1.31, 0.6, 0.69 + 0.68 * flash);
        }
      } else {
        // Reel the loose end back into the same hip. An early release
        // recalls the hook from midair, never from the intended anchor.
        // Live play and arena seeks share the same sample. Static
        // inspection rigs without a controller retain their last draw.
        if (spool) {
          if (spool.age >= spool.duration) return clear();
          tip.copy(spool.tip);
          bent = spool.bent;
          if (bent) corner.copy(spool.guide);
        } else if (p.flightState?.takeup || last < 0 || t < last || t - last >= duration) return clear();
        const progress = smooth(spool ? spool.age / spool.duration : (t - last) / duration);
        strength = 1 - progress;
        const f = bent ? guideFraction(start, corner, tip) : 1;
        const edge = clamp(Math.round((f * steps) / strength), 1, steps - 1);
        for (let i = 0; i < samples; i++) {
          const u = f < strength ? parameter(i, f / strength, edge) : i / steps;
          const distance = u * strength;
          if (distance > f) path[i].lerpVectors(corner, tip, (distance - f) / (1 - f));
          else {
            path[i].lerpVectors(start, bent ? corner : tip, distance / Math.max(1e-6, f));
            if (!bent) path[i].y -= u * (1 - u) * progress * strength * 2.8;
          }
        }
      }
      if (start.distanceToSquared(end) < 0.026) return clear();
      if (anchor && p.cable === "titan") clearStrand(path, limb);
      for (let i = 0; i < samples; i++) {
        const v = path[i];
        along.subVectors(path[Math.min(i + 1, samples - 1)], path[Math.max(0, i - 1)]).normalize();
        normal.crossVectors(along, view.subVectors(eye, v)).normalize();
        const radius = clamp(view.length() * 0.00196, 0.012, 0.066);
        for (let j = 0; j < 2; j++) {
          const a = radius * (j ? 1 : -1),
            b = radius * (j ? 0.91 : 0.04);
          wire.pts.setXYZ(i * 2 + j, v.x + normal.x * a, v.y + normal.y * a, v.z + normal.z * a);
          glint.pts.setXYZ(i * 2 + j, v.x + normal.x * b, v.y + normal.y * b, v.z + normal.z * b);
        }
      }
      bolts.draw(end, along, Math.min(1.44, 0.91 + 0.02 * view.length()) * Math.min(1, 2 * strength));
      wire.draw(strength);
      glint.draw(strength * (0.32 + 0.22 * (anchor?.line?.load ?? 1)));
    },
  };
}

export function tethers(scene) {
  const wires = [strand(scene), strand(scene)],
    bolts = darts(scene);
  const starts = [new V(), new V()],
    sockets = [new V(), new V()];
  let flip = false;
  return {
    clear() {
      for (const wire of wires) wire.clear();
      bolts.reset();
      flip = false;
    },
    draw(p, e, hero, eye, t, sparks, reduced) {
      bolts.reset();
      for (let i = 0; i < 2; i++) hero.sides[i].port.getWorldPosition(starts[i]);
      if (p.cable === "titan") {
        pinPair(sockets, p, e);
        flip = swapPins(starts, sockets, flip);
      }
      for (let i = 0; i < 2; i++) {
        // The rig's anatomical left is +X. Q is stored at index 0,
        // while the +X hip is the second element of the rig's pair.
        const anchor =
          p.cable === "roof" ? p.roof[1 - i] : p.cable === "titan" ? sockets[flip ? 1 - i : i] : null;
        wires[i].draw(
          starts[i],
          anchor,
          hero.sides[i],
          p,
          t,
          eye,
          bolts,
          sparks,
          reduced,
          p.flightState?.takeup?.[i],
        );
      }
    },
  };
}
