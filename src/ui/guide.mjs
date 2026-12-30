import { defaultScout } from "../game/scouts.mjs";
import { moves } from "../game/skills.mjs";

// Choose the label once per action. A null label omits a device-specific shortcut.
export function fieldGuide(
  { mode, practice, night, forest },
  actor,
  { pad, touch, grappleAssist, scout = defaultScout },
) {
  const bindings = [];
  function bind(key, button, tap, action) {
    const label = pad ? button : touch ? tap : key;
    if (label) bindings.push([label, action]);
  }
  if (mode === "clash") {
    const forge = actor.id === "war";
    bind("W A S D", "Left stick", "Move", "Approach, strafe or retreat");
    bind("Click", "X", "Punch", "Punch and chain hits");
    bind("Space / K", "RT", "Skill", forge ? "Cast the chosen creation" : actor.move);
    if (forge) {
      bind("R", "Y", "Forge", "Open Forge and draw");
      bind("1–4 / 5", null, null, "Presets or saved drawing");
      bind("Q / E", "LB / RB", null, "Cycle creations");
    }
    bind("Right click", "A", "Guard", "Hold to guard");
    bind("Shift", "B", "Dash", "Dodge");
    bind("Esc / P", "Start", null, "Pause");
    const tip = forge
      ? "Raise a spire, trap a rival in briars or draw your own creation."
      : "Chain three punches up close. Use " + actor.move.toLowerCase() + " when your special is ready.";
    const tip2 = forge
      ? "Tall shapes launch, wide shapes push and compact ones pin. The Forge pauses the fight."
      : "Watch the warning bar. Guard to soften a hit or dodge just before it lands. Save stamina to retreat.";
    return { tip, tip2, bindings };
  }

  const race = mode === "trial" && practice !== "blade";
  const refill = race
    ? "below gate 10"
    : mode === "hunt" && forest
      ? "in the starting clearing"
      : "below the launch roof";
  let tip, tip2;
  const steering =
    pad || touch ? "Forward to speed up, back to brake" : "W speeds up, S brakes. Double-tap A or D to roll";
  const boost = pad || touch ? "2× ↑ boost ↓ lift" : "W W boosts, S S lifts";
  if (race) {
    const drill = practice === "air";
    tip = drill
      ? "Hold the line and steer to spin. Dash to dodge, boost on gold and release to glide."
      : night
        ? "Collect the eight feathers inside the rings. Each gives you a tailwind for the next turn."
        : "Fly through all 20 rings. The clock starts when you move. Chain gold boosts for speed.";
    tip2 = drill
      ? "No timer or penalties. Complete the moves and cross another gate."
      : "Beat 30 seconds for bronze, 22 for silver and 18 for gold. Nightfall has smaller rings and its own record.";
    bind("Space", "RT", "Hook", "Hold to reel toward each ring");
    bind("Click", "X", "Boost", "Tap as the ring turns gold");
    bind("W A S D", "Left stick", "Move", steering);
    bind("Right click", "A", "Jump", "Jump or hold to climb");
    bind("S + Right click", "R3", "Dive", "Dive off the line");
    bind("Shift", "B", "Dash", "Dash. Hold to slide. " + boost);
    bind("Q / E", "LB / RB", "Tree", "Grapple a tree to the side");
    bind(
      "R",
      "D-pad ← →",
      "Reset",
      drill ? "Reset at the last gate. Keep your progress." : "Return to the last gate (+1.5 s)",
    );
    bind("G / MMB", null, null, "Hold to anchor to the bark under the reticle");
    bind("Mouse / arrows", "Right stick", "Swipe", "Look around");
  } else {
    const swarm = mode === "swarm";
    const assistedCut = grappleAssist && !practice;
    tip = assistedCut
      ? "Aim at a Titan. " +
        (pad ? "Press X" : touch ? "Tap Strike" : "Click once") +
        " to grapple and cut. Pull back to cancel before the draw."
      : grappleAssist
        ? "Hold the grapple and strike on blue."
        : "Your hook catches scenery only. Turn on Grapple assist in Pause to hook a Titan.";
    tip2 = swarm
      ? "Two ✦ cuts per wave give 8 bell HP and 475 pts. War Hammer needs 12 charges. ✦ gives 2."
      : practice === "blade"
        ? "Unranked practice. Break the guard, drop the knee and finish at the nape."
        : "Cut a guarding arm, then the weak knee. Topple Armored and Colossal to finish.";
    bind("Mouse / arrows", "Right stick", "Swipe", "Aim at a leg, arm, face or nape");
    bind(
      "Space",
      "RT",
      "Hook",
      assistedCut
        ? "Hold and strike before blue to dive from range"
        : grappleAssist
          ? "Hold to grapple. Release to coast"
          : "Hold to hook the surface in sight",
    );
    bind(
      "Click",
      "X",
      "Strike",
      assistedCut ? "Grapple and cut. Parry on gold" : "Strike on blue. Parry on gold",
    );
    bind("Shift + Click", "B + X", "Dash + Strike", "2× damage on early blue · 2 gas");
    bind("W A S D", "Left stick", "Move", steering);
    bind(
      "Shift",
      "B",
      "Dash",
      grappleAssist ? "Tap to dodge. Hold for auto cut" : "Dodge. Hold to slide. " + boost,
    );
    bind("Right click", "A", "Jump", "Jump or kick. Hold to rise");
    bind("S + Right click", "R3", "Dive", "Dive. Hold to slide");
    bind("Q / E", "LB / RB", null, "Left hook / right hook, one swing per press");
    bind(null, null, "Swing", "Hook scenery to the left");
    bind(swarm ? null : "Wheel", swarm ? "View" : "D-pad ← →", "Titan name", "Cycle body parts");
    if (swarm) {
      bind("R / wheel", "D-pad ← →", "Target", "Switch Titan");
      bind("V", "D-pad ↑", "Shift", "War Hammer knockdown");
    } else bind("R", null, null, "Return to nape");
    bind("G", null, null, "Toggle grapple assist for Space");
    for (const [i, move] of moves.entries()) {
      if (move.owner !== scout.name) continue;
      bindings.push([
        (pad ? move.pad + " · " : touch ? "" : i + 1 + " · ") + move.name,
        move.detail + "  ·  " + move.gas + " gas",
      ]);
    }
    tip2 += " Tap again to cancel " + scout.name + "’s power.";
    bind("Esc / P", "Start", null, "Pause");
  }
  bind("B", "Hold View", "Refill gas", "Use the spare " + refill);
  return { tip, tip2, bindings };
}
