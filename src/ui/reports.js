import { convoys, flareSplit, warningBoosts, wagonStrength } from "../game/campaign.mjs";
import { flightTime } from "../game/trial.mjs";

export function briefing(index, book, { pad, touch, assist }) {
  const hook = pad ? "RT" : touch ? "Hook" : "Space";
  const strike = pad ? "press X" : touch ? "tap Strike" : "click";
  if (index === 0)
    return {
      text: "Levi bets you breakfast he can beat you home. Armin starts the watch. Twenty rings through the pines, then straight back to the ward.",
      order: "Hold " + hook + " to fly through all 20 rings",
      reward:
        "When a ring turns gold, " +
        (touch ? "tap Boost" : strike) +
        " to boost. Three boosts after the red flare shield the bell.",
      action: "Start flight",
    };
  if (index === 1)
    return {
      text: "Three hundred people are trapped across the canal. Each time you clear a wave, Hange rings the bell to signal a convoy has crossed.",
      order: "Protect the bell for three waves",
      reward:
        (assist
          ? "Aim at a Titan and " + strike + " to cut."
          : "Hold " + hook + " to grapple, then " + strike + " on blue.") +
        " Finish a wave at 75+ bell strength to save its wagon." +
        (book.warned ? " First hit blocked." : ""),
      action: "Defend the bell",
    };
  const pick = pad ? "D-pad →" : touch ? "Tap the Titan name" : "Scroll down";
  return {
    text: "Armin spots one green flare in the trees. Levi held the pass until the last cart cleared it. Now three Titans stand between him and home.",
    order: "Free Levi and defeat all three Titans",
    reward:
      pick +
      " to target a leg. Topple or defeat the first Titan to free Levi. He’ll block the next hit unless you trade it for his help against armor.",
    action: "Rescue Levi",
  };
}

export function missionGuide(g) {
  if (g.story.rematch)
    return "Beat Levi to ring 6. Boost on gold before the flare. Your campaign and bell shield stay the same.";
  if (g.trial)
    return "Hold Hook to fly. After the red flare, boost three times on gold to shield the bell in the next mission.";
  if (g.swarm)
    return "Hange rings the bell after each wave. Finish at 75+ to save 20 more per convoy. Two perfect cuts restore 8 bell strength.";
  if (g.story.team)
    return "Block spent. Strike the exposed knee, then the nape. If the opening closes, resume normal attacks.";
  if (!g.story.rescued)
    return "Cut the same leg until the first Titan falls, or kill it. Levi will block one hit once he’s free.";
  return (
    (g.story.returned
      ? "Levi used his block. "
      : "Keep Levi’s block or trade it for an arm cut when the guard rises. ") +
    "Against armor, cut the guarding arm, the weak knee and then the nape."
  );
}

export function convoyReport(m) {
  const crossed = m.saved - m.previous;
  return {
    count: convoys[m.wave - 1] + " · " + crossed + " crossed   /   " + m.saved + " safe",
    message:
      crossed < 100
        ? "The wagon couldn’t cross. Repair the bell to reach " + wagonStrength + " for the next one."
        : m.wave === 1
          ? "First bell. Everyone made it, even the baker’s wagon."
          : "Second bell. The stretchers are across. One wave left.",
  };
}

export function report(g, book) {
  const m = g.story;
  const breached = g.result === "breached";
  if (g.result === "lost" || breached)
    return {
      lost: true,
      title: breached ? "The bell fell" : "Scout down",
      text: g.swarm
        ? "Hange gets " +
          m.saved +
          " people across before the street is overrun. The tower has to stand until the third bell."
        : m.team
          ? "You spent Levi’s block. Dodge the next blow and circle back."
          : m.returned
            ? "Levi caught the first blow. The second snapped your line. His flare is still burning."
            : "The trees close over the trail. You lose sight of the flare. Try a different approach.",
      order: g.swarm ? "Protect the tower for three waves" : "Clear all three Titans",
      reward: g.swarm
        ? "Follow the pulsing map markers. Stop attackers at the bell first. Take a repair between waves."
        : g.e.id === "armored"
          ? "Cut the raised arm, then the weak knee. Finish at the nape."
          : "Dodge when the warning turns red. Strike on blue.",
      action: "Retry mission",
    };
  if (g.trial) {
    const split = flareSplit(g);
    const time = (n) => (n / 1000).toFixed(3) + " s";
    const verdict = !split
      ? "Race to the flare"
      : !split.gap
        ? "Dead heat at the flare"
        : (split.gap < 0 ? "You beat Levi by " : "Levi beat you by ") + time(Math.abs(split.gap));
    const advice = m.resetEarly
      ? "Stay on line. Each reset costs 1.5 s."
      : split?.missed
        ? "Try boosting on gold at ring " + split.missed + "."
        : "Boost at the first flash of gold to carry speed into ring 6.";
    const shield =
      m.warning >= warningBoosts
        ? "Your warning reached Hange. The bell will block the first hit."
        : book.warned
          ? "The tower keeps its shield from your best flight."
          : "Shield " + m.warning + "/3 · Boost three times after the flare.";
    return {
      title: m.rematch ? "Race to the flare" : "The gate is gone",
      text: m.rematch
        ? "Six rings through Elderwood. " +
          (split?.gap < 0 ? "Levi owes you breakfast." : "Breakfast is on the line.")
        : "Levi turns back to hold the pass. The east gate buckles. Hange is alone at the bell.",
      split,
      rematch: !!m.rematch,
      order: verdict,
      reward: m.rematch ? advice : "20 rings · " + flightTime(g.trial.clock) + "   /   " + shield,
      coaching: advice,
      action: "Next · The Bell",
    };
  }
  if (g.swarm)
    return {
      title: "The crossing holds",
      text: "The third bell rings. Hange counts the lanterns and checks the watch. Levi should have been back an hour ago. A green spark rises over Elderwood.",
      order: m.saved + " / 300 evacuated   ·   Bell " + g.swarm.strength,
      reward:
        m.saved === 300
          ? "280 on the far bank + 20 in the last wagon. All 300 are safe."
          : "Your best evacuation was " +
            book.saved +
            ". Keep the bell at 75+ at each crossing to save every wagon.",
      action: "Next · The Last Flare",
    };
  return {
    title: "Breakfast on the wall",
    text: "Levi tears a loaf in two and offers Mikasa the bigger half. “Last one home,” he says. Armin stops the watch. For once, Hange lets the bell stay quiet.",
    order: m.saved + " evacuated   ·   All four Scouts home",
    reward:
      m.team === "complete"
        ? "Levi took the arm. You cut the knee and nape."
        : m.team
          ? "You spent Levi’s block and finished the fight."
          : m.returned
            ? "Levi blocked " + m.blocked + " damage on the way back."
            : "Levi was ready to protect you. You made it home without needing his block.",
    action: "Play Arcade",
  };
}
