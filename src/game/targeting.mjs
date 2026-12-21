import { braced, disabledArm } from "./vulnerability.mjs";
import { downed, locatePart, sideOf } from "./zones.mjs";
import { timeLeft } from "./openings.mjs";
import { returningFromCut } from "./strike-drive.mjs";
import { clamp } from "../shared.mjs";

function nearSide(p, e) {
  const x = p.pos.x - e.pivot.x,
    z = p.pos.z - e.pivot.z;
  return x * Math.cos(e.yaw) - z * Math.sin(e.yaw) >= 0 ? 1 : 2;
}
function available(e, zone) {
  return !(e.refractory?.[zone] > 0);
}
// Read the rising guard as soon as the hand starts moving. Waiting for
// the palm to get halfway up advertises a nape that will already be
// covered when a full wire attack arrives. Intercepts are separate.
function guarding(e) {
  const a = e.guard;
  return (
    a &&
    !a.riposte &&
    !a.done &&
    (e.covered || e.pose.cover > 0.42 || (!a.check && a.age > 0.13 && a.age < a.rise))
  );
}
export function approachPart(g) {
  const { p, e } = g;
  const side = nearSide(p, e);
  if (downed(e)) return 0;
  if (braced(e)) return side;
  if (guarding(e)) return e.guard.side > 0 ? 3 : 4;
  // Read height and approach once, at line acquisition. Flying through
  // waist height on the way to a chosen arm must not redirect the reel.
  if (e.stun || e.openTime) return 0;
  const y = (p.pos.y + 0.94 - e.pos.y) / e.h;
  const front = Math.cos(p.angle);
  if (front < -0.35 || p.dist > 22) return 0;
  // A winding throwing / striking arm is only useful from the front.
  // A clean approach from behind always retains the neck.
  if (
    !e.normal &&
    front > 0.28 &&
    e.wind > 0.13 &&
    !e.resolved &&
    ["attack", "beast", "war"].includes(e.id) &&
    available(e, 3) &&
    y > 0.38
  )
    return 3;
  if (g.swarm || e.low) return 0;
  if (y < 0.31 && available(e, side)) return side;
  if (y > 0.76 && front > 0.79 && available(e, 5) && p.dist < 9) return 5;
  return 0;
}
function use(g, zone, source) {
  const { p, e } = g;
  const a = p.aim;
  a.source = source;
  a.zone = zone;
  if (zone === p.zone) return;
  p.zone = zone;
  p.ready = p.precision = false;
  p.contact = p.focus = p.intent = 0;
  locatePart(p, e);
}

