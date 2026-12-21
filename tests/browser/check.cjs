const { pressMouse, launch, play } = require("../helpers/chrome.cjs");
const assert = require("node:assert/strict");
async function hunt(browser, night) {
  const {
    page: p,
    frame,
    click,
    status,
    waitCue,
    waitOpening,
    keys,
    done,
    ready,
    errors,
  } = await play(browser, { width: 800, height: 500 });
  const key = p.keyboard;
  assert.equal((await status()).screen, "menu");
  await click("#learn");
  assert.equal((await status()).heading, "Field guide");
  await click("#resume");
  await click("#audio");
  assert.equal(await p.locator("#audio").getAttribute("title"), "Mute sound");
  await click("#audio");
  await click("#settings");
  await click("#quality");
  assert.match(await p.locator("#quality").innerText(), /High/i);
  await click("#quality");
  await click("#quality");
  await click("#motion");
  await click("#tipsToggle");
  await click("#resume");
  await p.reload();
  await ready();
  await click("#settings");
  assert.match(await p.locator("#motion").innerText(), /off/i);
  assert.match(await p.locator("#tipsToggle").innerText(), /off/i);
  await click("#motion");
  await click("#tipsToggle");
  await click("#resume");
  if (night) await click("#dayTime");
  await click("#hunt");
  for (let i = 0; i < 7; i++) {
    await click("#faces button:nth-child(" + (i + 1) + ")");
    await frame(1, 51);
    assert.equal(await p.locator("#faces button[aria-pressed=true]").count(), 1);
  }
  await click("#faces button:first-child");
  await click("#start");
  assert.equal(await p.locator("#timer").isVisible(), night);
  await frame();
  assert.equal((await status()).lock, "Free look");
  await frame();
  await key.down("q");
  await frame(5, 65);
  assert.equal((await status()).lock, "Roof line");
  await key.up("q");
  await key.press("p");
  let pause = await status();
  assert.equal(pause.heading, "Paused");
  await frame(6, 50);
  assert.deepEqual(await status(), pause);
  await click("#instructions");
  await click("#resume");
  assert.equal((await status()).heading, "Paused");
  await click("#resume");
  await key.down("e");
  await frame(3, 41);
  assert.equal((await status()).lock, "Roof line");
  await key.up("e");
  await key.press("Escape");
  await click("#restart");
  assert.equal((await status()).lock, "Free look");
  // A jump leaves the grapple trigger free, even with a valid target.
  await p.mouse.down({ button: "right" });
  await frame(2, 40);
  assert.equal((await status()).lock, "Free look");
  assert.equal((await status()).gas, "100");
  await p.mouse.up({ button: "right" });
  await key.down("Space");
  await frame(8, 55);
  assert.equal((await status()).lock, "Grappled");
  const tank = () => p.locator("#gasBar").evaluate((el) => 100 * parseFloat(el.style.transform.slice(7)));
  const beforeDash = await tank();
  await key.up("Space");
  await frame(2, 50);
  assert.equal((await status()).lock, "Free look");
  await key.press("Shift");
  await frame();
  assert.ok(Math.abs(beforeDash - (await tank()) - 0.5) < 0.0002);
  await key.press("p");
  await click("#restart");
  // After Restart the pointer is captured. Moving to a fixed screen
  // coordinate would turn the camera by a layout-dependent amount.
  assert.equal(await p.getAttribute("#reticle", "data-hook"), "titan");
  await key.down("Space");
  await frame(1, 50);
  assert.equal(await p.getAttribute("#lock", "data-line"), "titan");
  assert.equal(await waitCue("Strike", 120, 50), true);
  await p.mouse.down();
  await p.mouse.up();
  await frame(7, 50);
  assert.equal((await status()).score, 0, "the Scout is still travelling");
  await frame(26, 50);
  assert.ok((await status()).score > 0, "left click while reeling");
  await key.up("Space");
  await key.press("p");
  await click("#restart");
  await key.down("Space");
  let count = 0,
    knees = new Set(),
    targets = new Set();
  for (let i = 0; i < 110; i++) {
    let state = await waitOpening(1000 / 15, keys);
    if (state === "dodge") {
      await key.press("Shift");
      await frame(1, 1000 / 15);
      continue;
    }
    if (state === "Victory" || state === "Defeat" || state === "Out of time") break;
    assert.equal(state, true, "No opening at " + JSON.stringify(await status()));
    targets.add((await status()).target);
    if (!count) {
      await key.press("p");
      await key.up("Space");
      await key.press("p");
      await key.down("Space");
    }
    await frame(2, 1000 / 15);
    const current = await status();
    if (!current.on || !(await p.isVisible("#cue.on"))) continue;
    const zone = await p.textContent("#partLabel");
    await pressMouse(p, { power: zone === "Nape" });
    await frame(6, 1000 / 15);
    if (process.env.VERBOSE) {
      const q = await status();
      console.log(i, q.target, q.score, q.cue, q.on, q.lock, zone);
    }
    if (zone.endsWith("leg")) knees.add(current.target);
    else if (zone === "Nape") count++;
    assert.deepEqual(errors, []);
  }
  await key.up("Space");
  const result = await status();
  console.log(night ? "NIGHT" : "DAY", result.heading, count, targets.size, result.score);
  assert.equal(result.heading, "Victory", JSON.stringify(result));
  assert.equal(count, night ? 27 : 22);
  assert.ok(
    knees.has("Armored Titan") && knees.has("Colossal Titan"),
    "both fortified napes require a leg break",
  );
  assert.deepEqual(
    [...targets].sort(),
    ["Armored", "Attack", "Beast", "Colossal", "Female"].map((name) => name + " Titan"),
  );
  assert.match(result.result, /personal best/i);
  await click("#resume");
  assert.equal((await status()).score, 0);
  await key.press("p");
  await click("#quit");
  await p.reload();
  await ready();
  assert.equal(
    await p.evaluate((k) => Number(localStorage.getItem("bellfall.2.hunt" + k)), night ? "night" : "day"),
    result.score,
  );
  await done();
}
async function duel(browser) {
  const { page: p, frame, click, status, done } = await play(browser);
  await click("#clash");
  await click("#faces button:nth-child(6)");
  await click("#nextRival");
  await click("#prevRival");
  await click("#start");
  assert.equal(
    await p
      .locator("#youName")
      .innerText()
      .then((s) => s.toLowerCase()),
    "beast",
  );
  await p.keyboard.down("w");
  for (let i = 0; i < 90; i++) {
    if ((await status()).screen !== "play") break;
    if (i % 10 === 3) await p.keyboard.press("k");
    else await pressMouse(p);
    await frame(6, 1000 / 15);
  }
  await p.keyboard.up("w");
  let win = await status();
  console.log("CLASH", win.heading, win.score);
  assert.equal(win.heading, "Victory");
  await click("#resume");
  await p.mouse.down({ button: "right" });
  await frame(2, 50);
  assert.equal((await status()).cue, "Guarding");
  await p.mouse.up({ button: "right" });
  await frame(430, 1000 / 15);
  assert.equal((await status()).heading, "Defeat");
  await click("#quit");
  assert.equal((await status()).screen, "menu");
  await done();
}
(async () => {
  let browser = await launch();
  try {
    if (process.argv.includes("--duel")) await duel(browser);
    else await hunt(browser, process.argv.includes("--night"));
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(String(e.stack).slice(0, 1150));
  process.exitCode = 1;
});
