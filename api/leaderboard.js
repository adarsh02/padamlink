// Vercel Serverless Function: Persistent Daily Leaderboard & Top Streaks
// Zero npm dependencies! Works with Vercel Upstash Redis (free tier) via built-in fetch,
// and gracefully falls back to warm in-memory storage if Redis env vars are not attached yet.

const memBoards = new Map();
const memStreaks = new Map();

function getRedisConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "";
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";
  if (url && token) return { url: url.replace(/\/+$/, ""), token };
  return null;
}

async function redisCmd(cfg, commandArray) {
  const res = await fetch(cfg.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(commandArray)
  });
  if (!res.ok) throw new Error(`Redis HTTP ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  return data.result;
}

function parseHgetall(raw) {
  const out = {};
  if (!raw) return out;
  if (Array.isArray(raw)) {
    for (let i = 0; i < raw.length; i += 2) {
      out[raw[i]] = raw[i + 1];
    }
    return out;
  }
  if (typeof raw === "object") return raw;
  return out;
}

function cleanStr(s, max = 24) {
  return String(s || "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}

function validLang(l) {
  return l === "ta" || l === "te" ? l : "ta";
}

function validMode(m) {
  return m === "hard" ? "hard" : "daily";
}

function validDate(d) {
  return typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : new Date().toISOString().slice(0, 10);
}

async function readHash(cfg, key, memMap) {
  if (cfg) {
    const raw = await redisCmd(cfg, ["HGETALL", key]);
    const obj = parseHgetall(raw);
    const parsed = {};
    for (const [k, v] of Object.entries(obj)) {
      try { parsed[k] = typeof v === "string" ? JSON.parse(v) : v; } catch {}
    }
    return parsed;
  }
  return memMap.get(key) || {};
}

async function writeHashField(cfg, key, field, valObj, ttlSeconds, memMap) {
  if (cfg) {
    await redisCmd(cfg, ["HSET", key, field, JSON.stringify(valObj)]);
    if (ttlSeconds > 0) await redisCmd(cfg, ["EXPIRE", key, ttlSeconds]);
    return;
  }
  if (!memMap.has(key)) memMap.set(key, {});
  memMap.get(key)[field] = valObj;
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const cfg = getRedisConfig();
  const storageMode = cfg ? "global" : "memory";

  try {
    if (req.method === "GET") {
      const lang = validLang(req.query.lang);
      const view = req.query.view || "daily";

      // Top Streaks Hall of Fame
      if (view === "streaks") {
        const key = `padamlink:streaks:${lang}`;
        const map = await readHash(cfg, key, memStreaks);
        const cutoff = Date.now() - 3 * 86400000; // active within last 3 days
        const entries = Object.values(map)
          .filter(e => e && e.streak > 0 && (!e.updatedAt || e.updatedAt >= cutoff))
          .sort((a, b) => (b.streak || 0) - (a.streak || 0) || (b.bestStreak || 0) - (a.bestStreak || 0))
          .slice(0, 50);
        return res.status(200).json({ storageMode, lang, view: "streaks", entries });
      }

      // Daily / Hard Mode Leaderboard for a specific date
      const date = validDate(req.query.date);
      const mode = validMode(req.query.mode);
      const key = `padamlink:lb:${lang}:${date}:${mode}`;
      const map = await readHash(cfg, key, memBoards);
      const entries = Object.values(map)
        .filter(e => e && typeof e.links === "number")
        .sort((a, b) => a.links - b.links || a.timeMs - b.timeMs || a.submittedAt - b.submittedAt)
        .slice(0, 50);

      return res.status(200).json({
        storageMode,
        lang,
        date,
        mode,
        totalPlayers: Object.keys(map).length,
        entries
      });
    }

    if (req.method === "POST") {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
      const lang = validLang(body.lang);
      const date = validDate(body.date);
      const mode = validMode(body.mode);
      const playerId = cleanStr(body.playerId, 40);
      const name = cleanStr(body.name, 22) || "CinemaFan";
      const links = Number(body.links);
      const timeMs = Number(body.timeMs);
      const optimal = Number(body.optimal) || 0;
      const streak = Math.max(0, Math.min(9999, Number(body.streak) || 0));
      const bestStreak = Math.max(streak, Math.min(9999, Number(body.bestStreak) || streak));

      if (!playerId || !Number.isFinite(links) || links < 1 || links > 60 || !Number.isFinite(timeMs) || timeMs < 100) {
        return res.status(400).json({ error: "Invalid score payload" });
      }

      const key = `padamlink:lb:${lang}:${date}:${mode}`;
      const map = await readHash(cfg, key, memBoards);
      const prev = map[playerId];

      let entry;
      if (!prev || links < prev.links || (links === prev.links && timeMs < prev.timeMs)) {
        entry = {
          playerId,
          name,
          links,
          timeMs: Math.round(timeMs),
          optimal,
          streak,
          submittedAt: Date.now()
        };
      } else {
        entry = { ...prev, name, streak };
      }

      // Persist daily board for 90 days (7,776,000 seconds)
      await writeHashField(cfg, key, playerId, entry, 7776000, memBoards);
      map[playerId] = entry;

      // Update Top Streaks Hall of Fame
      if (streak > 0) {
        const sKey = `padamlink:streaks:${lang}`;
        await writeHashField(cfg, sKey, playerId, {
          playerId,
          name,
          streak,
          bestStreak,
          lastDate: date,
          updatedAt: Date.now()
        }, 0, memStreaks);
      }

      const sorted = Object.values(map)
        .filter(e => e && typeof e.links === "number")
        .sort((a, b) => a.links - b.links || a.timeMs - b.timeMs || a.submittedAt - b.submittedAt);

      const rank = sorted.findIndex(e => e.playerId === playerId) + 1;

      return res.status(200).json({
        storageMode,
        lang,
        date,
        mode,
        rank,
        totalPlayers: sorted.length,
        entries: sorted.slice(0, 50)
      });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
};
