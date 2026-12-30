// The original Scout sets the pace for the leaderboard. Alternate kits
// keep the same controls, contact windows and traversal animations.
export const scouts = [
  {
    name: "Mikasa",
    full: "Mikasa Ackerman",
    speed: 1,
    agility: 1,
    move: "strike",
    technique: "Quick strike",
    detail: "Strike as blue appears for 100 bonus points. Chain perfect cuts without spending a special.",
  },
  {
    name: "Armin",
    full: "Armin Arlert",
    speed: 1.12,
    agility: 1.04,
    move: "vault",
    technique: "Slipstream",
    detail: "Finish a Vault to recover 12 gas. Cut the nape as you come over the shoulder.",
  },
  {
    name: "Hange",
    full: "Hange Zoë",
    speed: 0.96,
    agility: 1.18,
    move: "cyclone",
    technique: "Wide cyclone",
    detail: "Cyclone interrupts Titans and shatters incoming rocks within 42 m instead of 28 m.",
  },
  {
    name: "Levi",
    full: "Levi Ackerman",
    speed: 1.08,
    agility: 1.25,
    move: "crosscut",
    technique: "Spinning cut",
    detail: "Land both halves of Crosscut. The return blade cuts through two bars of health.",
  },
];

export const defaultScout = scouts[0];
export function profile(name, cleared = scouts.length - 1) {
  return scouts.find((s, index) => index <= cleared && s.name === name) ?? defaultScout;
}
export function recordSuffix(scout) {
  return !scout || scout === defaultScout ? "" : "." + scout.name;
}
