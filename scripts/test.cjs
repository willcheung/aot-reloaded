// Keep heavyweight browser scenarios sequential. Each gets a fresh browser process.
const { spawnSync } = require("node:child_process");
const { existsSync, readdirSync } = require("node:fs");
const path = require("node:path");
process.chdir(path.resolve(__dirname, ".."));

// Keep local motion studies in the same test run on machines with the review tools.
const unitDirs = ["tests/unit"];
if (existsSync("tests/private")) unitDirs.push("tests/private");
const unitFiles = unitDirs.flatMap((dir) =>
  readdirSync(dir)
    .filter((file) => file.endsWith(".test.mjs"))
    .sort()
    .map((file) => path.join(dir, file)),
);
const suites = {
  unit: [["--test", ...unitFiles]],
  camera: [
    ["tests/camera/framing.mjs"],
    ["tests/camera/framing.mjs", "--no-dodge"],
    ["tests/camera/framing.mjs", "--swarm"],
    ["tests/camera/square.mjs"],
    ["tests/camera/parts-camera.mjs"],
    ["tests/camera/approaches.mjs"],
  ],
  browser: [
    ["tests/browser/standalone.cjs"],
    ["tests/browser/selection.cjs"],
    ["tests/browser/campaign.cjs"],
    ["tests/browser/leaderboard-offline.cjs"],
    ["tests/browser/lock.cjs"],
    ["tests/browser/score.cjs"],
    ["tests/browser/traversal.cjs"],
    ["tests/browser/trial.cjs"],
    ["tests/browser/forest.cjs"],
    ["tests/browser/hud.cjs"],
    ["tests/browser/swarm.cjs"],
    ["tests/browser/swarm-visibility.regression-1.cjs"],
    ["tests/browser/check.cjs"],
    ["tests/browser/check.cjs", "--night"],
    ["tests/browser/check.cjs", "--duel"],
    ["tests/browser/mobile.cjs"],
    ["tests/browser/forge.cjs"],
    ["tests/browser/studies.cjs"],
    ["tests/browser/expressions.cjs"],
    ["studio/swarm-portraits.cjs"],
    ["tests/browser/gamepad.cjs"],
    ["tests/browser/body-parts.cjs"],
    ["tests/browser/assisted.cjs"],
    ["tests/browser/blade-surface.cjs"],
    ["tests/browser/impacts.cjs"],
    ["tests/browser/skills.cjs"],
  ],
};

const suite = process.argv[2];
if (!Object.hasOwn(suites, suite)) throw Error("Expected unit, camera or browser");
for (const args of suites[suite]) {
  console.log("Running", ...args);
  const run = spawnSync(process.execPath, args, { stdio: "inherit" });
  if (run.error) throw run.error;
  if (run.status !== 0) process.exit(run.status ?? 1);
}
