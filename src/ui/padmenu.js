// The physical controls point at the same buttons as touch and keyboard.
// Enabling and hiding a button also updates its controller availability.
export function menuNavigation() {
  let last = 0,
    repeat = 0;
  const get = (id) => document.getElementById(id);
  const group = (sel) =>
    Array.from(document.querySelectorAll(sel)).filter((b) => !b.disabled && b.getClientRects().length);
  function rows(screen, forge) {
    if (screen === "menu") {
      return [
        "#scores,#inspect,#audio,#settings",
        "#campaign",
        "#squadLink",
        "#arcadeLink",
        "#arcadeBar button",
        ".modeGroup button",
        "#terrain button",
        "#faces button",
        "#paceGhost",
        "#versus button",
        "#start",
        "#menuFoot button",
      ]
        .map(group)
        .filter((r) => r.length);
    }
    if (screen === "log") return group("#dialogue button").map((b) => [b]);
    if (screen === "campaign") {
      return ["#dispatchBar button", "#recruit", "#orders button", "#chapters button"]
        .map(group)
        .filter((r) => r.length);
    }
    if (get("panel").dataset.view === "scores") {
      return [group("#boardFilters button"), group("#moreScores"), [get("resume"), get("playCourse")]].filter(
        (row) => row.length,
      );
    }
    if (forge) {
      const tiles = group("#designChoices button");
      const split = tiles.length === 4 && tiles[2].offsetTop !== tiles[0].offsetTop;
      return [
        ...(split ? [tiles.slice(0, 2), tiles.slice(2)] : [tiles]),
        group(".drawingTools button"),
        group("#imprint"),
        [get("resume")],
      ].filter((r) => r.length);
    }
    const settings = group("#lookControls button");
    return group("#panel button")
      .filter((b) => b !== settings[1])
      .map((b) => (b === settings[0] ? settings : [b]));
  }
  return function navigate(input, screen, forge) {
    const { axes, dt, tap, down } = input;
    let dx = Number(down(15)) - Number(down(14)),
      dy = Number(down(13)) - Number(down(12));
    if (!forge && !dx && !dy) {
      if (Math.abs(axes[0]) > 0.53 && Math.abs(axes[0]) > Math.abs(axes[1])) dx = Math.sign(axes[0]);
      else if (Math.abs(axes[1]) > 0.53) dy = Math.sign(axes[1]);
    }
    const direction = dx || dy * 2;
    repeat -= dt;
    const event = direction && (direction !== last || repeat <= 0);
    if (event) repeat = direction === last ? 0.14 : 0.38;
    last = direction;
    if (document.activeElement !== document.body && !event && !tap(0)) return;
    const items = rows(screen, forge);
    if (!items.length) return;
    const focus = document.activeElement;
    const initial =
      screen === "campaign"
        ? get("deployStory")
        : screen === "menu"
          ? get("choose").hidden
            ? get("campaign")
            : get("start")
          : screen === "log"
            ? get("closeLog")
            : forge
              ? document.querySelector("#designChoices button[aria-pressed=true]") || items[0][0]
              : !get("stores").hidden
                ? get("supply0")
                : get("resume");
    let index = items.findIndex((r) => r.includes(focus));
    if (index < 0)
      index = Math.max(
        0,
        items.findIndex((r) => r.includes(initial)),
      );
    let row = items[index],
      node = row.includes(focus) ? focus : row.includes(initial) ? initial : row[0];
    if (event) {
      if (dx) node = row[(row.indexOf(node) + dx + row.length) % row.length];
      else {
        let pos = (row.indexOf(node) + 0.5) / row.length;
        row = items[(index + dy + items.length) % items.length];
        node =
          row.find((b) => b.getAttribute("aria-pressed") === "true") || row[Math.floor(pos * row.length)];
      }
    }
    if (node !== focus) {
      node.focus({ preventScroll: true });
      if (screen === "panel" || screen === "campaign" || screen === "log")
        node.scrollIntoView({ block: "nearest" });
    }
    if (tap(0)) node.click();
  };
}
