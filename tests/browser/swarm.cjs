const { launch, play, fingersFor } = require("../helpers/chrome.cjs");
const assert = require("node:assert/strict");
const dt = 1000 / 20;
async function smallScreens(b) {
  for (const [width, height] of [
    [320, 568],
    [568, 320],
  ]) {
    const { click, box, page, done, frame } = await play(b, { width, height, touch: true });
    for (const selector of ["#settings", "#learn"]) {
      await click(selector);
      await box("#resume");
      const extra = await page.locator(".window").evaluate((el) => el.scrollHeight - el.clientHeight);
      assert.ok(extra < 2, selector + " overflows " + width + " by " + extra);
      await click("#resume");
    }
    await click("#start");
    await frame(2);
    await click("#pauseGame");
    assert.equal(await page.locator("#freeLook").count(), 0);
    const before = await page.getAttribute("#grappleAssist", "aria-checked");
    await click("#grappleAssist");
    assert.notEqual(await page.getAttribute("#grappleAssist", "aria-checked"), before);
    await box("#quit");
    assert.ok(await page.locator(".window").evaluate((el) => el.scrollHeight <= el.clientHeight + 1));
    await click("#resume");
    await frame(2);
    assert.ok(await page.locator("#reticle").isVisible());
    assert.notEqual(await page.getAttribute("#reticle", "data-hook"), "titan");
    await done();
  }
}
async function check(browser, { width, height, night = false, device = "mouse", custom = false, boss = 1 }) {
  const pad = device === "pad",
    phone = device === "phone",
    mouse = device === "mouse";
  const {
    page: p,
    ctx,
    frame,
    status,
    shot,
    waitOpening,
    click,
    box,
    done,
  } = await play(browser, { width, height, touch: phone });
  const label = (id) => p.locator("#" + id).textContent();
  const key = p.keyboard;
  const lock = (want) =>
    p.waitForFunction((want) => !!document.pointerLockElement === want, want, { polling: 25, timeout: 2600 });
  const snap = (tag) => shot("sw-" + width + "-" + tag);
  const touch = phone ? await fingersFor(ctx, p, box) : null;
  let buttons = [],
    forward = 0;
  async function press(code, down) {
    buttons = buttons.filter((v) => v !== code);
    if (down) buttons.push(code);
    await p.evaluate(
      ([keys, z]) => {
        const device = {
          mapping: "standard",
          connected: true,
          index: 1,
          axes: [0, z, 0, 0],
          buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: keys.includes(i) })),
        };
        Object.defineProperty(navigator, "getGamepads", {
          configurable: true,
          value: () => [null, device, null, null],
        });
      },
      [buttons, forward],
    );
  }
  const tap = async (code) => {
    await press(code, true);
    await frame(1, dt);
    await press(code, false);
    await frame(1, dt);
  };
  let holding = false;
  const hook = async (on) => {
    holding = on;
    if (pad) return press(7, on);
    if (phone) return on ? touch.touch(0, "#tHook") : touch.release(0);
    return key[on ? "down" : "up"]("Space");
  };
  const controls = {
    hook,
    look: phone
      ? touch.look
      : !pad
        ? undefined
        : (dx, dy) =>
            p.evaluate(
              ([x, y]) => {
                const axes = navigator.getGamepads()[1].axes;
                const ticks = Math.ceil(Math.max(Math.abs(x) / 2.9, Math.abs(y) / 2.1) * 60);
                axes[2] = (x * 60) / (ticks * 2.9);
                axes[3] = (y * 60) / (ticks * 2.1);
                window.advance(ticks);
                axes[2] = axes[3] = 0;
              },
              [dx, dy],
            ),
    async dive(on) {
      if (pad) await press(11, on);
      else if (phone) await (on ? touch.touch(31, "#tDive") : touch.release(31));
      else await key[on ? "down" : "up"]("x");
    },
    async move(on) {
      if (pad) {
        forward = on ? -1 : 0;
        await press(0, on);
      } else if (phone) await touch.move(on);
      else for (const k of ["w", "c"]) await key[on ? "down" : "up"](k);
    },
  };
  const action = async (power) => {
    if (pad) await press(power ? 12 : 2, true);
    else if (phone) await touch.touch(1, power ? "#tShift" : "#tStrike");
    else if (power) await key.press("v");
    else {
      await p.mouse.down();
      await p.mouse.up();
    }
    await frame(1, dt);
    if (pad) await press(power ? 12 : 2, false);
    if (phone) await touch.release(1);
  };
  if (custom) {
    // Validate an actual persisted drawing across a new run.
    await p.evaluate(() => {
      const star = Array.from({ length: 11 }, (_, i) => {
        let angle = (i * Math.PI) / 5,
          r = i % 2 ? 0.195 : 0.44;
        return [0.5 + r * Math.sin(angle), 0.5 - r * Math.cos(angle)];
      });
      localStorage.setItem("bellfall.2.drawing", JSON.stringify([star]));
    });
  }
  assert.equal(await p.getAttribute("#swarm", "aria-pressed"), "true");
  await click("#learn");
  assert.match(await label("bindings"), /War Hammer/);
  await snap("guide");
  await click("#resume");
  await click("#faces button:nth-child(" + boss + ")");
  const chosen = await label("selection");
  if (night) await click("#dayTime");
  await frame(3, dt);
  await snap("title");
  if (pad) await tap(9);
  else await click("#start");
  await frame(1, dt);
  assert.match((await status()).objective, /Wave 1.+5 left/);
  await lock(mouse);
  assert.equal((await status()).lock, "Free look");
  assert.equal(await label("integrity"), "100");
  await box("#radar");
  if (phone) await click("#tCycle");
  else if (pad) await tap(15);
  else await key.press("r");
  await frame(2, dt);
  assert.equal((await status()).target, "Heavy Titan");
  if (phone)
    for (let i = 0; i < 4; i++) {
      await click("#tCycle");
      await frame(1, dt);
    }
  else if (pad) await tap(14);
  else {
    await p.mouse.wheel(0, -121);
    await p.waitForFunction(
      () => {
        window.advance(1, 16);
        return document.getElementById("targetName").textContent === "Normal Titan";
      },
      null,
      { polling: 30, timeout: 2100 },
    );
  }
  await frame(1, dt);
  assert.equal((await status()).target, "Normal Titan");
  await snap("start");
  assert.equal(await p.getAttribute("#reticle", "data-hook"), "titan");
  let strikes = 0,
    attacked = false;
  for (let wave = 1; wave <= 3; wave++) {
    await hook(true);
    if (wave === 3) {
      await frame(3, dt);
      assert.match(await label("chargeLabel"), phone ? /Shift.*×[2-9]/ : /(?:V|↑).*Hammer.*×[2-9]/);
      if (phone) await box("#tShift");
      await snap("charged");
      await action(true);
      await frame(15, dt);
      assert.ok(await p.locator("body.shifting").count());
      assert.match(await label("toast"), custom ? /Imprint/ : /Starfall/);
      const caption = await p.locator("#toast").boundingBox();
      assert.ok(
        caption && caption.y > height * 0.63 && caption.height < height * 0.25,
        "shift caption covers the model",
      );
      await snap("shift");
      if (mouse) {
        // The next grapple after resuming must be a fresh press, not key repeat.
        await hook(false);
        await key.press("p");
        await frame(30, dt);
        assert.equal((await status()).heading, "Paused");
        await click("#resume");
      }
      await frame(27, dt);
      assert.match(await label("toast"), /[2-9] Titans hit/);
      await snap("cast");
      await frame(17, dt);
      assert.equal(await p.locator("body.shifting").count(), 0);
      assert.ok(await p.isHidden("#charge"));
      if (mouse) await hook(true);
    }
    for (let i = 0; i < 55; i++) {
      if (mouse && wave === 1 && i === 1) await lock(true);
      const cue = await waitOpening(dt, controls);
      if (cue === "dodge") {
        if (pad) await tap(1);
        else if (phone) {
          await touch.touch(1, "#tDash");
          await frame(1, dt);
          await touch.release(1);
        } else await key.press("Shift");
        await frame(1, dt);
        continue;
      }
      if (cue !== true) break;
      if ((await status()).target === chosen) attacked = true;
      // At night, aim for precision pairs and the stun from Aftershock.
      // Read the live cue and abort the wait if a threat turns urgent.
      if (night) {
        await p.evaluate((step) => {
          const cue = document.getElementById("cue");
          for (let i = 0; i < 1000 / step; i++) {
            if (
              cue.hidden ||
              cue.textContent.includes("✦") ||
              document.querySelector("#danger.urgent:not([hidden]), #danger.gold:not([hidden])")
            )
              break;
            window.advance(1, step);
          }
        }, dt);
      } else await frame(3, dt);
      await action(false);
      strikes++;
      await frame(12, dt);
    }
    if (holding) await hook(false);
    await frame(3, dt);
    const info = await status();
    await snap("camp" + wave);
    assert.equal(info.heading, wave < 3 ? "Wave " + wave + " clear" : "Victory", JSON.stringify(info));
    if (wave === 3) break;
    if (mouse) await lock(false);
    for (const id of ["#supply0", "#supply1", "#supply2", "#quit"]) await box(id);
    // Daylight rehearses the fast route. Nightfall pairs Aftershock with
    // precision hits against the faster crowd and takes the repair second.
    const supply = night ? (wave === 1 ? 2 : 0) : 2 - wave;
    if (pad) {
      assert.equal(await p.evaluate(() => document.activeElement.id), "supply0");
      for (let i = 0; i < supply; i++) await tap(13);
      await tap(0);
    } else if (phone) await click("#supply" + supply);
    else if (wave === 1) await click("#supply0");
    else await key.press("2");
    await frame(1, dt);
    if (mouse && wave === 1) {
      await lock(true);
      assert.equal((await status()).lock, "Free look");
    }
    assert.equal((await status()).screen, "play");
    assert.ok((await status()).objective.includes(wave === 1 ? "7 left" : "10 left"));
  }
  const win = await status();
  assert.match(win.result, /22 \/ 22 Titans/);
  assert.ok(attacked);
  assert.equal(
    await p.evaluate((k) => Number(localStorage.getItem("bellfall.2.swarm" + k)), night ? "night" : "day"),
    win.score,
  );
  console.log(
    "SWARM",
    device,
    width,
    height,
    chosen,
    night ? "night" : "day",
    custom ? "Imprint" : "Starfall",
    win.heading,
    strikes,
    win.score,
  );
  if (mouse) {
    await click("#resume");
    assert.equal((await status()).score, 0);
    await lock(true);
    // Losing the last support must play out in the game, with pause
    // still available, before the result screen takes the camera.
    // At this angle the bell swings across the lens. A pose test alone
    // can't detect the bronze rim painting over the entire scout.
    await frame(298, 80);
    await snap("last-stand");
    const pixels = await require("sharp")(await p.screenshot())
      .removeAlpha()
      .resize(120, 68)
      .extract({ left: 30, top: 18, width: 60, height: 32 })
      .raw()
      .toBuffer();
    let bronze = 0;
    for (let i = 0; i < pixels.length; i += 3) {
      const r = pixels[i],
        g = pixels[i + 1],
        b = pixels[i + 2];
      if (r > 155 && r > g * 1.45 && g > b * 1.52) bronze++;
    }
    assert.ok(bronze < 60 * 32 * 0.25, "swinging bell obscured the scout before the breach");
    assert.ok(
      await p.evaluate(() => {
        for (let i = 0; i < 121; i++) {
          window.advance(1, 80);
          if (document.querySelector("#hud.breached")) return true;
        }
        return false;
      }),
    );
    assert.equal(await label("integrity"), "0");
    assert.equal((await status()).screen, "play");
    await frame(9, 60);
    await snap("release");
    await key.press("p");
    await lock(false);
    await frame(45, 80);
    assert.equal((await status()).heading, "Paused");
    await click("#resume");
    await frame(19, 60);
    assert.equal((await status()).screen, "play");
    await snap("fallen");
    await frame(13, 60);
    await lock(false);
    assert.equal((await status()).heading, "Bell lost");
    await click("#resume");
    await frame(2);
    assert.equal(await label("integrity"), "100");
    assert.ok(await p.isVisible("#defense"));
    assert.equal(await p.locator("#hud.breached").count(), 0);
    await key.press("p");
    await click("#quit");
    await click("#hunt");
    await click("#start");
    for (const sel of ["#radar", "#defense", "#charge", "#contacts", "#tShift"])
      assert.ok(await p.isHidden(sel));
  }
  await done();
}

(async () => {
  const b = await launch();
  try {
    if (!process.env.AT || process.env.AT === "small") await smallScreens(b);
    for (const c of [
      { width: 1280, height: 720, boss: 1 },
      { width: 844, height: 390, device: "phone", boss: 2 },
      { width: 390, height: 844, device: "phone", night: true, boss: 4, custom: true },
      { width: 1024, height: 640, device: "pad", night: true, boss: 6 },
    ])
      if (!process.env.AT || String(c.width) === process.env.AT) await check(b, c);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(String(e.stack).slice(0, 1150));
  process.exitCode = 1;
});
