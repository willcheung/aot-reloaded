// Build the same skinned figures from the local texture atlases as the
// release. Nothing in this browser-only check ships to players.
const { buildSync } = require("esbuild");
const { launch } = require("../helpers/chrome.cjs");
const assert = require("node:assert/strict");

(async () => {
  const code = buildSync({
    entryPoints: ["tests/helpers/blade-surface.mjs"],
    bundle: true,
    write: false,
    globalName: "surfaceStudy",
    loader: { ".png": "dataurl", ".jpg": "dataurl", ".webp": "dataurl" },
  }).outputFiles[0].text;
  const browser = await launch();
  try {
    const page = await browser.newPage({ offline: true });
    await page.addScriptTag({ content: code });
    const { passes, contacts, maxError, minHand, timing } = await page.evaluate(() => surfaceStudy.run());
    assert.equal(passes, (7 + 9) * 6 * 2);
    assert.equal(contacts, passes * 2 - 2); // Two low passes lead with a single blade.
    assert.equal(timing.passes, 9 * 2 * 2 * 2); // Both arms and sides, two more click timings.
    assert.ok(timing.contacts >= timing.passes);
    console.log(
      "SURFACES",
      passes,
      "passes,",
      contacts,
      "blade contacts,",
      maxError.toFixed(3),
      "m max marker offset,",
      minHand.toFixed(3),
      "m min hand clearance,",
      timing.passes,
      "timing trials,",
      timing.minHand.toFixed(3),
      "m min hand clearance",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
