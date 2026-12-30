const { launch, play, pressMouse, fingersFor } = require("../helpers/chrome.cjs");
const assert = require("node:assert/strict");

// Follow the same reticle, warning, and body-part selector used in Arcade.
// No in-game test hooks, skipped waves or prefilled saves.
async function journey(browser) {
  const { page, click, frame, ready, keys, waitOpening, done, shot, errors } = await play(browser, {
    landing: true,
    width: 1280,
    height: 720,
  });
  const key = page.keyboard;
  const label = (id) => page.textContent("#" + id);
  const screen = () => page.getAttribute("body", "data-screen");
  const picture = async (name) => {
    if (!process.env.CAMPAIGN_STILLS) return;
    await page.evaluate(() =>
      Promise.allSettled(
        document
          .getAnimations()
          .filter((a) => a.effect.getComputedTiming().iterations !== Infinity)
          .map((a) => a.finished),
      ),
    );
    await shot("story-" + name);
  };
  assert.deepEqual(
    await page.evaluate(() => {
      const ids = Array.from(document.querySelectorAll("[id]"), (e) => e.id);
      return ids.filter((id, i) => ids.indexOf(id) !== i);
    }),
    [],
    "roster and combat controls need distinct ids",
  );
  assert.ok(await page.isVisible("#campaign"));
  assert.equal(await label("campaignLabel"), "Start campaign");
  assert.ok(await page.isHidden("#choose"));
  await picture("title");
  await click("#squadLink");
  await key.press("Tab");
  assert.equal(await label("pilotName"), "Armin Arlert");
  await key.press("Enter");
  assert.equal(await screen(), "squad", "a locked preview must not equip the previous Scout");
  await click("#candidates button:last-child");
  assert.equal(await label("pilotName"), "Levi Ackerman");
  assert.ok(await page.isDisabled("#equip"));
  await click("#backSquad");
  await click("#arcadeLink");
  await click("#clash");
  await click("#faces button:nth-child(3)");
  assert.ok(await page.isDisabled("#start"));
  await key.press("c");
  assert.equal(await screen(), "campaign");
  assert.equal(await page.locator("#chapters button:disabled").count(), 2);
  await key.press("Enter");
  assert.equal(await screen(), "play");
  await key.down("Space");
  await frame(16, 60);
  await key.up("Space");
  await key.press("Escape");
  assert.equal(await label("quit"), "Mission select");
  await click("#pauseLog");
  assert.match(await label("transcript"), /Levi.*breakfast/);
  assert.ok(await page.isVisible("#logNote"));
  assert.ok(await page.isHidden("#transcript button"));
  await key.press("Escape");
  assert.ok(await page.isHidden("#dialogue"));
  assert.equal(await screen(), "panel");
  await click("#quit");
  assert.match(await label("chapters"), /In progress/);
  assert.equal(await screen(), "campaign");
  assert.equal(await page.locator("#chapters button:disabled").count(), 2);
  await key.press("Escape");
  assert.equal(await screen(), "menu");
  assert.equal(await page.getAttribute("#clash", "aria-pressed"), "true");
  assert.ok(await page.isDisabled("#start"));
  await key.press("c");
  await key.press("Enter");
  await key.down("Space");
  await key.down("w");
  await frame(94, 80);
  assert.match(await label("objective"), /Return/);
  await picture("flare");
  for (let i = 0; i < 250 && (await screen()) === "play"; i++) {
    if (await page.isVisible("#cue.gold")) await pressMouse(page);
    await frame(1, 80);
  }
  await key.up("Space");
  await key.up("w");
  assert.equal(await label("missionTitle"), "The gate is gone");
  assert.match(await label("reward"), /warning reached Hange/);
  await picture("wall");
  assert.match(await label("recruit"), /Armin unlocked/);
  assert.match(await label("chapters"), /Completed · Replay.*Up next/);
  await click("#reportLog");
  assert.match(await label("transcript"), /Armin.*East gate.*Levi.*hold the pass/);
  await picture("log");
  await click("#closeLog");
  assert.match(await label("raceTimes"), /Ring 6.*Mikasa.*Levi/);
  assert.match(await label("retryStory"), /20/);
  assert.match(await label("deployStory"), /Next.*Bell/);
  const save = () => page.evaluate(() => localStorage.getItem("bellfall.2.vesper.1"));
  const before = await save();
  await click("#rematchStory");
  await key.press("p");
  await click("#restart");
  assert.equal(await page.locator("#gates i").count(), 6);
  await key.down("Space");
  await frame(145, 75);
  await key.up("Space");
  assert.equal(await label("missionTitle"), "Race to the flare");
  assert.match(await label("order"), /Levi beat you/);
  assert.match(await label("raceTimes"), /Best/);
  assert.match(await label("reward"), /ring 2/);
  assert.ok(await page.isHidden("#recruit"));
  await click("#rematchStory");
  await key.down("Space");
  for (let n = 0; n < 155 && (await screen()) === "play"; n++) {
    if (await page.isVisible("#cue.gold")) await pressMouse(page);
    await frame(1, 65);
  }
  await key.up("Space");
  assert.match(await label("order"), /You beat Levi by/);
  assert.match(await label("saveStatus"), /personal best/);
  assert.doesNotMatch(await label("transcript"), /East gate/);
  assert.match(await label("chapters"), /Completed · Replay.*Up next/);
  assert.equal(await save(), before);
  const best = await page.evaluate(() => JSON.parse(localStorage.getItem("bellfall.2.flare.Mikasa")));
  assert.ok(best > 0);
  await picture("rematch");
  await click("#backTitleStory");
  assert.equal(await label("campaignLabel"), "Continue campaign");
  await click("#arcadeLink");
  assert.ok(await page.isDisabled("#start"));
  assert.equal(await page.getAttribute("#clash", "aria-pressed"), "true");
  await click("#trial");
  assert.equal(await label("recordTime"), "—");
  await page.reload();
  await ready();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("bellfall.2.flare.Mikasa"))), best);
  await click("#campaign");
  assert.equal(await label("missionTitle"), "The Bell");
  await picture("bell");
  await click("#deployStory");
  await frame(2, 50);
  assert.ok(await page.isVisible("#barrier"));
  await picture("wave");
  await key.press("p");
  await click("#instructions");
  assert.match(await label("bindings"), /War Hammer/);
  await click("#resume");
  await click("#restart");
  assert.ok(await page.isVisible("#barrier"));
  async function defend() {
    for (let wave = 1; wave <= 3; wave++) {
      assert.match(await label("missionGoal"), /75\+/);
      if (wave > 1) await picture("wave" + wave);
      await key.down("Space");
      if (wave === 3) {
        await frame(3, 50);
        await key.press("v");
        await frame(16, 50);
        assert.equal(await page.locator("body.shifting").count(), 1, await label("chargeLabel"));
        await key.up("Space");
        await frame(44, 50);
        await key.down("Space");
      }
      for (let n = 0; n < 72; n++) {
        const cue = await waitOpening(50, keys);
        if (process.env.VERBOSE)
          console.log(
            wave,
            n,
            cue,
            await label("targetName"),
            await label("objective"),
            await label("gas"),
            await label("integrity"),
          );
        if (cue === "dodge") {
          await key.press("Shift");
          await frame(1, 50);
          continue;
        }
        if (cue !== true) break;
        await frame(3, 50);
        await pressMouse(page, { power: wave === 3 });
        await frame(13, 50);
      }
      await key.up("Space");
      await frame(3, 50);
      await picture("clear" + wave);
      if (wave < 3) {
        assert.equal(await label("heading"), "Wave " + wave + " clear");
        assert.match(await label("convoy"), /crossed/);
        await click("#pauseLog");
        assert.match(await label("transcript"), /across/);
        await click("#closeLog");
        await click("#supply0");
        await frame(1, 50);
      }
    }
    assert.equal(await screen(), "campaign");
    assert.equal(await label("missionTitle"), "The crossing holds");
  }
  await defend();
  const crossing = await label("order");
  assert.match(crossing, /280 \/ 300/);
  await click("#deployStory");
  assert.equal(await label("missionTitle"), "The Last Flare");
  assert.match(await label("reward"), /block the next hit/);
  await picture("rescue");
  await click("#deployStory");
  await frame(13, 50);
  assert.match(await label("objective"), /01.*03/);
  await picture("signal");
  await page.mouse.wheel(0, 110);
  await page.waitForFunction(
    () => {
      window.advance();
      return document.querySelector("#partLabel").textContent.includes("leg");
    },
    null,
    { polling: 25, timeout: 3000 },
  );
  await key.down("Space");
  for (let n = 0; n < 108; n++) {
    const cue = await waitOpening(60, keys);
    if (cue === "dodge") await key.press("Shift");
    else if (cue === true) await pressMouse(page, { power: (await label("partLabel")) === "Nape" });
    else break;
    await frame(1, 60);
  }
  await key.up("Space");
  await picture("ending");
  assert.equal(await screen(), "campaign");
  assert.equal(await label("missionTitle"), "Breakfast on the wall");
  assert.match(await label("order"), /All four Scouts home/);
  assert.match(await label("recruit"), /Levi unlocked/);
  assert.equal(await page.locator("#chapters .done").count(), 3);
  await click("#reportLog");
  assert.match(await label("transcript"), /Levi.*take the next hit/);
  await click("#closeLog");
  await click("#recruit");
  assert.equal(await label("pilotName"), "Levi Ackerman");
  await click("#equip");
  await click("#deployStory");
  assert.ok(await page.isVisible("#choose"));
  assert.match(await label("arcadeScout"), /Levi/);
  await click("#backTitle");
  await page.reload();
  await ready();
  assert.equal(await label("campaignLabel"), "Replay missions");
  assert.match(await label("campaignNext"), /3 \/ 3 complete/);
  await click("#campaign");
  assert.match(await label("saveStatus"), /Levi is on support/);
  await click("#chapters button:first-child");
  assert.match(await label("deployStory"), /Replay/);
  await click("#deployStory");
  await key.down("Space");
  await frame(445, 80);
  await key.up("Space");
  assert.equal(await page.locator("#chapters .done").count(), 3);
  await click("#backTitleStory");
  await click("#arcadeLink");
  await click("#hunt");
  await click("#elderwood");
  await click("#start");
  assert.match(await label("objective"), /01.*05/);
  assert.ok(await page.isHidden("#missionGoal"));
  assert.ok(await page.isHidden("#radio"));
  assert.ok(await page.locator("#crosscut.signature").count());
  assert.equal(await label("score"), "00000");
  // A lethal hit switches the cloak from the wind pose to the falling
  // body. Exercise the actual render and the transition back to play.
  await key.down("w");
  await frame(420, 66);
  await key.up("w");
  assert.equal(await label("heading"), "Defeat");
  await click("#resume");
  await frame(2);
  assert.equal(await label("hp"), "100");
  assert.ok(await page.locator("#crosscut.signature").count());
  await done();
  console.log("Campaign · flight, brace, reload, three convoys, rescue, every unlock, replay, Arcade");
}

