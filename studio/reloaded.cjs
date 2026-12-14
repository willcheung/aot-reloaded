// Two continuous takes. Record public inputs and watch the rendered HUD,
// including the HP remaining after breaking a guard or taking out a leg.
const assert = require("node:assert/strict");
const record = require("./game-film.cjs");
record(
  { name: "reloaded", edition: "pre-refinement", duration: 20, musicAt: 51.2, poster: 642 },
  async ({ p, k, frames, click, menu, select, log, status, clock }) => {
    const read = () =>
      p.evaluate(() => {
        const text = (id) => document.getElementById(id).textContent.trim();
        return {
          part: text("partLabel"),
          bars: text("partBars"),
          toast: text("toast"),
          blue: !!document.querySelector("#cue.on:not([hidden])"),
          guarded: !!document.querySelector("#segments.guarded"),
          hp: document.querySelectorAll("#segments .live").length,
        };
      });
    async function watch(n, action) {
      let last = "",
        ready = 0;
      for (let i = 0; i < n; i++) {
        const info = await read();
        const label = [info.part, info.bars, info.toast, info.hp].join(" · ");
        if (last !== label) {
          log(label);
          last = label;
        }
        ready = info.blue ? ready + 1 : 0;
        await action(info, ready, i);
        await frames(1);
      }
    }
    log("Attack · stance");
    await click("#hunt");
    await select(1);
    await frames(84);
    await click("#start");
    await k.press("t");
    await frames(24);
    assert.equal((await read()).part, "Left leg");
    await k.down("Space");
    let shots = 0,
      down = false,
      rise = false;
    await watch(492, async (info, timing) => {
      if (info.part === "Left leg" && timing === 9) {
        log("leg", ++shots);
        await k.press("j");
      }
      down ||= info.bars === "Down";
      rise ||= info.bars === "Rising";
    });
    await k.up("Space");
    assert.equal(shots, 2);
    assert.ok(down && rise);
    assert.equal((await read()).hp, 3);
    assert.equal((await read()).bars, "");
    assert.equal((await status()).score, 0);
    assert.equal(clock(), 600);
    await menu();
    log("Female · stance");
    await select(2);
    await frames(96);
    await click("#start");
    await frames(12);
    await k.down("Space");
    let covered = 0,
      switched = false,
      broke = false,
      follow = 0;
    await watch(402, async (info, timing, i) => {
      if (!switched && info.guarded && ++covered >= 9) {
        switched = true;
        log("cover");
        await k.press("t");
      }
      if (switched && /arm/i.test(info.part)) broke = true;
      if (broke && !follow && info.part === "Nape" && !info.guarded) {
        assert.equal(info.hp, 3);
        log("arm interrupted");
        follow = i + 35;
      }
      if (!follow && timing === (switched ? 5 : 8)) {
        log("contact", info.part);
        await k.press("j");
      }
      if (follow && i === follow) {
        log("crosscut");
        await k.press("2");
      }
    });
    await k.up("Space");
    assert.ok(follow && switched);
    assert.equal((await read()).hp, 1);
    assert.equal((await status()).health, "100");
    assert.equal(clock(), 1110);
  },
)
  .then(() => {
    if (process.argv.includes("--plan")) return;
    const path = require("node:path");
    require("node:fs").copyFileSync(
      path.join(__dirname, "../offline/reloaded.mp4"),
      path.join(__dirname, "reloaded/assets/reloaded.mp4"),
    );
  })
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
