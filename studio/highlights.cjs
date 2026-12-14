// Cut only at recorded frames. All scenes are captured from the offline build,
// including the player-controlled model viewer and the live freehand editor.
const fs = require("node:fs"),
  path = require("node:path"),
  { execFileSync } = require("node:child_process");
const { dir } = require("../tests/helpers/chrome.cjs");
const assert = require("node:assert/strict");
const project = path.resolve(__dirname, "../offline");
const prefix = (name) => path.join(dir, "capture-" + name);
const marks = {};
function at(name, event) {
  const list = (marks[name] ??= JSON.parse(fs.readFileSync(prefix(name) + ".json", "utf8")));
  const match = list.find((m) => m[1] === event);
  assert.ok(match, "Missing " + event + " in " + name);
  return match[0];
}
const clips = [];
function clip(name, from, to) {
  assert.ok(to > from && from >= 0 && to <= at(name, "end"));
  clips.push({ name, from, to });
}
const face = (i) => clip("faces", at("faces", "face " + i), at("faces", "face " + i) + 36);
function clash(i, next) {
  face(i);
  clip("moves", at("moves", "choose " + i) + 20, at("moves", next != null ? "choose " + next : "end"));
}
clip("hunt", 0, at("hunt", "strike 1") + 46);
clash(1, 2);
face(4);
clip("forge", 0, at("forge", "end"));
clash(2, 5);
clash(5, 0);
clash(3, 6);
clash(6);
clip("hunt", at("hunt", "Colossal Titan"), at("hunt", "end"));
const args = ["-hide_banner", "-loglevel", "error", "-y", "-filter_complex_threads", "1"];
const filters = [],
  parts = [];
let frames = 0;
for (const [n, { name, from, to }] of clips.entries()) {
  const seconds = (to - from) / 30;
  frames += to - from;
  args.push("-ss", String(from / 30), "-t", String(seconds), "-threads", "1", "-i", prefix(name) + ".mp4");
  filters.push(
    "[" +
      n +
      ":v]trim=end_frame=" +
      (to - from) +
      ",setpts=PTS-STARTPTS,scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p[v" +
      n +
      "]",
  );
  filters.push(
    "[" +
      n +
      ":a]atrim=duration=" +
      seconds +
      ",asetpts=PTS-STARTPTS,afade=t=in:d=0.015,afade=t=out:st=" +
      (seconds - 0.05) +
      ":d=0.05[a" +
      n +
      "]",
  );
  parts.push("[v" + n + "][a" + n + "]");
}
filters.push(parts.join("") + "concat=n=" + clips.length + ":a=1:v=1[v][a]");
const file = process.env.VIDEO_TARGET || path.join(project, "gameplay.mp4");
args.push(
  "-filter_complex",
  filters.join(";"),
  "-map",
  "[v]",
  "-map",
  "[a]",
  "-c:v",
  "libx264",
  "-pix_fmt",
  "yuv420p",
  "-crf",
  process.env.VIDEO_CRF || "22",
  "-preset",
  "medium",
  "-threads",
  "4",
  "-colorspace",
  "bt709",
  "-color_trc",
  "bt709",
  "-color_primaries",
  "bt709",
  "-c:a",
  "aac",
  "-b:a",
  "160k",
  "-movflags",
  "+faststart",
  "-metadata",
  "title=Attack on Titan Reloaded — Gameplay",
  file,
);
execFileSync("ffmpeg", args, { stdio: "inherit" });
const count = +execFileSync("ffprobe", [
  "-v",
  "error",
  "-select_streams",
  "v:0",
  "-show_entries",
  "stream=nb_frames",
  "-of",
  "default=nw=1:nk=1",
  file,
]);
assert.equal(count, frames);
console.log(
  "Captured " +
    frames +
    " frames · " +
    (frames / 30).toFixed(2) +
    " seconds · " +
    (fs.statSync(file).size / 1048576).toFixed(1) +
    " MiB",
);
