import { redisStore } from "../server/redis.mjs";
import { scoreHandler } from "../server/scores.mjs";

// Keep preview runs out of the public standings.
export default scoreHandler(
  redisStore(process.env),
  Date.now,
  process.env.VERCEL_ENV === "production" ? "live" : "preview",
);
