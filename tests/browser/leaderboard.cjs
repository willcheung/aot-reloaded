const assert = require("node:assert/strict");
const { once } = require("node:events");
const { pressMouse, launch, play } = require("../helpers/chrome.cjs");
const server = require("../../scripts/serve.cjs");

let time = Date.now();
async function trial(game, fast = false) {
  const { page, click, frame, status } = game;
  await click("#trial");
  const issued = page.waitForResponse(
    (r) => r.url().includes("/api/scores?board=trial.day") && r.request().method() === "POST",
  );
  await click("#start");
  assert.equal((await issued).status(), 200);
  await page.keyboard.down("Space");
  if (fast) await page.keyboard.down("w");
  await frame(365, 80);
  time += 365 * 80;
  await page.keyboard.up("Space");
  if (fast) await page.keyboard.up("w");
  assert.equal((await status()).screen, "panel");
  await page.waitForFunction(
    () =>
      !document.querySelector("#entry").hidden ||
      document.querySelector("#rankNote").textContent.includes("still stands"),
    null,
    { polling: 50 },
  );
}

async function posted(page) {
  await page.waitForFunction(
    () => /World record|Personal best posted/.test(document.querySelector("#rankNote").textContent),
    null,
    { polling: 50 },
  );
}

async function controller(browser, localSite) {
  const game = await play(browser, { localSite, reduce: true });
  const { page, click, status, frame } = game;
  await click("#clash");
  await click("#faces button:nth-child(6)");
  // Let the menu draw the selected Titan before starting the ranked round.
  // Building both actors on the first frame can starve the five-second
  // score request on software WebGL, even when the local server replies.
  await frame();
  await click("#start");
  await page.keyboard.down("w");
  for (let i = 0; i < 90 && (await status()).screen === "play"; i++) {
    if (i % 10 === 3) await page.keyboard.press("k");
    else await pressMouse(page);
    await frame(6, 1000 / 15);
  }
  await page.keyboard.up("w");
  time += 36000;
  assert.equal((await status()).heading, "Victory");
  await page.waitForSelector("#entry:visible");
  await page.evaluate(() => {
    const pad = {
      mapping: "standard",
      connected: true,
      index: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
    };
    Object.defineProperty(navigator, "getGamepads", { value: () => [pad] });
    window.tapPad = (i) => {
      pad.buttons[i].pressed = true;
      window.advance();
      pad.buttons[i].pressed = false;
      window.advance();
    };
    for (let i = 0; i < 10; i++) {
      if (i) window.tapPad(15);
      window.tapPad(12);
    }
    window.tapPad(2);
    window.tapPad(12);
    window.tapPad(12);
  });
  assert.equal(await page.inputValue("#playerName"), "AAAAAAAAAB");
  await page.evaluate(() => window.tapPad(0));
  await posted(page);
  assert.match(await page.textContent("#myRank"), /#1AAAAAAAAAB/);
  assert.match(await page.textContent("#nextGoal"), /pts/);
  await game.shot("global-duel");
  await click("#resume");
  await page.waitForFunction(
    () => {
      window.advance();
      return document.querySelector("#rivalScore").textContent.includes("AAAAAAAAAB");
    },
    null,
    { polling: 50 },
  );
  await game.done();
}

// Independent synthetic players on the test server only. Neither the
// production URL nor the local preview database is used by this fixture.
async function populate(site) {
  const endpoint = site + "api/scores?board=trial.day";
  const send = async (body, cookie) =>
    fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    });
  const names = [
    "SKY CAPT",
    "GAS KING",
    "LIMESTONE",
    "ARC-07",
    "SABER",
    "WALLRUNNER",
    "虎".repeat(10),
    "ABCD123XYZ",
    "LILY",
    "ZEN",
    "RIN",
    "FALCON",
    "KITE",
    "HELIOS",
    "JO",
    "FLUX",
    "SHADOW",
    "ECHO",
    "SOAR",
    "ALPINE",
    "FOX",
    "NOVA",
  ];
  for (const [i, name] of names.entries()) {
    const open = await send({ action: "start" });
    const cookie = open.headers.get("set-cookie").split(";")[0];
    const { ticket } = await open.json();
    time += 31000;
    const value = 2300 + i * 20;
    const result = await send(
      {
        action: "post",
        ticket,
        name,
        value,
        resets: 0,
        splits: Array.from({ length: 20 }, (_, n) => Math.round((value * (n + 1)) / 20)),
      },
      cookie,
    );
    assert.equal(result.status, 200);
    await result.json();
  }
}
async function check(browser, localSite) {
  const a = await play(browser, { localSite, width: 1280, height: 800, reduce: true });
  const p = a.page;
  const tickets = [];
  const watch = (request) => {
    if (request.url().includes("/api/scores") && request.method() === "POST") tickets.push(request.url());
  };
  p.on("request", watch);
  await a.click("#faces button:nth-child(3)");
  await a.click("#scores");
  await a.click("#playCourse");
  assert.equal((await a.status()).screen, "menu");
  assert.ok(await p.isDisabled("#start"));
  assert.deepEqual(tickets, [], "a preview must not issue a leaderboard ticket");
  await a.click("#faces button:first-child");
  await a.click("#trial");
  for (const drill of ["air", "blade"]) {
    await a.click("[data-course=" + drill + "]");
    await a.click("#start");
    await p.keyboard.down("Space");
    await a.frame(40);
    await p.keyboard.up("Space");
    await p.keyboard.press("p");
    await a.click("#quit");
  }
  assert.deepEqual(tickets, [], "practice must not allocate a score ticket");
  await a.click('[data-course=""]');
  await trial(a);
  p.off("request", watch);
  assert.equal(tickets.length, 1, "the ranked race must still request exactly one ticket");
  await p.keyboard.type("!<>");
  assert.ok(await p.isDisabled("#saveScore"));
  await p.keyboard.type("parkour 88extra");
  assert.equal(await p.inputValue("#playerName"), "PARKOUR 88");
  await a.shot("global-entry");
  await p.keyboard.press("Enter");
  await posted(p);
  assert.match(await p.textContent("#myRank"), /#1PARKOUR 88/);
  assert.match(await p.textContent("#nextGoal"), /0:22.00/);
  await a.click("#resume");
  assert.equal((await a.status()).screen, "play");
  await p.keyboard.press("Escape");
  await a.click("#quit");
  const b = await play(browser, { localSite, touch: true, width: 390, height: 844, reduce: true });
  await b.click("#trial");
  await b.click("#scores");
  await b.page.waitForSelector("#standings li");
  assert.match(await b.page.textContent("#standings"), /PARKOUR 88/);
  assert.ok(await b.page.isHidden("#myRecord"));
  await b.click("#boardTime");
  await b.page.waitForSelector("#emptyBoard:visible");
  await b.click("#resume");
  await trial(b, true);
  await b.click("#playerName");
  await b.page.keyboard.type("JET");
  await b.click("#saveScore");
  await posted(b.page);
  assert.match(await b.page.textContent("#myRank"), /#1JET/);
  await b.click("#quit");
  await populate(localSite);
  await b.click("#scores");
  await b.page.waitForSelector("#standings li:nth-child(10)");
  await b.shot("global-phone");
  for (const size of [
    { width: 320, height: 568 },
    { width: 568, height: 320 },
    { width: 844, height: 390 },
  ]) {
    await b.page.setViewportSize(size);
    await b.frame(2);
    // Wait for the browser's compositor after rotating the phone. The
    // deterministic game clock does not flush pending viewport paints.
    await b.page.locator("#playCourse").scrollIntoViewIfNeeded();
    const fits = await b.page.evaluate(() => {
      const win = document.querySelector(".window");
      const list = document.querySelector("#scoreScroll");
      const last = document.querySelector("#standings li:nth-child(10)");
      return (
        win.scrollHeight <= win.clientHeight + 1 &&
        document.querySelector("#playCourse").getBoundingClientRect().bottom <= innerHeight &&
        last.getBoundingClientRect().bottom <= list.getBoundingClientRect().bottom + 1 &&
        list.scrollHeight > list.clientHeight &&
        [...document.querySelectorAll("#standings li span")].every(
          (el) => el.scrollWidth <= el.clientWidth + 1,
        )
      );
    });
    await b.shot("global-" + size.width);
    assert.ok(fits, "Leaderboard overflow at " + size.width);
  }
  const touch = await b.ctx.newCDPSession(b.page);
  const bounds = await b.page.locator("#scoreScroll").boundingBox();
  const swipe = (type, y) =>
    touch.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: y ? [{ x: bounds.x + 80, y: bounds.y + y }] : [],
    });
  await swipe("touchStart", bounds.height - 5);
  await swipe("touchMove", bounds.height / 2);
  await swipe("touchMove", 6);
  await swipe("touchEnd");
  await b.page.waitForSelector("#standings li:nth-child(20)", { state: "attached" });
  await touch.detach();
  await b.done();
  await p.reload();
  await a.ready();
  await a.click("#trial");
  await p.keyboard.press("h");
  await p.waitForSelector("#myRecord:visible");
  assert.equal(await p.locator("#localScores,#globalScores").count(), 0);
  assert.match(await p.textContent("#myRank"), /#24PARKOUR 88/);
  assert.match(await p.textContent("#nextGoal"), /1\.44 s faster for #23 · NOVA/);
  assert.equal(await p.locator("#standings li").count(), 10);
  await a.shot("global-top");
  const scroll = () => p.locator("#scoreScroll").evaluate((el) => (el.scrollTop = el.scrollHeight));
  await scroll();
  await p.waitForSelector("#standings li:nth-child(20)", { state: "attached" });
  await scroll();
  await p.waitForSelector("#standings li:nth-child(24)", { state: "attached" });
  await scroll();
  assert.deepEqual(
    await p.locator("#standings li").evaluateAll((rows) => rows.map((r) => r.value)),
    Array.from({ length: 24 }, (_, i) => i + 1),
  );
  assert.match(await p.textContent("#standings .yourRun"), /PARKOUR 88/);
  await a.shot("global-deep");
  await a.click("#resume");
  await trial(a, true);
  assert.equal(await p.inputValue("#playerName"), "PARKOUR 88");
  await p.keyboard.press("Enter");
  await posted(p);
  assert.match(await p.textContent("#myRank"), /#2PARKOUR 88/);
  assert.match(await p.textContent("#nextGoal"), /0\.01 s faster for #1 · JET/);
  assert.match(await p.textContent("#boardCount"), /of 24/);
  await a.shot("global-improved");
  await a.click("#quit");
  await trial(a);
  assert.match(await p.textContent("#rivalScore"), /#1 +JET/);
  assert.ok(await p.isHidden("#entry"));
  assert.match(await p.textContent("#myRank"), /#2PARKOUR 88/);
  await a.done();
  console.log(
    "Global · four flights, 24 ranked players, scroll past 10, #24 to #2, no duplicates, tie, slower run, reload, day/night and touch swipe passed",
  );
}
// Scout speed affects trial times. A faster kit gets its own splits
// and pace ghost, and must never request a ranked score ticket.
async function scoutRecords(browser, localSite) {
  const {
    page: p,
    frame,
    ready,
    click,
    done,
  } = await play(browser, { localSite, reduce: true, landing: true });
  const requests = [];
  p.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/scores" && request.method() === "POST")
      requests.push(request.method());
  });
  await p.evaluate(() => localStorage.setItem("bellfall.2.vesper.1", JSON.stringify({ flight: 2600 })));
  await p.reload();
  await ready();
  await click("#squadLink");
  await click("#candidates button:nth-child(2)");
  await click("#equip");
  await click("#arcadeLink");
  await click("#trial");
  assert.match(await p.textContent("#arcadeScout"), /Armin/);
  await click("#start");
  await p.keyboard.down("Space");
  await frame(410, 80);
  await p.keyboard.up("Space");
  assert.match(await p.textContent("#result"), /20 gates.*New personal best/);
  assert.ok(await p.isHidden("#arcade"));
  await click("#quit");
  const time = await p.textContent("#recordTime");
  assert.notEqual(time, "—");
  assert.ok(await p.isVisible("#paceGhost"));
  for (const index of [1, 2]) {
    await click("#arcadeScout");
    await click("#candidates button:nth-child(" + index + ")");
    await click("#equip");
    assert.equal(await p.textContent("#recordTime"), index === 1 ? "—" : time);
    assert.equal(await p.isVisible("#paceGhost"), index === 2);
  }
  assert.deepEqual(requests, []);
  await done();
  console.log("Scout records · Armin keeps a separate time and ghost, no ranked ticket");
}

(async () => {
  const app = server(undefined, () => time);
  app.listen(0, "127.0.0.1");
  await once(app, "listening");
  const browser = await launch();
  try {
    await scoutRecords(browser, "http://127.0.0.1:" + app.address().port + "/");
    await check(browser, "http://127.0.0.1:" + app.address().port + "/");
    await controller(browser, "http://127.0.0.1:" + app.address().port + "/");
  } finally {
    await browser.close();
    app.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
