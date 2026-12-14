const { execFileSync } = require("node:child_process");
const path = require("node:path");
const { dir } = require("../tests/helpers/chrome.cjs");
// The intermediate uses the full-range JPEG colors emitted by the browser.
// Deliver standard video range with explicit HD primaries for local players.
function encode(source) {
  const target = path.resolve(__dirname, "../offline/swarm-physics.mp4");
  execFileSync("ffmpeg", [
    "-v",
    "error",
    "-y",
    "-i",
    source,
    "-vf",
    "scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p",
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "20",
    "-threads",
    "5",
    "-maxrate",
    "10500k",
    "-bufsize",
    "16000k",
    "-colorspace",
    "bt709",
    "-color_range",
    "tv",
    "-color_primaries",
    "bt709",
    "-color_trc",
    "bt709",
    "-c:a",
    "copy",
    "-movflags",
    "+faststart",
    "-metadata",
    "title=Attack on Titan Reloaded • Defend the Bell",
    target,
  ]);
  console.log("Mastered", target);
}
if (require.main === module) encode(path.join(dir, "capture-swarm.mp4"));
module.exports = encode;
