// Record the two standalone builds offline. The same public keys, mouse
// paths and 60 Hz clock drive both. Only the labels are added to the game.
const { launch, play, dir } = require("../tests/helpers/chrome.cjs");
const audio = require("./pcm.cjs");
const { spawn, execFileSync } = require("node:child_process");
const { once } = require("node:events");
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path");
const has = (arg) => process.argv.includes("--" + arg);
const board = has("board"),
  fps = 60,
  beat = 24;
const src = (n) => path.resolve(__dirname, "../offline", n);
const file = (n) => path.join(dir, "flight-" + n);
const ff = ["-y", "-hide_banner", "-loglevel", "error"];
// The movement studies run the same Run and scout controller as a hunt.
// First see a complete move, then watch the three studies in slow motion.
const clips = [
  { id: 3, title: "Cyclone", beats: 5, skip: 6, from: [1.65, 0.1], to: [0.82, 0.1] },
  {
    id: 1,
    title: "Vault  +  Strike",
    beats: 12,
    skip: 6,
    slow: true,
    from: [0.35, 0.055],
    to: [0.47, -0.064],
  },
  { id: 2, title: "Crosscut", beats: 12, skip: 15, slow: true, from: [1.26, 0.192], to: [-1.05, 0.01] },
  { id: 3, title: "Cyclone", beats: 10, skip: 14, slow: true, from: [-0.67, -0.036], to: [-0.39, 0.085] },
  { title: "Rooftop  to  air", beats: 11 },
  { title: "Vault  +  Crosscut", beats: 14, wide: true },
];
const total = clips.reduce((n, c) => n + c.beats * beat, 0),
  duration = total / fps;
