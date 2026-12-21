// Play through the bundled game. These checks only observe the public HUD
// and use real pointer / keyboard events, CDP touch and a standard test pad.
const assert = require("node:assert/strict");
const { launch, play, fingersFor, pressMouse, url } = require("../helpers/chrome.cjs");

// Mouse look receives relative deltas while the browser owns the pointer.
const look = (page, x, y) =>
  page.evaluate(
    ([movementX, movementY]) =>
      document
        .getElementById("game")
        .dispatchEvent(new MouseEvent("mousemove", { bubbles: true, movementX, movementY })),
    [x, y],
  );

async function point(browser) {
  const { page, frame, click, done, shot } = await play(browser, {
    width: 960,
    height: 540,
    low: false,
    assisted: false, // old saved Manual preference must not disable reticle aim
  });
  const label = () => page.textContent("#partLabel");
  await click("#hunt");
  await click("#faces button:nth-child(4)");
  await click("#learn");
  const keys = await page.locator("#bindings dt").allTextContents();
  assert.deepEqual(keys.slice(0, 3), ["Mouse / arrows", "Space", "Click"]);
  assert.ok(!keys.includes("T") && !keys.includes("F"));
  await click("#resume");
  await click("#start");
  await frame(8);
  assert.equal(await page.evaluate(() => document.pointerLockElement?.id), "game");
  assert.equal(
    await page
      .locator("#lookHint, #freeLook, #pilotMode, #partSelect, #partAction, [aria-keyshortcuts=T]")
      .count(),
    0,
  );
  for (const [x, y, target] of [
    [5, -23, "Face"],
    [35, 55, "Left arm"],
    [-15, 59, "Left leg"],
    [-47, 0, "Right leg"],
    [-10, -63, "Right arm"],
    [36, -15, "Nape"],
    [200, 0, "Nape"],
  ]) {
    await look(page, x, y);
    await frame(10);
    assert.equal(await label(), target);
    assert.equal(await page.isVisible("#track #partLabel"), target !== "Nape");
    assert.doesNotMatch(await page.locator(".leftTop").innerText(), /switch part|aim to switch|nape/i);
    if (target === "Left leg") await shot("hover-leg");
  }
  await look(page, -145, 19);
  await frame(10);
  assert.equal(await label(), "Left arm");
  await page.keyboard.press("t");
  await frame();
  assert.equal(await label(), "Left arm", "T must not cycle the highlighted part");
  await page.keyboard.down("Space");
  await frame(36);
  assert.equal(await page.getAttribute("#lock", "data-line"), "titan");
  assert.equal(await label(), "Left arm", "a stationary mouse must not steer the tether out of its pass");
  await page.keyboard.press("r");
  await frame(4);
  assert.equal(await label(), "Nape");
  await page.keyboard.up("Space");
  await page.keyboard.press("p");
  await click("#quit");
  await click("#settings");
  assert.equal(await page.locator("#pilotMode").count(), 0);
  await done();
  console.log("AIM · free look reticle on both sides, stable lock, manual override and old settings");
}

