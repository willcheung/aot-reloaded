const assert = require("node:assert/strict");
const { launch, play, fingersFor } = require("../helpers/chrome.cjs");
async function phone(browser, width, height) {
  const {
    ctx,
    page: p,
    frame,
    click,
    box,
    status,
    waitCue,
    waitOpening,
    shot,
    done,
  } = await play(browser, { touch: true, width, height });
  const { touch, release, move, look } = await fingersFor(ctx, p, box);
  for (let id of ["#start", "#learn", "#settings", "#dayTime", "#clash", "#hunt"]) await box(id);
  await click("#clash");
  await click("#faces button:nth-child(5)");
  assert.match(await p.locator("#selection").textContent(), /War Hammer/);
  assert.ok(await p.isDisabled("#start"));
  await click("#faces button:nth-child(2)");
  await click("#nextRival");
  await click("#start");
  assert.equal((await status()).screen, "play");
  for (let id of ["#tJump", "#tHook", "#tDash", "#tStrike", "#pad", "#pauseGame"]) await box(id);
  let pad = await box("#pad");
  await touch(0, pad);
  await touch(0, [pad[0] + 9, pad[1] - 29], "touchMove");
  await frame(2, 62);
  await touch(1, "#tJump");
  await frame(2, 62);
  assert.match((await status()).cue, /Guarding/i);
  await release(1);
  await release(0);
  await click("#pauseGame");
  await click("#quit");
  await click("#hunt");
  await click("#faces button:first-child");
  await click("#start");
  await touch(0, "#tRoof");
  await frame(4, 66);
  assert.equal((await status()).lock, "Roof line");
  await release(0);
  await frame(2, 60);
  assert.equal((await status()).lock, "Free look");
  await click("#pauseGame");
  assert.equal((await status()).heading, "Paused");
  await click("#restart");
  await touch(0, "#tHook");
  await frame(8, 66);
  assert.equal((await status()).lock, "Grappled");
  let hit = await waitCue("Strike", 90, 50);
  assert.equal(hit, true, JSON.stringify(await status()));
  await touch(1, "#tStrike");
  await frame(2, 60);
  await release(1);
  assert.equal((await status()).score, 0, "lifting the strike finger should not skip the approach");
  // The first unsteered high line turns over the shoulder before contact.
  await frame(11, 60);
  assert.equal((await status()).score, 0, "halfway through the dive");
  await frame(14, 60);
  const result = await status();
  assert.equal(await p.locator("#segments .half").count(), 1);
  assert.ok(result.score > 0, "two-finger cut failed");
  await release(0);
  await frame(5, 55);
  await click("#pauseGame");
  await click("#quit");
  assert.equal((await status()).screen, "menu");
  console.log("TOUCH", width, height, "first strike", result.score);
  if (width === 390 || width === 844) {
    const night = width === 390;
    if (night) await click("#dayTime");
    await click("#start");
    await touch(0, "#tHook");
    const targets = new Set();
    let cuts = 0,
      arms = 0,
      knees = 0;
    for (let i = 0; i < 110; i++) {
      const next = await waitOpening(1000 / 15, {
        hook: (on) => (on ? touch(0, "#tHook") : release(0)),
        move,
        look,
        dive: (on) => (on ? touch(31, "#tDive") : release(31)),
      });
      if (next === "dodge") {
        await touch(1, "#tDash");
        await frame(1, 1000 / 15);
        await release(1);
        continue;
      }
      if (next === "Victory") break;
      assert.equal(next, true, JSON.stringify(await status()));
      const player = await status();
      targets.add(player.target);
      await frame(2, 1000 / 15);
      if (!(await p.isVisible("#cue.on"))) continue;
      if (i === 0) await shot("touch-" + width + "-strike");
      const zone = await p.textContent("#partLabel");
      if (zone.endsWith("leg")) knees++;
      else if (zone.endsWith("arm")) arms++;
      else if (zone === "Nape") cuts++;
      const power = zone === "Nape" && (await p.textContent("#cue")).includes("2× damage");
      if (power) await touch(2, "#tDash");
      await touch(1, "#tStrike");
      await frame(1, 1000 / 15);
      await release(1);
      if (power) await release(2);
      await frame(5, 1000 / 15);
    }
    await release(0);
    const complete = await status();
    assert.equal(complete.heading, "Victory", JSON.stringify(complete));
    assert.equal(targets.size, 7);
    assert.equal(cuts, night ? 36 : 29);
    assert.ok(knees >= 2 && arms >= 1, "assisted leg and arm openings");
    await shot("touch-" + width + "-result");
    await click("#quit");
    assert.equal((await status()).screen, "menu");
    console.log("TOUCH HUNT", width, height, complete.heading, cuts, complete.score);
  }
  await done();
}
(async () => {
  let b = await launch();
  try {
    for (let [w, h] of [
      [844, 390],
      [390, 844],
      [667, 375],
      [360, 640],
    ])
      await phone(b, w, h);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(String(e.stack).slice(0, 1000));
  process.exitCode = 1;
});
