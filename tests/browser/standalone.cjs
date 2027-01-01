const { isolatedContext, launch, clock, fixtureURL } = require("../helpers/chrome.cjs");
const { pathToFileURL } = require("node:url");
const { mkdtempSync, copyFileSync, unlinkSync, rmdirSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
async function check(browser, file) {
  const ctx = await isolatedContext(browser, { offline: true, viewport: { width: 1024, height: 640 } });
  const p = await ctx.newPage();
  // On software WebGL a batch of frames can delay the next HUD read.
  const qaTimeout = Number(process.env.QA_TIMEOUT_MS) || 0;
  if (qaTimeout > 0) p.setDefaultTimeout(qaTimeout);
  const entry = await fixtureURL(p, pathToFileURL(file));
  const network = [],
    errors = [];
  p.on("request", (req) => {
    if (!req.url().startsWith("data:") && req.url() !== entry) network.push(req.url().slice(0, 160));
  });
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error" || /GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))
      errors.push(m.text().slice(0, 140));
  });
  await p.addInitScript(clock);
  await p.addInitScript(() => {
    const deny = () => {
      throw new DOMException("Unavailable here", "SecurityError");
    };
    Object.defineProperty(window, "localStorage", { get: deny });
    Object.defineProperty(navigator, "getGamepads", { value: deny });
  });
  await p.goto(entry);
  await p.waitForSelector("body[data-ready]", { state: "attached", timeout: Math.max(20000, qaTimeout) });
  const step = (n) => p.evaluate((n) => window.advance(n, 1000 / 30), n);
  const page = () => p.getAttribute("body", "data-screen");
  await step(4);
  const fonts = await p.evaluate(async () => {
    await document.fonts.ready;
    return Array.from(document.fonts, (f) => f.status);
  });
  assert.deepEqual(fonts, ["loaded", "loaded"]);
  assert.equal(await page(), "menu");
  assert.equal(await p.textContent("h1"), "Attack on Titan Reloaded");
  assert.equal(await p.title(), "Attack on Titan Reloaded · Titan Hunt");
  assert.equal(await p.getAttribute("canvas#game", "aria-label"), "Attack on Titan Reloaded game view");
  assert.ok(await p.isVisible("#campaign"));
  await p.locator("#arcadeLink").dispatchEvent("click");
  await p.locator("#hunt").dispatchEvent("click");
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("Enter");
  await step(2);
  assert.equal(await page(), "play");
  assert.equal(await p.textContent("#targetName"), "Female Titan");
  assert.equal(await p.textContent("#lock"), "Free look");
  await p.keyboard.down("Space");
  await step(21);
  assert.equal(await p.textContent("#lock"), "Grappled");
  await p.keyboard.up("Space");
  const restored = await p.evaluate(async () => {
    const canvas = document.getElementById("game");
    const gl = canvas.getContext("webgl2"),
      ext = gl.getExtension("WEBGL_lose_context");
    if (!ext) return false;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("WebGL did not restore")), 8000);
      canvas.addEventListener("webglcontextlost", () => setTimeout(() => ext.restoreContext(), 250), {
        once: true,
      });
      canvas.addEventListener(
        "webglcontextrestored",
        () => {
          clearTimeout(timer);
          resolve(true);
        },
        { once: true },
      );
      ext.loseContext();
    });
  });
  if (restored) {
    assert.equal(await page(), "panel");
    assert.equal(await p.textContent("#heading"), "Paused");
    await p.keyboard.press("Escape");
    await step(12);
    assert.equal(await page(), "play");
    assert.ok(await p.isHidden("#loading"));
  }
  await p.evaluate(() => window.dispatchEvent(new Event("blur")));
  assert.equal(await page(), "panel");
  await p.locator("#quit").evaluate((el) => el.click());
  await step(3);
  assert.equal(await page(), "menu");
  // With storage blocked, a finished flight should still unlock the
  // next mission and survive a trip back to the arcade menu.
  await p.keyboard.press("c");
  await p.keyboard.press("Enter");
  await p.keyboard.down("Space");
  await p.evaluate(() => {
    for (let i = 0; i < 650 && document.body.dataset.screen === "play"; i++) window.advance(1, 60);
  });
  await p.keyboard.up("Space");
  assert.equal(await page(), "campaign");
  assert.match(await p.textContent("#saveStatus"), /this session/);
  await p.keyboard.press("Escape");
  await p.keyboard.press("c");
  assert.equal(await p.textContent("#missionTitle"), "The Bell");
  assert.deepEqual(network, [], "the portable file requested another asset");
  assert.deepEqual(errors, []);
  console.log(
    "STANDALONE · moved single HTML, no storage or gamepad permission, zero external requests, both fonts loaded, WebGL restore",
    restored,
  );
  await ctx.close();
}
(async () => {
  const browser = await launch();
  const dir = mkdtempSync(path.join(tmpdir(), "bellfall-test-"));
  const copy = path.join(dir, "Attack on Titan Reloaded offline.html");
  try {
    copyFileSync(path.resolve(__dirname, "../../offline/index.html"), copy);
    await check(browser, copy);
  } finally {
    await browser.close();
    unlinkSync(copy);
    rmdirSync(dir);
  }
})().catch((e) => {
  console.error(String(e.stack).slice(0, 1120));
  process.exitCode = 1;
});