// The one active order belongs to a Titan, not a screen location. Hold it
// during the swing, including the instant the hit-stop begins.
export function assistTarget(g, input, dt) {
  const { p, e } = g;
  if (!g.assisted || !e?.hp || g.next || g.down || g.swarm?.shift || g.swarm?.failure) {
    p.aim = null;
    return;
  }
  if (p.aim?.unit !== e) p.aim = { unit: e, source: "auto", zone: 0, stamp: -1, over: false };
  const a = p.aim;
  a.over = false;
  if (!input.hook || Math.abs(input.x) < 0.2 || Math.sign(input.x) !== a.bank) a.bank = 0;
  if (p.pass || p.stun) return;
  if (downed(e)) return use(g, 0, "auto");
  const stamp = input.aimStamp;
  if (input.part || input.nape) {
    a.stamp = stamp;
    // A new choice made during hit-stop already accounts for this cut.
    a.lastCut = e.cuts?.at(-1);
    a.committed = !!p.hooked;
    return use(g, p.zone, "manual");
  }
  if (p.queue || p.assist || input.skill || p.relay) {
    a.stamp = stamp;
    a.source = "auto";
    return;
  }
  if (p.zone !== a.zone || (e.cuts?.length && a.lastCut !== e.cuts.at(-1))) {
    // The cut landed. Do not immediately retarget a recovering limb
    // just because the pointer stayed over the contact during hit-stop.
    a.stamp = stamp;
    a.lastCut = e.cuts?.at(-1);
    a.zone = p.zone;
    a.source = "auto";
  }
  // A fast pan across a crowd often brushes a runner's knee before
  // the next line catches. Keep the nape on that first hook unless
  // the pilot already aimed a part or pointed with the trigger.
  const panning = g.swarm && e.normal && p.lookHold > 0 && !p.zone && !input.attackShot;
  if (panning && input.acquired && !input.dx && !input.dy) {
    a.stamp = stamp;
    a.candidate = null;
    return use(g, 0, "approach");
  }
  const hover = input.hover;
  // Preview the far side of the selected body while approaching.
  // Swapping opponents and firing the hook each check actual reach.
  const live = hover?.unit === e && hover.zone >= 0 && available(e, hover.zone);
  const fresh = live && stamp !== a.stamp;
  const linked = input.hook && p.hooked === e;
  // A click commits the blue cue the player actually saw. Movement sent
  // with the click (or under a stationary mouse as the camera banks)
  // is not a separate command to move the blades off the opening.
  // During a Swarm exit, give a flick one displayed frame to land.
  // Then discard an empty pick before a passing wrist can claim it.
  // Ordinary aiming keeps the full dwell time as the lens settles.
  const settled = g.swarm && returningFromCut(g) && !input.dx && !input.dy;
  if ((linked || settled) && (!live || (input.strike && p.ready))) {
    a.stamp = stamp;
    a.candidate = null;
    if (input.strike && p.ready) return;
  }
  if (fresh && !p.intent) {
    if (hover.zone !== a.candidate) {
      a.candidate = hover.zone;
      a.dwell = 0;
    }
    a.dwell += clamp(dt, 0, 0.05);
    // A settled reticle still previews a part beyond cable range.
    // Range is checked separately on acquisition, even after a long aim.
    if (!linked && panning && hover.zone > 0 && a.dwell < 0.1) return;
    // A deliberate change on a live wire should be immediately visible
    // without bouncing the camera between two passing limbs.
    if (!linked || input.acquired || hover.zone === p.zone || a.dwell >= (p.ready ? 0.12 : 0.05)) {
      a.over = true;
      a.reachable = hover.reachable;
      if (linked) a.stamp = stamp;
      a.linger = 0.08;
      return use(g, hover.zone, "aim");
    }
    return;
  }
  a.candidate = null;
  // A buffered click on the retreat must not pin automatic targeting
  // to a neck that has since disappeared behind a hand. A deliberate
  // aim still wins. Changing the target clears that old click in use().
  const autoGuard = linked && a.source === "auto" && !p.zone && (guarding(e) || e.guard?.riposte);
  if (p.intent && !autoGuard) return;
  if (a.source === "manual") {
    // A manual pick survives the first launch, then expires on a
    // deliberate detach. Releasing Space restores assisted selection.
    if (linked) a.committed = true;
    if (!a.committed || input.hook || p.cable) return;
    a.committed = false;
  }
  if (a.source === "aim" && available(e, p.zone)) {
    if (linked || p.ready || (a.linger -= dt) > 0) return;
  }
  if (p.zone && e.wounds?.[p.zone] && available(e, p.zone) && linked) return;
  if (linked || p.cable === "titan") {
    if (braced(e)) return use(g, p.zone === 1 || p.zone === 2 ? p.zone : nearSide(p, e), "stance");
    // A repeat counter needs a deliberate bank or a manual arm pick.
    // Carry that bank through the click, even after the stick centres.
    const counter = e.guard?.riposte && !e.guard.done;
    const bank = counter && (a.source === "guard" || Math.abs(input.x) > 0.4);
    if (bank || guarding(e)) return use(g, e.guard.side > 0 ? 3 : 4, "guard");
    // Only the two fortified necks require a broken stance. On a lighter
    // opponent the cleared hand is already an opening to the nape.
    if (
      (e.id === "armored" || e.id === "colossal") &&
      timeLeft(g) &&
      g.opening.part === "arm" &&
      !e.stanceBroken
    ) {
      const leg = disabledArm(e, -1) && !disabledArm(e, 1) ? 2 : 1;
      if (available(e, leg) && disabledArm(e, sideOf(leg))) return use(g, leg, "combo");
    }
    if (input.acquired) return use(g, approachPart(g), "approach");
    if (a.source === "approach" && available(e, p.zone)) return;
  }
  use(g, 0, "auto");
}