async function pocket(browser) {
  const { page, click, ctx, frame, box, waitOpening, done, shot } = await play(browser, {
    landing: true,
    width: 390,
    height: 844,
    touch: true,
    reduce: true,
  });
  const { touch, release, look, move } = await fingersFor(ctx, page, box);
  const label = (id) => page.textContent("#" + id);
  const screen = () => page.getAttribute("body", "data-screen");
  await click("#campaign");
  assert.match(await label("order"), /Hook/);
  await click("#deployStory");
  await page.setViewportSize({ width: 568, height: 320 });
  await frame(2);
  const banner = await page.locator("#radio").boundingBox();
  const objective = await page.locator("#objective").boundingBox();
  assert.ok(banner.x > objective.x + objective.width, "caption should clear the flight objective");
  await page.setViewportSize({ width: 390, height: 844 });
  await frame(2);
  await touch(0, "#tHook");
  await frame(445, 80);
  await release(0);
  assert.equal(await label("missionTitle"), "The gate is gone");
  assert.match(await label("reward"), /three times/);
  await click("#deployStory");
  await click("#deployStory");
  assert.ok(await page.isHidden("#barrier"));
  await frame(620, 80);
  assert.equal(await label("missionTitle"), "The bell fell");
  assert.match(await label("deployStory"), /Retry mission/);
  assert.equal(await page.locator("#chapters .done").count(), 1);
  // A returning player with a pre-update record keeps access after migration.
  await page.evaluate(() =>
    localStorage.setItem("bellfall.2.vesper.1", JSON.stringify({ flight: 2400, saved: 250, seen: ["Both"] })),
  );
  await page.reload();
  await page.waitForSelector("body[data-ready]", { state: "attached" });
  await click("#campaign");
  assert.equal(await page.locator("#chapters .done").count(), 3);
  assert.match(await label("reward"), /Tap the Titan name.*first Titan/);
  await click("#deployStory");
  await frame(4, 50);
  await click("#targetName");
  await frame(2);
  assert.match(await label("partLabel"), /leg/);
  const controls = {
    look,
    move,
    hook: (on) => (on ? touch(0, "#tHook") : release(0)),
    dive: (on) => (on ? touch(2, "#tDive") : release(2)),
  };
  await controls.hook(true);
  for (let i = 0; i < 80; i++) {
    const cue = await waitOpening(50, controls);
    if (cue !== "dodge" && cue !== true) break;
    await touch(1, cue === "dodge" ? "#tDash" : "#tStrike");
    await frame(1, 50);
    await release(1);
    if (process.env.VERBOSE)
      console.log(
        i,
        await label("partLabel"),
        await label("objective"),
        await label("missionGoal"),
        await label("score"),
      );
  }
  assert.equal(await screen(), "campaign");
  assert.equal(await label("missionTitle"), "Breakfast on the wall");
  if (process.env.CAMPAIGN_STILLS) await shot("story-mobile");
  await click("#backTitleStory");
  assert.equal(await screen(), "menu");
  await done();
  console.log("Touch · flight, failed defense, migration, rescue and return");
}

