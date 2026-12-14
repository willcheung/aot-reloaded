// A short character reel from the actual offline viewer. The only CSS change
// hides controls. Every pose and tracking shot is available in Inspect.
const { launch, play, dir } = require("../tests/helpers/chrome.cjs");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { spawn, execFileSync } = require("node:child_process");
const path = require("node:path");
const board = process.argv.includes("--board");
const fps = 30,
  halfBar = 24;
// Actor (0-based), view, half-bars, yaw in/out, pitch in/out, zoom steps
// The cuts follow bars 29–48 of Bells of Vesper at 150 BPM.
const shots = [
  [0, 4, 4, -0.044, 0.047, -0.17, -0.096, 0],
  [3, 2, 2, -0.21, 0.14, 0.057, 0.02, 1],
  [3, 3, 4, 0.87, -0.18, 0.123, -0.12, 2],
  [0, 2, 1, -0.07, 0.086, 0.02, 0.009, 1],
  [0, 3, 2, -0.46, -0.14, -0.12, -0.05, 2],
  [1, 2, 1, -0.17, -0.046, -0.013, 0.017, 1],
  [1, 3, 2, 0.02, 0.33, 0.053, 0.086, 2],
  [2, 2, 1, 0.13, -0.05, -0.106, -0.053, 1],
  [2, 3, 2, -0.41, 0.05, -0.087, -0.17, 1],
  [5, 2, 1, 0.004, -0.07, 0.014, 0.006, 1],
  [5, 3, 2, 0.53, 0.144, -0.069, -0.128, 2],
  [4, 2, 1, 0.122, -0.03, 0.031, 0.012, 1],
  [4, 3, 2, -0.28, -0.59, -0.12, -0.042, 2],
  [6, 2, 1, -0.04, 0.085, -0.03, 0.022, 1],
  [6, 3, 2, 0.41, -0.034, 0.15, 0.012, 2],
  [7, 2, 1, 0.09, -0.074, 0.006, -0.024, 1],
  [7, 3, 2, -1.141, -0.632, 0.003, -0.11, 2],
  [8, 2, 1, -0.178, 0.018, 0.014, 0.041, 1],
  [8, 3, 3, -0.501, 0.184, 0.001, -0.143, 2],
  [3, 4, 5, 0.115, -0.024, -0.047, -0.181, 0],
];
const duration = shots.reduce((t, s) => t + s[2] * halfBar, 0) / fps;
assert.equal(duration, 32);
const output = path.resolve(__dirname, "../offline/strides.mp4");
const source = path.resolve(__dirname, "../assets/audio/bells-of-vesper.mp3");
function createEncoder() {
  return spawn(
    "ffmpeg",
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-f",
      "image2pipe",
      "-framerate",
      String(fps),
      "-vcodec",
      "mjpeg",
      "-i",
      "pipe:0",
      "-ss",
      "44.8",
      "-i",
      source,
      "-t",
      String(duration),
      "-map",
      "0:v",
      "-map",
      "1:a",
      "-vf",
      "scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "17",
      "-threads",
      "4",
      "-colorspace",
      "bt709",
      "-color_range",
      "tv",
      "-color_primaries",
      "bt709",
      "-color_trc",
      "bt709",
      "-af",
      "volume=-3.5dB,afade=t=in:d=0.30,afade=t=out:st=30.9:d=1.1",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-movflags",
      "+faststart",
      "-metadata",
      "title=Attack on Titan Reloaded • The Swarm",
      output,
    ],
    { stdio: ["pipe", "ignore", "inherit"] },
  );
}

async function film(browser) {
  const width = board ? 896 : 1600,
    height = (width * 9) / 16;
  const { page, click, frame, shot, ctx, done } = await play(browser, { width, height, low: false });
  const cdp = await ctx.newCDPSession(page);
  const key = page.keyboard,
    mouse = page.mouse;
  await click("#inspect");
  await frame(3);
  await click("#studySwarm");
  await page.addStyleTag({
    content:
      "#gallery>*:not(#turntable){visibility:hidden!important} #gallery{background:none} *{transition:none!important}",
  });
  const encoder = board ? null : createEncoder();
  const ended = encoder && once(encoder, "close");
  let actor = 0,
    total = 0;
  try {
    for (const [i, [index, mode, blocks, start, end, tilt, finish, steps]] of shots.entries()) {
      const n = blocks * halfBar;
      while (actor !== index) {
        await key.press("ArrowRight");
        actor = (actor + 1) % 9;
      }
      // Group resets the orbit, including when returning from a close-up.
      await key.press("4");
      if (mode !== 4) await key.press(String(mode));
      for (let j = 0; j < steps; j++) await key.press("=");
      const label = await page.textContent("#studyIndex");
      assert.ok(label.startsWith("0" + (index + 1) + " / 09"));
      const id = ["", "", "portrait", "perform", "groupRun"][mode];
      assert.equal(await page.getAttribute("#" + id, "aria-pressed"), "true");
      const initialYaw = mode === 4 ? 0 : 0.107;
      const initialPitch = mode === 4 ? -0.154 : mode === 3 ? 0.032 : 0.013;
      const move = (f) => {
        const u = f * f * (3 - 2 * f);
        return mouse.move(
          width * 0.5 + (height / 5.61) * (initialYaw - start - (end - start) * u),
          height * (0.5 + (tilt - initialPitch + (finish - tilt) * u) / (5.61 * 0.62)),
        );
      };
      // Move the camera with the viewer's normal drag gesture.
      await mouse.move(width / 2, height / 2);
      await mouse.down();
      await move(0);
      await frame(23, 1000 / fps);
      console.log((total / fps).toFixed(1), label, id);
      let prev = -1;
      for (let k = 0; k < n; k++) {
        if (board && k !== 0 && k !== n - 1 && k !== Math.floor(n / 2)) continue;
        await move(k / (n - 1));
        await frame(k - prev, 1000 / fps);
        prev = k;
        if (board) {
          await shot(
            "strides-" + String(i).padStart(2, "0") + "-" + (k === 0 ? "a" : k === n - 1 ? "c" : "b"),
          );
        } else {
          const { data } = await cdp.send("Page.captureScreenshot", {
            format: "jpeg",
            quality: 96,
            fromSurface: true,
          });
          if (!encoder.stdin.write(Buffer.from(data, "base64"))) await once(encoder.stdin, "drain");
        }
      }
      await mouse.up();
      total += n;
    }
    if (board) {
      execFileSync("ffmpeg", [
        "-v",
        "error",
        "-y",
        "-pattern_type",
        "glob",
        "-i",
        path.join(dir, "strides-??-b.jpg"),
        "-vf",
        "scale=320:180,tile=4x5",
        "-frames:v",
        "1",
        "-q:v",
        "2",
        path.join(dir, "board.jpg"),
      ]);
    } else {
      encoder.stdin.end();
      assert.equal((await ended)[0], 0);
      console.log("Wrote", output, total, "frames");
    }
    await done();
  } finally {
    if (encoder && !encoder.stdin.writableEnded) encoder.stdin.end();
  }
}
(async () => {
  const b = await launch();
  try {
    await film(b);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e.stack.slice(0, 1024));
  process.exitCode = 1;
});
