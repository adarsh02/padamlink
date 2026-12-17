// Movie-Person Graph Engine, Exact BFS Shortest Path, Curated Non-Obvious Puzzle Generator

const TMDB_IMG = "https://image.tmdb.org/t/p";
const graphCache = {};

export function posterUrl(path, size = "w342") {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) {
    const w = size === "w185" ? 185 : size === "w500" ? 500 : 342;
    return `https://wsrv.nl/?url=${encodeURIComponent(path)}&w=${w}&output=webp`;
  }
  return `${TMDB_IMG}/${size}${path}`;
}

export function backdropUrl(path) {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) {
    return `https://wsrv.nl/?url=${encodeURIComponent(path)}&w=780&output=webp`;
  }
  return `${TMDB_IMG}/w780${path}`;
}

export function personPhotoFallbackUrl(filename, width = 250) {
  if (!filename) return "";
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(filename)}?width=${width}`;
}

export function personPhotoUrl(filename, width = 260, square = false) {
  if (!filename) return "";
  const wiki = `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(filename)}?width=330`;
  const h = square ? width : Math.round(width * 1.5);
  return `https://wsrv.nl/?url=${encodeURIComponent(wiki)}&w=${width}&h=${h}&fit=cover&a=attention&output=webp`;
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getTodayDateStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function dayIndexFromDate(dateStr) {
  const ms = Date.parse(dateStr + "T00:00:00Z");
  return Math.floor(ms / 86400000);
}

export function formatShortDate(dateStr) {
  const dt = new Date(dateStr + "T12:00:00");
  return dt.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }).replace(",", " ·");
}

const DATA_VERSION = "8";
let unifiedPromise = null;

async function loadUnifiedCatalog() {
  if (unifiedPromise) return unifiedPromise;
  unifiedPromise = (async () => {
    const file = `data/south.json?v=${DATA_VERSION}`;
    const res = await fetch(file);
    if (!res.ok) throw new Error(`Failed to load ${file}`);
    const raw = await res.json();

    const photoMap = raw.personPhotos || {};
    const people = raw.people.map((name, id) => ({
      id,
      name,
      photo: photoMap[String(id)] || "",
      movies: [],
      roleCounts: { Actor: 0, Director: 0, Composer: 0, Writer: 0 }
    }));

    const movies = raw.movies;

    for (let mi = 0; mi < movies.length; mi++) {
      const m = movies[mi];
      const perPerson = new Map();

      const addRole = (pid, role, billing = 99) => {
        if (!perPerson.has(pid)) perPerson.set(pid, { roles: [], billing });
        const rec = perPerson.get(pid);
        if (!rec.roles.includes(role)) rec.roles.push(role);
        if (billing < rec.billing) rec.billing = billing;
      };

      (m.d || []).forEach(pid => addRole(pid, "Director", 50));
      (m.m || []).forEach(pid => addRole(pid, "Composer", 55));
      (m.w || []).forEach(pid => addRole(pid, "Writer", 60));
      (m.c || []).forEach((pid, idx) => addRole(pid, "Actor", idx));

      m._people = [];
      for (const [pid, info] of perPerson.entries()) {
        m._people.push({ pid, roles: info.roles, billing: info.billing });
        const person = people[pid];
        if (!person) continue;
        person.movies.push({ movieId: mi, roles: info.roles, billing: info.billing });
        for (const r of info.roles) {
          if (person.roleCounts[r] !== undefined) person.roleCounts[r]++;
        }
      }
      // Visibility score for shortest-path tie-breaking (popular, recognizable films win ties)
      m._vis = Math.log10((m.v || 0) + 10) * 1.25 + (m.p ? 0.65 : 0) + (m.y >= 1990 ? 0.3 : 0);
    }

    for (const p of people) {
      p.movies.sort((a, b) => (movies[b.movieId].v || 0) - (movies[a.movieId].v || 0));
      const entries = Object.entries(p.roleCounts).sort((a, b) => b[1] - a[1]);
      p.primaryRole = entries[0] && entries[0][1] > 0 ? entries[0][0] : "Actor";
      const top3 = p.movies.slice(0, 3);
      const avgTopLog = top3.length
        ? top3.reduce((acc, e) => acc + Math.log10((movies[e.movieId].v || 0) + 10), 0) / top3.length
        : 1;
      p._vis = avgTopLog * 0.9 + Math.log10(p.movies.length + 1) * 0.65 + (p.photo ? 0.55 : 0);
    }

    return { raw, movies, people };
  })();
  return unifiedPromise;
}

