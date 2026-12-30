// World units are metres. Fixed substeps keep presses, contacts and the
// time-slowing strike window consistent over different rendering frame rates.
import {
  signalLevi,
  advanceRescue,
  leadScout,
  flyWithLevi,
  watchTrail,
  intercept,
} from "./game/companions.mjs";
import { profile } from "./game/scouts.mjs";
import { missionEvent } from "./game/campaign.mjs";
import { armStrike, manualDive, powerInput, previewStrike } from "./game/strike-drive.mjs";
import { maneuver } from "./game/maneuvers.mjs";
import { makeStyle, groundStyle, trackStyle, cutStyle } from "./game/style.mjs";
import { takeFollowUp } from "./game/openings.mjs";
import { respond } from "./animation/reaction.mjs";
import { registerCut, napeSurface, bladeStop, bladeTime, focusStep, quickWindow } from "./game/blade.mjs";
import { stepBell, breachTime } from "./world/gantry.mjs";
import { placeCanister, refuel } from "./game/supply.mjs";
import { cancelApproach, canUseMove } from "./game/skills.mjs";
import { aimHook } from "./game/grapple.mjs";
import { returnTarget } from "./game/follow-cut.mjs";
import { attachPin } from "./game/swing.mjs";
import { breakLine, releaseGear, swingBrake } from "./game/traversal.mjs";
import { selectPart } from "./game/zones.mjs";
import { assistTarget } from "./game/targeting.mjs";
import { makePractice, lessonContact, practiceFlight, practiceStep } from "./game/training.mjs";
import { openHunt } from "./animation/stances.mjs";
import { clamp } from "./shared.mjs";
import { huntOrder } from "./characters/blueprints.mjs";
import { guardNape, stopCut, sweepTime } from "./game/nape.mjs";
import { pilot, fly } from "./game/scout.mjs";
import { knockDown, followFall } from "./game/knockdown.mjs";
import { facing, giant, horizontal, poseGiant } from "./characters/giant.mjs";
import { startFall, advanceFalls, pendingLanding } from "./animation/fall.mjs";
import { District, spawns } from "./world/ward.mjs";
import { oppose, cancel, counterWindow, guardStrike, releaseAt } from "./game/rival.mjs";
import { setupClash, poseArrival, duel } from "./game/clash.mjs";
import { useForge } from "./game/forge.mjs";
import {
  setupSwarm,
  advanceSwarm,
  finishTransfer,
  rewardCut,
  target,
  select,
  fastestThreat,
} from "./game/swarm.mjs";
import { startShift, advanceShift } from "./game/shift.mjs";
import { setupTrial, beginTrialStep, endTrialStep } from "./game/trial.mjs";
import { Woodland, glade, forestSpawns, clearingStart } from "./world/woodland.mjs";
export const neutral = {
  x: 0,
  z: 0,
  dx: 0,
  dy: 0,
  look: false,
  left: false,
  right: false,
  hook: false,
  strike: false,
  dash: false,
  jump: false,
  rise: false,
  dive: false,
  pin: false,
  heavy: false,
  skill: 0,
  part: 0,
  nape: false,
};
function hookShot(g, input) {
  const { p } = g;
  return (
    (g.assisted && p.grappleAssist && input.hover?.reachable && input.hover.unit === g.e && { titan: g.e }) ||
    (p.grappleAssist && !input.dx && !input.dy && !input.cycle && !input.look && p.preview) ||
    aimHook(g, input.dx, input.dy)
  );
}

