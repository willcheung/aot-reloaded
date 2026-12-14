import { V, clamp, smooth, pi } from "../shared.mjs";
import { titanPose, scoutPose } from "../animation/motion.mjs";
import { launch } from "../world/ward.mjs";
import { clearingStart } from "../world/woodland.mjs";

// x, z, height, minimum distance behind the featured pose. The Beast
// has its own foreground grouping, outside the sweep of the raised arm.
const street = {
  bulky: [-8.1, 36, 16.8, 5.4],
  slender: [8.8, 41, 18.37, 4],
  march: [4.7, 28, 16.25, 10],
};
const perch = { bulky: [-9.1, 35, 16.5, 5.4], slender: [10.55, 36, 18.8, 4] };
const beastGroup = { bulky: [-5.12, 48.5, 16.68], slender: [5.58, 48.2, 17.79] };
export const openingCrowd = Object.keys(street);

export function frameExtra(t, cam, boss, unit) {
  const group = boss.id === "beast" ? beastGroup : boss.id === "jaw" ? perch : street;
  const [x, z, height, clearance] = group[unit.id] ?? street[unit.id];
  // As the title camera pulls the boss back, follow the original sightline.
  // A fixed street position let the inner hands emerge through the thighs.
  const behind =
    boss.id === "beast" || boss.id === "colossal" ? z : Math.min(z, boss.root.position.z - clearance);
  const ratio = (cam.position.z - behind) / (cam.position.z - z);
  unit.root.position.set(cam.position.x + (x - cam.position.x) * ratio, 0, behind);
  unit.root.rotation.set(0, -x * 0.033, 0);
  unit.root.scale.setScalar(height / 1.8);
  titanPose(unit, t + z, { normal: true, aim: -0.08, walk: 0.12, phase: t * 0.57 + z, wind: 0.18 });
}

