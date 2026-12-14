// Capture the offline Inspect player on its own clock. The detail strip is
// the same fall on the same ticks from two extra steps around the orbit.
const { launch, play, dir } = require("../tests/helpers/chrome.cjs");
const path = require("node:path");
const fs = require("node:fs");
const output = process.argv.includes("--save") ? path.join(__dirname, "../offline") : dir;
const columns = 4,
  width = 380;
// [tick, horizontal centre, vertical centre, crop height] in viewport pixels
const shots = [
  [
    "Attack",
    "3",
    1,
    500,
    [
      [3, 789, 488, 665],
      [21, 706, 460, 791],
      [25, 689, 527, 666],
      [32, 629, 493, 927],
    ],
  ],
  [
    "Tower fall",
    "5",
    1,
    500,
    [
      [3, 714, 514, 869],
      [9, 714, 514, 869],
      [12, 714, 514, 869],
      [16, 714, 514, 869],
    ],
  ],
  [
    "Hand detail",
    "5",
    3,
    392,
    [
      [3, 763, 438, 312],
      [9, 781, 470, 312],
      [12, 802, 505, 312],
      [16, 795, 515, 312],
    ],
  ],
];

async function take(browser, key, angle, height, frames) {
  const { page, click, frame, done } = await play(browser, { width: 1460, height: 980, low: false });
  const press = (k) => page.keyboard.press(k);
  await page.addStyleTag({
    content: "*{transition-duration:0s!important} #gallery,#menu,#scrim,#toolbar {opacity:0!important}",
  });
  await click("#hunt");
  await click("#faces button:nth-child(5)");
  await frame(2);
  await press("i");
  await frame(7, 50);
  await press(key);
  if (key === "5") await press("c");
  for (let j = 0; j < angle; j++) await press("a");
  let prev = 0;
  const images = [];
  for (const [tick, x, y, h] of frames) {
    await frame(tick - prev, 1000 / 15);
    prev = tick;
    const w = Math.round((width * h) / height);
    const clip = { x: Math.round(x - w / 2), y: Math.round(y - h / 2), width: w, height: h };
    images.push((await page.screenshot({ clip })).toString("base64"));
  }
  await done();
  return images;
}

// Hold breathing on the same frame and flip using the public Grip control.
async function inspectHand(browser, page, css) {
  const { page: game, frame, click, done } = await play(browser, { width: 1032, height: 824, low: false });
  await game.addStyleTag({
    content: "*{transition-duration:0s!important} #gallery,#menu,#scrim,#toolbar {opacity:0!important}",
  });
  await click("#hunt");
  await click("#faces button:nth-child(5)");
  await frame(2);
  await game.keyboard.press("i");
  await frame(7, 50);
  await game.keyboard.press("Space");
  const views = [];
  for (const label of ["Front", "Back"]) {
    await game.keyboard.press("4");
    await frame(2, 33);
    const image = await game.screenshot({ clip: { x: 184, y: 62, width: 664, height: 724 } });
    views.push(
      "<div><header>" +
        label +
        '</header><img width="664" height="724" src="data:image/png;base64,' +
        image.toString("base64") +
        '"></div>',
    );
  }
  await done();
  await page.setViewportSize({ width: 1372, height: 810 });
  await page.setContent(
    css +
      "<style>header{height:68px;font-size:28px;letter-spacing:4px}section{gap:8px}</style><section>" +
      views.join("") +
      "</section>",
  );
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ type: "jpeg", path: path.join(output, "hand-detail.jpg"), quality: 97 });
}

(async () => {
  const browser = await launch();
  try {
    const font = fs
      .readFileSync(
        require.resolve("@fontsource/barlow-condensed/files/barlow-condensed-latin-600-normal.woff2"),
      )
      .toString("base64");
    const css = `<style>
      @font-face{font-family:Barlow;src:url(data:font/woff2;base64,${font})}
      *{margin:0;box-sizing:border-box}
      body{background:#12171d;font:600 24px Barlow;color:#ffe1a9;letter-spacing:3px;padding:0 18px}
      header{display:flex;align-items:center;gap:22px;height:60px;text-transform:uppercase}
      header:after{content:"";height:1px;flex:1;background:linear-gradient(to right,#826745,#333841)}
      section{display:flex;gap:6px}
    </style>`;
    let html = css;
    for (const [label, key, angle, height, frames] of shots) {
      const images = await take(browser, key, angle, height, frames);
      html +=
        "<header>" +
        label +
        "</header><section>" +
        images
          .map((data) => `<img width="${width}" height="${height}" src="data:image/png;base64,${data}">`)
          .join("") +
        "</section>";
    }
    const page = await browser.newPage({
      offline: true,
      viewport: {
        width: columns * width + (columns - 1) * 6 + 36,
        height: shots.reduce((sum, row) => sum + row[3] + 60, 18),
      },
    });
    await page.setContent(html);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ type: "jpeg", path: path.join(output, "war-motion.jpg"), quality: 97 });
    await inspectHand(browser, page, css);
    console.log("War Hammer motion study saved to " + output);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
