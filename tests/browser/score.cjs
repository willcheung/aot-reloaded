const { pressMouse, launch, play, dir } = require("../helpers/chrome.cjs");
const assert = require("node:assert/strict");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

function makeSong() {
  // A local test tone whose exact frequency is absent from the default score.
  const rate = 22050,
    length = rate * 2;
  const data = Buffer.alloc(44 + length * 2);
  data.write("RIFF");
  data.writeUInt32LE(data.length - 8, 4);
  data.write("WAVEfmt ", 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write("data", 36);
  data.writeUInt32LE(length * 2, 40);
  for (let i = 0; i < length; i++)
    data.writeInt16LE(Math.round(8650 * Math.sin((2 * Math.PI * 927 * i) / rate)), 44 + 2 * i);
  return { name: "test track 927 Hz.wav", mimeType: "audio/wav", buffer: data };
}

const personal = process.argv.includes("--personal");

async function checkOpenings(b) {
  const { page: p, click, frame, done } = await play(b, { mute: false, width: 1152, height: 720 });
  const requests = [];
  p.on("request", (req) => {
    if (!req.url().startsWith("data:")) requests.push(req.url().slice(0, 128));
  });
  // Observe the real compressed stream as it enters the Web Audio mix.
  await p.evaluate(() => {
    const connect = AudioContext.prototype.createMediaElementSource;
    AudioContext.prototype.createMediaElementSource = function (el) {
      const source = connect.call(this, el);
      window.song = el;
      const meter = this.createAnalyser();
      source.connect(meter);
      window.audible = () => {
        const samples = new Float32Array(meter.fftSize);
        meter.getFloatTimeDomainData(samples);
        return samples.some((s) => Math.abs(s) > 0.06);
      };
      return source;
    };
  });
  const wait = (fn, arg) => p.waitForFunction(fn, arg, { polling: 50, timeout: 8000 });
  const position = () => p.evaluate(() => window.song.currentTime);
  await click("#start");
  await frame(2);
  await wait(() => window.song && !song.paused && song.currentTime > 1.75 && audible());
  assert.ok(await p.evaluate(() => song.loop && song.duration > 847 && song.duration < 848));
  await p.keyboard.press("p");
  const first = await position();
  assert.ok(await p.evaluate(() => song.paused));
  await click("#resume");
  await wait((time) => song.currentTime > time + 0.09 && audible(), first);
  await p.keyboard.press("p");
  await click("#preferences");
  await frame();
  await click("#nextOpening");
  assert.match(await p.textContent("#songStatus"), /Opening 2 \/ 9/);
  await click("#resume");
  await click("#resume");
  await wait(() => !song.paused && song.currentTime > 93.68 && audible());
  assert.ok((await position()) < 100);
  await p.keyboard.press("p");
  await click("#restart");
  await wait(() => !song.paused && song.currentTime > 93.8 && audible());
  for (const [number, time] of [
    [3, 183.45],
    [4, 273.59],
    [5, 363.86],
    [6, 453.19],
    [7, 542.79],
    [8, 634.14],
    [9, 757.43],
    [1, 1.54],
  ]) {
    await p.keyboard.press("p");
    await click("#preferences");
    await click("#nextOpening");
    assert.equal(await p.textContent("#songStatus"), "Opening " + number + " / 9");
    await click("#resume");
    await click("#resume");
    await wait((at) => !song.paused && !song.seeking && song.currentTime > at + 0.15 && audible(), time);
    assert.ok((await position()) < time + 7);
  }
  await p.keyboard.press("p");
  await click("#preferences");
  await click("#musicSetting");
  await click("#resume");
  await click("#resume");
  await frame(3);
  assert.ok(await p.evaluate(() => song.paused));
  assert.deepEqual(requests, []);
  await done();
  console.log(
    "OPENINGS · offline stream, pause, resume, all nine chapters, wraparound, restart and music off passed",
  );
}

async function checkFallback(b) {
  const { page: p, click, frame, done } = await play(b, { mute: false, width: 960, height: 540 });
  await p.evaluate(() => {
    const canPlay = HTMLMediaElement.prototype.canPlayType;
    HTMLMediaElement.prototype.canPlayType = function (type) {
      return type.includes("mp4") ? "" : canPlay.call(this, type);
    };
    window.voices = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer?.duration > 100 && this.loop) {
        const meter = this.context.createAnalyser();
        this.connect(meter);
        voices.push(meter);
      }
      return start.apply(this, args);
    };
  });
  await click("#start");
  for (let i = 0; i < 30 && !(await p.evaluate(() => voices.length === 2)); i++) {
    await frame(2, 16);
    await p.waitForTimeout(40);
  }
  await p.waitForFunction(
    () =>
      voices.length === 2 &&
      voices.every((m) => {
        const s = new Float32Array(m.fftSize);
        m.getFloatTimeDomainData(s);
        return s.some((v) => Math.abs(v) > 0.002);
      }),
    null,
    { polling: 50, timeout: 6000 },
  );
  await p.keyboard.press("p");
  await click("#preferences");
  assert.equal(await p.textContent("#songName"), "Bells of Vesper");
  assert.match(await p.textContent("#songStatus"), /AAC unavailable/);
  assert.ok(await p.isHidden("#nextOpening"));
  await done();
  console.log("AAC FALLBACK · unsupported codec, both score layers audible and correct menu state passed");
}

