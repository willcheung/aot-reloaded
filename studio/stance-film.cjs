// Record two takes of the same input sequence for the local HyperFrames edit.
// The gallery has a 30-degree orbit. The final five seconds have the game HUD.
const { launch, play, dir } = require("../tests/helpers/chrome.cjs");
const audio = require("./pcm.cjs");
const { once } = require("node:events");
const { spawn, execFileSync } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const plan = process.argv.includes("--plan");
const assets = path.join(__dirname, "stances", "assets");
const tmp = (name) => path.join(dir, "stance-" + name);
const size = { width: 960, height: 960 },
  title = { width: 2304, height: 1296 };
const ff = ["-nostdin", "-hide_banner", "-loglevel", "error", "-y"];
const fps = 60,
  total = 14 * fps;
fs.mkdirSync(assets, { recursive: true });
async function capture(b, old, reference) {
  const name = old ? "before" : "after";
  const options = { low: false, edition: old ? "pre-guard" : "pre-refinement", mute: old, music: false };
  let { page, ctx, frame, click, status, done } = await play(b, { ...options, ...title, mute: true });
  let key = page.keyboard,
    cdp = await ctx.newCDPSession(page);
  const write =
    !plan &&
    spawn(
      "ffmpeg",
      [
        ...ff,
        "-f",
        "image2pipe",
        "-framerate",
        String(fps),
        "-vcodec",
        "mjpeg",
        "-i",
        "pipe:0",
        "-vf",
        "scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p",
        "-colorspace",
        "bt709",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709",
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-threads",
        "3",
        "-crf",
        "16",
        "-movflags",
        "+faststart",
        tmp(name + ".mp4"),
      ],
      { stdio: ["pipe", "ignore", "inherit"] },
    );
  const closed = write && once(write, "close");
  let clock = 0;
  async function tick(menu = false) {
    await frame();
    if (
      !plan ||
      clock % 60 === 18 ||
      [0, 149, 150, 151, 269, 270, 419, 420, 421, 539, 540, 541, 652, 675, 719, 809, 839].includes(clock)
    ) {
      const { data } = await cdp.send("Page.captureScreenshot", {
        format: "jpeg",
        quality: 96,
        fromSurface: true,
        clip: {
          ...size,
          x: menu ? 983 : clock < 540 ? 672 : 0,
          y: menu ? 235 : clock < 540 ? 168 : 0,
          scale: 1,
        },
      });
      const jpg = Buffer.from(data, "base64");
      assert.ok(jpg.length > 55000, name + " empty picture at " + clock);
      if (plan) fs.writeFileSync(tmp(name + clock + ".jpg"), jpg);
      else if (!write.stdin.write(jpg)) await once(write.stdin, "drain");
    }
    clock++;
  }
  try {
    await page.addStyleTag({ content: "*{transition-duration:0s!important}" });
    await click("#hunt");
    for (const index of [2, 1]) {
      await click("#faces button:nth-child(" + index + ")");
      const hide = await page.addStyleTag({ content: "#menu,#scrim,#toolbar,#gallery{opacity:0!important}" });
      for (let i = 0; i < 150; i++) await tick(true);
      await key.press("i");
      await key.press("-");
      await page.mouse.move(1032, 626);
      await page.mouse.down();
      for (let i = 0; i < 120; i++) {
        await page.mouse.move(1032 + (1 - Math.cos((Math.PI * i) / 119)) * 64, 626);
        await tick();
      }
      await page.mouse.up();
      await key.press("Escape");
      await hide.evaluate((node) => node.remove());
    }
    assert.equal(clock, 540);
    await done();
    // Start from a fresh square canvas. Resizing a running WebGL context
    // at the cut can leave a blank frame in a screen recording.
    ({ page, ctx, frame, click, status, done } = await play(b, {
      ...options,
      ...size,
      record: !old && !plan ? 6 : false,
    }));
    key = page.keyboard;
    cdp = await ctx.newCDPSession(page);
    await click("#hunt");
    await click("#faces button:first-child");
    await click("#start");
    if ((await status()).lock === "Free look") await key.press("f");
    await key.down("Space");
    let strike = -1,
      first = -1,
      shield = -1,
      score = 0;
    for (let i = 0; i < 300; i++) {
      const hud = await status();
      if (i === 115) {
        assert.ok(hud.on && hud.cue.includes("Strike"));
        strike = i;
        if (!old) assert.equal(i, reference.strike);
        await key.press("j");
      }
      if (first === -1 && hud.score > 0) {
        first = i;
        score = hud.score;
        if (!old) {
          assert.equal(i, reference.first);
          assert.equal(await page.locator("#segments .live").count(), 2);
        }
      }
      if (!old && first !== -1 && shield === -1 && (await page.locator("#segments.guarded").count()))
        shield = i;
      await tick();
    }
    assert.equal(clock, total);
    assert.ok(first > strike && strike > 0);
    if (!old) assert.ok(shield > first);
    const result = {
      strike,
      first,
      score,
      shield,
      health: (await status()).health,
      target: (await status()).target,
    };
    assert.equal(result.target, old ? "Female Titan" : "Attack Titan");
    assert.equal(result.health, old ? "100" : "80");
    console.log(name, result);
    if (!old && !plan) await audio(page, 300, tmp("effects.pcm"), 1, fps);
    return result;
  } finally {
    if (write) {
      write.stdin.end();
      const [code] = await closed;
      assert.equal(code, 0);
    }
    await done();
  }
}
async function main() {
  const browser = await launch();
  try {
    const match = await capture(browser, true);
    await capture(browser, false, match);
  } finally {
    await browser.close();
  }
  if (plan) return;
  // Use one uninterrupted passage of the supplied compilation. Only the
  // right game contributes effects so each cue is heard once.
  execFileSync("ffmpeg", [
    ...ff,
    "-f",
    "s16le",
    "-ar",
    "44100",
    "-ac",
    "2",
    "-i",
    tmp("effects.pcm"),
    "-ss",
    "14.83",
    "-i",
    path.join(__dirname, "../assets/audio/bells-of-vesper.mp3"),
    "-filter_complex",
    "[0:a]adelay=9000:all=1,volume=1.05[fx];[1:a]aresample=44100,volume=0.32,afade=t=in:d=0.23[m];[fx][m]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.75:level=0:latency=1,afade=t=out:st=13:d=1[a]",
    "-map",
    "[a]",
    "-c:a",
    "pcm_s16le",
    path.join(assets, "sound.wav"),
  ]);
  for (const name of ["before.mp4", "after.mp4"]) fs.copyFileSync(tmp(name), path.join(assets, name));
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
