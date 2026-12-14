const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    p.setDefaultTimeout(18000);
    await p.goto(
      require("node:url").pathToFileURL(
        require("node:path").resolve(__dirname, "../../offline/classic/index.html"),
      ).href,
    );
    await p.waitForSelector("body[data-ready]", { state: "attached" });
    let shot = (name) =>
      p.screenshot({ path: require("node:os").tmpdir() + "/bell-mobile-" + name + ".jpg" });
    await shot("title");
    await p.tap("#start");
    await shot("started");
    await p.waitForSelector('[data-k="Space"]');
    let btn = await p.locator('[data-k="Space"]').boundingBox();
    let c = await p.context().newCDPSession(p);
    await c.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: btn.x + 15, y: btn.y + 15 }],
    });
    await p.waitForFunction(() => document.querySelector("#cue").textContent.includes("Strike"));
    await shot("strike");
    await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await p.tap('[data-k="KeyJ"]');
    await p.waitForFunction(() => document.querySelector("#count").textContent === "1 / 3");
    await p.tap("#pause");
    await p.tap("#quit");
    await p.setViewportSize({ width: 844, height: 390 });
    await p.waitForTimeout(500);
    await shot("wide");
    await p.tap("#learn");
    await p.tap("#close");
    await p.tap("#night");
    await p.waitForTimeout(600);
    await shot("night");
    assert.equal(await p.isVisible("#hud"), true);
    console.log(
      "Passed portrait touch grapple, strike, pause, end hunt, landscape controls and night launch",
    );
  } finally {
    await b.close();
  }
})();
