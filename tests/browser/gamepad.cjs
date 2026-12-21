const { launch, play } = require("../helpers/chrome.cjs");
const assert = require("node:assert/strict");
// Use a standards-shaped second gamepad slot in an offline Chrome context.
// From here on the test uses only input and the public UI.
async function test(b) {
  const {
    page: p,
    frame,
    shot,
    waitCue,
    status,
    done,
  } = await play(b, { width: 1440, height: 900, low: false, reduce: true, fullCast: true });
  await p.evaluate(() => {
    Object.defineProperty(navigator, "getGamepads", { value: () => [null, window.controller, null, null] });
  });
  const push = async (buttons = [], axes = [0, 0, 0, 0], frames = 1) =>
    p.evaluate(
      ([buttons, axes, frames]) => {
        window.controller = {
          mapping: "standard",
          connected: true,
          index: 1,
          buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: buttons.includes(i) })),
          axes,
        };
        window.advance(frames, 1000 / 30);
      },
      [buttons, axes, frames],
    );
  const press = async (n) => {
    await push([n]);
    await push();
  };
  const label = (key) => p.locator("#" + key).textContent();
  const active = () => p.evaluate(() => document.activeElement.id);
  await press(2);
  assert.equal(await label("launchLabel"), "Begin clash");
  for (let i = 0; i < 4; i++) await press(5);
  assert.equal(await label("selection"), "War Hammer Titan");
  assert.equal(await label("rivalName"), "Beast Titan");
  await press(7);
  assert.equal(await label("rivalName"), "Colossal Titan");
  await press(6);
  await press(6);
  assert.equal(await label("rivalName"), "Armored Titan");
  await shot("pad-title");
  await press(3);
  assert.equal((await status()).screen, "gallery");
  await press(0);
  assert.equal(await p.locator("#portrait").getAttribute("aria-pressed"), "true");
  await push([], [0.36, -0.23, 0, -0.37], 18);
  await press(2);
  assert.equal(await p.locator("#holdPose").getAttribute("aria-label"), "Play animation");
  await shot("pad-study");
  await press(11);
  assert.equal(await p.locator("#studySwarm").getAttribute("aria-pressed"), "true");
  await press(0);
  assert.equal(await label("perform"), "Run");
  await press(0);
  assert.equal(await p.locator("#groupRun").getAttribute("aria-pressed"), "true");
  await press(5);
  assert.match(await label("studyIndex"), /Sway/);
  await press(0);
  assert.equal(await p.getAttribute("#fallPose", "aria-pressed"), "true");
  await press(10);
  assert.equal(await p.getAttribute("#bellTower", "aria-pressed"), "true");
  await press(8);
  assert.equal(await p.getAttribute("#halfSpeed", "aria-pressed"), "true");
  await press(2);
  assert.equal(await p.getAttribute("#holdPose", "aria-label"), "Play animation");
  await press(8);
  await press(10);
  assert.equal(await p.getAttribute("#avenue", "aria-pressed"), "true");
  await press(10);
  await press(0);
  assert.equal(await p.getAttribute("#fullBody", "aria-pressed"), "true");
  await press(11);
  assert.equal(await label("studyName"), "War Hammer Titan");
  assert.ok(await p.isHidden("#groupRun"));
  await press(12); // From full body to the fall and then the hand.
  await press(12);
  assert.equal(await p.getAttribute("#studyGrip", "aria-pressed"), "true");
  await press(10);
  await shot("pad-grip");
  await press(0);
  assert.equal(await p.getAttribute("#fallPose", "aria-pressed"), "true");
  await press(1);
  await press(9);
  assert.equal((await status()).screen, "play");
  await press(5);
  assert.match(await label("signature"), /Briar/);
  await press(3);
  assert.equal((await status()).heading, "The Forge");
  await push([7], [0, -0.88, 0, 0], 14);
  await push();
  assert.match(await label("feedback"), /Launch/);
  await press(2);
  assert.equal(await p.locator("#imprint").isDisabled(), true);
  await push([], [0.2, 0.74, 0, 0], 10);
  for (let a of [
    [-0.9, -0.9, 0, 0],
    [-0.9, 0.9, 0, 0],
    [0.9, 0.9, 0, 0],
    [0.9, -0.9, 0, 0],
  ])
    await push([7], a, 7);
  await push();
  assert.match(await label("feedback"), /Hold them/);
  await shot("pad-forge");
  // Equipping while holding the trigger must not accidentally cast the attack.
  await push([3, 7]);
  await push([7], undefined, 3);
  assert.equal((await status()).screen, "play");
  assert.match(await label("signature"), /Imprint.*Ready/);
  await push();
  await press(7);
  await frame(60, 1000 / 30);
  assert.ok((await status()).score > 0, "custom creation did not hit");
  await shot("pad-imprint");
  await press(9);
  assert.equal(await active(), "resume");
  await press(13);
  assert.equal(await active(), "restart");
  await press(13);
  await press(0);
  assert.equal((await status()).heading, "Field guide");
  assert.match(await label("bindings"), /Open Forge/);
  await press(1);
  await press(12);
  assert.equal(await active(), "quit");
  await press(0);
  assert.equal((await status()).screen, "menu");
  await press(3);
  await press(0);
  await press(0);
  await frame(36, 60);
  assert.match(await label("studyIndex"), /Imprint/);
  await press(2);
  await shot("pad-inspect-drawing");
  await press(1);
  await press(2);
  assert.equal(await label("launchLabel"), "Begin trial");
  await press(2);
  assert.equal(await label("launchLabel"), "Begin hunt");
  for (let i = 0; i < 4; i++) await press(4);
  assert.equal(await label("selection"), "Attack Titan");
  await press(9);
  assert.equal(await label("partLabel"), "Nape");
  await p.keyboard.press("t");
  await p.keyboard.press("f");
  await frame();
  assert.ok(await p.locator("body.controller").count(), "unused keys must not switch input device");
  assert.equal(await label("partLabel"), "Nape");
  await press(9);
  await press(13);
  assert.equal(await p.locator("#freeLook").count(), 0);
  assert.equal(await active(), "grappleAssist");
  await press(0);
  assert.equal(await p.getAttribute("#grappleAssist", "aria-checked"), "false");
  await press(9);
  await push([7], undefined, 3);
  assert.notEqual(await p.getAttribute("#lock", "data-line"), "titan");
  await push();
  await press(9);
  await press(13);
  await press(0);
  assert.equal(await p.getAttribute("#grappleAssist", "aria-checked"), "true");
  await press(9);
  await press(14);
  assert.equal(await label("partLabel"), "Face");
  await press(15);
  assert.equal(await label("partLabel"), "Nape");
  await press(8);
  assert.equal(await label("partLabel"), "Left leg");
  await press(14);
  assert.equal(await label("partLabel"), "Nape");
  await press(3);
  assert.equal((await status()).lock, "Free look");
  assert.equal(await p.evaluate(() => !!document.pointerLockElement), false);
  await push([7], undefined, 6);
  assert.equal((await status()).lock, "Grappled");
  assert.equal(await waitCue("Strike", 160, 1000 / 30), true);
  assert.match((await status()).cue, /X/);
  await push([7, 2]);
  await push([7], undefined, 14);
  assert.equal((await status()).score, 0, "controller release keeps the strike in flight");
  await push([7], undefined, 8);
  assert.equal((await status()).score, 0, "halfway through the dive");
  await push([7], undefined, 26);
  assert.ok((await status()).score > 0, "gamepad cut");
  assert.equal(await p.locator("#segments .half").count(), 1);
  await p.evaluate(() => {
    window.controller = null;
  });
  await frame(3);
  assert.equal(await p.locator("body.controller").count(), 0);
  await p.keyboard.press("p");
  assert.equal((await status()).heading, "Paused");
  await p.keyboard.press("Escape");
  assert.equal((await status()).screen, "play");
  await done();
  console.log("GAMEPAD · selection, inspection, Forge, pause, cut and disconnect passed");
}
(async () => {
  const b = await launch();
  try {
    await test(b);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(String(e.stack).slice(0, 950));
  process.exitCode = 1;
});
