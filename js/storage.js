// Persistent LocalStorage state per cinema language (Tamil / Telugu), Player Profile & Streaks

const KEY_LANG = "fls:lang";
const KEY_THEME = "fls:theme";
const KEY_RESULTS = "fls:results:v1";
const KEY_PLAYER_ID = "fls:playerId";
const KEY_PLAYER_NAME = "fls:playerName";
const KEY_LOCAL_LB = "fls:localLb:v1";

const USERNAME_PREFIXES = [
  "Madras", "Tolly", "Kolly", "Velvet", "Matinee", "Fdfs", "Cinema", "Marquee",
  "Silver", "Chepauk", "Banjara", "Godavari", "Marina", "Clapper", "Interval",
  "Popcorn", "Golden", "Spotlight", "Talkies", "BoxOffice", "Superstar", "Mass"
];

const USERNAME_SUFFIXES = [
  "Reel", "Buff", "Fan", "Cut", "Hero", "Star", "Ace", "Pro",
  "King", "Spark", "Scout", "Wizard", "Legend", "Nerd", "Guru", "Racer"
];

function generateRandomUsername() {
  const pre = USERNAME_PREFIXES[Math.floor(Math.random() * USERNAME_PREFIXES.length)];
  const suf = USERNAME_SUFFIXES[Math.floor(Math.random() * USERNAME_SUFFIXES.length)];
  const num = Math.floor(10 + Math.random() * 90);
  return `${pre}${suf}${num}`;
}

export function getOrCreatePlayerProfile() {
  let id = "";
  let name = "";
  try {
    id = localStorage.getItem(KEY_PLAYER_ID) || "";
    if (!id) {
      id = "u_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
      localStorage.setItem(KEY_PLAYER_ID, id);
    }
    name = (localStorage.getItem(KEY_PLAYER_NAME) || "").trim();
    if (!name) {
      name = generateRandomUsername();
      localStorage.setItem(KEY_PLAYER_NAME, name);
    }
  } catch {
    id = "u_" + Math.random().toString(36).slice(2, 10);
    name = generateRandomUsername();
  }
  return { id, name };
}

export function updatePlayerName(newName) {
  const clean = String(newName || "").trim().replace(/\s+/g, " ").slice(0, 22);
  const finalName = clean.length >= 2 ? clean : generateRandomUsername();
  try { localStorage.setItem(KEY_PLAYER_NAME, finalName); } catch {}
  return finalName;
}

export function rerollRandomUsername() {
  const fresh = generateRandomUsername();
  try { localStorage.setItem(KEY_PLAYER_NAME, fresh); } catch {}
  return fresh;
}

export function getSavedLang() {
  try {
    const v = localStorage.getItem(KEY_LANG);
    return v === "ta" || v === "te" ? v : null;
  } catch {
    return null;
  }
}

export function setSavedLang(lang) {
  try { localStorage.setItem(KEY_LANG, lang); } catch {}
}

export function getTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function toggleTheme() {
  const next = getTheme() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(KEY_THEME, next); } catch {}
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = next === "dark" ? "#120d09" : "#f4ecd7";
  return next;
}

function readAllResults() {
  try {
    const raw = localStorage.getItem(KEY_RESULTS);
    return raw ? JSON.parse(raw) : { ta: { puzzles: {}, history: [] }, te: { puzzles: {}, history: [] } };
  } catch {
    return { ta: { puzzles: {}, history: [] }, te: { puzzles: {}, history: [] } };
  }
}

function writeAllResults(data) {
  try { localStorage.setItem(KEY_RESULTS, JSON.stringify(data)); } catch {}
}

export function getPuzzleRecord(lang, puzzleKey, expectedStart = null, expectedTarget = null) {
  const all = readAllResults();
  const rec = all[lang]?.puzzles?.[puzzleKey] || null;
  if (!rec) return null;
  if (expectedStart && expectedTarget && (rec.startTitle !== expectedStart || rec.targetTitle !== expectedTarget)) {
    return null;
  }
  return rec;
}

export function savePuzzleRecord(lang, puzzleKey, record) {
  const all = readAllResults();
  if (!all[lang]) all[lang] = { puzzles: {}, history: [] };
  const existing = all[lang].puzzles[puzzleKey];
  const samePair = existing && existing.startTitle === record.startTitle && existing.targetTitle === record.targetTitle;
  if (!samePair || (!existing.won && record.won) || (existing.won && record.won && (record.links < existing.links || (record.links === existing.links && record.timeMs < existing.timeMs)))) {
    all[lang].puzzles[puzzleKey] = record;
  }
  all[lang].history.unshift({
    key: puzzleKey,
    ...record,
    playedAt: Date.now()
  });
  if (all[lang].history.length > 80) all[lang].history.length = 80;
  writeAllResults(all);
}

function localTodayStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function getLanguageStats(lang) {
  const all = readAllResults();
  const langData = all[lang] || { puzzles: {}, history: [] };
  const history = langData.history || [];
  const wonGames = history.filter(g => g.won);

  // Unique daily dates won (either normal daily or hard mode counts toward keeping daily habit!)
  const dailyWonSet = new Set();
  for (const [k, v] of Object.entries(langData.puzzles || {})) {
    if (k.startsWith("daily:") && v.won) {
      const ds = k.split(":")[1];
      if (ds && /^\d{4}-\d{2}-\d{2}$/.test(ds)) dailyWonSet.add(ds);
    }
  }
  const dailyWonDates = Array.from(dailyWonSet).sort();

  // Compute best streak across all dates
  let bestStreak = 0;
  let run = 0;
  let prevMs = null;
  for (const d of dailyWonDates) {
    const dt = Date.parse(d + "T00:00:00Z");
    if (prevMs !== null && Math.round((dt - prevMs) / 86400000) === 1) {
      run++;
    } else {
      run = 1;
    }
    if (run > bestStreak) bestStreak = run;
    prevMs = dt;
  }

  // Compute LIVE current streak (active if played today OR yesterday!)
  const todayStr = localTodayStr();
  const todayMs = Date.parse(todayStr + "T00:00:00Z");
  const playedToday = dailyWonSet.has(todayStr);
  let currentStreak = 0;
  if (dailyWonDates.length > 0) {
    const lastDateStr = dailyWonDates[dailyWonDates.length - 1];
    const lastMs = Date.parse(lastDateStr + "T00:00:00Z");
    const daysSinceLast = Math.round((todayMs - lastMs) / 86400000);
    if (daysSinceLast <= 1) {
      // Count backwards consecutively from lastDateStr
      currentStreak = 1;
      for (let i = dailyWonDates.length - 2; i >= 0; i--) {
        const curMs = Date.parse(dailyWonDates[i + 1] + "T00:00:00Z");
        const befMs = Date.parse(dailyWonDates[i] + "T00:00:00Z");
        if (Math.round((curMs - befMs) / 86400000) === 1) currentStreak++;
        else break;
      }
    }
  }

  const avgLinks = wonGames.length
    ? (wonGames.reduce((s, g) => s + g.links, 0) / wonGames.length).toFixed(1)
    : "—";
  const fastestMs = wonGames.length
    ? Math.min(...wonGames.map(g => g.timeMs))
    : null;
  const optimalCount = wonGames.filter(g => g.optimal && g.links <= g.optimal).length;

  return {
    played: history.length,
    won: wonGames.length,
    winRate: history.length ? Math.round((wonGames.length / history.length) * 100) : 0,
    streak: currentStreak,
    bestStreak,
    playedToday,
    dailyWonDates,
    avgLinks,
    fastestMs,
    optimalCount,
    history: history.slice(0, 15),
    puzzles: langData.puzzles || {}
  };
}

// Local leaderboard backup (for offline / local preview fallback)
export function saveLocalLeaderboardEntry(boardKey, entry) {
  try {
    const raw = localStorage.getItem(KEY_LOCAL_LB);
    const map = raw ? JSON.parse(raw) : {};
    if (!map[boardKey]) map[boardKey] = {};
    const prev = map[boardKey][entry.playerId];
    if (!prev || entry.links < prev.links || (entry.links === prev.links && entry.timeMs < prev.timeMs)) {
      map[boardKey][entry.playerId] = entry;
    } else {
      // Update name/streak if changed
      prev.name = entry.name;
      prev.streak = entry.streak;
    }
    localStorage.setItem(KEY_LOCAL_LB, JSON.stringify(map));
  } catch {}
}

export function getLocalLeaderboardEntries(boardKey) {
  try {
    const raw = localStorage.getItem(KEY_LOCAL_LB);
    const map = raw ? JSON.parse(raw) : {};
    const obj = map[boardKey] || {};
    return Object.values(obj).sort((a, b) => a.links - b.links || a.timeMs - b.timeMs);
  } catch {
    return [];
  }
}