export async function loadGraph(lang) {
  const code = lang === "te" ? "te" : "ta";
  if (graphCache[code]) return graphCache[code];

  const { raw, movies, people } = await loadUnifiedCatalog();
  const isModeMovie = (m) => m.l === code || m.l === "bi";

  const rawPool = code === "ta" ? raw.endpointPoolTa : raw.endpointPoolTe;
  const endpointPool = Array.isArray(rawPool) && rawPool.length >= 40
    ? rawPool
    : movies.filter(m => isModeMovie(m) && m.p && m.v >= 1000 && m.y > 1955 && m.c.length >= 4).map(m => m.id);

  const deepPool = movies
    .filter(m => isModeMovie(m) && m.p && m.v >= 600 && m.y > 1960 && m.c.length >= 3)
    .map(m => m.id);

  const sprintMinVotes = code === "ta" ? 2000 : 1800;
  const sprintPool = movies
    .filter(m => isModeMovie(m) && m.p && m.v >= sprintMinVotes && m.y >= 1980 && m.c.length >= 4)
    .map(m => m.id);

  const rawCurated = code === "ta" ? raw.curatedTa : raw.curatedTe;

  const graph = {
    lang: code,
    name: code === "ta" ? "Tamil" : "Telugu",
    industry: code === "ta" ? "Kollywood" : "Tollywood",
    movies,
    people,
    counts: raw.counts || null,
    endpointPool,
    deepPool: deepPool.length >= 40 ? deepPool : endpointPool,
    sprintPool: sprintPool.length >= 40 ? sprintPool : endpointPool.slice(0, 120),
    curated: Array.isArray(rawCurated) ? rawCurated : []
  };

  graphCache[code] = graph;
  return graph;
}

// Hard Mode Rules (rotating daily)
export const HARD_RULES = [
  {
    id: "no-top-2",
    name: "No Lead Stars",
    short: "Top 2 cast blocked",
    description: "The top 2 billed actors of every movie are closed. Link using supporting cast, directors, music composers, or writers."
  },
  {
    id: "no-directors",
    name: "Director's Cut Closed",
    short: "No directors",
    description: "Directors cannot be selected as links (unless also credited as cast, writer, or composer on that film)."
  },
  {
    id: "modern-only",
    name: "2010s & Beyond",
    short: "2010+ films only",
    description: "Every intermediate movie in your chain must be released in 2010 or later. Start and target films are exempt."
  },
  {
    id: "no-composers",
    name: "Mute the Soundtrack",
    short: "No composers",
    description: "Music composers cannot be selected as links (unless also credited as cast, director, or writer on that film)."
  },
  {
    id: "par-limit",
    name: "Tight Cut",
    short: "Max Par + 2 links",
    description: "Every click counts! Reach the target film within Par + 2 links before the reel runs out."
  }
];

export function getHardRuleForDate(dateStr) {
  const h = hashString("hardrule:" + dateStr);
  return HARD_RULES[h % HARD_RULES.length];
}

export function isPersonAllowedFromMovie(movie, pid, rule) {
  if (!rule) return { allowed: true };
  if (rule.id === "no-top-2") {
    const top2 = (movie.c || []).slice(0, 2);
    if (top2.includes(pid)) {
      return { allowed: false, reason: "Top 2 lead cast blocked in Hard Mode" };
    }
  }
  if (rule.id === "no-directors") {
    const isDir = (movie.d || []).includes(pid);
    const hasOther = (movie.c || []).includes(pid) || (movie.w || []).includes(pid) || (movie.m || []).includes(pid);
    if (isDir && !hasOther) {
      return { allowed: false, reason: "Directors blocked in Hard Mode" };
    }
  }
  if (rule.id === "no-composers") {
    const isComp = (movie.m || []).includes(pid);
    const hasOther = (movie.c || []).includes(pid) || (movie.d || []).includes(pid) || (movie.w || []).includes(pid);
    if (isComp && !hasOther) {
      return { allowed: false, reason: "Music composers blocked in Hard Mode" };
    }
  }
  return { allowed: true };
}

export function isMovieAllowed(movie, targetId, rule) {
  if (!rule) return { allowed: true };
  if (movie.id === targetId) return { allowed: true };
  if (rule.id === "modern-only") {
    if (movie.y && movie.y < 2010) {
      return { allowed: false, reason: "Pre-2010 films blocked in Hard Mode" };
    }
  }
  return { allowed: true };
}

