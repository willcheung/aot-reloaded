const { pressMouse, launch, play, fingersFor } = require("../helpers/chrome.cjs");
const assert = require("node:assert/strict");

// The clock runs at 60 Hz. Read prompts directly off the rendered HUD.
// Browser input, including a second independent touch, drives every hit.
async function targeting(browser, name) {
  const touch = name === "touch",
    pad = name === "pad";
  const { ctx, page, box, frame, click, status, done, shot } = await play(
    browser,
    touch ? { width: 390, height: 844, touch: true } : { width: 1366, height: 768, low: false },
  );
  const { touch: down, release } = await fingersFor(ctx, page, box);
  const k = page.keyboard;
  // Each wheel poll renders a real frame. SwiftShader can take longer than
  // the normal input timeout to draw even one frame in a high-quality Hunt.
  const wheelTimeout = Math.max(1800, Number(process.env.QA_TIMEOUT_MS) || 0);
  if (pad)
    await page.evaluate(() => {
      const controller = {
        index: 1,
        connected: true,
        mapping: "standard",
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
      };
      Object.defineProperty(navigator, "getGamepads", { value: () => [null, controller, null, null] });
      window.padButtons = controller.buttons;
    });
  // View and X are taps. RT stays down while those buttons are pressed,
  // including when the hook returns to the nape after a knockdown.
  const button = (index, held) =>
    page.evaluate(
      ([index, held]) => {
        window.padButtons[index].pressed = held !== false;
        window.advance(1);
        if (held == null) window.padButtons[index].pressed = false;
      },
      [index, held],
    );
  const select = async () => {
    if (touch) {
      await down(2, "#targetName");
      await release(2);
    } else if (pad) await button(8);
    else {
      await page.mouse.wheel(0, 118);
      await page.waitForFunction(
        () => (window.advance(), document.querySelector("#partLabel").textContent !== "Nape"),
        null,
        { polling: 20, timeout: wheelTimeout },
      );
    }
    await frame();
  };
  const grapple = async (on) => {
    if (touch) return on ? down(0, "#tHook") : release(0);
    if (pad) return button(7, on);
    if (on) await k.down("Space");
    else await k.up("Space");
  };
  const hp = () =>
    page
      .locator("#segments")
      .evaluate((el) => el.querySelectorAll(".live").length - el.querySelectorAll(".half").length * 0.5);
  const part = () => page.textContent("#partLabel");
  const bars = () => page.textContent("#partBars");
  const until = async (selector, limit = 220) => {
    const found = await page.evaluate(
      ([selector, limit]) => {
        for (let i = 0; i < limit; i++) {
          if (document.querySelector(selector)) return true;
          window.advance(1);
        }
        return false;
      },
      [selector, limit],
    );
    assert.ok(found, selector + " " + JSON.stringify(await status()));
  };
  const strike = async (reaction = 5, waitForHit = true) => {
    await until("#cue.on:not([hidden])");
    await frame(reaction);
    assert.ok(await page.isVisible("#cue.on"), name + " lost the blue cue before the press");
    const before = [await bars(), await hp()];
    if (touch) {
      await down(1, "#tStrike");
      await frame();
      await release(1);
    } else if (pad) await button(2);
    else await pressMouse(page);
    if (waitForHit) {
      // Observe the damage on the HUD, including a knee cut that
      // changes the stance without removing a nape segment.
      await page.evaluate(([parts, hp]) => {
        for (let i = 0; i < 104; i++) {
          window.advance(1);
          if (
            document.querySelector("#partBars").textContent !== parts ||
            document.querySelectorAll("#segments .live").length -
              document.querySelectorAll("#segments .half").length * 0.5 !==
              hp
          )
            break;
        }
      }, before);
    }
  };
  try {
    await click("#hunt");
    await click("#faces button:first-child");
    await click("#start");
    // Pause to aim, then react to each blue cue. The knee cut needs
    // to interrupt the weight transfer even outside the first second.
    await frame(52);
    assert.equal(await hp(), 3);
    if (!touch && !pad) {
      await page.mouse.wheel(0, -118);
      await page.waitForFunction(
        () => document.querySelector("#partLabel").textContent === "Face" || (window.advance(1), false),
        null,
        { polling: 20, timeout: wheelTimeout },
      );
      await k.press("r");
      await frame();
      assert.equal(await part(), "Nape");
      // The game debounces wheel input for 145 ms of real browser time.
      await page.waitForTimeout(155);
    }
    await select();
    assert.equal(await part(), "Left leg");
    assert.equal(await bars(), "◆◆");
    await grapple(true);
    await strike(16);
    assert.equal(await hp(), 3);
    assert.equal(await bars(), "◆◇");
    assert.ok(await page.isHidden("#followUp"));
    await strike(19);
    assert.equal(await part(), "Nape");
    assert.equal(await bars(), "Down");
    assert.equal(await hp(), 3);
    assert.equal((await status()).score, 0);
    assert.ok(await page.isVisible("#followUp"));
    assert.equal(await page.textContent("#followFrom"), "leg");
    const available = parseFloat(await page.textContent("#followTime"));
    assert.ok(await page.isDisabled("#targetName"));
    await frame(25);
    assert.ok(parseFloat(await page.textContent("#followTime")) < available);
    await shot("knockdown-" + name);
    await strike(15);
    assert.equal((await status()).health, "100");
    assert.equal(await hp(), 2);
    assert.ok((await status()).score > 350);
    assert.ok(await page.isHidden("#followUp"));
    assert.match(await page.textContent("#toast"), /\+(150|300) follow-up/);
    await grapple(false);
    if (touch) await click("#pauseGame");
    else if (pad) await button(9);
    else await k.press("p");
    await click("#quit");
    await click("#faces button:nth-child(2)");
    await click("#start");
    await frame(3);
    assert.equal(await hp(), 4);
    await grapple(true);
    await strike();
    await until("#segments.guarded");
    assert.equal(await hp(), 3.5);
    assert.ok(!(await page.isVisible("#cue.on")));
    assert.equal(await page.locator("#partSelect, #partAction").count(), 0);
    await shot("guard-" + name);
    await until("#track.limb");
    const arm = await part();
    assert.match(arm, /arm/);
    assert.equal(await bars(), "◆");
    await strike(5, false);
    // A player can tap again during the impact freeze. Act on the first
    // frame of the opening, without waiting for the exit spin to finish.
    await until("#followUp:not([hidden])", 60);
    if (touch) assert.ok(await page.isEnabled("#targetName"));
    assert.equal(await hp(), 3.5);
    assert.equal(await part(), "Nape");
    assert.match(await page.textContent("#toast"), /Guard broken.*arm disabled/);
    assert.ok(!(await page.isVisible("#segments.guarded")));
    assert.ok(await page.isVisible("#followUp"));
    assert.equal(await page.textContent("#followFrom"), "arm");
    await shot("broken-" + name);
    assert.ok(await page.isHidden("#cue.on"));
    await select();
    assert.equal(await part(), arm.replace("arm", "leg"));
    assert.equal(await bars(), "◆");
    await strike();
    assert.equal(await bars(), "Down");
    assert.equal(await part(), "Nape");
    assert.ok(parseFloat(await page.textContent("#followTime")) > 3.6);
    assert.equal(await hp(), 3.5);
    await grapple(false);
    if (touch) await click("#pauseGame");
    else if (pad) await button(9);
    else await k.press("p");
    await click("#quit");
    await click("#swarm");
    await click("#start");
    await frame(4);
    assert.ok(await page.isHidden("#followUp"));
    const before = (await status()).target;
    if (touch || pad) await select();
    else {
      // In Swarm the wheel cycles Titans, so aim at the near leg directly.
      await page.evaluate(() =>
        window.dispatchEvent(new MouseEvent("mousemove", { movementX: 19, movementY: 123 })),
      );
      await frame(12);
    }
    assert.equal((await status()).target, before);
    assert.equal(await part(), "Left leg");
    if (touch) await click("#tCycle");
    else if (pad) await button(15);
    else await k.press("r");
    await frame(2);
    assert.equal(await part(), "Nape");
    console.log("BODY PARTS · " + name + " leg, fall, nape, covering arm and Swarm passed");
  } finally {
    await done();
  }
}
(async () => {
  const browser = await launch();
  try {
    for (const device of ["keyboard", "touch", "pad"]) await targeting(browser, device);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
