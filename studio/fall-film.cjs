// Real inputs, one rendered frame at a time. The first shot is a full
// Scout hunt approach. For close-ups hide the viewer chrome and drag the
// camera around six of its live physics runs.
const { launch, play, dir } = require("../tests/helpers/chrome.cjs");
const audio = require("./pcm.cjs");
const { once } = require("node:events");
const { spawn, execFileSync } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const assert = require("node:assert/strict");

const board = process.argv.includes("--board"),
  fps = 30;
const width = board ? 960 : 1920,
  height = board ? 540 : 1080;
const file = (name) => path.join(dir, name);
const target = path.resolve(__dirname, "../offline/impacts.mp4");
const shots = [
  // Cast, setting, bars, start & end yaw, start & end tilt, zoom taps
  [0, 0, 3, -0.39, 0.1, -0.096, 0.125, 1],
  [3, 1, 2, -0.14, -0.4, 0.097, -0.068, 2],
  [10, 2, 2, -0.24, 0.41, -0.156, 0.007, 1],
  [2, 0, 2, 0.25, -0.15, -0.052, 0.209, 1],
  [1, 0, 1.5, -0.4, -0.16, 0.002, 0.057, 1],
  [6, 0, 3, 0.1, -0.47, -0.116, 0.138, 1],
];
const bar = 48;
const leadBars = 2.5;
const duration = ((leadBars + shots.reduce((total, s) => total + s[2], 0)) * bar) / fps;
const ff = ["-hide_banner", "-loglevel", "error", "-y"];
const video = file("fall-picture.mp4"),
  pcm = file("fall-sound.pcm");
function encode() {
  return spawn(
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
      "scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "18",
      "-threads",
      "5",
      "-maxrate",
      "14700k",
      "-bufsize",
      "21000k",
      "-colorspace",
      "bt709",
      "-color_range",
      "tv",
      "-color_primaries",
      "bt709",
      "-color_trc",
      "bt709",
      video,
    ],
    { stdio: ["pipe", "ignore", "inherit"] },
  );
}
function mix() {
  const source = path.resolve(__dirname, "../assets/audio/bells-of-vesper.mp3");
  execFileSync("ffmpeg", [
    ...ff,
    "-i",
    video,
    "-f",
    "s16le",
    "-ar",
    "44100",
    "-ac",
    "2",
    "-i",
    pcm,
    "-ss",
    "64",
    "-i",
    source,
    "-filter_complex",
    "[2:a]volume=0.54[score];[1:a]volume=1.17[game];[score][game]amix=inputs=2:duration=shortest:normalize=0,alimiter=limit=.84:level=0:latency=1,afade=t=out:st=" +
      (duration - 0.85) +
      ":d=0.85[mix]",
    "-map",
    "0:v",
    "-map",
    "[mix]",
    "-c:v",
    "copy",
    "-c:a",
    "aac",
    "-b:a",
    "224k",
    "-movflags",
    "+faststart",
    "-t",
    String(duration),
    "-metadata",
    "title=Attack on Titan Reloaded • Weight of the Fall",
    target,
  ]);
}
async function capture(b) {
  const {
    page: p,
    ctx,
    frame,
    click,
    shot,
    status,
    done,
  } = await play(b, { width, height, low: false, mute: false, music: false, record: duration + 1 });
  const key = p.keyboard,
    mouse = p.mouse;
  const cdp = await ctx.newCDPSession(p);
  const encoder = board ? null : encode(),
    complete = encoder && once(encoder, "close");
  let count = 0,
    still = 0;
  async function picture(i, n, id) {
    if (board) {
      const marks = [0.04, 0.26, 0.4, 0.62, 0.96].map((t) => Math.floor(n * t));
      if (marks.includes(i)) await shot("cut" + String(still++).padStart(2, "0"));
    } else {
      const { data } = await cdp.send("Page.captureScreenshot", {
        format: "jpeg",
        quality: 96,
        fromSurface: true,
      });
      const bytes = Buffer.from(data, "base64");
      if (id === 0 && i === 38) fs.writeFileSync(path.resolve(__dirname, "../offline/impact.jpg"), bytes);
      if (id === 0 && i === 110) fs.writeFileSync(path.resolve(__dirname, "../offline/aftermath.jpg"), bytes);
      if (id === 3 && i === 82) fs.writeFileSync(path.resolve(__dirname, "../offline/lean.jpg"), bytes);
      if (!encoder.stdin.write(bytes)) await once(encoder.stdin, "drain");
    }
    count++;
  }
  try {
    await click("#hunt");
    await click("#start");
    await key.down("Space");
    let slash = 0;
    const length = leadBars * bar;
    for (let i = 0; i < length; i++) {
      if (!slash && (await status()).on && (await status()).cue.includes("Strike")) {
        await key.press("j");
        slash = i;
      }
      if (slash && i === slash + 10) await key.up("Space");
      await frame(1, 1000 / fps);
      await picture(i, length);
    }
    assert.ok(slash > 0 && (await status()).score > 0);
    console.log("Scout", slash / fps);
    await key.press("p");
    await click("#quit");
    await key.press("i");
    await p.addStyleTag({
      content:
        "#gallery>*:not(#turntable){visibility:hidden!important} #gallery{background:none} *{transition:none!important}",
    });
    let selected = 0,
      swarm = false,
      site = 0;
    for (const [id, next, bars, yaw0, yaw1, pitch0, pitch1, zoom] of shots) {
      if (swarm !== id >= 7) {
        await key.press("s");
        swarm = !swarm;
        selected = Number.parseInt(await p.textContent("#studyIndex"), 10) - 1;
      }
      const max = swarm ? 9 : 7,
        to = swarm ? id - 7 : id;
      while (selected !== to) {
        const way = (to - selected + max) % max > max / 2 ? -1 : 1;
        await key.press(way > 0 ? "ArrowRight" : "ArrowLeft");
        selected = (selected + max + way) % max;
      }
      await key.press("1");
      await key.press("5");
      while (site !== next) {
        await key.press("c");
        site = (site + 1) % 3;
      }
      assert.equal(await p.getAttribute("#fallPose", "aria-pressed"), "true");
      for (let j = 0; j < zoom; j++) await key.press("=");
      const n = bar * bars;
      await mouse.move(width * 0.5, height * 0.5);
      await mouse.down();
      console.log((count / fps).toFixed(1), await p.textContent("#studyName"), site);
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1),
          u = t * t * (3 - 2 * t);
        const yaw = yaw0 + (yaw1 - yaw0) * u,
          pitch = pitch0 + (pitch1 - pitch0) * u;
        await mouse.move(
          width * 0.5 + (height * (-0.21 - yaw)) / 5.61,
          height * (0.5 + pitch / (5.61 * 0.62)),
        );
        await frame(1, 1000 / fps);
        await picture(i, n, id);
      }
      await mouse.up();
    }
    assert.equal(count, duration * fps);
    if (!board) {
      encoder.stdin.end();
      assert.equal((await complete)[0], 0);
      await audio(p, count, pcm, 0.88, fps);
      mix();
      console.log("Mastered", count, target);
    }
  } finally {
    if (encoder && !encoder.stdin.writableEnded) encoder.stdin.end();
    await done();
  }
}
(async () => {
  if (process.argv.includes("--mix")) return mix();
  const b = await launch();
  try {
    await capture(b);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