async function controller(browser) {
  const { page, done } = await play(browser, { width: 950, height: 600, landing: true });
  const screen = () => page.getAttribute("body", "data-screen");
  const label = (id) => page.textContent("#" + id);
  await page.evaluate(() => {
    const pad = {
      mapping: "standard",
      connected: true,
      index: 0,
      buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
      axes: [0, 0, 0, 0],
    };
    Object.defineProperty(navigator, "getGamepads", { value: () => [pad] });
  });
  const press = (n, duration = 1) =>
    page.evaluate(
      ([n, count]) => {
        const button = navigator.getGamepads()[0].buttons[n];
        button.pressed = true;
        window.advance(count, 75);
        button.pressed = false;
        window.advance();
      },
      [n, duration],
    );
  await press(0);
  assert.equal(await screen(), "campaign");
  assert.match(await label("order"), /RT/);
  await press(0);
  assert.equal(await screen(), "play");
  await press(9);
  assert.equal(await screen(), "panel");
  await press(1);
  await press(7, 455);
  assert.equal(await label("missionTitle"), "The gate is gone");
  await press(0);
  assert.equal(await label("missionTitle"), "The Bell");
  await press(13);
  assert.ok(await page.locator("#chapters button:focus").count());
  await press(14);
  await press(0);
  assert.equal(await label("missionTitle"), "The First Breach");
  await press(1);
  assert.equal(await screen(), "menu");
  await press(8);
  assert.equal(await label("missionTitle"), "The Bell");
  await press(9);
  assert.equal(await screen(), "play");
  assert.match(await label("missionGoal"), /Market/);
  await done();
  console.log("Gamepad · View, confirm, pause, flight, chapters, resume, Start");
}

(async () => {
  const b = await launch();
  try {
    await controller(b);
    await pocket(b);
    await journey(b);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e.stack.slice(0, 800));
  process.exitCode = 1;
});
