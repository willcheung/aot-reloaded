// Record the first pass in both editions. All cues and scores are read
// from the HUD. A single input timeline is applied to each pair of shots.
const { pressMouse, launch, play, dir } = require("../helpers/chrome.cjs");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawn, execFileSync } = require("node:child_process");
const { once } = require("node:events");
const audio = require("../../studio/pcm.cjs");
const capture = process.argv.includes("--capture");
const board = process.argv.includes("--board");
const fps = 30,
  length = 125,
  seconds = (length * 2) / fps;
const temp = (name) => path.join(dir, "pair-" + name);
const ff = ["-y", "-loglevel", "error"];
const screen = board ? 612 : 960;
const suffix = ".mkv";

async function label(page, current) {
  const bar = await page.evaluateHandle((current) => {
    const div = document.createElement("div");
    div.style.cssText =
      "background:linear-gradient(115deg,#0e1216,#202329);border-bottom:3px solid " +
      (current ? "#8fcdca" : "#be985e") +
      ";display:flex;position:fixed;inset:0 0 auto 0;height:120px;z-index:9300;align-items:center;justify-content:space-between;padding:0 46px;letter-spacing:3px;color:var(--cream);text-transform:uppercase;font:40px Title";
    div.textContent = current ? "After" : "Before";
    const caption = document.createElement("span");
    caption.style.cssText =
      "font:25px Label;letter-spacing:3.5px;color:" + (current ? "var(--cyan)" : "var(--gold)");
    caption.textContent = current ? "Simulated falls" : "Fixed animation · Reconstruction";
    div.append(caption);
    document.body.append(div);
    return div;
  }, current);
  await page.screenshot({ path: temp(+current + ".png"), clip: { x: 0, y: 0, width: 960, height: 120 } });
  await bar.evaluate((div) => div.remove());
}
async function take(browser, edition, actions) {
  const current = ["current", "pre-refinement", "pre-guard", "first-physics"].includes(edition),
    seven = edition === "before";
  const record = current && capture;
  const {
    page: p,
    ctx,
    click,
    frame,
    shot,
    status,
    done,
  } = await play(browser, {
    width: screen,
    height: screen,
    edition,
    low: !capture,
    mute: !record,
    music: false,
    record: record ? seconds + 1 : false,
  });
  const key = p.keyboard;
  const filming = capture && !seven;
  const cdp = filming && (await ctx.newCDPSession(p));
  const pipe =
    filming &&
    spawn(
      "ffmpeg",
      [
        ...ff,
        "-f",
        "image2pipe",
        "-framerate",
        String(fps),
        "-c:v",
        "mjpeg",
        "-i",
        "pipe:0",
        "-c:v",
        "copy",
        temp(+current + suffix),
      ],
      { stdio: ["pipe", "ignore", "inherit"] },
    );
  const finished = pipe && once(pipe, "close");
  let count = 0;
  try {
    const modes = await p.locator(".modeGroup button").allTextContents();
    assert.equal(modes.includes("Swarm"), !seven);
    await key.press("i");
    await key.press("s");
    await key.press("5");
    await frame(1);
    assert.equal(await p.locator("#fallPose").isVisible(), current);
    assert.equal((await p.locator("#studyIndex").textContent()).includes("/ 09"), !seven);
    await key.press("Escape");
    if (filming) await label(p, current);
    // The two menus take no simulated time between the passes.
    for (const mode of seven ? ["hunt"] : ["swarm", "hunt"]) {
      const reloadedHunt = mode === "hunt" && (edition === "current" || edition === "pre-refinement");
      await click("#" + mode);
      await click("#faces button:first-child");
      await click("#start");
      // Only archived builds with the old camera switch need to change modes.
      if (edition !== "current" && (await status()).lock === "Free look") await key.press("f");
      await key.down("Space");
      let strike = -1,
        mark = 0;
      for (let i = 0; i < length; i++) {
        if (strike < 0) {
          const q = await status();
          if (q.on && q.cue.includes("Strike")) {
            strike = i;
            actions[mode] ??= i;
            assert.equal(strike, actions[mode], "strike window changed before the first fall");
            if (edition === "current") await pressMouse(p);
            else await key.press("j");
          }
        }
        if (strike >= 0 && i === strike + (mode === "swarm" ? 10 : 37)) await key.up("Space");
        if (mode === "swarm") {
          // Stay on the first Titan when the automatic lock acquires another.
          if (i === 60) {
            if (edition !== "current") await key.press("f");
            await key.down("ArrowDown");
            await key.down("ArrowLeft");
            await key.down("w");
          }
          if (i === 76) await key.up("ArrowLeft");
          if (i === 77) await key.up("ArrowDown");
          if (i === 97) await key.up("w");
          if (i === 106) await key.down("ArrowUp");
          if (i === 112) await key.up("ArrowUp");
        }
        await frame(1, 1000 / fps);
        // The release from the new stance must preserve the contact frame,
        // even when the prompt itself is still on time. Check both HUD ticks.
        if (reloadedHunt && strike >= 0) {
          if (i === strike + 3) assert.equal((await status()).score, 0, "early opening hit");
          if (i === strike + 4) assert.ok((await status()).score > 0, "late opening hit");
        }
        if (filming) {
          const { data } = await cdp.send("Page.captureScreenshot", {
            format: "jpeg",
            quality: 96,
            fromSurface: true,
          });
          if (!pipe.stdin.write(Buffer.from(data, "base64"))) await once(pipe.stdin, "drain");
        }
        if (board && !seven && [23, 53, 67, 78, 89, 101, 113, 124].includes(i)) {
          const index = (mode === "swarm" ? 0 : 16) + Number(current) * 8 + mark++;
          await shot("pair" + String(index).padStart(2, "0"));
        }
        count++;
      }
      const q = await status();
      assert.ok(strike > 0 && q.score > 0 && q.screen === "play");
      const scoreKey = mode + "Score";
      if (reloadedHunt) {
        assert.equal(strike, 54, "first strike prompt at 30 fps");
        // Attack now survives this pass. Check the actual wound as well as
        // its points, so losing the finish bonus can't hide a missed cut.
        assert.match(await p.locator("#targetDistance").innerText(), /2\s*\/\s*3 HP/);
        assert.equal(await p.locator("#segments .live").count(), 2);
        // The first input still arrives on frame 54. At contact, 10.517
        // m/s on the planted stride is worth 42 speed points.
        assert.equal(q.score, 267, "unexpected points for the opening wound in " + edition);
      } else if (edition === "current" && mode === "swarm") {
        // The street rig moves the nape with the stance foot. Same
        // prompt, but 10.126 m/s now adds 40 speed points plus the finish.
        assert.equal(strike, 49);
        assert.equal(q.score, 200 + 40 + 25 + 350, "unexpected score for the Swarm finish");
        assert.match(q.objective, /4 left/);
      } else {
        actions[scoreKey] ??= q.score;
        assert.equal(q.score, actions[scoreKey], "score changed on the matching opening pass");
      }
      console.log(edition, mode, "strike at", strike, "score", q.score, q.objective);
      await key.press("p");
      await click("#quit");
    }
    if (filming) {
      pipe.stdin.end();
      assert.equal((await finished)[0], 0);
      if (record) await audio(p, count, temp("game.pcm"), 0.88, fps);
    }
  } finally {
    if (pipe && !pipe.stdin.writableEnded) pipe.stdin.end();
    await done();
  }
}
function combine() {
  const video = [0, 1].flatMap((i) => ["-i", temp(i + suffix), "-i", temp(i + ".png")]);
  const normalize =
    "scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p";
  execFileSync("ffmpeg", [
    ...ff,
    ...video,
    "-f",
    "s16le",
    "-ar",
    "44100",
    "-ac",
    "2",
    "-i",
    temp("game.pcm"),
    "-ss",
    "38.4",
    "-i",
    path.resolve(__dirname, "../../assets/audio/bells-of-vesper.mp3"),
    "-filter_complex",
    [
      "[0:v]" + normalize + "[l]",
      "[2:v]" + normalize + "[r]",
      "[1:v][3:v]hstack,scale=out_color_matrix=bt709,format=yuv420p[title]",
      "[l][r]hstack[both]",
      "[title][both]vstack,drawbox=x=958:y=0:w=4:h=ih:color=0x151719:t=fill[v]",
      "[5:a]volume=0.5[score]",
      "[4:a][score]amix=inputs=2:duration=shortest:normalize=0,alimiter=limit=.85:level=0:latency=1,afade=t=out:st=7.7:d=0.6[a]",
    ].join(";"),
    "-map",
    "[v]",
    "-map",
    "[a]",
    "-t",
    String(seconds),
    "-r",
    "30",
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "17",
    "-threads",
    "4",
    "-maxrate",
    "17M",
    "-bufsize",
    "24M",
    "-colorspace",
    "bt709",
    "-color_primaries",
    "bt709",
    "-color_trc",
    "bt709",
    "-c:a",
    "aac",
    "-b:a",
    "208k",
    "-movflags",
    "+faststart",
    "-metadata",
    "title=Attack on Titan Reloaded • Before and After",
    path.resolve(__dirname, "../../offline/comparison.mp4"),
  ]);
  poster();
}
function poster() {
  execFileSync("ffmpeg", [
    ...ff,
    "-i",
    path.resolve(__dirname, "../../offline/comparison.mp4"),
    "-frames:v",
    "1",
    "-vf",
    "scale=1280:-2",
    "-q:v",
    "2",
    path.resolve(__dirname, "../../offline/comparison.jpg"),
  ]);
}
(async () => {
  if (process.argv.includes("--poster")) return poster();
  if (process.argv.includes("--mix")) return combine();
  const browser = await launch(),
    actions = {};
  try {
    // Re-record the original comparison against the archived build. During
    // QA also check today's opening timing against those same inputs.
    for (const edition of [
      "swarm-before",
      "first-physics",
      ...(!board && !capture ? ["pre-guard", "pre-refinement", "current", "before"] : []),
    ])
      await take(browser, edition, actions);
    if (capture) combine();
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
