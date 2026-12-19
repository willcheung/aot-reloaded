import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { pi, smooth } from "../shared.mjs";

// A passer can put the bottle directly between the lens and a running
// scout. Keep the aiming ray and the ground shadow still. Fade only
// while the bottle sits on the line of sight to the moving legs.
export function supplyOpacity(pos, foot, eye) {
  const x = eye.x - foot.x,
    z = eye.z - foot.z;
  const dx = pos.x - foot.x,
    dz = pos.z - foot.z;
  const len = Math.hypot(x, z);
  if (len < 0.01) return 1;
  const along = (x * dx + z * dz) / len;
  if (along <= 0 || along >= len + 0.46) return 1;
  const t = Math.min(1, along / len);
  const width = Math.abs(x * dz - z * dx) / len;
  const near = smooth((1.05 - width) / 0.67) * smooth(along / 0.76) * smooth((len + 0.46 - along) / 0.46);
  const bottom = foot.y + 0.18;
  const height = bottom + (eye.y - bottom) * t - pos.y;
  const above = smooth((1.12 - height) / 0.65) * smooth((height + 1.15 * (1 - t) + 0.3) / 0.45);
  return 1 - 0.87 * near * above;
}

// The pressure bottle, bands, foot and valve share one draw call. The
// enamel stripe and the ring around the base stay visible at night.
export function canister(scene) {
  const rack = new T.Group();
  scene.add(rack);
  rack.visible = false;
  const metal = [],
    paint = [];
  const blue = 0x3ad8e2,
    gold = 0xc69851,
    steel = 0x9fa7ae,
    gunmetal = 0x28373e;
  function add(geo, color, lit = false) {
    const rgb = new T.Color(color);
    const a = new T.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3);
    for (let i = 0; i < a.count; i++) a.setXYZ(i, rgb.r, rgb.g, rgb.b);
    geo.setAttribute("color", a);
    (lit ? paint : metal).push(geo);
  }
  const drum = (top, bottom, lo, hi, c, lit = false) =>
    add(new T.CylinderGeometry(top, bottom, hi - lo, 32).translate(0, (hi + lo) / 2, 0), c, lit);
  const rim = (r, y, width, c, lit = false) =>
    add(new T.TorusGeometry(r, width, 8, 48).rotateX(pi / 2).translate(0, y, 0), c, lit);
  drum(0.41, 0.47, -0.12, 0.05, gunmetal);
  drum(0.31, 0.38, 0.05, 0.135, gold);
  rim(0.4, 0.059, 0.016, blue, true);
  drum(0.266, 0.266, 0.118, 0.798, steel);
  drum(0.09, 0.266, 0.8, 0.924, steel);
  drum(0.062, 0.083, 0.923, 1.06, gold);
  for (const h of [0.161, 0.73]) {
    drum(0.28, 0.28, h - 0.048, h + 0.048, gunmetal);
    rim(0.28, h, 0.011, gold);
  }
  drum(0.268, 0.268, 0.315, 0.57, 0x087583);
  for (const h of [0.283, 0.603]) rim(0.268, h, 0.015, blue, true);
  // Wrap the same three wind marks used by the gas meter around the
  // bottle. They should read as fuel, even from the back of the stand.
  const ink = 0xe3ffff;
  for (let i = 0; i < 4; i++) {
    function curl(x, y, end, direction) {
      const line = [];
      function point(px, py) {
        const a = (i * pi) / 2 + (px - 12) * 0.04;
        line.push(new T.Vector3(0.272 * Math.sin(a), 0.443 + (12 - py) * 0.01, 0.272 * Math.cos(a)));
      }
      point(x, y);
      point(end - 2, y);
      for (let j = 0; j <= 9; j++) {
        const theta = (j * pi) / 6;
        point(end + 3 * Math.sin(theta), y + direction * 3 * (1 - Math.cos(theta)));
      }
      add(new T.TubeGeometry(new T.CatmullRomCurve3(line), 23, 0.0105, 5, false), ink, true);
    }
    curl(2, 8, 15, -1);
    curl(4, 12, 19, 1);
    curl(2, 16, 8, 1);
  }
  rim(0.132, 1.045, 0.021, 0xad5336);
  for (let i = 0; i < 3; i++)
    add(new T.BoxGeometry(0.26, 0.024, 0.02).rotateY((i * pi) / 3).translate(0, 1.045, 0), gold);
  for (const parts of [metal, paint]) {
    const material =
      parts === metal
        ? new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.39, roughness: 0.44 })
        : new T.MeshBasicMaterial({ vertexColors: true });
    material.transparent = true;
    const mesh = new T.Mesh(mergeGeometries(parts), material);
    mesh.castShadow = mesh.receiveShadow = parts === metal;
    rack.add(mesh);
  }
  return (supply, foot, eye) => {
    rack.visible = !!supply && !supply.spent;
    if (!rack.visible) return;
    rack.position.copy(supply.pos);
    const opacity = supplyOpacity(supply.pos, foot, eye);
    for (const part of rack.children) part.material.opacity = opacity;
  };
}
