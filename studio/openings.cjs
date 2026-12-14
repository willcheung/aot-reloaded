// Capture the actual offline build. Each row uses one frozen animation
// frame. Rotate the public Inspect view between shots and leave its
// camera, shading, atmosphere and shadows intact.
const { launch, play, dir } = require("../tests/helpers/chrome.cjs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const output = process.argv.includes("--save") ? path.join(__dirname, "../offline") : dir;
const file = (name) => path.join(output, "stance-" + name + ".jpg");

function strip(name, images) {
  const inputs = images.flatMap((image) => ["-i", image]);
  const sources = images.map((_, i) => "[" + i + ":v]").join("");
  execFileSync("ffmpeg", [
    "-nostdin",
    "-v",
    "error",
    "-y",
    ...inputs,
    "-filter_complex",
    sources + "hstack=inputs=" + images.length,
    "-frames:v",
    "1",
    "-pix_fmt",
    "yuvj444p",
    "-q:v",
    "1",
    file(name),
  ]);
}

async function capture(browser, edition = "current") {
  const game = await play(browser, { width: 1760, height: 1100, low: false, edition });
  const { page, click, frame } = game;
  await page.addStyleTag({ content: "*{transition-duration:0s!important}" });
  await click("#hunt");
  await click("#faces button:nth-child(1)");
  await frame(20, 1000 / 30);
  const before = edition !== "current";
  await page.screenshot({ path: file(before ? "raised" : "rooftop"), quality: 97 });
  // Frame both editions at the same viewport coordinates. No scaling or
  // pose-specific edits, so differences in height and reach are visible.
  const crop = path.join(dir, before ? "raised.png" : "low.png");
  await page.screenshot({ path: crop, clip: { x: 718, y: 221, width: 650, height: 704 } });
  if (!before) {
    await click("#swarm");
    await frame(2, 1000 / 30);
    await page.screenshot({ path: file("swarm"), quality: 97 });
  }
  await game.done();
  return crop;
}

async function orbit(browser, width, height, list) {
  const { page, click, frame, done } = await play(browser, { width, height, low: false });
  const press = (key) => page.keyboard.press(key);
  await page.addStyleTag({
    content: "*{transition-duration:0s!important} #gallery,#menu,#scrim,#toolbar {opacity:0!important}",
  });
  await click("#hunt");
  for (const [name, index, w, h, angles] of list) {
    await click("#faces button:nth-child(" + index + ")");
    await frame(2);
    await press("i");
    await frame(11, 1000 / 30);
    await press("Space");
    assert.equal(await page.getAttribute("#holdPose", "aria-label"), "Play animation");
    const images = [];
    let step = 0;
    for (const [to, offset = 0, vertical = 0] of angles) {
      while (step !== to) {
        const dir = Math.sign(to - step);
        await press(dir > 0 ? "a" : "d");
        step += dir;
      }
      await frame(2);
      const image = path.join(dir, "opening-" + name + "-" + to + ".png");
      await page.screenshot({
        path: image,
        clip: { x: (width - w) / 2 + offset, y: (height - h) / 2 + vertical, width: w, height: h },
      });
      images.push(image);
    }
    strip(name, images);
    await press("Escape");
    await frame(1);
  }
  await done();
}

(async () => {
  const browser = await launch();
  try {
    const first = await capture(browser, "pre-refinement");
    const current = await capture(browser);
    strip("side-by-side", [first, current]);
    await orbit(browser, 1460, 1540, [
      [
        "attack",
        1,
        660,
        1230,
        [
          [0, 0, 22],
          [4, 0, 22],
          [16, 0, 22],
        ],
      ],
      [
        "female",
        2,
        660,
        1260,
        [
          [0, 0, 25],
          [-4, 0, 25],
          [-15, 0, 25],
        ],
      ],
      [
        "war",
        5,
        960,
        1320,
        [
          [0, 76, 16],
          [6, 16, 25],
          [16, -81, 6],
        ],
      ],
    ]);
    await orbit(browser, 1680, 1340, [
      [
        "jaw",
        3,
        1500,
        1138,
        [
          [0, 0, 32],
          [-7, 0, 26],
          [-13, 0, 18],
        ],
      ],
    ]);
    console.log("Opening views saved to " + output);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
