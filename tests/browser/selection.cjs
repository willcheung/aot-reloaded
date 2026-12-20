const assert = require("node:assert/strict");
const { launch, play } = require("../helpers/chrome.cjs");

async function menu(browser, width, height, touch) {
  const { page, click, frame, box, status, shot, done } = await play(browser, { width, height, touch });
  const label = (id) => page.textContent("#" + id);
  const face = (slot) => "#faces button:nth-child(" + slot + ")";
  const start = page.locator("#start");
  const inMenu = async () => assert.equal((await status()).screen, "menu");
  if (!touch)
    await page.evaluate(() => {
      const pad = { mapping: "standard", connected: true, index: 0, axes: [0, 0, 0, 0] };
      Object.defineProperty(navigator, "getGamepads", { value: () => [pad] });
      window.padStart = () => {
        window.advance();
        pad.buttons[9].pressed = true;
        window.advance();
        pad.buttons[9].pressed = false;
        window.advance();
      };
      pad.buttons = Array.from({ length: 17 }, () => ({ pressed: false }));
    });
  for (const [index, name] of [
    [3, "Jaw Titan"],
    [5, "War Hammer Titan"],
  ]) {
    await click(face(index));
    for (const mode of ["hunt", "swarm", "clash"]) {
      await click("#" + mode);
      await frame(3, 50);
      assert.equal(await label("selection"), name);
      assert.equal(await page.getAttribute(face(index), "aria-pressed"), "true");
      assert.match(await page.getAttribute(face(index), "aria-label"), /preview only/i);
      assert.match(
        await page.locator(face(index) + " canvas").evaluate((el) => getComputedStyle(el).filter),
        /grayscale\(1\)/,
      );
      assert.ok(await start.isDisabled());
      assert.equal(await label("launchLabel"), "Preview only");
      await box("#inspect");
      await click("#start");
      if (!touch) {
        await page.locator(face(index)).focus();
        await page.keyboard.press("Enter");
      }
      await inMenu();
      if ((index === 3 && mode === "hunt") || (index === 5 && mode === "clash")) {
        await page.evaluate(() =>
          Promise.all(
            document
              .querySelector("#menu")
              .getAnimations({ subtree: true })
              .filter((a) => a instanceof CSSTransition)
              .map((a) => a.finished),
          ),
        );
        await shot("preview-" + width + "-" + mode);
      }
      if (!touch) {
        await page.evaluate(() => window.padStart());
        await inMenu();
      }
    }
    await click("#inspect");
    await frame(2);
    assert.equal((await status()).screen, "gallery");
    assert.equal(await label("studyName"), name);
    await click("#galleryBack");
    assert.ok(await start.isDisabled());
    await click("#trial");
    assert.ok(await start.isEnabled());
    assert.equal(await label("launchLabel"), "Begin trial");
    await click("#swarm");
    assert.ok(await start.isDisabled());
  }
  await click("#clash");
  await click(face(4));
  for (let i = 0; i < 6; i++) {
    await click("#nextRival");
    assert.doesNotMatch(await label("rivalName"), /Jaw|War Hammer|Armored/);
  }
  assert.ok(await start.isEnabled());
  assert.equal(await label("launchLabel"), "Begin clash");
  if (touch) await click("#start");
  else await page.evaluate(() => window.padStart());
  assert.equal((await status()).screen, "play");
  await done();
  console.log("PREVIEW", width, height, "locks, Inspect, trial and playable selection passed");
}
(async () => {
  const b = await launch();
  try {
    await menu(b, 1440, 900, false);
    await menu(b, 390, 844, true);
    await menu(b, 844, 390, true);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e.stack.slice(0, 640));
  process.exitCode = 1;
});