// Stage both articulated models and the lens together. Keep scenery and
// effects out of the solve so we can check the projected hand and head
// positions against the wordmark using the actual opening poses.
export function frameOpening(t, cam, hero, f, forest = false) {
  const low = f.id === "jaw",
    attack = f.id === "attack",
    female = f.id === "female",
    war = f.id === "war",
    plated = f.id === "armored",
    huge = f.id === "colossal",
    beast = f.id === "beast",
    width = cam.aspect;
  const narrow = smooth((0.73 - width) / 0.268);
  const frameHands = attack || low || war || female || plated;
  const close = smooth((1.8 - width) / 0.65);
  const square = clamp((1.5 - width) / 0.5, 0, 1);
  if (forest) {
    // Ground-level approach. Separate the hero from the face on both
    // horizontal and vertical screens and frame the Beast's free hand.
    const mobile = width <= 1;
    hero.root.position.copy(clearingStart);
    if (mobile) {
      // Stage the scout in the foreground. With the upright figures the
      // lens looks up, so the scout stands closer to clear the wordmark.
      hero.root.position.x += low ? Math.min(0.49, 1.54 * width - 0.37) : Math.min(0.2, 0.87 * width - 0.413);
      if (!low) hero.root.position.z += 1.55;
    } else {
      hero.root.position.x += (low || war ? 0.175 : 0) - 0.8 * square;
      if (frameHands) hero.root.position.x += (plated ? 0.36 : 0.21) * square * square;
      if (low) hero.root.position.x += 0.16 * smooth((width - 1.55) / 0.44);
    }
    const crouchDepth = mobile ? (20 + 1.4 * narrow) * Math.max(1, 0.53 / width) : Math.max(17.6, 29 / width);
    const depth = huge
      ? mobile
        ? 58.7
        : 55.5
      : low
        ? crouchDepth
        : beast
          ? 35
          : 28 + (mobile ? 0 : 2 * square);
    const flank = !mobile ? 0.129 + (low ? 0.016 : 0.026) * square : low ? 0.127 - 0.059 * narrow : 0.081;
    f.root.position.set(-depth * flank, 0, clearingStart.z - depth);
    f.root.rotation.set(0, 0.13, 0);
    titanPose(f, t, {
      show: 1,
      aim: low ? 0.21 : 0.44,
      wind: (low ? 0.35 : 0.47) + 0.07 * Math.sin(0.78 * t),
    });
    cam.fov = mobile ? (huge ? 64 : 62) : huge ? 59 : 55;
    cam.position.set(mobile ? -0.49 : -1.06, 0.79, clearingStart.z + 3.93);
    // Jaw is crouched on the forest floor. On portrait screens, lower
    // the camera's aim so the title clears the mask and the front claws.
    const targetY = !mobile ? 2.91 : low ? -0.9 : huge ? 2.95 : 2.63;
    cam.lookAt(mobile ? -0.12 : -3.82, targetY, clearingStart.z - 8);
  } else {
    f.root.position.set(
      low ? -0.82 : attack ? -1.47 : female ? -1.89 : plated ? -1.47 : war ? -2.07 : 0,
      low ? 13.73 : attack ? 1.67 : plated ? 2.02 : female ? 1.26 : war ? 1.81 : 0,
      huge ? 18 : low ? 43 : beast ? 37 : war ? 34.5 : attack || plated ? 39.8 : 44,
    );
    // Square Attack's shoulders toward the scout on the near parapet.
    f.root.rotation.set(0, (attack ? 0.253 : 0.006) + Math.sin(t * 0.31) * 0.027, 0);
    titanPose(f, t, {
      show: 1,
      aim: low ? (width <= 1 ? 0.44 : 0.21) : huge ? 0.45 : 0.21,
      wind: low ? 0.36 : huge ? 0.27 : 0.46 + 0.08 * Math.sin(t * 0.8),
    });
    hero.root.position.copy(launch);
    if (frameHands && width <= 1) hero.root.position.x += 0.148 * narrow;
    // Leave a clear gap between the scout's near hand and the Titan's
    // silhouette. Keep the tips above the parapet throughout the idle.
    if (frameHands && width > 1) {
      hero.root.position.x +=
        0.062 * close + (low || plated ? 0.29 - 0.067 * square : attack ? 0.21 : war ? 0.177 : 0.06);
      if (attack) f.root.position.x -= 0.37 * close;
      // Keep the far hand clear of the left menu in short landscape views.
      // The crouching silhouette needs more horizontal space than a biped.
      if (low) {
        f.root.position.z = Math.min(41, 57 - 28 / width);
        f.root.position.x += 0.29 + 1.05 * square;
      } else if (attack || plated) {
        f.root.position.z -= 9.8 * square + (plated ? 1.2 : 0);
        f.root.position.x += 1.23 * square - (plated ? 0.32 : 0);
      } else if (war) f.root.position.x += 1.24 * square;
    }
    cam.fov = width <= 1 ? 61 : 54;
    let k = clamp(width / 1.7, 0.65, 1.23);
    cam.position.set(-0.99 * k, 16.82, 63.56);
    cam.lookAt(-3.42 * k, huge ? 19.1 : low ? 16.9 : 16.85, 50);
    if (width <= 1) {
      // Put the two heads above the mobile title and separate their silhouettes.
      let factor = width / 0.47;
      cam.position.set(-0.78 * factor, 16.26, 64.13);
      cam.lookAt(0.45 * factor, 15.76, 50);
      const tight = beast ? clamp((0.69 - width) / 0.22, 0, 1.48) : 0;
      // Pull the whole model back on the narrower phones so both wrists
      // clear the title. Preserve the equal staging of the two tall fighters.
      f.root.position.z = huge
        ? -3
        : low
          ? 40 - 7 * narrow
          : beast
            ? 41 - 6 * tight
            : attack || plated
              ? 31.9 - 0.8 * narrow
              : war
                ? 28.5
                : 45 - 4.5 * narrow;
      if ((low || plated || attack || war) && width < 0.486) {
        const distance = cam.position.z - f.root.position.z;
        f.root.position.z = cam.position.z - distance * (0.486 / width);
      }
      const center = f.bones.head.getWorldPosition(new V());
      f.root.position.x =
        -0.72 * factor - 1.59 * tight - (plated ? 0.34 * narrow : attack || war ? 0.72 * narrow : 0);
      f.root.position.y +=
        16.26 + (64.13 - center.z) * (low ? 0.274 : attack || plated ? 0.324 : 0.309) - center.y;
    }
  }
  const yaw = frameHands ? (width > 1 ? 0.45 + 0.163 * close : 0.22) : 0.18;
  hero.root.rotation.set(0, pi + yaw, 0);
  scoutPose(hero, t, { menu: true });
  if (frameHands) {
    for (const { hand, s } of hero.sides)
      hand.rotateX(width <= 1 ? 0.47 : 0.38 + (s === 1 ? 0.123 : 0.034) * close);
  }
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
}
