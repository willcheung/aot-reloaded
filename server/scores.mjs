import { createHash, randomUUID } from "node:crypto";
import { courses, playerName } from "../src/game/leaderboard.mjs";

const boards = new Set(Object.keys(courses).flatMap((mode) => [mode + ".day", mode + ".night"]));

async function input(req) {
  if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") return null;
  if (Number(req.headers["content-length"]) > 1024) return null;
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return JSON.stringify(req.body).length <= 1024 ? req.body : null;
  }
  let text = req.body?.toString() ?? "";
  if (!text)
    for await (const chunk of req) {
      text += chunk;
      if (text.length > 1024) return null;
    }
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// Sanity checks, not server-side simulation. A run can be paused, and
// a missed gate adds a clock penalty without taking real time.
function plausible(timed, { value, splits, resets }, age) {
  if (!Number.isSafeInteger(value) || value <= 0 || age < 0) return false;
  if (!timed) return value <= 4000 + Math.ceil(age / 1000) * 3500;
  return (
    Number.isSafeInteger(resets) &&
    resets >= 0 &&
    resets <= value / 150 &&
    Array.isArray(splits) &&
    splits.length === 20 &&
    splits.at(-1) === value &&
    splits.every((t, i) => Number.isSafeInteger(t) && t > (splits[i - 1] ?? 0)) &&
    value - resets * 150 >= 600 &&
    (value - resets * 150) * 10 <= age + 4000
  );
}

// Names are for display. A browser has one anonymous identity across all
// game modes, even if the player changes names or shares a name with a rival.
function playerID(req, res, create) {
  const id = /(?:^|;\s*)aot_player=([0-9a-f-]{36})(?:;|$)/.exec(req.headers.cookie ?? "")?.[1];
  if (!id && !create) return "";
  const token = id ?? randomUUID();
  if (create) {
    const secure = req.headers["x-forwarded-proto"] === "https" || req.socket?.encrypted;
    res.setHeader(
      "Set-Cookie",
      "aot_player=" +
        token +
        "; Max-Age=31536000; Path=/api/scores; HttpOnly; SameSite=Lax" +
        (secure ? "; Secure" : ""),
    );
  }
  return createHash("sha256").update(token).digest("hex");
}

export function scoreHandler(store, now = Date.now, scope = "dev") {
  return async (req, res) => {
    function reply(status, payload = {}) {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(JSON.stringify(payload));
    }
    try {
      if (req.method !== "GET" && req.method !== "POST") {
        res.setHeader("Allow", "GET, POST");
        return reply(405);
      }
      const params = new URL(req.url, "http://localhost").searchParams;
      const board = params.get("board");
      if (!boards.has(board)) return reply(400);
      if (!store) return reply(503);
      const timed = board.startsWith("trial.");
      const key = "reloaded:2:{" + scope + ":" + board + "}";
      if (req.method === "GET") {
        const offset = Number(params.get("offset") ?? 0);
        const revision = params.has("revision") ? Number(params.get("revision")) : undefined;
        if (
          !Number.isSafeInteger(offset) ||
          offset < 0 ||
          (revision !== undefined && (!Number.isSafeInteger(revision) || revision < 0))
        )
          return reply(400);
        return reply(200, await store.page({ key, player: playerID(req, res, false), offset, revision }));
      }
      if (req.headers["sec-fetch-site"] === "cross-site") return reply(403);
      if (req.headers.origin) {
        try {
          if (new URL(req.headers.origin).host !== req.headers.host) return reply(403);
        } catch {
          return reply(403);
        }
      }
      const data = await input(req);
      const player = playerID(req, res, data?.action === "start");
      const context = { key, player, timed };
      const runKey = key + ":ticket:" + player + ":";
      if (data?.action === "start") {
        const ticket = randomUUID();
        const ip = req.headers["x-vercel-forwarded-for"] || req.socket?.remoteAddress || "local";
        const bucket = key + ":limit:" + createHash("sha256").update(ip).digest("hex");
        if (!(await store.issue(bucket, runKey + ticket, now()))) return reply(429);
        return reply(200, { ticket, ...(await store.page(context)) });
      }
      if (
        data?.action !== "post" ||
        typeof data.ticket !== "string" ||
        !/^[a-f0-9-]{36}$/.test(data.ticket) ||
        !data.name ||
        data.name !== playerName(data.name)
      )
        return reply(400);
      if (!player) return reply(409);
      const run = runKey + data.ticket;
      const start = Number(await store.read(run));
      if (!start || now() - start >= 7200000) return reply(409);
      if (!plausible(timed, data, now() - start)) return reply(422);
      const result = await store.commit(context, run, data.name, data.value);
      return result ? reply(200, result) : reply(409);
    } catch {
      // Do not return vendor errors, tokens or deployment configuration.
      return reply(503);
    }
  };
}