function edgeVisibility(roles, billing) {
  let bonus = 0;
  if (roles.includes("Director")) bonus = Math.max(bonus, 1.35);
  if (roles.includes("Composer")) bonus = Math.max(bonus, 1.15);
  if (roles.includes("Actor")) {
    if (billing <= 1) bonus = Math.max(bonus, 1.45);
    else if (billing <= 3) bonus = Math.max(bonus, 1.05);
    else if (billing <= 5) bonus = Math.max(bonus, 0.55);
    else bonus = Math.max(bonus, 0.15);
  }
  if (roles.includes("Writer") && bonus === 0) bonus = 0.55;
  return bonus;
}

// Exact BFS Shortest Path between two movies — with Highest-Visibility Tie-Breaking!
// Strictly evaluates all tied shortest paths at exact minimum link length via layer-by-layer DAG DP
// and selects the path with the most recognizable movies, stars, directors, and composers.
export function findShortestPath(graph, startMovieId, targetMovieId, rule = null) {
  if (startMovieId === targetMovieId) {
    const m = graph.movies[startMovieId];
    return { links: 0, path: [{ type: "movie", id: m.id, label: m.t }] };
  }

  const startKey = `m:${startMovieId}`;
  const targetKey = `m:${targetMovieId}`;
  const dist = new Map([[startKey, 0]]);
  const bestScore = new Map([[startKey, 0]]);
  const parent = new Map();

  let currentLayer = [{ type: "movie", id: startMovieId, key: startKey }];

  for (let depth = 0; depth < 12 && currentLayer.length > 0; depth++) {
    const nextLayer = [];
    const nextDepth = depth + 1;

    for (let i = 0; i < currentLayer.length; i++) {
      const cur = currentLayer[i];
      const curScore = bestScore.get(cur.key) || 0;

      if (cur.type === "movie") {
        const m = graph.movies[cur.id];
        for (const entry of m._people) {
          if (rule && !isPersonAllowedFromMovie(m, entry.pid, rule).allowed) continue;
          const key = `p:${entry.pid}`;
          const prevDist = dist.get(key);
          if (prevDist !== undefined && prevDist < nextDepth) continue;

          const person = graph.people[entry.pid];
          const candScore = curScore + (person._vis || 1) + edgeVisibility(entry.roles, entry.billing);

          if (prevDist === undefined) {
            dist.set(key, nextDepth);
            bestScore.set(key, candScore);
            parent.set(key, { prevKey: cur.key, node: { type: "person", id: entry.pid, label: person.name } });
            nextLayer.push({ type: "person", id: entry.pid, key });
          } else if (candScore > (bestScore.get(key) ?? -Infinity)) {
            bestScore.set(key, candScore);
            parent.set(key, { prevKey: cur.key, node: { type: "person", id: entry.pid, label: person.name } });
          }
        }
      } else {
        const p = graph.people[cur.id];
        for (const entry of p.movies) {
          const m = graph.movies[entry.movieId];
          if (rule && !isMovieAllowed(m, targetMovieId, rule).allowed) continue;
          const key = `m:${m.id}`;
          const prevDist = dist.get(key);
          if (prevDist !== undefined && prevDist < nextDepth) continue;

          // Target movie's own visibility is identical across all paths; score edge prominence cleanly
          const movVis = m.id === targetMovieId ? 0 : (m._vis || 1);
          const candScore = curScore + movVis + edgeVisibility(entry.roles, entry.billing);

          if (prevDist === undefined) {
            dist.set(key, nextDepth);
            bestScore.set(key, candScore);
            parent.set(key, { prevKey: cur.key, node: { type: "movie", id: m.id, label: m.t } });
            if (m.id !== targetMovieId) {
              nextLayer.push({ type: "movie", id: m.id, key });
            }
          } else if (candScore > (bestScore.get(key) ?? -Infinity)) {
            bestScore.set(key, candScore);
            parent.set(key, { prevKey: cur.key, node: { type: "movie", id: m.id, label: m.t } });
          }
        }
      }
    }

    // As soon as we finish the first layer that reaches targetMovieId, we have the exact global
    // highest-visibility path among ALL shortest paths of length nextDepth!
    if (dist.has(targetKey)) {
      const rev = [];
      let k = targetKey;
      while (k !== startKey) {
        const info = parent.get(k);
        rev.push(info.node);
        k = info.prevKey;
      }
      const sm = graph.movies[startMovieId];
      rev.push({ type: "movie", id: sm.id, label: sm.t });
      rev.reverse();
      return { links: rev.length - 1, path: rev };
    }

    currentLayer = nextLayer;
  }

  return null;
}

