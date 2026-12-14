// Capture real frames and audio through the public controls. The clock advances
// by one frame per capture even when encoding is slower than real time.
const { launch, play, dir } = require("../tests/helpers/chrome.cjs");
const { spawn, execFileSync } = require("node:child_process");
const path = require("node:path"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
const { once } = require("node:events");
const fps = 30,
  plan = process.argv.includes("--plan");
const height = plan ? 450 : Number(process.env.VIDEO_HEIGHT || 900),
  width = Math.round((height * 16) / 9);
const args = process.argv.slice(2).filter((t) => !t.startsWith("--"));
const file = (name) => path.join(dir, name);
const ff = ["-hide_banner", "-loglevel", "error", "-y"];
const audio = require("./pcm.cjs");
async function make(b, name) {
  let a = await play(b, {
    width,
    height,
    low: plan,
    mute: false,
    record: name === "swarm" || name === "hunt" ? 144 : 45,
  });
  let { ctx, page: p, click, frame, status, done } = a,
    key = p.keyboard;
  let cdp = await ctx.newCDPSession(p);
  // Keep UI transitions clocked to input. There are no retouched frames.
  await p.addStyleTag({ content: "*{transition-duration:0s!important}" });
  const base = file("capture-" + name);
  let count = 0,
    events = [],
    encoder,
    ended;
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
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-pix_fmt",
        "yuv420p",
        "-crf",
        name === "swarm" ? "20" : "15",
        "-threads",
        "4",
        base + ".video.mp4",
      ],
      { stdio: ["pipe", "ignore", "inherit"] },
    );
    ended = once(encoder, "close");
  }
  const snapshot = async () => {
    if (plan) return;
    const { data } = await cdp.send("Page.captureScreenshot", {
      format: "jpeg",
      quality: 95,
      fromSurface: true,
    });
    if (!encoder.stdin.write(Buffer.from(data, "base64"))) await once(encoder.stdin, "drain");
  };
  const frames = async (n) => {
    if (plan) {
      await frame(n, 1000 / fps);
      count += n;
      return;
    }
    for (let i = 0; i < n; i++) {
      await frame(1, 1000 / fps);
      await snapshot();
      count++;
    }
  };
  const log = (label) => {
    events.push([count, label]);
    console.log(name, (count / fps).toFixed(2), label);
  };
  async function select(i) {
    await click("#faces button:nth-child(" + (i + 1) + ")");
    await p.mouse.move(width * 0.978, height * 0.882);
  }
  // Fly the scout through the visible controls, just as in a normal run.
  // After each release, approach under power until there is a fresh shot.
  function pilot(mouse = false) {
    let pulling = false,
      moving = false,
      run = 0;
    return async (line, shot) => {
      const open = line === "open";
      const pull = !!line && line !== "release" && (pulling || (open && shot === "titan"));
      if (pull !== pulling) {
        if (mouse) await p.mouse[pull ? "down" : "up"]({ button: "right" });
        else await a.keys.hook(pull);
        pulling = pull;
      }
      // A short kick and a long coast keep low targets in sight.
      run = open && !pull ? (run + 1) % 48 : 0;
      const move = run > 0 && run <= 12;
      if (move !== moving) {
        await a.keys.move(move);
        moving = move;
      }
    };
  }
  const back = async () => {
    await key.press("p");
    await click("#quit");
    await frame(0);
  };
  try {
    if (name === "swarm") {
      await frames(23);
      await select(6);
      await frames(33);
      const [originX, originY] = await a.box("#start");
      await click("#start");
      await frames(13);
      await p.waitForFunction(() => !!document.pointerLockElement, null, { polling: 20 });
      log("mouse locked");
      for (let i = 1; i <= 45; i++) {
        const u = (Math.PI * i) / 45;
        await p.mouse.move(originX + 143 * Math.sin(u) ** 2, originY + 21 * Math.sin(u));
        await frames(1);
      }
      await key.press("f");
      await p.waitForFunction(() => !document.pointerLockElement, null, { polling: 20 });
      await frames(8);
      const step = () =>
        p.evaluate(() => {
          const q = document.getElementById("cue");
          return [
            document.body.dataset.screen,
            document.getElementById("targetName").textContent,
            !q.hidden && q.textContent.includes("Strike"),
            q.textContent.includes("✦"),
            document.getElementById("danger").matches(".urgent:not([hidden])"),
            document.getElementById("integrity").textContent,
            document.getElementById("lock").dataset.line,
            document.getElementById("reticle").dataset.hook,
          ];
        });
      let hits = 0,
        perfect = 0;
      for (let wave = 1; wave <= 3; wave++) {
        log("wave " + wave);
        if (wave === 3) {
          await frames(26);
          await key.press("v");
          log("shift");
          await frames(90);
          assert.ok(await p.isHidden("#charge"));
        }
        await p.mouse.move(width * 0.54, height * 0.57);
        const steer = pilot(true);
        let held = 0,
          last = "",
          strength = "";
        for (let i = 0; i < fps * 45; i++) {
          const [screen, target, ready, critical, warning, bell, line, shot] = await step();
          if (screen !== "play") break;
          await steer(line, shot);
          if (target !== last) log((last = target));
          if (strength !== bell) log("bell " + (strength = bell));
          if (ready) {
            held++;
            if ((held >= 5 && critical) || held >= (hits % 4 === 0 ? 8 : 21)) {
              await p.mouse.down();
              await p.mouse.up();
              if (critical) perfect++;
              log((critical ? "perfect " : "strike ") + ++hits);
            }
          } else {
            held = 0;
            if (warning) await key.press("Shift");
          }
          await frames(1);
        }
        await steer();
        const observed = await status();
        log(observed.heading + " " + observed.score + " pts");
        if (wave < 3) {
          assert.equal(observed.heading, "Wave " + wave + " clear");
          await frames(28);
          const choice = wave === 1 ? 1 : 2;
          const box = await a.box("#supply" + choice);
          await p.mouse.move(...box);
          await frames(20);
          await click("#supply" + choice);
          await frames(12);
        } else {
          assert.equal(observed.heading, "Victory");
          assert.ok(perfect > 2);
          log(observed.result);
          await frames(77);
        }
      }
    } else if (name === "hunt") {
      await click("#hunt");
      await frames(32);
      await click("#start");
      await key.press("f");
      await frames(14);
      const steer = pilot();
      let countReady = 0,
        previous = "",
        hits = 0;
      for (let i = 0; i < fps * 135; i++) {
        const s = await p.evaluate(() => {
          let q = document.getElementById("cue");
          return [
            document.body.dataset.screen,
            document.getElementById("targetName").textContent,
            !q.hidden && q.textContent.includes("Strike"),
            q.textContent.includes("✦"),
            document.getElementById("danger").matches(".urgent:not([hidden]), .gold:not([hidden])"),
            document.getElementById("lock").dataset.line,
            document.getElementById("reticle").dataset.hook,
          ];
        });
        if (s[0] === "panel") break;

        await steer(s[5], s[6]);
        if (previous !== s[1]) log((previous = s[1]));
        if (s[2]) {
          countReady++;
          if ((countReady > 4 && s[3]) || countReady === 8) {
            await key.press("j");
            log("strike " + ++hits);
          }
        } else {
          countReady = 0;
          if (s[4]) await key.press("Shift");
        }
        await frames(1);
      }
      await steer();
      log((await status()).result);
      assert.equal((await status()).heading, "Victory");
      await frames(64);
    } else if (name === "forge") {
      await click("#clash");
      await select(4);
      await frames(38);
      log("transform");
      await click("#start");
      await frames(72);
      log("open");
      await key.press("r");
      await frames(13);
      let r = await p.locator("#sketch").boundingBox();
      const at = (x, y) => p.mouse.move(r.x + r.width * x, r.y + r.height * y);
      // A tall thunderbolt, traced by the pointer over 1.5 seconds.
      let lines = [
        [0.57, 0.075],
        [0.25, 0.598],
        [0.47, 0.574],
        [0.362, 0.927],
        [0.76, 0.374],
        [0.539, 0.41],
        [0.57, 0.075],
      ];
      if (process.argv.includes("--star"))
        lines = Array.from({ length: 11 }, (_, i) => [
          0.5 + Math.sin((i * Math.PI) / 5) * (i % 2 ? 0.138 : 0.31),
          0.51 - Math.cos((i * Math.PI) / 5) * (i % 2 ? 0.207 : 0.46),
        ]);
      await at(...lines[0]);
      await p.mouse.down();
      log("drawing");
      for (let i = 1; i < lines.length; i++) {
        let [x0, y0] = lines[i - 1],
          [x, y] = lines[i];
        const n = Math.round(Math.hypot((x - x0) * 1.5, y - y0) * 15);
        for (let j = 1; j <= n; j++) {
          await at(x0 + ((x - x0) * j) / n, y0 + ((y - y0) * j) / n);
          await frames(1);
        }
      }
      await p.mouse.up();
      await frames(19);
      log("equip");
      await click("#imprint");
      await frames(8);
      await key.press("k");
      log("cast");
      await frames(73);
      assert.ok((await status()).score > 0);
      log("switch");
      await key.press("1");
      await key.down("c");
      await frames(40);
      await key.up("c");
      await key.down("Space");
      await frames(66);
      await key.up("Space");
      log("follow-up");
      await frames(29);
    } else if (name === "moves") {
      await click("#clash");
      for (let id of [1, 2, 5, 0, 3, 6]) {
        if (id === 0) {
          await click("#prevRival");
          await click("#prevRival");
        }
        await select(id);
        if (id === 5) {
          await click("#nextRival");
          await click("#nextRival");
        }
        if (id === 2 || id === 5 || id === 6) await click("#dayTime");
        log("choose " + id);
        await frames(20);
        await click("#start");
        if (id === 5) {
          await key.down("s");
          await key.press("Shift");
          await frames(22);
          await key.up("s");
        } else {
          await key.down("w");
          await frames(id === 6 ? 4 : 28);
        }
        await key.press("k");
        log("power " + id);
        if (id === 5 || id === 6) await key.up("w");
        await frames(40);
        await key.up("w");
        await frames(32);
        const { score } = await status();
        assert.ok(score > 0, "The filmed move must make contact");
        log("score " + score);
        await back();
      }
    } else if (name === "faces") {
      await click("#inspect");
      await frames(2);
      for (let i = 0; i < 7; i++) {
        if (i) await click("#studyRight");
        else {
          await click("#portrait");
          await frames(16);
        }
        log("face " + i);
        await p.mouse.move(width * 0.47, height * 0.52);
        await p.mouse.down();
        for (let j = 0; j < 36; j++) {
          await p.mouse.move(width * (0.47 + (j / 36) * 0.067), height * 0.52);
          await frames(1);
        }
        await p.mouse.up();
      }
    }
    log("end");
    if (!plan) {
      encoder.stdin.end();
      assert.equal((await ended)[0], 0);
      await audio(p, count, base + ".pcm", name === "swarm" ? 0.82 : 1);
      execFileSync("ffmpeg", [
        ...ff,
        "-i",
        base + ".video.mp4",
        "-f",
        "s16le",
        "-ar",
        "44100",
        "-ac",
        "2",
        "-i",
        base + ".pcm",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        "-shortest",
        base + ".mp4",
      ]);
      fs.writeFileSync(base + ".json", JSON.stringify(events));
      fs.unlinkSync(base + ".pcm");
      fs.unlinkSync(base + ".video.mp4");
      if (name === "swarm") require("./swarm-video.cjs")(base + ".mp4");
      console.log("Captured", base + ".mp4");
    }
    await done();
  } finally {
    if (encoder && !encoder.stdin.writableEnded) encoder.stdin.end();
  }
}
(async () => {
  const b = await launch();
  try {
    for (let name of args.length ? args : ["hunt", "forge", "moves"]) await make(b, name);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(String(e.stack).slice(0, 820));
  process.exitCode = 1;
});
