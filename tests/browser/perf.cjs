const { launch, play } = require("../helpers/chrome.cjs");
const assert = require("node:assert/strict");
// Match actual requestAnimationFrame timestamps while the real simulation,
// graphics and music run. Never advance the browser's clock for this test.
async function sample(p) {
  return p.evaluate(async () => {
    const spans = [];
    let last = performance.now(),
      start = last;
    await new Promise((resolve) => {
      function next(t) {
        if (t - start > 3550) {
          resolve();
          return;
        }
        if (t - start > 410) spans.push(t - last);
        last = t;
        requestAnimationFrame(next);
      }
      requestAnimationFrame(next);
    });
    const sorted = spans.sort((a, b) => a - b);
    const rate = (x) => +(1000 / sorted[Math.floor(x * sorted.length)]).toFixed(1);
    return {
      frames: spans.length,
      averageHz: +((1000 * spans.length) / spans.reduce((a, b) => a + b, 0)).toFixed(2),
      over25: spans.filter((d) => d > 25).length,
      medianHz: rate(0.5),
      fifthPercentileHz: rate(0.95),
      longestFrameMs: +sorted[sorted.length - 1].toFixed(1),
      heapMiB: Math.round(performance.memory?.usedJSHeapSize / 1048576),
    };
  });
}
async function profile(b, width, height, low) {
  const {
    page: p,
    click,
    status,
    done,
  } = await play(b, {
    edition: process.env.EDITION || "current",
    width,
    height,
    low,
    deterministic: false,
    mute: false,
  });
  const key = p.keyboard;
  const report = async (wave) => {
    const result = await sample(p);
    console.log(JSON.stringify({ width, height, quality: low ? "low" : "high", wave, ...result }));
    const gallery = ["group", "rooftops", "knockdown", "cyclone"].includes(wave);
    assert.equal((await status()).screen, gallery ? "gallery" : "play");
    assert.ok(result.frames > 0);
  };
  await click("#faces button:nth-child(6)");
  await click("#start");
  const track = async () => {
    await p.waitForFunction(() => document.body.dataset.screen === "play");
    if ((await status()).lock === "Free look") await key.press("f");
    await key.down("Space");
  };
  await track();
  await report(1);
  for (const wave of [1, 2]) {
    // Use a fresh grapple between targets. A held line can release
    // after a cut, miss or dodge without automatically firing again.
    let held = true,
      moving = false;
    for (let i = 0; i < 120; i++) {
      const input = await p.waitForFunction(
        ({ held, moving }) => {
          if (document.body.dataset.screen !== "play") return "done";
          if (document.querySelector("#cue.on:not([hidden])")) return "strike";
          if (document.querySelector("#danger.urgent:not([hidden]), #danger.gold:not([hidden])"))
            return "evade";
          const line = document.querySelector("#lock").dataset.line;
          if (held && line === "release") return "release";
          if (!held && line === "open") {
            if (document.querySelector("#reticle").dataset.hook === "titan") return "shoot";
            if (!moving) return "move";
          }
        },
        { held, moving },
        { timeout: 12500 },
      );
      const cmd = await input.jsonValue();
      await input.dispose();
      if (moving) {
        await key.up("w");
        moving = false;
      }
      if (cmd === "done") break;
      if (cmd === "strike" || cmd === "evade") {
        await key.press(cmd === "strike" ? "j" : "Shift");
        await p.waitForTimeout(250);
      } else if (cmd === "move") {
        await key.down("w");
        moving = true;
      } else if (cmd === "release") {
        await key.up("Space");
        held = false;
      } else {
        await key.down("Space");
        held = true;
      }
    }
    await key.up("Space");
    assert.equal((await status()).heading, "Wave " + wave + " clear");
    await click("#supply" + (wave - 1));
    await track();
  }
  assert.match((await status()).objective, /10 left/);
  await report(3);
  await key.up("Space");
  await key.press("p");
  await click("#quit");
  await click("#inspect");
  await click("#studySwarm");
  await click("#groupRun");
  await report("group");
  await click("#studyBosses");
  await click("#fallPose");
  await report("rooftops");
  await click("#studyScout");
  await click("#fallPose");
  await report("knockdown");
  await click("#perform");
  await report("cyclone");
  await click("#galleryBack");
  await click("#trial");
  await click("#start");
  await key.down("Space");
  await key.down("w");
  await report("elderwood");
  await key.up("w");
  await key.up("Space");
  await key.press("p");
  await click("#quit");
  await click("#hunt");
  await click("#elderwood");
  await click("#dayTime");
  await click("#faces button:nth-child(7)");
  await click("#start");
  await key.down("Space");
  await report("glade");
  await key.up("Space");
  await done();
}
async function profileOpenings(browser, edition) {
  const { page, click, status, done } = await play(browser, {
    edition,
    width: 1920,
    height: 1080,
    low: false,
    deterministic: false,
    mute: false,
  });
  try {
    // Capture the full crowd, then the first playable stride with the scout
    // staying on the roof. Use the same order and no debug camera.
    await click("#swarm");
    for (const index of [1, 2, 3, 4, 5]) {
      await click("#faces button:nth-child(" + index + ")");
      const selection = await page.textContent("#selection");
      const result = await sample(page);
      assert.equal((await status()).screen, "menu");
      assert.ok(result.frames > 0);
      console.log(JSON.stringify({ edition, selection, ...result }));
    }
    await click("#hunt");
    await click("#faces button:first-child");
    await click("#start");
    const result = await sample(page);
    assert.equal((await status()).screen, "play");
    assert.ok(result.frames > 0);
    console.log(JSON.stringify({ edition, selection: "Attack approach", ...result }));
  } finally {
    await done();
  }
}
async function profileWar(browser) {
  const { page, click, status, done } = await play(browser, {
    width: 1920,
    height: 1080,
    low: false,
    deterministic: false,
    mute: false,
  });
  try {
    await click("#hunt");
    await click("#faces button:nth-child(5)");
    assert.match(await page.textContent("#selection"), /war hammer/i);
    await click("#inspect");
    const key = page.keyboard;
    for (const [take, keys] of [
      ["Idle", ["1"]],
      ["Attack", ["3"]],
      ["Rooftops", ["5"]],
      ["Tower", ["c"]],
      ["Avenue", ["c"]],
      ["First stride", ["Escape"]],
    ]) {
      for (const k of keys) await key.press(k);
      if (take === "First stride") await click("#start");
      const result = await sample(page);
      assert.equal((await status()).screen, take === "First stride" ? "play" : "gallery");
      assert.ok(result.frames > 0);
      console.log(JSON.stringify({ selection: "War Hammer", take, ...result }));
    }
  } finally {
    await done();
  }
}