// Count distinct intermediate movies bridging A and B in exactly 4 links (2 hops)
// Low bridge count (1-6) => non-obvious, clever puzzle!
function countFourLinkBridges(graph, a, b) {
  const ma = graph.movies[a];
  const mb = graph.movies[b];
  const neighA = new Set();
  for (const e of ma._people) {
    for (const pm of graph.people[e.pid].movies) {
      if (pm.movieId !== a) neighA.add(pm.movieId);
    }
  }
  if (neighA.has(b)) return 999; // Direct 1-hop (2 links) -> too obvious!
  const bridges = new Set();
  for (const e of mb._people) {
    for (const pm of graph.people[e.pid].movies) {
      if (pm.movieId !== b && neighA.has(pm.movieId)) {
        bridges.add(pm.movieId);
        if (bridges.size > 12) return bridges.size;
      }
    }
  }
  return bridges.size;
}

function sameFranchise(ma, mb) {
  const norm = t => t.toLowerCase().replace(/[^a-z0-9 ]/g, "").split(/\s+/).filter(w => w && !["the", "a", "an", "of", "in"].includes(w))[0] || "";
  const fa = norm(ma.t);
  const fb = norm(mb.t);
  return fa.length >= 4 && fa === fb;
}

// Craft clever, evocative, spoiler-free FilmLink-style titles tailored to the actual movie pair!
function craftPuzzleTitle(graph, startMovie, targetMovie, links, seedKey) {
  const h = hashString("title:" + seedKey);
  const y1 = startMovie.y || 2000;
  const y2 = targetMovie.y || 2000;
  const gap = Math.abs(y1 - y2);
  const g1 = (startMovie.g && startMovie.g[0]) || "Drama";
  const g2 = (targetMovie.g && targetMovie.g[0]) || "Drama";
  const dec1 = `${Math.floor((y1 % 100) / 10) * 10}s`;
  const dec2 = `${Math.floor((y2 % 100) / 10) * 10}s`;
  const hub = graph.lang === "ta" ? "Kodambakkam" : "Jubilee Hills";
  const city = graph.lang === "ta" ? "Madras" : "Filmnagar";

  const candidates = [];

  if (gap >= 25) {
    candidates.push(
      `Across ${gap} Years of ${graph.name} Cinema`,
      `From the '${dec1} Reel to the '${dec2}`,
      `Time-Jump Through ${city}`,
      `Two Generations, One Thread`
    );
  } else if (gap >= 12) {
    candidates.push(
      `${gap} Years Between Two Reels`,
      `From '${dec1} ${g1} to '${dec2} ${g2}`,
      `Old School Meets New Wave`,
      `The ${hub} Time Machine`
    );
  }

  if (g1 !== g2) {
    candidates.push(
      `${g1} Meets ${g2}`,
      `From ${g1} to ${g2} in ${links / 2} Hops`,
      `Genre Whiplash · ${city}`,
      `Detour: ${g1} to ${g2}`
    );
  }

  if (startMovie.r >= 8.2 && targetMovie.r >= 8.2) {
    candidates.push(
      `Two Masterpieces, One Bridge`,
      `Hall of Fame Double Feature`,
      `Gold-Standard ${graph.name} Classics`
    );
  }

  if (links >= 6) {
    candidates.push(
      `The Three-Hop Detour`,
      `Long Way Through ${hub}`,
      `Six Degrees of ${graph.industry}`,
      `No Shortcuts in ${city}`
    );
  }

  if (!candidates.length) {
    candidates.push(
      `${hub} Crossroads`,
      `Matinee Double Feature`,
      `Velvet Curtain Mystery`,
      `The ${graph.industry} Bridge`
    );
  }

  return candidates[h % candidates.length];
}

