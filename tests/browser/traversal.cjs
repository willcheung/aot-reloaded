const { pressMouse, launch, play, fingersFor } = require("../helpers/chrome.cjs");
const assert = require("node:assert/strict");

// Reproduce a jump into one long E press via real keyboard events. A held
// key must not replace the line after passing the first anchor, even if
// keyboard repeat fires and another roof is available.
async function heldLine(browser) {
  const { page, click, frame, status, done } = await play(browser, {
    width: 960,
    height: 936,
    low: false,
  });
  const keys = page.keyboard;
  const lock = page.locator("#lock");
  const shot = page.locator("#reticle");
  await click("#hunt");
  await frame(5, 50);
  await click("#start");
  await frame(3);
  assert.equal(await shot.getAttribute("data-hook"), "titan");
  await pressMouse(page, { button: "right" });
  await frame(18);
  await keys.down("e");
  await frame(3, 40);
  await page.mouse.down({ button: "right" });
  await frame(3, 40);
  assert.equal(await lock.getAttribute("data-line"), "roof", "right click must not steal a side hook");
  await page.mouse.up({ button: "right" });
  await frame(3, 40);
  assert.equal(await lock.getAttribute("data-line"), "roof");
  assert.ok(parseInt(await page.textContent("#pace")) > 25);
  assert.ok(Number((await status()).gas) < 100);
  await frame(36, 50);
  assert.equal(await lock.getAttribute("data-line"), "open");
  await keys.down("e");
  const landingFuel = (await status()).gas;
  const coast = await page.evaluate(() => {
    const lines = new Set();
    for (let i = 0; i < 80; i++) {
      window.advance(1, 50);
      lines.add(document.querySelector("#lock").dataset.line);
    }
    return Array.from(lines);
  });
  assert.deepEqual(coast, ["open"]);
  assert.equal(parseInt(await page.textContent("#pace")), 0);
  assert.ok(+landingFuel < 100);
  assert.equal((await status()).gas, landingFuel);
  await keys.up("e");
  await keys.press("p");
  await click("#restart");
  await frame(3);
  await keys.down("ArrowUp");
  await frame(16, 50);
  await keys.up("ArrowUp");
  await frame(8, 30);
  assert.equal(await shot.getAttribute("data-hook"), "empty");
  await keys.down("Space");
  await frame(3, 40);
  assert.match(await page.textContent("#toast"), /No anchor/);
  assert.equal((await status()).gas, "100");
  await keys.down("ArrowDown");
  await frame(11, 50);
  await keys.up("ArrowDown");
  await frame(5, 40);
  assert.equal(await shot.getAttribute("data-hook"), "titan");
  assert.equal(await lock.getAttribute("data-line"), "release");
  assert.equal((await status()).gas, "100");
  // Both events between two animation frames must still re-arm the shot.
  await keys.up("Space");
  await keys.down("Space");
  await frame(5, 35);
  assert.equal(await lock.getAttribute("data-line"), "titan");
  await keys.up("Space");
  await done();
  console.log("HOOKS · one airborne E swing, grounded recovery, key repeat and missed aim passed");
}

