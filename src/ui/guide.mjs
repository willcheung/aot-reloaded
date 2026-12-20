import { moves } from "../game/skills.mjs";

// Choose the label once per action. A null label omits a device-specific shortcut.
export function fieldGuide({ mode, practice, night, forest }, actor, { pad, touch, grappleAssist }) {
  const bindings = [];
  function bind(key, button, tap, action) {
    const label = pad ? button : touch ? tap : key;
    if (label) bindings.push([label, action]);
  }
  if (mode === "clash") {
    const forge = actor.id === "war";
    bind("W A S D", "Left stick", "Move", "Approach, strafe or retreat");
    bind("Click / J", "X", "Punch", "Punch and chain hits");
    bind("Space / K", "RT", "Skill", forge ? "Cast the chosen creation" : actor.move);
    if (forge) {
      bind("R", "Y", "Forge", "Open Forge and draw");
      bind("1–4 / 5", null, null, "Presets or saved drawing");
      bind("Q / E", "LB / RB", null, "Cycle creations");
    }
    bind("C", "A", "Guard", "Hold to guard");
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
    pad || touch
      ? "Push forward to lean in. Flick twice to roll"
      : "Hold W to lean in. Tap A or D twice to roll";
  const boost = pad || touch ? "Flick twice ↑ boost ↓ brake" : "W W boosts, S S brakes";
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
    bind("Click / J", "X", "Boost", "Tap as the ring turns gold");
    bind("W A S D", "Left stick", "Move", steering);
    bind("C / X", "A / R3", "Jump / Dive", "Rise or dive off the line");
    bind("Shift", "B", "Dash", "Tap to dash, hold to slide. " + boost);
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
    tip = grappleAssist
      ? "Let your Scout choose an opening or aim at a limb. Hold the grapple and strike on blue."
      : "Your hook catches scenery only. Turn on Grapple assist in Pause to hook a Titan.";
    tip2 = swarm
      ? "Two ✦ cuts per wave restore 8 bell HP and earn 475 pts. War Hammer needs 12 charges. ✦ counts twice."
      : practice === "blade"
        ? "Unranked practice. Break the guard, drop the knee and finish at the nape."
        : "Cut a guarding arm, then the weak knee. Topple Armored and Colossal to finish.";
    bind("Mouse / arrows", "Right stick", "Swipe", "Aim at a leg, arm, face or nape");
    bind(
      "Space",
      "RT",
      "Hook",
      grappleAssist ? "Hold to grapple. Release to coast" : "Hold to hook the surface in sight",
    );
    bind("Click / J", "X", "Strike", "Strike on blue. Parry on gold");
    bind("W A S D", "Left stick", "Move", steering);
    bind("Shift", "B", "Dash", "Tap to dodge, hold to slide. " + boost);
    bind("C", "A", "Jump", "Jump or wall kick. Hold to rise");
    bind("X", "R3", "Dive", "Dive and hold to slide on landing");
    bind("Q / E", "LB / RB", null, "Left hook / right hook, one swing per press");
    bind(null, null, "Swing", "Hook scenery to the left");
    bind(swarm ? null : "Wheel", swarm ? "View" : "D-pad ← →", "Titan name", "Cycle body parts");
    if (swarm) {
      bind("R / wheel", "D-pad ← →", "Target", "Switch Titan");
      bind("V", "D-pad ↑", "Shift", "War Hammer knocks down. Cut the nape.");
    } else bind("R", null, null, "Return to nape");
    bind("G", null, null, "Toggle grapple assist for Space");
    for (const [i, move] of moves.entries()) {
      bindings.push([
        (pad ? move.pad + " · " : touch ? "" : i + 1 + " · ") + move.name,
        move.detail + "  ·  " + move.gas + " gas",
      ]);
    }
    tip2 += " Tap a special again to cancel.";
    bind("Esc / P", "Start", null, "Pause");
  }
  bind("B", "Hold View", "Refill gas", "Use the spare " + refill);
  return { tip, tip2, bindings };
}
