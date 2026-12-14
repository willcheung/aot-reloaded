// Record the same game the visitor can launch. Only the browser UI is hidden.
// Keep the card's 8:5 crop, including on the static reduced-motion poster.
const { launch, play } = require("../../tests/helpers/chrome.cjs");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const path = require("node:path");
const sharp = require("sharp");
const fs = require("node:fs");

const output = (name) => path.join(__dirname, "assets", name);
const step = 1000 / 60;
const plan = process.argv.includes("--plan");

async function capture(browser, name, seconds) {
  const poster = name === "rooftop";
  const trial = name === "race";
  const width = poster ? 1800 : 1200;
  const game = await play(browser, { width, height: (width * 5) / 8, low: false });
  const { page, frame, click } = game;
  const session = await game.ctx.newCDPSession(page);
  const keys = page.keyboard;
  await click(trial ? "#trial" : "#hunt");
  if (!trial) await click("#faces button:first-child");
  await frame(65, step);
  if (!poster) {
    await click("#start");
    await frame(8, step);
    await keys.press("f");
    await keys.down("Space");
    if (trial) await keys.down("w");
  }
  await page.addStyleTag({ content: "body > :not(#game){opacity:0!important}" });
  const encoder =
    !plan &&
    spawn(
      "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-y",
        "-framerate",
        "30",
        "-f",
        "image2pipe",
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
        "3",
        "-crf",
        "15",
        "-movflags",
        "+faststart",
        output(name + ".mp4"),
      ],
      { stdio: ["pipe", "ignore", "inherit"] },
    );
  const finished = encoder && once(encoder, "close");
  let cueFrames = 0;
  let hits = 0;
  for (let i = 0; i < seconds * 30; i++) {
    if (!poster) {
      const ready = await page.evaluate(
        (trial) => !!document.querySelector(trial ? "#cue.gold:not([hidden])" : "#cue.on:not([hidden])"),
        trial,
      );
      cueFrames = ready ? cueFrames + 1 : 0;
      if (cueFrames === 4) {
        await keys.press("j");
        hits++;
      }
    }
    await frame(2, step);
    if (plan && i % 9) continue;
    const { data } = await session.send("Page.captureScreenshot", {
      format: "jpeg",
      quality: 97,
      fromSurface: true,
      ...(poster ? { clip: { x: 600, y: 260, width: 1200, height: 750, scale: 1 } } : {}),
    });
    const bytes = Buffer.from(data, "base64");
    if (poster && i === 0) await sharp(bytes).webp({ quality: 84 }).toFile(output("poster.webp"));
    if (plan) fs.writeFileSync(output(name + "-" + String(i).padStart(3, "0") + ".jpg"), bytes);
    else if (!encoder.stdin.write(bytes)) await once(encoder.stdin, "drain");
  }
  if (encoder) {
    encoder.stdin.end();
    const [code] = await finished;
    if (code) throw Error("FFmpeg exited with " + code);
  }
  console.log(name, hits, "timed inputs", (await game.status()).target);
  await game.done();
}

(async () => {
  const browser = await launch();
  try {
    await capture(browser, "rooftop", 1);
    await capture(browser, "hunt", 4);
    await capture(browser, "race", 3);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
