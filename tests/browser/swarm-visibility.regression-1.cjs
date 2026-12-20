// Regression: ISSUE-001 — a distant lock cut away the nearer Normal's head.
// Found by /qa on 2026-12-19. Report: qa-report-swarm-2026-12-19.md
const assert = require("node:assert/strict");
const sharp = require("sharp");
const { launch, play } = require("../helpers/chrome.cjs");

// Compare the same pose with two different targets behind it. The scout
// stays still in free look. Neither target puts a rim on the front Normal.
async function face(browser, low, runner) {
  const { click, page, status, frame, done } = await play(browser, { width: 1280, height: 720, low });
  if (low) await click("#dayTime");
  await click("#start");
  assert.equal(await page.textContent("#lock"), "Free look");
  await frame(2, 50);
  await page.keyboard.press("r");
  await frame(1, 50);
  if (runner) await page.keyboard.press("r");
  await frame(1, 50);
  const hud = await status();
  assert.equal(hud.lock, "Free look");
  assert.equal(hud.target, runner ? "Runner Titan" : "Heavy Titan");
  assert.match(hud.objective, /5 left/);
  // Inside the face, below the target diamonds. Include the fringe and chin.
  const image = await page.screenshot({ clip: { x: 635, y: 385, width: 42, height: 52 } });
  await done();
  return sharp(image).removeAlpha().raw().toBuffer();
}

(async () => {
  const browser = await launch();
  try {
    for (const low of [false, true]) {
      const a = await face(browser, low, false);
      const b = await face(browser, low, true);
      let changed = 0,
        warm = 0;
      for (let i = 0; i < a.length; i += 3) {
        const delta = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
        if (delta > 75) changed++;
        // Both sky and distant roofs are blue-grey. Two empty crops
        // matching each other must not count as an intact face.
        if (b[i] > b[i + 2] + 15) warm++;
      }
      const pixels = a.length / 3;
      const percent = (100 * changed) / pixels;
      const mode = low ? "night / low" : "day / high";
      console.log("SWARM", mode, percent.toFixed(1) + "% of foreground face changed");
      assert.ok(warm > pixels * 0.3, "missing reference face in " + mode);
      assert.ok(percent < 10, "switching a distant lock erased the nearer Titan in " + mode);
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
