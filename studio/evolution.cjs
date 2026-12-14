// The archived reel is made from the matching, pre-guard game.
const assert = require("node:assert/strict");
const record = require("./game-film.cjs");
record(
  { name: "evolution", edition: "pre-guard" },
  async ({ p, k, frames, click, menu, select, log, status }) => {
    async function readyAct(n, move) {
      let wait = 0;
      for (let i = 0; i < n; i++) {
        const cue = await p.evaluate(() => [
          !!document.querySelector("#cue.on:not([hidden])"),
          !!document.querySelector("#danger.urgent:not([hidden])"),
        ]);
        if (cue[0] && ++wait === 10) {
          log("strike", await p.textContent("#cue"));
          await k.press(move);
        } else if (cue[1]) {
          log("dodge");
          await k.press("Shift");
        }
        if (!cue[0]) wait = 0;
        await frames(1);
      }
    }
    async function flight() {
      await k.down("Space");
      await k.down("w");
      let previous = 0,
        timing = 0,
        side = "";
      for (let i = 0; i < 1090; i++) {
        const [play, gate, gold] = await p.evaluate(() => [
          document.body.dataset.screen === "play",
          Number(document.getElementById("targetName").textContent.split(" ")[1]),
          !!document.querySelector("#cue.gold:not([hidden])"),
        ]);
        if (!play) break;
        if (gate !== previous) {
          if (side) await k.up(side);
          side = [3, 9, 12, 16].includes(gate) ? "a" : [5, 7, 14, 19].includes(gate) ? "d" : "";
          if (side) await k.down(side);
          previous = gate;
        }
        if (gold && ++timing === 7) await k.press("j");
        if (!gold) timing = 0;
        await frames(1);
      }
      await k.up("w");
      await k.up("Space");
      if (side) await k.up(side);
      const end = await status();
      log(end.heading, end.result);
      assert.equal(end.heading, "Gold medal");
      assert.match(end.result, /20 boosts.*8\/8 feathers/);
    }
    log("The Beast");
    await click("#hunt");
    await select(6);
    await frames(80);
    await click("#start");
    await frames(194);
    assert.match(await p.textContent("#warning"), /Parry/);
    log("parry");
    await k.press("j");
    await frames(38);
    assert.equal((await status()).score, 150);
    await k.press("2");
    await frames(188);
    assert.ok((await status()).score > 1000, "both cuts after the parry");
    log("crosscut", (await status()).score);
    await menu();
    await select(2);
    await click("#start");
    log("takeoff");
    await k.down("w");
    await frames(8);
    await k.down("c");
    await frames(24);
    await k.press("Shift");
    await frames(8);
    await k.up("c");
    await frames(8);
    await k.down("x");
    await frames(47);
    await k.up("x");
    await frames(6);
    await k.up("w");
    await k.press("1");
    await frames(95);
    await k.press("2");
    await frames(110);
    assert.ok((await status()).score > 950, "Vault into Crosscut");
    log("vault", (await status()).score);
    await menu();
    await click("#swarm");
    await click("#dayTime");
    await click("#start");
    log("night defense");
    await frames(20);
    await k.down("Space");
    await readyAct(177, "j");
    await k.up("Space");
    await k.press("3");
    await frames(143);
    assert.ok((await status()).score > 1200, "two Titans down");
    log("cyclone", (await status()).score);
    await menu();
    await click("#hunt");
    await click("#elderwood");
    await click("#dayTime");
    await select(1);
    await click("#start");
    log("Elderwood");
    await k.down("Space");
    await readyAct(172, "j");
    await k.up("Space");
    await frames(78);
    assert.ok((await status()).score > 600, "first forest strike");
    log("clearing", (await status()).score);
    await menu();
    await select(7);
    await click("#dayTime");
    await click("#start");
    log("steam");
    await k.down("Space");
    await readyAct(230, "j");
    await k.up("Space");
    assert.equal((await status()).health, "100");
    assert.ok((await status()).score > 350, "evade and counterattack");
    log("colossal", (await status()).score, (await status()).health);
    await menu();
    await click("#trial");
    await click("#start");
    log("flight");
    await flight();
    await frames(112);
  },
).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
