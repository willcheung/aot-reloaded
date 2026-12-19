// Sample the rendered eyes, including the UV mapping and skin shader.
// In the original face the two pupils were offset inward by ~18 px each.
const assert = require("node:assert/strict");
const sharp = require("sharp");
const { launch, play } = require("../helpers/chrome.cjs");
function pupil(data, width, cx, cy) {
  function patch(x, row) {
    let light = 0;
    for (let y = -4; y <= 4; y++)
      for (let dx = -3; dx <= 3; dx++) light += data[(cy + row + y) * width + cx + x + dx];
    return light / 63;
  }
  // Find the row where both sides of the sclera are best exposed.
  // A fixed row can skim the lid when a brow lifts or the neck tilts.
  let best = { contrast: -Infinity };
  for (let y = -9; y <= 9; y++) {
    let offset = 0;
    for (let x = -20; x <= 20; x++) if (patch(x, y) < patch(offset, y)) offset = x;
    const contrast = Math.min(patch(-15, y), patch(15, y)) - patch(offset, y);
    if (contrast > best.contrast) best = { contrast, x: offset, y };
  }
  assert.ok(best.contrast > 60, "missing visible iris in the eye opening");
  assert.ok(Math.abs(best.x) < 8, "pupil displaced " + best.x + " px from the centre of its socket");
  return best;
}

async function check(browser) {
  const { page, frame, click, done } = await play(browser, { width: 1120, height: 700, low: false });
  await page.addStyleTag({ content: "*{transition:none!important}" });
  await frame(6, 50);
  await click("#inspect");
  await click("#studySwarm");
  await click("#portrait");
  await frame(12, 50);
  const { data, info } = await sharp(await page.screenshot({ scale: "css" }))
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const left = pupil(data, info.width, 496, 356);
  const right = pupil(data, info.width, 614, 356);
  assert.ok(Math.abs(left.x - right.x) < 6, "Pout's pupils must look in the same direction");
  assert.ok(Math.abs(left.y - right.y) < 9, "Pout’s eyes must sit level below the brow");
  await click("#studyScout");
  await frame(4, 50);
  await click("#holdPose");
  await frame(4);
  assert.equal(await page.getAttribute("#holdPose", "aria-label"), "Play animation");
  // Keep the face and fringe below the gallery header gradient (21vh).
  // Chrome can round that overlay by one channel level between composites.
  const face = () => page.screenshot({ clip: { x: 415, y: 155, width: 290, height: 280 } });
  const resting = await face();
  await frame(52, 50);
  assert.ok(resting.equals(await face()), "a paused face, fringe and eyes must remain still");
  await page.keyboard.press("a");
  await frame(2);
  assert.ok(!resting.equals(await face()), "the face must turn with the model");
  for (const [width, height] of [
    [480, 320],
    [1110, 1200],
  ]) {
    await page.setViewportSize({ width, height });
    await frame(2);
    const [name, tabs] = await Promise.all(
      ["#studyName", "#lineups"].map((id) => page.locator(id).boundingBox()),
    );
    assert.ok(
      name.x + name.width <= tabs.x || name.y + name.height <= tabs.y,
      "Mikasa name overlaps tabs at " + width,
    );
  }
  await done();
  console.log("Aligned Titan eyes and a stable, rotatable Mikasa close-up passed");
}
(async () => {
  const browser = await launch();
  try {
    await check(browser);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
