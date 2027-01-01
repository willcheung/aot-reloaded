const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const esbuild = require("esbuild");
const sharp = require("sharp");

process.chdir(path.resolve(__dirname, ".."));
const web = process.argv.includes("--web");
const personal = process.argv.includes("--personal");
const original = process.argv.includes("--original");
const output = web ? "dist" : "offline";
const read = (file) => fs.readFileSync(file, "utf8");
const shell = read("web/shell.html");
const notices = read("LICENSES.txt");

if (personal && web) throw Error("The optional recording is for the offline player only.");
if (personal && !fs.existsSync("local/openings.m4a"))
  throw Error("Add your own recording in local/openings.m4a or use npm run build for the original score.");

// The web player uses separately cacheable files. No local files are discovered
// by globbing. Only the explicit personal build can open the optional recording.
const assets = {
  name: "game-assets",
  setup(build) {
    build.onResolve({ filter: /^optional:openings$/ }, () => ({
      path: "openings",
      namespace: "music",
    }));
    build.onLoad({ filter: /.*/, namespace: "music" }, () => ({
      contents: personal ? fs.readFileSync("local/openings.m4a") : Buffer.alloc(0),
      loader: "base64",
    }));
    if (original) return;
    build.onResolve({ filter: /\.png$/ }, ({ path: name, resolveDir }) => ({
      path: path.resolve(resolveDir, name).replace(/\.png$/, ".webp"),
      namespace: "texture",
    }));
    build.onLoad({ filter: /.*/, namespace: "texture" }, async ({ path: name }) => ({
      contents: await sharp(name.replace(/\.webp$/, ".png"))
        .webp({ quality: 95, alphaQuality: 100, smartSubsample: true })
        .toBuffer(),
      loader: web ? "file" : "dataurl",
    }));
  },
};

const generated = new Set();
function emit(name, data) {
  const ext = path.extname(name);
  const hash = createHash("sha256").update(data).digest("hex").slice(0, 12);
  const url = "assets/" + path.basename(name, ext) + "-" + hash + ext;
  generated.add(path.basename(url));
  fs.writeFileSync(path.join(output, url), data);
  return url;
}

function withFonts(css, separate) {
  for (const [name, weight] of [
    ["cinzel", 700],
    ["barlow-condensed", 600],
  ]) {
    const file = name + "-latin-" + weight + "-normal.woff2";
    const bytes = fs.readFileSync(path.join("node_modules/@fontsource", name, "files", file));
    const url = separate ? "/" + emit(file, bytes) : "data:font/woff2;base64," + bytes.toString("base64");
    css = css.replaceAll(name + ".woff2", url);
  }
  return css;
}

function comparisons() {
  const crest = shell
    .match(/<symbol id="crest"[\s\S]*?<\/symbol>/)[0]
    .replace('<symbol id="crest"', '<svg aria-hidden="true"')
    .replace("</symbol>", "</svg>");
  const menu = read("studio/editions.html")
    .replace("<!--CREST-->", crest)
    .replace("</style>", () => read("web/wordmark.css") + "\n</style>");
  fs.writeFileSync("offline/compare.html", withFonts(menu, false) + "\n<!--\n" + notices + "\n-->");
}

async function build(testPage = false) {
  if (testPage && (personal || web)) throw Error("A test fixture must be offline.");
  fs.mkdirSync(output, { recursive: true });
  if (process.argv.includes("--editions-only")) {
    if (web || personal) throw Error("The comparison menu is for the local archive.");
    return comparisons();
  }
  const result = await esbuild.build({
    entryPoints: ["src/main.js"],
    // Compile the release roster into the menu and hunt rotation. No live unlock flag.
    define: {
      "import.meta.previewTitans": JSON.stringify(testPage ? [] : ["jaw", "war"]),
      "import.meta.webBuild": JSON.stringify(web),
    },
    bundle: true,
    publicPath: web ? "/" : "",
    assetNames: "assets/[name]-[hash]",
    entryNames: "assets/[name]-[hash]",
    outdir: output,
    loader: {
      ".s16le": "binary",
      ".png": web ? "file" : "dataurl",
      ".webp": web ? "file" : "dataurl",
      ".glb": web ? "file" : "binary",
      ".mp3": web ? "file" : "binary",
    },
    plugins: [assets],
    minify: true,
    write: false,
  });
  const js = result.outputFiles.find((file) => file.path.endsWith(".js"));
  const input = ["web/style.css", "web/wordmark.css", "web/leaderboard.css", "web/campaign.css"]
    .map(read)
    .join("\n");
  let html;
  if (web) {
    // All emitted file names are content-addressed.
    fs.mkdirSync("dist/assets", { recursive: true });
    const css = withFonts(input, true);
    const styleFile = emit("style.css", esbuild.transformSync(css, { loader: "css", minify: true }).code);
    for (const file of result.outputFiles) {
      generated.add(path.basename(file.path));
      fs.writeFileSync(file.path, file.contents);
    }
    const social = "/" + emit("rooftop.webp", fs.readFileSync("web/rooftop.webp"));
    html = shell
      .replace(
        "</head>",
        [
          '<link rel="canonical" href="https://aot-reloaded.vibecodingdad.com/">',
          '<meta property="og:type" content="website">',
          '<meta property="og:title" content="Attack on Titan Reloaded">',
          '<meta property="og:description" content="Grapple from the rooftops, defend the bell, or race through Elderwood. Play this unofficial 3D fan game in your browser.">',
          '<meta property="og:image" content="https://aot-reloaded.vibecodingdad.com' + social + '">',
          '<meta property="og:image:alt" content="Mikasa facing the Attack Titan above Vesper Ward">',
          '<meta name="twitter:card" content="summary_large_image">',
          "</head>",
        ].join("\n"),
      )
      .replace("<style>/*CSS*/</style>", '<link rel="stylesheet" href="/' + styleFile + '">')
      .replace("<script>/*JS*/</script>", '<script src="/assets/' + path.basename(js.path) + '"></script>');
    fs.writeFileSync("dist/LICENSES.txt", notices);
  } else {
    html =
      shell.replace("/*CSS*/", () => withFonts(input, false)).replace("/*JS*/", () => js.text) +
      "\n<!--\n" +
      notices +
      "\n-->";
  }
  if (/\/\*(CSS|JS)\*\//.test(html)) throw Error("Unfilled game shell");
  if (testPage) return html;
  const file = path.join(output, personal ? "personal.html" : "index.html");
  fs.writeFileSync(file, html);
  if (web) {
    // Retire only hashed artifacts from prior builds, after publishing the new HTML.
    for (const name of fs.readdirSync("dist/assets")) {
      if (
        !generated.has(name) &&
        /-(?:[A-Z0-9]{8}|[a-f0-9]{12})\.(?:css|js|woff2|mp3|webp|png|glb)$/.test(name)
      )
        fs.unlinkSync(path.join("dist/assets", name));
    }
  }
  const bytes =
    Buffer.byteLength(html) +
    (web
      ? fs
          .readdirSync("dist/assets")
          .reduce((total, name) => total + fs.statSync(path.join("dist/assets", name)).size, 0)
      : 0);
  console.log("Attack on Titan Reloaded · " + file + " · " + (bytes / 1048576).toFixed(2) + " MiB");
}

// Forge control tests still exercise the complete cast without writing
// a second playable edition into either of the two output directories.
if (require.main === module)
  build().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
else module.exports = () => build(true);
