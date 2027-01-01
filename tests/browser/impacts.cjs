const { pressMouse, launch, play } = require("../helpers/chrome.cjs");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");

async function check(browser, width, height, touch) {
  const {
    page: p,
    box,
    frame,
    shot,
    click,
    status,
    waitOpening,
    keys,
    done,
  } = await play(browser, { width, height, touch, low: touch, mute: touch });
  const key = p.keyboard;
  const pressed = (id) => p.getAttribute("#" + id, "aria-pressed");
  await p.addStyleTag({ content: "*{transition:none!important}" });
  const view = async () =>
    createHash("sha256")
      .update(
        await p.screenshot({
          clip: {
            x: Math.round(width * 0.24),
            y: Math.round(height * 0.34),
            width: Math.round(width * 0.54),
            height: Math.round(height * 0.3),
          },
        }),
      )
      .digest("hex");
  if (touch) await click("#inspect");
  else await key.press("i");
  await frame();
  if (touch) await click("#fallPose");
  else await key.press("5");
  await frame(1, 40);
  assert.equal(await pressed("fallPose"), "true");
  assert.equal(await pressed("rooftops"), "true");
  const initial = await view();
  for (const id of [
    "rooftops",
    "bellTower",
    "avenue",
    "halfSpeed",
    "replayFall",
    "holdPose",
    "fallPose",
    "fullBody",
    "perform",
  ])
    await box("#" + id);
  await frame(38, 50);
  await click("#holdPose");
  await frame();
  const paused = await view();
  assert.notEqual(initial, paused, "the fall did not run");
  await shot("roof-contact-" + width);
  await frame(24, 50);
  assert.equal(await view(), paused, "settling or debris continued while paused");
  if (!touch) {
    await p.mouse.move(width / 2, height / 2);
    await p.mouse.down();
    await p.mouse.move(width / 2 + height * 0.082, height * 0.56);
    await p.mouse.up();
    await frame();
    assert.notEqual(await view(), paused, "the paused camera cannot orbit");
    await key.press("1");
    await key.press("5");
  }
  await click("#replayFall");
  await frame(1, 40);
  assert.equal(await view(), initial, "the viewer did not restore the original street");
  if (touch) await click("#halfSpeed");
  else await key.press("l");
  assert.equal(await pressed("halfSpeed"), "true");
  await frame(38, 50);
  assert.notEqual(await view(), paused, "half speed skipped to full time");
  await click("#halfSpeed");
  if (touch) await click("#bellTower");
  else await key.press("c");
  await frame(55, 75);
  assert.equal(await pressed("bellTower"), "true");
  await shot("tower-contact-" + width);
  await click("#avenue");
  await frame(55, 75);
  assert.equal(await pressed("avenue"), "true");
  await shot("road-contact-" + width);
  await click("#studySwarm");
  await click("#studyRight");
  await frame(29, 60);
  assert.equal(await pressed("fallPose"), "true");
  await box("#groupRun");
  const overflow = await p
    .locator("#gallery button:visible")
    .evaluateAll((nodes) => nodes.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.id));
  assert.deepEqual(overflow, []);
  await click("#groupRun");
  await frame(4);
  assert.ok(await p.isHidden("#fallControls"));
  await click("#fallPose");
  await click("#rooftops");
  await frame(29, 55);
  await shot("swarm-contact-" + width);
  await click("#galleryBack");
  await frame(2, 40);
  assert.equal((await status()).screen, "menu");
  if (!touch) {
    await click("#hunt");
    await click("#faces button:first-child");
    await click("#start");
    // The default Scout has no Crosscut. Follow each power cut through
    // contact so the fall is measured from the frame the nape gives way.
    const bars = p.locator("#segments .live");
    assert.equal(await bars.count(), 3);
    await frame(3, 50);
    await key.down("Space");
    const opening = async () => {
      let cue = await waitOpening(1000 / 30, keys);
      for (let attempt = 0; cue === "dodge" && attempt < 16; attempt++) {
        await key.press("Shift");
        cue = await waitOpening(1000 / 30, keys);
      }
      assert.equal(cue, true);
      return p.textContent("#partLabel");
    };
    for (const remaining of [2, 1, 0]) {
      let target = await opening();
      if (/arm/i.test(target)) {
        await pressMouse(p);
        for (let i = 0; i < 14; i++) {
          await frame(1, 50);
          if (/Guard broken/.test(await p.textContent("#toast"))) break;
        }
        assert.match(await p.textContent("#toast"), /Guard broken/);
        assert.equal(await bars.count(), remaining + 1);
        target = await opening();
      }
      assert.equal(target, "Nape");
      await pressMouse(p, { power: true });
      // The first approach crosses the street. Return passes are shorter.
      const limit = remaining === 2 ? 33 : 15;
      for (let i = 0; i < limit; i++) {
        await frame(1, 50);
        if ((await bars.count()) === remaining) break;
      }
      assert.equal(await bars.count(), remaining);
      assert.equal(await p.locator("#segments .half").count(), 0);
    }
    await key.up("Space");
    await frame(17, 50);
    assert.ok((await status()).score > 0);
    await shot("hunt-impact");
    await frame(31, 50);
    assert.match((await status()).target, /Female/);
    await frame(54, 78);
    await key.press("p");
    await click("#restart");
    await frame(2);
    assert.match((await status()).target, /Attack/);
  }
  await done();
  console.log("Falls, pause, reset and controls passed at", width, height);
}
(async () => {
  const b = await launch();
  try {
    for (const [w, h, touch] of [
      [1440, 900, false],
      [390, 844, true],
      [844, 390, true],
      [320, 568, true],
    ]) {
      if (process.argv.length > 2 && !process.argv.slice(2).includes(String(w))) continue;
      await check(b, w, h, touch);
    }
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
