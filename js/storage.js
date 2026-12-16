// Persistent LocalStorage state per cinema language (Tamil / Telugu)

const KEY_LANG = "fls:lang";
const KEY_THEME = "fls:theme";
const KEY_RESULTS = "fls:results:v1";

export function getSavedLang() {
  try {
    const v = localStorage.getItem(KEY_LANG);
    return v === "ta" || v === "te" ? v : null;
  } catch {
    return null;
  }
}

export function setSavedLang(lang) {
  try {
    localStorage.setItem(KEY_LANG, lang);
  } catch {}
}

export function getTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function toggleTheme() {
  const next = getTheme() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem(KEY_THEME, next);
  } catch {}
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
  try {
    localStorage.setItem(KEY_RESULTS, JSON.stringify(data));
  } catch {}
}

export function getPuzzleRecord(lang, puzzleKey) {
  const all = readAllResults();
  return all[lang]?.puzzles?.[puzzleKey] || null;
}

export function savePuzzleRecord(lang, puzzleKey, record) {
  const all = readAllResults();
  if (!all[lang]) all[lang] = { puzzles: {}, history: [] };
  const existing = all[lang].puzzles[puzzleKey];
  // Keep best won attempt or update if not previously won
  if (!existing || (!existing.won && record.won) || (existing.won && record.won && (record.links < existing.links || (record.links === existing.links && record.timeMs < existing.timeMs)))) {
    all[lang].puzzles[puzzleKey] = record;
  }
  all[lang].history.unshift({
    key: puzzleKey,
    ...record,
    playedAt: Date.now()
  });
  if (all[lang].history.length > 60) all[lang].history.length = 60;
  writeAllResults(all);
}

export function getLanguageStats(lang) {
  const all = readAllResults();
  const langData = all[lang] || { puzzles: {}, history: [] };
  const history = langData.history || [];
  const wonGames = history.filter(g => g.won);
  const dailyWonDates = Object.entries(langData.puzzles || {})
    .filter(([k, v]) => k.startsWith("daily:") && !k.includes(":hard") && v.won)
    .map(([k]) => k.replace("daily:", ""))
    .sort();

  // Compute current & best streak from daily dates
  let bestStreak = 0;
  let streak = 0;
  let prev = null;
  for (const d of dailyWonDates) {
    const dt = new Date(d + "T00:00:00Z").getTime();
    if (prev !== null && Math.round((dt - prev) / 86400000) === 1) {
      streak++;
    } else {
      streak = 1;
    }
    if (streak > bestStreak) bestStreak = streak;
    prev = dt;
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
    streak: dailyWonDates.length ? streak : 0,
    bestStreak,
    avgLinks,
    fastestMs,
    optimalCount,
    history: history.slice(0, 15),
    puzzles: langData.puzzles || {}
  };
}
