// Check the documentation in a clean checkout, including images and in-page navigation.
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const docs = [];
const broken = [];
const anchors = new Map();
const ignored = new Set([
  ".git",
  ".vercel",
  ".hyperframes",
  "node_modules",
  "dist",
  "offline",
  "local",
  "renders",
]);
let links = 0;
function collect(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) collect(file);
    if (entry.isFile() && file.endsWith(".md")) docs.push(file);
  }
}
collect(root);
const markdown = new Map(docs.map((file) => [file, fs.readFileSync(file, "utf8")]));
for (const [file, body] of markdown) {
  const ids = new Set();
  for (const match of body.matchAll(/^#{1,6}\s+(.+)$/gm)) {
    const base = match[1]
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N} _-]/gu, "")
      .replace(/ /g, "-");
    let id = base,
      suffix = 1;
    while (ids.has(id)) id = base + "-" + suffix++;
    ids.add(id);
  }
  anchors.set(file, ids);
}
for (const [file, body] of markdown) {
  for (const match of body.matchAll(/\]\(([^)\s]+)\)/g)) {
    const href = match[1];
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) continue;
    links++;
    const [location, id] = decodeURIComponent(href).split("#");
    const target = location ? path.resolve(path.dirname(file), location.split("?")[0]) : file;
    const rel = path.relative(root, target);
    if (
      rel.startsWith(".." + path.sep) ||
      rel === ".." ||
      rel.split(path.sep).some((part) => ignored.has(part)) ||
      !fs.existsSync(target) ||
      (id && anchors.has(target) && !anchors.get(target).has(id))
    ) {
      broken.push(
        path.relative(root, file) + ":" + body.slice(0, match.index).split("\n").length + " → " + href,
      );
    }
  }
}
if (broken.length) {
  console.error(broken.join("\n"));
  process.exitCode = 1;
} else {
  console.log("Verified " + links + " local links across " + docs.length + " Markdown files.");
}
