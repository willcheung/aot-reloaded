import * as T from "three";
import { V, smooth } from "../shared.mjs";
import { rig } from "../animation/rig.mjs";
import { suit } from "../characters/costume.js";
import { shapeJacket, shoulderGirdle } from "../animation/scout-back.mjs";
import { recorder, replay } from "../game/pace.mjs";

// Reuse the scout's skinned geometry, with an independent skeleton. A
// second animated scarf and the vapor trail make the silhouette legible
// against both the shadowed trunks and the sunlit gaps between them.
function double(scene, hero) {
  const m = suit({ ...rig("rider", 0, true), scout: hero.scout });
  const material = new T.MeshLambertMaterial({
    color: 0xbba3ec,
    emissive: 0x845ce2,
    depthWrite: false,
    transparent: true,
  });
  const mesh = new T.SkinnedMesh(hero.mesh.geometry, material);
  mesh.add(m.bones.hips);
  mesh.bind(new T.Skeleton(m.list));
  mesh.frustumCulled = false;
  m.root.add(mesh);
  m.root.scale.copy(hero.root.scale);
  m.root.traverse((node) => {
    if (!node.isMesh) return;
    node.material = material;
    node.castShadow = node.receiveShadow = false;
  });
  const length = 15,
    points = [];
  const path = new T.BufferGeometry();
  const coords = new T.BufferAttribute(new Float32Array(6 * length), 3);
  const tint = [],
    indices = [];
  for (let i = 0; i < length; i++) {
    for (let s = 0; s < 2; s++) tint.push(0.64, 0.39, 1, 1 - i / (length - 1));
    const j = 2 * i;
    if (i) indices.push(j - 2, j - 1, j, j, j - 1, j + 1);
  }
  path.setIndex(indices);
  path.setAttribute("position", coords);
  path.setAttribute("color", new T.Float32BufferAttribute(tint, 4));
  const wake = new T.Mesh(
    path,
    new T.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
    }),
  );
  wake.frustumCulled = false;
  wake.material.forceSinglePass = true;
  scene.add(m.root, wake);
  const pos = m.root.position;
  const axis = new V(),
    toCam = new V();
  function hide() {
    m.root.visible = wake.visible = false;
    points.length = 0;
  }
  hide();
  function draw(cam, t, still) {
    const d = pos.distanceTo(hero.root.position);
    const near = smooth((pos.distanceTo(cam.position) - 3) / 3);
    const fade =
      near * smooth((d - 0.94) / 1.64) * smooth((60 - d) / 19) * smooth((t.record.at(-1) - t.clock) / 0.18);
    if (fade < 0.01) return hide();
    m.root.visible = true;
    shoulderGirdle(m);
    shapeJacket(m);
    m.scarf(t.clock, 0.87, 0, 0.3, false);
    m.gear(t.clock);
    material.opacity = fade * 0.53;
    const prev = points[0];
    if (prev && t.clock - prev.time > 0.18) points.length = 0;
    if (!prev || t.clock > prev.time) {
      const point = points.length === length ? points.pop() : { pos: new V() };
      point.time = t.clock;
      point.pos.copy(pos);
      point.pos.y += 1;
      points.unshift(point);
    }
    wake.visible = !still && points.length > 2;
    if (!wake.visible) return;
    wake.material.opacity = fade * 0.62;
    let count = 0;
    for (let i = 0; i < points.length; i++) {
      const point = points[i].pos;
      const dt = t.clock - points[i].time;
      if (dt > 0.32) break;
      // Keep a short, tapered trail when overtaking. Without a near fade
      // the ribbon can extend behind the camera and fill the foreground.
      const taper = smooth((point.distanceTo(cam.position) - 3.9) / 3.2) * (1 - smooth(dt / 0.32));
      const width = 0.106 * taper;
      axis
        .subVectors(points[Math.max(i - 1, 0)].pos, points[Math.min(i + 1, points.length - 1)].pos)
        .cross(toCam.subVectors(cam.position, point))
        .normalize()
        .multiplyScalar(width);
      coords.setXYZ(i * 2, point.x + axis.x, point.y + axis.y, point.z + axis.z);
      coords.setXYZ(i * 2 + 1, point.x - axis.x, point.y - axis.y, point.z - axis.z);
      count++;
      if (taper === 0) break;
    }
    path.setDrawRange(0, Math.max(0, count - 1) * 6);
    coords.needsUpdate = true;
  }
  return { joints: [m.root, ...m.list], draw, hide };
}
export function pacePilot(scene, hero) {
  const joints = [hero.root, ...hero.mesh.skeleton.bones];
  let tape, echo, read;
  return {
    clear() {
      echo?.hide();
      tape = read = null;
    },
    start(t, saved) {
      tape = recorder(joints);
      if (!saved || !t.record) return;
      echo ??= double(scene, hero);
      read = replay(saved, t.record.at(-1), echo.joints);
    },
    frame(g, cam, still) {
      const t = g.trial;
      tape?.sample(t.clock, !!g.result);
      if (read) {
        if (read(t.clock)) echo.draw(cam, t, still);
        else echo.hide();
      }
    },
    finish(time) {
      return tape?.finish(time) ?? null;
    },
  };
}
