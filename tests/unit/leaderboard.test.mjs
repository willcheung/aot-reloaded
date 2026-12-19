import { test } from "node:test";
import assert from "node:assert/strict";
import { beats, courseOf, gapToNext, playerName, mark } from "../../src/game/leaderboard.mjs";
import { scoreHandler } from "../../server/scores.mjs";
import { localStore } from "../../server/local.mjs";
import { redisStore } from "../../server/redis.mjs";

test("ten-character names, no markup, an empty run never earns a place", () => {
  assert.equal(playerName("  Parkour  88!x"), "PARKOUR 88");
  assert.equal(playerName("mïka-三"), "MÏKA-三");
  assert.equal(playerName("  <>_  "), "");
  assert.equal(playerName(7), "");

  assert.equal(beats(0, undefined, false), false);
  assert.equal(mark({ result: "lost", score: 550 }), 550);
  assert.equal(mark({ result: null, score: 550 }), 0);
  assert.equal(mark({ result: "finished", trial: { clock: 15.123 } }), 1512);
  assert.equal(mark({ result: "lost", trial: { clock: 15 } }), 0);
});

test("separate competitions, ties stay with the earlier run, targets pass by one unit", () => {
  assert.equal(courseOf({ mode: "hunt", forest: true }), "forest");
  assert.equal(courseOf({ mode: "swarm", forest: true }), "swarm");
  assert.ok(!beats(60, 60, true));
  assert.ok(!beats(60, 60, false));
  assert.ok(beats(59, 60, true) && beats(61, 60, false));
  assert.equal(gapToNext({ value: 499 }, { value: 500 }, false), 2);
  assert.equal(gapToNext({ value: 2015 }, { value: 1948 }, true), 68);
  assert.equal(gapToNext({ value: 500 }, { value: 500 }, false), 1);
  assert.equal(gapToNext({ value: 500 }, null, false), null);
});

function api(store = localStore()) {
  let time = 1000000,
    cookie;
  const handle = scoreHandler(store, () => time);
  const send = async (body, board = "swarm.day", extra = {}) => {
    const req = {
      method: body ? "POST" : "GET",
      url: "/api/scores?board=" + board,
      body,
      headers: { "content-type": "application/json", host: "local.test", cookie, ...extra },
    };
    const result = {};
    await handle(req, {
      setHeader(name, value) {
        if (name === "Set-Cookie") cookie = value.split(";")[0];
      },
      writeHead(status) {
        result.status = status;
      },
      end(text) {
        Object.assign(result, JSON.parse(text));
      },
    });
    return result;
  };
  return {
    send,
    advance(ms) {
      time += ms;
    },
  };
}
const start = { action: "start" };
const post = (ticket, name = "ACE", value = 500) => ({ action: "post", ticket, name, value });

test("public runs are bound to one board, validated, rate-limited and consumed once", async () => {
  const { send, advance } = api();
  assert.equal((await send(start, "hunt.invalid")).status, 400);
  assert.equal((await send(start, "swarm.day", { origin: "https://elsewhere.test" })).status, 403);
  const { ticket } = await send(start);
  assert.equal((await send(post(ticket), "swarm.night")).status, 409);
  for (const name of ["", "AAAAAAAAAAA", "\nBAD", "<script>", {}])
    assert.equal((await send(post(ticket, name))).status, 400);
  for (const value of ["100", -5, 0, 1.3, 1000000000])
    assert.equal((await send(post(ticket, "ACE", value))).status, 422);
  const posted = await Promise.all([send(post(ticket)), send(post(ticket))]);
  assert.deepEqual(posted.map((r) => r.status).sort(), [200, 409]);
  assert.deepEqual((await send()).rows, [{ name: "ACE", value: 500, rank: 1 }]);
  for (let i = 1; i < 30; i++) assert.equal((await send(start)).status, 200);
  assert.equal((await send(start)).status, 429);
  advance(60000);
  const fresh = await send(start);
  assert.equal(fresh.status, 200);
  advance(7200000);
  assert.equal((await send(post(fresh.ticket))).status, 409);
});