async function profileScout(browser, edition) {
  const { page, click, done } = await play(browser, {
    edition,
    width: 1920,
    height: 1080,
    low: false,
    deterministic: false,
    mute: false,
  });
  try {
    await click("#inspect");
    await page.keyboard.press("6");
    for (const [i, move] of ["Vault", "Crosscut", "Cyclone"].entries()) {
      await page.keyboard.press(String(i + 1));
      assert.equal((await page.textContent("#studyName")).toLowerCase(), move.toLowerCase());
      const result = await sample(page);
      assert.ok(result.frames > 0);
      console.log(JSON.stringify({ edition, move, ...result }));
    }
  } finally {
    await done();
  }
}

(async () => {
  const b = await launch();
  try {
    if (process.argv.includes("--war")) {
      await profileWar(b);
      return;
    }
    if (process.argv.includes("--openings")) {
      for (const edition of ["pre-refinement", "current"]) await profileOpenings(b, edition);
      return;
    }
    if (process.argv.includes("--scout")) {
      for (const edition of ["first-moves", "current"]) await profileScout(b, edition);
      return;
    }
    for (const [w, h, q] of [
      [1440, 900, false],
      [1920, 1080, false],
      [1280, 720, true],
    ]) {
      if (!process.env.AT || process.env.AT === String(w)) await profile(b, w, h, q);
    }
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(String(e.stack).slice(0, 840));
  process.exitCode = 1;
});
