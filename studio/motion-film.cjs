// Capture the saved first physics edition and the saved first scout moves.
// Every shot runs in the real game. Only the captions and editing are external.
const { launch, play, dir } = require("../tests/helpers/chrome.cjs");
const audio = require("./pcm.cjs");
const { once } = require("node:events");
const { spawn, execFileSync } = require("node:child_process");
const path = require("node:path");
const assert = require("node:assert/strict");
const board = process.argv.includes("--board"),
  fps = 30;
const file = (name) => path.join(dir, "motion-" + name);
const dest = (name) => path.resolve(__dirname, "../offline", name);
const ff = ["-hide_banner", "-loglevel", "error", "-y"];
const length = [192, 144, 96, 96, 96, 120, 120, 96, 144];
const duration = length.reduce((n, x) => n + x, 0) / fps;
const codec = [
  "-c:v",
  "libx264",
  "-preset",
  "medium",
  "-crf",
  "17",
  "-threads",
  "5",
  "-maxrate",
  "17400k",
  "-bufsize",
  "25000k",
  "-colorspace",
  "bt709",
  "-color_range",
  "tv",
  "-color_primaries",
  "bt709",
  "-color_trc",
  "bt709",
];
function encoder(name) {
  if (board) return { finish: async () => {} };
  const enc = spawn(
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
      ...codec,
      file(name + ".mp4"),
    ],
    { stdio: ["pipe", "ignore", "inherit"] },
  );
  const closed = once(enc, "close");
  return {
    async push(data) {
      if (!enc.stdin.write(Buffer.from(data, "base64"))) await once(enc.stdin, "drain");
    },
    async finish() {
      enc.stdin.end();
      assert.equal((await closed)[0], 0);
    },
  };
}
function mix() {
  const fs = require("node:fs");
  fs.writeFileSync(
    file("live.pcm"),
    Buffer.concat(["now", "wide"].map((k) => fs.readFileSync(file(k + ".pcm")))),
  );
  // Keep the second shot sequence intact. Re-encode only the two halves
  // of the opening comparison, then join with the full width game capture.
  execFileSync("ffmpeg", [
    ...ff,
    "-i",
    file("then.mp4"),
    "-i",
    file("now.mp4"),
    "-filter_complex",
    "[0:v][1:v]hstack=inputs=2,drawbox=x=iw/2-2:y=0:w=4:h=ih:color=0x12191f:t=fill",
    ...codec,
    file("pair.mp4"),
  ]);
  require("node:fs").writeFileSync(file("list.txt"), "file 'motion-pair.mp4'\nfile 'motion-wide.mp4'\n");
  execFileSync("ffmpeg", [
    ...ff,
    "-f",
    "concat",
    "-i",
    file("list.txt"),
    "-f",
    "s16le",
    "-ar",
    "44100",
    "-ac",
    "2",
    "-i",
    file("live.pcm"),
    "-ss",
    "64",
    "-i",
    path.resolve(__dirname, "../assets/audio/bells-of-vesper.mp3"),
    "-filter_complex",
    "[2:a]volume=0.5[score];[1:a]volume=1.11[game];[score][game]amix=inputs=2:duration=shortest:normalize=0,alimiter=limit=.84:level=0:latency=1,afade=t=out:st=" +
      (duration - 1) +
      ":d=1[mix]",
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
    "title=Attack on Titan Reloaded • Falling and flying",
    dest("motion.mp4"),
  ]);
  execFileSync("ffmpeg", [
    ...ff,
    "-ss",
    "2.4",
    "-i",
    dest("motion.mp4"),
    "-frames:v",
    "1",
    "-q:v",
    "2",
    dest("motion.jpg"),
  ]);
}
async function record(browser, kind) {
  const old = kind === "then",
    wide = kind === "wide";
  const h = board ? 540 : 1080,
    w = (h * 16) / 9;
  const {
    page: p,
    ctx,
    shot,
    frame,
    done,
    status,
  } = await play(browser, {
    width: wide ? w : w / 2,
    height: h,
    low: false,
    mute: old,
    music: false,
    record: old ? false : duration + 1,
    edition: old ? "first-physics" : "first-moves",
  });
  const cdp = await ctx.newCDPSession(p),
    press = (s) => p.keyboard.press(s);
  async function click(s) {
    const box = await p.locator(s).boundingBox();
    assert(box, s);
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
  let reel = encoder(kind),
    count = 0;
  async function clip(index, tag, label, move) {
    const n = length[index],
      id = old ? 0 : index + 1;
    console.log("Shot", id, (count / fps).toFixed(1), tag, label);
    await p.evaluate(
      ([tag, label]) => {
        const caption = document.querySelector("#take");
        caption.hidden = !tag;
        caption.firstChild.textContent = tag;
        caption.lastChild.textContent = label;
      },
      [tag, label],
    );
    const marks = [0.065, 0.29, 0.43, 0.65, 0.93].map((r) => Math.floor(n * r));
    for (let i = 0; i < n; i++) {
      if (move) await move(i, i / (n - 1));
      await frame(1, 1000 / fps);
      if (board) {
        if (marks.includes(i)) await shot("takes" + String(5 * id + marks.indexOf(i)).padStart(2, "0"));
      } else {
        const { data } = await cdp.send("Page.captureScreenshot", {
          format: "jpeg",
          quality: 96,
          fromSurface: true,
        });
        await reel.push(data);
      }
      count++;
    }
  }
  async function orbit(index, title, angle, end, pitch, tilt, zoom = 1) {
    for (let j = 0; j < zoom; j++) await press("=");
    await p.mouse.move(w * 0.5, h * 0.5);
    await p.mouse.down();
    await clip(index, "Titan   /   " + (index === 1 ? "Bell tower" : "Avenue"), title, async (i, t) => {
      const k = t * t * (3 - 2 * t),
        a = angle + (end - angle) * k,
        v = pitch + (tilt - pitch) * k;
      await p.mouse.move(w * 0.5 + (h * (-0.21 - a)) / 5.61, h * (0.5 + v / (5.61 * 0.62)));
    });
    await p.mouse.up();
  }
  try {
    await click("#inspect");
    await p.addStyleTag({
      content: `
      #gallery>*:not(#turntable){visibility:hidden!important}
      #gallery{background:none}
      *{transition:none!important}
      #take{position:fixed;z-index:400;inset:0 0 auto;pointer-events:none;padding:4.4vh 5.2vh 9vh;background:linear-gradient(#060b11b0,transparent);text-shadow:0 2px 5px #030509;line-height:1;text-transform:uppercase}
      #take span{display:block;letter-spacing:.21em;font:2vh Label,sans-serif;color:${old ? "#f1ca88" : "#9cebf2"};letter-spacing:.18em;white-space:pre}
      #take strong{display:block;margin-top:.45vh;letter-spacing:.018em;font:4.35vh Title,serif;color:#fff5df}
    `,
    });
    await p.evaluate(() => {
      const c = document.createElement("div");
      c.id = "take";
      c.append(document.createElement("span"), document.createElement("strong"));
      document.body.append(c);
    });
    if (!wide) {
      await press("5");
      await press("l");
      await clip(0, "Rooftops   /   ½ speed", old ? "First physics" : "New motion");
      if (!board && !old) await audio(p, count, file("now.pcm"), 0.89, fps);
      return;
    }
    await press("5");
    await press("c");
    await orbit(1, "Catch and slide", -0.15, -0.38, 0.06, -0.066, 1);
    await press("s");
    await press("ArrowRight");
    await press("ArrowRight");
    await press("ArrowRight");
    await press("1");
    await press("5");
    await press("c");
    await orbit(2, "Running stumble", -0.18, 0.12, -0.11, 0.05, 1);
    await press("6");
    await press("4");
    await p.mouse.move(w * 0.5, h * 0.5);
    await p.mouse.down();
    await clip(3, "Scout   /   Full health", "Hard landing", async (i, t) => {
      const a = 0.84 - 1.11 * t * t * (3 - 2 * t);
      await p.mouse.move(w * 0.5 - (h * a) / 5.61, h * (0.5 - 0.027 * Math.sin(t * Math.PI)));
    });
    await p.mouse.up();
    await press("5");
    await p.mouse.move(w * 0.5, h * 0.5);
    await p.mouse.down();
    await clip(4, "Scout   /   Final hit", "Knockdown", async (i, t) => {
      const ease = t * t * (3 - 2 * t);
      await p.mouse.move(w * 0.5 - (h * (0.31 - 0.51 * ease)) / 5.61, h * (0.5 + 0.089 * ease));
    });
    await p.mouse.up();
    await press("l");
    for (const [i, name] of ["Vault", "Crosscut", "Cyclone"].entries()) {
      await press(String(i + 1));
      await clip(5 + i, "Scout   /   ½ speed", "0" + (i + 1) + "   " + name);
    }
    await press("Escape");
    await click("#hunt");
    await click("#faces button:nth-child(2)");
    await click("#start");
    await press("1");
    await clip(8, "", "", async (i) => {
      if (i === 34) await press("2");
    });
    assert.ok((await status()).score > 750, "two successful cuts");
    assert.equal(count + length[0], Math.round(fps * duration));
    if (!board) await audio(p, count, file("wide.pcm"), 0.89, fps);
    console.log(count + length[0], "frames", duration, "seconds");
  } finally {
    await reel.finish();
    await done();
  }
}
(async () => {
  if (process.argv.includes("--mix")) return mix();
  const b = await launch();
  try {
    if (!process.argv.includes("--current")) await record(b, "then");
    await record(b, "now");
    await record(b, "wide");
  } finally {
    await b.close();
  }
  if (!board) mix();
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
