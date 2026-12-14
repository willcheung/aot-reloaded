// Regenerate the images in the README directly from the standalone file.
const { launch, play } = require("../tests/helpers/chrome.cjs");
const assert = require("node:assert/strict");
const path = require("node:path");
(async () => {
  const b = await launch();
  try {
    const {
      page: p,
      frame,
      click,
      done,
      waitCue,
      waitOpening,
      keys,
      status,
    } = await play(b, { width: 1600, height: 900, low: false, mute: false });
    const key = p.keyboard;
    const advance = (n) => frame(n, 1000 / 30);
    async function still(name) {
      await p.mouse.move(1551, 835);
      await p.screenshot({ path: path.join(__dirname, "../offline", name + ".jpg"), quality: 95 });
      console.log("STILL", name);
    }
    async function quit() {
      await key.press("p");
      await click("#quit");
      await advance(3);
    }
    const select = (i) => click("#faces button:nth-child(" + (i + 1) + ")");
    await advance(12);
    await still("preview");
    await select(6);
    await click("#start");
    await key.press("f"); // Keep the subject framed for the tracking-camera stills.
    await advance(61);
    await still("swarm");
    for (const wave of [1, 2]) {
      await key.down("Space");
      if (wave === 1) {
        await advance(18);
        await still("intercept");
      }
      for (let i = 0; i < (wave === 1 ? 5 : 7); i++) {
        let cue = await waitOpening(50, keys);
        for (let attempts = 0; cue === "dodge" && attempts < 12; attempts++) {
          await key.press("Shift");
          cue = await waitOpening(50, keys);
        }
        assert.equal(cue, true);
        await frame(3, 50);
        await key.press("j");
        await frame(13, 50);
      }
      await key.up("Space");
      assert.equal(await waitCue("Strike", 115, 50), "Wave " + wave + " clear");
      if (wave === 1) await still("supplies");
      await click("#supply" + (wave - 1));
    }
    await advance(9);
    await still("final-wave");
    await key.press("v");
    await advance(16);
    await still("shift");
    await advance(20);
    await still("war-cry");
    await advance(29);
    await still("starfall");
    await advance(27);
    await quit();
    await select(0);
    await click("#hunt");
    await click("#start");
    await key.press("f");
    await advance(6);
    await still("rooftop");
    await key.down("Space");
    await advance(28);
    await still("flight");
    assert.equal(await waitCue("Strike", 120, 1000 / 30), true);
    await advance(9);
    assert.match((await status()).cue, /Strike/);
    await still("strike");
    await key.up("Space");
    await quit();
    await select(6);
    await click("#dayTime");
    await click("#start");
    await key.press("f");
    await key.down("Space");
    await advance(32);
    await still("night");
    await key.up("Space");
    await quit();
    await click("#dayTime");
    await click("#clash");
    await select(1);
    await advance(3);
    await click("#start");
    await key.down("w");
    await advance(28);
    await key.press("k");
    await advance(38);
    await key.up("w");
    assert.ok((await status()).score > 0);
    await still("kick");
    await quit();
    await select(4);
    await advance(5);
    await click("#start");
    await advance(70);
    await key.press("r");
    await frame();
    const r = await p.locator("#sketch").boundingBox();
    for (let i = 0; i <= 10; i++) {
      let a = (i * Math.PI) / 5,
        d = i % 2 ? 0.215 : 0.463;
      await p.mouse.move(
        r.x + r.width * (0.5 + (Math.sin(a) * d) / 1.5),
        r.y + r.height * (0.51 - Math.cos(a) * d),
        { steps: i ? 8 : 1 },
      );
      if (!i) await p.mouse.down();
    }
    await p.mouse.up();
    await still("forge");
    await click("#imprint");
    await key.press("k");
    await advance(55);
    assert.ok((await status()).score > 0);
    await still("creation");
    await quit();
    await click("#inspect");
    await advance(3);
    await click("#portrait");
    await advance(25);
    await still("war-hammer");
    await click("#perform");
    await advance(66);
    await click("#holdPose");
    assert.match(await p.locator("#studyIndex").textContent(), /Imprint/);
    await still("imprint");
    await click("#galleryBack");
    await select(1);
    await click("#inspect");
    await click("#portrait");
    await advance(25);
    await still("female");
    await click("#perform");
    await advance(54);
    await click("#holdPose");
    await p.mouse.move(610, 490);
    await p.mouse.down();
    await p.mouse.move(884, 490, { steps: 6 });
    await p.mouse.up();
    await advance(2);
    await still("roundhouse");
    await done();
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(String(e.stack).slice(0, 620));
  process.exitCode = 1;
});
