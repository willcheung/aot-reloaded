// Start this checkout's real web build with an in-memory development board.
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { readdirSync } = require("node:fs");
const { join } = require("node:path");
const sharp = require("sharp");
const { launch, play } = require("../helpers/chrome.cjs");
const { checkPowers, unlock } = require("../helpers/scout-powers.cjs");
const server = require("../../scripts/serve.cjs");

async function checkMedia(page) {
  const assets = readdirSync(join(__dirname, "../../dist/assets")).filter((name) =>
    /\.(webp|mp3)$/.test(name),
  );
  for (const name of [
    "scouts",
    "levi",
    "armin",
    "hange",
    "mikasa",
    "ward-team",
    "ward-calls",
    "brass",
    "strings",
  ]) {
    assert.ok(
      assets.some((file) => file.startsWith(name + "-")),
      name + " missing",
    );
  }
  const counts = await page.evaluate(async (names) => {
    const audio = new OfflineAudioContext(2, 1, 44100);
    const decoded = { images: 0, audio: 0 };
    for (const name of names) {
      const response = await fetch("/assets/" + name);
      if (!response.ok) throw Error(name + " returned " + response.status);
      if (name.endsWith(".mp3")) {
        const track = await audio.decodeAudioData(await response.arrayBuffer());
        if (track.duration <= 0 || !track.getChannelData(0).some((n) => Math.abs(n) > 0.002))
          throw Error(name + " silent");
        decoded.audio++;
      } else {
        const bitmap = await createImageBitmap(await response.blob());
        if (!bitmap.width || !bitmap.height) throw Error(name + " empty");
        bitmap.close();
        decoded.images++;
      }
    }
    return decoded;
  }, assets);
  assert.ok(counts.images >= 20 && counts.audio >= 4);
  console.log("Decoded", counts);
}

async function checkCampaign(game) {
  const { page, click, ready, frame, status } = game;
  await click("#campaign");
  assert.equal(await page.locator("#chapters button:disabled").count(), 2);
  await unlock(page, ready);
  await click("#campaign");
  const chapters = ["The First Breach", "The Bell", "The Last Flare"];
  for (const [i, title] of chapters.entries()) {
    await click("#chapters button:nth-child(" + (i + 1) + ")");
    assert.equal(await page.textContent("#missionTitle"), title);
    if (!i) assert.ok(await page.isVisible("#rematchStory"));
    await click("#deployStory");
    await frame(2);
    assert.equal((await status()).screen, "play");
    assert.equal(await page.isVisible("#skills"), i > 0);
    if (i) assert.equal(await page.locator("#skills button:enabled").count(), 1);
    await page.keyboard.press("p");
    await click("#quit");
    assert.equal((await status()).screen, "campaign");
  }
  await click("#backTitleStory");
  await click("#arcadeLink");
  console.log("Campaign", chapters.join(", "), "and six-ring rematch");
}

async function main() {
  const app = server();
  // If the player's Cloud preview is already on IPv4, use IPv6 loopback for QA.
  const host = process.env.QA_LOOPBACK === "ipv6" ? "::1" : "127.0.0.1";
  const base = "http://" + (host === "::1" ? "[::1]" : host) + ":3000/";
  app.listen(3000, host);
  await once(app, "listening");
  let browser;
  try {
    assert.equal((await fetch(base)).status, 200);
    for (const path of [".env", ".git/config", "local/leaderboard.json", "local/openings.m4a"]) {
      assert.equal((await fetch(base + path)).status, 404);
    }
    browser = await launch();
    const game = await play(browser, { localSite: base, landing: true, width: 960, height: 600, mute: true });
    try {
      const { page } = game;
      await checkMedia(page);
      await checkCampaign(game);
      const renders = [];
      await checkPowers(game, "keys", async () => {
        const pixels = await page.screenshot({ clip: { x: 240, y: 120, width: 480, height: 340 } });
        const { channels } = await sharp(pixels).stats();
        assert.ok(
          channels.slice(0, 3).some((c) => c.stdev > 12),
          "empty gameplay frame",
        );
        renders.push(pixels);
      });
      assert.equal(renders.length, 5);
      assert.ok(!renders[1].equals(renders[2]), "Vault did not animate");
      for (const [i, frame] of renders.entries())
        assert.ok(!renders.slice(0, i).some((other) => other.equals(frame)));
      console.log("Verified the local build on", base, "with Chromium", browser.version());
    } finally {
      await game.done();
    }
  } finally {
    if (browser) await browser.close();
    app.close();
  }
}
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
