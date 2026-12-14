// Review the live, skinned figures from the same camera as a player.
const { launch, play, dir, fingersFor } = require("../tests/helpers/chrome.cjs");
const { execFileSync } = require("node:child_process");
const { copyFileSync } = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
async function review(browser) {
  const { page, frame, shot, click, done, status } = await play(browser, {
    width: 1600,
    height: 900,
    low: false,
  });
  await frame(10);
  await shot("menu");
  await click("#start");
  await frame(12);
  assert.equal((await status()).screen, "play");
  await shot("initial");
  await frame(38, 50);
  await shot("gait");
  await page.keyboard.down("Space");
  await frame(12, 50);
  await shot("reach");
  await frame(4, 50);
  await shot("pass");
  await done();
}

async function cast(browser, width = 1440, height = 900, touch = false) {
  const { page, ctx, frame, click, box, shot, status, done } = await play(browser, {
    width,
    height,
    touch,
    low: false,
  });
  const attr = (id) => page.locator("#" + id).textContent();
  const name = await attr("selection");
  const prefix = "cast-" + width + "-";
  await click("#inspect");
  await frame(4);
  await box("#studySwarm");
  await box("#studyBosses");
  await click("#studySwarm");
  assert.equal(await attr("perform"), "Run");
  await box("#groupRun");
  await click("#groupRun");
  await frame(12, 57);
  await shot(prefix + "pack");
  if (width === 390 && process.argv.includes("--stills")) {
    copyFileSync(
      path.join(dir, prefix + "pack.jpg"),
      path.resolve(__dirname, "../offline/procession-portrait.jpg"),
    );
  }
  await click("#holdPose");
  await frame(3);
  assert.equal(await page.getAttribute("#holdPose", "aria-label"), "Play animation");
  // A paused frame should be stable. Orbit and pinch must still affect the
  // camera while the group is held. Compare the center, away from controls.
  const sample = () =>
    page.screenshot({
      clip: { x: width * 0.35, y: height * 0.35, width: width * 0.3, height: height * 0.3 },
    });
  const held = await sample();
  await frame(6);
  assert.ok(held.equals(await sample()), "The group moved after pausing");
  if (touch) {
    const fingers = await fingersFor(ctx, page, box);
    await fingers.touch(1, [width * 0.39, height * 0.5]);
    await fingers.touch(2, [width * 0.61, height * 0.5]);
    await fingers.touch(2, [width * 0.736, height * 0.5], "touchMove");
    await fingers.release(2);
    await fingers.release(1);
  } else {
    await page.mouse.move(width / 2, height / 2);
    await page.mouse.down();
    await page.mouse.move(width * 0.44, height * 0.536, { steps: 4 });
    await page.mouse.up();
  }
  await frame(4);
  assert.ok(!held.equals(await sample()), "The camera did not move");
  assert.equal(await page.getAttribute("#holdPose", "aria-label"), "Play animation");
  await shot(prefix + "pack-detail");
  await click("#studyRight");
  await frame(12, 57);
  assert.equal(await page.getAttribute("#groupRun", "aria-pressed"), "true");
  await shot(prefix + "pack-sway");
  await click("#studyLeft");
  if (!touch || width < height) {
    for (let i = 1; i <= 8; i++) {
      if (touch) await click("#studyRight");
      else await page.keyboard.press("ArrowRight");
      await frame(13, 57);
      if (i === 3 || i === 6 || i === 8) await shot(prefix + "pack-" + i);
      if (!touch && i === 3 && process.argv.includes("--stills")) {
        // Widescreen cover, from the same controls as the viewer.
        await page.setViewportSize({ width: 1600, height: 900 });
        await page.mouse.move(800, 430);
        await page.mouse.down();
        await page.mouse.move(789, 459);
        await page.mouse.up();
        await page.mouse.move(1530, 792);
        await frame(1, 57);
        await shot(prefix + "cover");
        await page.setViewportSize({ width, height });
      }
    }
    if (touch) {
      await click("#studyRight");
      await click("#groupRun");
    } else {
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("4");
    }
    await frame(89, 57);
    await shot(prefix + "pack-turn");
  }
  if (process.argv.includes("--pack")) return done();
  const identifiers = new Set();
  for (let i = 0; i < 9; i++) {
    if (i) await click("#studyRight");
    const label = await attr("studyIndex");
    assert.match(label, new RegExp("^0" + (i + 1) + " / 09"));
    identifiers.add(label.split("·").at(-1).trim());
    await click("#portrait");
    await frame(12, 57);
    if (!touch || [0, 2, 3].includes(i)) await shot(prefix + i + "-face");
    await click("#perform");
    await frame(13, 57);
    await click("#holdPose");
    assert.equal(await page.locator("#holdPose").getAttribute("aria-label"), "Play animation");
    if (!touch || [0, 1, 2, 3, 6, 8].includes(i)) await shot(prefix + i + "-run");
    if (!touch) {
      for (let turn = 0; turn < 7; turn++) await page.keyboard.press("a");
      await frame(1);
      if ([0, 1, 3, 4, 7].includes(i)) await shot(prefix + i + "-side");
      await page.mouse.move(width * 0.6, height * 0.46);
      await page.mouse.down();
      await page.mouse.move(width * 0.6 - height * 0.3, height * 0.468);
      await page.mouse.up();
      await frame(2);
      await shot(prefix + i + "-back");
    }
    await click("#holdPose");
    await click("#fullBody");
    await frame(3);
    assert.equal(await page.getAttribute("#fullBody", "aria-pressed"), "true");
  }
  assert.equal(identifiers.size, 9);
  await click("#studyRight");
  assert.match(await attr("studyIndex"), /^01 \/ 09/);
  await click("#studyLeft");
  await click("#studyBosses");
  assert.equal(await attr("studyName"), name);
  assert.equal(await attr("perform"), "Attack");
  await page.keyboard.press("s");
  assert.match(await attr("studyIndex"), /^09 \/ 09/);
  await click("#groupRun");
  await frame(6);
  await click("#studyBosses");
  assert.ok(await page.isHidden("#groupRun"));
  await click("#studySwarm");
  await frame(2);
  await click("#galleryBack");
  await frame(3);
  assert.equal((await status()).screen, "menu");
  assert.equal(await attr("selection"), name);
  if (!touch) {
    await click("#dayTime");
    for (const key of ["i", "s", "4"]) await page.keyboard.press(key);
    await frame(3);
    assert.equal((await status()).screen, "gallery");
    assert.equal(await page.getAttribute("#groupRun", "aria-pressed"), "true");
    await shot(prefix + "pack-night");
    await page.keyboard.press("Space");
    assert.equal(await page.getAttribute("#holdPose", "aria-label"), "Play animation");
    await page.keyboard.press("Escape");
    await frame(3);
    assert.equal((await status()).screen, "menu");
    assert.equal(await attr("selection"), name);
    await click("#dayTime");
  }
  await click("#start");
  await frame(5);
  assert.equal((await status()).target, "Normal Titan");
  await done();
  console.log("SWARM VIEWER", width, height, "9 faces, runs, pause and return passed");
}
function stills() {
  const out = (name) => path.resolve(__dirname, "../offline", name + ".jpg");
  copyFileSync(path.join(dir, "cast-1440-pack.jpg"), out("procession"));
  copyFileSync(path.join(dir, "cast-1440-pack-night.jpg"), out("procession-night"));
  copyFileSync(path.join(dir, "cast-1440-cover.jpg"), out("prance-group"));
  copyFileSync(path.join(dir, "cast-1440-3-run.jpg"), out("prance"));
  // These are 9 frames from the rendered game. Keep the original framing
  // of the head and leave out Inspect's controls for the contact sheet.
  execFileSync("ffmpeg", [
    "-v",
    "error",
    "-y",
    "-framerate",
    "1",
    "-start_number",
    "0",
    "-i",
    path.join(dir, "cast-1440-%d-face.jpg"),
    "-vf",
    "crop=660:660,scale=480:480:flags=lanczos,tile=3x3",
    "-frames:v",
    "1",
    "-q:v",
    "2",
    out("swarm-faces"),
  ]);
}
(async () => {
  const browser = await launch();
  try {
    if (process.argv.includes("--pack")) {
      for (const [w, h] of [
        [390, 844],
        [768, 1024],
        [320, 568],
      ])
        await cast(browser, w, h, true);
      return;
    }
    if (!process.argv.includes("--gallery")) await review(browser);
    if (!process.argv.includes("--game")) {
      await cast(browser);
      if (process.argv.includes("--stills")) stills();
      if (!process.argv.includes("--desktop")) {
        for (const [w, h] of [
          [390, 844],
          [844, 390],
        ])
          await cast(browser, w, h, true);
      }
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(String(e.stack).slice(0, 1100));
  process.exitCode = 1;
});
