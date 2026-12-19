// The viewer only supplies starting poses and a camera. It uses the same
// gravity, duration of a physics tick, house colliders and failure law as play.
import { V, clamp, smooth, pi } from "../shared.mjs";
import { buildGiant, giant, poseGiant, advanceGiant } from "../characters/giant.mjs";
import { advanceStride } from "./stride.mjs";
import { District, towers } from "../world/ward.mjs";
import { startFall, advanceFalls } from "./fall.mjs";

const startTime = 0.38,
  hz = 120,
  leadTicks = Math.ceil(startTime * hz);
export const studyLength = 5.6;
function make(stage) {
  const e = stage.actor ? buildGiant(stage.actor, stage.index, 0, 0) : giant(stage.index, 0, 0);
  const wall = stage.site === 1,
    roof = stage.site === 0;
  const tower = towers.find((b) => b.x === 90 && b.z === 54);
  const h = e.h;
  const x = wall ? tower.x - tower.w * 0.5 - Math.min(0.4 * h, 12.5) : roof ? 1.2 : -0.49 * h;
  // Place the camera on an interior street with a clear view of the stride.
  // Leave room for the full backswing of the longest hand in the street.
  const z = wall ? tower.z : roof ? 24 : e.id === "beast" ? -74.84 : -73.5;
  // The widest arm spans take a glancing approach to clear both facades.
  const broad = e.id === "beast" || e.id === "colossal";
  e.yaw = e.low ? -0.18 : wall ? -0.87 : roof ? 0.42 : broad ? 0.18 : 1.29;
  e.vel.z = wall ? 0.6 : roof ? 1.26 : 1.48;
  if (!wall && !roof) e.vel.x = Math.min(6, h * 0.25);
  e.walk = Math.min(1, e.vel.length() / (e.h * 0.2));
  advanceStride(e, 0);
  const pace =
    (e.vel.length() * (e.model.profile.cadence ?? (e.low ? 14 : 10.1))) / (e.h * Math.max(0.42, e.walk));
  e.phase = 1.7 - (pace * leadTicks) / hz;
  const impulse = new V(
    roof ? 15.87 * Math.sqrt(h / 21) : (wall ? 12.4 : 10.4) * Math.sqrt(h / 18),
    roof ? 4 : 0,
    0,
  );
  if (e.low) {
    impulse.x = roof ? 21 : 15.8;
    if (roof) impulse.y = 8.5;
  }
  return {
    e,
    x,
    z,
    impulse,
    site: stage.site,
    tower: wall ? tower : null,
    revision: stage.revision,
    tick: -leadTicks - 1,
    district: new District(),
    clock: 0,
    falls: [],
    events: [],
    emit(type, point, number, id, data) {
      this.events.push({ type, point, number, id, data });
    },
  };
}

export function fallStudy(stage) {
  const t = stage.clock % studyLength;
  let g = stage.study;
  if (!g || t < g.clock || g.revision !== stage.revision || g.site !== stage.site)
    g = stage.study = make(stage);
  const { e } = g;
  g.events.length = 0;
  if (!e.fall) {
    // Accumulate the same planted steps before release even when the
    // viewer skips directly to a late frame. Preserve contact history
    // and use the final two physics poses for the release velocities.
    const end = Math.min(0, Math.floor((t - startTime) * hz + 1e-7));
    while (g.tick < end) {
      const time = ++g.tick / hz;
      e.pos.set(g.x + time * e.vel.x, 0, g.z + time * e.vel.z);
      if (e.low && g.site === 0) {
        e.pos.y = 6.8 + time * (4.2 - 11.5 * time);
        e.smash = 0.44 + time * 0.48;
      }
      if (g.tick === -leadTicks) poseGiant(e, 0.51 + time);
      else advanceGiant(e, 0.51 + time, 1 / hz);
    }
    if (t >= startTime) {
      if (e.low && g.site === 0) e.vel.y = 4.2;
      e.hp = 0;
      startFall(g, e, g.impulse);
    }
  }
  if (e.fall) advanceFalls(g, t - Math.max(startTime, g.clock), true);
  g.clock = g.district.clock = t;
  return g;
}

