import { guardHit } from "./campaign.mjs";
import { defaultScout } from "./scouts.mjs";
import { carriesLanding, followWall, vault } from "./parkour.mjs";
import { brushRibs } from "../world/ribs.mjs";
import { balanceOnCap, landingLoad } from "./foothold.mjs";
import { loadThrust, driveThrust, trimThrust } from "./thrust.mjs";
import { clearRising, slideShoulder, runUp } from "../world/upper-body.mjs";
import { readCut, followCut } from "./follow-cut.mjs";
import { neckLead } from "./pounce.mjs";
import { runGround, stepTurn, settleRun } from "./running.mjs";
import { sprintRate } from "../animation/scout-pace.mjs";
import { sampleFooting } from "../animation/terrain.mjs";
import { V, pi, clamp, sat, lerp, smooth, decay, deltaAngle } from "../shared.mjs";
import { spotStep } from "../animation/spotting.mjs";
import { advanceFlight, strikeDuration } from "./flight.mjs";
import { launch, limit } from "../world/ward.mjs";
import { facing } from "../characters/giant.mjs";
import { beginMove, performMove, resetMoves, tickMoves, cancelApproach } from "./skills.mjs";
import { absorb, balance, loseBalance, resetBalance, pilotMotion } from "../animation/acrobatics.mjs";
import {
  blendTraversal,
  breakLine,
  checkReel,
  dashGas,
  runGear,
  spendGas,
  flightCeiling,
  resetTraversal,
  startSlide,
  steerSlide,
  takeOff,
  trimFlight,
} from "./traversal.mjs";
import { contactFrame, napeSurface, strikeForm, quickWindow } from "./blade.mjs";
import { pinLine, reelPin, settleLines, swing } from "./swing.mjs";
import { gateReel } from "./trial.mjs";
import { livingLegs } from "../animation/stride-contact.mjs";
import { sweepScenery } from "../world/scenery.mjs";
import {
  guidedPoint,
  strikeAxis,
  locatePart,
  reelPart,
  downed,
  proneOpening,
  kneeOpening,
  clearLane,
} from "./zones.mjs";
import { strikeArc, releasePose } from "./pass.mjs";
import {
  attackRange,
  highEntry,
  returningFromCut,
  launchStyle,
  onAttackLine,
  planStrike,
  stepDrive,
  strikeGas,
  powerGas,
} from "./strike-drive.mjs";
import { hitPart } from "../animation/injury.mjs";
import { stopCut } from "./nape.mjs";
import { napeDefense } from "./vulnerability.mjs";
const { sin, cos, abs, atan2, max, min } = Math;
export function pilot(strikes = null) {
  const p = {
    scout: defaultScout,
    pos: launch.clone(),
    vel: new V(),
    yaw: 0,
    view: 0,
    pitch: 0,
    free: false,
    grappleAssist: true,
    hookAssist: true,
    guided: false,
    handSteered: false,
    lookHold: 0,
    health: 100,
    gas: 100,
    ground: true,
    floor: launch.y,
    invuln: 0,
    stun: 0,
    phase: 0,
    air: 0,
    lean: 0,
    dash: 0,
    thrust: null,
    cd: 0,
    reload: 0,
    swing: 0,
    grip: 0,
    hookTime: 0,
    boost: 0,
    cable: "",
    hookDown: false,
    sideKeys: 0,
    side: 1,
    roof: [null, null],
    dir: 1,
    ready: false,
    precision: false,
    strikes,
    driveWindow: false,
    lastStrike: null,
    lastContact: -Infinity,
    firstFocus: 0,
    focus: 0,
    contact: 0,
    dist: 0,
    zone: 0,
    zonePoint: new V(),
    zoneAxis: new V(),
    angle: 0,
    intent: 0,
    barrier: 0,
  };
  resetBalance(p);
  resetMoves(p);
  return p;
}
const eye = new V();
function survey(g, auto) {
  const { p, e, district, assisted } = g;
  const x = p.pos.x - e.pivot.x,
    z = p.pos.z - e.pivot.z;
  p.angle = deltaAngle(e.yaw, atan2(x, z));
  const point = guidedPoint(p, e);
  const height = p.pos.y + 0.92 - point.y;
  p.dist = Math.hypot(p.pos.x - point.x, height, p.pos.z - point.z);
  const direct = p.zone || downed(e);
  const line = assisted && onAttackLine(p, e);
  const reach = attackRange(p, e, direct, line);
  p.driveWindow = line;
  const knee = (p.zone === 1 || p.zone === 2) && p.cable === "titan";
  const descending = height > 0.45 && p.vel.y < -7 && (knee || (p.plunge && p.ready));
  // The line can level out a few ticks before the knee enters reach.
  // Keep the draw on the last metres of that descent, through focus.
  const leveling = knee && p.dist < 5.5 && height > -0.65 && p.vel.y < 1;
  // A running knee can dip just as the reel levels out. On a held
  // first pass let the bank choose the roll instead of making a small
  // step steal the sweep. Keep plunges, steep dives and follow-ups.
  const sweep =
    knee &&
    line &&
    (auto || p.order || p.powerState === "primed") &&
    !p.plunge &&
    !returningFromCut(g) &&
    height < p.dist * 0.5;
  p.divingSlash =
    !sweep &&
    !p.ground &&
    !p.stun &&
    !p.reload &&
    !p.queue &&
    !p.assist &&
    p.dist < 11 &&
    (descending || (p.divingSlash && (leveling || (p.ready && (knee || p.plunge)))));
  if (direct) {
    const front = (p.pos.x - point.x) * p.zoneAxis.x + (p.pos.z - point.z) * p.zoneAxis.z;
    // A tumbling neck can cross the reticle and drop away before the
    // click. Reserve its next 160 ms of travel in focus time plus one
    // 30 Hz frame of scout motion. Close passes still work in midair.
    const travel = e.fall && !p.ready ? 0.16 * e.fall.neck.v.length() : 0;
    const reserve = e.fall && !p.ready ? Math.min(1.16, travel + 0.033 * p.vel.length()) : 0;
    const inRange = p.dist + reserve < reach;
    // Test the projected skin separately. The cable and the aim cue
    // still follow the neck joint during an exposed roll.
    const at = !p.zone && inRange ? napeSurface(e) : point;
    const origin = eye.set(p.pos.x, p.pos.y + 0.92, p.pos.z);
    const active =
      inRange && (p.zone ? !knee || !line || kneeOpening(p, district) : proneOpening(p, e, district, travel));
    p.ready =
      active &&
      // Follow the wrist through Levi's pass. Offer the next blue
      // strike only once his blades have actually opened the knee.
      !(g.story?.team==="arm" && p.zone>=3 && p.zone<=4) &&
      !!e.hp &&
      !p.stun &&
      !p.reload &&
      !(e.refractory?.[p.zone] > 0) &&
      (front > 0.04 || (!p.zone && e.nape.y > e.pivot.y && p.pos.y > point.y - 1)) &&
      // A rising neck can skim a wall. The open ray excludes its
      // endpoint, but the blade still needs room at the contact itself.
      (p.zone || district.surface(at.x, at.z, 0.085) < at.y) &&
      origin.distanceTo(at) + reserve < reach &&
      clearLane(district, origin, at) &&
      (at === point ||
        (district.surface(point.x, point.z, 0.085) < point.y && clearLane(district, origin, point)));
    p.precision = p.ready && p.dist < 2.83 && (front > p.dist * 0.64 || !p.zone);
    return;
  }
  // Hysteresis keeps the prompt stable when a crouching target suddenly lifts its head.
  const flank = line ? (e.normal ? 2.04 : e.low ? 1.59 : 1.46) : e.low ? 1.92 : 2.07;
  p.ready =
    e.hp > 0 &&
    !napeDefense(e, p) &&
    // A late dive can start inside normal cutting range. Give the cable
    // time to lift the hips before opening the strike window.
    !(p.order?.liftUntil && p.order.high && height < 9) &&
    p.stun === 0 &&
    p.reload === 0 &&
    p.dist < reach &&
    abs(p.angle) > flank - (p.ready ? 0.093 : 0) &&
    (!line || clearLane(district, eye.set(p.pos.x, p.pos.y + 0.92, p.pos.z), point, 0.22));
  p.precision = p.ready && abs(p.angle) > 2.66 && p.dist < 3.48 + e.h * 0.014;
}
// A target can crouch or pull the nape away when its chest folds.
// During Quick Strike or a paired cut, take up slack as the far shoulder clears.
// The reel already follows the walk, so measure the neck in root space.
// Leave ordinary sway alone and bound the extra draw to less than a
// metre. Entry still requires the normal range and angle checks.
function reelAllowance(e, line, rad, dt) {
  const crouch = 1 - smooth(((e.pivot.y - e.pos.y) / e.h - 0.79) / 0.035);
  const x = e.pivot.x - e.pos.x,
    z = e.pivot.z - e.pos.z;
  const loss =
    line.anchorX != null && dt > 0 ? ((line.anchorX - x) * rad.x + (line.anchorZ - z) * rad.z) / dt : 0;
  line.anchorX = x;
  line.anchorZ = z;
  return max(crouch * min(0.74, e.h * 0.034), clamp((loss - 2.5) * 0.13, 0, 0.92));
}
function hook(g, p, e, input, dt) {
  const { pos, vel } = p;
  let x = pos.x - e.pivot.x,
    z = pos.z - e.pivot.z;
  const r = max(0.01, Math.hypot(x, z)),
    rad = new V(x / r, 0, z / r),
    tangent = new V(z / r, 0, -x / r);
  // Sliding past the neck reverses which shoulder is closest. One held
  // bank should not ask for another full lap after every cut. Centre
  // the stick or change sides at any time to start a new bank.
  const steering = g.assisted && p.aim?.bank === Math.sign(input.x) && Math.abs(input.x) > 0.2 ? 0 : input.x;
  if (p.cable !== "titan") {
    p.hookTime = 0;
    p.hookDistance = p.dist;
    p.cable = "titan";
    p.dir = steering ? Math.sign(steering) : abs(p.angle) < 0.24 ? p.side : Math.sign(p.angle);
    p.side = -p.dir;
    g.emit("grapple");
  }
  p.hookTime += dt;
  if (abs(steering) > 0.42) p.dir = Math.sign(steering);
  if (p.zone || downed(e)) {
    if (p.order) p.order.high = false;
    return reelPart(g, p, e, input, dt);
  }
  const rear = smooth((abs(p.angle) - 1.67) / 1.16);
  // Build height on the incoming cable. Leave a broad shoulder to
  // bank around, then use the stored height for the actual strike.
  // A deliberate steering input spends the line on a direct entry.
  if (p.order?.high) {
    // Space + strike spends forward input on speed, keeping the selected
    // dive. Banking, braking or a target change can still interrupt it.
    const { liftUntil } = p.order;
    const expired = liftUntil ? g.total > liftUntil : p.hookTime > 2.35;
    if (expired || !highEntry(g, p.hookDistance, steering, liftUntil ? 0 : input.z)) p.order.high = false;
  }
  const climb = p.order?.high;
  const radius = climb
    ? 11.6 + min(2.6, e.h * 0.082)
    : lerp(e.h * (e.low ? 0.258 : 0.246) + 2.42, e.low ? 3.09 : 2.78 + e.h * 0.053, rear);
  const followNeck =
    p.queue && (p.scout.move === "strike" || (p.scout.move === "crosscut" && !p.queue.second && e.hp > 1));
  const excess = r - radius + (followNeck && !e.low ? rear * reelAllowance(e, p.queue, rad, dt) : 0);
  const near = 1 - smooth((excess - 1.5) / 25);
  const cruise = (1 + input.z * 0.19) * (1 + 0.25 * (g.swarm?.ranks[1] || 0));
  const speed = (p.boost > 0 ? 52 : 34) * cruise * p.scout.speed;
  const rate = lerp(2.53, 0.59, rear);
  const desiredSide = near * min(r * rate, 22.5) * p.dir * cruise;
  const desired = -clamp(excess * (excess > 0 ? 4.25 : 12), -22, speed);
  const wish = rad.multiplyScalar(desired).addScaledVector(tangent, desiredSide);
  wish.addScaledVector(e.vel, near * 0.81);
  const correction = decay(near > 0.66 ? 13 : 7.1, dt);
  vel.x = lerp(vel.x, wish.x, correction);
  vel.z = lerp(vel.z, wish.z, correction);
  // Rise on the way in. Near the anchor use the swing's momentum to clear the shoulder.
  let target = e.nape.y - 0.94 + sin(min(1, p.hookTime / 1.32) * pi) * 2.43;
  target += (1 - rear) * near * (e.low ? 2.88 : 1.48);
  if (g.assisted && e.id === "beast" && !p.queue && !p.assist)
    target += 0.46 * smooth((abs(p.angle) - 1.45) / 0.72);
  if (e.low) target += rear * 1.69 + near * neckLead(e, 0.155);
  if (r > 13) target = max(target, min(18.5, 4.2 + (r - 11) * 1.41));
  // Holding Dive on a live reel takes the lower line under the arm.
  // Let go to climb again. The roof probes below always have priority.
  if (g.assisted && input.dive && !input.rise && !e.low && !p.queue && !p.assist)
    target -= 5.65 * smooth((26 - p.dist) / 12);
  if (climb) target = min(flightCeiling - 1, e.nape.y + 11.8 + 3.2 * smooth((p.hookDistance - 26) / 15));
  let safe = target;
  if (g.forest) g.district.skirt(pos, vel, p.dir);
  else
    for (let i = 1; i <= 5; i++) {
      let interval = i * 0.084,
        dx = vel.x * interval,
        dz = vel.z * interval;
      safe = max(safe, g.district.surface(pos.x + dx, pos.z + dz, 0.53) + 1.35);
    }
  let lift = clamp((safe - pos.y) * (safe > target ? 8 : 4.32), -26, 39);
  vel.y = lerp(vel.y, lift, decay(9.1, dt));
  p.lean = lerp(p.lean, p.dir * near, decay(7, dt));
}
// A scout is light compared with a falling Titan. Resolve the scout's
// capsule against each link without disturbing the heavier body's motion.
// These contacts can carry or push the scout, but never change hit points.
function crossFallen(g, p, next) {
  const { pos, vel } = p;
  let floor = 0;
  for (const body of g.falls) {
    // Give the finishing pass room to clear the nape.
    if (body.age < 0.12 || body.e.dead > 6.16) continue;
    const { box } = body;
    if (
      next.x < box.min.x ||
      next.x > box.max.x ||
      next.z < box.min.z ||
      next.z > box.max.z ||
      next.y > box.max.y + 0.51 ||
      next.y + 1.9 < box.min.y
    )
      continue;
    for (const c of body.contacts) {
      const dx = next.x - c.at.x,
        dz = next.z - c.at.z,
        r = c.r + 0.29;
      const across = dx * dx + dz * dz;
      if (across >= r * r) continue;
      const skin = Math.sqrt(r * r - across);
      const top = c.at.y + skin - 0.29;
      if (pos.y > top - (p.ground ? 0.53 : 0.34) && skin > r * 0.39) {
        floor = max(floor, top);
        continue;
      }
      const dy = clamp(c.at.y, next.y + 0.29, next.y + 1.51) - c.at.y;
      if (dy * dy + across >= r * r) continue;
      const length = Math.sqrt(across);
      const nx = length > 1e-5 ? dx / length : 1,
        nz = length > 1e-5 ? dz / length : 0;
      const push = min(0.29, Math.sqrt(r * r - dy * dy) - length);
      const x = next.x + nx * push,
        z = next.z + nz * push;
      if (g.district.surface(x, z, 0.29) > max(pos.y, next.y) + 0.27) continue;
      next.x = x;
      next.z = z;
      const carry = lerp(c.a.v.x, c.b.v.x, c.t) * nx + lerp(c.a.v.z, c.b.v.z, c.t) * nz;
      const closing = vel.x * nx + vel.z * nz - clamp(carry, -12, 12);
      if (closing < 0) {
        vel.x -= nx * closing;
        vel.z -= nz * closing;
      }
    }
  }
  return floor;
}
const sceneryEnd = new V(),
  incoming = new V();
