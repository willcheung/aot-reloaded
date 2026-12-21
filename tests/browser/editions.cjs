const { isolatedContext, launch, dir, url } = require("../helpers/chrome.cjs");
const assert = require("node:assert/strict");
const path = require("node:path");

// Exercise the actual relative links, including browser Back from the
// single-file games. A moved folder should need neither a server nor a login.
async function editions(browser) {
  const ctx = await isolatedContext(browser, { offline: true, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  try {
    const menu = new URL("compare.html", url).href;
    await page.goto(menu);
    assert.match(await page.title(), /^Attack on Titan Reloaded/);
    assert.equal(await page.textContent("h1"), "Attack on Titan Reloaded");
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(async () => {
      const poster = new Image();
      poster.src = document.querySelector("video").poster;
      await poster.decode();
    });
    await page.waitForFunction(() => document.querySelector("video").readyState >= 1);
    assert.equal(await page.evaluate(() => document.querySelector("video").paused), true);
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [844, 390],
      [1280, 720],
      [1440, 900],
    ]) {
      await page.setViewportSize({ width, height });
      const painted = () =>
        page.evaluate(
          () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
        );
      await painted();
      const ok = await page.evaluate(() => {
        const links = [...document.querySelectorAll("nav a")];
        return (
          links.length === 9 &&
          links.every((e) => {
            const b = e.getBoundingClientRect();
            return (
              b.width > 0 &&
              b.top >= 0 &&
              b.height >= 42 &&
              b.left >= 0 &&
              b.right <= innerWidth &&
              b.bottom <= innerHeight + 1
            );
          }) &&
          document.documentElement.scrollWidth <= innerWidth
        );
      });
      assert.ok(ok, `Nine reachable links at ${width}x${height}`);
      await page.screenshot({
        path: path.join(dir, "editions-" + width + ".jpg"),
        quality: 91,
      });
      if (await page.evaluate(() => document.documentElement.scrollHeight > innerHeight)) {
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await painted();
        await page.screenshot({ path: path.join(dir, "editions-clip-" + width + ".jpg"), quality: 91 });
        await page.evaluate(() => window.scrollTo(0, 0));
      }
    }
    for (const [index, label] of [
      [5, "Moves"],
      [7, "Scout hunt"],
      [6, "Swarm"],
      [4, "Falls"],
      [3, "Flight"],
      [2, "Beast"],
      [1, "First poses"],
      [0, "Hunt"],
    ]) {
      await page.getByRole("button", { name: label, exact: true }).click();
      await page.waitForFunction((i) => {
        const m = document.querySelector("video");
        const chapter = {
          "reloaded.mp4": 0,
          "stance-comparison.mp4": 1,
          "beast-comparison.mp4": 2,
          "flight-comparison.mp4": 3,
          "motion.mp4": 4 + Number(m.currentTime >= 20.8),
          "comparison.mp4": 6 + Number(m.currentTime >= 125 / 30),
        }[m.currentSrc.split("/").at(-1)];
        return (
          m.readyState >= 2 &&
          !m.paused &&
          chapter === i &&
          document.querySelectorAll(".seek button")[i].getAttribute("aria-pressed") === "true"
        );
      }, index);
      await page.evaluate(async () => {
        const movie = document.querySelector("video");
        movie.pause();
        const image = new Image();
        image.src = movie.poster;
        await image.decode();
      });
    }
    const versions = [
      ["swarm-before/index.html", /Swarm \(reconstruction\)/, /Defend the bell/i],
      ["index.html", /^Attack on Titan Reloaded · Titan Hunt/, /Defend the bell/i],
      ["pre-refinement/index.html", /^Attack on Titan Reloaded · Titan Hunt/, /Defend the bell/i],
      ["pre-guard/index.html", /^AoT Evolution · Titan Hunt/, /Defend the bell/i],
      ["pre-elderwood/index.html", /^AoT Evolution · Titan Hunt/, /Defend the bell/i],
      ["first-moves/index.html", /Titan Hunt/, /Defend the bell/i],
      ["first-physics/index.html", /Titan Hunt/, /Defend the bell/i],
      ["before/index.html", /Seven Titans \(reconstruction\)/, /Begin hunt/i],
      ["classic/index.html", /Vesper Ward/, /hunt/i],
    ];
    for (const [file, title, text] of versions) {
      await page.locator("nav a[href='" + file + "']").click();
      await page.locator("#start:enabled").waitFor({ state: "visible" });
      assert.equal(page.url(), new URL(file, url).href);
      assert.match(await page.title(), title);
      assert.match(await page.innerText("#start"), text);
      if (file === "swarm-before/index.html") {
        await page.locator("#audio").click();
        assert.equal(await page.getAttribute("#audio", "aria-label"), "Enable sound");
      } else if (file === "index.html") {
        assert.equal(
          await page.getAttribute("#audio", "aria-label"),
          "Mute sound",
          "the reconstruction's mute setting leaked into the current game",
        );
      }
      await page.goBack();
      await page.locator("nav").waitFor({ state: "visible" });
      assert.equal(page.url(), menu);
    }
    await page.locator('nav a[href="swarm-before/index.html"]').click();
    await page.locator("#start:enabled").waitFor({ state: "visible" });
    assert.equal(
      await page.getAttribute("#audio", "aria-label"),
      "Enable sound",
      "the reconstruction lost its own mute setting",
    );
    assert.deepEqual(errors, []);
    console.log(
      "EDITION MENU · five viewports, reduced motion, eight chapters, nine games, separate Swarm reconstruction settings and browser Back passed offline",
    );
  } finally {
    await ctx.close();
  }
}
module.exports = editions;
if (require.main === module)
  (async () => {
    const browser = await launch();
    try {
      await editions(browser);
    } finally {
      await browser.close();
    }
  })().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