async function crowd(browser) {
  const { page, click, frame, status, done } = await play(browser, { width: 1280, height: 720, low: false });
  await click("#swarm");
  await click("#start");
  await frame(16);
  assert.equal((await status()).target, "Normal Titan");
  await look(page, -45, -5);
  await frame(12);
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
  const press = async (dodge, power = false) => {
    if (power) {
      if (pad) await button(1, true);
      else if (touch) await finger.touch(4, "#tDash");
      else await held("Shift", true);
    }
    if (pad) {
      await button(dodge ? 1 : 2, true);
      await button(dodge ? 1 : 2, false);
    } else if (touch) {
      await finger.touch(3, dodge ? "#tDash" : "#tStrike");
      await frame();
      await finger.release(3);
    } else if (dodge) await page.keyboard.press("Shift");
    else {
      await page.mouse.down();
      await page.mouse.up();
    }
    if (power) {
      if (pad) await button(1, false);
      else if (touch) await finger.release(4);
      else await held("Shift", false);
    }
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
  await click("#faces button:nth-child(4)");
  await click("#settings");
  assert.ok(await page.isEnabled("#hookAssist"));
  await click("#resume");
  await click("#start");
  await frame(16);
  await hook(true);
  await frame(6);
  // Both steering pulses are too short to trigger the ordinary held bank.
  for (let i = 0; i < 2; i++) {
    await steer(true);
    await frame(3);
    await steer(false);
    await frame(8);
  }
  const receipts = [];
  for (let i = 0; i < 7; i++) {
    assert.ok(await until("#cue.on:not([hidden])"), device + " contact " + i);
    if (i === 2) assert.doesNotMatch(await page.textContent("#cue"), /diving slash/i);
    const before = Number(await page.textContent("#score"));
    const power = await page.isVisible("#cue.on[data-power]");
    await press(false, power);
    // The toast belongs to physical contact. A long line still has
    // both blades in flight at the old fixed 23-frame sample.
    await frame(12);
    // A topple awards no points. Sample it before the feedback fades.
    const limit = i === 2 ? 55 : 102;
    for (
      let elapsed = 12;
      elapsed < limit && Number(await page.textContent("#score")) === before;
      elapsed += 2
    )
      await frame(2);
    await frame(4);
    const info = await page.locator("#toast").evaluate((el) => {
      const r = el.getBoundingClientRect();
      return {
        text: el.textContent,
        points: el.querySelector("b")?.textContent,
        fits: !el.hidden && r.left >= 0 && r.right <= innerWidth + 1 && r.bottom < innerHeight * 0.51,
      };
    });
    assert.ok(info.fits, device + " " + JSON.stringify(info));
    const gain = Number(await page.textContent("#score")) - before;
    assert.equal(Number(info.points || 0), gain, info.text);
    receipts.push(info.text);
    if (i === 3) await shot("takedown-" + device);
  }
  for (const [i, pattern] of [
    /Corkscrew cut/,
    /Guard broken/,
    /Diving slash/,
    /Takedown/,
    /3 hit combo/,
  ].entries())
    assert.match(receipts[i], pattern, device + " " + receipts.join(", "));
  assert.match(receipts[0], /Power cut/);
  assert.match(receipts[6], /Titan down/);
  await hook(false);
  await done();
  console.log("DRILLS · " + device + " 5/5, 4/4, " + seen.join(" → "));
}

async function grappleControls(browser) {
  for (const power of [false, true]) {
    const { page, frame, click, done, waitCue, status } = await play(browser);
    const key = page.keyboard;
    const speed = async () => parseInt(await page.textContent("#pace"), 10);
    await click("#hunt");
    await click("#faces button:nth-child(2)");
    await click("#start");
    await frame(4);
    for (const code of ["c", "j", "x"]) await key.down(code);
    await frame(8);
    for (const code of ["c", "j", "x"]) await key.up(code);
    assert.equal(await speed(), 0);
    await frame(4);
    await key.down("Space");
    await frame(29);
    if (power) {
      await key.down("Shift");
    } else {
      assert.ok((await speed()) > 20);
      await key.down("w");
      await key.down("s");
      await frame(15);
      assert.equal((await status()).lock, "Braking");
      assert.ok((await speed()) <= 5);
      await key.up("s");
      await frame(12);
      assert.ok((await speed()) > 15);
      await key.up("w");
    }
    assert.equal(await waitCue(power ? "2× damage" : "Strike", 125, 1000 / 60), true);
    await frame(3);
    await pressMouse(page);
    // Releasing the modifier in the click frame must still count.
    if (power) await key.up("Shift");
    await frame(60);
    assert.equal((await status()).score, 0, "the dive has not made contact yet");
    await frame(34);
    assert.ok((await status()).score > 0);
    assert.equal(await page.locator("#segments .half").count(), power ? 0 : 1);
    assert.match(await page.textContent("#toast"), power ? /power cut/i : /½/);
    await done();
  }
}

async function manualDive(browser) {
  const { page, frame, click, done, status } = await play(browser, { localSite: url + "#dive" });
  try {
    await click("#start");
    await frame(16);
    const cue = page.locator("#cue");
    assert.equal((await cue.innerText()).trim(), "SPACE +");
    await page.keyboard.down("Space");
    await page.keyboard.down("w");
    await frame(50);
    assert.ok(await page.isVisible("#cue.combo.held-key"));
    assert.equal(await cue.locator("kbd").first().textContent(), "Space");
    await pressMouse(page);
    await page.keyboard.up("w");
    await page.keyboard.up("Space");
    await frame(2);
    assert.ok(await cue.isHidden());
    await frame(90);
    assert.equal((await status()).score, 0);
    await frame(65);
    assert.equal(await page.locator("#segments .half").count(), 1);
    assert.ok((await status()).score > 0);
  } finally {
    await done();
  }
}

async function clickDive(browser) {
  const { page, frame, click, done, status } = await play(browser);
  try {
    await click("#hunt");
    await click("#faces button:nth-child(2)");
    await click("#start");
    await frame(42);
    const cue = page.locator("#cue");
    assert.deepEqual(await cue.locator("kbd").allTextContents(), ["W", ""]);
    assert.equal(await cue.locator("kbd").last().getAttribute("aria-label"), "Left mouse button");
    assert.doesNotMatch(await page.textContent("#shortcuts"), /click/i);
    await page.mouse.down();
    await frame(2);
    assert.ok(await cue.isHidden(), "hide the prompt on acceptance");
    await look(page, 2, 0);
    await frame(42);
    assert.ok(await cue.isHidden());
    await frame(53);
    assert.ok(await cue.isHidden());
    assert.equal((await status()).score, 0);
    await frame(121);
    await page.mouse.up();
    assert.equal(await page.locator("#segments .half").count(), 1);
    assert.equal((await cue.textContent()).trim(), "Guarding arm");
    await pressMouse(page);
    await frame(72);
    assert.match(await page.textContent("#toast"), /guard broken/i);
  } finally {
    await done();
  }
}

async function directionalClick(browser, key) {
  const { page, click, frame, done } = await play(browser);
  try {
    await click("#hunt");
    await click("#faces button:nth-child(2)");
    await click("#start");
    await frame(16);
    const leg = key !== "w";
    if (leg) {
      await page.mouse.wheel(0, 120);
      await page.waitForFunction(
        () => (window.advance(), document.querySelector("#partLabel").textContent === "Left leg"),
        null,
        { polling: 20, timeout: 1800 },
      );
    }
    await frame(12);
    const cue = page.locator("#cue");
    const chord = leg ? "A/D + " : "W + ";
    assert.equal(await cue.textContent(), chord);
    await page.keyboard.down(key);
    await frame(3);
    assert.ok(await page.isVisible("#cue.held-key"));
    assert.equal(await cue.textContent(), chord);
    await pressMouse(page);
    await page.keyboard.up(key);
    await frame(2);
    assert.ok(await cue.isHidden());
    await frame(60);
    assert.ok(await cue.isHidden());
    await frame(90);
    if (leg) assert.match(await page.textContent("#toast"), /left leg.*1 more hit/i);
    else assert.equal(await page.locator("#segments .half").count(), 1);
  } finally {
    await done();
  }
}

async function autoCut(browser) {
  const { page, frame, click, done, status, waitCue } = await play(browser);
  await click("#hunt");
  await click("#faces button:nth-child(2)");
  await click("#start");
  await frame(16);
  await page.keyboard.down("Space");
  await frame(15);
  const cue = page.locator("#cue");
  assert.equal((await cue.textContent()).trim(), "Space +");
  await page.keyboard.down("Shift");
  await frame(20);
  assert.ok(await cue.isHidden());
  assert.ok(await waitCue("2× damage", 90, 1000 / 60));
  assert.ok(await page.isVisible("#cue.on"));
  await frame(31);
  assert.ok(await cue.isHidden());
  assert.equal((await status()).score, 0);
  await frame(86);
  assert.equal(await page.locator("#segments .half").count(), 1);
  assert.doesNotMatch(await page.textContent("#toast"), /power cut|quick strike/i);
  await frame(32);
  assert.doesNotMatch(await cue.innerText(), /click/i);
  await page.keyboard.up("Shift");
  await frame(2);
  await page.keyboard.down("Shift");
  await frame(48);
  assert.match(await page.textContent("#toast"), /guard broken/i);
  await done();
}

async function focusRing(browser, swarm) {
  const { page, frame, click, done, waitCue } = await play(browser);
  await click(swarm ? "#swarm" : "#hunt");
  if (!swarm) await click("#faces button:nth-child(2)");
  await click("#start");
  await frame(16);
  await page.keyboard.down("Space");
  assert.equal(await waitCue("Strike", 160, 1000 / 60), true);
  const ring = page.locator("#track.open:not([hidden])");
  const degrees = () => ring.evaluate((el) => parseFloat(el.style.getPropertyValue("--focus-arc")));
  assert.ok((await degrees()) > 350);
  const half = swarm ? 21 : 32;
  await frame(half);
  assert.ok(Math.abs((await degrees()) - 180) < 8, "half the assisted aim time remains");
  await frame(half + 1);
  assert.equal(await degrees(), 0, "the target stays open after slow motion ends");
  await done();
}

async function aimedCut(browser) {
  const { page, frame, click, done, waitCue } = await play(browser, { width: 1366, height: 768, low: false });
  await click("#hunt");
  await click("#faces button:nth-child(2)");
  await click("#start");
  await frame(16);
  await page.keyboard.down("Space");
  assert.ok(await waitCue("Strike", 120, 1000 / 60));
  await frame(3);
  assert.ok(await page.isVisible("#track.open:not(.aligned)"));
  assert.ok(await page.isVisible("#reticle"));
  // A short correction with the mouse during blue. No special input.
  for (let i = 0; i < 8 && !(await page.isVisible("#track.open.aligned")); i++) {
    await look(page, -21, 0);
    await frame();
  }
  assert.ok(await page.isVisible("#track.open.aligned"));
  assert.match(await page.textContent("#cue"), /✦/);
  await page.mouse.down();
  await page.mouse.up();
  await frame(4);
  assert.ok(await page.isHidden("#reticle"));
  await frame(92);
  const reward = await page.innerText("#toast");
  assert.match(reward, /perfect cut/i);
  assert.match(reward, /\+100 quick strike/i);
  await done();
}

async function recast(browser) {
  const { page, frame, click, done, waitCue } = await play(browser, { width: 1366, height: 768, low: false });
  await click("#hunt");
  await click("#faces button:nth-child(2)");
  await click("#start");
  await frame(16);
  await page.keyboard.down("Space");
  assert.ok(await waitCue("Strike", 120, 1000 / 60));
  assert.ok(await page.isVisible("#cue.on:not([hidden])"));
  await page.mouse.click(688, 373);
  await frame(96);
  assert.match(await page.innerText("#toast"), /\+100 quick strike/i);
  await page.keyboard.up("Space");
  await frame(4);
  for (let i = 0; i < 14; i++) {
    await look(page, 0, 14);
    await frame(1);
  }
  assert.equal(await page.getAttribute("#reticle", "data-hook"), "surface");
  assert.match(await page.innerText("#cue"), /swing/i);
  await page.keyboard.down("Space");
  for (const frames of [1, 9, 10]) {
    await frame(frames);
    assert.equal(await page.getAttribute("#lock", "data-line"), "roof");
    assert.ok(await page.isHidden("#cue"), "a roof line must not prompt a strike on the guarding arm");
  }
  await done();
}

(async () => {
  const browser = await launch();
  try {
    await grappleControls(browser);
    await manualDive(browser);
    await clickDive(browser);
    for (const key of ["w", "a", "d"]) await directionalClick(browser, key);
    await autoCut(browser);
    await point(browser);
    await focusRing(browser, false);
    await focusRing(browser, true);
    await aimedCut(browser);
    await recast(browser);
    await crowd(browser);
    for (const d of ["mouse", "touch", "pad"]) await practice(browser, d);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
