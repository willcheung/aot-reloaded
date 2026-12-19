import { streetTitans } from "./swarm-cast.mjs";
import { titanPose } from "../animation/motion.mjs";
import { V, clamp } from "../shared.mjs";

// A tracking shot in the real square. The cast runs on concentric paths,
// staggered in depth, with the inspected Titan leading down the centre.
// Arc length drives the same footfall solver used during the defense.
const lanes = [
  [0, 0],
  [-15.18, -3.1],
  [15.26, -2.66],
  [-7.33, -8.9],
  [19.97, 0.6],
  [4.63, -9.42],
  [-8.83, 3.26],
  [7.92, 3.92],
  [-22.86, -6.1],
];
const { sin, cos } = Math;
const baseline = 33;
export const groupTilt = (aspect) => (aspect < 1.14 ? 0.794 : 0);
// Stack three rows on narrow screens. Convert the desired starting grid
// into radii and arc lengths so that everyone stays in formation on turns.
const rows = [
  [0, 0],
  [-7.31, -12.46],
  [7.18, -13.46],
  [-9.14, -26.8],
  [9.6, -30.6],
  [0.45, -25.68],
  [-5.51, -2.43],
  [5.39, -2.11],
  [0, -14.5],
].map(([x, z]) => {
  const r = Math.hypot(baseline - x, z);
  return [baseline - r, r * Math.atan2(z, baseline - x)];
});
export function procession(model) {
  let people = null;
  const target = new V();
  return (cam, key, stage) => {
    if (!people) people = streetTitans.map((p) => ({ model: model(p.id, p.slot), h: p.height }));
    const { clock: t, index, yaw, zoom } = stage;
    const tilt = groupTilt(cam.aspect),
      tall = tilt > 0;
    const pitch = clamp(stage.pitch + tilt, -0.32, tall ? 1.28 : 1.11);
    const speed = 0.161,
      theta = t * speed - 0.06;
    for (let i = 0; i < people.length; i++) {
      const person = people[i],
        m = person.model,
        actor = m.profile;
      const lane = i === index ? 0 : i === 0 ? index : i;
      const [x, z] = (tall ? rows : lanes)[lane];
      const r = baseline - x;
      const bob = lane === 0 ? 0 : 1.26 * sin(0.68 * t + 3.81 * i);
      const arc = z + bob + r * theta;
      const a = arc / r;
      m.root.visible = true;
      m.root.scale.setScalar(person.h / 1.8);
      m.root.position.set(-r * cos(a), 0, r * sin(a));
      const bank = tall ? (a - theta) * 0.73 : 0;
      m.root.rotation.set(0, a - bank, 0);
      titanPose(m, t, {
        normal: true,
        walk: 1,
        phase: (arc / person.h) * actor.cadence + i * 2.192,
        aim: tall ? -0.36 : 0.083,
        stepX: sin(bank),
        stepZ: cos(bank),
      });
      m.root.updateMatrixWorld(true);
    }
    const lead = people[index];
    target.copy(lead.model.root.position);
    target.y = 8.66 + (lead.h - 16.8) * 0.123;
    if (tall) {
      const offset = clamp((1.65 - zoom) / 0.65, 0, 1);
      target.x -= 8.6 * offset * sin(theta);
      target.z -= 8.6 * offset * cos(theta);
      target.y += 1.3 * offset;
    }
    const compact = clamp(1.44 - cam.aspect, 0, 1);
    cam.fov = 47.7 + compact * 11.8;
    // Frame the heads through the full lateral lean in the outer lanes.
    const wideRange = 24.65 / (cam.aspect * Math.tan((cam.fov * Math.PI) / 360));
    const { gait } = lead.model.profile;
    const span = gait === "Sway" || gait === "Bank" ? 22.5 : 18.8;
    const range = (tall ? Math.max(40.5, span / cam.aspect) : Math.max(33.4, wideRange)) / zoom;
    const angle = yaw + theta;
    cam.position
      .set(sin(angle) * cos(pitch), sin(pitch), cos(angle) * cos(pitch))
      .multiplyScalar(range)
      .add(target);
    cam.position.y = Math.max(1.08, cam.position.y);
    cam.up.set(0, 1, 0);
    cam.lookAt(target);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    key.visible = true;
    key.position.set(sin(angle - 0.87) * 44, 34, cos(angle - 0.87) * 44).add(target);
    key.target.position.copy(target);
    return { range: range + 8, crowd: { swarm: { units: people }, e: lead } };
  };
}