async function modes(browser) {
  const { page, click, frame, ready, status, done } = await play(browser, {
    width: 1280,
    height: 720,
    low: false,
  });
  const key = page.keyboard;
  const line = () => page.getAttribute("#lock", "data-line");
  const aim = () => page.getAttribute("#reticle", "data-hook");
  const assist = page.getByRole("switch", { name: "Grapple assist" });
  const camera = page.getByRole("switch", { name: "Free look" });
  await click("#hunt");
  await click("#start");
  await frame(2);
  assert.equal(await aim(), "titan");
  assert.doesNotMatch(await page.textContent("#shortcuts"), /\bG\b/);
  await key.press("p");
  assert.equal(await camera.count(), 0);
  assert.ok(await assist.isChecked());
  await click("#grappleAssist");
  assert.equal(await camera.count(), 0);
  assert.ok(!(await assist.isChecked()));
  assert.match(await assist.textContent(), /surface/i);
  await click("#resume");
  await frame();
  assert.equal(await aim(), "empty");
  await key.down("Space");
  await frame(3);
  assert.equal(await line(), "release");
  assert.equal((await status()).gas, "100");
  await key.press("g");
  await frame();
  assert.equal(await aim(), "titan");
  assert.equal(await line(), "release");
  await key.up("Space");
  // A switch and a shot can arrive before the next rendered frame.
  await key.press("g");
  await key.down("Space");
  await frame(2);
  assert.equal(await line(), "release");
  await key.up("Space");
  await key.press("p");
  await click("#preferences");
  assert.match(await page.textContent("#hookAssist"), /On/, "camera assist is independent");
  await page.reload();
  await ready();
  await click("#swarm");
  await click("#start");
  await frame(5);
  assert.equal(await page.getAttribute("#assistHint", "aria-checked"), "false");
  assert.equal(await page.locator("#lookHint").count(), 0);
  assert.ok(await page.locator("#reticle").isVisible());
  assert.notEqual(await aim(), "titan");
  // With pointer lock, G changes the same setting shown on the HUD.
  await key.press("g");
  await frame(2);
  assert.equal(await page.getAttribute("#assistHint", "aria-checked"), "true");
  assert.equal(await line(), "open");
  await key.press("g");
  await frame(2);
  assert.equal(await page.getAttribute("#assistHint", "aria-checked"), "false");
  await key.press("g");
  await key.down("Space");
  await frame(2);
  assert.equal(await line(), "titan");
  await key.press("g");
  await frame(2);
  assert.equal(await line(), "titan");
  await key.up("Space");
  await key.press("p");
  await click("#quit");
  await click("#clash");
  await click("#start");
  await frame();
  await key.press("p");
  assert.ok(await page.locator("#grappleAssist").isHidden());
  await done();
  console.log(
    "MODES · exact Space, one toggle per press, saved choice, independent camera and live line passed",
  );
}

