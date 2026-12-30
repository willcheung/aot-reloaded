#!/usr/bin/env bash
# Run in a fresh Cloud checkout. User data and production services are unnecessary.
set -euo pipefail
cd "$(dirname "$0")/.."
node -e 'if (Number(process.versions.node.split(".")[0]) < 22) throw Error("Node 22 or newer is required")'
npm ci --include=dev
if [[ ! -x /usr/bin/chromium && -z "${CHROME_CHANNEL:-}" ]]; then
  node_modules/.bin/playwright install chromium
fi
node <<'NODE'
const { launch, isolatedContext } = require("./tests/helpers/chrome.cjs");
(async () => {
  const browser = await launch();
  try {
    const context = await isolatedContext(browser, {});
    const page = await context.newPage();
    if (!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"))) {
      throw Error("WebGL 2 is unavailable");
    }
    console.log("Node", process.version, "Playwright", require("playwright/package.json").version, "Chromium", browser.version(), "WebGL 2 ready");
    await context.close();
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
NODE
