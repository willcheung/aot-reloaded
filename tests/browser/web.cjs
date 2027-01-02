const assert = require("node:assert/strict");
const { once } = require("node:events");
const { join } = require("node:path");
const { readdirSync } = require("node:fs");
const { isolatedContext, launch, dir } = require("../helpers/chrome.cjs");
const server = require("../../scripts/serve.cjs");

async function check(browser, base, mobile) {
  const ctx = await isolatedContext(browser, {
    viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    isMobile: mobile,
    hasTouch: mobile,
  });
  const page = await ctx.newPage();
  // Software WebGL can take longer to deliver frames and screenshots.
  const qaTimeout = Number(process.env.QA_TIMEOUT_MS) || 0;
  if (qaTimeout > 0) page.setDefaultTimeout(qaTimeout);
  const loadTimeout = Math.max(45000, qaTimeout);
  const failures = [];
  const requests = new Set();
  page.on("pageerror", (error) => failures.push(error.message));
  page.on("console", (message) => {
    if (
      /Using the standard (Armin|Levi|Mikasa|attack) model|THREE.GLTFLoader|GL_INVALID|shader error/i.test(
        message.text(),
      )
    )
      failures.push(message.text());
  });
  page.on("response", (response) => {
    if (!response.url().startsWith(base)) return;
    const path = new URL(response.url()).pathname;
    if (!response.ok()) failures.push([path, response.status()]);
    requests.add(path);
  });
  await page.addInitScript(() => {
    // Observe the two decoded loop sources while the real game clock runs.
    window.stems = [];
    window.dispatches = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.loop && this.buffer?.duration > 100) window.stems.push(this.buffer.duration);
      if (!this.loop && this.buffer?.duration > 43 && this.buffer.duration < 44)
        window.dispatches.push(args.slice(1));
      return start.apply(this, args);
    };
  });
  const click = (id) => (mobile ? page.tap(id) : page.click(id));
  try {
    await page.goto(base);
    await page
      .waitForSelector("body[data-ready][data-screen=menu]", { state: "attached", timeout: loadTimeout })
      .catch((error) => {
        assert.deepEqual(failures, [], "Failed to load required game assets");
        throw error;
      });
    assert.equal(await page.title(), "Attack on Titan Reloaded · Titan Hunt");
    await page.evaluate(() => document.fonts.ready);
    assert.equal(
      await page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").length),
      2,
    );
    const readyFaces = await page.locator("#faces canvas").evaluateAll((tiles) =>
      tiles.map((tile) => {
        const { data } = tile.getContext("2d").getImageData(0, 0, tile.width, tile.height);
        // A filled centre and a spread of highlights and shadows in every tile.
        let min = 255,
          max = 0;
        for (let i = 0; i < data.length; i += 4) {
          min = Math.min(min, data[i]);
          max = Math.max(max, data[i]);
        }
        return (
          max - min > 80 && data[4 * Math.floor((tile.width * tile.height) / 2 + tile.width / 2) + 3] > 240
        );
      }),
    );
    assert.deepEqual(
      readyFaces,
      Array(7).fill(true),
      "All seven portraits must be painted when the menu opens",
    );
    await page.screenshot({ path: join(dir, mobile ? "web-phone.jpg" : "web-desktop.jpg") });
    assert.ok(await page.isVisible("#campaign"));
    assert.ok(await page.isHidden("#choose"));
    await click("#arcadeLink");
    assert.equal(await page.getAttribute("#swarm", "aria-pressed"), "true");
    await click("#settings");
    assert.equal(await page.textContent("#songName"), "Bells of Vesper");
    assert.ok(await page.isHidden("#nextOpening"));
    // Check that a camera change survives an actual reload on the served origin.
    await click("#lookSpeed");
    await click("#invertY");
    assert.match(await page.textContent("#lookSpeed"), /125%/);
    assert.equal(await page.getAttribute("#invertY", "aria-pressed"), "true");
    // Simulate opening the walkthrough link with saved settings. The fragment
    // is a menu preset, never a shortcut past the user's Start gesture.
    await page.goto(new URL("#dive", base).href);
    await page.reload();
    await page.waitForSelector("body[data-ready][data-screen=menu]", {
      state: "attached",
      timeout: loadTimeout,
    });
    assert.equal(await page.getAttribute("#hunt", "aria-pressed"), "true");
    assert.equal(await page.textContent("#selection"), "Female Titan");
    assert.match(
      await page.textContent("#description"),
      mobile ? /Hold Hook.*tap Strike.*before blue.*dive/ : /Hold Space.*click once.*before blue.*dive/,
    );
    const tip = await page.textContent("#description");
    await click('#faces button[aria-label="Beast Titan"]');
    assert.equal(await page.textContent("#description"), tip);
    await click('#faces button[aria-label="Armored Titan"]');
    assert.match(
      await page.textContent("#description"),
      mobile ? /Tap Strike for each cut/ : /Click once for each cut/,
    );
    await page.goto(new URL("#guard-break", base).href);
    await page.reload();
    await page.waitForSelector("body[data-ready][data-screen=menu]", {
      state: "attached",
      timeout: loadTimeout,
    });
    assert.equal(await page.getAttribute("#hunt", "aria-pressed"), "true");
    assert.equal(await page.getAttribute("#ward", "aria-pressed"), "true");
    assert.equal(await page.textContent("#selection"), "Armored Titan");
    assert.match(
      await page.textContent("#description"),
      mobile ? /Hook.*Strike.*arm.*leg/ : /Space.*click.*arm.*leg/,
    );
    await click("#elderwood");
    assert.doesNotMatch(await page.textContent("#description"), /guarding arm/);
    await page.goto(new URL("#leg-combo", base).href);
    await page.reload();
    await page.waitForSelector("body[data-ready][data-screen=menu]", {
      state: "attached",
      timeout: loadTimeout,
    });
    assert.equal(await page.getAttribute("#hunt", "aria-pressed"), "true");
    assert.equal(await page.getAttribute("#ward", "aria-pressed"), "true");
    assert.equal(await page.textContent("#selection"), "Attack Titan");
    assert.match(
      await page.textContent("#description"),
      mobile ? /Aim at a leg.*Hook.*Strike/ : /Aim at a leg.*Space.*click/,
    );
    await page.screenshot({ path: join(dir, mobile ? "combo-phone.jpg" : "combo-desktop.jpg") });
    await click("#elderwood");
    assert.doesNotMatch(await page.textContent("#description"), /leg/i);
    await click("#ward");
    await click("#settings");
    assert.match(await page.textContent("#lookSpeed"), /125%/);
    assert.equal(await page.getAttribute("#invertY", "aria-pressed"), "true");
    await click("#resume");
    await click("#start");
    await page.waitForSelector("body[data-screen=play]", { state: "attached" });
    await page.waitForFunction(() => window.stems.length >= 2, null, { timeout: Math.max(15000, qaTimeout) });
    if (!mobile) {
      await page.waitForFunction(() => document.querySelector("#lock").textContent === "Free look");
      assert.equal(await page.locator("#freeLook, #lookHint").count(), 0);
      await page.keyboard.down("Space");
      await page.waitForFunction(() => document.querySelector("#lock").textContent === "Grappled");
      await page.keyboard.up("Space");
      await page.keyboard.press("p");
    } else await click("#pauseGame");
    await page.waitForSelector("body[data-screen=panel]", { state: "attached" });
    // Precision players should see an explanation when they reopen the
    // link, with the switch still in the state they chose.
    await click("#grappleAssist");
    assert.equal(await page.getAttribute("#grappleAssist", "aria-checked"), "false");
    await page.reload();
    await page.waitForSelector("body[data-ready][data-screen=menu]", {
      state: "attached",
      timeout: loadTimeout,
    });
    assert.match(await page.textContent("#description"), /turn on Grapple assist/i);
    await click("#swarm");
    assert.match(await page.textContent("#description"), /scenery/);
    const count = (ext) => [...requests].filter((path) => ext.test(path)).length;
    assert.equal(count(/\.(webp|png)$/) - count(/\/levi-.*\.webp$/), 19);
    assert.equal(count(/\/attack-.*\.webp$/), 0, "the procedural atlas is only needed on fallback");
    assert.equal(count(/\/levi-.*\.webp$/), 1);
    for (const actor of ["armin", "levi", "mikasa", "attack"]) {
      assert.equal(count(new RegExp("/assets/" + actor + "-[A-Z0-9]{8}\\.glb$")), 1, actor + " model");
    }
    assert.equal(count(/\.mp3$/), 2);
    assert.equal(count(/\.m4a$/), 0);
    const scores = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/api/scores") scores.push(request.method());
    });
    await page.goto(new URL("#campaign", base).href);
    await page.reload();
    await page.waitForSelector("body[data-ready][data-screen=campaign]", {
      state: "attached",
      timeout: loadTimeout,
    });
    assert.equal(await page.textContent("#missionTitle"), "The First Breach");
    await page.locator("#chapterArt").evaluate((img) => img.decode());
    await click("#deployStory");
    await page.waitForFunction(() => window.dispatches.length > 0, null, {
      timeout: Math.max(12000, qaTimeout),
    });
    assert.deepEqual(await page.evaluate(() => window.dispatches[0]), [0, 2.2]);
    if (mobile) await click("#pauseGame");
    else await page.keyboard.press("p");
    await click("#pauseLog");
    assert.ok(await page.isHidden("#logNote"));
    await click("#transcript li:first-child button");
    await page.waitForFunction(() => window.dispatches.length === 2);
    assert.deepEqual(await page.evaluate(() => window.dispatches[1]), [0, 2.2]);
    await click("#closeLog");
    assert.equal(count(/\/ward-calls-.*\.mp3$/), 1);
    assert.deepEqual(scores, [], "campaign must never start a ranked run");
    assert.deepEqual(failures, []);
    console.log(
      "WEB",
      mobile ? "phone" : "desktop",
      "menu, leg combo link, saved camera settings, fonts, 19 textures, four models, stereo score, hunt and unranked campaign voice passed",
    );
  } finally {
    await ctx.close();
  }
}

