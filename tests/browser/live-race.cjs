// Two end-to-end flights with the live browser clock and full music. Wait
// for visible gate and gold cues. No interaction with internal game state.
const { pressMouse, launch, play } = require("../helpers/chrome.cjs");
const assert = require("node:assert/strict");
const watch = () => {
  const spans = [],
    longFrames = [];
  const start = performance.now();
  let last = start;
  const next = (t) => {
    if (document.body.dataset.screen !== "play") return;
    if (t > last) spans.push(t - last);
    if (t - last > 25) longFrames.push({ atMs: Math.round(t - start), lengthMs: +(t - last).toFixed(1) });
    last = t;
    requestAnimationFrame(next);
  };
  requestAnimationFrame(next);
  window.frameTiming = () => {
    const list = spans.sort((a, b) => a - b);
    const at = (q) => +list[Math.floor((list.length - 1) * q)].toFixed(2);
    return {
      frames: list.length,
      medianMs: at(0.5),
      p95Ms: at(0.95),
      p99Ms: at(0.99),
      maxMs: at(1),
      over25: longFrames.length,
      worst: longFrames.sort((a, b) => b.lengthMs - a.lengthMs).slice(0, 3),
    };
  };
};
async function race(b) {
  const {
    page: p,
    click,
    status,
    done,
    shot,
  } = await play(b, { width: 1920, height: 1080, low: false, deterministic: false, mute: false });
  const k = p.keyboard;
  try {
    await click("#trial");
    await click("#dayTime");
    for (let run = 0; run < 2; run++) {
      if (run) {
        assert.equal(await p.getAttribute("#paceGhost", "aria-pressed"), "true");
        assert.ok(await p.isVisible("#paceGhost"));
      }
      await click("#start");
      await p.waitForSelector('body[data-screen="play"]', { state: "attached" });
      await p.evaluate(watch);
      await k.down("w");
      await k.down("Space");
      if (!run) {
        let side = "";
        for (let gate = 1; gate <= 20; gate++) {
          await p.waitForFunction(
            (g) => document.querySelector("#targetName").textContent === "Gate " + g + " / 20",
            gate,
            { timeout: 6000 },
          );
          if (side) await k.up(side);
          side = [3, 9, 12, 16].includes(gate) ? "a" : [5, 7, 14, 19].includes(gate) ? "d" : "";
          if (side) await k.down(side);
          await p.waitForFunction(() => !!document.querySelector("#cue.gold:not([hidden])"), null, {
            timeout: 4500,
          });
          await p.waitForTimeout(138);
          await pressMouse(p);
          await p.waitForFunction(() => !document.querySelector("#cue.gold:not([hidden])"), null, {
            timeout: 1800,
          });
        }
      }
      await p.waitForSelector('body[data-screen="panel"]', { state: "attached", timeout: 45000 });
      await k.up("w");
      await k.up("Space");
      const result = await status();
      const timing = await p.evaluate(() => frameTiming());
      console.log(run ? "Against ghost" : "Timed boosts", result.result, JSON.stringify(timing));
      assert.ok(timing.frames > 120);
      if (!run) {
        assert.equal(result.heading, "Gold medal");
        assert.match(result.result, /20 boosts.*8\/8 feathers.*New personal best/);
      } else {
        assert.match(result.result, /20 gates.*0 boosts.*Best.*0:1/);
      }
      await shot("live-finish-" + run);
      await click("#quit");
    }
  } finally {
    await done();
  }
}
(async () => {
  const b = await launch();
  try {
    await race(b);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e.stack.slice(0, 1200));
  process.exitCode = 1;
});
