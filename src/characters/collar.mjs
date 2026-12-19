// The hook is fixed to the neck. The skin at its base is shared with
// the chest. Skin a narrow strip of the actual shoulder rings so the
// simulation can find the outside of that fold without a render mesh.
import { Triangle, Vector4 } from "three";
import { V, smooth } from "../shared.mjs";

const patches = new WeakMap();
const point = new V(),
  bary = new V(),
  a = new Vector4(),
  b = new Vector4();

// Homogeneous w carries the skin weight so the two joint translations
// contribute in proportion. This is linear even inside a triangle.
function weighted(rest, bone, w) {
  const v = rest.clone().sub(bone.userData.ref);
  return new Vector4(v.x, v.y, v.z, 1).multiplyScalar(w);
}

export function collarPosition(m, sample, out) {
  const { neck, chest } = m.bones;
  a.copy(sample.neck).applyMatrix4(neck.matrixWorld);
  b.copy(sample.chest).applyMatrix4(chest.matrixWorld);
  return out.copy(a.add(b));
}

function collarPatch(m) {
  const { neck, chest } = m.bones;
  const span = 1.44 * m.profile.body[5];
  const vertices = [],
    faces = [];
  // Preserve the diagonal of each quad in forms.js. In particular the
  // narrow trough between two plates changes depth across one quad.
  function face(i, j, k) {
    const v = [vertices[i], vertices[j], vertices[k]];
    faces.push({ v, triangle: new Triangle(v[0].world, v[1].world, v[2].world) });
  }
  for (const [down, step, right, mid, left] of m.profile.collar) {
    const weight = smooth(0.5 + down / span);
    const n = vertices.length;
    for (const depth of [right, mid, left]) {
      const x = (n + 1 - vertices.length) * step;
      const rest = new V(x, -down, -depth).multiplyScalar(m.scale).add(neck.userData.ref);
      vertices.push({
        rest,
        world: new V(),
        neck: weighted(rest, neck, 1 - weight),
        chest: weighted(rest, chest, weight),
      });
    }
    if (n)
      for (let i = n; i < n + 2; i++) {
        face(i - 3, i, i + 1);
        face(i - 3, i + 1, i - 2);
      }
  }
  const strip = { vertices, faces };
  patches.set(m, strip);
  return strip;
}

export function projectCollar(m, target, out, binding) {
  const { vertices, faces } = patches.get(m) ?? collarPatch(m);
  for (const v of vertices) collarPosition(m, v, v.world);
  let closest,
    best = Infinity;
  for (const face of faces) {
    face.triangle.closestPointToPoint(target, point);
    const d = target.distanceToSquared(point);
    if (d < best) {
      best = d;
      closest = face;
      out.copy(point);
    }
  }
  if (binding && closest.triangle.getBarycoord(out, bary)) {
    // Hold the exact same material point as the neck recoils. Never
    // reproject the cut onto a different triangle after contact.
    binding.rest = new V();
    binding.neck = new Vector4(0, 0, 0, 0);
    binding.chest = new Vector4(0, 0, 0, 0);
    for (let i = 0; i < 3; i++) {
      const v = closest.v[i],
        w = bary.getComponent(i);
      binding.rest.addScaledVector(v.rest, w);
      binding.neck.addScaledVector(v.neck, w);
      binding.chest.addScaledVector(v.chest, w);
    }
  }
  return out;
}