test("two concurrent writers cannot lose each other's scores or replay a stolen ticket", async () => {
  const db = localStore(),
    a = api(db),
    b = api(db);
  const first = await a.send(start),
    second = await b.send(start);
  assert.equal((await b.send(post(first.ticket))).status, 409);
  await Promise.all([a.send(post(first.ticket, "ACE", 600)), b.send(post(second.ticket, "ACE", 900))]);
  const result = await a.send();
  assert.deepEqual(result.rows, [
    { rank: 1, name: "ACE", value: 900 },
    { rank: 2, name: "ACE", value: 600 },
  ]);
  assert.deepEqual(result.me, result.rows[1]);
  assert.deepEqual(result.ahead, result.rows[0]);
  assert.equal((await api(db).send()).me, null);
});

test("all ranks are retained. Personal bests replace one row and pages reset safely after a change", async () => {
  const db = localStore(),
    players = Array.from({ length: 24 }, () => api(db));
  const enter = async (p, name, value) => p.send(post((await p.send(start)).ticket, name, value));
  for (const [i, p] of players.entries()) await enter(p, "P" + i, 1000 - i * 5);
  const last = players[23],
    a = await last.send();
  assert.equal(a.total, 24);
  assert.equal(a.rows.length, 10);
  assert.deepEqual(a.me, { rank: 24, name: "P23", value: 885 });
  assert.equal(a.ahead.name, "P22");
  const page = (offset) => last.send(null, "swarm.day&offset=" + offset + "&revision=" + a.revision);
  assert.equal((await page(10)).rows[0].rank, 11);
  assert.equal((await page(20)).rows.at(-1).rank, 24);
  assert.equal((await page(-1)).status, 400);
  assert.equal((await enter(last, "CHANGE", 555)).improved, false);
  assert.equal((await last.send()).me.name, "P23");
  const improved = await enter(last, "FASTER", 1000);
  assert.ok(improved.improved);
  assert.equal(improved.me.rank, 2);
  assert.equal(improved.total, 24);
  assert.equal((await page(10)).offset, 0);
  const first = await enter(last, "BEST", 1001);
  assert.equal(first.me.rank, 1);
  assert.equal(first.ahead, null);
  assert.equal((await last.send(null, "swarm.night")).total, 0);
  assert.equal((await last.send(null, "forest.day")).total, 0);
});

test("a shared flight needs all twenty ordered gates and a plausible clock", async () => {
  const { send, advance } = api(),
    board = "trial.night";
  const { ticket } = await send(start, board);
  const data = {
    ...post(ticket, "JET", 2000),
    resets: 0,
    splits: Array.from({ length: 20 }, (_, i) => 100 * (i + 1)),
  };
  assert.equal((await send(data, board)).status, 422);
  advance(20000);
  assert.equal((await send({ ...data, splits: [] }, board)).status, 422);
  assert.equal((await send({ ...data, value: 1300 }, board)).status, 422);
  assert.equal((await send(data, board)).me.rank, 1);
  const again = await send(start, board);
  advance(22000);
  const slow = await send(
    { ...data, ticket: again.ticket, value: 2200, splits: data.splits.map((t) => t * 1.1).map(Math.round) },
    board,
  );
  assert.equal(slow.improved, false);
  assert.equal(slow.me.value, 2000);
});

test("an unconfigured or unreachable scoreboard fails closed without leaking store details", async () => {
  assert.equal((await api(redisStore({})).send(start)).status, 503);
  const store = redisStore(
    { UPSTASH_REDIS_REST_URL: "https://example.invalid", UPSTASH_REDIS_REST_TOKEN: "test-only" },
    async () => {
      throw Error("private service error");
    },
  );
  assert.deepEqual(await api(store).send(), { status: 503 });
});
