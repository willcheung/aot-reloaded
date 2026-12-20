// Play through the bundled game. These checks only observe the public HUD
// and use real pointer / keyboard events, CDP touch and a standard test pad.
const assert = require("node:assert/strict");
const { launch, play, fingersFor } = require("../helpers/chrome.cjs");

async function point(browser) {
  const { page, frame, click, done, shot, ready } = await play(browser, {
    width: 960,
    height: 540,
    low: false,
  });
  const label = () => page.textContent("#partLabel");
  await click("#hunt");
  await click("#faces button:nth-child(4)");
  await click("#start");
  await frame(8);
  assert.equal(await page.evaluate(() => !!document.pointerLockElement), false);
  for (const [x, y, target] of [
    [488, 237, "Face"],
    [547, 319, "Left arm"],
    [527, 395, "Left leg"],
    [456, 400, "Right leg"],
    [434, 321, "Right arm"],
    [490, 295, "Nape"],
    [696, 252, "Nape"],
  ]) {
    await page.mouse.move(x, y);
    await frame(5);
    assert.equal(await label(), target);
    assert.equal(await page.isVisible("#partKey"), false);
    if (target !== "Nape") assert.ok(await page.isVisible("#track"));
    if (target === "Left leg") await shot("hover-leg");
  }
  await page.mouse.move(547, 319);
  await frame(3);
  assert.equal(await label(), "Left arm");
  await page.keyboard.down("Space");
  await frame(36);
  assert.equal(await label(), "Left arm", "a stationary mouse must not steer the tether out of its pass");
  await page.keyboard.press("r");
  await frame(4);
  assert.equal(await label(), "Nape");
  await page.keyboard.up("Space");
  await page.keyboard.press("p");
  await click("#quit");
  await click("#settings");
  await click("#pilotMode");
  await page.reload();
  await ready();
  await click("#settings");
  assert.equal(await page.getAttribute("#pilotMode", "aria-pressed"), "false");
  await done();
  console.log("AIM · unlocked hover on both sides, stable lock, manual override and saved preference");
}

async function crowd(browser) {
  const { page, click, frame, status, done } = await play(browser, { width: 1280, height: 720, low: false });
  await click("#swarm");
  await click("#start");
  await frame(16);
  assert.equal((await status()).target, "Normal Titan");
  await page.mouse.move(549, 266);
  await frame(4);
  assert.equal((await status()).target, "Heavy Titan");
  assert.equal(await page.textContent("#partLabel"), "Face");
  await frame(42);
  assert.equal((await status()).target, "Heavy Titan");
  await page.keyboard.press("r");
  await frame(23);
  assert.equal((await status()).target, "Runner Titan", "a stationary mouse cannot undo manual cycling");
  await done();
  console.log("CROWD · aiming between targets, pan and manual switch passed");
}

async function practice(browser, device) {
  const touch = device === "touch",
    pad = device === "pad";
  const { page, click, frame, done, ctx, box, shot } = await play(
    browser,
    touch ? { width: 390, height: 844, touch } : { width: 1280, height: 720 },
  );
  const finger = touch ? await fingersFor(ctx, page, box) : null;
  const held = (key, on) => (on ? page.keyboard.down(key) : page.keyboard.up(key));
  if (pad)
    await page.evaluate(() => {
      const joystick = {
        index: 1,
        mapping: "standard",
        connected: true,
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
      };
      Object.defineProperty(navigator, "getGamepads", { value: () => [null, joystick, null, null] });
      window.joystick = joystick;
    });
  const button = (id, on) =>
    page.evaluate(
      ([id, on]) => {
        window.joystick.buttons[id].pressed = on;
        window.advance();
      },
      [id, on],
    );
  const hook = (on) =>
    pad ? button(7, on) : touch ? (on ? finger.touch(1, "#tHook") : finger.release(1)) : held("Space", on);
  const steer = async (on) => {
    if (pad)
      return page.evaluate((x) => {
        window.joystick.axes[0] = x;
      }, +on);
    if (!touch) return held("d", on);
    if (!on) return finger.release(2);
    const [x, y] = await box("#pad");
    await finger.touch(2, [x, y]);
    await finger.touch(2, [x + 41, y], "touchMove");
  };
  const press = async (dodge) => {
    if (pad) {
      await button(dodge ? 1 : 2, true);
      await button(dodge ? 1 : 2, false);
    } else if (touch) {
      await finger.touch(3, dodge ? "#tDash" : "#tStrike");
      await frame();
      await finger.release(3);
    } else if (dodge) await page.keyboard.press("Shift");
    else await page.mouse.click(904, 365);
  };
  const until = (selector, limit = 360) =>
    page.evaluate(
      ([selector, limit]) => {
        for (let i = 0; i < limit; i++) {
          if (document.querySelector("body[data-screen=panel]")) return false;
          if (document.querySelector(selector)) return true;
          window.advance();
        }
        return false;
      },
      [selector, limit],
    );
  const report = async (total) => {
    assert.match(
      await page.textContent("#result strong"),
      new RegExp(total + " / " + total + " learned"),
      device,
    );
    assert.equal(await page.isVisible("#arcade"), false);
    assert.equal(await page.isVisible("#otherLesson"), true);
    assert.equal(
      await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("elderwood.1."))),
      false,
    );
    await shot("drill-" + device + "-" + total);
  };
  await click("#trial");
  await click("[data-course=air]");
  await click("#start");
  await frame(10);
  await hook(true);
  await frame(66);
  await steer(true);
  await frame(88);
  await steer(false);
  await frame(67);
  assert.equal(await page.textContent("#score"), "2 / 5", device + " bank");
  await press(true);
  await frame(18);
  assert.equal(await page.textContent("#score"), "3 / 5", device + " dodge");
  assert.ok(await until("#cue.gold:not([hidden])"), device + " boost");
  await press(false);
  for (let i = 0; i < 30 && (await page.textContent("#score")) !== "4 / 5"; i++) await frame(2);
  assert.equal(await page.textContent("#score"), "4 / 5", device + " gold");
  await hook(false);
  await frame(23);
  await hook(true);
  await frame(170);
  await hook(false);
  await report(5);
  await click("#otherLesson");
  await frame(16);
  await hook(true);
  const seen = [];
  while (seen.length < 12 && (await until("#cue.on:not([hidden])"))) {
    await frame(6);
    seen.push(await page.textContent("#partLabel"));
    await press(false);
    await frame(20);
  }
  await hook(false);
  await frame(120);
  assert.deepEqual(
    seen.slice(0, 4),
    ["Nape", "Left arm", "Left leg", "Nape"],
    device + " " + seen.join(", "),
  );
  await report(4);
  await click("#quit");
  await click("#hunt");
  await click("#settings");
  assert.ok(await page.isEnabled("#pilotMode"));
  await done();
  console.log("DRILLS · " + device + " 5/5, 4/4, " + seen.join(" → "));
}

(async () => {
  const browser = await launch();
  try {
    await point(browser);
    await crowd(browser);
    for (const d of ["mouse", "touch", "pad"]) await practice(browser, d);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
