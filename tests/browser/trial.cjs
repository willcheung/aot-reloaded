const assert = require("node:assert/strict");
const { pressMouse, launch, play, fingersFor } = require("../helpers/chrome.cjs");

async function desktop(b) {
  const {
    page: p,
    click,
    frame,
    shot,
    status,
    done,
    ready,
  } = await play(b, { width: 1280, height: 720, low: false });
  const k = p.keyboard;
  const flight = (name) =>
    p.evaluate((n) => JSON.parse(localStorage.getItem("bellfall.2.elderwood.1." + n + ".ghost")), name);
  await click("#trial");
  await frame(3);
  assert.equal(await p.textContent("#recordTime"), "—");
  assert.ok(await p.isHidden("#paceGhost"));
  await click("#start");
  await frame(12, 75);
  assert.equal((await status()).lock, "Free look");
  assert.equal(await p.textContent("#score"), "0:00.00");
  await k.down("Space");
  await frame(28, 64);
  await k.up("Space");
  assert.equal((await status()).target, "Gate 2 / 20");
  await k.press("r");
  await frame(1, 40);
  assert.ok((await p.textContent("#toast")).includes("+1.5"));
  const clock = await p.textContent("#score");
  await k.press("p");
  await frame(8, 80);
  assert.equal(await p.textContent("#score"), clock);
  await click("#restart");
  await k.down("Space");
  await frame(365, 80);
  await k.up("Space");
  assert.equal((await status()).heading, "Bronze medal");
  assert.match((await status()).result, /20 gates.*0 boosts.*New personal best/);
  const bronze = await flight("day");
  assert.ok(bronze.time > 28 && bronze.path.length > 10000 && bronze.path.length < 150000);
  await click("#resume");
  assert.match(await p.textContent("#split"), /Best.*0:28/);
  await k.down("Space");
  await k.down("w");
  await frame(31, 48);
  assert.ok(await p.isVisible("#split.ahead"));
  await frame(279, 80);
  await k.up("w");
  await k.up("Space");
  assert.match((await status()).result, /New personal best.*faster/);
  await click("#quit");
  assert.match(await p.textContent("#recordTime"), /^0:22/);
  const dayGhost = await flight("day");
  assert.ok(dayGhost.time < bronze.time);
  assert.ok(await p.isVisible("#paceGhost"));
  assert.equal(await p.getAttribute("#paceGhost", "aria-pressed"), "true");
  await click("#paceGhost");
  assert.equal(await p.getAttribute("#paceGhost", "aria-pressed"), "false");
  await click("#dayTime");
  assert.equal(await p.textContent("#recordTime"), "—");
  assert.ok(await p.isHidden("#paceGhost"));
  await click("#start");
  await k.down("Space");
  await k.down("w");
  let side = "",
    previous = 0;
  for (let i = 0; i < 380; i++) {
    const info = await p.evaluate(() => ({
      panel: document.body.dataset.screen !== "play",
      gate: Number(document.getElementById("targetName").textContent.split(" ")[1]),
      gold: !!document.querySelector("#cue.gold:not([hidden])"),
    }));
    if (info.panel) break;
    if (info.gate !== previous) {
      previous = info.gate;
      if (side) await k.up(side);
      side = [3, 9, 12, 16].includes(previous) ? "a" : [5, 7, 14, 19].includes(previous) ? "d" : "";
      if (side) await k.down(side);
    }
    if (info.gold) await pressMouse(p);
    if (i === 47) await shot("elderwood-flight");
    await frame(1, 50);
  }
  await k.up("Space");
  await k.up("w");
  const end = await status();
  assert.equal(end.heading, "Gold medal");
  assert.match(end.result, /20 gates.*20 boosts.*20 best chain.*8\/8 feathers.*New personal best/);
  await shot("elderwood-gold");
  await click("#quit");
  const record = await p.textContent("#recordTime");
  assert.match(record, /^0:13/);
  const gold = await flight("night");
  assert.ok(gold.time < 14 && gold.path !== dayGhost.path);
  await p.reload();
  await ready();
  await click("#trial");
  assert.match(await p.textContent("#recordTime"), /^0:22/);
  assert.equal(await p.getAttribute("#paceGhost", "aria-pressed"), "false");
  await click("#paceGhost");
  await click("#dayTime");
  assert.equal(await p.textContent("#recordTime"), record);
  await click("#start");
  await k.down("Space");
  await frame(16, 80);
  await shot("elderwood-ghost");
  await frame(350, 80);
  await k.up("Space");
  assert.match((await status()).result, /Best.*0:13/);
  await click("#quit");
  assert.equal(await p.textContent("#recordTime"), record);
  assert.deepEqual(await flight("night"), gold);
  assert.deepEqual(await flight("day"), dayGhost);
  // A bad replay cannot prevent the best time loading or a new race starting.
  await p.evaluate(() => {
    const key = "bellfall.2.elderwood.1.night.ghost";
    const data = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify({ ...data, path: "?" }));
  });
  await click("#start");
  await k.down("Space");
  await frame(21, 80);
  assert.equal((await status()).target, "Gate 2 / 20");
  await k.up("Space");
  await k.press("p");
  await click("#quit");
  await click("#swarm");
  await click("#start");
  await frame(3);
  assert.ok(await p.isHidden("#progress"));
  assert.ok(await p.isVisible("#skills"));
  assert.ok(await p.isVisible("#defense"));
  assert.equal((await status()).score, 0);
  await done();
  console.log(
    "FLIGHT TRIAL · pause, reset, restart, bronze, gold, eight feathers, both records, ghost toggle, faster/slower/corrupt replays and Swarm passed",
  );
}
async function mobile(b, width, height) {
  const {
    page: p,
    ctx,
    box,
    click,
    frame,
    shot,
    status,
    done,
    waitCue,
  } = await play(b, { width, height, touch: true });
  const { touch, release } = await fingersFor(ctx, p, box);
  for (const id of ["#hunt", "#swarm", "#clash", "#trial", "#start"]) await box(id);
  await click("#trial");
  await click("#dayTime");
  await frame(3);
  await shot("elderwood-title-" + width);
  await click("#start");
  await frame();
  assert.equal((await status()).lock, "Free look");
  await shot("elderwood-touch-" + width);
  const layout = await p.evaluate(() => {
    const rect = (id) => document.querySelector(id).getBoundingClientRect();
    return {
      timing: rect("#score").left - rect("#targetDistance").right,
      bars: rect("#vitals").top - rect("#feathers").bottom,
      stats: rect("#feathers").right - rect("#feathers").left,
    };
  });
  assert.ok(layout.stats > 0 && layout.timing > 2 && layout.bars > 2, JSON.stringify(layout));
  assert.equal(await p.textContent("#tCycle"), "Reset");
  await touch(11, "#tHook");
  assert.equal(await waitCue("Boost", 30, 60), true);
  for (let i = 0; i < 27 && !(await p.locator("#tStrike.gold").count()); i++) await frame(1, 48);
  assert.ok(await p.isVisible("#tStrike.gold"));
  await touch(22, "#tStrike");
  await frame();
  await release(22);
  await frame(6, 62);
  assert.equal((await status()).target, "Gate 2 / 20");
  assert.match(await p.textContent("#chain"), /1 boost/);
  await release(11);
  await touch(17, "#tCycle");
  await frame();
  await release(17);
  assert.match(await p.textContent("#toast"), /Gate reset/);
  await click("#pauseGame");
  await click("#quit");
  await click("#hunt");
  await click("#start");
  await frame();
  assert.ok(await p.isHidden("#tCycle"));
  assert.ok(await p.isVisible("#tStrike"));
  assert.equal(await p.textContent("#tStrike"), "Strike");
  await done();
  console.log("TOUCH ·", width, "×", height, "mode navigation, twin inputs, reset, return to Hunt passed");
}
async function gamepad(b) {
  const { page: p, frame, done, status } = await play(b, { width: 960, height: 600 });
  await p.evaluate(() => Object.defineProperty(navigator, "getGamepads", { value: () => [window.pad] }));
  async function push(keys = [], n = 1) {
    await p.evaluate(
      ([keys, n]) => {
        window.pad = {
          index: 0,
          mapping: "standard",
          connected: true,
          buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: keys.includes(i) })),
          axes: [0, 0, 0, 0],
        };
        window.advance(n, 50);
      },
      [keys, n],
    );
  }
  for (const key of [2, 2, 5, 9]) {
    await push([key]);
    await push();
  }
  assert.equal((await status()).lock, "Free look");
  assert.match((await status()).objective, /Nightfall/);
  await push([7], 23);
  assert.ok(await p.isVisible("#cue.gold"));
  await push([7, 2]);
  await push([7], 8);
  assert.match(await p.textContent("#chain"), /1 boost/);
  await push([15]);
  assert.match(await p.textContent("#toast"), /Gate reset/);
  await push([]);
  await push([3]);
  await frame();
  assert.equal((await status()).lock, "Free look");
  await done();
  console.log("GAMEPAD · mode, time of day, hook, boost, reset and look passed");
}
(async () => {
  const b = await launch();
  try {
    await desktop(b);
    for (const [width, height] of [
      [393, 852],
      [844, 390],
      [320, 568],
      [568, 320],
    ])
      await mobile(b, width, height);
    await gamepad(b);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