// No simulation hooks. The sight changes shape in the browser when the
// camera and the scout can both see the same piece of masonry.
async function desktop(browser) {
  const { page, click, frame, status, done } = await play(browser, {
    width: 1280,
    height: 720,
    low: false,
  });
  const keys = page.keyboard;
  await click("#hunt");
  await click("#start");
  await frame(2);
  await keys.down("ArrowRight");
  await frame(9, 30);
  await keys.down("ArrowDown");
  await frame(3, 34);
  await keys.up("ArrowRight");
  await keys.up("ArrowDown");
  await frame(9, 27);
  assert.ok(await page.locator("#reticle.attach").isVisible());
  assert.equal(
    await page.locator("#reticle").evaluate((el) => getComputedStyle(el, "::before").content),
    "none",
  );
  await keys.down("g");
  await keys.down("g"); // keyboard repeat must not flip the switch again
  await frame();
  assert.equal(await page.getAttribute("#assistHint", "aria-checked"), "false");
  assert.equal(await page.getAttribute("#lock", "data-line"), "open");
  assert.equal((await status()).gas, "100");
  await keys.up("g");
  await keys.down("Space");
  await frame(5, 40);
  assert.equal(await page.getAttribute("#lock", "data-line"), "roof");
  await keys.press("g");
  await frame();
  assert.equal(await page.getAttribute("#assistHint", "aria-checked"), "true");
  assert.equal(await page.getAttribute("#lock", "data-line"), "roof");
  await keys.up("Space");
  await frame();
  assert.equal((await status()).lock, "Free look");
  await page.mouse.down({ button: "right" });
  await frame(17, 32);
  assert.equal(await page.locator("#gas").count(), 1);
  assert.ok(await page.isVisible("#vitals .gas #gas"));
  assert.ok(await page.locator("#gasIcon path").count());
  assert.ok(Number((await status()).gas) < 99);
  await page.mouse.up({ button: "right" });
  await keys.down("s");
  await page.mouse.down({ button: "right" });
  await frame(9, 50);
  assert.ok(parseInt(await page.textContent("#pace")) > 25);
  await page.mouse.up({ button: "right" });
  await keys.up("s");
  await keys.press("p");
  await click("#quit");
  await click("#hunt");
  await click("#faces button:nth-child(6)");
  await click("#start");
  await frame(40, 80);
  assert.match(await page.textContent("#warning"), /Parry/);
  assert.ok(await page.locator("#glare").isVisible());
  await page.mouse.down();
  await frame();
  await page.mouse.up();
  assert.match(await page.textContent("#warning"), /Braced/);
  await frame(9, 40);
  assert.match(await page.textContent("#toast"), /Boulder shattered/);
  assert.equal((await status()).score, 150);
  assert.equal((await status()).health, "100");
  await keys.press("p");
  await click("#quit");
  await click("#swarm");
  await click("#dayTime");
  await click("#start");
  await frame(20);
  await keys.down("Space");
  assert.equal(await waitForCut(page), true);
  await frame(9);
  await pressMouse(page);
  for (let i = 0; i < 55; i++) {
    await frame();
    assert.ok(await page.isHidden("#danger.urgent"), "dodge unavailable during a protected strike");
    if ((await status()).score) break;
  }
  await keys.up("Space");
  assert.ok((await status()).score > 500);
  await done();
  console.log("FREE FLIGHT · precision reel, release, climb, dive and boulder parry passed");
}
async function waitForCut(page) {
  return page.evaluate(() => {
    for (let i = 0; i < 170; i++) {
      if (document.querySelector("#cue.on:not([hidden])")) return true;
      window.advance();
    }
    return false;
  });
}
async function touchScreen(browser) {
  const { page, ctx, box, click, frame, status, done } = await play(browser, {
    width: 844,
    height: 390,
    touch: true,
  });
  const { touch, release } = await fingersFor(ctx, page, box);
  await click("#hunt");
  await click("#start");
  await touch(1, "#tJump");
  await frame(16, 45);
  assert.ok(Number((await status()).gas) < 100);
  await release(1);
  await touch(2, "#tDive");
  // Measure in the air, then check the same input once the boots land.
  await frame(6, 45);
  assert.ok(parseInt(await page.textContent("#pace")) > 23);
  await frame(8, 45);
  assert.equal(parseInt(await page.textContent("#pace")), 0);
  await release(2);
  await click("#pauseGame");
  await click("#quit");
  await click("#clash");
  await click("#start");
  await frame(2);
  assert.ok(await page.locator("#tDive").isHidden());
  await done();
  console.log("TOUCH · held climb, dive and duel exclusion passed");
}
async function swingHold(browser, device, roof) {
  const touch = device === "touch";
  const { ctx, page, click, box, frame, done } = await play(browser, {
    width: touch ? 870 : 1366,
    height: touch ? 399 : 768,
    touch,
    low: false,
  });
  const fingers = await fingersFor(ctx, page, box);
  if (device === "controller")
    await page.evaluate(() => {
      const pad = {
        mapping: "standard",
        index: 0,
        connected: true,
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
      };
      window.buttons = pad.buttons;
      Object.defineProperty(navigator, "getGamepads", { value: () => [pad] });
    });
  const hold = (hook, down) => {
    if (touch)
      return down
        ? fingers.touch(hook ? 1 : 2, hook ? (roof ? "#tRoof" : "#tHook") : "#tDash")
        : fingers.release(hook ? 1 : 2);
    if (device === "controller")
      return page.evaluate(
        ([index, pressed]) => {
          window.buttons[index].pressed = pressed;
        },
        [hook ? (roof ? 4 : 7) : 1, down],
      );
    return page.keyboard[down ? "down" : "up"](hook ? (roof ? "q" : "Space") : "Shift");
  };
  await click("#hunt");
  await click("#start");
  await frame(16);
  await hold(true, true);
  await frame(22);
  await hold(false, true);
  await frame(19);
  if (roof) assert.match(await page.innerText("#cue"), /feet first/i, device);
  else assert.ok(await page.isHidden("#cue"), device);
  await hold(false, false);
  await frame(3);
  if (roof) assert.ok(await page.isHidden("#cue"), "releasing the brake hides the roof cue");
  else if (device === "keyboard") assert.equal((await page.textContent("#cue")).trim(), "Space +");
  else assert.equal(await page.locator("#cue kbd").textContent(), device === "touch" ? "Strike" : "X");
  await hold(true, false);
  await done();
  console.log("SWING", device, roof ? "roof" : "Titan", "hold and release passed");
}