async function checkTitanFallback(browser, base) {
  const ctx = await isolatedContext(browser, { viewport: { width: 900, height: 600 } });
  try {
    const page = await ctx.newPage();
    if (Number(process.env.QA_TIMEOUT_MS) > 0) page.setDefaultTimeout(Number(process.env.QA_TIMEOUT_MS));
    const errors = [];
    const warnings = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (/GL_INVALID|shader error/i.test(message.text())) errors.push(message.text());
      if (message.text().includes("Using the standard attack model")) warnings.push(message.text());
    });
    await page.route(/\/attack-[A-Z0-9]{8}\.glb$/, (route) => route.fulfill({ status: 404 }));
    const atlas = page.waitForResponse(/\/attack-.*\.webp$/);
    await page.goto(base + "#arcade");
    assert.ok((await atlas).ok());
    await page.click("#hunt");
    await page.click("#faces button:first-child");
    await page.click("#inspect");
    // The fixed game panels do not give the body a visible layout box.
    const name = await page.waitForSelector('body[data-screen="gallery"] #studyName');
    assert.equal(await name.textContent(), "Attack Titan");
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    assert.equal(warnings.length, 1);
    assert.deepEqual(errors, []);
    console.log("WEB Attack Titan Inspect with unavailable GLB passed");
  } finally {
    await ctx.close();
  }
}

async function main() {
  const app = server();
  const browser = await launch();
  try {
    let base = process.env.GAME_URL;
    if (!base) {
      const files = readdirSync(join(__dirname, "../../dist"), { recursive: true });
      assert.deepEqual(
        files.filter((name) => /(?:^|\/)(?:arena(?:[.-]|$)|studio\/|offline\/)/i.test(name)),
        [],
      );
      app.listen(0, "127.0.0.1");
      await once(app, "listening");
      base = "http://127.0.0.1:" + app.address().port + "/";
      for (const name of ["package.json", "src/main.js", "local/openings.m4a", "offline/personal.html"]) {
        assert.equal((await fetch(base + name)).status, 404);
      }
    }
    for (const name of ["arena.html", "offline/arena.html", "studio/arena/"]) {
      assert.equal(
        (await fetch(new URL(name, base), { method: "HEAD" })).status,
        404,
        name + " must stay private",
      );
    }
    await check(browser, base, false);
    await check(browser, base, true);
    await checkTitanFallback(browser, base);
  } finally {
    if (app.listening) app.close();
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