async function capture(b, custom) {
  const { page: p, frame, click, done, ready } = await play(b, { mute: false, record: 18 });
  const files = [];
  p.on("request", (req) => {
    if (!req.url().startsWith("data:")) files.push(req.url().slice(0, 128));
  });
  await click("#settings");
  const read = (id) => p.locator("#" + id).textContent();
  if (personal) {
    assert.match(await read("songName"), /Openings 1–9/);
    await click("#defaultSong");
  } else {
    assert.equal(await read("songStatus"), "Original battle score");
    assert.ok(await p.isHidden("#nextOpening"));
    assert.ok(await p.isDisabled("#defaultSong"));
  }
  assert.match(await read("songName"), /Bells of Vesper/);
  await click("#musicVolume");
  assert.match(await read("musicVolume"), /100%/);
  await p
    .locator("#songFile")
    .setInputFiles({ name: "not music.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("invalid") });
  await p.getByText("Cannot play file", { exact: false }).waitFor({ state: "attached" });
  const upload = async () => {
    const pending = p.waitForEvent("filechooser");
    await click("#chooseSong");
    await (await pending).setFiles(makeSong());
    await p.getByText("This session only").waitFor({ state: "attached" });
  };
  await upload();
  assert.equal(await read("songName"), "test track 927 Hz.wav");
  await click("#defaultSong");
  assert.equal(await read("songName"), "Bells of Vesper");
  if (custom) await upload();
  await click("#resume");
  await click("#start");
  await frame(64, 50);
  await p.keyboard.press("p");
  await frame(60, 50);
  await click("#resume");
  await frame(50, 50);
  await p.keyboard.press("p");
  await click("#preferences");
  await click("#musicSetting");
  await click("#resume");
  await click("#resume");
  await frame(47, 50);
  await p.keyboard.press("p");
  await click("#preferences");
  await click("#musicSetting");
  await click("#resume");
  await click("#resume");
  await frame(20, 50);
  const results = await p.evaluate(async () => {
    const rendered = await window.mixdown.startRendering();
    const x = rendered.getChannelData(0),
      y = rendered.getChannelData(1);
    function at(start, end) {
      let energy = 0,
        cos = 0,
        sin = 0,
        stereo = 0;
      const from = Math.round(start * 44100),
        to = Math.round(end * 44100);
      for (let i = from; i < to; i++) {
        let phase = (i * 2 * Math.PI * 927) / 44100;
        energy += x[i] ** 2;
        cos += x[i] * Math.cos(phase);
        sin += x[i] * Math.sin(phase);
        stereo += (x[i] - y[i]) ** 2;
      }
      return [
        Math.sqrt(energy / (to - from)),
        Math.hypot(cos, sin) / (to - from),
        Math.sqrt(stereo / (to - from)),
      ];
    }
    const pcm = new Int16Array(2 * 44100 * 12);
    let peak = 0;
    for (let i = 0; i < pcm.length / 2; i++) {
      peak = Math.max(peak, Math.abs(x[i]), Math.abs(y[i]));
      pcm[i * 2] = 32767 * x[i];
      pcm[i * 2 + 1] = 32767 * y[i];
    }
    window.renderedAudio = new Uint8Array(pcm.buffer);
    return {
      peak,
      playing: at(1.4, 3.1),
      pause: at(5.2, 6.0),
      resume: at(6.7, 8.46),
      off: at(9.45, 10.64),
      on: at(11.31, 12),
      size: window.renderedAudio.length,
    };
  });
  console.log(
    custom ? "CUSTOM" : "SCORE",
    JSON.stringify(results, (k, v) => (typeof v === "number" ? +v.toFixed(5) : v)),
  );
  if (process.env.AUDITION) {
    const parts = [];
    for (let i = 0; i < results.size; i += 196608) {
      const encoded = await p.evaluate((offset) => {
        let b = window.renderedAudio.subarray(offset, offset + 196608),
          s = "";
        for (let j = 0; j < b.length; j += 8192) s += String.fromCharCode(...b.subarray(j, j + 8192));
        return btoa(s);
      }, i);
      parts.push(Buffer.from(encoded, "base64"));
    }
    execFileSync(
      "ffmpeg",
      [
        "-v",
        "error",
        "-y",
        "-f",
        "s16le",
        "-ar",
        "44100",
        "-ac",
        "2",
        "-i",
        "-",
        path.join(dir, custom ? "local.wav" : "battle.wav"),
      ],
      { input: Buffer.concat(parts) },
    );
  }
  assert.ok(results.peak < 1 && results.peak > 0.15);
  for (const part of ["playing", "resume", "on"]) {
    assert.ok(results[part][0] > 0.021);
    if (custom) assert.ok(results[part][1] > 0.022, part + " missing imported track");
    else assert.ok(results[part][2] > 0.012 && results[part][1] < 0.01, part + " missing stereo score");
  }
  assert.ok(results.pause[0] < 0.005);
  // Bell alerts and footfalls must remain audible with music disabled.
  assert.ok(results.off[0] > 0.003, "effects should still play");
  assert.ok(results.off[1] < 0.003 && results.off[2] < 0.009, "music audible while disabled");
  assert.deepEqual(files, []);
  await p.reload();
  await ready();
  await click("#settings");
  assert.equal(await read("songName"), "Bells of Vesper");
  assert.match(await read("musicVolume"), /100%/);
  await done();
}

async function checkBlades(browser) {
  const { page, click, frame, status, waitCue, done } = await play(browser, {
    width: 800,
    height: 500,
    mute: false,
    music: false,
  });
  // Observe the effects that actually reach Web Audio. Keep the game's
  // normal event queue and audio routing, including the first unlocked hit.
  await page.evaluate(() => {
    const start = AudioBufferSourceNode.prototype.start;
    const clips = [];
    AudioBufferSourceNode.prototype.start = function (...args) {
      const { buffer } = this;
      if (buffer?.sampleRate === 32000 && buffer.length === 10240) clips.push(buffer);
      return start.apply(this, args);
    };
    window.bladeMeter = () =>
      clips.map((clip) => {
        const peak = clip.getChannelData(0).reduce((p, x) => Math.max(p, Math.abs(x)), 0);
        return peak > 0.05 && peak < 1 ? clips.indexOf(clip) : -1;
      });
  });
  const meter = () => page.evaluate(() => window.bladeMeter());
  const key = page.keyboard;
  await click("#hunt");
  await click("#start");
  await frame(2);
  // A click aimed at the Titan now opens a dive. Look into empty air
  // for the miss, then turn back for the manual cable and contact.
  const turn = async (movementX) => {
    await page.evaluate((movementX) => {
      document
        .getElementById("game")
        .dispatchEvent(new MouseEvent("mousemove", { bubbles: true, movementX }));
    }, movementX);
    await frame(2);
  };
  await turn(510);
  assert.notEqual(await page.getAttribute("#reticle", "data-hook"), "titan");
  await pressMouse(page);
  await frame(16, 33);
  assert.equal((await status()).score, 0);
  assert.deepEqual(await meter(), [0], "a missed swing should only play air");
  await turn(-510);
  for (let i = 0; i < 10 && (await page.getAttribute("#reticle", "data-hook")) !== "titan"; i++)
    await frame(1, 33);
  assert.equal(await page.getAttribute("#reticle", "data-hook"), "titan");
  await key.down("Space");
  assert.equal(await waitCue("Strike", 100, 33), true);
  assert.deepEqual(await meter(), [0, 1], "only the steel ready cue should play before a hit");
  await pressMouse(page);
  await frame(12, 33);
  assert.equal((await status()).score, 0, "no score during the draw");
  assert.deepEqual(await meter(), [0, 1], "thrust precedes the steel sweep");
  await frame(38, 33);
  await key.up("Space");
  assert.ok((await status()).score > 0);
  assert.deepEqual(await meter(), [0, 1, 2, 3, 4], "alternate sweep, edge and impact on contact");
  await done();
  console.log("BLADES · swing, cable and hit sounds passed");
}

async function checkBells(browser, defense) {
  const { page, click, frame, done } = await play(browser, {
    width: 960,
    height: 540,
    mute: false,
    music: false,
    record: 32,
  });
  await page.evaluate(() => {
    const start = AudioBufferSourceNode.prototype.start;
    window.rings = [];
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer?.sampleRate === 24000)
        window.rings.push({ frames: this.buffer.length, pitch: this.playbackRate.value });
      return start.apply(this, args);
    };
  });
  if (defense) {
    await click("#swarm");
    await click("#start");
    await frame(298, 80);
    assert.ok(
      await page.evaluate(() => {
        for (let i = 0; i < 120; i++) {
          window.advance(1, 80);
          if (document.querySelector("#hud.breached")) return true;
        }
        return false;
      }),
    );
    await page.keyboard.press("p");
    await frame(20, 80);
    await click("#resume");
  } else {
    await click("#hunt");
    await click("#faces button:nth-child(6)");
    await click("#inspect");
    await click("#fallPose");
    await click("#bellTower");
    await frame(7, 80);
    await click("#holdPose");
    await frame(20, 80);
    await click("#holdPose");
  }
  const drops = () =>
    page.evaluate(() => window.rings.filter(({ frames, pitch }) => frames === 33600 && pitch < 0.73).length);
  assert.equal(await drops(), 0, "a suspended or paused bell cannot sound a landing");
  await frame(88, 60);
  assert.equal(await drops(), 1, "one landing regardless of the number of rebounds");
  const clips = await page.evaluate(() => window.rings);
  const landing = clips.findIndex(({ frames, pitch }) => frames === 33600 && pitch < 0.73);
  assert.ok(
    clips.slice(0, landing).some(({ frames }) => frames === (defense ? 9600 : 26880)),
    "the support should audibly break before the bronze hits the ground",
  );
  await done();
  console.log("BELL ·", defense ? "timber" : "stone", "pause, release and one landing passed");
}

(async () => {
  const b = await launch();
  try {
    if (personal) {
      await checkOpenings(b);
      await checkFallback(b);
    }
    await checkBlades(b);
    await checkBells(b, false);
    await checkBells(b, true);
    await capture(b, false);
    await capture(b, true);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e.stack.slice(0, 850));
  process.exitCode = 1;
});
