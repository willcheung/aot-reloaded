import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync } from "node:fs";
import { dirname } from "node:path";
import { beats, places } from "../src/game/leaderboard.mjs";

// The dev server keeps the same public contract as Redis. The browser
// key is private, even if two people choose the same display name.
export function localStore(file) {
  const boards = file && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const tickets = new Map(),
    limits = new Map();

  function page({ key, player, offset = 0, revision }) {
    const { rows = [], version = 0 } = boards[key] ?? {};
    const own = rows.findIndex((r) => r.player === player);
    const at = (i) => (i < 0 || !rows[i] ? null : { name: rows[i].name, value: rows[i].value, rank: i + 1 });
    if (revision !== undefined && revision !== version) offset = 0;
    return {
      total: rows.length,
      revision: version,
      offset,
      rows: rows.slice(offset, offset + places).map((_, i) => at(offset + i)),
      me: at(own),
      ahead: at(own - 1),
    };
  }
  return {
    page,
    read(key) {
      return tickets.get(key) ?? null;
    },
    issue(bucket, ticket, time) {
      for (const [id, started] of tickets) if (time - started >= 7200000) tickets.delete(id);
      for (const [id, v] of limits) if (time - v.start >= 60000) limits.delete(id);
      const limit = limits.get(bucket) ?? { start: time, count: 0 };
      limits.set(bucket, limit);
      if (++limit.count > 30) return 0;
      tickets.set(ticket, time);
      return 1;
    },
    commit(context, ticket, name, value) {
      if (!tickets.has(ticket)) return null;
      const { key, player, timed } = context;
      const { rows = [], version = 0 } = boards[key] ?? {};
      const previous = rows.find((r) => r.player === player);
      const improved = beats(value, previous?.value, timed);
      if (improved) {
        const updated = rows.filter((r) => r.player !== player);
        updated.push({ player, name, value });
        updated.sort((a, b) => (timed ? a.value - b.value : b.value - a.value));
        const next = { version: version + 1, rows: updated };
        if (file) {
          mkdirSync(dirname(file), { recursive: true });
          writeFileSync(file + ".tmp", JSON.stringify({ ...boards, [key]: next }));
          renameSync(file + ".tmp", file);
        }
        boards[key] = next;
      }
      tickets.delete(ticket);
      return { ...page(context), improved };
    },
  };
}