// Smart on-the-fly finder for non-obvious 2-hop (tight bridge) & 3-hop (6-link) puzzles
function findInterestingPair(graph, rng, {
  pool,
  minLinks = 4,
  maxLinks = 6,
  maxBridgesFor4 = 6,
  rule = null,
  maxTries = 180
}) {
  let best = null;

  for (let i = 0; i < maxTries; i++) {
    const a = pool[Math.floor(rng() * pool.length)];
    const b = pool[Math.floor(rng() * pool.length)];
    if (a === b) continue;
    const ma = graph.movies[a];
    const mb = graph.movies[b];
    if (sameFranchise(ma, mb)) continue;

    // Quick reject 1-hop (2-link) and overly obvious 2-hop pairs when no rule restricts paths
    let bridges = 0;
    if (!rule) {
      bridges = countFourLinkBridges(graph, a, b);
      if (bridges === 999) continue; // 2-link direct! NEVER allow!
      if (minLinks >= 6 && bridges > 0) continue; // Need 3+ hops!
      if (bridges > 0 && bridges > maxBridgesFor4) continue; // Too many trivial bridges!
    }

    const sp = findShortestPath(graph, a, b, rule);
    if (!sp || sp.links < minLinks || sp.links > maxLinks) continue;

    // Score interestingness
    const gap = Math.abs((ma.y || 2000) - (mb.y || 2000));
    const diffG = ((ma.g?.[0] || "") !== (mb.g?.[0] || ""));
    let score = (sp.links >= 6 ? 45 : (28 - bridges * 3)) + Math.min(gap, 25) * 0.7 + (diffG ? 10 : 0) + (ma.r + mb.r);
    if (a < 8 && b < 8) score -= 12;

    if (!best || score > best.score) {
      best = { startId: a, targetId: b, shortest: sp, bridges, score };
      // Early exit when we hit an awesome high-scoring puzzle
      if (score >= 68) break;
    }
  }
  return best;
}

// Live BFS distance (in links) from ANY current movie or person node to targetMovieId
// Used for Multiplayer Live Heat Meter (Cold -> Warm -> Hot -> 1 Step Away -> Finished!)
export function getDistanceToTarget(graph, nodeType, nodeId, targetMovieId, rule = null) {
  if (nodeType === "movie" && nodeId === targetMovieId) return 0;
  const startKey = `${nodeType === "movie" ? "m" : "p"}:${nodeId}`;
  const visited = new Set([startKey]);
  const queue = [{ type: nodeType, id: nodeId, depth: 0 }];
  let head = 0;

  while (head < queue.length) {
    const cur = queue[head++];
    if (cur.depth >= 8) continue;

    if (cur.type === "movie") {
      const m = graph.movies[cur.id];
      if (!m) continue;
      for (const entry of m._people) {
        if (rule && !isPersonAllowedFromMovie(m, entry.pid, rule).allowed) continue;
        const key = `p:${entry.pid}`;
        if (!visited.has(key)) {
          visited.add(key);
          queue.push({ type: "person", id: entry.pid, depth: cur.depth + 1 });
        }
      }
    } else {
      const p = graph.people[cur.id];
      if (!p) continue;
      for (const entry of p.movies) {
        const m = graph.movies[entry.movieId];
        if (!m) continue;
        if (rule && !isMovieAllowed(m, targetMovieId, rule).allowed) continue;
        if (m.id === targetMovieId) return cur.depth + 1;
        const key = `m:${m.id}`;
        if (!visited.has(key)) {
          visited.add(key);
          queue.push({ type: "movie", id: m.id, depth: cur.depth + 1 });
        }
      }
    }
  }
  return 9;
}

export function distanceToHeat(dist, finished = false) {
  if (finished || dist === 0) return { level: 5, bars: 5, label: "Finished!" };
  if (dist === 1) return { level: 4, bars: 5, label: "1 click away!" };
  if (dist === 2) return { level: 4, bars: 4, label: "Boiling hot (1 hop)" };
  if (dist === 3) return { level: 3, bars: 3, label: "Warming up" };
  if (dist === 4) return { level: 2, bars: 2, label: "2 hops away" };
  if (dist <= 6) return { level: 1, bars: 1, label: "Exploring" };
  return { level: 0, bars: 1, label: "Far out" };
}