export function frameFall(g, stage, cam, key) {
  const { e } = g,
    h = e.h,
    body = e.fall,
    site = stage.site;
  const tall = clamp((0.98 - cam.aspect) / 0.56, 0, 1);
  const wide = 1 - tall;
  const age = body ? body.age / body.tempo : 0;
  const handoff = smooth(age / 0.29);
  const pivot = new V(g.x, h * (e.low ? 0.25 : 0.52), g.z);
  // Keep the same chest sightline for the release frame, including
  // the height of a mid-air pounce. Then frame the trunk as it turns.
  const center = e.heart.clone().lerp(pivot, 0.64);
  if (e.low) center.y += e.pos.y * 0.64;
  if (body) {
    const trunk = body.hip.p.clone().lerp(body.head.p, 0.28);
    trunk.lerp(pivot, 0.34 - (e.low ? 0.29 : 0.117) * smooth(body.age / 1.16));
    center.lerp(trunk, handoff);
  }
  center.x += h * (site === 1 ? 0.054 : 0.16) * (1 - smooth((g.clock - startTime) * 0.83));
  center.y -= h * (e.low ? 0.014 : 0.098);
  // Frame the hands during the catch, then move closer as the body
  // folds. Tie the move to physical time so single-frame seeks match.
  const follow = smooth((age - 0.29) / 1.04);
  const giant = smooth((h - 28) / 15);
  const lean = smooth((age - 0.08) / 0.51) * (1 - smooth((age - 0.67) / 0.56));
  if (site === 0 && !e.low) center.y += h * lean * 0.048;
  const dropped = 1 - smooth((center.y / h - 0.13) / 0.39);
  center.y = Math.max(h * 0.079, center.y);
  if (site === 2) center.x *= e.low ? 0.93 : 0.62 + 0.31 * follow;
  // Swing into the avenue while the body drops. The two largest
  // silhouettes reach beyond the corner at the end of the street.
  const aisle = 0.34 * (1 - follow) - 0.31 * follow * smooth((h - 22) / 4);
  // The long counterarm swings directly toward the roof camera.
  // Track the palm through its arc, then hold it in the foreground.
  let arc = 0,
    dip = 0;
  const reach = site === 0 && e.id === "beast";
  if (reach && body) {
    const drop = smooth((age - 1.17) / 1.04);
    arc = (0.42 - 0.09 * drop) * wide * smooth((age - 0.1) / 1.3);
    dip = 0.19 * wide * drop;
    center.lerp(body.arms[0].palm.p, (0.21 + 0.26 * drop) * wide * smooth((age - 0.37) / 0.95));
  }
  const yaw = stage.yaw + (site === 2 ? aisle : site === 1 ? (e.h > 36 ? 0.51 : 0.02) : arc);
  const pitch = clamp(
    (site === 2 ? 0.29 + dropped * 0.74 : 0.21 + dropped * 0.21 + giant * follow * 0.51) +
      stage.pitch +
      dip +
      (e.low ? 0.118 : 0),
    -0.27,
    1.37,
  );
  const fov = 42 + tall * 7;
  const tan = Math.tan((fov * pi) / 360);
  let distance =
    (h * (e.low ? 1.09 : 1.38) * (1 + (0.48 + 0.36 * dropped + (e.low ? 0.29 : 0)) * tall)) / (2 * tan);
  distance *= 1 - wide * (e.low ? 0.12 : site === 2 ? 0.21 : 0.216) * follow;
  if (body && tall > 0) {
    const right = new V(Math.cos(yaw), 0, -Math.sin(yaw));
    let leftEdge = Infinity,
      rightEdge = -Infinity;
    for (const { p, r } of body.nodes) {
      const x = right.dot(p);
      leftEdge = Math.min(leftEdge, x - r);
      rightEdge = Math.max(rightEdge, x + r);
    }
    const blend = smooth(body.age / 0.48) * tall;
    center.addScaledVector(right, ((rightEdge + leftEdge) * 0.5 - right.dot(center)) * blend);
    // Room for a dangling foot on a very narrow phone. The user's zoom
    // still takes precedence after the automatic composition is chosen.
    const need = ((rightEdge - leftEdge) * 0.58) / (tan * cam.aspect) + h * 0.12;
    distance += blend * Math.max(0, need - distance);
  }
  if (reach) distance *= 1 + (0.23 - 0.19 * smooth((age - 1.24) / 0.9)) * smooth((1.52 - cam.aspect) / 0.51);
  // Show both the strike and the crown while the pressure travels down
  // the tower. Ease back to the Titan as the last masonry lands in frame.
  if (g.tower) {
    const t = g.tower;
    const reveal = 1 - smooth((g.clock - 1.96) / 1.86);
    const top = t.h + t.rise + 1.7;
    const height = Math.max(h * 1.33, top * 1.23);
    const target = new V((g.x + t.x) / 2, top * 0.47, t.z);
    center.lerp(target, reveal * clamp((top - h * 0.96) / 15, 0, 1));
    const span = ((t.x - g.x + t.w * 0.58 + h * 0.4) * 1.23) / cam.aspect;
    distance += reveal * Math.max(0, Math.max(height, span) / (2 * tan) - distance);
  }
  distance /= stage.zoom;
  // Move the orbit up when a nearer roof intervenes, rather than looking
  // through a wall. Check at a spacing finer than the narrowest ridge.
  const x = Math.sin(yaw),
    z = Math.cos(yaw);
  const subjects = body ? [body.chest.p, body.head.p, body.hip.p] : [e.heart];
  if (body && handoff < 1) {
    for (let i = 0; i < subjects.length; i++) subjects[i] = e.heart.clone().lerp(subjects[i], handoff);
  }
  let tilt = pitch;
  // Shorten the horizontal arm as the eye rises, keeping the figure at
  // the same scale even when the orbit has to clear a neighbouring house.
  for (let iter = 0; iter < 5; iter++) {
    const span = distance * Math.cos(tilt);
    cam.position.set(
      center.x + x * span,
      Math.max(1.2, center.y + distance * Math.sin(tilt)),
      center.z + z * span,
    );
    let need = g.district.surface(cam.position.x, cam.position.z, 0.31) + 0.86 - cam.position.y;
    for (const subject of subjects) {
      for (let u = 0.96; u > 0.12; u -= 0.48 / span) {
        const sx = subject.x + (cam.position.x - subject.x) * u,
          sz = subject.z + (cam.position.z - subject.z) * u;
        const y = g.district.surface(sx, sz, 0.15);
        if (!y) continue;
        const margin = y + 0.43 - subject.y - (cam.position.y - subject.y) * u;
        need = Math.max(need, margin / u);
      }
    }
    if (need <= 0 || tilt >= 1.38) break;
    tilt = Math.min(1.38, tilt + clamp(need / distance, 0.003, 0.26));
  }
  cam.up.set(0, 1, 0);
  cam.lookAt(center);
  cam.fov = fov;
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  key.visible = true;
  key.position.set(center.x - 19 * wide, center.y + 28, center.z + 28);
  key.target.position.copy(center);
  return { range: cam.position.distanceTo(center), center };
}
