// On a shuttle turn the outside leg has to arrest the incoming run
// before it can push back the other way. Own only the braking interval.
// Jumps, attacks, hooks and a change of mind always take precedence.
import { clamp, decay, deltaAngle, lerp, smooth, tau } from "../shared.mjs";
import { sprintRate } from "../animation/scout-pace.mjs";
import { bootMarks } from "../animation/scout-marks.mjs";
import { groundResponse } from "./traversal.mjs";

function startTurn(p, f, move, speed, dt) {
  const from = Math.atan2(p.vel.x, -p.vel.z);
  const target = Math.atan2(move.x, -move.z);
  const angle = deltaAngle(from, target);
  if (Math.abs(angle) < 1.91 || Math.abs(deltaAngle(f.yaw, from)) > 0.67) return;
  // Either shoulder can lead a U-turn. Take the one that keeps the
  // advancing foot outside the arc. Commit once, even at the +/-pi seam.
  const side = Math.sin(f.gait) < 0 ? 1 : -1;
  const facing = deltaAngle(f.yaw, target);
  const arc = Math.abs(facing) > 2.97 && facing * side < 0 ? facing + side * tau : facing;
  const step = f.gait / tau + (side < 0 ? 0.5 : 0);
  const phase = step - Math.floor(step);
  const size = smooth((Math.abs(angle) - 1.85) / 1.22);
  const brake = 0.079 + 0.035 * size;
  const reach = clamp((0.975 - phase) * 0.325, 0.025, brake);
  const length = 0.5 * (brake - dt) * speed;
  // Snapshot the point where the ball of the boot takes the load.
  // The heel rises and sweeps around it as the other knee comes through.
  const nose = Math.min(length + 0.186, 0.454 + (1 - phase) * 4.2);
  return {
    side,
    pickup: f.cutback?.drive || 0,
    from: f.yaw,
    target,
    arc,
    age: 0,
    reach,
    brake,
    duration: Math.max(0.18 + 0.064 * size, Math.abs(arc) / 13.6),
    plantX: p.pos.x + nose * Math.sin(from) - 0.079 * side * Math.cos(from),
    plantZ: p.pos.z - nose * Math.cos(from) - 0.079 * side * Math.sin(from),
  };
}

const pace = (p) => 9.6 * p.scout.speed;
function clearToRun(p, f) {
  return (
    !p.swing &&
    !p.intent &&
    !p.ready &&
    !p.land &&
    !p.kick &&
    !p.pass &&
    !f.action &&
    !p.thrust &&
    !p.recoil &&
    !f.footing?.stack
  );
}

// A belt-height cylinder is narrow enough to step around. Choose the
// tangent on the side we are already passing. Measure from the point
// to which the incoming stride will carry the belt under the same
// exponential steering as runGround.
function sidestep(p, move, dt, supply) {
  if (!supply?.collider || supply.spent) return;
  const { x, z, lo, hi, r } = supply.collider;
  const { pos, vel } = p;
  if (pos.y > hi - 0.27 || pos.y + 1.3 < lo || Math.hypot(x - pos.x, z - pos.z) > 4.75) return;
  const grace = coastTime(dt, Infinity);
  const dx = x - pos.x - grace * vel.x,
    dz = z - pos.z - grace * vel.z;
  const mag = Math.hypot(move.x, move.z);
  const along = (dx * move.x + dz * move.z) / mag;
  const across = (dz * move.x - dx * move.z) / mag;
  const clear = r + 0.71;
  if (along <= 0 || Math.abs(across) >= clear) return;
  // When the cylinder is straight ahead, favour the closer tangent
  // to the current line of travel. Avoid an involuntary U-turn.
  const side = across + (move.z * vel.x - move.x * vel.z) / (mag * groundResponse) < 0 ? -1 : 1;
  const bearing = Math.atan2(across * side, along);
  const tangent = Math.asin(Math.min(1, clear / Math.hypot(along, across)));
  const angle = -side * Math.min(tangent - bearing, 1.2) * smooth((4.1 - along) / 1.72);
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const vx = move.x;
  move.x = vx * c - move.z * s;
  move.z = vx * s + move.z * c;
  p.flightState.lane += angle;
}

