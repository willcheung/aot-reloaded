// Serve build artifacts and a development-only score service.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const dir = path.resolve(__dirname, "../dist");
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
  ".webp": "image/webp",
  ".png": "image/png",
  ".glb": "model/gltf-binary",
  ".mp3": "audio/mpeg",
};

function server(scoreFile, now) {
  const scores = Promise.all([import("../server/scores.mjs"), import("../server/local.mjs")])
    .then(([{ scoreHandler }, { localStore }]) => scoreHandler(localStore(scoreFile), now))
    .catch(() => {
      console.warn("Rankings unavailable. Personal records still work in this browser.");
      return (request, response) => response.writeHead(503).end();
    });
  return http.createServer((request, response) => {
    const url = request.url.split("?")[0];
    if (url === "/api/scores") {
      scores.then((handler) => handler(request, response)).catch(() => response.writeHead(503).end());
      return;
    }
    const name = url === "/" ? "/index.html" : url;
    const type = types[path.extname(name)];
    if (!["GET", "HEAD"].includes(request.method)) {
      response.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }
    if (!type || !/^\/(?:index\.html|LICENSES\.txt|assets\/[\w.-]+)$/.test(name)) {
      response.writeHead(404).end();
      return;
    }
    fs.readFile(path.join(dir, name), (err, bytes) => {
      if (err) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, {
        "Content-Type": type,
        "Content-Length": bytes.length,
        "Cache-Control": "no-cache",
        "X-Content-Type-Options": "nosniff",
      });
      response.end(bytes);
    });
  });
}

module.exports = server;
if (require.main === module) {
  const app = server(path.resolve(__dirname, "../local/leaderboard.json"));
  const cloud = process.argv.includes("--cloud");
  const host = cloud ? "0.0.0.0" : "127.0.0.1";
  app.listen(Number(process.env.PORT ?? (cloud ? 3000 : 4173)), host, () => {
    console.log("Attack on Titan Reloaded is running at http://" + host + ":" + app.address().port);
  });
}
