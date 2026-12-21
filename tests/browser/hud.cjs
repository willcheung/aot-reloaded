const { launch, play, fingersFor } = require("../helpers/chrome.cjs");
const assert = require("node:assert/strict");

// Check live warnings, gas, the map and rating cues, not just the static title.
// Bounding boxes include the transparent padding around each touch target.
function sample({ guard = false, frames = 95 } = {}) {
  const problems = new Set();
  let sawCue = false,
    sawShield = false,
    sawWarning = false;
  for (let frame = 0; frame < frames; frame++) {
    const boxes = [
      ...document.querySelectorAll(
        "#timer,#danger,#toast,#cue,#vitals,#skills,#touch button,#pad,#defense,#radar,#targetName,#targetDistance,#segments,#progress,.rightTop",
      ),
    ]
      .map((el) => ({ name: el.id || "score", rect: el.getBoundingClientRect() }))
      .filter((x) => x.rect.width && x.rect.height);
    sawCue ||= boxes.some((x) => x.name === "cue");
    sawWarning ||= boxes.some((x) => x.name === "danger");
    // Assisted aim switches to the blocking arm as the guard closes.
    if (
      document.querySelector("#track.limb:not([hidden])") &&
      /arm/.test(document.querySelector("#partLabel").textContent)
    )
      sawShield = true;
    const track = document.querySelector("#track.covered:not([hidden])");
    if (track) {
      sawShield = true;
      const nape = track.getBoundingClientRect().x;
      for (const badge of track.querySelectorAll(".point,#meters")) {
        const rect = badge.getBoundingClientRect();
        if (rect.left < 0 || rect.right > innerWidth) problems.add("shield clipped");
        if (rect.left < nape + 10 && rect.right > nape - 10) problems.add("shield hides hand");
      }
    }
    for (const [i, { name, rect: a }] of boxes.entries()) {
      for (const { name: other, rect: b } of boxes.slice(i + 1)) {
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > 1 && h > 1) problems.add(name + " overlaps " + other);
      }
    }
    window.advance(1, guard ? 24 : 60);
  }
  return { problems: [...problems], sawCue, sawWarning, sawShield };
}
async function check(browser, width, height) {
  const {
    page: p,
    ctx,
    click,
    box,
    frame,
    done,
    waitOpening,
  } = await play(browser, { width, height, touch: true });
  const { touch, release, move } = await fingersFor(ctx, p, box);
  for (const id of ["#settings", "#learn"]) {
    await click(id);
    const extra = await p.locator(".window").evaluate((el) => el.scrollHeight - el.clientHeight);
    assert.ok(extra <= 1, id + " at " + width + "×" + height + " scrolls " + extra + "px");
    await box("#resume");
    await click("#resume");
  }
  for (const mode of ["hunt", "swarm", "trial"]) {
    await click("#" + mode);
    if (mode === "hunt") await click("#dayTime");
    await click("#start");
    await frame();
    await touch(11, "#tHook");
    const result = await p.evaluate(sample);
    await release(11);
    assert.deepEqual(
      result.problems,
      [],
      width + "×" + height + " " + mode + " " + result.problems.join(", "),
    );
    assert.ok(result.sawCue && (mode !== "hunt" || result.sawWarning));
    await click("#pauseGame");
    await click("#quit");
  }
  await click("#hunt");
  await click("#faces button:nth-child(2)");
  await click("#start");
  await frame();
  if (height > width) {
    const opening = await p.locator("#cue").evaluate((cue) => {
      const k = cue.querySelector("kbd").getBoundingClientRect();
      const name = cue.querySelector("strong").getBoundingClientRect();
      return [cue.textContent, name.height <= k.height && name.left > k.right];
    });
    assert.deepEqual(opening, ["Strike Air cut", true], width + "px opening must fit on one line");
  }
  await touch(11, "#tHook");
  const controls = { hook: (on) => (on ? touch(11, "#tHook") : release(11)), move };
  let strike = await waitOpening(30, controls);
  for (let attempt = 0; strike === "dodge" && attempt < 16; attempt++) {
    await touch(12, "#tDash");
    await frame(1, 30);
    await release(12);
    strike = await waitOpening(30, controls);
  }
  assert.equal(strike, true);
  await frame(4);
  await touch(12, "#tStrike");
  await frame();
  await release(12);
  const guard = await p.evaluate(sample, { guard: true });
  await release(11);
  assert.ok(
    guard.sawShield && guard.sawWarning,
    width + "×" + height + " missed guard " + JSON.stringify(guard),
  );
  assert.deepEqual(guard.problems, [], width + "×" + height + " " + guard.problems.join(", "));
  await click("#pauseGame");
  await click("#quit");
  // The Titan's name remains tappable beside a live timer.
  for (const portrait of [4, 7]) {
    await click("#faces button:nth-child(" + portrait + ")");
    await click("#start");
    await frame();
    for (let zone = 0; zone < 6; zone++) {
      if (zone) {
        await touch(12, "#targetName");
        await frame();
        await release(12);
      }
      const result = await p.evaluate(sample, { frames: 1 });
      assert.deepEqual(
        result.problems,
        [],
        width + "×" + height + " part " + zone + " " + result.problems.join(", "),
      );
    }
    await click("#pauseGame");
    await click("#quit");
  }
  await done();
  console.log("HUD ·", width, height, "settings, guide, touch controls, cues, warnings and vitals clear");
}
(async () => {
  const browser = await launch();
  try {
    for (const [width, height] of [
      [320, 568],
      [375, 667],
      [390, 844],
      [430, 932],
      [500, 730],
      [768, 1024],
      [568, 320],
      [844, 390],
    ]) {
      await check(browser, width, height);
    }
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