const meta = [
  "-colorspace",
  "bt709",
  "-color_range",
  "tv",
  "-color_primaries",
  "bt709",
  "-color_trc",
  "bt709",
];
const h264 = [
  "-c:v",
  "libx264",
  "-threads",
  "5",
  "-preset",
  "medium",
  "-crf",
  "16",
  "-maxrate",
  "21800k",
  "-bufsize",
  "36000k",
  "-g",
  String(fps * 2),
  ...meta,
];
function encoder(name, wide) {
  const proc = spawn(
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
      ...(wide ? h264 : ["-c:v", "libx264", "-preset", "veryfast", "-crf", "12", "-threads", "4", ...meta]),
      file(name + ".mp4"),
    ],
    { stdio: ["pipe", "ignore", "inherit"] },
  );
  const closed = once(proc, "close");
  return {
    async push(jpeg) {
      if (!proc.stdin.write(Buffer.from(jpeg, "base64"))) await once(proc.stdin, "drain");
    },
    async finish() {
      proc.stdin.end();
      assert.equal((await closed)[0], 0);
    },
  };
}
// Use just the revised edition's stereo mix. Pre-roll is cut at the same
// simulation timestamps as the image track. No microphone or system audio.
async function sound(p, frames, sections, name) {
  await audio(p, frames, file(name + "-raw.pcm"), 0.88, fps);
  const pcm = fs.readFileSync(file(name + "-raw.pcm"));
  const block = (4 * 44100) / fps;
  fs.writeFileSync(
    file(name + ".pcm"),
    Buffer.concat(
      sections.map(({ start, n }) => {
        const chunk = pcm.subarray(start * block, (start + n) * block);
        assert.equal(chunk.length, n * block);
        const fade = 420;
        for (let j = 0; j < fade; j++)
          for (let side = 0; side < 2; side++) {
            const a = 4 * j + side * 2,
              z = chunk.length - 4 * (j + 1) + 2 * side;
            chunk.writeInt16LE(Math.round((chunk.readInt16LE(a) * j) / fade), a);
            chunk.writeInt16LE(Math.round((chunk.readInt16LE(z) * j) / fade), z);
          }
        return chunk;
      }),
    ),
  );
}
async function label(p, old) {
  const side = old ? "before" : "after";
  await p.addStyleTag({
    content: `
    #gallery>*:not(#turntable),#hud{visibility:hidden!important}
    #gallery{background:none}
    *{transition:none!important}
    #captions{pointer-events:none;position:fixed;inset:0;overflow:hidden;z-index:500;color:#fff8e9;
      background:linear-gradient(180deg,#081019af,transparent 20%,transparent 79%,#050910cd);
      text-transform:uppercase;text-shadow:0 2px 7px #060b0fba}
    #captions strong{position:absolute;top:4.5vh;${old ? "left" : "right"}:5.1vh;
      padding:0.25vh 1.7vh;border-${old ? "left" : "right"}:0.4vh solid ${old ? "#f1ca88" : "#85eaf0"};
      font:3.38vh/1.03 Title,serif;letter-spacing:.082em}
    #captions div{position:absolute;bottom:4.1vh;left:${old ? "0" : "-100%"};width:200%;white-space:pre;
      display:flex;justify-content:center;align-items:center;gap:2.55vh;
      font:3.18vh/1.14 Title,serif;letter-spacing:.065em}
    #captions em{position:absolute;top:5.1vh;left:${old ? "0" : "-100%"};width:200%;text-align:center;color:#ffe6b8;
      font:2.45vh/1.15 Title,serif;letter-spacing:.105em;text-transform:none}
    #captions b{font-weight:normal}
    #captions span{font:2vh Label,sans-serif;letter-spacing:.19em;color:#f3d7a0;
      padding:0.03vh 0 0.07vh 2.55vh;border-left:1px solid #fff9}
    #captions div:before,#captions div:after{content:"";width:16vh;height:1px;background:linear-gradient(90deg,transparent,#f9dd99b8)}
    #captions div:after{transform:rotate(180deg)}
    #captions i{position:absolute;right:0;inset-block:0;width:3px;background:linear-gradient(transparent 8%,#10151aa8 17%, #10151aa8 70%,transparent 90%);display:${old ? "block" : "none"}}
  `,
  });
  await p.evaluate((side) => {
    const root = document.createElement("aside");
    root.id = "captions";
    root.innerHTML =
      "<i></i><em>Attack on Titan Reloaded</em><strong></strong><div><b></b><span></span></div>";
    root.querySelector("strong").textContent = side;
    document.body.append(root);
  }, side);
}
async function record(browser, name) {
  const old = name === "then",
    wide = name === "wide";
  const height = board ? 648 : 1080,
    width = (height * (wide ? 16 : 8)) / 9;
  const {
    page: p,
    ctx,
    click,
    frame,
    done,
    status,
    shot,
  } = await play(browser, {
    width,
    height,
    low: false,
    mute: old || board,
    music: false,
    record: old || board ? false : duration + 3,
    edition: old ? "first-moves" : "current",
  });
  const press = (k) => p.keyboard.press(k),
    cdp = await ctx.newCDPSession(p);
  const video = board ? null : encoder(name, wide);
  let frames = 0,
    count = 0;
  const sections = [];
  try {
    await p.addStyleTag({ content: "*{transition:none!important}" });
    if (!wide) {
      await click("#inspect");
      await press("6");
      await label(p, old);
    } else {
      await p.addStyleTag({
        content: `
        #live-title{position:fixed;z-index:501;left:50%;top:4.1vh;transform:translateX(-50%);
        pointer-events:none;padding:.55vh 2.4vh;letter-spacing:.11em;
        font:2.36vh/1.15 Title,serif;color:#fff5d8;text-shadow:0 2px 6px #080e14;
        background:linear-gradient(90deg,transparent,#0e131ad1 20%,#0e131ad1 80%,transparent)}
        #live-title em{color:#94eced;font-style:normal}`,
      });
      await p.evaluate(() => {
        const title = document.createElement("aside");
        title.id = "live-title";
        title.innerHTML = "<em>AFTER</em> &nbsp;·&nbsp; SCOUT HUNT";
        document.body.append(title);
      });
    }
    for (const [i, c] of clips.entries()) {
      if (Boolean(c.wide) !== wide) continue;
      if (!wide)
        await p.evaluate(
          ([title, speed]) => {
            document.querySelector("#captions b").textContent = title;
            document.querySelector("#captions span").textContent = speed;
          },
          [c.title, c.slow ? "Half speed" : "Full speed"],
        );
      if (c.id) {
        await press(String(c.id));
        if (i === 1) await press("l");
        assert.equal(await p.locator("#halfSpeed").getAttribute("aria-pressed"), String(!!c.slow));
        assert.equal(
          await p.textContent("#studyName").then((s) => s.toLowerCase()),
          ["", "vault", "crosscut", "cyclone"][c.id],
        );
        await p.mouse.move(width / 2, height / 2);
        await p.mouse.down();
        await frame(c.skip, 1000 / fps);
        frames += c.skip;
      } else {
        if (!wide) await press("Escape");
        await click("#hunt");
        if (wide) await click("#faces button:nth-child(2)");
        await click("#start");
        if (wide) await press("1");
      }
      const n = c.beats * beat;
      sections.push({ start: frames, n });
      console.log(name, i, c.title, (count / fps).toFixed(2), "s", n, "frames", new Date().toISOString());
      const marks = c.marks ?? [0.035, 0.17, 0.26, 0.34, 0.43, 0.51, 0.58, 0.65, 0.72, 0.8, 0.88, 0.97];
      const samples = marks.map((t) => Math.floor(t * n));
      for (let j = 0; j < n; j++) {
        if (c.id) {
          const t = j / (n - 1),
            u = c.id === 2 ? Math.max(0, Math.min(1, (t - 0.36) / 0.41)) : t,
            k = u * u * (3 - 2 * u);
          const at = (l) => c.from[l] + (c.to[l] - c.from[l]) * k;
          await p.mouse.move(
            width / 2 - (Math.min(width, height) * at(0)) / 5.61,
            height / 2 + (Math.min(width, height) * at(1)) / (5.61 * 0.62),
          );
        } else if (wide) {
          if (j === 68) await press("2");
          if (j >= 74 && j <= 108)
            await p.evaluate(
              (opacity) => {
                document.querySelector("#live-title").style.opacity = String(opacity);
              },
              (108 - j) / 34,
            );
          if (j === 150) await p.keyboard.down("Space");
          if (j === 289) await p.keyboard.up("Space");
        } else {
          if (j === 11 || j === 40 || j === 208) await press("j");
          if (j === 84) await p.keyboard.down("Space");
          if (j === 220) await p.keyboard.up("Space");
        }
        await frame(1, 1000 / fps);
        if (board) {
          if (samples.includes(j))
            await shot(name + "-shot-" + i + "-" + String(samples.indexOf(j)).padStart(2, "0"));
        } else {
          const { data } = await cdp.send("Page.captureScreenshot", {
            format: "jpeg",
            quality: 97,
            fromSurface: true,
          });
          await video.push(data);
        }
        count++;
        frames++;
      }
      if (c.id) await p.mouse.up();
      else {
        const s = await status();
        console.log(name, "score", s.score, s.health);
        assert.ok(s.score > (wide ? 750 : 450));
      }
    }
    assert.equal(count, wide ? clips.at(-1).beats * beat : total - clips.at(-1).beats * beat);
    if (!board && !old) await sound(p, frames, sections, name);
  } finally {
    if (video) await video.finish();
    await done();
  }
}

