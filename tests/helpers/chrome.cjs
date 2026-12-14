const { chromium } = require("playwright");
const path = require("node:path"),
  fs = require("node:fs"),
  os = require("node:os");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const offline = path.resolve(__dirname, "../../offline");
const url = pathToFileURL(
  path.join(offline, process.argv.includes("--personal") ? "personal.html" : "index.html"),
).href;
const dir = process.env.SHOTS || path.join(os.tmpdir(), "aot-reloaded-qa");
fs.mkdirSync(dir, { recursive: true });
async function launch() {
  return chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
}
// Control animation time only. All actions go through the game's public buttons,
// mouse, keyboard or touch inputs, and observations come from the visible HUD.
function clock() {
  let now = 1000,
    next = 1,
    queue = new Map();
  Object.defineProperty(performance, "now", { configurable: true, value: () => now });
  window.requestAnimationFrame = (callback) => {
    queue.set(next, callback);
    return next++;
  };
  window.cancelAnimationFrame = (id) => queue.delete(id);
  window.advance = (frames = 1, step = 1000 / 60) => {
    for (let i = 0; i < frames; i++) {
      now += step;
      let old = queue;
      queue = new Map();
      for (let fn of old.values()) fn(now);
    }
  };
}
async function play(
  browser,
  {
    width = 960,
    height = 600,
    touch = false,
    deterministic = true,
    low = true,
    mute = true,
    music = true,
    reduce = false,
    record = false,
    edition = "current",
  } = {},
) {
  const storage = {
    current: "2",
    "pre-refinement": "2",
    "pre-guard": "2",
    "pre-elderwood": "2",
    "first-moves": "2",
    "first-physics": "2",
    before: "seven",
    "swarm-before": "swarmdemo",
  }[edition];
  assert(storage, "unknown build");
  let ctx = await browser.newContext({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    offline: true,
  });
  let page = await ctx.newPage(),
    errors = [];
  page.setDefaultTimeout(20000);
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message.slice(0, 230));
  });
  page.on("console", (m) => {
    if (m.type() === "error" || /GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text())) {
      errors.push(m.text().slice(0, 220));
      console.error(errors.at(-1));
    }
  });
  if (deterministic) await page.addInitScript(clock);
  if (record)
    await page.addInitScript(
      (seconds) => {
        // Render the actual Web Audio events against exactly the same clock
        // as the captured frames, without recording the system or microphone.
        window.AudioContext = class {
          constructor() {
            const ctx = (window.mixdown = new OfflineAudioContext(2, Math.ceil(44100 * seconds), 44100));
            return new Proxy(ctx, {
              get(target, key) {
                if (key === "currentTime") return (performance.now() - 1000) / 1000;
                if (key === "state") return "running";
                const value = Reflect.get(target, key, target);
                return typeof value === "function" ? value.bind(target) : value;
              },
            });
          }
        };
      },
      typeof record === "number" ? record : 120,
    );
  await page.addInitScript(
    ({ key, opts }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(opts));
    },
    {
      key: "bellfall." + storage + ".settings",
      opts: { quality: low ? 2 : 0, mute, music, reduced: reduce, hints: true },
    },
  );
  const ready = async () => {
    await page.waitForSelector("body[data-ready]", { state: "attached" });
    await page.evaluate(() => document.fonts.ready);
  };
  await page.goto(
    edition === "current" ? url : pathToFileURL(path.resolve(offline, edition, "index.html")).href,
  );
  await ready();
  const box = async (s) => {
    const r = await page.locator(s).boundingBox();
    assert(r, s + " is hidden");
    assert(
      r.x >= -1 && r.y >= -1 && r.x + r.width <= width + 1 && r.y + r.height <= height + 1,
      s + " does not fit " + JSON.stringify(r),
    );
    return [r.x + r.width / 2, r.y + r.height / 2];
  };
  const click = async (s) => {
    let p = await box(s);
    if (touch) await page.touchscreen.tap(...p);
    else await page.mouse.click(...p);
  };
  const frame = (n = 1, ms = 1000 / 60) => page.evaluate(([n, ms]) => window.advance(n, ms), [n, ms]);
  const status = () =>
    page.evaluate(() => {
      let get = (id) => document.getElementById(id).textContent.trim();
      return {
        screen: document.body.dataset.screen,
        heading: get("heading"),
        score: Number(get("score")),
        target: get("targetName"),
        cue: get("cue"),
        on: !document.getElementById("cue").hidden,
        health: get("hp"),
        gas: get("gas"),
        lock: get("lock"),
        objective: get("objective"),
        result: get("result"),
      };
    });
  const shot = (name, kind = "jpg") =>
    page.screenshot({ path: path.join(dir, name + "." + kind), ...(kind === "jpg" ? { quality: 94 } : {}) });
  const done = async () => {
    await ctx.close();
    assert.deepEqual(errors, []);
  };
  const waitCue = (name, n, step = 80) =>
    page.evaluate(
      ({ name, n, step }) => {
        for (let i = 0; i < n; i++) {
          let cue = document.querySelector("#cue");
          if (document.body.dataset.screen !== "play") return document.querySelector("#heading").textContent;
          if (!cue.hidden && cue.textContent.includes(name)) return true;
          window.advance(1, step);
        }
        return false;
      },
      { name, n, step },
    );
  const waitOpening = (step = 1000 / 15) =>
    page.evaluate((step) => {
      for (let i = 0; i < 280; i++) {
        if (document.body.dataset.screen !== "play") return document.querySelector("#heading").textContent;
        if (document.querySelector("#danger.urgent:not([hidden]), #danger.gold:not([hidden])"))
          return "dodge";
        if (document.querySelector("#cue.on:not([hidden])")) return true;
        window.advance(1, step);
      }
      return false;
    }, step);
  return { page, ctx, box, click, frame, status, shot, done, waitCue, waitOpening, ready, errors };
}
async function fingersFor(ctx, p, box) {
  const cdp = await ctx.newCDPSession(p);
  const fingers = new Map();
  async function touch(id, key, type = "touchStart") {
    let [x, y] = Array.isArray(key) ? key : await box(key);
    fingers.set(id, { id, x, y, radiusX: 4, radiusY: 4, force: 0.9 });
    await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: [...fingers.values()] });
  }
  async function release(id) {
    // CDP expects the contacts ending now. Sending the remaining contacts
    // would release the Hook finger every time Strike is lifted.
    const released = fingers.get(id);
    assert.ok(released);
    fingers.delete(id);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [released] });
  }
  return { touch, release };
}
module.exports = { fingersFor, launch, play, dir, url, clock };
