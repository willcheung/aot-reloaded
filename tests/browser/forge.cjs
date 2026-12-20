const { launch, play } = require("../helpers/chrome.cjs");
const assert = require("node:assert/strict");
async function check(b, width, height, touch) {
  let {
    ctx,
    page: p,
    frame,
    click,
    shot,
    box,
    status,
    done,
    ready,
  } = await play(b, { width, height, touch, low: false, reduce: true, fullCast: true });
  const cdp = await ctx.newCDPSession(p);
  const key = p.keyboard;
  let tag = "forge" + width + "-";
  async function fields() {
    return p.evaluate(() =>
      ["signature", "feedback", "selection", "powerValue", "warning"].map(
        (id) => document.getElementById(id).textContent,
      ),
    );
  }
  async function enter() {
    await click("#clash");
    await click("#faces button:nth-child(5)");
    await frame(1, 54);
    await shot(tag + "pick");
    await click("#start");
    await frame(3, 40);
    assert.equal((await status()).screen, "play");
  }
  if (!touch) {
    await key.press("ArrowLeft");
    await frame();
    assert.equal((await fields())[2], "Colossal Titan");
    await key.press("ArrowRight");
    await frame();
    assert.equal((await fields())[2], "Attack Titan");
  }
  await enter();
  if (!touch) {
    await key.press("e");
    await frame();
    assert.match((await fields())[0], /Briar/);
    await key.press("4");
    await frame();
    assert.match((await fields())[0], /Starfall/);
    await key.press("q");
    await frame();
    assert.match((await fields())[0], /Rampart/);
  }
  await click(touch ? "#tRoof" : "#forgeOpen");
  await frame();
  assert.equal((await status()).heading, "The Forge");
  const off = await status();
  await frame(10, 80);
  assert.deepEqual(await status(), off);
  for (let id of ["#sketch", "#designChoices", "#imprint", "#resume"]) await box(id);
  assert.ok(await p.locator("#imprint").isDisabled());
  if (touch)
    assert.equal(
      await p.locator("#sketch").evaluate((el) => getComputedStyle(el).touchAction),
      "none",
      "the Forge canvas must keep touch strokes while the surrounding panel scrolls",
    );
  await shot(tag + "empty");
  async function line(pts) {
    const r = await p.locator("#sketch").boundingBox();
    let start = true;
    for (let [u, v] of pts) {
      let x = r.x + r.width * u,
        y = r.y + r.height * v;
      if (touch)
        await cdp.send("Input.dispatchTouchEvent", {
          type: start ? "touchStart" : "touchMove",
          touchPoints: [{ x, y, id: 0 }],
        });
      else {
        await p.mouse.move(x, y, { steps: start ? 1 : 5 });
        if (start) await p.mouse.down();
      }
      start = false;
    }
    if (touch) await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    else await p.mouse.up();
  }
  await line([
    [0.1, 0.41],
    [0.91, 0.42],
  ]);
  assert.match((await fields())[1], /Drive/);
  await click("#undoLine");
  assert.ok(await p.locator("#imprint").isDisabled());
  await line([
    [0.5, 0.23],
    [0.5, 0.96],
  ]);
  assert.match((await fields())[1], /Launch/);
  await click("#eraseLines");
  let star = Array.from({ length: 11 }, (_, i) => {
    let t = (i * Math.PI) / 5,
      d = i % 2 ? 0.218 : 0.44;
    return [0.5 + (Math.sin(t) * d) / 1.5, 0.53 - Math.cos(t) * d];
  });
  await line(star);
  assert.match((await fields())[1], /Hold/);
  await shot(tag + "ink");
  await click("#imprint");
  await frame();
  assert.equal((await status()).screen, "play");
  assert.match((await fields())[0], /Imprint/);
  if (touch) await click("#tHook");
  else await key.press("k");
  await frame(1, 40);
  await frame(18, 65);
  await shot(tag + "wind");
  await frame(10, 60);
  assert.ok((await status()).score > 0, "drawn shape did not score");
  await shot(tag + "hit");
  await click("#pauseGame");
  await click("#quit");
  if (!touch) {
    await p.reload();
    await ready();
    await enter();
    await key.press("5");
    await frame();
    assert.match((await fields())[0], /Imprint/);
    await key.press("r");
    await frame();
    assert.equal((await status()).heading, "The Forge");
    assert.match((await fields())[1], /Hold/);
    await key.press("Escape");
    assert.equal((await status()).screen, "play");
    for (let i = 0; i < 4; i++) {
      await key.press("p");
      await click("#restart");
      await key.press("r");
      await frame();
      await click("#designChoices button:nth-child(" + (1 + i) + ")");
      await frame();
      assert.match((await fields())[0], new RegExp(["Spire", "Briar", "Rampart", "Starfall"][i]));
      await key.down("Space");
      const n = [41, 37, 26, 49][i];
      await frame(n, 1000 / 30);
      await key.up("Space");
      await shot(tag + i + "a");
      await frame(12, 1000 / 30);
      await shot(tag + i + "b");
      if (i === 2) assert.match((await status()).cue, /Shielded/);
      else assert.ok((await status()).score > 0, "preset " + i + " did not connect");
    }
  }
  await done();
  console.log("FORGE", width, height, touch ? "touch" : "desktop", "passed");
}
(async () => {
  const b = await launch();
  try {
    for (let [w, h, t] of [
      [1440, 900, false],
      [390, 844, true],
      [844, 390, true],
      [360, 640, true],
    ]) {
      if (process.argv.length > 2 && !process.argv.slice(2).includes(String(w))) continue;
      await check(b, w, h, t);
    }
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(String(e.stack).slice(0, 920));
  process.exitCode = 1;
});
