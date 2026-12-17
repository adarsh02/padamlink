// Frontend Leaderboard API Client (with seamless local fallback for offline / local preview)

import {
  getOrCreatePlayerProfile,
  getLanguageStats,
  saveLocalLeaderboardEntry,
  getLocalLeaderboardEntries
} from "./storage.js?v=15";

function boardKey(lang, date, mode) {
  return `${lang}:${date}:${mode}`;
}

export async function submitDailyScore({ lang, date, mode, links, timeMs, optimal }) {
  const profile = getOrCreatePlayerProfile();
  const stats = getLanguageStats(lang);
  const payload = {
    lang,
    date,
    mode: mode === "hard" ? "hard" : "daily",
    playerId: profile.id,
    name: profile.name,
    links,
    timeMs,
    optimal,
    streak: stats.streak,
    bestStreak: stats.bestStreak
  };

  // Always save locally first so score is never lost offline
  saveLocalLeaderboardEntry(boardKey(lang, date, payload.mode), {
    ...payload,
    submittedAt: Date.now()
  });

  try {
    const res = await fetch("/api/leaderboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    const local = getLocalLeaderboardEntries(boardKey(lang, date, payload.mode));
    const rank = local.findIndex(e => e.playerId === profile.id) + 1;
    return {
      storageMode: "local",
      lang,
      date,
      mode: payload.mode,
      rank: rank || 1,
      totalPlayers: local.length || 1,
      entries: local
    };
  }
}

export async function fetchDailyLeaderboard({ lang, date, mode }) {
  const m = mode === "hard" ? "hard" : "daily";
  const local = getLocalLeaderboardEntries(boardKey(lang, date, m));

  try {
    const res = await fetch(`/api/leaderboard?lang=${encodeURIComponent(lang)}&date=${encodeURIComponent(date)}&mode=${encodeURIComponent(m)}`, {
      cache: "no-store"
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    // Merge local user score if server is in warm memory / freshly cold-started
    const byId = new Map();
    for (const e of (data.entries || [])) byId.set(e.playerId, e);
    for (const le of local) {
      if (!byId.has(le.playerId)) byId.set(le.playerId, le);
    }
    const merged = Array.from(byId.values()).sort((a, b) => a.links - b.links || a.timeMs - b.timeMs);
    return {
      ...data,
      totalPlayers: Math.max(data.totalPlayers || 0, merged.length),
      entries: merged.slice(0, 50)
    };
  } catch {
    return {
      storageMode: "local",
      lang,
      date,
      mode: m,
      totalPlayers: local.length,
      entries: local
    };
  }
}

export async function fetchTopStreaks(lang) {
  const profile = getOrCreatePlayerProfile();
  const stats = getLanguageStats(lang);

  try {
    const res = await fetch(`/api/leaderboard?view=streaks&lang=${encodeURIComponent(lang)}`, {
      cache: "no-store"
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const byId = new Map();
    for (const e of (data.entries || [])) byId.set(e.playerId, e);
    if (stats.streak > 0 && !byId.has(profile.id)) {
      byId.set(profile.id, {
        playerId: profile.id,
        name: profile.name,
        streak: stats.streak,
        bestStreak: stats.bestStreak
      });
    }
    const merged = Array.from(byId.values()).sort((a, b) => (b.streak || 0) - (a.streak || 0) || (b.bestStreak || 0) - (a.bestStreak || 0));
    return { ...data, entries: merged.slice(0, 50) };
  } catch {
    const entries = stats.streak > 0
      ? [{ playerId: profile.id, name: profile.name, streak: stats.streak, bestStreak: stats.bestStreak }]
      : [];
    return { storageMode: "local", lang, view: "streaks", entries };
  }
}
