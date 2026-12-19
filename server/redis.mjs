import { places } from "../src/game/leaderboard.mjs";

const issue = `
  local n = redis.call("INCR", KEYS[1])
  if n == 1 then redis.call("EXPIRE", KEYS[1], 60) end
  if n > 30 then return 0 end
  redis.call("SET", KEYS[2], ARGV[1], "EX", 7200)
  return 1`;

// One sorted set per ruleset. Lower values win, so combat uses negative
// scores. A fixed-width arrival number puts earlier ties first. The hash
// maps a private browser identifier to exactly one sorted-set member.
// Read the requested page and the player's immediate rival in one snapshot.
const standings = `
  local member = redis.call("HGET",KEYS[2],ARGV[1])
  local version = tonumber(redis.call("GET",KEYS[3]) or "0")
  local improved = 0
  if #KEYS == 4 then
    if redis.call("EXISTS",KEYS[4]) == 0 then return {} end
    local value = tonumber(ARGV[5])
    if not member or value < tonumber(redis.call("ZSCORE",KEYS[1],member)) then
      version = redis.call("INCR",KEYS[3])
      local nextMember = string.format("%016d",version) .. ":" .. ARGV[6]
      redis.call("ZADD",KEYS[1],ARGV[5],nextMember)
      redis.call("HSET",KEYS[2],ARGV[1],nextMember)
      if member then redis.call("ZREM",KEYS[1],member) end
      member = nextMember
      improved = 1
    end
    redis.call("DEL",KEYS[4])
  end
  local offset = tonumber(ARGV[2])
  if ARGV[3] ~= "" and tonumber(ARGV[3]) ~= version then offset = 0 end
  local page = redis.call("ZRANGE",KEYS[1],offset,offset+tonumber(ARGV[4])-1,"WITHSCORES")
  local rank = -1
  local pair = {}
  if member then
    rank = redis.call("ZRANK",KEYS[1],member)
    pair = redis.call("ZRANGE",KEYS[1],math.max(0,rank-1),rank,"WITHSCORES")
  end
  return {redis.call("ZCARD",KEYS[1]),version,offset,page,rank,pair,improved}`;

export function redisStore(env, send = fetch) {
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  if (!url || !url.startsWith("https://") || !token) return null;
  async function command(...args) {
    const response = await send(url, {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      redirect: "error",
      signal: AbortSignal.timeout(3200),
    });
    if (!response.ok) throw Error("Store unavailable");
    const data = await response.json();
    if (data.error || !("result" in data)) throw Error("Store command failed");
    return data.result;
  }
  function rows(entries, offset) {
    const result = [];
    for (let i = 0; i < entries.length; i += 2) {
      result.push({
        name: entries[i].slice(17),
        value: Math.abs(Number(entries[i + 1])),
        rank: offset + i / 2 + 1,
      });
    }
    return result;
  }
  async function page({ key, player, offset = 0, revision, timed }, ticket, name, value) {
    const keys = [key, key + ":players", key + ":revision"];
    const args = [player, offset, revision ?? "", places];
    if (ticket) {
      keys.push(ticket);
      args.push(timed ? value : -value, name);
    }
    const out = await command("EVAL", standings, keys.length, ...keys, ...args);
    if (!out.length) return null;
    const [total, version, first, entries, rank, near, improved] = out;
    const pair = rows(near, Math.max(0, rank - 1));
    return {
      total,
      revision: version,
      offset: first,
      rows: rows(entries, first),
      me: pair.at(-1) ?? null,
      ahead: pair.at(-2) ?? null,
      ...(ticket ? { improved: improved === 1 } : {}),
    };
  }
  return {
    read: (key) => command("GET", key),
    issue: (bucket, ticket, time) => command("EVAL", issue, 2, bucket, ticket, time),
    page,
    commit: page,
  };
}
