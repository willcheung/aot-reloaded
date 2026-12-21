const { launch, play, fingersFor } = require("../helpers/chrome.cjs");
const assert = require("node:assert/strict");

async function captured(p, value) {
  await p.waitForFunction((want) => (document.pointerLockElement?.id === "game") === want, value, {
    polling: 30,
    timeout: 2400,
  });
}

async function lookOptions(browser) {
  const { page: p, ready, click, frame, done } = await play(browser, { width: 1280, height: 720 });
  await click("#trial");
  // Compare the same look impulse with two sensitivities. The visible gate
  // indicator replaces a gate that is outside the camera frustum.
  let inverted = false;
  for (const [speed, clicks, toggleY, x, y, offscreen] of [
    [150, 2, false, 260, 0, true],
    [50, 1, false, 260, 0, false],
    [100, 2, false, 0, 345, true],
    [100, 0, true, 0, 345, true],
    [100, 0, false, 0, -355, true],
  ]) {
    await click("#settings");
    for (let i = 0; i < clicks; i++) await click("#lookSpeed");
    if (toggleY) {
      inverted = !inverted;
      await click("#invertY");
    }
    assert.equal(await p.getAttribute("#invertY", "aria-pressed"), String(inverted));
    assert.ok((await p.textContent("#lookSpeed")).includes(speed + "%"));
    await click("#resume");
    await click("#start");
    await captured(p, true);
    await frame(3);
    await p.evaluate(
      ([movementX, movementY]) => window.dispatchEvent(new MouseEvent("mousemove", { movementX, movementY })),
      [x, y],
    );
    await frame(31, 16);
    const marker = await p.locator("#trailMarker").boundingBox();
    assert.equal(!!marker, offscreen);
    // A steep upward look now clears the floor as well as a downward
    // look. Check the side the gate left the screen on for both settings.
    if (y) {
      const lookedUp = inverted ? y > 0 : y < 0;
      assert.ok(lookedUp ? marker.y > 500 : marker.y < 200, "wrong vertical camera direction");
    }
    await p.keyboard.press("p");
    await click("#quit");
  }
  await click("#settings");
  await click("#lookSpeed");
  await p.reload();
  await ready();
  await click("#settings");
  assert.equal(await p.getAttribute("#invertY", "aria-pressed"), "true");
  assert.match(await p.textContent("#lookSpeed"), /125%/);
  await done();
  console.log("LOOK · response at half and 1.5× speed, inverted Y and reload passed");
}
async function swipe(browser, width, height) {
  const {
    page: p,
    ctx,
    click,
    frame,
    status,
    box,
    done,
  } = await play(browser, { width, height, touch: true });
  const { touch, release } = await fingersFor(ctx, p, box);
  await click("#hunt");
  await click("#start");
  await frame(3);
  const start = [width / 2, height / 2];
  await touch(11, start);
  await touch(11, [width / 2 + 128, height / 2 - 36], "touchMove");
  await frame(8, 45);
  assert.equal((await status()).lock, "Free look");
  assert.ok(await p.isVisible("#trailMarker"));
  await captured(p, false);
  await touch(21, "#tHook");
  await frame(12, 50);
  assert.notEqual(await p.getAttribute("#lock", "data-line"), "titan");
  await release(11);
  await frame(13, 50);
  // Releasing the camera finger must not recenter, or refire the old line.
  assert.notEqual(await p.getAttribute("#lock", "data-line"), "titan");
  assert.ok(await p.isVisible("#trailMarker"));
  await release(21);
  await frame();
  await touch(12, start);
  await touch(12, [width / 2 - 128, height / 2 + 36], "touchMove");
  await release(12);
  await frame(14, 50);
  assert.equal(await p.getAttribute("#reticle", "data-hook"), "titan");
  await touch(21, "#tHook");
  await frame(4, 50);
  assert.equal((await status()).lock, "Grappled");
  assert.ok(await p.locator("#tHook.held").count());
  await release(21);
  await touch(12, start);
  await touch(12, [width / 2 - 96, height / 2], "touchMove");
  await frame(3, 30);
  assert.equal((await status()).lock, "Free look");
  await release(12);
  await click("#pauseGame");
  await click("#resume");
  await frame(2);
  assert.equal((await status()).lock, "Free look");
  await captured(p, false);
  await done();
  console.log("SWIPE ·", width, height, "look, hook, release, persistent aim and pause passed");
}
async function hybrid(browser) {
  const {
    page: p,
    click,
    frame,
    status,
    done,
    box,
  } = await play(browser, { width: 1024, height: 768, touch: true });
  await click("#hunt");
  await p.mouse.click(...(await box("#start")));
  await frame();
  await captured(p, true);
  assert.equal((await status()).lock, "Free look");
  assert.ok(await p.isHidden("#touch"));
  await p.keyboard.press("p");
  await captured(p, false);
  await p.mouse.click(...(await box("#quit")));
  await click("#start");
  await frame();
  await captured(p, false);
  assert.equal((await status()).lock, "Free look");
  assert.ok(await p.isVisible("#tHook"));
  await done();
  console.log("HYBRID · mouse and touch share free look, only a mouse requests capture");
}
async function test(browser) {
  const {
    page: p,
    click,
    frame,
    status,
    done,
    ready,
    waitCue,
    waitOpening,
  } = await play(browser, { assisted: false });
  const key = p.keyboard;
  if (process.env.VERBOSE) {
    p.on("console", (m) => console.log(m.text().slice(0, 140)));
    await p.evaluate(() => {
      for (const type of ["keydown", "pointerlockchange", "pointerlockerror", "click"]) {
        document.addEventListener(type, (ev) =>
          console.log(
            type,
            ev.code || ev.target?.id || "doc",
            document.pointerLockElement?.id,
            document.body.dataset.screen,
          ),
        );
      }
    });
  }
  await click("#hunt");
  await click("#start");
  await frame();
  await captured(p, true);
  assert.equal((await status()).lock, "Free look");
  assert.equal(await p.locator("#lookHint, #freeLook").count(), 0);
  assert.ok(await p.locator("#reticle").isVisible());
  // A sweep that would end on the pause button still delivers combat clicks to the canvas.
  const spot = await p.locator("#pauseGame").boundingBox();
  assert.equal(await p.getAttribute("#reticle", "data-hook"), "titan");
  await p.mouse.down({ button: "right" });
  await frame(2);
  assert.equal(await p.getAttribute("#lock", "data-line"), "open");
  await p.mouse.up({ button: "right" });
  await captured(p, true);
  await key.down("Space");
  await frame(2);
  await p.mouse.move(spot.x + 7, spot.y + 7, { steps: 5 });
  assert.equal(await waitCue("Strike", 160, 50), true);
  await p.mouse.down();
  await p.mouse.up();
  // The manual click can open a high dive. Keep pointer capture through
  // the long draw and check the half bar only after the blade arrives.
  await frame(4, 50);
  assert.match(await p.textContent("#cue"), /Split dive/);
  await frame(24, 50);
  await captured(p, true);
  assert.equal((await status()).score, 0, "the draw cannot deal damage");
  assert.match(await p.textContent("#targetDistance"), /3 \/ 3 HP/);
  await frame(4, 50);
  assert.equal(await p.locator("#segments .half").count(), 1);
  assert.match(await p.textContent("#targetDistance"), /2\.5 \/ 3 HP/);
  for (let i = 0; i < 8 && (await p.locator("#segments .live").count()); i++) {
    const cue = await waitOpening(50);
    if (cue === "dodge") await key.press("Shift");
    else {
      assert.equal(cue, true);
      await p.mouse.down();
      await p.mouse.up();
    }
    // Let the finishing stroke resolve before looking for another
    // opening. Holding Space through a kill must leave the next target free.
    await frame(9, 50);
    if ((await p.textContent("#cue")).includes("Finish")) await frame(6, 50);
    await captured(p, true);
  }
  await frame(55, 50);
  assert.equal((await status()).screen, "play");
  assert.equal((await status()).target, "Female Titan");
  assert.equal((await status()).lock, "Free look");
  await captured(p, true);
  await key.up("Space");
  await key.press("p");
  await captured(p, false);
  assert.equal((await status()).heading, "Paused");
  await click("#resume");
  await captured(p, true);
  await key.press("Escape");
  await captured(p, false);
  await frame(4);
  assert.equal((await status()).screen, "panel");
  assert.equal((await status()).heading, "Paused");
  await click("#resume");
  await captured(p, true);
  await key.press("f");
  await frame();
  await captured(p, true);
  assert.equal((await status()).screen, "play");
  assert.equal((await status()).lock, "Free look");
  assert.ok(await p.locator("#reticle").isVisible());
  await key.press("p");
  await captured(p, false);
  assert.equal(await p.getByRole("switch", { name: "Free look" }).count(), 0);
  await key.press("f");
  await click("#resume");
  await captured(p, true);
  // Simulate the browser consuming Escape before keydown reaches the game.
  await p.evaluate(() => document.exitPointerLock());
  await p.waitForSelector("#panel", { state: "attached" });
  await p.waitForFunction(() => document.body.dataset.screen === "panel", null, {
    polling: 20,
    timeout: 2000,
  });
  assert.equal((await status()).heading, "Paused");
  await click("#restart");
  await captured(p, true);
  assert.equal((await status()).lock, "Free look");
  await key.press("p");
  await click("#quit");
  await click("#clash");
  await click("#start");
  await key.press("f");
  await frame();
  await captured(p, false);
  await key.press("p");
  await click("#quit");
  await click("#swarm");
  await key.press("ArrowRight"); // Choose the boss with the keyboard, then launch from its portrait.
  await p.mouse.move(480, 300);
  await key.press("Enter");
  await captured(p, true);
  assert.equal((await status()).lock, "Free look");
  assert.equal((await status()).target, "Normal Titan");
  // Flick toward the other street and attach before the next rendered frame.
  await p.mouse.move(398, 310);
  await key.down("Space");
  await frame(3, 50);
  assert.equal((await status()).target, "Heavy Titan");
  await p.mouse.move(933, 294);
  await frame(9, 50);
  assert.equal((await status()).target, "Heavy Titan");
  assert.ok(await p.locator("#trailMarker").isVisible(), "mouse did not turn away from target");
  await key.up("Space");
  await p.evaluate(() => window.dispatchEvent(new Event("blur")));
  await captured(p, false);
  assert.equal((await status()).heading, "Paused");
  await click("#quit");
  await p.addInitScript(() => {
    const request = Element.prototype.requestPointerLock;
    let block = true;
    Element.prototype.requestPointerLock = function () {
      if (!block) return request.call(this);
      block = false;
      return Promise.reject(new DOMException("Host blocked capture", "SecurityError"));
    };
  });
  await p.reload();
  await ready();
  await click("#hunt");
  await click("#start");
  await frame();
  await captured(p, false);
  await key.down("ArrowRight");
  await frame(14, 65);
  await key.up("ArrowRight");
  assert.equal((await status()).screen, "play");
  assert.equal((await status()).lock, "Free look");
  assert.ok(await p.locator("#captureHint").isVisible());
  await p.mouse.click(389, 232);
  await frame();
  await captured(p, true);
  assert.ok(!(await p.locator("#captureHint").isVisible()));
  await key.press("f");
  await frame();
  await captured(p, true);
  assert.equal(await p.locator("#captureHint").isVisible(), false);
  await key.press("p");
  await click("#quit");
  await done();
  console.log(
    "POINTER click and Enter capture by default, no camera toggle, mouse combat, next target, pause, Escape, resume, restart, duel exclusion, blocked host and retry passed",
  );
}

(async () => {
  const b = await launch();
  try {
    await test(b);
    await hybrid(b);
    await lookOptions(b);
    await swipe(b, 320, 568);
    await swipe(b, 844, 390);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e.stack.slice(0, 900));
  process.exitCode = 1;
});
