// Atlas coordinates shared by Jaw's skin and the ground contacts.
// Extents run from the inside thumb to the outside claw.
export const frontClaws = [118, 158, 169, 155, 136];
export const rearClaws = [142, 151, 147, 135, 122];

// Resting tips in wrist or toe space. The front wrist is 3 units
// forward of the sheet and the rear toe hinge is 51 units forward.
export const frontTips = frontClaws.map((z, i) => [47.85 * (i - 2) - (i ? 0 : 14), z - 3 - (i ? 0 : 4)]);
export const rearTips = rearClaws.map((z, i) => [33 * (i - 2), 0.892 * z - 51]);

export function pawFloor(m, side, fore) {
  const joint = fore ? side.hand : side.toes;
  joint.updateWorldMatrix(true, false);
  const { elements: a } = joint.matrixWorld;
  const base = a[13] - (fore ? 110 : 23) * a[5] * m.scale;
  let offset = 0;
  for (const [x, z] of fore ? frontTips : rearTips) {
    offset = Math.min(offset, side.s * x * a[1] + z * a[9]);
  }
  return base + offset * m.scale;
}
