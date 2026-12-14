// Private gameplay reel. Every shot uses the standalone game and its public
// inputs. Hold the simulation clock to 60 Hz even when exporting at 1080p.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { once } = require("node:events");
const { spawn, execFileSync } = require("node:child_process");
const { launch, play, dir } = require("../tests/helpers/chrome.cjs");
const audio = require("./pcm.cjs");
const fps = 60,
  plan = process.argv.includes("--plan");
const root = path.resolve(__dirname, "../offline");
const height = plan ? 540 : 1080,
  width = (height * 16) / 9;
module.exports = async function recordGame(
  { name, edition = "current", musicAt = 36.78, poster = 53, duration = 50 },
  playScenes,
) {
  const file = (ext) => path.join(dir, name + ext);
  const ff = ["-nostdin", "-hide_banner", "-loglevel", "error", "-y"];
  function finish(count) {
    const end = count / fps;
    // Keep one uninterrupted phrase across the cuts. The mix includes only the
    // supplied audio and the sound events scheduled in these exact frames.
    execFileSync("ffmpeg", [
      ...ff,
      "-i",
      file(".silent.mp4"),
      "-f",
      "s16le",
      "-ar",
      "44100",
      "-ac",
      "2",
      "-i",
      file(".pcm"),
      "-ss",
      String(musicAt),
      "-i",
      path.join(root, "../assets/audio/bells-of-vesper.mp3"),
      "-filter_complex",
      `[2:a]aresample=44100,volume=0.31,afade=t=in:d=0.28[m];[1:a]volume=1.05[fx];[fx][m]amix=inputs=2:duration=first:normalize=0,alimiter=limit=.76:level=0:latency=1,afade=t=out:st=${end - 1.18}:d=1.16[a]`,
      "-map",
      "0:v",
      "-map",
      "[a]",
      "-c:v",
      "copy",
      "-c:a",
      "aac",
      "-b:a",
      "224k",
      "-movflags",
      "+faststart",
      file(".mp4"),
    ]);
    fs.copyFileSync(file(".mp4"), path.join(root, name + ".mp4"));
  }
  async function capture(browser) {
    const {
      ctx,
      page: p,
      frame,
      click,
      status,
      done,
    } = await play(browser, {
      width,
      height,
      low: false,
      mute: false,
      music: false,
      record: duration,
      edition,
    });
    const cdp = await ctx.newCDPSession(p),
      k = p.keyboard;
    await p.addStyleTag({ content: "*{transition-duration:0s!important}" });
    let encoder,
      closed,
      count = 0;
    if (!plan) {
      encoder = spawn(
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
          "-an",
          "-vf",
          "scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p",
          "-colorspace",
          "bt709",
          "-color_primaries",
          "bt709",
          "-color_trc",
          "bt709",
          "-c:v",
          "libx264",
          "-threads",
          "4",
          "-preset",
          "medium",
          "-crf",
          "18",
          file(".silent.mp4"),
        ],
        { stdio: ["pipe", "ignore", "inherit"] },
      );
      closed = once(encoder, "close");
    }
    const log = (...words) => console.log((count / fps).toFixed(3), ...words);
    async function frames(n) {
      for (let i = 0; i < n;) {
        const sz = plan ? Math.min(n - i, 12 - (count % 12)) : 1;
        await frame(sz, 1000 / fps);
        i += sz;
        count += sz;
        if (plan && count % 12) continue;
        const { data } = await cdp.send("Page.captureScreenshot", {
          format: "jpeg",
          quality: plan ? 86 : 96,
          fromSurface: true,
        });
        const image = Buffer.from(data, "base64");
        if (plan) fs.writeFileSync(file("-plan" + (count / 12 - 1) + ".jpg"), image);
        else {
          if (count === poster) fs.writeFileSync(path.join(root, name + ".jpg"), image);
          if (!encoder.stdin.write(image)) await once(encoder.stdin, "drain");
        }
      }
    }
    async function menu() {
      await k.press("p");
      await click("#quit");
    }
    async function select(n) {
      await click("#faces button:nth-child(" + n + ")");
      await p.mouse.move(width * 0.92, height * 0.77);
    }
    try {
      await playScenes({ p, k, frames, click, menu, select, log, status, clock: () => count });
      log("end", count);
      if (!plan) {
        encoder.stdin.end();
        assert.equal((await closed)[0], 0);
        await audio(p, count, file(".pcm"), 1, fps);
        finish(count);
      }
    } finally {
      if (encoder && !encoder.stdin.writableEnded) encoder.stdin.end();
      await done();
    }
  }

  const browser = await launch();
  try {
    await capture(browser);
  } finally {
    await browser.close();
  }
};
