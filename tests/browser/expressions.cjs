// Sample the rendered eyes, including the UV mapping and skin shader.
// In the original face the two pupils were offset inward by ~18 px each.
const assert = require("node:assert/strict");
const sharp = require("sharp");
const { launch, play } = require("../helpers/chrome.cjs");
function pupil(data, width, cx, cy) {
  function patch(x) {
    let light = 0;
    for (let y = -4; y <= 4; y++)
      for (let dx = -3; dx <= 3; dx++) light += data[(cy + y) * width + cx + x + dx];
    return light / 63;
  }
  let offset = 0;
  for (let x = -20; x <= 20; x++) if (patch(x) < patch(offset)) offset = x;
  assert.ok(Math.min(patch(-15), patch(15)) - patch(offset) > 24, "missing visible iris in the eye opening");
  assert.ok(Math.abs(offset) < 8, "pupil displaced " + offset + " px from the centre of its socket");
  return offset;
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
  const left = pupil(data, info.width, 496, 362);
  const right = pupil(data, info.width, 614, 345);
  assert.ok(Math.abs(left - right) < 6, "Pout's pupils must look in the same direction");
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
