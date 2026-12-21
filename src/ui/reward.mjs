// One receipt per contact. The headline number is the entire delta, with
// the included bonuses beneath it. A Swarm repair can land on the same tick.
export function bladeReward(hit) {
  const { combo, follow, style, pair = 0 } = hit.data;
  const perfect = hit.id === "perfect";
  const label =
    style?.label ||
    (pair
      ? "Perfect pair"
      : hit.type === "break"
        ? "Titan down"
        : hit.data.cut?.diving
          ? "Diving slash"
          : hit.data.cut?.form === "cross" && hit.data.cut.second && !perfect
            ? "Twin slash"
            : perfect
              ? "Perfect cut"
              : "Nape strike");
  const extras = [];
  if (hit.data.power) extras.push("Power cut −1 HP");
  else if (hit.data.damage === 0.5) extras.push("−½ HP");
  if (hit.data.quick) extras.push("+" + hit.data.quick + " Quick Strike");
  if (style) extras.push("+" + style.points + " style");
  if (follow) extras.push("+" + follow.points + " follow-up");
  if (pair) extras.push("+" + pair + " pair");
  if (combo > 1 && !style?.streak && extras.length < 2) extras.push(combo + " hit combo");
  return { label, points: hit.number + pair, detail: extras.join("  ·  ") };
}

export function showReward(box, { label, points, detail }) {
  box.classList.add("reward");
  box.replaceChildren();
  const name = document.createElement("strong");
  name.textContent = label;
  const number = document.createElement("b");
  number.textContent = "+" + points;
  box.append(name, number);
  if (detail) {
    const caption = document.createElement("span");
    caption.textContent = detail;
    box.append(caption);
  }
}

// Use game time so pausing, stepping and recording all show the same frame.
export function pulseReward(box, age, left, reduced) {
  const t = Math.min(1, age / 0.18);
  const scale = reduced ? 1 : 1 + 0.21 * (1 - t) ** 3;
  const rise = reduced ? 0 : Math.min(age, 1) * 9;
  box.style.transform = "translate(-50%, calc(-50% - " + rise + "px)) scale(" + scale + ")";
  box.style.opacity = Math.min(1, left / 0.15);
}