export function getDailyPuzzle(graph, dateStr, isHard = false) {
  const seedKey = `${graph.lang}:${dateStr}:${isHard ? "hard" : "daily"}`;
  const rule = isHard ? getHardRuleForDate(dateStr) : null;
  const dayNum = dayIndexFromDate(dateStr);
  const rng = mulberry32(hashString(seedKey));

  // Organic blend: ~60% pre-scored curated 2-3 hop gems, ~40% organic random recognizable pairs (min 4 links)
  const useCuratedToday = !isHard && graph.curated.length > 0 && (hashString("blend:" + dateStr) % 10 < 6);

  if (useCuratedToday) {
    const idx = ((dayNum % graph.curated.length) + graph.curated.length) % graph.curated.length;
    const item = graph.curated[idx];
    const sp = findShortestPath(graph, item.s, item.t, null);
    if (sp && sp.links >= 4) {
      const sm = graph.movies[item.s];
      const tm = graph.movies[item.t];
      return {
        key: `daily:${dateStr}`,
        date: dateStr,
        isHard: false,
        rule: null,
        maxLinks: null,
        title: craftPuzzleTitle(graph, sm, tm, sp.links, seedKey),
        startId: item.s,
        targetId: item.t,
        optimalLinks: sp.links,
        optimalPath: sp.path
      };
    }
  }

  // Organic random recognizable pair (or Hard Mode)
  let chosen = null;

  if (isHard && graph.curated.length > 0) {
    const baseIdx = ((dayNum + 13) % graph.curated.length + graph.curated.length) % graph.curated.length;
    for (let offset = 0; offset < graph.curated.length; offset++) {
      const item = graph.curated[(baseIdx + offset) % graph.curated.length];
      const sp = findShortestPath(graph, item.s, item.t, rule);
      if (sp && sp.links >= 4 && sp.links <= 8) {
        chosen = { startId: item.s, targetId: item.t, shortest: sp };
        break;
      }
    }
  }

  if (!chosen) {
    // Allow organic variety in bridge density so puzzles feel fresh & natural, while still >= 4 links!
    chosen = findInterestingPair(graph, rng, {
      pool: graph.endpointPool,
      minLinks: 4,
      maxLinks: 6,
      maxBridgesFor4: 18,
      rule,
      maxTries: 180
    });
  }

  if (!chosen) {
    const a = graph.endpointPool[0];
    const b = graph.endpointPool[Math.min(25, graph.endpointPool.length - 1)];
    const sp = findShortestPath(graph, a, b, rule) || findShortestPath(graph, a, b, null);
    chosen = { startId: a, targetId: b, shortest: sp };
  }

  const sm = graph.movies[chosen.startId];
  const tm = graph.movies[chosen.targetId];

  return {
    key: isHard ? `daily:${dateStr}:hard` : `daily:${dateStr}`,
    date: dateStr,
    isHard,
    rule,
    maxLinks: rule && rule.id === "par-limit" ? chosen.shortest.links + 2 : null,
    title: craftPuzzleTitle(graph, sm, tm, chosen.shortest.links, seedKey),
    startId: chosen.startId,
    targetId: chosen.targetId,
    optimalLinks: chosen.shortest.links,
    optimalPath: chosen.shortest.path
  };
}