export function runGround(p, move, dt, supply) {
  const f = p.flightState,
    v = p.vel;
  const ready = clearToRun(p, f) && move.lengthSq() > 0.71;
  const speed = Math.hypot(v.x, v.z);
  if (ready) f.lane = Math.atan2(move.x, -move.z);
  if (ready && !f.cutback && !f.setoff && !f.paceChange && speed < 0.23 && f.run < 0.041 && f.weight < 0.06) {
    const arc = deltaAngle(f.yaw, f.lane);
    if (Math.abs(arc) > 0.35) {
      f.setoff = {
        start: true,
        age: 0,
        arc,
        from: f.yaw,
        target: f.lane,
        duration: 0.089 + Math.abs(arc) * 0.027,
        x: p.pos.x,
        z: p.pos.z,
        side: arc > 0 ? -1 : 1,
      };
    }
  }
  const previous = f.cutback;
  const settled = !previous || (!previous.cancel && previous.age > previous.brake + 0.064);
  const opposite = move.x * v.x + move.z * v.z < -0.27 * speed;
  if (
    ready &&
    settled &&
    opposite &&
    Math.max(f.run, previous?.drive || 0) > 0.68 &&
    f.weight < 0.05 &&
    speed > 6.92 &&
    speed < 10.1 * p.scout.speed
  ) {
    f.cutback = startTurn(p, f, move, speed, dt) || previous;
  }
  const turn = f.cutback;
  if (ready && turn && turn.cancel == null) {
    const change = deltaAngle(turn.target, f.lane);
    if (Math.abs(change) < 0.64) {
      turn.held = true;
      if (turn.age < turn.brake) {
        const scale = Math.max(0, 1 - dt / (turn.brake - turn.age));
        v.x *= scale;
        v.z *= scale;
        return;
      }
    }
  }
  f.running = ready && !turn?.held && speed > 3.15 && speed < 10.1 * p.scout.speed;
  if (f.running && !opposite && !turn && !f.setoff && !f.cadence) sidestep(p, move, dt, supply);
  v.x = lerp(v.x, move.x * pace(p), decay(groundResponse, dt));
  v.z = lerp(v.z, move.z * pace(p), decay(groundResponse, dt));
}

// Distance due to the incoming velocity under exponential steering,
// integrated at the same interval as the game.
function coastTime(dt, horizon) {
  return (-dt * Math.expm1(-groundResponse * horizon)) / Math.expm1(groundResponse * dt);
}

// A brief press can end while the opening foot is still in the air.
// Land that foot first and bring the other one through before turning
// back towards the view. A new move takes control immediately.
export function settleRun(g, dt, input) {
  const p = g.p,
    f = p.flightState,
    cue = f.paceChange;
  let stop = f.gatherStep;
  if (!stop && (!cue?.start || cue.cancel || f.cutback || cue.age >= 0.239 || f.weight >= 0.05)) return;
  const lane = p.view + Math.atan2(input.x || 0, input.z || 0);
  const full = input.x * input.x + input.z * input.z > 0.71;
  const ready =
    !input.dx &&
    p.ground &&
    !p.stun &&
    !p.cable &&
    !p.skate &&
    !p.dash &&
    clearToRun(p, f) &&
    !input.hook &&
    !input.left &&
    !input.right &&
    !input.strike &&
    !input.jump &&
    !input.dash &&
    !input.skill;
  const idle = ready && !input.x && !input.z;
  const opening = f.setoff;
  const redirect =
    ready &&
    full &&
    opening &&
    !opening.cancel &&
    opening.age < 0.145 &&
    Math.abs(deltaAngle(opening.target, lane)) >= 0.54;
  if (!stop && (idle || redirect)) {
    // The controller applies exponential braking. Sum the remaining
    // steps to place the feet around the future belt position.
    const hold = redirect ? 0.069 * smooth((Math.abs(deltaAngle(f.yaw, lane)) - 0.98) / 1.93) : 0;
    const horizon = redirect ? 0.1 + hold : Infinity;
    const time = coastTime(dt, horizon);
    const drive = redirect ? pace(p) * (horizon - time) : 0;
    const marks = bootMarks(p, g.time - dt);
    const first =
      Math.abs(marks[1].lift - marks[0].lift) > 0.023
        ? marks[1].lift > marks[0].lift
          ? 1
          : -1
        : cue.age < 0.073 || cue.age >= 0.169
          ? cue.side
          : -cue.side;
    stop = f.gatherStep = {
      age: 0,
      first,
      marks,
      hold,
      redirect: !!redirect,
      x: p.pos.x + p.vel.x * time + Math.sin(lane) * drive,
      z: p.pos.z + p.vel.z * time - Math.cos(lane) * drive,
      yaw: redirect ? lane : f.yaw + clamp(f.turn * 0.017, -0.32, 0.32),
    };
    if (idle) cue.cancel = cue.age + dt;
    else {
      // Match the incoming stride to the new foothold under load.
      const d = 0.121 + hold,
        push = coastTime(dt, d);
      const dx = p.vel.x * push + pace(p) * Math.sin(lane) * (d - push);
      const dz = p.vel.z * push - pace(p) * Math.cos(lane) * (d - push);
      const distance = Math.hypot(dx, dz);
      const phase = (first < 0 ? 0.5 : 0) + 0.104;
      stop.phase = deltaAngle(f.gait + distance * sprintRate, tau * phase);
    }
  }
  if (!stop) return;
  const held = stop.redirect ? ready && full && Math.abs(deltaAngle(stop.yaw, lane)) < 0.54 : idle;
  if (!held && !stop.release) {
    stop.release = stop.age;
    stop.beltX = p.pos.x;
    stop.beltZ = p.pos.z;
    stop.frame = f.yaw;
  }
  stop.age += dt;
  if (stop.phase && !stop.release) {
    const share = smooth((stop.age - 0.007) / 0.102);
    f.gait += stop.phase * (share - (stop.done || 0));
    stop.done = share;
  }
  const leave = stop.release ?? (stop.redirect ? 0.111 + stop.hold : 0.235);
  const duration = stop.release ? 0.09 : stop.redirect ? 0.077 : 0.143;
  stop.weight = 1 - smooth((stop.age - leave) / duration);
  if (!stop.weight && (stop.redirect || stop.release || stop.age > 1.04)) f.gatherStep = null;
}

