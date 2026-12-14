// Both sides are offline builds driven through their public controls.
// The camera framing, attack clock and defensive input match across versions.
const { launch, play, dir } = require("../tests/helpers/chrome.cjs");
const audio = require("./pcm.cjs");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { spawn, execFileSync } = require("node:child_process");
const path = require("node:path");
const root = path.resolve(__dirname, "../offline");
const temp = (ext) => path.join(dir, "beast-pair" + ext);
const ff = ["-loglevel", "error", "-nostdin", "-y"];
const fps = 60,
  total = 720;
const parts = [
  ["BEFORE", "#ebbf79"],
  ["AFTER", "#92e4ef"],
];
async function slate(page) {
  await page.evaluate((parts) => {
    const sheet = document.createElement("div");
    sheet.style.cssText =
      "position:fixed;top:0;left:0;width:1920px;z-index:200;color:#f5eee0;background:#0d1117;display:grid;grid-template-columns:1fr 1fr";
    for (const label of [
      "Beast Titan   ·   Grip",
      "Throw   ·   Half speed",
      "Rooftop   ·   Same input",
      "J   ·   Strike",
      "67 health",
      "100 health",
    ]) {
      for (const [i, [word, color]] of parts.entries()) {
        if ((i && label === "67 health") || (!i && label === "100 health")) continue;
        const cell = document.createElement("div");
        cell.style.cssText =
          "display:flex;justify-content:space-between;align-items:center;height:120px;border-bottom:4px solid " +
          color +
          ";padding:0 50px;background:linear-gradient(100deg," +
          color +
          "14,transparent);";
        const title = document.createElement("strong");
        title.style.cssText = "color:" + color + ";font:36px Title;letter-spacing:5px";
        title.textContent = word;
        const sub = document.createElement("span");
        sub.style.cssText =
          "font:27px Label;letter-spacing:3px;text-transform:uppercase;white-space:pre;color:#efe6d4";
        sub.textContent = label;
        cell.append(title, sub);
        sheet.append(cell);
      }
    }
    document.body.append(sheet);
    sheet.id = "chapterSlate";
  }, parts);
  await page.screenshot({ path: temp(".png"), clip: { x: 0, y: 0, width: 1920, height: 600 } });
  await page.evaluate(() => document.getElementById("chapterSlate").remove());
}
async function capture(browser, edition) {
  const modern = edition === "current";
  const {
    page: p,
    ctx,
    frame,
    click,
    status,
    done,
  } = await play(browser, {
    width: 1920,
    height: 1080,
    low: false,
    // "current" labels the right-hand take in this historical pair.
    edition: modern ? "pre-guard" : edition,
    record: modern ? 13 : false,
    music: false,
    mute: !modern,
  });
  const key = p.keyboard,
    session = await ctx.newCDPSession(p);
  const pipe = spawn(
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
      "3",
      "-crf",
      "14",
      "-preset",
      "veryfast",
      temp("." + edition + ".mp4"),
    ],
    { stdio: ["pipe", "ignore", "inherit"] },
  );
  const closed = once(pipe, "close");
  let count = 0;
  async function frames(n, speed = 1) {
    for (let i = 0; i < n; i++) {
      await frame(1, (1000 * speed) / fps);
      const clip = { x: count < 120 ? 865 : 0, y: count < 120 ? 24 : 0, width: 960, height: 960, scale: 1 };
      const { data } = await session.send("Page.captureScreenshot", {
        format: "jpeg",
        quality: 96,
        fromSurface: true,
        clip,
      });
      if (!pipe.stdin.write(Buffer.from(data, "base64"))) await once(pipe.stdin, "drain");
      count++;
    }
  }
  try {
    if (modern) await slate(p);
    await click("#hunt");
    await click("#faces button:nth-child(6)");
    const hidden = await p.addStyleTag({ content: "#menu,#scrim,#toolbar,#gallery{opacity:0!important}" });
    await frames(120);
    await p.setViewportSize({ width: 960, height: 960 });
    await key.press("i");
    await key.press("3");
    await frames(312, 0.5);
    await key.press("Escape");
    await hidden.evaluate((node) => node.remove());
    await click("#start");
    await frames(194);
    assert.match(await p.textContent("#warning"), modern ? /Parry/ : /Dodge/);
    await key.press("j");
    await frames(94);
    const r = await status();
    console.log(edition, r.lock, r.health + " HP", r.score + " pts", count + " frames");
    assert.equal(+r.health, modern ? 100 : 67);
    assert.equal(r.score, modern ? 150 : 0);
    assert.equal(count, total);
    if (modern) await audio(p, total - 156, temp(".pcm"), 1, fps);
  } finally {
    pipe.stdin.end();
    const [result] = await closed;
    await done();
    assert.equal(result, 0);
  }
}
function finish() {
  const header = "if(lt(n,120),0,if(lt(n,432),120,if(lt(n,623),240,if(lt(n,655),360,480))))";
  const mix = [
    "[0:v][1:v]hstack=inputs=2,drawbox=x=959:y=0:w=2:h=ih:color=0x14181c:t=fill[games]",
    "[2:v]format=yuv420p,crop=1920:120:0:'" + header + "'[labels]",
    "[labels][games]vstack=inputs=2:shortest=1,setsar=1[v]",
    "[3:a]adelay=2600:all=1,volume=1.31[effects]",
    "[4:a]aresample=44100,volume=.475,afade=t=in:d=0.22[opening]",
    "[effects][opening]amix=inputs=2:duration=first:normalize=0,alimiter=limit=.76:level=0:latency=1,afade=t=out:st=11.24:d=0.75[a]",
  ];
  const video = path.join(root, "beast-comparison.mp4");
  execFileSync("ffmpeg", [
    ...ff,
    "-i",
    temp(".pre-elderwood.mp4"),
    "-i",
    temp(".current.mp4"),
    "-loop",
    "1",
    "-framerate",
    String(fps),
    "-i",
    temp(".png"),
    "-f",
    "s16le",
    "-ar",
    "44100",
    "-ac",
    "2",
    "-i",
    temp(".pcm"),
    "-ss",
    "21.56",
    "-i",
    path.join(root, "../assets/audio/bells-of-vesper.mp3"),
    "-filter_complex",
    mix.join(";"),
    "-map",
    "[v]",
    "-map",
    "[a]",
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "19",
    "-threads",
    "5",
    "-pix_fmt",
    "yuv420p",
    "-colorspace",
    "bt709",
    "-color_trc",
    "bt709",
    "-color_primaries",
    "bt709",
    "-c:a",
    "aac",
    "-b:a",
    "224k",
    "-t",
    "12",
    "-movflags",
    "+faststart",
    video,
  ]);
  execFileSync("ffmpeg", [
    ...ff,
    "-ss",
    "0.81",
    "-i",
    video,
    "-frames:v",
    "1",
    "-q:v",
    "2",
    path.join(root, "beast-comparison.jpg"),
  ]);
}
(async () => {
  if (!process.argv.includes("--mix")) {
    const b = await launch();
    try {
      for (const edition of ["pre-elderwood", "current"]) await capture(b, edition);
    } finally {
      await b.close();
    }
  }
  finish();
})().catch((error) => {
  console.error(error.stack.slice(0, 1400));
  process.exitCode = 1;
});
