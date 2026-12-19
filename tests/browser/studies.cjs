const { launch, play } = require("../helpers/chrome.cjs");
const assert = require("node:assert/strict");
(async () => {
  const b = await launch();
  try {
    for (let [width, height, touch] of [
      [1440, 900, false],
      [390, 844, true],
      [844, 390, true],
    ]) {
      const selections = process.argv.slice(2);
      if (selections.length && !selections.includes(String(width))) continue;
      const {
        page: p,
        click,
        box,
        frame,
        shot,
        status,
        done,
      } = await play(b, { width, height, touch, low: false });
      const name = () => p.locator("#studyName").textContent();
      await click("#inspect");
      await frame(2);
      assert.equal((await status()).screen, "gallery");
      for (let id of [
        "#studyLeft",
        "#studyRight",
        "#galleryBack",
        "#portrait",
        "#fullBody",
        "#perform",
        "#holdPose",
      ])
        await box(id);
      for (let i = 0; i < 7; i++) {
        if (i) await click("#studyRight");
        await click("#fullBody");
        await frame(9, 60);
        await shot("study" + width + "-" + i + "-body");
        assert.equal(await p.isVisible("#studyGrip"), i === 4);
        if (i === 4) {
          await click("#holdPose");
          const grip = () => (touch ? click("#studyGrip") : p.keyboard.press("4"));
          // Keep the controls and pointer outside the sample. A real camera
          // flip must reveal the other side, then reproduce the paused pose.
          // Keep the full sample. Suppress the CSS gradient only for
          // the pixel comparison, since Chrome dithers it over the scene.
          const size = Math.floor(Math.min(width, height) * 0.52);
          const clip = {
            x: Math.floor((width - size) / 2),
            y: Math.floor((height - size) / 2),
            width: size,
            height: size,
          };
          const samples = [];
          for (const side of ["front", "back", "return"]) {
            await grip();
            await frame(2);
            await box("#studyGrip");
            assert.equal(await p.getAttribute("#studyGrip", "aria-pressed"), "true");
            assert.equal(await p.getAttribute("#fullBody", "aria-pressed"), "false");
            assert.equal(await p.getAttribute("#holdPose", "aria-label"), "Play animation");
            samples.push(
              await p.screenshot({ clip, style: "#gallery { background: transparent !important }" }),
            );
            if (side !== "return") await shot("grip-" + width + "-" + side);
          }
          assert.ok(!samples[0].equals(samples[1]), "Grip did not turn around");
          assert.ok(samples[0].equals(samples[2]), "Grip did not restore the paused front view");
          await click("#fullBody");
          await frame(2);
          assert.equal(await p.getAttribute("#studyGrip", "aria-pressed"), "false");
        }
        await click("#portrait");
        await frame(11, 60);
        await shot("study" + width + "-" + i + "-face");
        if (width === 1440 || i === 1 || i === 2 || i === 4) {
          await click("#perform");
          await frame(30, 60);
          await click("#holdPose");
          assert.equal(await p.locator("#holdPose").getAttribute("aria-label"), "Play animation");
          await shot("study" + width + "-" + i + "-pose");
          if (i === 4) {
            await click("#holdPose");
            await frame(7, 60);
            for (const form of ["Spire", "Briar", "Rampart", "Starfall"]) {
              assert.match(await p.locator("#studyIndex").textContent(), new RegExp(form));
              await shot("study" + width + "-forge-" + form);
              await frame(61, 60);
            }
            await click("#holdPose");
          }
          if (width === 1440) {
            await p.mouse.move(644, 486);
            await p.mouse.down();
            await p.mouse.move(922, 486, { steps: 6 });
            await p.mouse.up();
            await p.mouse.wheel(0, -65);
            await frame(3, 40);
            await shot("study" + width + "-" + i + "-orbit");
          }
        }
      }
      await click("#studyRight");
      assert.equal(await name(), "Attack Titan");
      await click("#studyLeft");
      assert.equal(await name(), "Colossal Titan");
      await click("#galleryBack");
      await frame(2);
      assert.equal((await status()).screen, "menu");
      assert.equal(await p.locator("#selection").textContent(), "Colossal Titan");
      await click("#hunt");
      await click("#start");
      await frame();
      assert.equal((await status()).target, "Colossal Titan");
      await done();
      console.log("VIEWER", width, height, "passed");
    }
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(String(e.stack).slice(0, 620));
  process.exitCode = 1;
});