export function getWeekSchedule(graph) {
  const todayStr = getTodayDateStr();
  const today = new Date(todayStr + "T12:00:00");
  const dow = today.getDay();
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(today);
  monday.setDate(today.getDate() + diffToMon);

  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    const ds = `${y}-${m}-${day}`;
    const isToday = ds === todayStr;
    const isFuture = ds > todayStr;
    const puzzle = getDailyPuzzle(graph, ds, false);
    days.push({
      date: ds,
      weekday: isToday ? "Today" : d.toLocaleDateString("en-US", { weekday: "short" }),
      dayNum: d.getDate(),
      isToday,
      isFuture,
      puzzle
    });
  }
  const rangeLabel = `${new Date(days[0].date + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })} – ${new Date(days[6].date + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
  return { days, rangeLabel };
}

export function getArchivePuzzles(graph, count = 30) {
  const todayStr = getTodayDateStr();
  const today = new Date(todayStr + "T12:00:00");
  const list = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    const ds = `${y}-${m}-${day}`;
    list.push({
      date: ds,
      label: formatShortDate(ds),
      isToday: i === 0,
      puzzle: getDailyPuzzle(graph, ds, false),
      hardPuzzle: getDailyPuzzle(graph, ds, true)
    });
  }
  return list;
}

// Unlimited Free Play & Lobby Rounds — supports Mixed (random + curated), Curated 2-3 Hop, Strict 3-Hop, and Wildcard!
export function getRandomPuzzle(graph, difficulty = "mixed") {
  const rng = Math.random;

  if (difficulty === "wildcard") {
    // Pure random surprise from recognizable films (including occasional quick 1-hop sprints or deep 3-4 hop journeys!)
    for (let tries = 0; tries < 80; tries++) {
      const a = graph.deepPool[Math.floor(rng() * graph.deepPool.length)];
      const b = graph.deepPool[Math.floor(rng() * graph.deepPool.length)];
      if (a === b || sameFranchise(graph.movies[a], graph.movies[b])) continue;
      const sp = findShortestPath(graph, a, b, null);
      if (sp && sp.links >= 2 && sp.links <= 8) {
        const sm = graph.movies[a];
        const tm = graph.movies[b];
        return {
          key: `free:${a}-${b}`,
          isFree: true,
          isHard: false,
          rule: null,
          title: craftPuzzleTitle(graph, sm, tm, sp.links, `wild:${a}-${b}`),
          startId: a,
          targetId: b,
          optimalLinks: sp.links,
          optimalPath: sp.path
        };
      }
    }
  } else if (difficulty === "mixed" || difficulty === "classic") {
    // Organic blend: 50% tight curated-feel, 50% open random recognizable pair (mostly 4-6 links, occasional fun surprise!)
    const tightBridges = rng() < 0.5 ? 5 : 22;
    const found = findInterestingPair(graph, rng, {
      pool: graph.endpointPool,
      minLinks: 4,
      maxLinks: 6,
      maxBridgesFor4: tightBridges,
      maxTries: 200
    });
    if (found) {
      const sm = graph.movies[found.startId];
      const tm = graph.movies[found.targetId];
      return {
        key: `free:${found.startId}-${found.targetId}`,
        isFree: true,
        isHard: false,
        rule: null,
        title: craftPuzzleTitle(graph, sm, tm, found.shortest.links, `${found.startId}-${found.targetId}`),
        startId: found.startId,
        targetId: found.targetId,
        optimalLinks: found.shortest.links,
        optimalPath: found.shortest.path
      };
    }
  } else if (difficulty === "tricky") {
    const found = findInterestingPair(graph, rng, {
      pool: graph.endpointPool,
      minLinks: 6,
      maxLinks: 6,
      maxBridgesFor4: 0,
      maxTries: 320
    }) || (graph.curated.filter(c => c.l >= 6).length
      ? (() => {
          const c6 = graph.curated.filter(c => c.l >= 6);
          const pick = c6[Math.floor(Math.random() * c6.length)];
          return { startId: pick.s, targetId: pick.t, shortest: findShortestPath(graph, pick.s, pick.t, null) };
        })()
      : null);
    if (found && found.shortest) {
      const sm = graph.movies[found.startId];
      const tm = graph.movies[found.targetId];
      return {
        key: `free:${found.startId}-${found.targetId}`,
        isFree: true,
        isHard: false,
        rule: null,
        title: craftPuzzleTitle(graph, sm, tm, found.shortest.links, `tricky:${found.startId}-${found.targetId}`),
        startId: found.startId,
        targetId: found.targetId,
        optimalLinks: found.shortest.links,
        optimalPath: found.shortest.path
      };
    }
  } else {
    const found = findInterestingPair(graph, rng, {
      pool: graph.deepPool,
      minLinks: 6,
      maxLinks: 8,
      maxBridgesFor4: 0,
      maxTries: 350
    });
    if (found) {
      const sm = graph.movies[found.startId];
      const tm = graph.movies[found.targetId];
      return {
        key: `free:${found.startId}-${found.targetId}`,
        isFree: true,
        isHard: false,
        rule: null,
        title: craftPuzzleTitle(graph, sm, tm, found.shortest.links, `deep:${found.startId}-${found.targetId}`),
        startId: found.startId,
        targetId: found.targetId,
        optimalLinks: found.shortest.links,
        optimalPath: found.shortest.path
      };
    }
  }

  const pick = graph.curated[Math.floor(Math.random() * graph.curated.length)] || { s: 0, t: 25 };
  const sp = findShortestPath(graph, pick.s, pick.t, null);
  return {
    key: `free:${pick.s}-${pick.t}`,
    isFree: true,
    isHard: false,
    rule: null,
    title: "Free Play",
    startId: pick.s,
    targetId: pick.t,
    optimalLinks: sp.links,
    optimalPath: sp.path
  };
}

// Generate a single breezy, mainstream Sprint Race puzzle (well-known hits only, 1-2 hops = 2-4 links!)
// Slightly easier & punchier so racing 3, 5, or 10 back-to-back feels thrilling and never ultra-niche!
export function getSprintPuzzle(graph, excludeMovieIds = new Set()) {
  const pool = graph.sprintPool;
  const rng = Math.random;

  // Prefer accessible 4-link (2-hop) puzzles with healthy bridges (and ~20% snappy 2-link 1-hop speed rounds!)
  const wantQuick1Hop = rng() < 0.22;

  for (let tries = 0; tries < 220; tries++) {
    const a = pool[Math.floor(rng() * pool.length)];
    const b = pool[Math.floor(rng() * pool.length)];
    if (a === b) continue;
    if (excludeMovieIds.has(a) || excludeMovieIds.has(b)) continue;
    const ma = graph.movies[a];
    const mb = graph.movies[b];
    if (sameFranchise(ma, mb)) continue;

    const bridges = countFourLinkBridges(graph, a, b);
    if (wantQuick1Hop) {
      // Quick 1-hop (2-link) speed sprint — make sure they don't share the exact same lead hero (c[0]) so it's still fun!
      if (bridges === 999) {
        const sameLead = ma.c?.[0] !== undefined && ma.c[0] === mb.c?.[0];
        if (sameLead && tries < 140) continue;
        const sp = findShortestPath(graph, a, b, null);
        if (sp && sp.links === 2) {
          return {
            startId: a,
            targetId: b,
            startTitle: ma.t,
            targetTitle: mb.t,
            title: craftPuzzleTitle(graph, ma, mb, 2, `sp:${a}-${b}`),
            optimalLinks: sp.links,
            optimalPath: sp.path
          };
        }
      }
    } else {
      // Breezy 2-hop (4-link) sprint with >= 2 bridges so it's solvable fast under race pressure!
      if (bridges >= 2 && bridges !== 999) {
        const sp = findShortestPath(graph, a, b, null);
        if (sp && sp.links === 4) {
          return {
            startId: a,
            targetId: b,
            startTitle: ma.t,
            targetTitle: mb.t,
            title: craftPuzzleTitle(graph, ma, mb, 4, `sp:${a}-${b}`),
            optimalLinks: sp.links,
            optimalPath: sp.path
          };
        }
      }
    }
  }

  // Reliable fallback from sprintPool
  const fallback = findInterestingPair(graph, rng, {
    pool,
    minLinks: 2,
    maxLinks: 4,
    maxBridgesFor4: 999,
    maxTries: 120
  });
  const a = fallback ? fallback.startId : pool[0];
  const b = fallback ? fallback.targetId : pool[Math.min(10, pool.length - 1)];
  const sp = fallback ? fallback.shortest : findShortestPath(graph, a, b, null);
  return {
    startId: a,
    targetId: b,
    startTitle: graph.movies[a].t,
    targetTitle: graph.movies[b].t,
    title: craftPuzzleTitle(graph, graph.movies[a], graph.movies[b], sp.links, `spfb:${a}-${b}`),
    optimalLinks: sp.links,
    optimalPath: sp.path
  };
}

// Generate an ordered deck of N distinct mainstream Sprint puzzles (+ 6 extra backups for skips!)
export function generateSprintDeck(graph, targetWins = 5) {
  const totalNeeded = targetWins + 6;
  const used = new Set();
  const deck = [];
  for (let i = 0; i < totalNeeded; i++) {
    const p = getSprintPuzzle(graph, used);
    used.add(p.startId);
    used.add(p.targetId);
    deck.push(p);
  }
  return deck;
}

export function getTutorialPuzzle(graph) {
  // Recognizable 4-link (2-hop) guided practice puzzle between two well-known movies
  for (let i = 0; i < Math.min(30, graph.endpointPool.length); i++) {
    for (let j = i + 4; j < Math.min(60, graph.endpointPool.length); j++) {
      const a = graph.endpointPool[i];
      const b = graph.endpointPool[j];
      const sp = findShortestPath(graph, a, b, null);
      if (sp && sp.links === 4) {
        return {
          key: `tutorial:${graph.lang}`,
          isTutorial: true,
          isHard: false,
          rule: null,
          title: "Guided Practice Puzzle",
          startId: a,
          targetId: b,
          optimalLinks: 4,
          optimalPath: sp.path
        };
      }
    }
  }
  const pick = graph.curated[0] || { s: 0, t: 10 };
  const sp = findShortestPath(graph, pick.s, pick.t, null);
  return {
    key: `tutorial:${graph.lang}`,
    isTutorial: true,
    isHard: false,
    rule: null,
    title: "Guided Practice Puzzle",
    startId: pick.s,
    targetId: pick.t,
    optimalLinks: sp.links,
    optimalPath: sp.path
  };
}
