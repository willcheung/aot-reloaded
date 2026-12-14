const assert = require("node:assert/strict");
const { launch, play } = require("../helpers/chrome.cjs");

async function hunt(browser) {
  const {
    page: p,
    status,
    ready,
    frame,
    click,
    shot,
    done,
  } = await play(browser, { width: 1280, height: 720 });
  const k = p.keyboard;
  await click("#settings");
  assert.match(await p.textContent("#hookAssist"), /Assist/);
  await click("#hookAssist");
  await click("#resume");
  await p.reload();
  await ready();
  await click("#settings");
  assert.match(await p.textContent("#hookAssist"), /Manual/);
  await click("#hookAssist");
  await click("#resume");
  await click("#trial");
  await frame(2);
  await click("#hunt");
  await click("#elderwood");
  await click("#faces button:nth-child(7)");
  await click("#dayTime");
  await frame(2);
  await click("#start");
  await k.down("Space");
  await frame();
  const start = await status();
  assert.match(start.objective, /Elderwood/);
  assert.equal(start.lock, "Free look");
  assert.ok(await p.isVisible("#timer"));
  let evaded = false,
    strikes = 0;
  // Respond only to the same warnings the player sees.
  for (let i = 0; i < 1800; i++) {
    const cue = await p.evaluate(() => {
      for (let n = 0; n < 5; n++) {
        if (document.body.dataset.screen !== "play") return "result";
        if (document.querySelector("#cue.on:not([hidden])")) return "strike";
        if (document.querySelector("#danger.urgent:not([hidden]), #danger.gold:not([hidden])")) return "dash";
        window.advance(1, 60);
      }
      return "";
    });
    if (cue === "result") break;
    if (cue === "dash") {
      if (!evaded) await shot("forest-evade");
      await k.press("Shift");
      evaded = true;
    }
    if (cue === "strike") {
      if (!strikes) await shot("forest-strike");
      await k.press("j");
      strikes++;
    }
    if (cue) await frame(1, 60);
  }
  await k.up("Space");
  const result = await status();
  assert.ok(
    evaded && strikes === 36,
    "night warnings and nape openings " + strikes + " " + JSON.stringify(result),
  );
  assert.equal(result.heading, "Victory", JSON.stringify(result));
  assert.match(result.result, /7 \/ 7 Titans defeated/);
  assert.equal(result.health, "100");
  await click("#quit");
  await click("#ward");
  await click("#dayTime");
  await click("#start");
  await frame(2);
  assert.match((await status()).objective, /Hunt/);
  assert.ok(await p.isHidden("#timer"));
  await k.press("f");
  await k.down("q");
  await frame(4, 40);
  assert.equal((await status()).lock, "Roof line");
  await k.up("q");
  await done();
  console.log(
    "ELDERWOOD · preference reload, course to Hunt, full Nightfall victory, back to ward",
    strikes,
    "strikes",
  );
}
async function compact(browser, width, height) {
  const { page: p, box, click, frame, shot, done } = await play(browser, { width, height, touch: true });
  await click("#hunt");
  await click("#elderwood");
  await click("#faces button:nth-child(7)");
  await frame(4);
  await shot("forest-menu-" + width);
  for (const id of ["#ward", "#elderwood", "#faces button:nth-child(7)", "#start", "#learn"]) await box(id);
  await click("#settings");
  await frame(2);
  assert.ok(
    await p.locator(".window").evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
    "settings accessible at " + width,
  );
  await box("#hookAssist");
  await click("#resume");
  await click("#dayTime");
  await click("#start");
  await frame(2);
  await shot("forest-hud-" + width);
  for (const id of ["#timer", "#objective", "#tHook", "#tJump", "#tDive", "#tStrike"]) await box(id);
  await done();
  console.log("ELDERWOOD · title, timer, settings and touch controls", width, height);
}
(async () => {
  const b = await launch();
  try {
    await hunt(b);
    for (const [w, h] of [
      [320, 568],
      [390, 844],
      [568, 320],
      [844, 390],
    ])
      await compact(b, w, h);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
