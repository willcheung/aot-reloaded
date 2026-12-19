import { Matrix4 } from "three";
import { V, pi, smooth } from "../shared.mjs";
import { defaultGrip, gripOffset, tipDistance } from "../animation/articulation.mjs";
import { control } from "./scout-glove.mjs";

const body = 0x38404a,
  rim = 0x888a89,
  dark = 0x17191f,
  brass = 0xb48651;
const axis = pi / 2 - Math.atan(control.slope);

// The glove and its trigger are modelled around the wrist. Bake them
// into the same draw as the sword, in the blade frame. Its origin,
// registration point and tip stay identical on proxy and visible meshes.
function controls(parts, side) {
  const { s } = side;
  const mount = new Matrix4().makeRotationFromQuaternion(defaultGrip(s)).setPosition(gripOffset(s)).invert();
  const seat = (geo) => geo.applyMatrix4(mount);
  const x = control.x * s;
  const y = (z) => control.y + control.slope * z;
  const shaft = (color, z, r, len) => seat(parts.cylinder(color, x, y(z), z, r, len, axis));
  shaft(0x34251f, 0, control.radius, 0.133);
  shaft(body, 0.057, 0.02, 0.023);
  shaft(rim, 0.07, 0.018, 0.006);
  shaft(body, -0.053, 0.02, 0.022);
  shaft(brass, -0.066, 0.014, 0.01);
  shaft(dark, -0.071, 0.01, 0.005);
  side.inlet = new V(x, y(-0.071), -0.071).applyMatrix4(mount);
  // A forged knuckle bow joins the heel of the handle to the blade lock.
  seat(
    parts.cable(
      body,
      0.0058,
      [x, y(-0.055), -0.055],
      [x, -0.092, -0.061],
      [0, -0.107, -0.043],
      [s * 0.003, -0.114, 0.006],
      [s * 0.004, -0.111, 0.036],
    ),
  );
  seat(parts.box(body, x, -0.086, 0.057, 0.034, 0.063, 0.023, -0.26));
  seat(parts.box(rim, x, -0.084, 0.069, 0.023, 0.057, 0.004, -0.26));
  // Trigger below the index and release plunger beside the thumb.
  seat(parts.cable(brass, 0.0032, [x, -0.094, 0.049], [x, -0.093, 0.033], [x, -0.087, 0.021]));
  seat(parts.cylinder(brass, x - s * 0.017, y(0.051), 0.051, 0.008, 0.012, 0, 0, pi / 2));
  seat(parts.cylinder(dark, x - s * 0.024, y(0.051), 0.051, 0.005, 0.004, 0, 0, pi / 2));
}

// A diagonal break line terminates the same three bevels as the
// sharpened edge. Offset the short etched grooves from the steel.
export function scoutWeapon(sword, side) {
  controls(sword, side);
  sword.box(body, 0, 0.007, 0.074, 0.045, 0.087, 0.055);
  sword.box(dark, 0, 0.006, 0.102, 0.041, 0.071, 0.012);
  sword.box(rim, 0, 0.004, 0.109, 0.032, 0.059, 0.004);
  for (const s of [-1, 1]) {
    sword.box(0x575f67, s * 0.022, 0.007, 0.075, 0.005, 0.061, 0.039);
    sword.cylinder(dark, 0.024 * s, 0, 0.071, 0.014, 0.005, 0, 0, pi / 2);
    sword.cylinder(brass, 0.026 * s, 0, 0.071, 0.01, 0.005, 0, 0, pi / 2);
    sword.box(dark, s * 0.029, 0, 0.071, 0.002, 0.0022, 0.012, -0.63);
    sword.box(rim, s * 0.022, -0.028, 0.078, 0.005, 0.005, 0.046);
  }
  const base = 0.103;
  function bevel(color, x, y, w, h, angle = 0) {
    const panel = sword.box(color, x, y, (base + tipDistance) / 2, w, h, tipDistance - base, 0, 0, angle);
    const p = panel.attributes.position;
    for (let i = 0; i < p.count; i++) {
      if (p.getZ(i) > 0.5) p.setZ(i, tipDistance - 0.043 * smooth((0.019 - p.getY(i)) / 0.043));
    }
    panel.computeVertexNormals();
  }
  bevel(0xa8b4c6, 0, 0.005, 0.009, 0.04);
  for (const s of [-1, 1]) {
    bevel(0xf4f6ff, 0.003 * s, -0.018, 0.002, 0.012, -0.33 * s);
    bevel(0x394758, 0.004 * s, 0.017, 0.002, 0.004);
  }
  bevel(0xf9f1dc, 0, -0.021, 0.003, 0.005);
  for (let j = 0; j < 7; j++) sword.box(0x505661, 0, 0.002, 0.209 + 0.1 * j, 0.01, 0.042, 0.0022, 0.32);
}
