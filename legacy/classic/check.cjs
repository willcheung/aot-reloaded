const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  let b = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const hard = process.argv.includes("--night");
    const p = await b.newPage({ viewport: { width: 1152, height: 720 } }),
      errors = [];
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.log(e.message);
    });
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    const shot = async (name) =>
      p.screenshot({
        path: require("node:os").tmpdir() + "/bell-" + (hard ? "night-" : "") + name + ".jpg",
        quality: 90,
      });
    p.setDefaultTimeout(16000);
    await p.goto(
      require("node:url").pathToFileURL(
        require("node:path").resolve(__dirname, "../../offline/classic/index.html"),
      ).href,
    );
    await p.waitForSelector("body[data-ready]", { state: "attached" });
    await shot("title");
    await p.click("#learn");
    await shot("help");
    await p.click("#close");
    await p.click("#audio");
    await p.click("#quality");
    await p.click(hard ? "#night" : "#start");
    await p.keyboard.press("p");
    await p.waitForSelector("#quit");
    await p.click("#start");
    await p.keyboard.press("f");
    await p.waitForFunction(() => document.querySelector("#mode").textContent === "Focus");
    await p.keyboard.press("f");
    if (hard) await shot("start");
    await p.keyboard.down("Space");
    let prev = "",
      side = "",
      hits = 0;
    for (let i = 0; i < 460; i++) {
      let [cue, range, hp, title, playing] = await p.evaluate(() =>
        ["cue", "mark", "name", "h1", "hud"].map((s) =>
          s === "h1"
            ? document.querySelector(s).textContent
            : s === "hud"
              ? document.getElementById(s).hidden
              : document.getElementById(s).textContent,
        ),
      );
      if (playing) {
        console.log(title, hits);
        break;
      }
      if (prev !== cue || i % 24 === 0) console.log(i, cue, range, hp);
      prev = cue;
      if (cue.includes("Hold A") || cue.includes("Hold D")) {
        let next = cue.includes("Hold A") ? "a" : "d";
        if (next !== side) {
          if (side) await p.keyboard.up(side);
          await p.keyboard.down(next);
          side = next;
        }
      }
      if (cue.includes("Strike")) {
        if (hits === 0 || hits === 4) await shot("strike" + hits);
        await p.mouse.click(480, 330);
        hits++;
        if (side) {
          await p.keyboard.up(side);
          side = "";
        }
        await p.waitForTimeout(290);
      }
      if (cue.includes("Dash!")) await p.keyboard.press("Shift");
      await p.waitForTimeout(85);
    }
    await shot("end");
    assert.equal(await p.textContent("h1"), "Victory");
    await p.keyboard.up("Space");
    await p.click("#start");
    await p.keyboard.press("p");
    await p.click("#quit");
    assert.equal(await p.textContent("h1"), "Bellfall");
    await p.reload();
    await p.waitForSelector("body[data-ready]", { state: "attached" });
    assert.match(await p.textContent("#best"), /Best/);
    assert.deepEqual(errors, []);
    console.log("Passed hunt, guide, sound, quality, focus, pause, restart, high score");
  } finally {
    await b.close();
  }
})();
