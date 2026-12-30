const assert = require("node:assert/strict");
const { fingersFor } = require("./chrome.cjs");

const names = ["Armin", "Levi", "Hange", "Mikasa"];
const ids = ["vault", "crosscut", "cyclone", "strike"];
const labels = ["Vault", "Crosscut", "Cyclone", "Quick Strike"];

// Only this isolated browser profile has all missions complete.
async function unlock(page, ready) {
  await page.evaluate(() => {
    localStorage.setItem("bellfall.2.vesper.1", JSON.stringify({ flight: 2400, saved: 300, complete: true }));
  });
  await page.reload();
  await ready();
}

async function checkPowers(game, device, checkControls = async () => {}) {
  const { page, ctx, frame, box, click, status } = game;
  const pad = device === "pad";
  const touch = device === "touch";
  const finger = touch ? await fingersFor(ctx, page, box) : null;
  const key = page.keyboard;
  const state = (index) => page.getAttribute("#" + ids[index], "data-state");
  const press = async (index) => {
    if (pad) {
      await page.evaluate((n) => {
        window.padButtons[n].pressed = true;
        window.advance();
        window.padButtons[n].pressed = false;
        window.advance();
      }, [6, 10, 13, 3][index]);
    } else if (touch) {
      await finger.touch(4, "#" + ids[index]);
      await frame();
      await finger.release(4);
      await frame();
    } else {
      await key.press(String(index + 1));
      await frame();
    }
  };
  const waitFor = async (index, wanted) => {
    const seen = await page.evaluate(
      ({ id, wanted }) => {
        const button = document.getElementById(id);
        for (let n = 0; n < 90 && button.dataset.state !== wanted; n++) window.advance(1, 60);
        return button.dataset.state;
      },
      { id: ids[index], wanted },
    );
    assert.equal(seen, wanted, names[index] + " " + wanted + " on " + device + ", saw " + seen);
  };
  for (const i of [3, 0, 1, 2]) {
    await click(i === 2 ? "#swarm" : "#hunt");
    if (i !== 2) await click("#faces button:nth-child(2)");
    await click("#arcadeScout");
    const roster = await page.locator("#candidates button span").allTextContents();
    assert.deepEqual(roster, ["Mikasa", "Armin", "Hange", "Levi"]);
    await click("#candidates button:nth-child(" + (roster.indexOf(names[i]) + 1) + ")");
    assert.ok((await page.textContent("#pilotName")).includes(names[i]));
    if (i === 3) assert.match(await page.textContent("#scoutTechnique strong"), /Quick Strike.*(4|Tap|Y)/i);
    await click("#equip");
    assert.ok((await page.textContent("#arcadeScout")).includes(names[i]));
    await click("#learn");
    const guide = await page.locator("#bindings").innerText();
    for (const [j, label] of labels.entries())
      assert.equal(guide.toLowerCase().includes(label.toLowerCase()), i === j, guide);
    if (!touch) assert.match(guide, /left hook \/ right hook/i);
    assert.ok(await page.locator(".window").evaluate((el) => el.scrollHeight <= el.clientHeight + 1));
    await click("#resume");
    await click("#start");
    await frame();
    assert.equal((await status()).screen, "play");
    assert.equal(await page.locator("#skills button:disabled").count(), 3);
    for (const [j, id] of ids.entries()) {
      const button = page.locator("#" + id);
      await box("#" + id);
      assert.equal(await state(j), i === j ? "ready" : "locked");
      assert.equal(await button.isDisabled(), i !== j);
      assert.equal(await button.getAttribute("aria-keyshortcuts"), i === j ? String(i + 1) : null);
      if (i !== j) {
        assert.ok((await button.getAttribute("aria-label")).includes(names[j]));
        const neutral = await button.evaluate((el) => {
          const rgb = getComputedStyle(el.querySelector("svg")).color.match(/\d+/g).map(Number);
          return Math.max(...rgb) - Math.min(...rgb) <= 16;
        });
        assert.ok(neutral, id + " should be grey");
        await press(j);
        assert.equal(await state(j), "locked");
      }
    }
    assert.equal((await status()).gas, "100");
    await press(i);
    assert.equal(await state(i), "queued");
    if (pad) assert.deepEqual(await page.locator("#skills kbd").allTextContents(), ["LT", "L3", "↓", "Y"]);
    await press((i + 1) % 4);
    assert.equal(await state(i), "queued");
    await checkControls();
    await press(i);
    assert.equal(await state(i), "ready");
    if (i === 2 && touch) await finger.touch(1, "#tHook");
    if (device === "keys") {
      await key.press(String(i + 1));
      // A locked edge arriving last in the same frame must leave the valid one intact.
      await key.press(String(((i + 1) % 4) + 1));
      await frame();
    } else await press(i);
    await waitFor(i, "active");
    if (i === 0) {
      await key.press("p");
      const gas = (await status()).gas;
      await frame(4, 50);
      assert.equal((await status()).gas, gas);
      await click("#resume");
    }
    if (i === 2 && touch) await finger.release(1);
    await waitFor(i, "cooling");
    if (i === 0) {
      assert.match((await status()).cue, /Strike/i);
      assert.ok((await status()).on);
      await checkControls(false);
      if (touch) await click("#tStrike");
      else await page.mouse.click(200, 180);
      await frame(10, 60);
    }
    assert.ok((await status()).score > 0, names[i] + " missed");
    if (i === 1) {
      assert.equal(await page.locator("#segments .live").count(), 1);
      assert.equal(await page.locator("#segments > *").count(), 4);
      assert.ok((await status()).score >= 500);
    }
    if (i === 3) assert.match(await page.textContent("#toast"), /100 Quick Strike/i);
    await key.press("p");
    await click("#quit");
    console.log("SCOUT", device, names[i], labels[i], "passed");
  }
}

module.exports = { checkPowers, unlock };
