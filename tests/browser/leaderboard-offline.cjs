const assert = require("node:assert/strict");
const { pressMouse, launch, play } = require("../helpers/chrome.cjs");

async function offline(b) {
  const { page, click, status, frame, done, shot, ready } = await play(b, {
    width: 960,
    height: 600,
    reduce: true,
  });
  const external = [];
  page.on("request", (req) => {
    if (
      req.url().startsWith("http") &&
      !(req.isNavigationRequest() && req.url() === page.url().split("#")[0])
    )
      external.push(req.url());
  });
  await click("#clash");
  await click("#faces button:nth-child(6)");
  await click("#start");
  await page.keyboard.down("w");
  for (let i = 0; i < 90 && (await status()).screen === "play"; i++) {
    if (i % 10 === 3) await page.keyboard.press("k");
    else await pressMouse(page);
    await frame(6, 1000 / 15);
  }
  await page.keyboard.up("w");
  assert.equal((await status()).heading, "Victory");
  assert.ok(await page.isHidden("#arcade"));
  assert.ok(await page.isHidden("#entry"));
  assert.match((await status()).result, /New personal best/i);
  const score = (await status()).score;
  await shot("arcade-combat");
  await click("#resume");
  assert.equal((await status()).screen, "play");
  await page.reload();
  await ready();
  assert.ok(await page.isHidden("#scores"));
  await page.keyboard.press("h");
  assert.equal((await status()).screen, "menu");
  assert.equal(await page.evaluate(() => Number(localStorage.getItem("bellfall.2.clashday"))), score);
  assert.deepEqual(external, []);
  await done();
  console.log("Offline duel, no separate leaderboard, personal record retained and no network requests");
}
(async () => {
  const b = await launch();
  try {
    await offline(b);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