function mix() {
  fs.writeFileSync(
    file("sound.pcm"),
    Buffer.concat(["now", "wide"].map((k) => fs.readFileSync(file(k + ".pcm")))),
  );
  assert.equal(fs.statSync(file("sound.pcm")).size, Math.round(duration * 44100 * 4));
  execFileSync("ffmpeg", [
    ...ff,
    "-i",
    file("then.mp4"),
    "-i",
    file("now.mp4"),
    "-filter_complex",
    "[0:v][1:v]hstack=inputs=2:shortest=1",
    ...h264,
    file("split.mp4"),
  ]);
  fs.writeFileSync(file("video.txt"), "file 'flight-split.mp4'\nfile 'flight-wide.mp4'\n");
  let elapsed = 0;
  const chapters = clips.map((c) => {
    const start = elapsed;
    elapsed += c.beats * beat;
    return (
      "[CHAPTER]\nTIMEBASE=1/" +
      fps +
      "\nSTART=" +
      start +
      "\nEND=" +
      elapsed +
      "\ntitle=" +
      c.title.replace(/  +/g, " ") +
      (c.slow ? " · Half speed" : c.wide ? " · Gameplay" : " · Full speed") +
      "\n"
    );
  });
  fs.writeFileSync(file("chapters.txt"), ";FFMETADATA1\n" + chapters.join(""));
  execFileSync("ffmpeg", [
    ...ff,
    "-f",
    "concat",
    "-i",
    file("video.txt"),
    "-f",
    "s16le",
    "-ar",
    "44100",
    "-ac",
    "2",
    "-i",
    file("sound.pcm"),
    "-ss",
    "64",
    "-i",
    path.resolve(__dirname, "../assets/audio/bells-of-vesper.mp3"),
    "-f",
    "ffmetadata",
    "-i",
    file("chapters.txt"),
    "-map_chapters",
    "3",
    "-filter_complex",
    "[2:a]volume=0.76[score];[1:a]volume=1.65[effects];[score][effects]amix=inputs=2:duration=shortest:normalize=0,alimiter=limit=.78:level=0:latency=1,afade=t=out:st=" +
      (duration - 0.78) +
      ":d=0.78[mix]",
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
    "title=Attack on Titan Reloaded • Scout motion, before and after",
    src("flight-comparison.mp4"),
  ]);
  execFileSync("ffmpeg", [
    ...ff,
    "-ss",
    "3.36",
    "-i",
    src("flight-comparison.mp4"),
    "-frames:v",
    "1",
    "-q:v",
    "2",
    src("flight-comparison.jpg"),
  ]);
}
(async () => {
  if (has("mix")) return mix();
  const b = await launch();
  try {
    if (!has("current") && !has("wide")) await record(b, "then");
    if (!has("old") && !has("wide")) await record(b, "now");
    if (!has("old") && !has("pair")) await record(b, "wide");
  } finally {
    await b.close();
  }
  if (!board && !has("old") && !has("pair") && !has("wide")) mix();
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