// A single press orders one cut on the visible opponent. Borrow the
// ordinary reel until a real opening, leaving a held grapple under the
// player's control. A miss must never turn into a scenery hook.
function attackInput(g, input) {
  const { p, e } = g;
  const cancel =
    !p.grappleAssist ||
    !e?.hp ||
    p.stun ||
    p.pass ||
    p.grip ||
    p.dash ||
    !p.gas ||
    p.queue ||
    p.assist ||
    p.relay ||
    p.counter ||
    g.swarm?.shift ||
    g.swarm?.failure ||
    input.skill ||
    input.jump ||
    input.dive ||
    input.dash ||
    input.tap ||
    input.shift ||
    input.cycle ||
    input.left ||
    input.right ||
    input.pin ||
    input.z < -0.4;
  if (cancel || (input.strike && counterWindow(g, fastestThreat(g)))) {
    p.order = null;
    return;
  }
  if (p.order && (p.hooked !== e || p.order.unit !== e || g.total > p.order.until)) p.order = null;
  if (input.strike && !p.ready && !p.order && !p.intent && !g.freeze && !p.swing) {
    const wired = p.hooked === e && p.cable === "titan";
    const returning = !input.dx && !input.dy && !input.look && returnTarget(g);
    const shot = !wired && !p.cable && (returning ? { titan: e } : hookShot(g, input));
    const unit = wired ? e : shot?.titan;
    if (unit?.hp) {
      // Remember the requested cut, never the movement input. The player
      // can let go immediately and still steer or brake the actual reel.
      const forward = input.cutForward ?? input.z > 0.35;
      const side = input.cutSide ?? Math.abs(input.x) > 0.35;
      const dive = (wired || input.hook || input.cutHook) && unit === e && !side && manualDive(g, input.x);
      p.order = {
        unit,
        until: g.total + 3.6,
        motion: 0,
        forward,
        side,
        liftUntil: dive ? g.total + 1.6 : 0,
        high: dive || (!forward && !side && (!wired || p.dist >= 20)),
      };
      if (!wired) {
        input.hookStart = true;
        input.attackShot = shot;
      }
    }
  }
  if (!p.order) return;
  // Aim on the press. A later mouse movement pans the shot without
  // letting a face or wrist crossing the reticle steal the order.
  if (!input.attackShot) input.hover = null;
  input.hook = true;
  if (!p.ready || !p.driveWindow || g.freeze) input.strike = false;
  else if (!input.strike) input.strike = input.auto = true;
}

