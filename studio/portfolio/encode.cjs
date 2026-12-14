// This silent timeline is a sequence of hard cuts. Stream the exact source
// frames through FFmpeg so a short card needs no intermediate frame cache.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

process.chdir(__dirname);
const html = fs.readFileSync("index.html", "utf8");
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]+)"/g)].map((m) => [m[1], m[2]]));
const root = attrs(html.match(/<main\b[^>]*>/)[0]);
const clips = html.match(/<video\b[^>]*>/g).map(attrs);
const tracks = [];
const args = ["-v", "error", "-nostdin", "-y"];
let frame = 0;
const count = (t) => Math.round(Number(t) * 30);
for (const [i, clip] of clips.entries()) {
  assert.equal(count(clip["data-start"]), frame, "This encoder expects contiguous hard cuts");
  assert.match(clip.src, /^assets\/[\w-]+\.mp4$/);
  const start = count(clip["data-media-start"]);
  const duration = count(clip["data-duration"]);
  args.push("-i", clip.src);
  tracks.push(
    "[" +
      i +
      ":v]trim=start_frame=" +
      start +
      ":end_frame=" +
      (start + duration) +
      ",setpts=PTS-STARTPTS[v" +
      i +
      "]",
  );
  frame += duration;
}
assert.equal(frame, count(root["data-duration"]));
const labels = clips.map((_, i) => "[v" + i + "]").join("");
tracks.push(
  labels +
    "concat=n=" +
    clips.length +
    ":v=1:a=0,scale=" +
    root["data-width"] +
    ":" +
    root["data-height"] +
    ":flags=lanczos,format=yuv420p[out]",
);
const dest = path.resolve("../../offline");
fs.mkdirSync(dest, { recursive: true });
execFileSync(
  "ffmpeg",
  [
    ...args,
    "-filter_complex",
    tracks.join(";"),
    "-map",
    "[out]",
    "-an",
    "-c:v",
    "libx264",
    "-preset",
    "slow",
    "-crf",
    "23",
    "-maxrate",
    "1950k",
    "-bufsize",
    "1950k",
    "-threads",
    "3",
    "-colorspace",
    "bt709",
    "-color_primaries",
    "bt709",
    "-color_trc",
    "bt709",
    "-movflags",
    "+faststart",
    path.join(dest, "aot-reloaded.mp4"),
  ],
  { stdio: "inherit" },
);
fs.copyFileSync("assets/poster.webp", path.join(dest, "aot-reloaded.webp"));
console.log(frame, "frames in offline/aot-reloaded.mp4 plus the WebP poster");
