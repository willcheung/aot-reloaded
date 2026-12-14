import * as T from "three";
import { V, tau, smooth, random } from "../shared.mjs";
// Forked geometry in the square, placed on the same axis as the new body.
export function bolt(scene) {
  let rng = random(1893),
    arcs = [];
  for (let i = 0; i < 3; i++) {
    let positions = [],
      indices = [];
    let angle = (i * tau) / 3;
    function branch(from, to, width, bends, depth) {
      let start = positions.length / 3,
        pts = [];
      for (let j = 0; j <= bends; j++) {
        let u = j / bends,
          p = from.clone().lerp(to, u);
        let ramp = Math.min(1, u * 6);
        p.x += (rng() - 0.5) * width * 15 * ramp;
        p.z += (rng() - 0.5) * width * 17 * ramp;
        pts.push(p);
        let r = width * (1 - u * 0.61) * (0.47 + rng() * 0.86);
        for (let k = 0; k < 4; k++) {
          let a = (k * tau) / 4;
          positions.push(p.x + r * Math.cos(a), p.y, p.z + r * Math.sin(a));

          if (!j) continue;
          let x = start + j * 4 + k,
            y = start + j * 4 + ((k + 1) % 4);
          indices.push(x - 4, x, y, y, y - 4, x - 4);
        }
      }
      if (depth > 0)
        for (let j = 0; j < 4; j++) {
          let p = pts[Math.floor(0.14 * bends + rng() * bends * 0.56)],
            a = rng() * tau;
          let end = p.clone().add(new V(Math.sin(a) * width * 29, width * 52, Math.cos(a) * width * 29));
          branch(p, end, width * 0.38, 7, depth - 1);
        }
    }
    branch(new V(0, 0, 0), new V(Math.sin(angle) * 0.246, 1.83, Math.cos(angle) * 0.28), 0.0098, 35, 2);
    let mesh = new T.BufferGeometry();
    mesh.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    mesh.setIndex(indices);
    let mat = new T.MeshBasicMaterial({
      color: new T.Color(6, 3.6, 1.2),
      depthWrite: false,
      transparent: true,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      toneMapped: false,
    });
    let m = new T.Mesh(mesh, mat);
    scene.add(m);
    arcs.push(m);
  }
  return (g, sparks) => {
    for (let [i, m] of arcs.entries()) {
      const s = g.swarm?.shift ? g.swarm.shift.age + 0.22 : g.arrival;
      m.visible = s > 0.225 + i * 0.08 && s < 0.994 + i * 0.06;
      if (!m.visible) continue;
      let a = g.swarm?.shift || g.you;
      m.position.copy(a.pos);
      m.rotation.y = Math.sin(s * 5 + i) * 0.48;
      let progress = smooth((s - 0.229) / 0.33);
      let height = a.h * (a.low ? 0.62 : 1);
      let k = height * (0.046 + 0.954 * progress);
      m.scale.set(k, k, k);
      let intensity = smooth((1.146 - s) / 0.57);
      m.material.opacity = intensity;
      for (let j = 0; j < 19; j++) {
        let pt = a.pos.clone();
        pt.y += j * k * 0.057;
        pt.x += Math.sin(j * 4.2 + i) * k * 0.068;
        pt.z += Math.cos(j * 4.4 + i) * k * 0.069;
        sparks.add(pt, Math.min(8, k * 0.52), 2.71, 0.76, 0.16, intensity * 0.18);
      }
    }
  };
}
