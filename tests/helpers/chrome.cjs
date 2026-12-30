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
let castPage;
async function castFixture() {
  if (!castPage) {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "aot-cast-")), "index.html");
    process.once("exit", () => {
      fs.rmSync(file, { force: true });
      fs.rmdirSync(path.dirname(file));
    });
    fs.writeFileSync(file, await require("../../scripts/build.cjs")());
    castPage = pathToFileURL(file).href;
  }
  return castPage;
}
// Chromium on managed Linux may forbid file: navigation. Fulfill the single
// document inside the offline context. No server or asset routing is needed.
async function fixtureURL(page, entry) {
  if (entry.protocol !== "file:" || process.platform !== "linux") return entry.href;
  const fixture = "http://127.0.0.1:4173/offline/index.html";
  await page.route(fixture, (route) =>
    route.fulfill({ path: require("node:url").fileURLToPath(entry), contentType: "text/html" }),
  );
  return fixture + entry.hash;
}
async function launch() {
  const systemChromium = !process.env.CHROME_CHANNEL && fs.existsSync("/usr/bin/chromium");
  return chromium.launch({
    headless: true,
    ...(systemChromium
      ? { executablePath: "/usr/bin/chromium" }
      : {
          channel:
            process.env.CHROME_CHANNEL || (fs.existsSync(chromium.executablePath()) ? "chromium" : "chrome"),
        }),
    args: ["--enable-unsafe-swiftshader"],
  });
}
// Install before navigation, including reloads. Simulate ownership in this
// document only. Neither the first request nor retries reach the OS cursor.
async function isolatedContext(browser, options) {
  // Keep CSS layout, inputs and the whole simulation intact on software GL.
  const deviceScaleFactor = Number(process.env.QA_PIXEL_RATIO || 1);
  const ctx = await browser.newContext({ deviceScaleFactor, ...options });
  await ctx.addInitScript(() => {
    let owner = null;
    Object.defineProperty(document, "pointerLockElement", { get: () => owner });
    const change = (next) => {
      if (owner === next) return;
      owner = next;
      queueMicrotask(() => document.dispatchEvent(new Event("pointerlockchange")));
    };
    Element.prototype.requestPointerLock = async function () {
      change(this);
    };
    document.exitPointerLock = () => change(null);
    // Locked mouse presses reach the canvas even over a HUD button.
    for (const type of ["mousedown", "mouseup", "click"]) {
      window.addEventListener(
        type,
        (event) => {
          if (!owner || event.target === owner || event.pointerType === "touch") return;
          event.stopImmediatePropagation();
          event.preventDefault();
          owner.dispatchEvent(new MouseEvent(type, event));
        },
        true,
      );
    }
  });
  return ctx;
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
// Use the current pointer position so a click cannot inject an aim change.
async function pressMouse(page, { button = "left", power = false } = {}) {
  if (power) await page.keyboard.down("Shift");
  await page.mouse.down({ button });
  await page.mouse.up({ button });
  if (power) await page.keyboard.up("Shift");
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
    localSite = null,
    landing = false,
    fullCast = false,
    assisted,
  } = {},
) {
  const storage = {
    current: "2",
    "pre-refinement": "2",
    "motion-baseline": "2",
    "pre-guard": "2",
    "pre-elderwood": "2",
    "first-moves": "2",
    "first-physics": "2",
    before: "seven",
    "swarm-before": "swarmdemo",
  }[edition];
  assert(storage, "unknown build");
  let ctx = await isolatedContext(browser, {
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    offline: !localSite,
  });
  let page = await ctx.newPage(),
    errors = [];
  page.setDefaultTimeout(Number(process.env.QA_TIMEOUT_MS || 20000));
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
      opts: { quality: low ? 2 : 0, mute, music, reduced: reduce, hints: true, assisted },
    },
  );
  const ready = async () => {
    await page.waitForSelector("body[data-ready]", { state: "attached" });
    await page.evaluate(() => document.fonts.ready);
  };
  const entry = new URL(
    (fullCast ? await castFixture() : localSite) ??
      (edition === "current" ? url : pathToFileURL(path.resolve(offline, edition, "index.html")).href),
  );
  // Existing arcade fixtures start at their mode picker. Title and
  // campaign tests exercise the actual fresh-player entry point.
  if (!landing && !entry.hash && edition === "current") entry.hash = "arcade";
  await page.goto(await fixtureURL(page, entry));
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
  // React to the exposed reticle and line state using each device's real
  // controls. A held trigger no longer fires again after a miss or kill.
  const waitOpening = async (step = 1000 / 15, controls) => {
    let moving = false;
    if (controls) await frame(1, step);
    for (let n = 0; n < 90; n++) {
      const result = await page.evaluate(
        ({ step, pilot, moving, analog }) => {
          for (let i = 0; i < 280; i++) {
            if (document.body.dataset.screen !== "play")
              return document.querySelector("#heading").textContent;
            if (document.querySelector("#danger.urgent:not([hidden]), #danger.gold:not([hidden])"))
              return "dodge";
            if (document.querySelector("#cue.on:not([hidden])")) return true;
            if (pilot) {
              const line = document.querySelector("#lock").dataset.line;
              if (line === "release") return "release";
              if (line === "open") {
                if (document.querySelector("#reticle").dataset.hook === "titan") return "shoot";
                const marker = document.querySelector("#trailMarker:not([hidden])");
                if (marker) {
                  const r = marker.getBoundingClientRect();
                  const dx = r.left + r.width / 2 - innerWidth / 2;
                  const dy = r.top + r.height / 2 - innerHeight / 2;
                  const angle = marker.classList.contains("finding")
                    ? analog
                      ? 0.185
                      : 0.135
                    : analog
                      ? 0.49
                      : 0.29;
                  const scale = angle / Math.max(1, Math.hypot(dx, dy));
                  return { dx: dx * scale, dy: dy * scale };
                }
                const cue = document.querySelector("#cue:not([hidden])");
                if (cue?.textContent.includes("Dive into range")) return "dive";
                if (!moving) return "move";
                if (i === 12) return "coast";
              }
            }
            window.advance(1, step);
          }
          return false;
        },
        { step, pilot: !!controls, moving, analog: !!controls?.look },
      );
      if (moving) {
        await controls.move(false);
        moving = false;
      }
      if (result?.dx !== undefined) {
        // Steer by the same onscreen arrow the player sees between kills.
        if (controls.look) await controls.look(result.dx, result.dy);
        else
          await page.evaluate(({ dx, dy }) => {
            document.getElementById("game").dispatchEvent(
              new MouseEvent("mousemove", {
                bubbles: true,
                movementX: Math.round(dx / 0.0031),
                movementY: Math.round(dy / 0.0031),
              }),
            );
          }, result);
        if (!controls.look) await frame(3);
      } else if (result === "release") {
        await controls.hook(false);
      } else if (result === "move") {
        await controls.move(true);
        moving = true;
      } else if (result === "dive") {
        await controls.dive?.(true);
        await frame(Math.ceil(320 / step), step);
        await controls.dive?.(false);
      } else if (result === "coast") {
        await frame(5, step);
      } else if (result === "shoot") {
        await controls.hook(true);
      } else return result;
      await frame(1, step);
    }
    throw Error("No opening after re-aiming: " + JSON.stringify(await status()));
  };
  const keys = {
    hook: (on) => page.keyboard[on ? "down" : "up"]("Space"),
    async dive(on) {
      if (on) await page.keyboard.down("s");
      await page.mouse[on ? "down" : "up"]({ button: "right" });
      if (!on) await page.keyboard.up("s");
    },
    async move(on) {
      await page.keyboard[on ? "down" : "up"]("w");
      await page.mouse[on ? "down" : "up"]({ button: "right" });
    },
  };
  return { page, ctx, box, click, frame, status, shot, done, waitCue, waitOpening, keys, ready, errors };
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
  const move = async (on) => {
    if (on) {
      const [x, y] = await box("#pad");
      await touch(30, [x, y]);
      await touch(30, [x, y - 43], "touchMove");
      await touch(31, "#tJump");
    } else {
      await release(31);
      await release(30);
    }
  };
  async function look(dx, dy) {
    const { width, height } = p.viewportSize();
    const scale = Math.max(315, Math.min(width, height)) / 3.15;
    await touch(32, [width / 2, height / 2]);
    await touch(32, [width / 2 + dx * scale, height / 2 + dy * scale], "touchMove");
    await release(32);
  }
  return { touch, release, move, look };
}
module.exports = { fixtureURL, fingersFor, pressMouse, launch, isolatedContext, play, dir, url, clock };