// Resolve one shot per press. Holding a live Titan line may continue the
// same fight after a cut; neither a miss nor a kill may target another one.
function fireHook(g, input) {
  const { p } = g;
  const fresh = input.hook && (!p.hookDown || input.hookStart);
  p.hookDown = !!input.hook;
  if (!input.hook) p.hooked = null;
  if (!fresh || !p.gas || p.stun || p.grip || p.pass || g.down || g.swarm?.shift) return;
  // Pressing the trigger during an active move keeps its existing line
  // for the follow-up. It cannot silently select another enemy.
  if (p.cable === "titan" && (p.queue || p.assist) && g.e.hp) {
    if (!p.grappleAssist) return;
    p.hooked = g.e;
    return;
  }
  const shot = input.attackShot || hookShot(g, input);
  breakLine(p);
  cancelApproach(p);
  if (shot?.titan?.hp) {
    if (shot.titan !== g.e) select(g, shot.titan);
    p.hooked = shot.titan;
    input.acquired = true;
  } else if (shot?.anchor) attachPin(g, shot.anchor, true);
  else g.emit("miss", p.pos);
}
export class Run {
  // Interactive runs always start with a steerable view, even without mouse
  // capture. Scripted camera rehearsals can still construct the raw simulation.
  static play(options) {
    const game = new Run({ ...options, assisted: true });
    if (!game.you && !game.p.free) game.toggleLook();
    return game;
  }
  constructor({
    start = 0,
    mode = "hunt",
    night = false,
    rival = -1,
    intro = false,
    splits = null,
    forest = false,
    assisted = false,
    strikes = null,
    practice = "",
    targets = huntOrder,
    story = null,
    scout,
  } = {}) {
    this.practice = makePractice(practice);
    if (this.practice) {
      mode = practice === "air" ? "trial" : "hunt";
      start = 3;
      forest = false;
      night = false;
      splits = null;
      assisted = true;
    }
    this.start = start;
    this.targets = targets;
    this.story = story;
    this.rival = rival;
    this.mode = mode;
    this.assisted = assisted && (mode === "hunt" || mode === "swarm");
    this.forest = mode === "hunt" && forest;
    this.district =
      mode === "trial" ? null : this.forest ? new Woodland(glade) : new District(mode === "clash");
    this.falls = [];
    this.night = night;
    this.p = pilot(strikes);
    this.p.scout = profile(this.practice || mode === "clash" ? null : scout);
    if (this.forest) {
      this.p.pos.copy(clearingStart);
      this.p.surface = this.p.floor = clearingStart.y;
    }
    this.e = null;
    this.events = [];
    this.stones = [];
    this.time = 0;
    this.elapsed = 0;
    this.total = 0;
    this.remaining = night ? 130 : 0;
    this.result = "";
    this.defeated = 0;
    this.score = 0;
    this.style = makeStyle();
    this.streak = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.precise = 0;
    this.counters = 0;
    this.freeze = 0;
    this.next = 0;
    this.hits = 0;
    this.partHits = this.topples = 0;
    this.opening = null;
    this.followUps = this.followPoints = 0;
    this.swings = 0;
    this.arrival = mode === "clash" && intro ? 0 : -1;
    if (mode === "clash") setupClash(this);
    else if (mode === "trial") {
      setupTrial(this, splits);
      this.trial.practice = !!this.practice;
      if (story) this.levi = leadScout(new Run({ mode: "trial" }));
    } else if (mode === "swarm") setupSwarm(this);
    else this.spawn(intro);
    if (!this.you) placeCanister(this);
  }
  emit(type, point, number = 0, id = "", data = null) {
    if (this.practice) lessonContact(this, type);
    if (this.story) missionEvent(this, type, number);
    if (type === "lifeline") {
      this.escape = intercept(this);
      // Use the existing blade recovery so input stays live throughout
      // the single rescue pass, including on low refresh displays.
      bladeStop(this, 52);
    }
    if (type === "hurt" || type === "wave") groundStyle(this.style);
    if (type === "disarm" && number && !this.practice) {
      // Only a blade that actually knocked a guarding hand away qualifies.
      this.style.points += 150;
      this.score += 150;
      data = { ...data, bonus: 150 };
    }
    if (
      this.opening &&
      (type === "guard" ||
        type === "missedMove" ||
        type === "hurt" ||
        type === "deflect" ||
        type === "resist")
    )
      this.opening = null;
    this.events.push({ type, point: point?.clone(), number, id, time: this.total, data });
    if (this.events.length > 100) this.events.shift();
  }
  take() {
    return this.events.splice(0);
  }
  spawn(intro = false) {
    const locations = this.forest ? forestSpawns : spawns;
    let [x, z] = locations[this.defeated],
      p = this.p;
    if (Math.hypot(p.pos.x - x, p.pos.z - z) < 20) {
      let i = (this.defeated + 3) % locations.length;
      [x, z] = locations[i];
    }
    const first = Math.max(0, this.targets.indexOf(this.start));
    const index = this.targets[(first + this.defeated) % this.targets.length];
    this.e = giant(index, x, z, Math.atan2(p.pos.x - x, p.pos.z - z));
    this.e.hunt = true;
    if (this.night) {
      this.e.maxHp = ++this.e.hp;
      this.e.timeout = 0.72;
    }
    let e = this.e;
    e.aim = clamp(Math.atan2(e.face.y - p.pos.y - 0.94, horizontal(e.pos, p.pos)), -0.32, 0.44);
    if (intro) openHunt(e, this.time);
    poseGiant(e, this.time);
    this.stones.length = 0;
    p.zone = 0;
    p.ready = p.precision = false;
    p.contact = p.focus = 0;
    p.dist = e.nape.distanceTo(p.pos);
    p.perch = !!(intro && !this.forest && e.low);
    p.health = Math.min(100, p.health + (this.night ? 9 : 18));
    p.grip = 0;
    p.swing = 0;
    if (p.hooked) breakLine(p);
    this.next = 0;
    if (this.story && !this.defeated) this.escape = watchTrail(this);
    this.emit("spawn", e.pos, this.defeated + 1, e.id);
  }
  toggleLook() {
    if (this.you) return;
    this.p.free = !this.p.free;
    this.p.sight = this.p.preview = this.p.aimRay = null;
    this.p.pitch = 0;
    if (!this.p.free || this.time || !this.e) return;
    if (this.forest) this.p.pitch = Math.atan2(this.e.h * 0.38, 41);
    else if (this.e.low) this.p.pitch = -0.38;
    else if (this.e.id === "colossal") this.p.pitch = 0.35;
    else if (this.e.id === "beast") this.p.pitch = 0.155;
  }
  damageTarget(e, cut = null, approachSpeed = 0) {
    // Limb injuries and War Hammer impacts cannot remove the last bar.
    if (!e.hp || (cut ? cut.zone !== 0 : e.hp <= 1)) return;
    const damage = Math.min(e.hp, cut?.damage ?? 1);
    e.hp -= damage;
    if (cut) {
      if (e.hp || e.fall) respond(e, cut);
    } else e.hit = 1;
    this.hits++;
    this.combo++;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    if (!e.hp) {
      this.defeated++;
      const impulse = this.p.vel.clone().setY(0);
      const speed = impulse.length();
      if (speed < 0.1) impulse.copy(facing(e.yaw));
      const release = clamp(speed * 0.48 + approachSpeed * 0.51, 7, 21);
      impulse.setLength(release * Math.sqrt(e.h / 18));
      impulse.y = clamp(this.p.vel.y * 0.22, -4, 4);
      startFall(this, e, impulse);
      e.vel.set(0, 0, 0);
      if (!this.swarm || e === this.swarm.captain) this.stones.length = 0;
    }
    cancel(e, cut ? 0.68 : 1.31);
    guardNape(this, e, damage);
    if (e.dropSpeed == null && e.hp && !e.fall) e.pos.y = 0;
  }
  critical(perfect, speed, pass = this.p.pass) {
    const e = this.e;
    if (!e.hp || pass?.zone || stopCut(this, e, pass)) return false;
    const binding = {};
    const point = napeSurface(e, pass, binding);
    const cut = registerCut(this, point, 0, speed, pass);
    cut.damage = Math.min(e.hp, pass?.damage ?? 1);
    if (binding.rest) cut.skin = binding;
    const follow = takeFollowUp(this, perfect);
    this.damageTarget(e, cut, speed);
    if (perfect) this.precise++;
    let gain = 200 + Math.floor(Math.min(speed, 40) * 4) + (perfect ? 175 : 0) + Math.min(this.combo, 9) * 25;
    // Do not double the base score by farming two half cuts per bar.
    gain = Math.round(gain * cut.damage);
    bladeStop(this, e.hp ? 8 : 12);
    const style = cutStyle(this, perfect, !e.hp, follow);
    if (style) gain += style.points;
    const quick = pass?.quick && this.p.scout.move === "strike" && !this.practice ? 100 : 0;
    this.style.points += quick;
    gain += quick;
    if (!e.hp) {
      this.next = 2.27;
      gain += 350;
    }
    if (follow) gain += follow.points;
    this.score += gain;
    const pair = this.swarm ? rewardCut(this, perfect, pass?.drive) : 0;
    this.emit(e.hp ? "hit" : "break", point, gain, perfect ? "perfect" : e.id, {
      blade: true,
      power: !!pass?.power,
      damage: cut.damage,
      quick,
      combo: this.combo,
      speed,
      cut,
      follow,
      style,
      pair,
    });
    return true;
  }
  end(state) {
    if (this.result) return;
    this.result = state;
    if (state === "won")
      this.score += Math.floor(
        (this.mode === "clash" ? this.you.hp : this.p.health) * 5 + this.remaining * 8,
      );
    this.emit(state);
  }
  step(dt, keys = {}) {
    if (this.result || this.swarm?.interlude || !(dt > 0)) return;
    // Once the yoke has failed the result is fixed. Finish simulating
    // the fall without accepting a late kill, supply, shift or repair.
    const input = this.swarm?.failure ? { ...neutral } : { ...neutral, ...keys };
    // Ignore other Scouts' keys before they can cancel a grapple, reset aim
    // to the nape or enter the hit-stop buffer.
    if (input.skill && !canUseMove(this, input.skill)) input.skill = 0;
    input.aimed = input.strike && this.p?.ready && this.p.aligned ? this.e : null;
    // Use the blue cue the player saw, before targeting or substeps advance.
    // An early buffered slash may still connect, but earns no reaction bonus.
    const wasReady = this.p?.ready;
    // A couple of pixels of mouse travel on release shouldn't switch
    // off the whole guided shot. A deliberate pan takes over immediately.
    const framing = this.p?.order || this.p?.pass?.framing;
    if (framing && this.p.hookAssist && !this.p.handSteered) {
      framing.motion += Math.hypot(input.dx, input.dy);
      if (framing.motion < 0.025) input.dx = input.dy = 0;
    }
    if (!this.you && !this.down) {
      if (this.assisted && !this.practice && !this.trial) attackInput(this, input);
      powerInput(this, input);
    }
    // Releasing Hook on the same frame as Strike spends the tension
    // already on screen. A release on an earlier frame has no such line.
    if (
      input.strike &&
      wasReady &&
      this.p.driveWindow &&
      !input.dash &&
      !input.skill &&
      !input.part &&
      !input.nape
    )
      input.hook = true;
    input.quick =
      input.strike && !input.auto && wasReady && !this.p.zone && quickWindow(this.p) ? this.e : null;
    if (input.shift && this.story?.index === 2) signalLevi(this);
    if (input.tap) maneuver(this, input);
    let danger = false;
    if (!this.you && !this.down && (input.dashHeld || this.p.brakeTime)) {
      const threat = input.dash && fastestThreat(this);
      danger =
        (threat?.wind && !threat.resolved && releaseAt(threat) - threat.attackTime < 0.5) ||
        sweepTime(threat) < 0.5 ||
        this.stones.some((s) => s.duration - s.age < 0.5);
      swingBrake(this.p, input, dt, danger);
    }
    if (input.refuel) refuel(this);
    if (input.sideStart) this.p.sideKeys &= ~input.sideStart;
    if (!this.down && input.look) this.toggleLook();
    if (!this.down && this.swarm && !this.swarm.shift && !this.swarm.failure) {
      target(this, input);
      if (input.shift) startShift(this);
    }
    if (!this.you && !this.trial && !this.swarm?.failure) {
      // Release lift and immediate rehooking are pilot assists. Raw
      // trajectories used by authored motion studies stay ballistic.
      if (this.assisted && !this.down && !this.swarm?.shift) releaseGear(this.p, input);
      fireHook(this, input);
      // The keys can arrive in either order. Only a confirmed Titan
      // latch owns the hold. A warning still gets the dodge.
      if (input.acquired && input.dashHeld && !this.p.powerState && !danger) {
        armStrike(this);
        input.dash = false;
      }
      // Grapple assist affects the primary line only. A deliberate combat
      // move must still check for a Titan, even in precision mode.
      if (input.skill && (!this.p.grappleAssist || input.dx || input.dy))
        input.skillShot = aimHook(this, input.dx, input.dy, true);
    }
    if (this.you) useForge(this.you, input);
    else {
      // Body selection is immediate, even during the two hit-stop ticks.
      // A buffered nape special should never undo a deliberate switch.
      if (input.part || input.nape) {
        cancelApproach(this.p);
        input.skill = 0;
      }
      selectPart(this, input);
      if (this.assisted) assistTarget(this, input, dt);
    }
    // Subtracting two browser timestamps can turn 2 ticks into
    // 2.00000000001. A spurious third integration changes the grip,
    // rope tension and even which roof is reached. Snap only within
    // a nanosecond of a whole tick. Preserve real off-rate intervals.
    const ticks = dt * 120;
    const nearest = Math.round(ticks);
    const exact = nearest > 0 && Math.abs(ticks - nearest) < 1e-7;
    const frames = exact ? nearest : Math.max(1, Math.ceil(ticks));
    const slice = exact ? 1 / 120 : dt / frames;
    input.dx /= frames;
    input.dy /= frames;
    for (let n = 0; n < frames && !this.result; n++) {
      this.total += slice;
      if (this.swarm?.failure) {
        this.swarm.failure += slice;
        this.time += slice;
        this.district.clock += slice;
        advanceFalls(this, slice);
        stepBell(this, slice);
        if (this.swarm.failure >= breachTime) this.end("breached");
        continue;
      }
      if (this.trial) {
        const step = this.practice ? practiceStep(this, slice) : slice;
        this.time += step;
        beginTrialStep(this, input, step);
        fly(this, input, step);
        endTrialStep(this, step);
        if (this.practice) practiceFlight(this, step, input);
        input.strike = input.dash = input.jump = input.rewind = false;
        continue;
      }
      if (this.arrival >= 0) {
        if (
          input.hook ||
          input.strike ||
          input.dash ||
          input.jump ||
          input.heavy ||
          Math.abs(input.x) + Math.abs(input.z) > 0.14
        ) {
          this.arrival = -1;
          poseArrival(this);
          this.emit("skip");
        } else {
          let start = this.arrival;
          this.arrival += slice;
          this.time += slice;
          if (start < 0.51 && this.arrival >= 0.51) this.emit("shift", this.you.pos, this.you.h, this.you.id);
          if (this.arrival >= 2.15) this.arrival = -1;
          poseArrival(this);
          continue;
        }
      }
      if (this.freeze > 0) {
        this.freeze = Math.max(0, this.freeze - slice);
        if (this.you) {
          if (input.strike) this.you.buffer = 0.31;
          if (input.heavy || input.hook) this.you.bufferSpecial = 0.23;
        } else {
          if (input.strike) this.p.intent = 0.21;
          if (input.skill) this.p.bufferMove = input.skill;
        }
        input.skill = 0;
        input.strike = false;
        continue;
      }
      const motion = bladeTime(this, slice);
      const q = this.mode === "clash" ? motion : focusStep(this.p, motion);
      this.time += q;
      this.elapsed += motion;
      const worldStep = this.swarm?.shift ? q * 0.24 : q;
      this.district.clock += worldStep;
      advanceFalls(this, worldStep);
      if (this.down) {
        followFall(this);
        continue;
      }
      if (this.mode === "clash") duel(this, input, q);
      else {
        if (
          !this.swarm &&
          this.night &&
          !this.next &&
          (this.remaining = Math.max(0, this.remaining - q)) <= 0
        )
          this.end("timeout");
        if (this.swarm?.shift) {
          // The shot runs at real speed while the district moves slowly.
          advanceSwarm(this, worldStep);
          if (!this.result && !this.swarm.failure) advanceShift(this, q);
          input.strike = input.dash = input.jump = false;
          continue;
        }
        // Catch the press before this substep resolves an incoming hit.
        // A parry never counts against the player's nape accuracy.
        if (this.p.counter && (this.p.counter.expires < this.time || input.dash)) this.p.counter = null;
        if (
          input.strike &&
          !(this.p.zone && this.p.ready) &&
          !input.dash &&
          guardStrike(this, fastestThreat(this))
        )
          input.strike = false;
        if (this.swarm) advanceSwarm(this, q);
        else oppose(this, q);
        if (this.result) break;
        if (this.swarm?.failure) continue;
        if (!this.p.health) {
          knockDown(this);
          continue;
        }
        if (input.strike) this.swings++;
        fly(this, input, q);
        if (this.escape && this.story.rescued) advanceRescue(this, q, neutral);
        trackStyle(this);
        if (this.next) {
          this.next -= q;
          if (this.next <= 0) {
            const lastInWave = this.swarm ? !this.swarm.alive : this.defeated === this.targets.length;
            if (lastInWave && pendingLanding(this)) this.next = 0.05;
            else if (this.swarm) {
              finishTransfer(this);
              if (this.swarm.interlude) break;
            } else if (this.practice || lastInWave) this.end("won");
            else this.spawn();
          }
        }
      }
      input.strike = input.dash = input.heavy = input.look = false;
      input.skill = 0;
      if (this.mode !== "clash") input.jump = false;
    }
    if (this.levi) flyWithLevi(this);
    // A cue that opened between substeps was not yet visible. Give the
    // player the full 350 ms from the first frame that actually showed it.
    if (!wasReady && this.p?.ready)
      this.p.firstFocus = this.p.driveWindow ? Math.min(dt - slice, this.p.focus) : 0;
    if (this.assisted) this.p.technique = previewStrike(this, input);
  }
}
