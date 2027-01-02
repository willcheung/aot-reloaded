// Use the same packed surface and local texture atlases as the release.
// Nothing in this browser-only check ships to players.
const { buildSync } = require("esbuild");
const { isolatedContext, launch } = require("../helpers/chrome.cjs");
const assert = require("node:assert/strict");

(async () => {
  const code = buildSync({
    entryPoints: ["tests/helpers/blade-surface.mjs"],
    bundle: true,
    write: false,
    globalName: "surfaceStudy",
    define: { "import.meta.webBuild": "false", "import.meta.previewTitans": "[]" },
    loader: { ".png": "dataurl", ".jpg": "dataurl", ".webp": "dataurl", ".glb": "binary" },
  }).outputFiles[0].text;
  const browser = await launch();
  try {
    const ctx = await isolatedContext(browser, { offline: true });
    const page = await ctx.newPage();
    await page.addScriptTag({ content: code });
    const { passes, contacts, maxError, minHand, timing, night, collar, shoulder, driven, guard, team } =
      await page.evaluate(() => surfaceStudy.run());
    // One War Hammer approach is denied by her guard at night.
    assert.equal(night.passes, 11);
    assert.equal(collar.cuts, 12 + night.passes);
    assert.equal(collar.samples, collar.cuts * 4);
    assert.ok(collar.maxError < 0.008, "skin error " + collar.maxError);
    assert.equal(shoulder.passes, 3);
    assert.equal(driven.passes, 18);
    // Thirteen paired approaches, five single-edge variations.
    assert.equal(driven.contacts, 31);
    // Paired nape and guard, single knee and exposed nape.
    assert.equal(team.contacts, 2);
    assert.equal(guard.passes, 4);
    assert.equal(guard.contacts, 6);
    assert.ok(guard.minHand > 0.08 && guard.maxError < 0.16);
    // Two single Armored approaches and both edges on the wide Beast cut.
    assert.equal(shoulder.contacts, 4);
    assert.ok(shoulder.maxError < 0.08 && shoulder.minHand > 0.085);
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
      "m min hand clearance,",
      collar.samples,
      "recoil samples,",
      collar.maxError.toFixed(4),
      "m max collar error,",
      shoulder.passes,
      "shoulder passes,",
      shoulder.minHand.toFixed(3),
      "m min hand clearance,",
      driven.passes,
      "driven passes,",
      driven.contacts,
      "blade contacts,",
      guard.contacts,
      "edges on the four-cut return",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