const bearing = { support: null };
function collision(g, p, e, dt, cutting = false, forward = false) {
  let { pos, vel } = p;
  let x = pos.x + vel.x * dt,
    z = pos.z + vel.z * dt,
    y = pos.y + vel.y * dt;
  // Sweep both horizontal axes separately so that glancing contacts slide.
  let old = p.floor,
    step = p.ground ? 0.55 : 0.29;
  let wallX = g.district.surface(x, pos.z, 0.29),
    wallZ = g.district.surface(pos.x, z, 0.29);
  if (g.district.trunks) {
    const slide = g.district.slide(pos, vel, x, z);
    if (slide) [x, z] = slide;
  } else if (wallX > max(pos.y, y) + step) {
    x = pos.x;
    vel.x = 0;
  }
  if (!g.district.trunks && wallZ > max(pos.y, y) + step) {
    z = pos.z;
    vel.z = 0;
  }
  if (g.district.surface(x, z, 0.29) > max(pos.y, y) + step) {
    x = pos.x;
    z = pos.z;
    vel.x = vel.z = 0;
  }
  p.brush = 0;
  for (const obstacle of g.swarm?.units || (e ? [e] : [])) {
    if ((cutting && obstacle === e) || !obstacle.hp || obstacle.fall) continue;
    if (obstacle.normal && !cutting) {
      sceneryEnd.set(x, y, z);
      brushRibs(p, obstacle, sceneryEnd, dt);
      ({ x, y, z } = sceneryEnd);
    }
    if (!obstacle.pose.rise && y >= obstacle.pos.y + obstacle.h * (obstacle.low ? 0.58 : 0.862)) continue;
    if (y < obstacle.pos.y + obstacle.h * 0.61) {
      sceneryEnd.set(x, y, z);
      livingLegs(p, obstacle, sceneryEnd);
      x = sceneryEnd.x;
      z = sceneryEnd.z;
      if (!obstacle.pose.rise && y + 1.45 < obstacle.pos.y + obstacle.h * (obstacle.low ? 0.141 : 0.414))
        continue;
    }
    if (obstacle.pose.rise) {
      sceneryEnd.set(x, y, z);
      clearRising(obstacle, sceneryEnd, dt);
      ({ x, y, z } = sceneryEnd);
      continue;
    }
    if (!g.trial) {
      sceneryEnd.set(x, y, z);
      slideShoulder(p, obstacle, sceneryEnd, dt);
      ({ x, y, z } = sceneryEnd);
    }
    if (obstacle.low) {
      if (y > obstacle.h * 0.33 || y + 0.95 < obstacle.heart.y - obstacle.h * 0.13) continue;
      // The Jaw's back is horizontal. In a tucked exit the knees clear
      // its ribs before the nominal (standing) boot height does.
      const rib = obstacle.model.profile.body[2] * obstacle.model.scale * obstacle.model.root.scale.y;
      if (p.glide && obstacle === e && y + 0.94 * smooth(p.glide * 5) > obstacle.heart.y + rib * 0.57 + 0.32)
        continue;
    }
    // On a low hammer swing the shoulder can move several metres away
    // from the hips. Follow the rib cage into the neck during a move
    // and as the scout leaves the cut. Using the standing cylinder
    // immediately after hit-stop kicked her out of a clear exit.
    const chest = obstacle.heart,
      neckJoint = obstacle.pivot;
    const leaving = p.pass?.move ? 1 : smooth(p.glide * 5);
    const upper = !obstacle.low && obstacle === e && leaving && neckJoint.y > chest.y + 0.15;
    const neck = upper
      ? leaving * smooth((y + 0.92 - chest.y) / (neckJoint.y - chest.y))
      : !obstacle.low
        ? (p.pass?.move ? 1 : smooth(p.glide * 3)) * smooth((y / obstacle.h - 0.68) / 0.156)
        : 0;
    let c = obstacle.low
        ? chest
        : upper
          ? obstacle.pos
              .clone()
              .lerp(chest, leaving * smooth((y + 0.92 - chest.y) / (obstacle.h * 0.145) + 1))
              .lerp(neckJoint, neck)
          : neck
            ? obstacle.pos.clone().lerp(neckJoint, neck)
            : obstacle.pos,
      dx = x - c.x,
      dz = z - c.z,
      h = max(0.001, Math.hypot(dx, dz));
    let width = obstacle.h * (obstacle.low ? 0.135 : 0.092 - neck * 0.05) + 0.22;
    if (h < width) {
      let a = c.x + (dx * width) / h,
        b = c.z + (dz * width) / h;
      if (g.district.surface(a, b, 0.29) <= y) {
        runUp(p, obstacle, dx / h, dz / h, y + 0.96);
        x = a;
        z = b;
      }
    }
  }
  let support = 0;
  if (g.falls.length) {
    const next = new V(x, y, z);
    support = crossFallen(g, p, next);
    x = next.x;
    z = next.z;
  }
  let radius = Math.hypot(x, z);
  if (radius > limit) {
    x *= limit / radius;
    z *= limit / radius;
    let d = (x * vel.x + z * vel.z) / limit;
    if (d > 0) {
      vel.x -= (x * d) / limit;
      vel.z -= (z * d) / limit;
    }
    if (g.district.treeAt?.(x, z, 0.29)) {
      x = pos.x;
      z = pos.z;
    }
  }
  sceneryEnd.set(x, y, z);
  const floor = sweepScenery(g.district, p, sceneryEnd);
  ({ x, y, z } = sceneryEnd);
  // A moving limb or a piece of cargo must not eject us through a wall
  // or hoist us to the top of a neighbouring trunk.
  if (g.district.surface(x, z, 0.29) > max(pos.y, y) + step || Math.hypot(x, z) > limit + 0.001) {
    x = pos.x;
    z = pos.z;
    y = min(y, max(pos.y, pos.y + vel.y * dt));
    vel.x = vel.z = 0;
  } else support = max(support, floor);
  const moving = g.district.collapsing?.size;
  bearing.support = null;
  p.surface = g.district.surface(x, z, 0.29, bearing);
  p.floor = max(support, p.surface);
  // A dropping roof can take the support away faster than gravity can
  // move the scout. Disable the forgiving walking snap on that surface.
  // While the soles are touching, use speed relative to the moving deck.
  const deck = moving && p.surface >= support ? bearing.support : null;
  const sink = deck?.crush ? deck.crush * (deck.rise ? (p.surface - deck.h) / deck.rise : 1) : 0;
  const grounded =
    y <= p.floor ||
    (!sink &&
      vel.y <= 0 &&
      (y <= p.floor + 0.018 || (p.ground && old - p.floor < 0.46 && y < p.floor + 0.41)));
  if (grounded) {
    const speed = max(0, -vel.y - sink);
    const impact = !p.ground || p.deckSpeed > sink + 8;
    const carry =
      impact &&
      g.assisted &&
      forward &&
      !cutting &&
      !sink &&
      !p.cable &&
      !p.jet &&
      !p.kick &&
      !p.queue &&
      !p.assist &&
      !p.swing &&
      !p.dash &&
      carriesLanding(vel, speed, p.floor) &&
      vel.x * Math.sin(p.view) - vel.z * Math.cos(p.view) > 13 &&
      p.floor === p.surface;
    if (carry && vault(g, p, x, z, bearing.support)) {
      p.ground = false;
      p.deckSpeed = 0;
      pos.set(x, p.floor, z);
      return;
    }
    const slide = impact && (p.plunge || p.braking || carry) && startSlide(g, p, speed, new V(x, p.floor, z));
    if (slide && !p.plunge) p.rollOut = 0.34;
    if (impact && !slide) {
      const load = landingLoad(p, p.surface >= support && bearing.support, speed);
      if (load > 8) absorb(g, load, x, p.floor, z);
    }
    vel.y = -sink || 0;
    y = p.floor;
  } else if (y > flightCeiling) {
    y = flightCeiling;
    vel.y = min(0, vel.y);
  }
  p.deckSpeed = grounded ? sink : 0;
  p.ground = grounded;
  pos.set(x, y, z);
}
export function hurt(g, loss, kick) {
  let p = g.p;
  if (p.invuln > 0 || !p.health || guardHit(g, loss)) return false;
  if (g.practice) loss = Math.min(loss, p.health - 1);
  if (loss >= p.health) p.releaseMotion = pilotMotion(p);
  p.health = max(0, p.health - loss);
  p.stun = 0.32;
  p.invuln = 1.31;
  p.grip = 0.38;
  breakLine(p);
  resetTraversal(p);
  p.ready = false;
  p.intent = 0;
  loseBalance(p, kick);
  cancelApproach(p);
  p.vel.copy(kick);
  p.vel.y = max(7, kick.y);
  g.emit("hurt", p.pos, loss);
  g.combo = 0;
  return true;
}
export function fly(g, input, dt) {
  g.p.flightState.assisted = !!(g.assisted || g.trial?.practice);
  g.p.flightState.running = false;
  g.p.flightState.lane = null;
  if (dt) settleRun(g, dt, input);
  steer(g, input, dt);
  stepTurn(g.p.flightState, g.p, dt);
  settleLines(g);
  followWall(g, input, dt);
  cameraHeading(g, input, dt);
  blendTraversal(g.p, dt);
  advanceFlight(g.p, g.e, dt, g.district, input);
  spotStep(g.p, g.e, input, dt);
  sampleFooting(g.p, g.district, dt, input);
}
// Free look stays manual until a new line is held without camera input.
// Keep the bearing after the line breaks so the player can turn from the
// current sight line, with no snap back to the heading before launch.
function cameraHeading(g, input, dt) {
  const { p, e } = g;
  const wounded = readCut(g, input, dt);
  if (!p.free || !e) {
    p.guided = p.handSteered = false;
    return;
  }
  // The cables retract briefly after a cut. Holding the same hook keeps
  // the subject in frame through recovery, without recentering on release.
  const recovering = input.hook && p.hooked === e && p.grip > 0 && p.gas > 0 && !p.stun;
  const trackFall = recovering && !!e.fall?.temporary;
  const linked = p.cable === "titan" || !!p.pass || recovering || !!wounded;
  // A turn on the trigger frame is part of aiming. Only steering after
  // attachment takes manual control for the rest of this cable.
  if (!linked || input.acquired) p.handSteered = false;
  if (input.dx || input.dy) {
    p.lookHold = 0.46;
    if (linked && !input.acquired) p.handSteered = true;
  } else p.lookHold = max(0, p.lookHold - dt);
  // Record the pilot's aim even with camera follow switched off.
  p.guided = p.hookAssist && linked && !!e.hp && !p.handSteered && !p.lookHold;
  if (!p.guided) return;
  const point = wounded || (trackFall ? e.heart : guidedPoint(p, e));
  const blend = wounded || p.zone || downed(e) ? 1 : 0.34;
  const x = lerp(e.pivot.x, point.x, blend) - p.pos.x;
  const z = lerp(e.pivot.z, point.z, blend) - p.pos.z;
  const y = lerp(e.pivot.y, point.y, blend) - p.pos.y - 1.5;
  const yaw = atan2(x, -z);
  const pitch = clamp(atan2(y, Math.hypot(x, z)), -0.96, 1.06);
  // In a crowd, snapping the heading to the dying Titan can carry the
  // next hook past the rest of the wave. Keep following the swing.
  if (p.ready && !p.driveWindow && !g.swarm) {
    p.view += deltaAngle(p.view, yaw);
    p.pitch = pitch;
  } else {
    p.view += clamp(deltaAngle(p.view, yaw) * decay(14, dt), -6.5 * dt, 6.5 * dt);
    p.pitch = lerp(p.pitch, pitch, decay(9, dt));
  }
}
function steer(g, input, dt) {
  const { p, e } = g,
    { pos, vel } = p;
  if (!p.dash || p.pass || p.stun) p.thrust = null;
  const sideKeys = (input.left ? 1 : 0) | (input.right ? 2 : 0);
  const sidePress = sideKeys & ~p.sideKeys;
  p.sideKeys = sideKeys;
  balance(p, dt);
  for (let k of ["invuln", "stun", "cd", "dash", "reload", "grip", "boost", "intent", "barrier"])
    p[k] = max(0, p[k] - dt);
  if (p.swing > 0) {
    p.swing += dt / 0.39;
    if (p.swing >= 1) p.swing = 0;
  }
  if (!g.trial) {
    tickMoves(g, input, dt);
    if (p.queue) p.zone = 0;
    locatePart(p, e);
  }
  if (p.perch) {
    // Before the first input, follow the crouch down past the lip of
    // the launch terrace. Keep the pitch the player actually saw when
    // they take over. Never reacquire the shot after they have aimed.
    if (
      input.dx ||
      input.dy ||
      input.x ||
      input.z ||
      input.look ||
      input.hook ||
      input.skill ||
      input.left ||
      input.right ||
      input.jump ||
      input.pin ||
      input.dash ||
      input.strike ||
      p.stun ||
      !p.ground ||
      !p.grappleAssist ||
      !p.hookAssist
    )
      p.perch = false;
    else if (p.free) {
      const distance = Math.hypot(e.face.x - p.pos.x, e.face.z - p.pos.z);
      const tilt = atan2(e.face.y + neckLead(e, 0.095) - p.pos.y - 0.65, max(1.9, distance));
      p.pitch = lerp(p.pitch, clamp(tilt, -1.14, 0.36), decay(e.smash ? 15 : 6, dt));
    }
  }
  if (p.free) {
    p.view += input.dx;
    p.pitch = clamp(p.pitch + input.dy, -1.14, 1.15);
  }
  p.lineBrake = 0;
  if (p.pass?.move) {
    performMove(g, dt, collision, survey);
    return;
  }
  if (p.pass) {
    const pass = p.pass;
    pass.age += dt;
    if (pass.drive) stepDrive(g, pass);
    const point = pass.direct && !pass.zone ? napeSurface(e, pass) : guidedPoint(p, e);
    const { target, aim, intended, blocked, done } = strikeArc(g, pass, point, dt);
    vel
      .copy(target)
      .sub(pos)
      .multiplyScalar(1 / dt);
    // As a Titan stands, limit the lunge relative to the moving nape.
    // The neck itself can travel faster than the Scout's speed limit.
    if (pass.direct && !pass.zone && e.pose.rise) vel.sub(pass.drift).clampLength(0, 60).add(pass.drift);
    else vel.clampLength(0, 60);
    collision(g, p, e, dt, true);
    if (pass.drive)
      p.dist = eye
        .copy(pos)
        .setY(pos.y + 0.92)
        .distanceTo(point);
    p.yaw += deltaAngle(p.yaw, atan2(point.x - pos.x, pos.z - point.z)) * decay(21, dt);
    p.air = p.ground ? 0 : 1;
    if (done) {
      const sealed =
        blocked ||
        (pass.low &&
          !pass.zone &&
          e.fall &&
          (g.district.surface(point.x, point.z, 0.085) >= point.y ||
            !clearLane(g.district, eye.set(pos.x, pos.y + 0.92, pos.z), point)));
      const obstructed =
        pass.direct && (Math.abs(intended - pos.y) > 0.21 || Math.hypot(pos.x - aim.x, pos.z - aim.z) > 0.2);
      const screened = pass.drive && !clearLane(g.district, eye.set(pos.x, pos.y + 0.92, pos.z), point);
      if (sealed || screened || pos.distanceTo(aim) > (pass.drive ? 0.19 : 1.24) || obstructed) {
        if (pass.direct || pass.drive) {
          p.grip = 0.1;
          p.invuln = Math.min(0.102, p.invuln);
        }
        p.pass = null;
        p.precision = false;
        p.reload = 0.28;
        vel.clampLength(0, 22);
        g.emit("guard", null, 0, sealed ? "wall" : "");
        return;
      }
      pass.contact = point.clone();
      p.finishedPass = pass;
      if (!pass.zone) p.glide = 0.36;
      vel.copy(pass.exit);
      p.pass = null;
      const landed = pass.zone ? hitPart(g, pass) : g.critical(pass.crit, pass.speed, pass);
      if (landed) {
        if (pass.drive) {
          p.lastStrike = pass.drive.name;
          p.lastContact = g.time;
          // Swarm can offer a fresh hook before the next blade swing.
          p.grip = g.swarm?.alive && !e.hp ? g.next : pass.drive.recovery;
          p.reload = pass.drive.rearm;
          p.invuln = 0.29;
        }
        // A side swing already in progress keeps its recovery. It must not
        // catch the same rooftop again simply because Q or E is still down.
        p.afterCut = !input.left && !input.right && !input.pin;
        if (g.assisted && p.aim && Math.abs(input.x) > 0.42) p.aim.bank = Math.sign(input.x);
        pass.follow = releasePose(g, pass);
        followCut(g, pass);
      }
    }
    return;
  }
  if (e) survey(g, input.auto);
  // Leave 200 ms for an early assisted press. The target still has to
  // enter the same blue window and the player still needs one press per cut.
  if (e && input.strike && p.stun === 0) p.intent = g.assisted && p.cable === "titan" ? 0.304 : 0.24;
  if (!p.free && e) {
    const point = p.zone && (p.aim?.source !== "aim" || p.hooked || p.ready) ? p.zonePoint : e.pivot;
    let look = atan2(point.x - pos.x, pos.z - point.z);
    p.view += deltaAngle(p.view, look) * decay(12, dt);
  }
  const f = new V(sin(p.view), 0, -cos(p.view)),
    r = new V(-f.z, 0, f.x);
  const move = f.clone().multiplyScalar(input.z).addScaledVector(r, input.x).clampLength(0, 1);
  if (input.dash && !p.stun && !p.cd && p.gas >= dashGas) {
    const lateral = input.burst === "left" ? -1 : input.burst === "right" ? 1 : 0;
    const directed = !!input.burst || move.lengthSq() > 0.25;
    const assisted = g.trial && !directed && input.hook;
    const vec = lateral
      ? r.clone().multiplyScalar(lateral)
      : assisted
        ? g.trial.axis.clone()
        : directed
          ? move.clone().normalize()
          : p.cable
            ? r.clone().multiplyScalar(p.dir)
            : f.clone();
    p.invuln = max(0.39, p.invuln);
    p.thrust = null;
    p.powerState = "";
    p.dash = 0.173;
    p.cd = 0.89 / p.scout.agility;
    p.boost = 0.31;
    // A neutral dodge on a taut rear line follows the arc under tension.
    // A straight burst here can overshoot a small target by a full orbit.
    // Explicit directional dashes keep their full travel.
    if (!p.zone && !directed && p.cable === "titan" && abs(p.angle) > 2.12 && p.dist < 8.2 && e.hp) {
      const rear = e.nape.clone().addScaledVector(facing(e.yaw), -2.38);
      rear.y = e.nape.y - 0.72;
      const slip = rear.sub(pos).multiplyScalar(4.83).clampLength(0, 32);
      vel.lerp(slip.addScaledVector(vec, 5.1), 0.9);
    } else {
      const tilt = assisted
        ? Math.asin(clamp(vec.y, -1, 1))
        : p.free && !p.cable && (!directed || input.z > 0.35)
          ? p.pitch
          : 0;
      if (assisted) vec.setY(0).normalize();
      vec.multiplyScalar(cos(tilt));
      vec.y = sin(tilt);
      const exit = vel.clone().lerp(vec.multiplyScalar(40), 0.81);
      if (p.ground || tilt > -0.12) exit.y = max(exit.y, 6.8);
      // Keep the direct pitch boost, timed gates and close combat
      // responsive. The curved impulse is for a directional dodge or
      // a kick along a rooftop line.
      const aimed = !directed && !p.cable;
      if (input.burst === "back") {
        // Flare over the harness. Scrub speed without a 180-degree snap.
        exit.copy(vel).multiplyScalar(0.13);
        exit.y = 10.5;
        loadThrust(p, exit, input.burst);
      } else if (input.burst === "forward") {
        // Follow the tight turn or the next gate, even if the camera
        // is facing the inside of the arc.
        const along = g.trial?.axis ?? (vel.lengthSq() > 64 ? vel : f);
        exit.copy(along).setLength(43);
        exit.y = clamp(exit.y, -6, 16);
        loadThrust(p, exit, input.burst);
      } else if (aimed || g.trial || p.cable === "titan" || p.ready || input.jump) vel.copy(exit);
      else loadThrust(p, exit);
    }
    spendGas(g, dashGas);
    g.emit("dash", pos);
  }
  driveThrust(p, dt);
  takeOff(g, input, dt);
  const canHook = p.grip === 0 && !p.stun && p.gas > 0;
  const cable =
    canHook && (g.trial ? input.hook : e.hp > 0 && ((input.hook && p.hooked === e) || p.queue || p.assist));
  pinLine(g, input, canHook);
  if (g.trial && !cable && p.roof[0] === g.trial.nodes[0]) breakLine(p);
  const roof = canHook && !cable && (input.left || input.right || p.pin);
  // The two sockets on a gate share the roof-line slots. Preserve them
  // until a crossing or release, just as we do with a real anchor.
  if (!roof && !(g.trial && cable)) p.roof.fill(null);
  const incomingSpeed = p.vel.length();
  const swinging = roof && !p.pin && swing(g, p, input, dt, f, r, sidePress);
  if (!swinging && !p.pin && !cable) {
    p.cable = "";
    p.hookTime = 0;
  }
  if (!p.dash && !p.stun) {
    if (cable) {
      if (g.trial) gateReel(g, p, input, dt);
      else hook(g, p, e, input, dt);
    } else if (p.pin) {
      reelPin(g, p, input, dt, move);
    } else if (!swinging) {
      p.lean = lerp(p.lean, input.x * 0.57, decay(6, dt));
      if (p.ground && p.skate) {
        steerSlide(p, move, dt);
      } else if (p.ground) {
        if (!balanceOnCap(p, move, dt, g.district)) runGround(p, move, dt, g.district.supply);
      } else {
        vel.x *= Math.exp(-0.43 * dt);
        vel.z *= Math.exp(-0.43 * dt);
        vel.addScaledVector(move, 20.6 * dt * p.scout.agility);
      }
    }
  }
  if (!p.cable || p.stun) vel.y -= 23 * dt;
  trimFlight(p, dt);
  checkReel(p, input, incomingSpeed, dt);
  runGear(g, dt);
  vel.clampLength(0, p.dash ? 60 : 51);
  if (p.thrust) incoming.copy(p.vel);
  collision(g, p, e, dt, false, input.z > 0.35 && !input.hook && !input.rise && !input.jump);
  if (p.thrust) trimThrust(p, incoming);
  let speed = vel.length();
  p.phase += speed * dt * sprintRate;
  p.air = lerp(p.air, p.ground ? 0 : 1, decay(10, dt));
  let facingYaw = p.view;
  const balancing = p.ground && p.flightState.footing?.stack && move.lengthSq() < 0.001;
  if (speed > 2.1 && abs(vel.x) + abs(vel.z) > 1.3 && !balancing) facingYaw = atan2(vel.x, -vel.z);
  // Keep a free-air strike on course when the current selection is
  // behind the scout. An actual pass always has authority over aim.
  const airCut = p.flightState?.action?.flying && !p.pass && !p.ground && p.dist > 8;
  if (e && (p.ready || (p.swing && !airCut) || p.dist < 5)) {
    const point = guidedPoint(p, e);
    facingYaw = atan2(point.x - pos.x, pos.z - point.z);
  }
  if (!p.stun) {
    const aiming = p.cable || p.ready || p.swing || p.dash || move.lengthSq() > 0.02;
    const settle = p.land && !aiming ? smooth((p.land / p.impactDuration - 0.41) / 0.56) : 1;
    const turn = deltaAngle(p.yaw, facingYaw) * decay(14, dt);
    const limit = (aiming || (!p.land && !p.dropAge && !p.recoil) ? 44 : 8.3) * dt;
    const release = balancing && !aiming && p.land ? smooth((p.land / p.impactDuration - 0.78) / 0.22) : 1;
    const pace = balancing && !aiming ? Math.min(limit, 6.1 * dt) : limit;
    p.yaw += release * settle * clamp(turn, -pace, pace);
  }
  if (!e) return;
  survey(g, input.auto);
  const special = beginMove(g);
  const quickStrike = special === "strike";
  if (special && !quickStrike) return;
  if (p.ready) {
    p.contact += dt;
  } else {
    p.contact = 0;
    if (p.dist > 8) p.focus = 0;
  }
  if (
    (p.intent || quickStrike) &&
    p.reload === 0 &&
    !p.stun &&
    (p.ready || p.intent < 0.104 || p.dist > (p.driveWindow ? 14 : 9))
  ) {
    p.swing = 0.01;
    p.intent = 0;
    p.reload = 0.37;
    if (p.ready) {
      const aimed = !!(input.strike && input.aimed === e);
      const crit = p.precision || aimed;
      const quick = quickStrike ? quickWindow(p) : !!(input.strike && input.quick === e && !p.zone);
      p.ready = false;
      p.focus = 0;
      p.grip = 0.84;
      p.reload = 0.82;
      p.invuln = 0.83;
      p.pass = {
        start: p.pos.clone(),
        age: 0,
        dir: p.dir,
        crit,
        speed,
        zone: p.zone,
        committed: true,
        auto: !!input.auto,
        crowd: g.swarm?.alive > 1,
        quick,
        quickStrike,
        diving: !!p.divingSlash,
      };
      if (p.zone || downed(e)) {
        p.pass.direct = true;
        p.pass.axis = strikeAxis(p, e);
        if (!p.zone) {
          // Take the opening from the side we're already on. A prone neck
          // is often horizontal, and the ground may be right underneath.
          if (!e.fall) {
            p.pass.axis.copy(pos).sub(e.nape).setY(0);
            if (p.pass.axis.lengthSq() < 0.16) p.pass.axis.copy(p.zoneAxis);
            p.pass.axis.normalize();
          }
          p.pass.low = e.nape.y > e.pivot.y || e.nape.y - p.floor < 1.73 || !!e.fall;
        }
        p.pass.heading = atan2(-p.pass.axis.x, p.pass.axis.z);
        const turn = Math.abs(deltaAngle(p.flightState.yaw, p.pass.heading));
        p.pass.duration = strikeDuration + 0.134 * smooth((turn - 0.87) / 1.72);
      }
      // On broad surfaces reach with a little more of the blade.
      if (!downed(e) && (p.zone || !e.low)) {
        const width = contactFrame(e.model, p.zone).radius * e.model.root.scale.x;
        p.pass.reach = 0.16 * smooth((width - 0.85) / 0.68);
        // Raised shoulders and long, swinging arms can cross the off
        // hand's windup even on a narrow neck. Use the end of the blade.
        if (e.normal && (!p.zone || p.zone >= 3)) p.pass.reach = p.zone === 3 || p.zone === 4 ? 0.24 : 0.19;
      }
      // The assisted reel trades reach for damage. Getting close enough
      // off the line or toppling a boss exposes the full nape. Lock the
      // result at the draw, even if the opponent rises before impact.
      p.pass.power = !!(input.power && input.quick === e && p.driveWindow && !p.zone);
      p.pass.damage = p.driveWindow && !e.normal && !p.pass.direct && !p.pass.power ? 0.5 : 1;
      p.pass.form = strikeForm(p.pass, e);
      p.pass.wide = p.pass.form === "cross" && e.id === "beast";
      p.pass.paired = p.pass.wide || (crit && !(p.pass.direct ? p.pass.low : e.low));
      p.pass.launch = launchStyle(p, p.pass, input);
      if (p.driveWindow) {
        planStrike(g, p.pass, input, guidedPoint(p, e));
        p.grip = p.reload = p.pass.duration + 0.29;
        p.invuln = p.pass.duration + 0.2;
        g.emit("draw", pos);
      } else {
        p.cable = "";
        g.emit("slash", pos, 0, "", { launch: p.pass.launch });
      }
      if (p.order) {
        p.pass.framing = { motion: p.order.motion };
        p.order = null;
      }
      if (p.pass.launch && !quickStrike) spendGas(g, p.pass.power ? powerGas : strikeGas);
    } else {
      g.emit("slash", pos);
      if (p.zone && e.refractory?.[p.zone] > 0) g.emit("resist", p.zonePoint, p.zone);
      else if (p.dist < 8 && e.hp > 0 && (p.zone || !stopCut(g, e))) g.emit("guard");
    }
  }
}
