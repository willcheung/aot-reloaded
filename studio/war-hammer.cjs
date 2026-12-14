// A private 60 Hz capture of the offline game. Each change of view uses
// the player's Inspect and Hunt controls. No direct camera or joint edits.
const assert = require("node:assert/strict");
const record = require("./game-film.cjs");
const fs = require("node:fs");
const path = require("node:path");

record(
  { name: "war-hammer-motion", duration: 19, musicAt: 0.68, poster: 9 },
  async ({ p, k, frames, click, select, log, clock, status }) => {
    await click("#hunt");
    await select(5);
    const overlay = await p.addStyleTag({ content: "#gallery,#menu,#scrim,#toolbar {opacity:0!important}" });
    const { width, height } = p.viewportSize();
    const key = (s) => k.press(s);
    await key("i");
    async function orbit(count, radians) {
      await p.mouse.move(width * 0.58, height * 0.5);
      await p.mouse.down();
      for (let f = 0; f < count; f++) {
        const u = f / (count - 1);
        const theta = radians * (u * u * (3 - 2 * u));
        await p.mouse.move(width * 0.58 - (theta * height) / 5.61, height * 0.5);
        await frames(1);
      }
      await p.mouse.up();
    }
    await key("4");
    assert.equal(await p.getAttribute("#studyGrip", "aria-pressed"), "true");
    await orbit(180, Math.PI - 0.101);
    log("Stance");
    await key("4");
    await key("1");
    await key("=");
    await orbit(108, 1.15);
    log("Cast");
    await key("3");
    await key("d");
    await key("d");
    await key("=");
    await frames(162);
    log("Tower");
    await key("5");
    await key("c");
    await key("a");
    await key("=");
    await frames(144);
    log("Live hunt");
    await key("Escape");
    await overlay.evaluate((el) => el.remove());
    await click("#start");
    await key("t");
    await frames(24);
    await k.down("Space");
    const read = () =>
      p.evaluate(() => ({
        part: document.getElementById("partLabel").textContent.trim(),
        bars: document.getElementById("partBars").textContent.trim(),
        blue: !!document.querySelector("#cue.on:not([hidden])"),
        hp: document.querySelectorAll("#segments .live").length,
      }));
    const hp = (await read()).hp;
    let last = "",
      ready = 0,
      hits = 0,
      down = false,
      rise = false;
    while (clock() < 1080) {
      const info = await read();
      if (last !== info.bars) {
        last = info.bars;
        log(info.part, info.bars, info.hp);
      }
      ready = info.blue ? ready + 1 : 0;
      if (info.part === "Left leg" && ready === 9) {
        log("Strike", ++hits);
        await key("j");
      }
      down ||= info.bars === "Down";
      rise ||= info.bars === "Rising";
      await frames(1);
    }
    await k.up("Space");
    assert.equal(hits, 2);
    assert.ok(down && rise);
    assert.equal((await read()).hp, hp);
    assert.equal((await status()).score, 0);
  },
)
  .then(() => {
    if (process.argv.includes("--plan")) return;
    const source = path.join(__dirname, "../offline/war-hammer-motion.mp4");
    const target = path.join(__dirname, "war-hammer/assets/war-hammer-motion.mp4");
    fs.copyFileSync(source, target);
  })
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
