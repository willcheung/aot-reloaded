const { chromium } = require("playwright");
(async () => {
  let b = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    let p = await b.newPage({ offline: true, viewport: { width: 1440, height: 900 } });
    p.on("pageerror", (e) => console.log(e));
    p.on("console", (m) => console.log(m.text().slice(0, 450)));
    await p.goto(
      require("node:url").pathToFileURL(
        require("node:path").resolve(__dirname, "../../offline/classic/index.html"),
      ).href,
    );
    await p.waitForSelector("body[data-ready]", { state: "attached", timeout: 15000 });
    await p.waitForTimeout(600);
    await p.screenshot({ path: require("node:os").tmpdir() + "/bell.jpg", quality: 93 });
    await p.click("#start");
    await p.waitForTimeout(450);
    await p.screenshot({ path: require("node:os").tmpdir() + "/bellplay.jpg", quality: 93 });
    await p.keyboard.down("Space");
    await p.waitForFunction(() => document.querySelector("#cue").textContent.includes("Strike"));
    await p.screenshot({ path: require("node:os").tmpdir() + "/bellstrike.jpg", quality: 93 });
  } finally {
    await b.close();
  }
})();