async function spare(browser, device) {
  const touch = device === "touch";
  const { page, click, status, shot, frame, done } = await play(browser, {
    width: touch ? 870 : 1280,
    height: touch ? 399 : 768,
    touch,
    low: false,
    reduce: true,
  });
  const key = page.keyboard;
  await click("#hunt");
  await click("#elderwood");
  await click("#start");
  await frame();
  // Start holding the pickup key far away, hop and coast onto the supply point.
  await key.down("b");
  await key.down("w");
  await frame(1, 50);
  await page.mouse.down({ button: "right" });
  await frame(3, 50);
  await key.up("w");
  await frame(4, 50);
  await page.mouse.up({ button: "right" });
  await frame(44, 50);
  assert.ok(await page.isVisible("#refuel"));
  assert.equal((await status()).gas, "99");
  await key.up("b");
  if (touch) {
    // A keyboard on a touch laptop must not capture the pointer over the refill button.
    await key.press("f");
    await frame(3);
    assert.equal(await page.evaluate(() => !!document.pointerLockElement), false);
    await click("#refuel");
  } else if (device === "keyboard") {
    await shot("spare");
    await key.press("b");
  } else {
    await page.evaluate(
      () =>
        Object.defineProperty(navigator, "getGamepads", {
          value: () => [
            {
              mapping: "standard",
              buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 8 })),
              axes: [0, 0, 0, 0],
            },
          ],
        }) && true,
    );
    await frame(4, 50);
    assert.equal((await status()).gas, "99");
    assert.match(await page.textContent("#refuel"), /Hold View/);
    await frame(9, 50);
  }
  await frame(2);
  assert.equal((await status()).gas, "100");
  assert.ok((await page.isHidden("#refuel")) && (await page.isHidden("#supplyMarker")));
  assert.match(await page.textContent("#toast"), /Spare used/);
  await done();
  console.log("GAS · manual pickup passed on " + device);
}
async function dryTank(browser) {
  const { page, click, status, frame, done } = await play(browser, { width: 854, height: 480 });
  const key = page.keyboard;
  const fuel = () => page.getAttribute("#vitals .gas", "data-fuel");
  await click("#trial");
  await click("#start");
  await page.mouse.down({ button: "right" });
  await frame(202, 80);
  assert.equal(await fuel(), "low");
  await frame(41, 80);
  await page.mouse.up({ button: "right" });
  assert.equal(await fuel(), "empty");
  assert.match((await status()).cue, /Out of gas/i);
  await key.press("r");
  await key.down("Space");
  await frame(15, 65);
  await key.up("Space");
  assert.equal((await status()).gas, "0");
  assert.equal((await status()).target, "Gate 1 / 20");
  await key.press("p");
  await click("#restart");
  await frame(2);
  assert.equal((await status()).gas, "100");
  assert.equal(await fuel(), "normal");
  // Reach the real checkpoint, burn through the rest of the tank, and
  // drop from gate ten. No internal state changes or test-only pickups.
  await key.down("Space");
  assert.ok(
    await page.evaluate(() => {
      for (let i = 0; i < 240; i++) {
        window.advance(1, 80);
        if (document.getElementById("targetName").textContent === "Gate 11 / 20") return true;
      }
      return false;
    }),
  );
  await key.up("Space");
  await page.mouse.down({ button: "right" });
  await frame(235, 80);
  await page.mouse.up({ button: "right" });
  assert.equal(await fuel(), "empty");
  await key.press("r");
  await frame(47, 50);
  assert.equal((await status()).gas, "0");
  assert.ok(await page.isVisible("#refuel"));
  await key.press("b");
  await frame(3);
  assert.equal((await status()).gas, "100");
  await key.down("Space");
  await frame(14, 50);
  await key.up("Space");
  assert.ok(Number((await status()).gas) < 100);
  await key.press("r");
  await frame(50, 50);
  assert.ok(await page.isHidden("#refuel"));
  assert.ok(await page.isHidden("#supplyMarker"));
  await done();
  console.log("GAS · warning, exhaustion, manual refill, checkpoint and fresh run passed");
}
(async () => {
  const browser = await launch();
  try {
    await modes(browser);
    await heldLine(browser);
    await desktop(browser);
    await touchScreen(browser);
    await dryTank(browser);
    for (const device of ["keyboard", "touch", "controller"]) {
      await swingHold(browser, device, false);
      await swingHold(browser, device, true);
      await spare(browser, device);
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
