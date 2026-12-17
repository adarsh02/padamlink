// Movie-Person Graph Engine, Exact BFS Shortest Path, Curated Non-Obvious Puzzle Generator

const TMDB_IMG = "https://image.tmdb.org/t/p";
const graphCache = {};

export function posterUrl(path, size = "w342") {
  if (!path) return "";
  const full = path.startsWith("@wk/")
    ? "https://upload.wikimedia.org/wikipedia/" + path.slice(4)
    : path;
  if (full.startsWith("http://") || full.startsWith("https://")) {
    const w = size === "w185" ? 185 : size === "w500" ? 500 : 342;
    return `https://wsrv.nl/?url=${encodeURIComponent(full)}&w=${w}&output=webp`;
  }
  return `${TMDB_IMG}/${size}${full}`;
}

export function backdropUrl(path) {
  if (!path) return "";
  const full = path.startsWith("@wk/")
    ? "https://upload.wikimedia.org/wikipedia/" + path.slice(4)
    : path;
  if (full.startsWith("http://") || full.startsWith("https://")) {
    return `https://wsrv.nl/?url=${encodeURIComponent(full)}&w=780&output=webp`;
  }
  return `${TMDB_IMG}/w780${full}`;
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

const DATA_VERSION = "12";
let unifiedPromise = null;

async function loadUnifiedCatalog() {
  if (unifiedPromise) return unifiedPromise;
  unifiedPromise = (async () => {
    const file = `data/south.json?v=${DATA_VERSION}`;
    const res = await fetch(file);
    if (!res.ok) throw new Error(`Failed to load ${file}`);
    const raw = await res.json();

    const photoMap = raw.personPhotos || {};
    const rawPeople = raw.people;
    const pLen = rawPeople.length;
    const people = new Array(pLen);
    for (let id = 0; id < pLen; id++) {
      people[id] = {
        id,
        name: rawPeople[id],
        photo: photoMap[id] || "",
        movies: [],
        roleCounts: { Actor: 0, Director: 0, Composer: 0, Writer: 0 },
        primaryRole: "Actor",
        _vis: 1
      };
    }

    const movies = raw.movies;
    const mLen = movies.length;
    // Reusable scratch mark arrays to avoid allocating 13,300 Maps!
    const seenMark = new Int32Array(pLen);
    const seenPos = new Int32Array(pLen);

    for (let mi = 0; mi < mLen; mi++) {
      const m = movies[mi];
      m.id = mi;
      if (!m.d) m.d = [];
      if (!m.w) m.w = [];
      if (!m.m) m.m = [];
      if (!m.c) m.c = [];
      if (!m.g) m.g = [];
      if (!m.v) m.v = 0;
      if (!m.r) m.r = 0;
      if (!m.p) m.p = "";

      const mark = mi + 1;
      const mPeople = [];
      const addRole = (pid, role, billing) => {
        if (pid < 0 || pid >= pLen) return;
        if (seenMark[pid] !== mark) {
          seenMark[pid] = mark;
          seenPos[pid] = mPeople.length;
          mPeople.push({ pid, roles: [role], billing });
        } else {
          const rec = mPeople[seenPos[pid]];
          if (!rec.roles.includes(role)) rec.roles.push(role);
          if (billing < rec.billing) rec.billing = billing;
        }
      };

      const ds = m.d; for (let i = 0; i < ds.length; i++) addRole(ds[i], "Director", 50);
      const ms = m.m; for (let i = 0; i < ms.length; i++) addRole(ms[i], "Composer", 55);
      const ws = m.w; for (let i = 0; i < ws.length; i++) addRole(ws[i], "Writer", 60);
      const cs = m.c; for (let i = 0; i < cs.length; i++) addRole(cs[i], "Actor", i);

      m._people = mPeople;
      for (let i = 0; i < mPeople.length; i++) {
        const info = mPeople[i];
        const person = people[info.pid];
        person.movies.push({ movieId: mi, roles: info.roles, billing: info.billing });
        const rs = info.roles;
        for (let r = 0; r < rs.length; r++) person.roleCounts[rs[r]]++;
      }
      m._vis = Math.log10(m.v + 10) * 1.25 + (m.p ? 0.65 : 0) + (m.y >= 1990 ? 0.3 : 0);
    }

    for (let id = 0; id < pLen; id++) {
      const p = people[id];
      const pm = p.movies;
      const len = pm.length;
      if (len > 1) {
        pm.sort((a, b) => movies[b.movieId].v - movies[a.movieId].v);
      }
      const rc = p.roleCounts;
      let bestRole = "Actor", bestCnt = rc.Actor;
      if (rc.Director > bestCnt) { bestRole = "Director"; bestCnt = rc.Director; }
      if (rc.Composer > bestCnt) { bestRole = "Composer"; bestCnt = rc.Composer; }
      if (rc.Writer > bestCnt) { bestRole = "Writer"; bestCnt = rc.Writer; }
      p.primaryRole = bestRole;

      const k = len < 3 ? len : 3;
      let sumLog = 0;
      for (let i = 0; i < k; i++) sumLog += Math.log10(movies[pm[i].movieId].v + 10);
      const avgTopLog = k ? sumLog / k : 1;
      p._vis = avgTopLog * 0.9 + Math.log10(len + 1) * 0.65 + (p.photo ? 0.55 : 0);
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
    : movies.filter(m => isModeMovie(m) && m.p && m.v >= 2500 && m.y > 1955 && m.c.length >= 4).map(m => m.id);

  // Keep deepPool & sprintPool strictly inside the verified anti-niche endpointPool!
  const deepPool = endpointPool;

  const sprintMinVotes = code === "ta" ? 4500 : 4000;
  const sprintPool = endpointPool.filter(id => {
    const m = movies[id];
    return m && m.v >= sprintMinVotes && m.y >= 1990;
  });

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

export export function getHardRuleForDate(dateStr) {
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

// Exact Bidirectional Meet-in-the-Middle BFS with Highest-Visibility Tie-Breaking (~30x faster!)
// Always expands the smaller frontier (Start vs Target) layer-by-layer; when frontiers meet,
// picks the meeting node with maximum combined visibility across ALL exact minimum-length paths.
function findShortestPathBidirectional(graph, startMovieId, targetMovieId, rule = null) {
  const startKey = `m:${startMovieId}`;
  const targetKey = `m:${targetMovieId}`;

  const distF = new Map([[startKey, 0]]);
  const scoreF = new Map([[startKey, 0]]);
  const parentF = new Map();
  let layerF = [{ type: "movie", id: startMovieId, key: startKey }];
  let depthF = 0;

  const distB = new Map([[targetKey, 0]]);
  const scoreB = new Map([[targetKey, 0]]);
  const parentB = new Map();
  let layerB = [{ type: "movie", id: targetMovieId, key: targetKey }];
  let depthB = 0;

  const nodeVisOf = (key) => {
    const id = Number(key.slice(2));
    if (key[0] === "p") return graph.people[id]?._vis || 1;
    if (id === startMovieId || id === targetMovieId) return 0;
    return graph.movies[id]?._vis || 1;
  };

  while (layerF.length > 0 && layerB.length > 0 && (depthF + depthB) < 12) {
    const expandForward = layerF.length <= layerB.length;
    const curLayer = expandForward ? layerF : layerB;
    const distSelf = expandForward ? distF : distB;
    const scoreSelf = expandForward ? scoreF : scoreB;
    const parentSelf = expandForward ? parentF : parentB;
    const distOther = expandForward ? distB : distF;
    const scoreOther = expandForward ? scoreB : scoreF;
    const otherDepth = expandForward ? depthB : depthF;
    const nextDepth = (expandForward ? depthF : depthB) + 1;

    const nextLayer = [];
    let bestMeetKey = null;
    let bestTotalScore = -Infinity;

    for (let i = 0; i < curLayer.length; i++) {
      const cur = curLayer[i];
      const curScore = scoreSelf.get(cur.key) || 0;

      if (cur.type === "movie") {
        const m = graph.movies[cur.id];
        const mPeople = m._people;
        for (let j = 0; j < mPeople.length; j++) {
          const entry = mPeople[j];
          const key = `p:${entry.pid}`;
          const prevD = distSelf.get(key);
          if (prevD !== undefined && prevD < nextDepth) continue;

          const person = graph.people[entry.pid];
          const candScore = curScore + (person._vis || 1) + edgeVisibility(entry.roles, entry.billing);

          if (prevD === undefined) {
            distSelf.set(key, nextDepth);
            scoreSelf.set(key, candScore);
            parentSelf.set(key, { prevKey: cur.key, node: { type: "person", id: entry.pid, label: person.name } });
            nextLayer.push({ type: "person", id: entry.pid, key });
          } else if (candScore > (scoreSelf.get(key) ?? -Infinity)) {
            scoreSelf.set(key, candScore);
            parentSelf.set(key, { prevKey: cur.key, node: { type: "person", id: entry.pid, label: person.name } });
          }

          if (distOther.get(key) === otherDepth) {
            const tot = (scoreSelf.get(key) || 0) + (scoreOther.get(key) || 0) - (person._vis || 1);
            if (tot > bestTotalScore) {
              bestTotalScore = tot;
              bestMeetKey = key;
            }
          }
        }
      } else {
        const p = graph.people[cur.id];
        const pMovies = p.movies;
        for (let j = 0; j < pMovies.length; j++) {
          const entry = pMovies[j];
          const m = graph.movies[entry.movieId];
          if (rule && !isMovieAllowed(m, targetMovieId, rule).allowed && m.id !== startMovieId) continue;
          const key = `m:${m.id}`;
          const prevD = distSelf.get(key);
          if (prevD !== undefined && prevD < nextDepth) continue;

          const mVis = (m.id === startMovieId || m.id === targetMovieId) ? 0 : (m._vis || 1);
          const candScore = curScore + mVis + edgeVisibility(entry.roles, entry.billing);

          if (prevD === undefined) {
            distSelf.set(key, nextDepth);
            scoreSelf.set(key, candScore);
            parentSelf.set(key, { prevKey: cur.key, node: { type: "movie", id: m.id, label: m.t } });
            nextLayer.push({ type: "movie", id: m.id, key });
          } else if (candScore > (scoreSelf.get(key) ?? -Infinity)) {
            scoreSelf.set(key, candScore);
            parentSelf.set(key, { prevKey: cur.key, node: { type: "movie", id: m.id, label: m.t } });
          }

          if (distOther.get(key) === otherDepth) {
            const tot = (scoreSelf.get(key) || 0) + (scoreOther.get(key) || 0) - nodeVisOf(key);
            if (tot > bestTotalScore) {
              bestTotalScore = tot;
              bestMeetKey = key;
            }
          }
        }
      }
    }

    if (expandForward) { layerF = nextLayer; depthF = nextDepth; }
    else { layerB = nextLayer; depthB = nextDepth; }

    if (bestMeetKey !== null) {
      // Reconstruct start -> ... -> bestMeetKey
      const leftRev = [];
      let k = bestMeetKey;
      while (k !== startKey) {
        const info = parentF.get(k);
        leftRev.push(info.node);
        k = info.prevKey;
      }
      const sm = graph.movies[startMovieId];
      leftRev.push({ type: "movie", id: sm.id, label: sm.t });
      leftRev.reverse();

      // Reconstruct bestMeetKey -> ... -> target
      k = bestMeetKey;
      while (k !== targetKey) {
        const info = parentB.get(k);
        const nextK = info.prevKey;
        const nid = Number(nextK.slice(2));
        if (nextK[0] === "p") {
          leftRev.push({ type: "person", id: nid, label: graph.people[nid].name });
        } else {
          leftRev.push({ type: "movie", id: nid, label: graph.movies[nid].t });
        }
        k = nextK;
      }

      return { links: leftRev.length - 1, path: leftRev };
    }
  }

  return null;
}

// Exact BFS Shortest Path between two movies — with Highest-Visibility Tie-Breaking!
export function findShortestPath(graph, startMovieId, targetMovieId, rule = null) {
  if (startMovieId === targetMovieId) {
    const m = graph.movies[startMovieId];
    return { links: 0, path: [{ type: "movie", id: m.id, label: m.t }] };
  }

  // Use ultra-fast Bidirectional Meet-in-the-Middle for all symmetric rules (98% of calls!)
  if (!rule || rule.id === "modern-only" || rule.id === "par-limit") {
    return findShortestPathBidirectional(graph, startMovieId, targetMovieId, rule);
  }

  // Asymmetric Hard Mode movie->person rules (no-top-2, no-directors, no-composers)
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

// Clean, crisp puzzle labels (no cheesy auto-generated names)
function craftPuzzleTitle(graph, startMovie, targetMovie, links, seedKey) {
  const s = String(seedKey || "");
  if (s.startsWith("sp:") || s.startsWith("spfb:")) return "Sprint Race";
  if (s.startsWith("wild:") || s.startsWith("tricky:") || s.startsWith("deep:")) return "Random Puzzle";
  const dateMatch = s.match(/(\d{4}-\d{2}-\d{2})/);
  if (dateMatch) {
    const label = formatShortDate(dateMatch[1]);
    return s.includes(":hard") ? `Hard Mode · ${label}` : `${graph.name} Daily · ${label}`;
  }
  return `${graph.name} Cinema Puzzle`;
}

// Fast on-the-fly finder for non-obvious 2-hop (tight bridge) & 3-hop (6-link) puzzles
// Scores candidates via O(1)-hop bridge counts first, then runs findShortestPath ONLY on the top candidate!
function findInterestingPair(graph, rng, {
  pool,
  minLinks = 4,
  maxLinks = 6,
  maxBridgesFor4 = 6,
  rule = null,
  maxTries = 60
}) {
  let best = null;
  let validFound = 0;

  for (let i = 0; i < maxTries; i++) {
    const a = pool[Math.floor(rng() * pool.length)];
    const b = pool[Math.floor(rng() * pool.length)];
    if (a === b) continue;
    const ma = graph.movies[a];
    const mb = graph.movies[b];
    if (sameFranchise(ma, mb)) continue;

    let bridges = 0;
    if (!rule) {
      bridges = countFourLinkBridges(graph, a, b);
      if (bridges === 999) continue; // 2-link direct! NEVER allow!
      if (minLinks >= 6 && bridges > 0) continue; // Need 3+ hops!
      if (bridges > 0 && bridges > maxBridgesFor4) continue; // Too many trivial bridges!
    }

    const estLinks = bridges > 0 ? 4 : 6;
    const gap = Math.abs((ma.y || 2000) - (mb.y || 2000));
    const diffG = ((ma.g?.[0] || "") !== (mb.g?.[0] || ""));
    let score = (estLinks >= 6 ? 45 : (28 - bridges * 2.5)) + Math.min(gap, 25) * 0.7 + (diffG ? 10 : 0) + ((ma.r || 6.5) + (mb.r || 6.5));
    if (a < 8 && b < 8) score -= 12;

    if (!best || score > best.score) {
      const sp = findShortestPath(graph, a, b, rule);
      if (!sp || sp.links < minLinks || sp.links > maxLinks) continue;
      validFound++;
      best = { startId: a, targetId: b, shortest: sp, bridges, score };
      if (score >= 52 || validFound >= 5) break;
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
  if (!graph._dailyCache) graph._dailyCache = new Map();
  if (graph._dailyCache.has(seedKey)) return graph._dailyCache.get(seedKey);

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
      const res = {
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
      graph._dailyCache.set(seedKey, res);
      return res;
    }
  }

  // Organic random recognizable pair (or Hard Mode)
  let chosen = null;

  if (isHard && graph.curated.length > 0) {
    const baseIdx = ((dayNum + 13) % graph.curated.length + graph.curated.length) % graph.curated.length;
    for (let offset = 0; offset < Math.min(12, graph.curated.length); offset++) {
      const item = graph.curated[(baseIdx + offset) % graph.curated.length];
      const sp = findShortestPath(graph, item.s, item.t, rule);
      if (sp && sp.links >= 4 && sp.links <= 8) {
        chosen = { startId: item.s, targetId: item.t, shortest: sp };
        break;
      }
    }
  }

  if (!chosen) {
    chosen = findInterestingPair(graph, rng, {
      pool: graph.endpointPool,
      minLinks: 4,
      maxLinks: 6,
      maxBridgesFor4: 18,
      rule,
      maxTries: 45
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

  const res = {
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
  graph._dailyCache.set(seedKey, res);
  return res;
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

export function getArchivePuzzles(graph, count = 30, isHardTab = false) {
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
      puzzle: isHardTab ? null : getDailyPuzzle(graph, ds, false),
      hardPuzzle: isHardTab ? getDailyPuzzle(graph, ds, true) : null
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
  if (graph._tutorialPuzzle) return graph._tutorialPuzzle;
  // Instant 4-link (2-hop) recognizable practice puzzle from curated list (1 single Bidirectional BFS = ~2ms!)
  const pick = graph.curated.find(c => c.l === 4) || graph.curated[0] || { s: graph.endpointPool[0], t: graph.endpointPool[10] };
  const sp = findShortestPath(graph, pick.s, pick.t, null);
  graph._tutorialPuzzle = {
    key: `tutorial:${graph.lang}`,
    isTutorial: true,
    isHard: false,
    rule: null,
    title: "Guided Practice Puzzle",
    startId: pick.s,
    targetId: pick.t,
    optimalLinks: sp ? sp.links : 4,
    optimalPath: sp ? sp.path : []
  };
  return graph._tutorialPuzzle;
}