export function stepTurn(f, p, dt) {
  if (f.cutback && f.setoff) f.setoff = null;
  const t = f.cutback || f.setoff;
  if (!t || !dt) return;
  t.age += dt;
  if (t.start) t.held = f.lane != null && Math.abs(deltaAngle(t.target, f.lane)) < 0.54;
  if (!t.cancel) {
    if (!t.held || !p.ground || p.stun || p.skate || p.dash || p.cable || p.swing || p.pass) {
      // The jet can already have carried the belt well out of reach.
      // Keep the previous tick's support in the last belt frame.
      t.cancel = t.age;
      t.bearing = f.yaw;
    } else {
      t.beltX = p.pos.x;
      t.beltZ = p.pos.z;
    }
  }
  t.held = false;
  t.fade = t.cancel == null ? 1 : 1 - smooth((t.age - t.cancel) / 0.092);
  if (!t.fade || (!t.cancel && t.age >= t.duration + 0.092)) {
    if (t.start) f.setoff = null;
    else f.cutback = null;
    return;
  }
  // A new input owns steering immediately. Let the loaded knee and
  // shoulders unwind from the last pose without finishing the old arc.
  const a = (t.poseTime = t.cancel ? t.poseTime || 0 : t.age);
  const u = a / t.duration;
  t.face = t.from + t.arc * smooth(t.start && u < 1 ? u + 0.176 * u * (1 - u) : u);
  t.spot = t.from + t.arc * smooth((a + 0.041) / t.duration);
  t.lock = t.cancel ? 0 : 1 - smooth((a - t.duration + 0.014) / 0.082);
  if (t.start) return;
  p.yaw += t.lock * deltaAngle(p.yaw, t.face);
  const carry = t.pickup * (1 - smooth(a / 0.093));
  const push =
    smooth((a - t.brake + 0.029) / 0.087) *
    (1 - smooth((a - t.brake - 0.134) / (t.duration - t.brake - 0.042)));
  t.drive = t.fade * Math.max(carry, push);
  t.load = t.fade * smooth(a / 0.084) * (1 - smooth((a - t.brake - 0.023) / 0.135));
  t.grip = t.fade * smooth(a / t.reach) * (1 - smooth((a - t.brake - 0.052) / 0.074));
  if (!t.restart && !t.cancel && a >= t.brake) {
    // Hand back to the same foot in late stance. A whole-cycle choice
    // prevents a half-step exchange on alternating left and right cuts.
    t.restart = true;
    const toeOff = 0.14 + (t.side < 0 ? 0.5 : 0);
    t.phase = deltaAngle(f.gait, toeOff * tau);
  }
  if (t.phase) {
    const share = smooth((a - t.brake + 0.012) / 0.055);
    f.gait += t.phase * (share - (t.done || 0));
    t.done = share;
  }
}
