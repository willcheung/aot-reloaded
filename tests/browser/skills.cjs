const { launch, play, fingersFor } = require("../helpers/chrome.cjs");
const assert = require("node:assert/strict");

// Only public buttons, inputs, simulated standard gamepads and visible HUD
// text are used. The simulation and WebGL renderer are the standalone build.
async function check(b, width, height, device) {
  const touch = device === "touch";
  const {
    page: p,
    ctx,
    box,
    click,
    frame,
    done,
    status,
  } = await play(b, { touch, width, height, mute: touch, low: true });
  const key = p.keyboard,
    pad = device === "pad";
  const state = (id) => p.locator("#" + id).getAttribute("data-state");
  const finger = touch ? await fingersFor(ctx, p, box) : null;
  const labels = ["vault", "crosscut", "cyclone"];
  const press = async (index) => {
    if (pad) {
      await p.evaluate((n) => {
        window.padButtons[n].pressed = true;
        window.advance();
        window.padButtons[n].pressed = false;
        window.advance();
      }, [6, 10, 13][index]);
    } else if (touch) {
      await finger.touch(4, "#" + labels[index]);
      await frame();
      await finger.release(4);
      await frame();
    } else {
      await key.press(String(index + 1));
      await frame();
    }
  };
  async function checkControls(usingPad = pad) {
    // Keep the starter strip focused. Optional hooks stay in the guide.
    if (touch) {
      assert.equal(await p.textContent("#tRoof"), "Swing");
    } else {
      const labels = await p.locator("#shortcuts span").allTextContents();
      assert.deepEqual(
        labels,
        usingPad
          ? ["RT Grapple", "X Strike", "Stick Move", "B Dodge"]
          : ["Space Grapple", "Click Strike", "WASD Move", "Shift Dodge"],
      );
    }
    const errors = await p.evaluate(() => {
      const nodes = [
        ...document.querySelectorAll(
          "#skills button, #touch > *, #shortcuts, #cue, #vitals, #danger, #radar",
        ),
      ].filter((a) => a.offsetWidth > 0 && getComputedStyle(a).visibility !== "hidden");
      const result = [];
      for (const [i, el] of nodes.entries()) {
        const box = el.getBoundingClientRect();
        if (box.x < 0 || box.right > innerWidth + 0.1 || box.y < 0 || box.bottom > innerHeight + 0.1)
          result.push(el.id + " overflows");
        if (!el.closest("#skills, #shortcuts")) continue;
        for (const other of nodes) {
          if (other === el) continue;
          const r = other.getBoundingClientRect();
          if (
            Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top) > 2 &&
            Math.min(r.right, box.right) - Math.max(r.left, box.left) > 2
          )
            result.push(el.id + " covered by " + other.id);
        }
      }
      return result;
    });
    assert.deepEqual(errors, [], device + " " + width + "px " + errors);
  }
  try {
    if (pad)
      await p.evaluate(() => {
        window.padButtons = Array.from({ length: 17 }, () => ({ pressed: false }));
        const pad = {
          index: 1,
          connected: true,
          mapping: "standard",
          buttons: window.padButtons,
          axes: [0, 0, 0, 0],
        };
        Object.defineProperty(navigator, "getGamepads", { value: () => [null, pad, null, null] });
      });
    await frame();
    // Enter with the same collection and pose selectors as a player.
    await p.addStyleTag({ content: "*{transition:none!important}" });
    if (touch) await click("#inspect");
    else await key.press("i");
    await frame();
    const pressed = (id) => p.getAttribute("#" + id, "aria-pressed");
    const trigger = async (n) =>
      p.evaluate((n) => {
        window.padButtons[n].pressed = true;
        window.advance();
        window.padButtons[n].pressed = false;
        window.advance();
      }, n);
    if (pad) await trigger(7);
    else if (touch) await click("#studyScout");
    else await key.press("6");
    await frame();
    assert.equal(await pressed("studyScout"), "true");
    assert.equal(await p.textContent("#studyName"), "Mikasa Ackerman");
    assert.equal(await pressed("scoutFace"), "true");
    await box("#scoutBody");
    if (touch) await click("#scoutBody");
    else if (pad) await trigger(10);
    else await key.press("c");
    await frame();
    assert.equal(await pressed("scoutBody"), "true");
    assert.equal(await pressed("scoutFace"), "false");
    assert.equal(await p.locator("#rooftops").isVisible(), false);
    for (const [i, id] of ["fullBody", "portrait", "perform", "groupRun", "fallPose"].entries()) {
      if (touch) await click("#" + id);
      else if (pad) await trigger(0);
      else await key.press(String(i + 1));
      await frame(4, 50);
      assert.equal(await pressed(id), "true");
      const errors = await p.evaluate(() => {
        const nodes = [...document.querySelectorAll("#gallery button, #studyName,#studyIndex")].filter(
          (e) => e.offsetWidth,
        );
        const issues = [];
        for (const [i, node] of nodes.entries()) {
          const a = node.getBoundingClientRect();
          if (
            a.left < -0.5 ||
            a.top < -0.5 ||
            a.right > innerWidth + 0.5 ||
            a.bottom > innerHeight + 0.5 ||
            node.scrollWidth > node.clientWidth + 1
          )
            issues.push(node.id);
          for (const other of nodes.slice(i + 1)) {
            const r = other.getBoundingClientRect();
            if (
              Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top) > 1 &&
              Math.min(a.right, r.right) - Math.max(a.left, r.left) > 1
            )
              issues.push(node.id + "/" + other.id);
          }
        }
        return issues;
      });
      assert.deepEqual(errors, [], device + " " + width + "px " + errors);
    }
    await frame(39, 50);
    await click("#holdPose");
    await frame();
    const snap = () =>
      p.screenshot({
        clip: {
          x: Math.round(width * 0.31),
          y: Math.round(height * 0.33),
          width: Math.round(width * 0.38),
          height: Math.round(height * 0.32),
        },
      });
    const paused = await snap();
    await frame(12, 50);
    assert.ok(paused.equals(await snap()), "paused knockout moved");
    if (touch) await click("#halfSpeed");
    else await key.press("l");
    assert.equal(await pressed("halfSpeed"), "true");
    if (touch) await click("#replayFall");
    else await key.press("r");
    await frame(10, 50);
    assert.ok(!paused.equals(await snap()), "replay did not restart");
    assert.equal(await p.getAttribute("#holdPose", "aria-label"), "Pause animation");
    await click("#studySwarm");
    await frame();
    assert.equal(await pressed("studySwarm"), "true");
    assert.equal((await p.textContent("#perform")).toLowerCase(), "run");
    await click("#fallPose");
    await frame();
    assert.equal(await p.locator("#rooftops").isVisible(), true);
    await click("#studyScout");
    await frame();
    await click("#studyLeft");
    await frame();
    assert.equal(await p.textContent("#studyName"), "Perfect cut");
    assert.equal(await pressed("scoutCut"), "true");
    await box("#scoutCut");
    await box("#poseScrub");
    const timeline = p.locator("#poseScrub");
    if (touch) {
      await click("#poseScrub");
      await frame();
      const at = +(await timeline.inputValue());
      assert.ok(at > 140 && at < 295);
      await frame(3);
      assert.equal(+(await timeline.inputValue()), at);
    } else if (!pad) {
      await timeline.focus();
      for (const [code, tick] of [
        ["Home", 0],
        ["Period", 1],
        ["ArrowRight", 2],
        ["End", 434],
        ["Comma", 433],
      ]) {
        await key.press(code);
        await frame();
        assert.equal(+(await timeline.inputValue()), tick);
        assert.equal(await p.getAttribute("#holdPose", "aria-label"), "Play animation");
      }
      await key.press("8");
      await frame(2);
      assert.ok(+(await timeline.inputValue()) < 8);
      assert.equal(await p.getAttribute("#holdPose", "aria-label"), "Pause animation");
    }
    assert.equal(await pressed("cutArm"), "true");
    for (const id of ["cutLeg", "cutNape"]) {
      if (pad) await trigger(6);
      else if (touch) await click("#" + id);
      else await key.press("t");
      await frame();
      assert.equal(await pressed(id), "true");
    }
    await click("#holdPose");
    await frame();
    const stop = await timeline.inputValue();
    if (pad) await trigger(11);
    else if (touch) await click("#cutWide");
    else await key.press("w");
    await frame(4);
    assert.equal(await timeline.inputValue(), stop);
    assert.equal(await pressed("cutWide"), "true");
    const overlap = await p.evaluate(() => {
      const items = [
        ...document.querySelectorAll("#gallery button, #studyName, #studyIndex, #replayTime"),
      ].filter((n) => n.offsetWidth);
      return items.flatMap((node, i) => {
        const a = node.getBoundingClientRect();
        return items
          .slice(i + 1)
          .filter((other) => {
            const b = other.getBoundingClientRect();
            return (
              Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
            );
          })
          .map((other) => node.id + " overlaps " + other.id);
      });
    });
    assert.deepEqual(overlap, []);
    await click("#studyLeft");
    await frame();
    assert.equal(await p.locator("#cutViews").isVisible(), false);
    assert.equal(await p.textContent("#studyName"), "Roof swing");
    assert.equal(await pressed("scoutSwing"), "true");
    await box("#scoutSwing");
    await click("#studyLeft");
    await frame();
    assert.equal(await p.textContent("#studyName"), "Knockdown");
    await click("#studyLeft");
    await frame();
    assert.equal(await p.textContent("#studyName"), "Hard landing");
    if (touch) await click("#scoutSwing");
    else if (pad) {
      await trigger(0);
      await trigger(0);
    } else await key.press("7");
    await frame(6, 50);
    assert.equal(await p.textContent("#studyName"), "Roof swing");
    assert.equal(await pressed("scoutSwing"), "true");
    await click("#galleryBack");
    await frame();
    assert.equal((await status()).screen, "menu");
    await click("#learn");
    const guide = await p.locator("#bindings").innerText();
    for (const label of labels) assert.ok(guide.toLowerCase().includes(label));
    if (!touch) assert.match(guide, /left hook \/ right hook/i);
    assert.ok(await p.locator(".window").evaluate((el) => el.scrollHeight <= el.clientHeight + 1));
    await click("#resume");
    await click("#hunt");
    await click("#faces button:nth-child(2)");
    await click("#start");
    await frame(1);
    for (let id of labels) {
      await box("#" + id);
      assert.equal(await state(id), "ready");
    }
    await press(0);
    assert.equal(await state("vault"), "queued");
    await checkControls();
    await press(0);
    assert.equal(await state("vault"), "ready");
    await press(0);
    await frame(37);
    assert.equal(await state("vault"), "active");
    await key.press("p");
    const gas = (await status()).gas;
    await frame(13, 50);
    assert.equal((await status()).gas, gas);
    await click("#resume");
    await frame(50);
    assert.equal(await state("vault"), "cooling");
    assert.match((await status()).cue, /Strike/);
    assert.ok((await status()).on);
    // The keyboard pause and mouse resume return the HUD to keyboard hints.
    await checkControls(false);
    await press(1);
    assert.equal(await state("crosscut"), "active");
    await frame(76);
    assert.equal(await state("crosscut"), "cooling");
    assert.equal(await p.locator("#segments .live").count(), 2);
    assert.equal(await p.locator("#segments > *").count(), 4);
    assert.ok((await status()).score >= 500);
    if (pad) assert.deepEqual(await p.locator("#skills kbd").allTextContents(), ["LT", "L3", "↓"]);
    await key.press("p");
    await click("#quit");
    await click("#swarm");
    await click("#start");
    if (touch) await finger.touch(1, "#tHook");
    await press(2);
    await frame(39);
    assert.equal(await state("cyclone"), "active");
    await checkControls();
    if (!touch) {
      await p.setViewportSize({ width: 541, height: 532 });
      await frame();
      await checkControls();
      await p.setViewportSize({ width, height });
    }
    if (touch) await finger.release(1);
    await frame(63);
    assert.equal(await state("cyclone"), "cooling");
    assert.ok((await status()).score > 0);
    await key.press("p");
    await click("#quit");
    await click("#clash");
    await click("#start");
    await frame();
    assert.equal(await p.locator("#skills").isVisible(), false);
    console.log(
      "SCOUT",
      device,
      width,
      height,
      "Seven replays, pause and restart, Vault, cancel, pause, Crosscut, Cyclone, Clash isolation passed",
    );
  } finally {
    await done();
  }
}
// Play the default camera from a fresh profile. The two starter actions
// must work without touching the stick, a special or the guide.
async function firstCut(browser, mode) {
  const { page, click, frame, done, status, waitOpening } = await play(browser, {
    width: 1120,
    height: 686,
  });
  const key = page.keyboard;
  try {
    if (mode === "hunt") await click("#hunt");
    assert.match(await page.textContent("#description"), /hold Space \+ Shift/i);
    await click("#start");
    await frame(52);
    assert.equal((await status()).cue, "Hold Space to grapple");
    await key.down("Space");
    await frame(3);
    assert.match((await status()).cue, /Hold Shift for auto cut/i);
    assert.equal(await waitOpening(1000 / 60), true, mode + " showed a competing dodge");
    assert.match((await status()).cue, /Click.*Strike/);
    await frame(18); // 300 ms to react to the blue cue.
    await page.mouse.click(560, 343);
    await frame(12);
    assert.equal((await status()).score, 0, "a wire attack scores on contact");
    // Hunt takes the high turnover. The shorter street crossing
    // should still arrive on its original contact beat.
    await frame(mode === "hunt" ? 84 : 28);
    const end = await status();
    assert.ok(end.score > 0 && end.health === "100");
    if (mode === "swarm") {
      await frame(46);
      assert.ok((await status()).on);
      assert.match((await status()).cue, /Release Space/);
    }
    await key.up("Space");
    if (mode === "swarm") {
      await frame(5);
      // Aim at the next threat using only the visible chevron. Turning
      // the camera must never fire the line or override a gold shot.
      const turns = await page.evaluate(() => {
        const marker = document.getElementById("trailMarker");
        const ring = document.getElementById("reticle");
        for (let i = 0; i < 24; i++) {
          if (ring.dataset.hook === "titan") return marker.hidden ? i : -1;
          if (marker.hidden || !marker.classList.contains("finding")) return -2;
          const r = marker.getBoundingClientRect();
          const dx = r.left + r.width / 2 - innerWidth / 2;
          const dy = r.top + r.height / 2 - innerHeight / 2;
          const scale = 50 / Math.hypot(dx, dy);
          window.dispatchEvent(
            new MouseEvent("mousemove", {
              movementX: Math.round(dx * scale),
              movementY: Math.round(dy * scale),
            }),
          );
          window.advance(4);
        }
        return -3;
      });
      assert.ok(turns > 0, "Could not reacquire the second Titan by following the chevron: " + turns);
      assert.equal(await page.getAttribute("#lock", "data-line"), "open");
      assert.equal((await status()).gas, end.gas);
      await key.down("Space");
      await frame(7);
      assert.equal(await page.getAttribute("#lock", "data-line"), "titan");
      await key.up("Space");
    }
    console.log("FIRST CUT", mode, "Space and left click", end.score, "points");
  } finally {
    await done();
  }
}

(async () => {
  const b = await launch();
  try {
    await firstCut(b, "swarm");
    await firstCut(b, "hunt");
    await check(b, 1280, 720, "keys");
    await check(b, 320, 568, "touch");
    await check(b, 844, 390, "touch");
    await check(b, 1030, 600, "pad");
  } finally {
    await b.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
