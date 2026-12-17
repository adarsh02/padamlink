import {
  SVG_LOGO, SVG_REEL, SVG_POPCORN, SVG_BRUSH_UNDERLINE, SVG_SQUIGGLE_ARROW,
  SVG_HARD_SIGN, SVG_CLAPPER, SVG_FRAMES, SVG_TICKET_ICON,
  SVG_SUN, SVG_MOON, SVG_PLAY, SVG_EYE, SVG_USER, SVG_MUSIC, SVG_PEN,
  SVG_TROPHY, SVG_SHUFFLE, SVG_FLAG
} from "./svg.js?v=16";
import {
  loadGraph, posterUrl, backdropUrl, personPhotoUrl, personPhotoFallbackUrl, getTodayDateStr, formatShortDate,
  getDailyPuzzle, getHardRuleForDate, getWeekSchedule, getArchivePuzzles, getRandomPuzzle,
  getTutorialPuzzle, findShortestPath, isPersonAllowedFromMovie, isMovieAllowed,
  getDistanceToTarget, distanceToHeat, generateSprintDeck
} from "./graph.js?v=16";
import {
  getSavedLang, setSavedLang, getTheme, toggleTheme,
  getPuzzleRecord, savePuzzleRecord, getLanguageStats,
  getOrCreatePlayerProfile, updatePlayerName, rerollRandomUsername
} from "./storage.js?v=16";
import {
  submitDailyScore, fetchDailyLeaderboard, fetchTopStreaks
} from "./leaderboard.js?v=16";
import {
  MultiplayerClient, getSavedPlayerName, setSavedPlayerName
} from "./multiplayer.js?v=16";
import {
  isSoundMuted, toggleSoundMute, playCountdownTick, playGoChime,
  playLinkClick, playPuzzleSolved, playSprintVictory, playFriendScored, playErrorBuzz
} from "./sound.js?v=16";

// ============================================================================
// App State
// ============================================================================
const state = {
  lang: null,          // "ta" | "te" | null
  graph: null,
  view: "gate",        // "gate" | "home" | "entry" | "play" | "archive" | "lobby"
  activePuzzle: null,
  session: null,
  timerHandle: null,
  countdownHandle: null,
  closingTickHandle: null,
  isCountingDown: false,
  peekedDates: new Set(),
  archiveTab: "daily",
  lbTab: "daily",      // "daily" | "hard" | "streaks"
  lbDate: null,
  creditQuery: "",
  filmSort: "popular",
  dropdownOpen: false,
  mobileOpen: false,
  // Multiplayer state
  mp: null,
  mpRoom: null,
  mpSelectedResultId: null,
  prefillLobbyCode: "",
  sprint: null // { goal, deck, puzzleIndex, solvedCount, totalLinks, startedAt, solvedLog }
};

// ============================================================================
// Utilities
// ============================================================================
function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function initials(name) {
  const parts = String(name || "?").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatTime(ms) {
  const totalSec = Math.max(0, Math.floor((ms || 0) / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function showToast(msg) {
  const root = document.getElementById("toast-root");
  root.innerHTML = `<div class="toast" role="status">${esc(msg)}</div>`;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => { root.innerHTML = ""; }, 2800);
}

function cancelCountdown() {
  if (state.countdownHandle) {
    clearInterval(state.countdownHandle);
    state.countdownHandle = null;
  }
  state.isCountingDown = false;
}

function renderPosterImgPriority(movie, size = "w342") {
  const url = posterUrl(movie?.p, size);
  const fallback = `<div class="poster-fallback-art"><strong>${esc(movie?.t || "Film")}</strong><small>${movie?.y || ""}</small></div>`;
  if (!url) return fallback;
  return `${fallback}<img src="${esc(url)}" alt="${esc(movie.t)}" decoding="async" style="position:relative;z-index:2;" onerror="this.style.display='none';" />`;
}

// ============================================================================
// Header & Navigation
// ============================================================================
function renderHeader() {
  const header = document.getElementById("site-header");
  const theme = getTheme();
  const lang = state.lang;
  const inLobby = !!state.mpRoom;
  const profile = getOrCreatePlayerProfile();
  const stats = lang ? getLanguageStats(lang) : null;

  header.innerHTML = `
    <div class="header-inner">
      <div class="header-left">
        <a href="#/" class="logo-link" id="nav-home" aria-label="PadamLink Home">
          ${SVG_LOGO}
          ${lang ? `<span class="sticker ${lang === "ta" ? "sticker-teal" : "sticker-paper"}" style="font-size:10px;padding:2px 7px;margin-left:-4px;">${lang === "ta" ? "Tamil" : "Telugu"}</span>` : ""}
        </a>
        ${lang ? `
        <nav class="header-nav" aria-label="Main navigation">
          <div class="dropdown-wrap">
            <button type="button" class="nav-item ${state.view === "entry" || state.view === "play" ? "active" : ""}" id="play-menu-btn" aria-expanded="${state.dropdownOpen}">
              Play
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"></path></svg>
            </button>
            <div class="dropdown-menu ${state.dropdownOpen ? "open" : ""}" id="play-dropdown" role="menu">
              <button class="dropdown-link" data-nav="daily">
                <strong>Today's Puzzle</strong>
                <span>Daily ${lang === "ta" ? "Tamil" : "Telugu"} movie connection</span>
              </button>
              <button class="dropdown-link" data-nav="hard">
                <strong>Hard Mode <span class="sticker sticker-red" style="font-size:9px;padding:1px 5px;transform:none;">Beta</span></strong>
                <span>Daily puzzle with an extra rule</span>
              </button>
              <button class="dropdown-link" data-nav="lobby">
                <strong>Play with Friends <span class="sticker" style="font-size:9px;padding:1px 5px;transform:none;">Live</span></strong>
                <span>2+ player lobby &amp; First to 3/5/10 Sprint</span>
              </button>
              <button class="dropdown-link" data-nav="freeplay">
                <strong>Free Play</strong>
                <span>Unlimited random or custom pairs</span>
              </button>
              <button class="dropdown-link" data-nav="tutorial">
                <strong>Tutorial</strong>
                <span>Guided 4-link practice puzzle</span>
              </button>
            </div>
          </div>
          <button type="button" class="nav-item ${state.view === "lobby" ? "active" : ""}" data-nav="lobby">
            Multiplayer ${inLobby ? `<span class="live-dot" title="In live lobby"></span>` : ""}
          </button>
          <button type="button" class="nav-item ${state.view === "leaderboard" ? "active" : ""}" data-nav="leaderboard">Leaderboard</button>
          <button type="button" class="nav-item ${state.view === "archive" ? "active" : ""}" data-nav="archive">Archive</button>
          <button type="button" class="nav-item" data-nav="stats">Stats</button>
        </nav>` : ""}
      </div>

      <div class="header-right">
        ${lang && stats ? `
        <button type="button" class="streak-pill" id="header-streak-btn" title="${stats.streak > 0 ? `${stats.streak}-day daily streak! Click for stats.` : "Play today's puzzle to start a streak!"}">
          <span>🔥</span><span>${stats.streak}</span>
        </button>
        <button type="button" class="player-name-chip" id="header-profile-btn" title="Playing as ${esc(profile.name)} — click to edit name">
          ${SVG_USER}<span>${esc(profile.name)}</span>
        </button>
        <div class="lang-pill" role="group" aria-label="Choose cinema language">
          <button type="button" class="lang-pill-btn ${lang === "ta" ? "active" : ""}" data-switch-lang="ta">Tamil</button>
          <button type="button" class="lang-pill-btn ${lang === "te" ? "active" : ""}" data-switch-lang="te">Telugu</button>
        </div>` : ""}

        <button type="button" class="icon-btn" id="sound-toggle-btn" title="${isSoundMuted() ? "Unmute sound effects" : "Mute sound effects"}" aria-label="Toggle sound effects">
          ${isSoundMuted()
            ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`
            : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`
          }
        </button>

        <button type="button" class="icon-btn" id="theme-toggle-btn" title="${theme === "dark" ? "Matinee (light)" : "Evening show (dark)"}" aria-label="Toggle color theme">
          ${theme === "dark" ? SVG_MOON : SVG_SUN}
        </button>

        ${lang ? `
        <button type="button" class="mobile-menu-btn icon-btn" id="mobile-menu-btn" aria-label="Open menu">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M3 12h18M3 6h18M3 18h18"/></svg>
        </button>` : ""}
      </div>
    </div>
  `;

  document.getElementById("nav-home")?.addEventListener("click", e => {
    e.preventDefault();
    if (state.lang) goHome();
  });

  document.getElementById("header-streak-btn")?.addEventListener("click", () => openStatsModal());
  document.getElementById("header-profile-btn")?.addEventListener("click", () => openProfileModal());

  document.getElementById("sound-toggle-btn")?.addEventListener("click", () => {
    const muted = toggleSoundMute();
    renderHeader();
    showToast(muted ? "Sound effects muted" : "Sound effects on 🔊");
  });

  document.getElementById("theme-toggle-btn")?.addEventListener("click", () => {
    toggleTheme();
    renderHeader();
  });

  document.getElementById("play-menu-btn")?.addEventListener("click", e => {
    e.stopPropagation();
    state.dropdownOpen = !state.dropdownOpen;
    document.getElementById("play-dropdown")?.classList.toggle("open", state.dropdownOpen);
  });

  document.getElementById("mobile-menu-btn")?.addEventListener("click", () => {
    state.mobileOpen = !state.mobileOpen;
    renderMobileDrawer();
  });

  header.querySelectorAll("[data-nav]").forEach(btn => {
    btn.addEventListener("click", () => {
      state.dropdownOpen = false;
      handleNav(btn.dataset.nav);
    });
  });

  header.querySelectorAll("[data-switch-lang]").forEach(btn => {
    btn.addEventListener("click", () => {
      const targetLang = btn.dataset.switchLang;
      if (targetLang !== state.lang) switchLanguage(targetLang);
    });
  });
}

function renderMobileDrawer() {
  const drawer = document.getElementById("mobile-drawer");
  if (!state.mobileOpen || !state.lang) {
    drawer.classList.remove("open");
    drawer.innerHTML = "";
    return;
  }
  drawer.classList.add("open");
  drawer.innerHTML = `
    <div class="ticket mobile-drawer-sheet">
      <div class="mobile-drawer-links">
        <button data-mnav="home">Home</button>
        <button data-mnav="daily">Today's Puzzle</button>
        <button data-mnav="hard">Hard Mode <span class="sticker sticker-red" style="font-size:9px;transform:none;">Beta</span></button>
        <button data-mnav="lobby">Multiplayer Lobby <span class="sticker" style="font-size:9px;transform:none;">Live</span></button>
        <button data-mnav="leaderboard">Daily Leaderboard</button>
        <button data-mnav="archive">Back Catalogue (Archive)</button>
        <button data-mnav="freeplay">Free Play &amp; Custom Pair</button>
        <button data-mnav="tutorial">Guided Tutorial</button>
        <button data-mnav="stats">Your Stats &amp; Streak</button>
        <button data-mnav="profile">Edit Player Name</button>
        <button data-mnav="howto">How to Play</button>
      </div>
      <hr class="perf" />
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <button class="btn-ticket" style="padding:8px 12px;font-size:15px;" data-mnav="gate">Switch Cinema</button>
        <button class="btn-outline" style="padding:8px 12px;font-size:15px;" id="close-mobile-drawer">Close</button>
      </div>
    </div>
  `;
  drawer.querySelector("#close-mobile-drawer")?.addEventListener("click", () => {
    state.mobileOpen = false;
    renderMobileDrawer();
  });
  drawer.querySelectorAll("[data-mnav]").forEach(b => {
    b.addEventListener("click", () => {
      state.mobileOpen = false;
      renderMobileDrawer();
      handleNav(b.dataset.mnav);
    });
  });
}

function handleNav(dest) {
  if (dest === "home") return goHome();
  if (dest === "gate") return openLanguageGate();
  if (dest === "daily") return openDailyEntry(getTodayDateStr(), false);
  if (dest === "hard") return openDailyEntry(getTodayDateStr(), true);
  if (dest === "lobby") return openLobbyView();
  if (dest === "leaderboard") return openLeaderboardView();
  if (dest === "archive") return openArchive();
  if (dest === "tutorial") return startTutorial();
  if (dest === "freeplay") return openFreePlayModal();
  if (dest === "stats") return openStatsModal();
  if (dest === "profile") return openProfileModal();
  if (dest === "howto") return openHowToPlayModal();
}

// ============================================================================
// Language Choice Gate ("Choose Your Cinema")
// ============================================================================
async function openLanguageGate() {
  cancelCountdown();
  stopTimer();
  state.session = null;
  state.activePuzzle = null;
  state.view = "gate";
  updateGameBanner();
  renderHeader();

  const app = document.getElementById("app");
  app.innerHTML = `
    <section class="lang-gate house-lights grain">
      <div class="hero-decor-left">${SVG_REEL}</div>
      <div class="hero-decor-right">${SVG_POPCORN}</div>
      <div class="lang-gate-inner">
        <div class="sticker">PadamLink · Tamil &amp; Telugu Cinema</div>
        <h1 class="marquee-text lang-gate-title">
          Choose Your <span class="hero-h1-highlight">Cinema${SVG_BRUSH_UNDERLINE}</span>
        </h1>
        <p class="lang-gate-sub">
          Connect two films through their cast, directors, writers, and music composers. Play daily puzzles or race friends live in a multiplayer lobby.
        </p>

        <div class="lang-cards-grid">
          <div class="ticket ticket-punched lang-ticket-card tamil" id="pick-ta" role="button" tabindex="0">
            <div style="display:flex;justify-content:space-between;align-items:baseline;">
              <span class="slug-ink">Kollywood Edition</span>
              <span class="mono" style="font-size:11px;color:var(--ticket-muted);">ADMIT ONE · TA</span>
            </div>
            <h2 class="marquee-text" style="font-size:44px;margin:6px 0 4px;color:var(--ticket-ink);">Tamil Cinema</h2>
            <p style="margin:0;font-size:13px;color:var(--ticket-muted);line-height:1.45;">
              Connect Tamil classics &amp; modern blockbusters — bridge freely through any Tamil or Telugu film in our shared South cinema catalog.
            </p>
            <div class="lang-poster-strip" id="gate-posters-ta">
              <div class="lang-poster-mini"><div class="mini-fallback">Loading…</div></div>
              <div class="lang-poster-mini"></div>
              <div class="lang-poster-mini"></div>
              <div class="lang-poster-mini"></div>
            </div>
            <hr class="perf" style="margin:10px 0 14px;" />
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
              <span class="slug-ink" id="gate-stats-ta">Tamil Puzzles · Shared TA+TE Graph</span>
              <span class="sticker sticker-teal" style="font-size:10px;transform:none;">Kollywood</span>
            </div>
            <button type="button" class="btn-marquee w-full" style="padding:12px 16px;font-size:22px;">
              Enter Tamil Cinema
            </button>
          </div>

          <div class="ticket ticket-punched lang-ticket-card telugu" id="pick-te" role="button" tabindex="0">
            <div style="display:flex;justify-content:space-between;align-items:baseline;">
              <span class="slug-ink">Tollywood Edition</span>
              <span class="mono" style="font-size:11px;color:var(--ticket-muted);">ADMIT ONE · TE</span>
            </div>
            <h2 class="marquee-text" style="font-size:44px;margin:6px 0 4px;color:var(--ticket-ink);">Telugu Cinema</h2>
            <p style="margin:0;font-size:13px;color:var(--ticket-muted);line-height:1.45;">
              Connect Telugu classics &amp; modern blockbusters — bridge freely through any Telugu or Tamil film in our shared South cinema catalog.
            </p>
            <div class="lang-poster-strip" id="gate-posters-te">
              <div class="lang-poster-mini"><div class="mini-fallback">Loading…</div></div>
              <div class="lang-poster-mini"></div>
              <div class="lang-poster-mini"></div>
              <div class="lang-poster-mini"></div>
            </div>
            <hr class="perf" style="margin:10px 0 14px;" />
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
              <span class="slug-ink" id="gate-stats-te">Telugu Puzzles · Shared TA+TE Graph</span>
              <span class="sticker" style="font-size:10px;transform:none;">Tollywood</span>
            </div>
            <button type="button" class="btn-lobby w-full" style="padding:12px 16px;font-size:22px;">
              Enter Telugu Cinema
            </button>
          </div>
        </div>
      </div>
    </section>
  `;

  document.getElementById("pick-ta")?.addEventListener("click", () => selectLanguageAndGo("ta"));
  document.getElementById("pick-te")?.addEventListener("click", () => selectLanguageAndGo("te"));

  for (const code of ["ta", "te"]) {
    loadGraph(code).then(g => {
      const strip = document.getElementById(`gate-posters-${code}`);
      const statsEl = document.getElementById(`gate-stats-${code}`);
      if (statsEl) statsEl.textContent = `${g.movies.length.toLocaleString()} TA+TE Films · ${g.endpointPool.length} Puzzles`;
      if (!strip) return;
      const top4 = g.movies.filter(m => m.p && (m.l === code || m.l === "bi")).slice(0, 4);
      strip.innerHTML = top4.map(m => `
        <div class="lang-poster-mini" title="${esc(m.t)}">
          <div class="mini-fallback">${esc(m.t)}</div>
          <img src="${esc(posterUrl(m.p, "w185"))}" alt="${esc(m.t)}" loading="lazy" style="position:relative;z-index:2;" onerror="this.style.display='none';" />
        </div>
      `).join("");
    }).catch(() => {});
  }
}

async function selectLanguageAndGo(lang) {
  setSavedLang(lang);
  state.lang = lang;
  showLoadingScreen(`Loading ${lang === "ta" ? "Tamil" : "Telugu"} cinema catalog…`);
  state.graph = await loadGraph(lang);
  goHome();
}

async function switchLanguage(newLang) {
  if ((state.session && !state.session.ended) || state.mpRoom) {
    const ok = await showConfirmDialog({
      title: `Switch to ${newLang === "ta" ? "Tamil" : "Telugu"} Cinema?`,
      description: state.mpRoom
        ? "Switching languages will leave your current multiplayer lobby."
        : "Your current puzzle run will end and you'll switch to the other cinema catalog.",
      confirmLabel: `Switch to ${newLang === "ta" ? "Tamil" : "Telugu"}`,
      cancelLabel: "Stay Here"
    });
    if (!ok) return;
    if (state.mp) leaveMultiplayerLobby(false);
  }
  cancelCountdown();
  stopTimer();
  state.session = null;
  state.activePuzzle = null;
  setSavedLang(newLang);
  state.lang = newLang;
  showLoadingScreen(`Loading ${newLang === "ta" ? "Tamil" : "Telugu"} cinema catalog…`);
  state.graph = await loadGraph(newLang);
  showToast(`Switched to ${newLang === "ta" ? "Tamil (Kollywood)" : "Telugu (Tollywood)"} · ${state.graph.movies.length.toLocaleString()} Movies`);
  goHome();
}

function showLoadingScreen(label = "Loading…") {
  document.getElementById("app").innerHTML = `
    <div style="min-height:60vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:32px;">
      <div style="width:60px;">${SVG_REEL}</div>
      <div class="marquee-text" style="font-size:28px;">${esc(label)}</div>
    </div>
  `;
}

// ============================================================================
// Home Page (Exact PadamLink Cinema Ticket Aesthetic)
// ============================================================================
function goHome() {
  cancelCountdown();
  stopTimer();
  state.session = null;
  state.activePuzzle = null;
  state.view = "home";
  updateGameBanner();
  renderHeader();

  const g = state.graph;
  const todayStr = getTodayDateStr();
  const daily = getDailyPuzzle(g, todayStr, false);
  const hardRule = getHardRuleForDate(todayStr);
  const startMovie = g.movies[daily.startId];
  const targetMovie = g.movies[daily.targetId];
  const dailyRec = getPuzzleRecord(g.lang, daily.key, startMovie.t, targetMovie.t);
  const hardRec = getPuzzleRecord(g.lang, `daily:${todayStr}:hard`);
  const schedule = getWeekSchedule(g);
  const demo = getTutorialPuzzle(g);
  const profile = getOrCreatePlayerProfile();
  const stats = getLanguageStats(g.lang);

  const app = document.getElementById("app");
  app.innerHTML = `
    <!-- HERO -->
    <section class="hero-section house-lights grain">
      <div class="hero-decor-left">${SVG_REEL}</div>
      <div class="hero-decor-right">${SVG_POPCORN}</div>

      <div class="hero-grid">
        <div class="hero-intro">
          <div class="sticker">A Daily ${esc(g.name)} Movie Game</div>
          <h1 class="marquee-text hero-h1">
            Connect the<br />
            <span class="hero-h1-highlight">Movies${SVG_BRUSH_UNDERLINE}</span>
          </h1>
          <p class="hero-sub">
            Connect two ${esc(g.name)} movies through their cast, directors, writers, and music composers — solo or live with friends.
          </p>
          <div class="hero-meta-row">
            <a href="#how-its-played" class="hero-text-link">How it's played</a>
            <span style="opacity:0.35;">·</span>
            <button type="button" class="hero-text-link" id="hero-freeplay-link">Free Play</button>
            <span style="opacity:0.35;">·</span>
            <button type="button" class="hero-text-link" id="hero-lb-link">Leaderboard</button>
            <span style="opacity:0.35;">·</span>
            <button type="button" class="hero-text-link" id="hero-name-link" style="font-size:12px;">Playing as <strong>${esc(profile.name)}</strong> (Change)</button>
          </div>
        </div>

        <!-- SPLIT PUNCHED HOME TICKET -->
        <div class="home-ticket-shell">
          <div class="home-ticket-top">
            <div class="home-ticket-head">
              <span class="slug-ink">Today's puzzle</span>
              <span class="mono" style="font-size:11px;font-weight:700;text-transform:uppercase;color:var(--ticket-muted);">${esc(formatShortDate(todayStr))}</span>
            </div>
            <h3 class="marquee-text home-ticket-title">${esc(startMovie.t)} <span style="color:var(--ticket-accent);">→</span> ${dailyRec ? esc(targetMovie.t) : "?"}</h3>
            <hr class="perf" />

            <div class="ticket-posters-row">
              <div class="ticket-poster-col">
                <div class="poster-frame">
                  <div class="poster-box">
                    ${renderPosterImgPriority(startMovie, "w342")}
                  </div>
                </div>
                <span class="poster-caption" title="${esc(startMovie.t)}">${esc(startMovie.t)}</span>
              </div>

              ${SVG_SQUIGGLE_ARROW()}

              <div class="ticket-poster-col">
                <div class="poster-frame">
                  <div class="poster-box">
                    ${dailyRec
                      ? renderPosterImgPriority(targetMovie, "w342")
                      : `<div class="poster-mystery"><span class="marquee-text">?</span></div>`
                    }
                  </div>
                </div>
                <span class="poster-caption" title="${dailyRec ? esc(targetMovie.t) : "Hidden until reveal"}">${dailyRec ? esc(targetMovie.t) : "Target Film"}</span>
              </div>
            </div>

            ${dailyRec && dailyRec.won ? `
              <div style="text-align:center;margin-bottom:10px;font-family:var(--font-mono);font-size:12px;font-weight:700;color:var(--reel);">
                ✓ Solved in ${dailyRec.links} links · ${formatTime(dailyRec.timeMs)} ${stats.streak > 0 ? `· 🔥 ${stats.streak}-day streak` : ""}
              </div>
            ` : stats.streak > 0 ? `
              <div style="text-align:center;margin-bottom:10px;font-family:var(--font-mono);font-size:12px;font-weight:700;color:var(--ticket-accent);">
                🔥 ${stats.streak}-day streak · Play today to keep it alive!
              </div>
            ` : ""}

            <button type="button" class="btn-marquee home-daily-cta" id="home-play-daily">
              ${dailyRec ? "Replay Today's Puzzle" : "Play Today's Puzzle"}
            </button>
          </div>

          <div class="home-ticket-modes">
            <!-- Live Multiplayer Lobby Mode Stub -->
            <section class="mode-card">
              <svg class="mode-trim" width="100%" height="6" aria-hidden="true">
                <defs>
                  <pattern id="film-trim" width="16" height="6" patternUnits="userSpaceOnUse">
                    <path d="M0 0H16V6H0Z M4 1V5H9V1Z" fill="currentColor" fill-rule="evenodd"></path>
                  </pattern>
                </defs>
                <rect width="100%" height="6" fill="url(#film-trim)"></rect>
              </svg>
              <div class="mode-heading">
                <span class="mode-icon-circle">${SVG_TROPHY}</span>
                <h2 class="marquee-text">Multiplayer</h2>
                <span class="sticker" style="font-size:9px;padding:1px 5px;transform:none;margin-left:auto;">Live</span>
              </div>
              <div class="mode-detail">2+ friends lobby &amp; live race</div>
              <button type="button" class="mode-btn" id="home-lobby-btn">
                ${SVG_PLAY}
                <span class="marquee-text">Play with Friends</span>
              </button>
            </section>

            <!-- Hard Mode Stub -->
            <section class="mode-card hard-mode">
              <svg class="mode-trim" width="100%" height="6" aria-hidden="true">
                <defs>
                  <pattern id="hazard-trim" width="16" height="6" patternUnits="userSpaceOnUse">
                    <path d="M-6 6L0 0H8L2 6Z M10 6L16 0H24L18 6Z" fill="currentColor"></path>
                  </pattern>
                </defs>
                <rect width="100%" height="6" fill="url(#hazard-trim)"></rect>
              </svg>
              <div class="mode-heading">
                ${SVG_HARD_SIGN}
                <h2 class="marquee-text">Hard Mode</h2>
                <span class="sticker sticker-red" style="font-size:9px;padding:1px 5px;transform:none;margin-left:auto;">Beta</span>
              </div>
              <div class="mode-detail">
                <span>${esc(hardRule.short)}</span>
                <span class="mono" style="margin-left:auto;font-size:10px;opacity:0.85;">${hardRec && hardRec.won ? `✓ ${hardRec.links}` : "Daily Twist"}</span>
              </div>
              <button type="button" class="mode-btn" id="home-hard-btn">
                ${SVG_PLAY}
                <span class="marquee-text">Play Hard Mode</span>
              </button>
            </section>
          </div>
        </div>
      </div>
    </section>

    <!-- THIS WEEK'S SCHEDULE -->
    <section class="band-alt">
      <div class="valance band-valance" style="--valance-fill:var(--background)"></div>
      <div class="schedule-wrap">
        <div class="schedule-header">
          <h2 class="marquee-text" style="margin:0;font-size:26px;">This Week's Schedule</h2>
          <span class="mono" style="font-size:12px;color:var(--ticket-muted);">${esc(schedule.rangeLabel)}</span>
        </div>
        <ol class="schedule-list">
          ${schedule.days.map(d => {
            const sm = g.movies[d.puzzle.startId];
            const tm = g.movies[d.puzzle.targetId];
            const rec = getPuzzleRecord(g.lang, d.puzzle.key, sm.t, tm.t);
            const isPeeked = state.peekedDates.has(d.date);
            return `
              <li class="schedule-row ${d.isToday ? "is-today" : ""}">
                <time class="schedule-date">
                  <span class="day-lbl">${esc(d.weekday)}</span>
                  <span>${d.dayNum}</span>
                </time>
                <div style="flex:1;min-width:0;">
                  <div class="schedule-title">
                    ${d.isFuture
                      ? `<span style="opacity:0.55;">Unlocks ${esc(d.weekday)}</span>`
                      : `${esc(sm.t)} <span style="color:var(--ticket-accent);">→</span> ${(isPeeked || (rec && rec.won)) ? esc(tm.t) : "?"}`}
                    ${rec && rec.won ? `<span class="mono" style="font-size:11px;color:var(--reel);margin-left:6px;">✓ ${rec.links} links</span>` : ""}
                  </div>
                  ${!d.isFuture && (isPeeked || (rec && rec.won)) ? `<div class="schedule-peek">${sm.y || "—"} → ${tm.y || "—"} · Optimal ${d.puzzle.optimalLinks} links</div>` : ""}
                </div>
                <div class="schedule-actions">
                  ${d.isToday ? `
                    <button type="button" class="schedule-play-pill" data-play-date="${d.date}">Play Now</button>
                  ` : !d.isFuture ? `
                    <button type="button" class="schedule-link" data-play-date="${d.date}">${rec ? "Replay" : "Play"}</button>
                    <button type="button" class="schedule-link" style="display:inline-flex;align-items:center;gap:4px;color:var(--ticket-muted);text-decoration:none;" data-peek-date="${d.date}" title="View movies">
                      ${SVG_EYE}<span>Movies</span>
                    </button>
                  ` : `<span class="mono" style="font-size:11px;color:var(--ticket-muted);">Upcoming</span>`}
                </div>
              </li>
            `;
          }).join("")}
        </ol>
        <div style="margin-top:16px;display:flex;justify-content:space-between;align-items:center;gap:12px;">
          <button type="button" class="hero-text-link" id="home-browse-archive">Browse the Archive →</button>
          <button type="button" class="hero-text-link" id="home-switch-cinema" style="font-size:12px;">
            Switch to ${g.lang === "ta" ? "Telugu" : "Tamil"} Cinema
          </button>
        </div>
      </div>
    </section>

    <!-- HOW IT'S PLAYED -->
    <section class="band-base" id="how-its-played">
      <div class="valance band-valance" style="--valance-fill:var(--color-velvet-925)"></div>
      <div class="ticket ticket-punched howto-ticket">
        <div class="text-center">
          <h2 class="marquee-text" style="font-size:36px;margin:0;color:var(--ticket-ink);">How it's played</h2>
        </div>

        <ol class="chain-demo-list" aria-label="Example movie connection">
          ${demo.optimalPath.map((node, i) => {
            const isLast = i === demo.optimalPath.length - 1;
            const cls = isLast ? "target" : node.type === "movie" ? "film" : "person";
            return `
              ${i > 0 ? `<li aria-hidden="true">${SVG_SQUIGGLE_ARROW()}</li>` : ""}
              <li>
                <span class="chain-chip ${cls}">
                  ${isLast ? `<span class="mono" style="font-size:10px;opacity:0.85;">END</span>` : ""}
                  <span>${esc(node.label)}</span>
                </span>
              </li>
            `;
          }).join("")}
        </ol>
        <div class="text-center mt-2">
          <span class="mono" style="font-size:12px;color:var(--ticket-muted);">${demo.optimalLinks} links</span>
        </div>

        <hr class="perf" style="margin:22px 0;" />

        <div class="howto-steps-grid">
          <div class="howto-step">
            ${SVG_CLAPPER}
            <h3 class="marquee-text">Pick a person</h3>
            <p>Choose from the film's cast or crew, including directors, writers, and music composers.</p>
          </div>
          <div class="howto-step">
            ${SVG_FRAMES}
            <h3 class="marquee-text">Pick a film</h3>
            <p>Choose another ${esc(g.name)} movie from that person's credits.</p>
          </div>
          <div class="howto-step">
            ${SVG_TICKET_ICON}
            <h3 class="marquee-text">Reach the target</h3>
            <p>Keep connecting until you land on the target film — or outscore friends in a live lobby.</p>
          </div>
        </div>

        <div class="text-center" style="margin-top:24px;">
          <button type="button" class="btn-marquee" style="padding:11px 26px;font-size:20px;" id="home-play-tutorial">
            Play tutorial
          </button>
        </div>
      </div>
    </section>

    <!-- FOOTER -->
    <footer class="site-footer">
      <div class="valance band-valance" style="--valance-fill:var(--color-velvet-950)"></div>
      <div class="footer-inner">
        <div class="footer-top">
          <div class="mono" style="font-size:12px;">
            <strong style="letter-spacing:0.08em;">PADAMLINK</strong> · Tamil &amp; Telugu Cinema Edition
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="icon-btn" id="footer-lobby" style="font-size:12px;font-weight:600;">Multiplayer Lobby</button>
            <button type="button" class="icon-btn" id="footer-howto" style="font-size:12px;font-weight:600;">How to Play</button>
            <button type="button" class="icon-btn" id="footer-stats" style="font-size:12px;font-weight:600;">Your Stats</button>
            <button type="button" class="icon-btn" id="footer-gate" style="font-size:12px;font-weight:600;">Change Language</button>
          </div>
        </div>
        <div class="footer-bottom">
          <span>${g.movies.length.toLocaleString()} connected ${esc(g.name)} movies · ${g.people.length.toLocaleString()} cast &amp; crew · Curated &amp; random puzzles.</span>
          <span>Film metadata &amp; artwork sourced from TMDB, IMDb, and Wikidata.</span>
        </div>
      </div>
    </footer>
  `;

  document.getElementById("home-play-daily")?.addEventListener("click", () => openDailyEntry(todayStr, false));
  document.getElementById("home-hard-btn")?.addEventListener("click", () => openDailyEntry(todayStr, true));
  document.getElementById("home-lobby-btn")?.addEventListener("click", () => openLobbyView());
  document.getElementById("hero-freeplay-link")?.addEventListener("click", () => openFreePlayModal());
  document.getElementById("hero-lb-link")?.addEventListener("click", () => openLeaderboardView());
  document.getElementById("hero-name-link")?.addEventListener("click", () => openProfileModal());
  document.getElementById("home-browse-archive")?.addEventListener("click", () => openArchive());
  document.getElementById("home-play-tutorial")?.addEventListener("click", () => startTutorial());
  document.getElementById("home-switch-cinema")?.addEventListener("click", () => switchLanguage(g.lang === "ta" ? "te" : "ta"));
  document.getElementById("footer-lobby")?.addEventListener("click", () => openLobbyView());
  document.getElementById("footer-howto")?.addEventListener("click", () => openHowToPlayModal());
  document.getElementById("footer-stats")?.addEventListener("click", () => openStatsModal());
  document.getElementById("footer-gate")?.addEventListener("click", () => openLanguageGate());

  app.querySelectorAll("[data-play-date]").forEach(btn => {
    btn.addEventListener("click", () => openDailyEntry(btn.dataset.playDate, false));
  });
  app.querySelectorAll("[data-peek-date]").forEach(btn => {
    btn.addEventListener("click", () => {
      const ds = btn.dataset.peekDate;
      if (state.peekedDates.has(ds)) state.peekedDates.delete(ds);
      else state.peekedDates.add(ds);
      goHome();
    });
  });

  window.scrollTo({ top: 0, behavior: "instant" });
}

// ============================================================================
// Archive (Back Catalogue)
// ============================================================================
function openArchive() {
  cancelCountdown();
  stopTimer();
  state.session = null;
  state.activePuzzle = null;
  state.view = "archive";
  updateGameBanner();
  renderHeader();

  const g = state.graph;
  const isHardTab = state.archiveTab === "hard";
  const entries = getArchivePuzzles(g, 30, isHardTab);

  const app = document.getElementById("app");
  app.innerHTML = `
    <div class="archive-container">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:14px;margin-bottom:22px;">
        <div>
          <span class="slug">Back Catalogue · ${esc(g.name)}</span>
          <h1 class="marquee-text" style="font-size:clamp(38px,6vw,56px);margin:6px 0 0;">Past Puzzles</h1>
        </div>
        <div class="pill-tabs" role="tablist">
          <button type="button" class="pill-tab ${!isHardTab ? "active" : ""}" data-atab="daily">Daily</button>
          <button type="button" class="pill-tab ${isHardTab ? "active" : ""}" data-atab="hard">Hard Mode</button>
        </div>
      </div>

      <div class="ticket" style="padding:10px 16px;">
        <ol class="schedule-list" style="border-bottom:none;">
          ${entries.map(item => {
            const p = isHardTab ? item.hardPuzzle : item.puzzle;
            const sm = g.movies[p.startId];
            const tm = g.movies[p.targetId];
            const rec = getPuzzleRecord(g.lang, p.key, sm.t, tm.t);
            const peekKey = `${item.date}:${isHardTab ? "h" : "d"}`;
            const isPeeked = state.peekedDates.has(peekKey);
            return `
              <li class="schedule-row ${item.isToday ? "is-today" : ""}">
                <time class="schedule-date" style="width:105px;">
                  <span class="day-lbl">${esc(item.label)}</span>
                </time>
                <div style="flex:1;min-width:0;">
                  <div class="schedule-title">
                    ${esc(sm.t)} <span style="color:var(--ticket-accent);">→</span> ${(isPeeked || (rec && rec.won)) ? esc(tm.t) : "?"}
                    ${isHardTab ? `<span class="sticker sticker-red" style="font-size:9px;padding:1px 6px;transform:none;margin-left:6px;">${esc(p.rule.short)}</span>` : ""}
                  </div>
                  ${rec && rec.won ? `<div class="mono" style="font-size:11px;color:var(--reel);margin-top:2px;">✓ Solved · ${rec.links} links · ${formatTime(rec.timeMs)} (Optimal ${p.optimalLinks})</div>` : ""}
                  ${isPeeked && !(rec && rec.won) ? `<div class="schedule-peek">${sm.y || "—"} → ${tm.y || "—"} · Optimal ${p.optimalLinks} links</div>` : ""}
                </div>
                <div class="schedule-actions">
                  <button type="button" class="schedule-play-pill" data-arch-play="${item.date}" data-arch-hard="${isHardTab ? "1" : "0"}">
                    ${rec ? "Replay" : "Play"}
                  </button>
                  <button type="button" class="schedule-link" style="display:inline-flex;align-items:center;gap:4px;color:var(--ticket-muted);text-decoration:none;" data-arch-peek="${peekKey}">
                    ${SVG_EYE}
                  </button>
                </div>
              </li>
            `;
          }).join("")}
        </ol>
      </div>
    </div>
  `;

  app.querySelectorAll("[data-atab]").forEach(btn => {
    btn.addEventListener("click", () => {
      state.archiveTab = btn.dataset.atab;
      openArchive();
    });
  });
  app.querySelectorAll("[data-arch-play]").forEach(btn => {
    btn.addEventListener("click", () => openDailyEntry(btn.dataset.archPlay, btn.dataset.archHard === "1"));
  });
  app.querySelectorAll("[data-arch-peek]").forEach(btn => {
    btn.addEventListener("click", () => {
      const k = btn.dataset.archPeek;
      if (state.peekedDates.has(k)) state.peekedDates.delete(k);
      else state.peekedDates.add(k);
      openArchive();
    });
  });

  window.scrollTo({ top: 0, behavior: "instant" });
}

// ============================================================================
// Pre-Game Puzzle Entry + 5-Second Animated Target Reveal & Countdown!
// ============================================================================
function openDailyEntry(dateStr, isHard = false) {
  const puzzle = getDailyPuzzle(state.graph, dateStr, isHard);
  openPuzzleEntry(puzzle, false);
}

function openPuzzleEntry(puzzle, autoStartCountdown = false, countdownSeconds = 5) {
  cancelCountdown();
  stopTimer();
  state.session = null;
  state.activePuzzle = puzzle;
  state.view = "entry";
  updateGameBanner();
  renderHeader();

  const g = state.graph;
  const sm = g.movies[puzzle.startId];
  const tm = g.movies[puzzle.targetId];
  const rec = getPuzzleRecord(g.lang, puzzle.key, sm.t, tm.t);
  const isToday = puzzle.date === getTodayDateStr();
  const isMp = !!puzzle.isMultiplayer;
  const isSprint = !!puzzle.isSprint;

  const app = document.getElementById("app");
  app.innerHTML = `
    <div class="entry-page">
      <div style="margin-bottom:10px;">
        ${isSprint
          ? `<span class="sticker">⚡ Sprint Race · Puzzle ${(state.sprint?.solvedCount || 0) + 1} of ${state.sprint?.goal || 5}</span>`
          : isMp
            ? `<span class="sticker">Live Lobby · Round ${state.mpRoom?.roundNum || 1}</span>`
            : puzzle.isHard
              ? `<span class="sticker sticker-red">Hard Mode · Beta</span>`
              : puzzle.isChallenge
                ? `<span class="sticker sticker-teal">Friend Challenge</span>`
                : puzzle.isFree
                  ? `<span class="sticker">Free Play</span>`
                  : `<span class="slug">${isToday ? "Today's Puzzle" : `From the Back Catalogue · ${formatShortDate(puzzle.date)}`}</span>`
        }
      </div>

      <h1 class="marquee-text" style="font-size:clamp(38px,7vw,60px);margin:6px 0 8px;">${esc(puzzle.title)}</h1>
      <p style="margin:0 0 18px;font-size:14px;color:var(--muted);">
        Connect <strong>${esc(sm.t)}</strong> to the target ${esc(g.name)} film through shared cast &amp; crew.
      </p>

      ${puzzle.isHard ? `
        <div class="barricade" style="max-width:500px;margin:0 auto 22px;text-align:left;">
          <div class="barricade-hazard"></div>
          <div style="padding:14px 16px;display:flex;gap:12px;align-items:flex-start;">
            ${SVG_HARD_SIGN}
            <div>
              <div class="mono" style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.12em;color:var(--barricade-slug);">Active Hard Mode Rule · Par ${puzzle.optimalLinks}</div>
              <div class="marquee-text" style="font-size:24px;margin:3px 0 4px;">${esc(puzzle.rule.name)}</div>
              <div style="font-size:13px;line-height:1.45;opacity:0.85;">${esc(puzzle.rule.description)}</div>
            </div>
          </div>
          <div class="barricade-hazard"></div>
        </div>
      ` : ""}

      <div class="entry-posters">
        <div class="entry-poster-col">
          <div class="slug" style="margin-bottom:8px;">Start</div>
          <div class="poster-frame start-tilt">
            <div class="poster-box">
              ${renderPosterImgPriority(sm, "w342")}
            </div>
          </div>
          <div style="margin-top:10px;font-size:15px;font-weight:700;">${esc(sm.t)}</div>
          <div class="mono" style="font-size:11px;color:var(--muted);">${sm.y || ""} ${sm.r ? `· ★ ${sm.r.toFixed(1)}` : ""}</div>
        </div>

        ${SVG_SQUIGGLE_ARROW()}

        <div class="entry-poster-col">
          <div class="slug" style="margin-bottom:8px;">Target</div>
          <div class="poster-frame target-tilt" id="entry-target-frame" role="button" tabindex="0" style="cursor:pointer;" title="Click to reveal target movie and start countdown">
            <div class="poster-box" id="entry-target-box">
              <div class="poster-mystery"><span class="marquee-text">?</span></div>
            </div>
          </div>
          <div id="entry-target-title" style="margin-top:10px;font-size:15px;font-weight:700;">Click to reveal</div>
          <div id="entry-target-meta" class="mono" style="font-size:11px;color:var(--muted);">Hidden until start</div>
        </div>
      </div>

      ${rec && rec.won && !isMp ? `
        <div class="ticket" style="max-width:420px;margin:0 auto 18px;padding:10px 16px;">
          <div class="mono" style="font-size:12px;font-weight:700;color:var(--reel);">
            ✓ Best Run: ${rec.links} links in ${formatTime(rec.timeMs)} (Optimal: ${puzzle.optimalLinks})
          </div>
        </div>
      ` : ""}

      <!-- Action controls OR 5-second Countdown Stage -->
      <div id="entry-controls-area">
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:12px;margin-top:10px;">
          <button type="button" class="${puzzle.isHard ? "btn-lobby" : "btn-marquee"}" style="padding:14px 34px;font-size:24px;" id="entry-start-btn">
            ${rec ? "Reveal & Replay" : "Reveal Target & Start"}
          </button>
          <button type="button" class="btn-outline" style="padding:14px 20px;font-size:18px;" id="entry-back-btn">
            Back
          </button>
        </div>
      </div>
    </div>
  `;

  document.getElementById("entry-start-btn")?.addEventListener("click", () => triggerFiveSecondReveal(puzzle));
  document.getElementById("entry-target-frame")?.addEventListener("click", () => triggerFiveSecondReveal(puzzle));
  document.getElementById("entry-back-btn")?.addEventListener("click", () => {
    cancelCountdown();
    if (state.mpRoom) openLobbyView();
    else goHome();
  });

  window.scrollTo({ top: 0, behavior: "instant" });

  if (autoStartCountdown) {
    triggerFiveSecondReveal(puzzle, countdownSeconds);
  }
}

function triggerFiveSecondReveal(puzzle, seconds = 5) {
  if (state.isCountingDown) return;
  state.isCountingDown = true;

  const g = state.graph;
  const tm = g.movies[puzzle.targetId];

  const frame = document.getElementById("entry-target-frame");
  const box = document.getElementById("entry-target-box");
  const titleEl = document.getElementById("entry-target-title");
  const metaEl = document.getElementById("entry-target-meta");
  const controlsArea = document.getElementById("entry-controls-area");

  if (frame) frame.classList.add("poster-reveal-flip");
  if (box) box.innerHTML = renderPosterImgPriority(tm, "w342");
  if (titleEl) {
    titleEl.textContent = tm.t;
    titleEl.classList.add("reveal-caption-in");
  }
  if (metaEl) {
    metaEl.textContent = `${tm.y || "—"}${tm.r ? ` · ★ ${tm.r.toFixed(1)}` : ""}`;
    metaEl.classList.add("reveal-caption-in");
  }

  const totalMs = seconds * 1000;
  const startedAt = Date.now();
  let lastShown = seconds;
  playCountdownTick(seconds);

  if (controlsArea) {
    const tDirs = (tm.d || []).map(pid => g.people[pid]?.name).filter(Boolean);
    const tComps = (tm.m || []).map(pid => g.people[pid]?.name).filter(Boolean);
    const tCast = (tm.c || []).map(pid => g.people[pid]?.name).filter(Boolean);
    controlsArea.innerHTML = `
      <div class="countdown-stage">
        <div class="slug-ink">${puzzle.isSprint ? `Sprint Puzzle ${(state.sprint?.solvedCount || 0) + 1}/${state.sprint?.goal || 5} · Get Ready` : "Target Revealed · Camera Rolling"}</div>
        <div class="countdown-leader-ring">
          <div class="countdown-leader-sweep"></div>
          <div class="countdown-num" id="cd-digit">${seconds}</div>
        </div>
        <div style="font-size:13px;font-weight:600;color:var(--ticket-muted);" id="cd-caption">
          Plan your route to <strong>${esc(tm.t)}</strong>…
        </div>
        <div class="target-cast-chips" style="justify-content:center;margin-top:8px;max-width:560px;">
          ${tDirs.map(n => `<span class="target-cast-chip role-dir"><small>Dir</small> ${esc(n)}</span>`).join("")}
          ${tComps.map(n => `<span class="target-cast-chip role-music"><small>Music</small> ${esc(n)}</span>`).join("")}
          ${tCast.map(n => `<span class="target-cast-chip">${esc(n)}</span>`).join("")}
        </div>
        <div class="countdown-rail">
          <div class="countdown-rail-fill" id="cd-rail" style="transform:scaleX(1);"></div>
        </div>
        ${!puzzle.isMultiplayer ? `
          <div style="margin-top:10px;">
            <button type="button" class="target-cast-toggle" id="cd-start-now">Start Now →</button>
          </div>
        ` : ""}
      </div>
    `;
    controlsArea.scrollIntoView({ behavior: "smooth", block: "nearest" });
    document.getElementById("cd-start-now")?.addEventListener("click", () => {
      cancelCountdown();
      playGoChime();
      startGameplay(puzzle);
    });
  }

  state.countdownHandle = setInterval(() => {
    const elapsed = Date.now() - startedAt;
    const remaining = Math.max(0, totalMs - elapsed);
    const ratio = remaining / totalMs;
    const sec = Math.ceil(remaining / 1000);

    const rail = document.getElementById("cd-rail");
    if (rail) rail.style.transform = `scaleX(${ratio.toFixed(4)})`;

    if (sec !== lastShown && sec >= 1) {
      lastShown = sec;
      playCountdownTick(sec);
      const digit = document.getElementById("cd-digit");
      if (digit) {
        digit.classList.remove("countdown-num");
        void digit.offsetWidth;
        digit.textContent = String(sec);
        digit.classList.add("countdown-num");
      }
    }

    if (remaining <= 0) {
      cancelCountdown();
      playGoChime();
      const digit = document.getElementById("cd-digit");
      if (digit) {
        digit.classList.remove("countdown-num");
        void digit.offsetWidth;
        digit.textContent = "GO!";
        digit.classList.add("countdown-num", "go");
      }
      setTimeout(() => {
        if (state.view === "entry" && state.activePuzzle === puzzle) {
          startGameplay(puzzle);
        }
      }, 340);
    }
  }, 50);
}

// ============================================================================
// Live Multiplayer Lobby (2+ Friends via PeerJS WebRTC)
// ============================================================================
function ensureMpClient() {
  if (state.mp) return state.mp;
  state.mp = new MultiplayerClient({
    onState(room) {
      state.mpRoom = room;
      if (state.view === "lobby") {
        renderLobbyScreen();
      } else if (state.view === "play") {
        updateGameBanner();
        // Refresh open live-friends modal if open
        if (document.getElementById("mp-live-modal-body")) {
          renderMpLiveModalBody();
        }
      }
      renderHeader();
    },
    async onPhaseChange(room) {
      state.mpRoom = room;
      if (room.phase === "countdown" && (room.puzzle || room.sprintDeck?.length)) {
        if (state.lang !== room.lang || !state.graph || state.graph.lang !== room.lang) {
          setSavedLang(room.lang);
          state.lang = room.lang;
          state.graph = await loadGraph(room.lang);
        }
        closeModal();

        if (room.mode === "sprint" && room.sprintDeck?.length) {
          state.sprint = {
            goal: room.sprintGoal || 5,
            deck: room.sprintDeck,
            puzzleIndex: 0,
            solvedCount: 0,
            totalLinks: 0,
            startedAt: Date.now() + 5200,
            solvedLog: []
          };
          const first = room.sprintDeck[0];
          openPuzzleEntry({
            key: `mp-sprint:${room.code}:r${room.roundNum}:0`,
            isMultiplayer: true,
            isSprint: true,
            isFree: true,
            isHard: false,
            rule: null,
            title: first.title,
            startId: first.startId,
            targetId: first.targetId,
            optimalLinks: first.optimalLinks,
            optimalPath: first.optimalPath
          }, true, 5);
        } else {
          state.sprint = null;
          openPuzzleEntry({
            key: `mp:${room.code}:r${room.roundNum}`,
            isMultiplayer: true,
            isSprint: false,
            isFree: true,
            isHard: false,
            rule: null,
            title: room.puzzle.title,
            startId: room.puzzle.startId,
            targetId: room.puzzle.targetId,
            optimalLinks: room.puzzle.optimalLinks,
            optimalPath: room.puzzle.optimalPath
          }, true, 5);
        }
      } else if (room.phase === "round-over") {
        cancelCountdown();
        stopTimer();
        if (state.session && !state.session.ended) {
          state.session.ended = true;
          state.session.elapsedMs = Date.now() - state.session.startedAt;
        }
        playSprintVictory();
        updateGameBanner();
        if (room.mode === "sprint") openSprintResultsModal();
        else openMpRoundResultsModal();
      } else if (room.phase === "waiting" && state.view !== "lobby") {
        state.sprint = null;
        closeModal();
        openLobbyView();
      }
    },
    onFriendScored(name, count, goal) {
      playFriendScored();
      showToast(`🔥 ${name} solved ${count}/${goal}!`);
    },
    onToast(msg) {
      showToast(msg);
    },
    onError(msg) {
      showToast(msg);
    },
    onHostClosed() {
      showToast("The host closed the lobby.");
      leaveMultiplayerLobby(true);
    }
  });
  return state.mp;
}

function leaveMultiplayerLobby(goToHome = true) {
  if (state.mp) {
    state.mp.destroy();
    state.mp = null;
  }
  state.mpRoom = null;
  stopClosingTick();
  if (goToHome) goHome();
  else renderHeader();
}

function openLobbyView() {
  cancelCountdown();
  stopTimer();
  state.session = null;
  state.view = "lobby";
  updateGameBanner();
  renderHeader();
  renderLobbyScreen();
  window.scrollTo({ top: 0, behavior: "instant" });
}

function renderLobbyScreen() {
  const app = document.getElementById("app");
  const room = state.mpRoom;

  // If NOT in a room yet => show Create / Join Lobby split tickets
  if (!room) {
    const savedName = getSavedPlayerName();
    const preCode = state.prefillLobbyCode || "";
    app.innerHTML = `
      <div class="lobby-page">
        <div class="text-center">
          <div class="sticker">2 to 10+ Friends · Live Race &amp; Points</div>
          <h1 class="marquee-text" style="font-size:clamp(42px,7vw,66px);margin:10px 0 8px;">Multiplayer Lobby</h1>
          <p style="margin:0 auto;max-width:540px;font-size:15px;color:var(--muted);line-height:1.55;">
            Create a private theater room, send the invite link or 6-letter code to any number of friends, and watch everyone's points and live position in the chain as you race!
          </p>
        </div>

        <div class="lobby-two-col">
          <!-- CREATE LOBBY -->
          <div class="ticket ticket-punched" style="padding:24px;">
            <span class="slug-ink">Host a Match</span>
            <h2 class="marquee-text" style="font-size:34px;margin:4px 0 8px;">Create Lobby</h2>
            <p style="font-size:13px;color:var(--ticket-muted);margin:0 0 16px;line-height:1.45;">
              Start a live ${esc(state.graph.name)} Cinema room. You control when each round rolls and track cumulative match points across rounds.
            </p>
            <div style="display:flex;flex-direction:column;gap:10px;">
              <label class="slug-ink" for="host-name-in">Your Name</label>
              <input type="text" id="host-name-in" class="search-input w-full" placeholder="e.g. Adarsh" maxlength="22" value="${esc(savedName)}" />
              <button type="button" class="btn-marquee w-full mt-2" style="padding:13px;font-size:21px;" id="btn-create-lobby">
                Create ${esc(state.graph.name)} Lobby
              </button>
            </div>
          </div>

          <!-- JOIN LOBBY -->
          <div class="ticket ticket-punched" style="padding:24px;">
            <span class="slug-ink">Have a Code?</span>
            <h2 class="marquee-text" style="font-size:34px;margin:4px 0 8px;">Join a Friend</h2>
            <p style="font-size:13px;color:var(--ticket-muted);margin:0 0 16px;line-height:1.45;">
              Enter your display name and the 6-character room code shared by the host.
            </p>
            <div style="display:flex;flex-direction:column;gap:10px;">
              <label class="slug-ink" for="guest-name-in">Your Name</label>
              <input type="text" id="guest-name-in" class="search-input w-full" placeholder="e.g. Priya" maxlength="22" value="${esc(savedName)}" />
              <label class="slug-ink" for="guest-code-in">Room Code</label>
              <input type="text" id="guest-code-in" class="search-input w-full mono" style="text-transform:uppercase;letter-spacing:0.16em;font-weight:700;" placeholder="e.g. K7M2P9" maxlength="8" value="${esc(preCode)}" />
              <button type="button" class="btn-lobby w-full mt-2" style="padding:13px;font-size:21px;" id="btn-join-lobby">
                Join Room
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    document.getElementById("btn-create-lobby")?.addEventListener("click", async () => {
      const btn = document.getElementById("btn-create-lobby");
      const name = document.getElementById("host-name-in").value.trim() || "Host";
      btn.disabled = true;
      btn.textContent = "Opening Room…";
      try {
        await ensureMpClient().createLobby(name, state.lang);
      } catch {
        btn.disabled = false;
        btn.textContent = `Create ${state.graph.name} Lobby`;
      }
    });

    document.getElementById("btn-join-lobby")?.addEventListener("click", async () => {
      const btn = document.getElementById("btn-join-lobby");
      const name = document.getElementById("guest-name-in").value.trim() || "Player";
      const code = document.getElementById("guest-code-in").value.trim();
      btn.disabled = true;
      btn.textContent = "Connecting…";
      try {
        const joined = await ensureMpClient().joinLobby(code, name);
        state.prefillLobbyCode = "";
        if (joined && joined.lang !== state.lang) {
          setSavedLang(joined.lang);
          state.lang = joined.lang;
          state.graph = await loadGraph(joined.lang);
        }
        renderLobbyScreen();
      } catch {
        btn.disabled = false;
        btn.textContent = "Join Room";
      }
    });
    return;
  }

  // INSIDE ACTIVE LOBBY WAITING ROOM
  const isHost = state.mp?.isHost;
  const sortedPlayers = [...room.players].sort((a, b) => (b.score || 0) - (a.score || 0));
  const inviteUrl = `${window.location.origin}${window.location.pathname}#lobby?code=${room.code}&lang=${room.lang}`;

  app.innerHTML = `
    <div class="lobby-page">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px;">
        <div>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="live-dot"></span>
            <span class="slug">Live ${room.lang === "ta" ? "Tamil" : "Telugu"} Lobby · Round ${room.roundNum + 1}</span>
          </div>
          <h1 class="marquee-text" style="font-size:clamp(36px,6vw,52px);margin:4px 0 0;">Theater Waiting Room</h1>
        </div>
        <button type="button" class="btn-outline" style="padding:9px 16px;font-size:16px;" id="btn-leave-lobby">Leave Lobby</button>
      </div>

      <div class="ticket ticket-punched" style="padding:22px;">
        <div class="room-code-box">
          <div>
            <span class="slug-ink" style="display:block;">Invite Friends · Room Code</span>
            <div class="room-code-text">${esc(room.code)}</div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button type="button" class="btn-marquee" style="padding:10px 16px;font-size:17px;" id="btn-copy-invite">Copy Invite Link</button>
            <button type="button" class="btn-paper" style="padding:10px 14px;font-size:17px;" id="btn-copy-code">Copy Code</button>
          </div>
        </div>

        <hr class="perf" />

        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span class="slug-ink">Players in Room (${room.players.length})</span>
          <span class="mono" style="font-size:11px;color:var(--ticket-muted);">Points tracked across rounds</span>
        </div>

        <div class="lobby-roster-grid">
          ${sortedPlayers.map((p, idx) => `
            <div class="roster-player-card ${p.id === state.mp?.myId ? "is-me" : ""}">
              <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                <div class="player-dot" style="background:${esc(p.color)};">${esc(initials(p.name))}</div>
                <div style="min-width:0;">
                  <div style="font-size:14px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                    ${esc(p.name)} ${p.id === state.mp?.myId ? `<span class="mono" style="font-size:10px;opacity:0.65;">(You)</span>` : ""}
                  </div>
                  <div class="mono" style="font-size:10px;color:var(--ticket-muted);">
                    ${p.isHost ? "HOST" : "GUEST"} ${idx === 0 && p.score > 0 ? "· ★ LEADER" : ""}
                  </div>
                </div>
              </div>
              <div class="mono" style="font-size:16px;font-weight:700;color:var(--ticket-accent);flex-shrink:0;">
                ${p.score || 0} <small style="font-size:10px;color:var(--ticket-muted);">pts</small>
              </div>
            </div>
          `).join("")}
        </div>

        <hr class="perf" />

        ${isHost ? `
          <span class="slug-ink" style="display:block;margin-bottom:8px;">Choose Match Format</span>
          <div class="format-choice-grid">
            <button type="button" class="format-choice-btn ${room.settings.gameFormat !== "sprint" ? "active" : ""}" data-fmt="classic">
              <strong>Classic Round</strong>
              <span>1 shared puzzle · Fewest links + speed points</span>
            </button>
            <button type="button" class="format-choice-btn ${room.settings.gameFormat === "sprint" ? "active" : ""}" data-fmt="sprint">
              <strong>⚡ Sprint Race</strong>
              <span>First to finish 3, 5, or 10 back-to-back puzzles wins!</span>
            </button>
          </div>

          ${room.settings.gameFormat === "sprint" ? `
            <span class="slug-ink" style="display:block;">Race Target (Mainstream Hits · Breezy 1–2 Hops)</span>
            <div class="sprint-goal-pills">
              ${[3, 5, 10].map(n => `
                <button type="button" class="sprint-goal-btn ${(room.settings.sprintGoal || 5) === n ? "active" : ""}" data-sgoal="${n}">
                  First to ${n}
                </button>
              `).join("")}
            </div>
            <button type="button" class="btn-marquee w-full" style="padding:14px;font-size:24px;" id="btn-host-start-round">
              ⚡ Start Sprint · First to ${room.settings.sprintGoal || 5} (${room.players.length} ${room.players.length === 1 ? "Player" : "Players"})
            </button>
            <p class="text-center" style="font-size:12px;color:var(--ticket-muted);margin:8px 0 0;">
              Everyone gets the exact same ordered deck of mainstream hits — no ultra-niche movies!
            </p>
          ` : `
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:18px;">
              <div>
                <label class="slug-ink" style="display:block;margin-bottom:6px;" for="lobby-mode-sel">Puzzle Variety</label>
                <select id="lobby-mode-sel" class="sort-select w-full">
                  <option value="mixed" ${room.settings.puzzleMode === "mixed" ? "selected" : ""}>Mixed (Curated + Random)</option>
                  <option value="tricky" ${room.settings.puzzleMode === "tricky" ? "selected" : ""}>Strict 3-Hop (6 Links)</option>
                  <option value="wildcard" ${room.settings.puzzleMode === "wildcard" ? "selected" : ""}>Pure Wildcard (Anything Goes)</option>
                  <option value="daily" ${room.settings.puzzleMode === "daily" ? "selected" : ""}>Today's Daily Puzzle</option>
                </select>
              </div>
              <div>
                <label class="slug-ink" style="display:block;margin-bottom:6px;" for="lobby-close-sel">Timer After 1st Finisher</label>
                <select id="lobby-close-sel" class="sort-select w-full">
                  <option value="45" ${room.settings.closingSec === 45 ? "selected" : ""}>45 seconds</option>
                  <option value="60" ${room.settings.closingSec === 60 ? "selected" : ""}>60 seconds</option>
                  <option value="0" ${room.settings.closingSec === 0 ? "selected" : ""}>No rush (wait for everyone)</option>
                </select>
              </div>
            </div>

            <button type="button" class="btn-marquee w-full" style="padding:14px;font-size:24px;" id="btn-host-start-round">
              Start Round ${room.roundNum + 1} (${room.players.length} ${room.players.length === 1 ? "Player" : "Players"})
            </button>
            <p class="text-center" style="font-size:12px;color:var(--ticket-muted);margin:8px 0 0;">
              Everyone sees the 5-second poster reveal countdown together, then races live!
            </p>
          `}
        ` : `
          <div class="text-center" style="padding:10px 0;">
            <div class="marquee-text" style="font-size:26px;color:var(--ticket-accent);">
              ${room.settings.gameFormat === "sprint"
                ? `Waiting for host to start ⚡ Sprint Race (First to ${room.settings.sprintGoal || 5})…`
                : `Waiting for host to start Round ${room.roundNum + 1}…`}
            </div>
            <p style="font-size:13px;color:var(--ticket-muted);margin:6px 0 0;">
              Share the code <strong>${esc(room.code)}</strong> if more friends want to hop in!
            </p>
          </div>
        `}
      </div>
    </div>
  `;

  document.getElementById("btn-leave-lobby")?.addEventListener("click", () => leaveMultiplayerLobby(true));
  document.getElementById("btn-copy-invite")?.addEventListener("click", () => {
    navigator.clipboard?.writeText(inviteUrl).then(() => showToast("Invite link copied! Send it to your friends."))
      .catch(() => showToast(inviteUrl));
  });
  document.getElementById("btn-copy-code")?.addEventListener("click", () => {
    navigator.clipboard?.writeText(room.code).then(() => showToast(`Room code ${room.code} copied!`));
  });

  if (isHost) {
    app.querySelectorAll("[data-fmt]").forEach(b => {
      b.addEventListener("click", () => state.mp.updateSettings({ gameFormat: b.dataset.fmt }));
    });
    app.querySelectorAll("[data-sgoal]").forEach(b => {
      b.addEventListener("click", () => state.mp.updateSettings({ sprintGoal: Number(b.dataset.sgoal) }));
    });
    document.getElementById("lobby-mode-sel")?.addEventListener("change", e => {
      state.mp.updateSettings({ puzzleMode: e.target.value });
    });
    document.getElementById("lobby-close-sel")?.addEventListener("change", e => {
      state.mp.updateSettings({ closingSec: Number(e.target.value) });
    });
    document.getElementById("btn-host-start-round")?.addEventListener("click", () => hostLaunchNextRound());
  }
}

function hostLaunchNextRound() {
  if (!state.mp?.isHost || !state.mpRoom) return;
  const g = state.graph;
  if (state.mpRoom.settings.gameFormat === "sprint") {
    const goal = state.mpRoom.settings.sprintGoal || 5;
    const deck = generateSprintDeck(g, goal);
    state.mp.startSprint(deck, goal);
    return;
  }
  const mode = state.mpRoom.settings.puzzleMode || "mixed";
  const p = mode === "daily"
    ? getDailyPuzzle(g, getTodayDateStr(), false)
    : getRandomPuzzle(g, mode);
  state.mp.startRound({
    startId: p.startId,
    targetId: p.targetId,
    startTitle: g.movies[p.startId].t,
    targetTitle: g.movies[p.targetId].t,
    title: p.title,
    optimalLinks: p.optimalLinks,
    optimalPath: p.optimalPath
  });
}

// ============================================================================
// Gameplay Engine
// ============================================================================
function startTutorial() {
  const puzzle = getTutorialPuzzle(state.graph);
  startGameplay(puzzle);
}

function startGameplay(puzzle) {
  cancelCountdown();
  stopTimer();
  const sm = state.graph.movies[puzzle.startId];
  state.activePuzzle = puzzle;
  state.view = "play";
  state.creditQuery = "";
  state.filmSort = "popular";
  state.session = {
    puzzle,
    startedAt: Date.now(),
    elapsedMs: 0,
    ended: false,
    won: false,
    gaveUp: false,
    currentType: "movie",
    currentId: puzzle.startId,
    chain: [{ type: "movie", id: sm.id, label: sm.t }]
  };

  startTimer();
  if (puzzle.isMultiplayer && state.mp) {
    broadcastMyMpProgress("playing");
    startClosingTick();
  }
  renderHeader();
  updateGameBanner();
  renderGameplayView();
  window.scrollTo({ top: 0, behavior: "instant" });
}

function broadcastMyMpProgress(statusOverride = null) {
  const s = state.session;
  if (!s || !s.puzzle.isMultiplayer || !state.mp) return;
  const g = state.graph;
  const status = statusOverride || (s.won ? "won" : s.gaveUp ? "gaveup" : "playing");
  const curNode = s.chain[s.chain.length - 1];
  const dist = status === "won"
    ? 0
    : getDistanceToTarget(g, curNode.type, curNode.id, s.puzzle.targetId, s.puzzle.rule);
  const heat = distanceToHeat(dist, status === "won");

  if (s.puzzle.isSprint && state.sprint) {
    const sp = state.sprint;
    state.mp.sendProgress({
      status,
      solvedCount: sp.solvedCount,
      puzzleIndex: sp.puzzleIndex,
      totalLinks: sp.totalLinks + (s.chain.length - 1),
      links: s.chain.length - 1,
      timeMs: Math.max(0, Date.now() - sp.startedAt),
      currentLabel: curNode.label,
      currentType: curNode.type,
      distance: dist,
      heatLevel: heat.level,
      heatBars: heat.bars,
      heatLabel: status === "won" ? `🏆 ${sp.solvedCount}/${sp.goal}` : `P${sp.solvedCount + 1}/${sp.goal} · ${heat.label}`,
      solvedLog: sp.solvedLog,
      chain: s.chain
    });
    return;
  }

  state.mp.sendProgress({
    status,
    links: s.chain.length - 1,
    timeMs: Date.now() - s.startedAt,
    currentLabel: curNode.label,
    currentType: curNode.type,
    distance: dist,
    heatLevel: heat.level,
    heatBars: heat.bars,
    heatLabel: status === "gaveup" ? "Gave up" : heat.label,
    chain: s.chain
  });
}

function startClosingTick() {
  stopClosingTick();
  state.closingTickHandle = setInterval(() => {
    const dl = state.mpRoom?.closingDeadline;
    const el = document.getElementById("mp-closing-sec");
    if (dl && el) {
      const rem = Math.max(0, Math.ceil((dl - Date.now()) / 1000));
      el.textContent = `${rem}s`;
    }
  }, 250);
}

function stopClosingTick() {
  if (state.closingTickHandle) {
    clearInterval(state.closingTickHandle);
    state.closingTickHandle = null;
  }
}

function startTimer() {
  stopTimer();
  state.timerHandle = setInterval(() => {
    if (!state.session || state.session.ended || document.hidden) return;
    const baseStart = (state.session.puzzle.isSprint && state.sprint)
      ? state.sprint.startedAt
      : state.session.startedAt;
    state.session.elapsedMs = Math.max(0, Date.now() - baseStart);
    const el = document.getElementById("banner-timer");
    if (el) el.textContent = formatTime(state.session.elapsedMs);
  }, 250);
}

function stopTimer() {
  if (state.timerHandle) {
    clearInterval(state.timerHandle);
    state.timerHandle = null;
  }
}

function updateGameBanner() {
  const banner = document.getElementById("game-banner");
  const app = document.getElementById("app");
  if (state.view !== "play" || !state.session) {
    banner.classList.add("hidden");
    banner.innerHTML = "";
    app.classList.remove("has-game-banner", "has-mp-banner");
    return;
  }

  const g = state.graph;
  const s = state.session;
  const p = s.puzzle;
  const sm = g.movies[p.startId];
  const tm = g.movies[p.targetId];
  const links = s.chain.length - 1;
  const isMp = !!p.isMultiplayer && !!state.mpRoom;

  banner.classList.remove("hidden");
  app.classList.toggle("has-mp-banner", isMp);
  app.classList.toggle("has-game-banner", !isMp);

  let mpStripHtml = "";
  if (isMp) {
    const room = state.mpRoom;
    const isSprintRoom = room.mode === "sprint";
    const goal = room.sprintGoal || 5;
    const dl = room.closingDeadline;
    const remSec = dl ? Math.max(0, Math.ceil((dl - Date.now()) / 1000)) : null;

    const orderedPlayers = isSprintRoom
      ? [...room.players].sort((a, b) => (b.round?.solvedCount || 0) - (a.round?.solvedCount || 0) || (a.round?.distance ?? 9) - (b.round?.distance ?? 9))
      : room.players;

    mpStripHtml = `
      ${dl ? `
        <div class="closing-bar">
          <span>⚡ A friend reached the target! Finish your chain before the reel closes.</span>
          <strong id="mp-closing-sec">${remSec}s</strong>
        </div>
      ` : ""}
      <div class="mp-live-strip">
        <div class="mp-live-strip-inner">
          ${orderedPlayers.map(pl => {
            const r = pl.round || {};
            const isMe = pl.id === state.mp?.myId;
            if (isSprintRoom) {
              const sc = r.solvedCount || 0;
              const whereText = r.status === "won"
                ? `🏆 WON ${sc}/${goal} (${formatTime(r.timeMs)})`
                : `P${Math.min(sc + 1, goal)} · On: ${r.currentLabel || sm.t} (${r.links || 0}L)`;
              return `
                <button type="button" class="mp-racer-pill ${isMe ? "is-me" : ""}" data-level="${sc >= goal ? 5 : 3}" data-open-mp-live="1" title="Click to view live sprint tracker">
                  <div class="mp-racer-top">
                    <span class="mp-racer-name">${esc(pl.name)}${isMe ? " (You)" : ""}</span>
                    <span class="mp-racer-pts">${sc}/${goal} · ${pl.score || 0}p</span>
                  </div>
                  <div class="sprint-blocks">
                    ${Array.from({ length: goal }, (_, i) => `<span class="${i < sc ? "done" : i === sc ? "current" : ""}"></span>`).join("")}
                  </div>
                  <div class="mp-racer-where">${esc(whereText)}</div>
                </button>
              `;
            }

            const bars = r.heatBars || 1;
            const lvl = r.heatLevel ?? 1;
            const whereText = r.status === "won"
              ? `✓ Won · ${r.links} links (${formatTime(r.timeMs)})`
              : r.status === "gaveup"
                ? `Gave up (${r.links || 0} links)`
                : r.status === "timeout"
                  ? `Time's up (${r.links || 0} links)`
                  : `On: ${r.currentLabel || sm.t} · ${r.links || 0}L`;
            return `
              <button type="button" class="mp-racer-pill ${isMe ? "is-me" : ""}" data-level="${lvl}" data-open-mp-live="1" title="Click to view all friends' live journeys">
                <div class="mp-racer-top">
                  <span class="mp-racer-name">${esc(pl.name)}${isMe ? " (You)" : ""}</span>
                  <span class="mp-racer-pts">${pl.score || 0} pts</span>
                </div>
                <div class="heat-track">
                  ${[1, 2, 3, 4, 5].map(n => `<span class="${n <= bars ? "lit" : ""}"></span>`).join("")}
                </div>
                <div class="mp-racer-where">${esc(whereText)}</div>
              </button>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }

  banner.innerHTML = `
    <div class="game-banner-inner">
      <div class="game-journey">
        ${p.isSprint && state.sprint ? `<span class="sticker" style="font-size:11px;padding:2px 8px;transform:none;flex-shrink:0;">⚡ ${state.sprint.solvedCount}/${state.sprint.goal}</span>` : ""}
        <div class="journey-chip start" title="Starting film: ${esc(sm.t)}">
          <span class="slug-ink" style="font-size:9px;">START</span>
          <span class="title-truncate">${esc(sm.t)}</span>
        </div>
        <span style="color:var(--accent);font-weight:800;">↝</span>
        <button type="button" class="journey-chip target" id="banner-target-hint" title="Tap to view target movie's cast & crew hint">
          <span class="mono" style="font-size:9px;opacity:0.85;">TARGET</span>
          <span class="title-truncate">${esc(tm.t)}</span>
          ${SVG_EYE}
        </button>
      </div>

      <div class="game-stats-group">
        ${p.isHard ? `
          <button type="button" class="hard-rule-pill" id="banner-rule-btn" title="${esc(p.rule.description)}">
            <span>⛔ ${esc(p.rule.short)}</span>
          </button>
        ` : ""}

        <button type="button" class="stat-pill" id="banner-trail-btn" title="View your current connection path">
          <span class="slug" style="font-size:9px;">Links</span>
          <strong>${links}${p.maxLinks ? `/${p.maxLinks}` : ""}</strong>
        </button>

        <div class="stat-pill" aria-label="Elapsed time">
          <strong id="banner-timer">${formatTime(s.elapsedMs)}</strong>
        </div>

        ${!s.ended ? (p.isSprint ? `
          <button type="button" class="giveup-btn" id="banner-skip-sprint" title="Swap to a backup puzzle (does not count as a win)">
            <span>Skip →</span>
          </button>
        ` : `
          <button type="button" class="giveup-btn" id="banner-giveup-btn">
            ${SVG_FLAG}<span>Give Up</span>
          </button>
        `) : `
          <button type="button" class="schedule-play-pill" id="banner-results-btn">
            ${isMp ? "Standings" : "Results"}
          </button>
        `}
      </div>
    </div>
    ${mpStripHtml}
  `;

  document.getElementById("banner-target-hint")?.addEventListener("click", () => openTargetHintModal());
  document.getElementById("banner-trail-btn")?.addEventListener("click", () => openTrailModal());
  document.getElementById("banner-rule-btn")?.addEventListener("click", () => showToast(`${p.rule.name}: ${p.rule.description}`));
  document.getElementById("banner-giveup-btn")?.addEventListener("click", () => openGiveUpConfirm());
  document.getElementById("banner-skip-sprint")?.addEventListener("click", () => skipSprintPuzzle());
  document.getElementById("banner-results-btn")?.addEventListener("click", () => {
    if (isMp) {
      if (state.mpRoom?.phase === "round-over") {
        if (state.mpRoom.mode === "sprint") openSprintResultsModal();
        else openMpRoundResultsModal();
      } else {
        openMpLiveModal();
      }
    } else {
      openResultModal();
    }
  });
  banner.querySelectorAll("[data-open-mp-live]").forEach(b => {
    b.addEventListener("click", () => openMpLiveModal());
  });
}

function skipSprintPuzzle() {
  if (!state.sprint || !state.session || state.session.ended) return;
  const sp = state.sprint;
  const opt = state.session.puzzle.optimalPath.map(n => n.label).join(" → ");
  playErrorBuzz();
  showToast(`Skipped! Path was: ${opt}`);

  sp.puzzleIndex += 1;
  if (sp.puzzleIndex >= sp.deck.length) {
    // Generate an extra backup puzzle on the fly if they skipped past all backups
    const extra = generateSprintDeck(state.graph, 1)[0];
    sp.deck.push(extra);
  }
  const nextItem = sp.deck[sp.puzzleIndex];
  const nextPuzzle = {
    key: `mp-sprint:${state.mpRoom?.code}:r${state.mpRoom?.roundNum}:${sp.puzzleIndex}`,
    isMultiplayer: true,
    isSprint: true,
    isFree: true,
    isHard: false,
    rule: null,
    title: nextItem.title,
    startId: nextItem.startId,
    targetId: nextItem.targetId,
    optimalLinks: nextItem.optimalLinks,
    optimalPath: nextItem.optimalPath
  };
  openPuzzleEntry(nextPuzzle, true, 3);
}

function advanceToPerson(pid) {
  const s = state.session;
  if (!s || s.ended) return;
  const g = state.graph;
  const curMovie = g.movies[s.currentId];
  const check = isPersonAllowedFromMovie(curMovie, pid, s.puzzle.rule);
  if (!check.allowed) {
    playErrorBuzz();
    showToast(check.reason);
    return;
  }
  playLinkClick(false);
  const person = g.people[pid];
  s.currentType = "person";
  s.currentId = pid;
  s.chain.push({ type: "person", id: pid, label: person.name });
  state.creditQuery = "";
  state.filmSort = "popular";

  if (s.puzzle.maxLinks && (s.chain.length - 1) >= s.puzzle.maxLinks) {
    finishSession(false, false, true);
    return;
  }

  if (s.puzzle.isMultiplayer) broadcastMyMpProgress("playing");
  updateGameBanner();
  renderGameplayView();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function advanceToMovie(mid) {
  const s = state.session;
  if (!s || s.ended) return;
  const g = state.graph;
  const movie = g.movies[mid];
  const check = isMovieAllowed(movie, s.puzzle.targetId, s.puzzle.rule);
  if (!check.allowed) {
    playErrorBuzz();
    showToast(check.reason);
    return;
  }

  s.currentType = "movie";
  s.currentId = mid;
  s.chain.push({ type: "movie", id: mid, label: movie.t });
  state.creditQuery = "";

  if (mid === s.puzzle.targetId) {
    finishSession(true, false, false);
    return;
  }

  playLinkClick(true);

  if (s.puzzle.maxLinks && (s.chain.length - 1) >= s.puzzle.maxLinks) {
    finishSession(false, false, true);
    return;
  }

  if (s.puzzle.isMultiplayer) broadcastMyMpProgress("playing");
  updateGameBanner();
  renderGameplayView();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function finishSession(won, gaveUp, outOfLinks) {
  const s = state.session;
  if (!s) return;
  s.ended = true;
  s.won = won;
  s.gaveUp = gaveUp;
  s.outOfLinks = outOfLinks;
  s.elapsedMs = Date.now() - s.startedAt;
  stopTimer();

  const links = s.chain.length - 1;

  // SPRINT RACE MODE: Handle back-to-back puzzles until goal (3, 5, or 10) reached!
  if (s.puzzle.isSprint && state.sprint && state.mp) {
    const sp = state.sprint;
    if (won) {
      sp.solvedCount += 1;
      sp.totalLinks += links;
      sp.solvedLog.push({
        startTitle: state.graph.movies[s.puzzle.startId].t,
        targetTitle: state.graph.movies[s.puzzle.targetId].t,
        links
      });

      if (sp.solvedCount >= sp.goal) {
        // WE WON THE SPRINT!!
        playSprintVictory();
        broadcastMyMpProgress("won");
        updateGameBanner();
        if (state.mpRoom?.phase === "round-over") openSprintResultsModal();
        return;
      }

      // Solved puzzle k of N -> chime + quick 3s reveal countdown into next puzzle!
      playPuzzleSolved();
      showToast(`✓ Puzzle ${sp.solvedCount}/${sp.goal} solved in ${links} links! Next up…`);
      sp.puzzleIndex += 1;
      if (sp.puzzleIndex >= sp.deck.length) {
        sp.deck.push(generateSprintDeck(state.graph, 1)[0]);
      }
      broadcastMyMpProgress("playing");

      const nextItem = sp.deck[sp.puzzleIndex];
      const nextPuzzle = {
        key: `mp-sprint:${state.mpRoom?.code}:r${state.mpRoom?.roundNum}:${sp.puzzleIndex}`,
        isMultiplayer: true,
        isSprint: true,
        isFree: true,
        isHard: false,
        rule: null,
        title: nextItem.title,
        startId: nextItem.startId,
        targetId: nextItem.targetId,
        optimalLinks: nextItem.optimalLinks,
        optimalPath: nextItem.optimalPath
      };
      openPuzzleEntry(nextPuzzle, true, 3);
      return;
    }
    broadcastMyMpProgress("gaveup");
    return;
  }

  if (won) playPuzzleSolved();
  else playErrorBuzz();

  if (!s.puzzle.isTutorial && !s.puzzle.isMultiplayer) {
    savePuzzleRecord(state.graph.lang, s.puzzle.key, {
      won,
      links,
      timeMs: s.elapsedMs,
      optimal: s.puzzle.optimalLinks,
      title: s.puzzle.title,
      startTitle: state.graph.movies[s.puzzle.startId].t,
      targetTitle: state.graph.movies[s.puzzle.targetId].t,
      isHard: !!s.puzzle.isHard
    });

    // Submit Daily & Hard Mode wins to the persisted Daily Leaderboard!
    if (won && s.puzzle.date) {
      renderHeader(); // Immediately update 🔥 streak pill in header!
      submitDailyScore({
        lang: state.graph.lang,
        date: s.puzzle.date,
        mode: s.puzzle.isHard ? "hard" : "daily",
        links,
        timeMs: s.elapsedMs,
        optimal: s.puzzle.optimalLinks
      }).then(lbRes => {
        s.lbSubmission = lbRes;
        const badgeEl = document.getElementById("res-lb-rank-line");
        if (badgeEl && lbRes && lbRes.rank) {
          badgeEl.innerHTML = `🏆 Ranked <strong>#${lbRes.rank}</strong> of ${lbRes.totalPlayers} on ${s.puzzle.date === getTodayDateStr() ? "Today's" : formatShortDate(s.puzzle.date)} ${s.puzzle.isHard ? "Hard Mode" : "Daily"} Leaderboard!`;
        }
      }).catch(() => {});
    }
  }

  if (s.puzzle.isMultiplayer && state.mp) {
    broadcastMyMpProgress(won ? "won" : "gaveup");
    updateGameBanner();
    renderGameplayView();
    if (state.mpRoom?.phase === "round-over") {
      openMpRoundResultsModal();
    } else {
      openMpLiveModal();
    }
    return;
  }

  updateGameBanner();
  renderGameplayView();
  openResultModal();
}

function getTutorialCoachTarget() {
  const s = state.session;
  if (!s || !s.puzzle.isTutorial || s.ended) return null;
  const path = s.puzzle.optimalPath;
  const step = s.chain.length;
  let onTrack = true;
  for (let i = 0; i < s.chain.length; i++) {
    if (!path[i] || path[i].type !== s.chain[i].type || path[i].id !== s.chain[i].id) {
      onTrack = false;
      break;
    }
  }
  if (!onTrack) {
    return {
      offTrack: true,
      message: "You wandered off the guided path — click Step Back or keep exploring to reach the target!"
    };
  }
  const next = path[step];
  if (!next) return null;
  return {
    offTrack: false,
    step,
    total: path.length - 1,
    next,
    message: next.type === "person"
      ? `Step ${step} of ${path.length - 1}: Click "${next.label}" below to view their filmography.`
      : step === path.length - 1
        ? `Final step! Click the target film "${next.label}" to complete the chain!`
        : `Step ${step} of ${path.length - 1}: Click "${next.label}" from their credits to bridge closer!`
  };
}

function renderGameplayView() {
  const s = state.session;
  if (!s) return;
  if (s.currentType === "movie") renderMovieDetail(s.currentId);
  else renderPersonDetail(s.currentId);
}

// ============================================================================
// Movie & Person Detail Screens
// ============================================================================
function renderTargetCastStrip() {
  const s = state.session;
  if (!s || s.ended) return "";
  const g = state.graph;
  const tm = g.movies[s.puzzle.targetId];
  if (!tm) return "";
  const expanded = state.showTargetCast !== false;
  const tDirs = (tm.d || []).map(pid => g.people[pid]?.name).filter(Boolean);
  const tComps = (tm.m || []).map(pid => g.people[pid]?.name).filter(Boolean);
  const tCast = (tm.c || []).map(pid => g.people[pid]?.name).filter(Boolean);
  return `
    <div class="target-cast-strip" id="target-cast-strip">
      <div class="target-cast-strip-head">
        <div class="target-cast-strip-title">
          <span class="slug-ink" style="color:var(--ticket-accent);">🎯 Target Cast &amp; Crew</span>
          <strong>${esc(tm.t)}</strong>
          <span class="mono" style="font-size:11px;color:var(--ticket-muted);">(${tm.y || "—"}) · ${tCast.length} Cast</span>
        </div>
        <button type="button" class="target-cast-toggle" id="btn-toggle-target-cast">${expanded ? "Hide" : "Show Cast"}</button>
      </div>
      ${expanded ? `
        <div class="target-cast-chips">
          ${tDirs.map(n => `<span class="target-cast-chip role-dir"><small>Dir</small> ${esc(n)}</span>`).join("")}
          ${tComps.map(n => `<span class="target-cast-chip role-music"><small>Music</small> ${esc(n)}</span>`).join("")}
          ${tCast.map(n => `<span class="target-cast-chip">${esc(n)}</span>`).join("")}
        </div>
      ` : ""}
    </div>
  `;
}

function bindTargetCastToggle(rerenderFn) {
  document.getElementById("btn-toggle-target-cast")?.addEventListener("click", () => {
    state.showTargetCast = state.showTargetCast === false;
    rerenderFn();
  });
}

function renderMovieDetail(movieId) {
  const g = state.graph;
  const m = g.movies[movieId];
  const s = state.session;
  const rule = s?.puzzle?.rule || null;
  const coach = getTutorialCoachTarget();
  const app = document.getElementById("app");

  const dirs = (m.d || []).map(pid => g.people[pid]).filter(Boolean);
  const comps = (m.m || []).map(pid => g.people[pid]).filter(Boolean);
  const writers = (m.w || []).map(pid => g.people[pid]).filter(Boolean);

  const q = state.creditQuery.trim().toLowerCase();
  const castPeople = (m.c || []).map((pid, idx) => ({ person: g.people[pid], billing: idx })).filter(x => x.person);
  const filteredCast = q ? castPeople.filter(x => x.person.name.toLowerCase().includes(q)) : castPeople;
  const filteredDirs = q ? dirs.filter(p => p.name.toLowerCase().includes(q)) : dirs;
  const filteredComps = q ? comps.filter(p => p.name.toLowerCase().includes(q)) : comps;
  const filteredWriters = q ? writers.filter(p => p.name.toLowerCase().includes(q)) : writers;
  const totalPeople = castPeople.length;

  const renderCrewPills = (list, roleClass, icon) => list.map(p => {
    const allowed = isPersonAllowedFromMovie(m, p.id, rule);
    const isCoached = coach && !coach.offTrack && coach.next?.type === "person" && coach.next.id === p.id;
    const dp = personPhotoUrl(p.photo, 72, true);
    const dpFb = personPhotoFallbackUrl(p.photo, 120);
    return `
      <button type="button"
        class="crew-pill ${roleClass} ${!allowed.allowed ? "blocked" : ""} ${isCoached ? "coached-pulse" : ""}"
        data-pick-person="${p.id}"
        ${!allowed.allowed ? `title="${esc(allowed.reason)}"` : ""}>
        ${dp ? `<img src="${esc(dp)}" data-fb="${esc(dpFb)}" alt="" class="crew-dp-mini" loading="lazy" referrerpolicy="no-referrer" onerror="if(!this.dataset.tried){this.dataset.tried='1';this.src=this.dataset.fb;}else{this.remove();}" />` : icon}
        <span>${esc(p.name)}</span>
        <span class="mono" style="font-size:10px;opacity:0.65;">(${p.movies.length})</span>
      </button>
    `;
  }).join("");

  app.innerHTML = `
    <div class="detail-container">
      ${coach ? `
        <div class="coach-banner">
          <div>
            <span class="slug-ink" style="display:block;margin-bottom:3px;">Guided Tutorial</span>
            <strong style="font-size:14px;">${esc(coach.message)}</strong>
          </div>
          ${coach.offTrack ? `<button type="button" class="btn-outline" style="padding:7px 14px;font-size:15px;" id="coach-undo">Step Back</button>` : ""}
        </div>
      ` : ""}

      ${renderTargetCastStrip()}

      <section class="detail-hero scrim-dark">
        ${m.b ? `
          <div class="detail-backdrop">
            <img src="${esc(backdropUrl(m.b))}" alt="" aria-hidden="true" onerror="this.remove();" />
            <div class="detail-backdrop-scrim"></div>
          </div>
        ` : `<div class="detail-backdrop"><div class="detail-backdrop-scrim"></div></div>`}

        <div class="detail-hero-inner">
          <div class="detail-poster-wrap">
            ${renderPosterImgPriority(m, "w500")}
          </div>

          <div class="detail-info">
            <div>
              <h1 class="marquee-text detail-title">
                ${esc(m.t)}
                ${m.y ? `<span class="detail-year">${m.y}</span>` : ""}
              </h1>
              <div class="meta-pills" style="margin-top:10px;">
                ${m.l ? `<span class="meta-pill">${m.l === "bi" ? "Tamil · Telugu" : m.l === "ta" ? "Tamil" : "Telugu"}</span>` : ""}
                ${m.r ? `<span class="meta-pill rating"><span>★</span><span class="mono">${m.r.toFixed(1)}</span></span>` : ""}
                ${m.rt ? `<span class="meta-pill">${m.rt} min</span>` : ""}
                ${(m.g || []).map(gn => `<span class="meta-pill">${esc(gn)}</span>`).join("")}
              </div>
            </div>

            ${m.o ? `<p class="detail-overview">${esc(m.o)}</p>` : ""}

            <div class="crew-rows">
              ${filteredDirs.length ? `
                <div class="crew-row">
                  <span class="crew-role-lbl dir">Director</span>
                  <div class="crew-pills">${renderCrewPills(filteredDirs, "dir", SVG_USER)}</div>
                </div>
              ` : ""}
              ${filteredComps.length ? `
                <div class="crew-row">
                  <span class="crew-role-lbl music">Music</span>
                  <div class="crew-pills">${renderCrewPills(filteredComps, "music", SVG_MUSIC)}</div>
                </div>
              ` : ""}
              ${filteredWriters.length ? `
                <div class="crew-row">
                  <span class="crew-role-lbl writer">Writer</span>
                  <div class="crew-pills">${renderCrewPills(filteredWriters, "writer", SVG_PEN)}</div>
                </div>
              ` : ""}
            </div>
          </div>
        </div>
      </section>

      <!-- PROMINENT CAST & CREW SEARCH BAR -->
      <div class="prominent-search-bar" style="margin-top:20px;">
        <div class="prominent-search-input-wrap">
          <span class="prominent-search-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
          </span>
          <input type="text" class="prominent-search-input" id="credit-search" placeholder="Search cast & crew of ${esc(m.t)}…" value="${esc(state.creditQuery)}" autocomplete="off" />
          ${q ? `<button type="button" class="prominent-search-clear" id="credit-search-clear" aria-label="Clear search">✕</button>` : `<span class="prominent-search-kbd">/</span>`}
        </div>
        <div class="prominent-search-meta">
          <span class="prominent-count-pill">${q ? `${filteredCast.length} / ${totalPeople} cast` : `${totalPeople} Cast`}</span>
        </div>
      </div>

      ${filteredCast.length ? (() => {
        const castWithDp = filteredCast.filter(x => !!x.person.photo);
        const castNoDp = filteredCast.filter(x => !x.person.photo);
        return `
          ${castWithDp.length ? `
            <div class="credits-grid">
              ${castWithDp.map(({ person, billing }) => {
                const allowed = isPersonAllowedFromMovie(m, person.id, rule);
                const isCoached = coach && !coach.offTrack && coach.next?.type === "person" && coach.next.id === person.id;
                const dpUrl = personPhotoUrl(person.photo, 240, false);
                const dpFb = personPhotoFallbackUrl(person.photo, 250);
                return `
                  <button type="button"
                    class="credit-card ${!allowed.allowed ? "blocked" : ""}"
                    data-pick-person="${person.id}"
                    ${!allowed.allowed ? `title="${esc(allowed.reason)}"` : ""}>
                    <div class="credit-thumb ${isCoached ? "coached-pulse" : ""}">
                      <img src="${esc(dpUrl)}" data-fb="${esc(dpFb)}" alt="${esc(person.name)}" class="person-photo-img" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="if(!this.dataset.tried){this.dataset.tried='1';this.src=this.dataset.fb;}else{this.remove();}" />
                      <div class="person-photo-badge">
                        <span>${person.movies.length} ${person.movies.length === 1 ? "film" : "films"}</span>
                      </div>
                      ${!allowed.allowed ? `<span class="credit-blocked-tag" style="z-index:5;">Blocked</span>` : ""}
                    </div>
                    <div class="credit-name">${esc(person.name)}</div>
                    <div class="credit-sub">${billing < 2 ? "Lead Cast" : "Cast"}</div>
                  </button>
                `;
              }).join("")}
            </div>
          ` : ""}
          ${castNoDp.length ? `
            ${castWithDp.length ? `<div class="section-bar" style="margin-top:20px;"><h2><span class="marquee-text" style="font-size:22px;">More Cast</span><span class="count-badge">${castNoDp.length}</span></h2></div>` : ""}
            <div class="cast-text-list">
              ${castNoDp.map(({ person, billing }) => {
                const allowed = isPersonAllowedFromMovie(m, person.id, rule);
                const isCoached = coach && !coach.offTrack && coach.next?.type === "person" && coach.next.id === person.id;
                return `
                  <button type="button"
                    class="cast-text-row ${!allowed.allowed ? "blocked" : ""} ${isCoached ? "coached-pulse" : ""}"
                    data-pick-person="${person.id}"
                    ${!allowed.allowed ? `title="${esc(allowed.reason)}"` : ""}>
                    <span class="cast-text-name">${esc(person.name)}</span>
                    <span class="cast-text-meta">${!allowed.allowed ? "Blocked" : `${billing < 2 ? "Lead · " : ""}${person.movies.length} ${person.movies.length === 1 ? "film" : "films"}`}</span>
                  </button>
                `;
              }).join("")}
            </div>
          ` : ""}
        `;
      })() : `<p style="color:var(--muted);padding:24px 0;">No cast members match "${esc(state.creditQuery)}".</p>`}
    </div>
  `;

  app.querySelectorAll("[data-pick-person]").forEach(btn => {
    btn.addEventListener("click", () => advanceToPerson(Number(btn.dataset.pickPerson)));
  });
  bindTargetCastToggle(() => renderMovieDetail(movieId));
  document.getElementById("coach-undo")?.addEventListener("click", () => stepBackInChain());
  document.getElementById("credit-search-clear")?.addEventListener("click", () => {
    state.creditQuery = "";
    renderMovieDetail(movieId);
    document.getElementById("credit-search")?.focus();
  });

  const search = document.getElementById("credit-search");
  if (search) {
    search.addEventListener("input", () => {
      state.creditQuery = search.value;
      const pos = search.selectionStart;
      renderMovieDetail(movieId);
      const nextInput = document.getElementById("credit-search");
      if (nextInput) { nextInput.focus(); nextInput.setSelectionRange(pos, pos); }
    });
  }
}

function renderPersonDetail(personId) {
  const g = state.graph;
  const p = g.people[personId];
  const s = state.session;
  const rule = s?.puzzle?.rule || null;
  const targetId = s?.puzzle?.targetId;
  const coach = getTutorialCoachTarget();
  const app = document.getElementById("app");

  const knownFor = p.movies.slice(0, 6);
  const q = state.creditQuery.trim().toLowerCase();
  let allCredits = [...p.movies];

  if (q) allCredits = allCredits.filter(entry => g.movies[entry.movieId].t.toLowerCase().includes(q));
  if (state.filmSort === "newest") allCredits.sort((a, b) => (g.movies[b.movieId].y || 0) - (g.movies[a.movieId].y || 0));
  else if (state.filmSort === "oldest") allCredits.sort((a, b) => (g.movies[a.movieId].y || 9999) - (g.movies[b.movieId].y || 9999));
  else if (state.filmSort === "az") allCredits.sort((a, b) => g.movies[a.movieId].t.localeCompare(g.movies[b.movieId].t));

  const roleSummary = Object.entries(p.roleCounts).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]);
  const topBackdrop = knownFor.map(x => g.movies[x.movieId].b).find(Boolean);
  const heroDp = personPhotoUrl(p.photo, 320, false);
  const heroDpFb = personPhotoFallbackUrl(p.photo, 330);

  const renderMovieCard = (entry) => {
    const m = g.movies[entry.movieId];
    const allowed = isMovieAllowed(m, targetId, rule);
    const isCoached = coach && !coach.offTrack && coach.next?.type === "movie" && coach.next.id === m.id;
    return `
      <button type="button"
        class="credit-card ${!allowed.allowed ? "blocked" : ""}"
        data-pick-movie="${m.id}"
        ${!allowed.allowed ? `title="${esc(allowed.reason)}"` : ""}>
        <div class="credit-thumb ${isCoached ? "coached-pulse" : ""}">
          ${renderPosterImgPriority(m, "w342")}
          <div class="credit-thumb-overlay" style="z-index:3;"></div>
          <div class="credit-thumb-meta" style="z-index:4;">
            <span>${m.y || "—"}</span>
            ${m.r ? `<span class="credit-thumb-rating">★ ${m.r.toFixed(1)}</span>` : ""}
          </div>
          ${!allowed.allowed ? `<span class="credit-blocked-tag" style="z-index:5;">Pre-2010</span>` : ""}
        </div>
        <div class="credit-name">${esc(m.t)}</div>
        <div class="credit-sub">${esc(entry.roles.join(" · "))}${m.l ? ` · ${m.l === "bi" ? "TA/TE" : m.l === "ta" ? "Tamil" : "Telugu"}` : ""}</div>
      </button>
    `;
  };

  app.innerHTML = `
    <div class="detail-container">
      ${coach ? `
        <div class="coach-banner">
          <div>
            <span class="slug-ink" style="display:block;margin-bottom:3px;">Guided Tutorial</span>
            <strong style="font-size:14px;">${esc(coach.message)}</strong>
          </div>
          ${coach.offTrack ? `<button type="button" class="btn-outline" style="padding:7px 14px;font-size:15px;" id="coach-undo">Step Back</button>` : ""}
        </div>
      ` : ""}

      ${renderTargetCastStrip()}

      <!-- PROMINENT STICKY SEARCH & FILTER BAR RIGHT AT THE TOP OF FILMOGRAPHY -->
      <div class="prominent-search-bar">
        <div class="prominent-search-input-wrap">
          <span class="prominent-search-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
          </span>
          <input type="text" class="prominent-search-input" id="film-search" placeholder="Search ${esc(p.name)}'s ${p.movies.length} Tamil &amp; Telugu films…" value="${esc(state.creditQuery)}" autocomplete="off" />
          ${q ? `<button type="button" class="prominent-search-clear" id="film-search-clear" aria-label="Clear search">✕</button>` : `<span class="prominent-search-kbd">/</span>`}
        </div>
        <div class="prominent-search-meta">
          <span class="prominent-count-pill">${q ? `${allCredits.length} / ${p.movies.length}` : `${p.movies.length} Films`}</span>
          <select class="prominent-sort-select" id="film-sort" aria-label="Sort filmography">
            <option value="popular" ${state.filmSort === "popular" ? "selected" : ""}>Most Popular</option>
            <option value="newest" ${state.filmSort === "newest" ? "selected" : ""}>Newest First</option>
            <option value="oldest" ${state.filmSort === "oldest" ? "selected" : ""}>Oldest First</option>
            <option value="az" ${state.filmSort === "az" ? "selected" : ""}>A – Z</option>
          </select>
        </div>
      </div>

      ${!q ? `
        <section class="detail-hero scrim-dark">
          ${topBackdrop ? `
            <div class="detail-backdrop">
              <img src="${esc(backdropUrl(topBackdrop))}" alt="" aria-hidden="true" onerror="this.remove();" />
              <div class="detail-backdrop-scrim"></div>
            </div>
          ` : `<div class="detail-backdrop"><div class="detail-backdrop-scrim"></div></div>`}

          <div class="detail-hero-inner" ${!heroDp ? `style="grid-template-columns:1fr;"` : ""}>
            ${heroDp ? `
              <div class="detail-poster-wrap">
                <img src="${esc(heroDp)}" data-fb="${esc(heroDpFb)}" alt="${esc(p.name)}" class="person-photo-img" decoding="async" referrerpolicy="no-referrer" onerror="if(!this.dataset.tried){this.dataset.tried='1';this.src=this.dataset.fb;}else{this.parentElement.remove();}" />
              </div>
            ` : ""}

            <div class="detail-info" style="justify-content:center;">
              <span class="slug" style="color:rgba(245,184,69,0.8);">Cast &amp; Crew · Tamil &amp; Telugu Cinema</span>
              <h1 class="marquee-text detail-title">${esc(p.name)}</h1>
              <div class="meta-pills">
                <span class="meta-pill rating">${p.movies.length} ${p.movies.length === 1 ? "Film" : "Films"} in Catalog</span>
                ${roleSummary.map(([role, cnt]) => `<span class="meta-pill">${esc(role)} · ${cnt}</span>`).join("")}
              </div>
              <p class="detail-overview" style="font-size:13px;opacity:0.75;">
                Select any Tamil or Telugu film below — or use the search bar above to jump straight to a movie.
              </p>
            </div>
          </div>
        </section>

        ${knownFor.length > 0 ? `
          <div class="section-bar"><h2><span class="marquee-text">Known For</span></h2></div>
          <div class="credits-grid">${knownFor.map(renderMovieCard).join("")}</div>
        ` : ""}
      ` : ""}

      <div class="section-bar" ${q ? `style="margin-top:8px;"` : ""}>
        <h2>
          <span class="marquee-text">${q ? `Matches in ${esc(p.name)}'s Filmography` : "All Credits"}</span>
          <span class="count-badge">${allCredits.length}</span>
        </h2>
      </div>

      ${allCredits.length ? `<div class="credits-grid">${allCredits.map(renderMovieCard).join("")}</div>` : `<p style="color:var(--muted);padding:24px 0;">No films match "${esc(state.creditQuery)}".</p>`}
    </div>
  `;

  app.querySelectorAll("[data-pick-movie]").forEach(btn => {
    btn.addEventListener("click", () => advanceToMovie(Number(btn.dataset.pickMovie)));
  });
  bindTargetCastToggle(() => renderPersonDetail(personId));
  document.getElementById("coach-undo")?.addEventListener("click", () => stepBackInChain());
  document.getElementById("film-search-clear")?.addEventListener("click", () => {
    state.creditQuery = "";
    renderPersonDetail(personId);
    document.getElementById("film-search")?.focus();
  });

  const search = document.getElementById("film-search");
  if (search) {
    search.addEventListener("input", () => {
      state.creditQuery = search.value;
      const pos = search.selectionStart;
      renderPersonDetail(personId);
      const nextInput = document.getElementById("film-search");
      if (nextInput) { nextInput.focus(); nextInput.setSelectionRange(pos, pos); }
    });
  }
  document.getElementById("film-sort")?.addEventListener("change", e => {
    state.filmSort = e.target.value;
    renderPersonDetail(personId);
  });
}

function stepBackInChain() {
  const s = state.session;
  if (!s || s.ended || s.chain.length <= 1) return;
  s.chain.pop();
  const prev = s.chain[s.chain.length - 1];
  s.currentType = prev.type;
  s.currentId = prev.id;
  updateGameBanner();
  renderGameplayView();
}

// ============================================================================
// Modals: Multiplayer Live Tracker, Multiplayer Standings, Solo Results, Hints, Free Play, Stats
// ============================================================================
function closeModal() {
  document.getElementById("modal-root").innerHTML = "";
}

function showModal(innerHtml) {
  const root = document.getElementById("modal-root");
  root.innerHTML = `
    <div class="modal-backdrop" id="active-modal-backdrop">
      <div class="ticket modal-card" role="dialog" aria-modal="true">
        <button type="button" class="modal-close" id="modal-close-x" aria-label="Close">✕</button>
        ${innerHtml}
      </div>
    </div>
  `;
  document.getElementById("modal-close-x")?.addEventListener("click", closeModal);
  document.getElementById("active-modal-backdrop")?.addEventListener("click", e => {
    if (e.target.id === "active-modal-backdrop") closeModal();
  });
}

function openMpLiveModal() {
  showModal(`
    <div style="display:flex;align-items:center;gap:8px;">
      <span class="live-dot"></span>
      <span class="slug-ink">Live Race Tracker · Round ${state.mpRoom?.roundNum || 1}</span>
    </div>
    <h2 class="marquee-text" style="font-size:34px;margin:4px 0 8px;">Where Everyone Is Live</h2>
    <div id="mp-live-modal-body"></div>
  `);
  renderMpLiveModalBody();
}

function renderMpLiveModalBody() {
  const container = document.getElementById("mp-live-modal-body");
  const room = state.mpRoom;
  if (!container || !room) return;

  const isSprint = room.mode === "sprint";
  const goal = room.sprintGoal || 5;

  const sorted = [...room.players].sort((a, b) => {
    if (isSprint) {
      const scDiff = (b.round?.solvedCount || 0) - (a.round?.solvedCount || 0);
      if (scDiff !== 0) return scDiff;
    }
    const aWon = a.round?.status === "won" ? 1 : 0;
    const bWon = b.round?.status === "won" ? 1 : 0;
    if (aWon !== bWon) return bWon - aWon;
    return (a.round?.distance ?? 9) - (b.round?.distance ?? 9);
  });

  container.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:10px;margin-top:10px;">
      ${sorted.map(pl => {
        const r = pl.round || {};
        const isMe = pl.id === state.mp?.myId;
        const bars = r.heatBars || 1;
        const sc = r.solvedCount || 0;
        const trail = (r.chain || []).map(n => n.label).join(" → ");
        return `
          <div style="padding:12px;border-radius:10px;border:2px solid ${isMe ? "var(--accent)" : "var(--ticket-rim)"};background:var(--ticket-paper-2);">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                <span class="player-dot" style="width:28px;height:28px;font-size:13px;background:${esc(pl.color)};">${esc(initials(pl.name))}</span>
                <strong style="font-size:14px;">${esc(pl.name)}${isMe ? " (You)" : ""}</strong>
              </div>
              <span class="mono" style="font-size:13px;font-weight:700;color:var(--ticket-accent);">${isSprint ? `${sc}/${goal} · ` : ""}${pl.score || 0} pts</span>
            </div>
            <div style="display:flex;align-items:center;gap:10px;margin:8px 0 5px;">
              ${isSprint ? `
                <div class="sprint-blocks" style="flex:1;">
                  ${Array.from({ length: goal }, (_, i) => `<span class="${i < sc ? "done" : i === sc ? "current" : ""}"></span>`).join("")}
                </div>
              ` : `
                <div class="heat-track" style="flex:1;">
                  ${[1, 2, 3, 4, 5].map(n => `<span class="${n <= bars ? "lit" : ""}" style="${n <= bars ? "background:var(--accent);" : ""}"></span>`).join("")}
                </div>
              `}
              <span class="mono" style="font-size:11px;font-weight:700;">
                ${r.status === "won" ? `✓ ${isSprint ? `${sc}/${goal}` : `${r.links} links`} · ${formatTime(r.timeMs)}` : `${r.links || 0} links · ${esc(r.heatLabel || "Playing")}`}
              </span>
            </div>
            <div class="mono" style="font-size:11px;color:var(--ticket-muted);line-height:1.45;word-break:break-word;">
              ${esc(trail || "At starting movie")}
            </div>
          </div>
        `;
      }).join("")}
    </div>
    <div style="margin-top:16px;display:flex;gap:8px;justify-content:flex-end;">
      ${state.mp?.isHost && room.phase !== "round-over" ? `
        <button type="button" class="btn-lobby" style="padding:10px 14px;font-size:16px;" id="mp-force-end">End ${isSprint ? "Sprint" : "Round"} Now</button>
      ` : ""}
      <button type="button" class="btn-marquee" style="padding:10px 18px;font-size:16px;" id="mp-live-close">Close</button>
    </div>
  `;

  document.getElementById("mp-live-close")?.addEventListener("click", closeModal);
  document.getElementById("mp-force-end")?.addEventListener("click", () => {
    if (!state.mp?.isHost) return;
    if (isSprint) state.mp._finalizeSprint();
    else state.mp._finalizeRound();
  });
}

function openSprintResultsModal() {
  const room = state.mpRoom;
  if (!room) return;
  const goal = room.sprintGoal || 5;
  const winner = room.players.find(p => p.id === room.sprintWinnerId);
  const ranked = [...room.players].sort((a, b) => {
    if (a.id === room.sprintWinnerId) return -1;
    if (b.id === room.sprintWinnerId) return 1;
    const scDiff = (b.round?.solvedCount || 0) - (a.round?.solvedCount || 0);
    if (scDiff !== 0) return scDiff;
    return (a.round?.totalLinks || 999) - (b.round?.totalLinks || 999);
  });
  const deck = (room.sprintDeck || []).slice(0, goal);

  showModal(`
    <div class="text-center">
      <span class="sticker" style="transform:none;">⚡ First to ${goal} Sprint Complete!</span>
      <h2 class="marquee-text" style="font-size:40px;margin:8px 0 4px;">
        ${winner ? `🏆 ${esc(winner.name)} Wins!` : "Sprint Finished"}
      </h2>
      ${winner ? `
        <p class="mono" style="margin:0;font-size:12px;color:var(--ticket-muted);">
          Solved ${goal}/${goal} puzzles in ${formatTime(winner.round?.timeMs || 0)} (${winner.round?.totalLinks || 0} total links)
        </p>
      ` : ""}
    </div>

    <table class="standings-table">
      <thead>
        <tr>
          <th>Player</th>
          <th>Solved</th>
          <th>Links</th>
          <th>+Pts</th>
          <th>Total</th>
        </tr>
      </thead>
      <tbody>
        ${ranked.map((pl, idx) => {
          const r = pl.round || {};
          return `
            <tr class="${pl.id === room.sprintWinnerId ? "selected-row" : ""}">
              <td><strong>${idx + 1}. ${esc(pl.name)}</strong>${pl.id === state.mp?.myId ? " <small>(You)</small>" : ""}</td>
              <td class="mono" style="font-weight:700;color:${(r.solvedCount || 0) >= goal ? "var(--reel)" : "inherit"};">${r.solvedCount || 0}/${goal}</td>
              <td class="mono">${r.totalLinks || 0}</td>
              <td class="mono" style="color:var(--reel);font-weight:700;">+${pl.lastRoundPts || 0}</td>
              <td class="mono" style="font-weight:700;color:var(--ticket-accent);">${pl.score || 0}</td>
            </tr>
          `;
        }).join("")}
      </tbody>
    </table>

    <hr class="perf" />
    <span class="slug-ink">Sprint Deck Optimal Paths</span>
    <div style="margin-top:8px;display:flex;flex-direction:column;gap:6px;max-height:190px;overflow-y:auto;">
      ${deck.map((item, i) => `
        <div style="padding:8px 10px;border-radius:8px;background:var(--ticket-paper-2);border:1px solid var(--ticket-rim);font-size:12px;">
          <div style="font-weight:700;">${i + 1}. ${esc(item.startTitle)} → ${esc(item.targetTitle)} <span class="mono" style="font-size:10px;color:var(--ticket-accent);">(${item.optimalLinks}L)</span></div>
          <div class="mono" style="font-size:10px;color:var(--ticket-muted);margin-top:2px;">${esc((item.optimalPath || []).map(n => n.label).join(" → "))}</div>
        </div>
      `).join("")}
    </div>

    <hr class="perf" />

    ${state.mp?.isHost ? `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <button type="button" class="btn-marquee" style="padding:12px;font-size:18px;" id="sp-race-again">Race Again ⚡</button>
        <button type="button" class="btn-outline" style="padding:12px;font-size:18px;" id="sp-back-lobby">Lobby Room</button>
      </div>
    ` : `
      <p class="text-center mono" style="font-size:12px;color:var(--ticket-muted);margin:0;">
        Waiting for host to launch the next race…
      </p>
    `}
  `);

  document.getElementById("sp-race-again")?.addEventListener("click", () => {
    closeModal();
    hostLaunchNextRound();
  });
  document.getElementById("sp-back-lobby")?.addEventListener("click", () => {
    closeModal();
    state.mp.returnToLobby();
  });
}

function openMpRoundResultsModal(selectedPid = null) {
  const room = state.mpRoom;
  if (!room || !room.puzzle) return;
  const sorted = [...room.players].sort((a, b) => (b.score || 0) - (a.score || 0) || (b.lastRoundPts || 0) - (a.lastRoundPts || 0));
  const selId = selectedPid || state.mpSelectedResultId || state.mp?.myId || sorted[0]?.id;
  state.mpSelectedResultId = selId;
  const isOptimalTab = selId === "__optimal__";
  const selectedPlayer = sorted.find(p => p.id === selId);
  const pathToShow = isOptimalTab
    ? room.puzzle.optimalPath
    : (selectedPlayer?.round?.chain || []);

  showModal(`
    <div class="text-center">
      <span class="sticker" style="transform:none;">Round ${room.roundNum} Complete</span>
      <h2 class="marquee-text" style="font-size:40px;margin:8px 0 4px;">Match Standings</h2>
      <p style="margin:0;font-size:13px;color:var(--ticket-muted);">
        <strong>${esc(room.puzzle.startTitle)}</strong> → <strong>${esc(room.puzzle.targetTitle)}</strong> · Optimal: ${room.puzzle.optimalLinks} links
      </p>
    </div>

    <table class="standings-table">
      <thead>
        <tr>
          <th>Player</th>
          <th>Round</th>
          <th>+Pts</th>
          <th>Total</th>
        </tr>
      </thead>
      <tbody>
        ${sorted.map((pl, idx) => {
          const r = pl.round || {};
          const rowSel = pl.id === selId;
          return `
            <tr class="${rowSel ? "selected-row" : ""}" data-mp-res-pick="${esc(pl.id)}" style="cursor:pointer;">
              <td>
                <strong>${idx + 1}. ${esc(pl.name)}</strong>${pl.id === state.mp?.myId ? " <small>(You)</small>" : ""}
              </td>
              <td class="mono" style="font-size:12px;">
                ${r.status === "won" ? `${r.links}L · ${formatTime(r.timeMs)}` : r.status === "timeout" ? "Time up" : "Gave up"}
              </td>
              <td class="mono" style="color:var(--reel);font-weight:700;">+${pl.lastRoundPts || 0}</td>
              <td class="mono" style="font-weight:700;color:var(--ticket-accent);">${pl.score || 0}</td>
            </tr>
          `;
        }).join("")}
      </tbody>
    </table>

    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;">
      <span class="slug-ink">${isOptimalTab ? "Optimal Path" : `${esc(selectedPlayer?.name || "Player")}'s Path`}</span>
      <button type="button" class="schedule-link" id="mp-res-opt-btn">
        ${isOptimalTab ? "View My Path" : `Show Optimal (${room.puzzle.optimalLinks}L)`}
      </button>
    </div>

    <ul class="path-vertical">
      ${pathToShow.map((node, i) => {
        const isEnd = i === pathToShow.length - 1 && node.id === room.puzzle.targetId && node.type === "movie";
        const cls = isEnd ? "target" : node.type === "movie" ? "film" : "person";
        return `
          ${i > 0 ? `<li class="path-arrow-down">↓</li>` : ""}
          <li><span class="chain-chip ${cls}">${isEnd ? `<span class="mono" style="font-size:9px;opacity:0.85;">END</span>` : ""}${esc(node.label)}</span></li>
        `;
      }).join("")}
    </ul>

    <hr class="perf" />

    ${state.mp?.isHost ? `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <button type="button" class="btn-marquee" style="padding:12px;font-size:18px;" id="mp-next-round">Next Round →</button>
        <button type="button" class="btn-outline" style="padding:12px;font-size:18px;" id="mp-back-lobby">Lobby Room</button>
      </div>
    ` : `
      <p class="text-center mono" style="font-size:12px;color:var(--ticket-muted);margin:0;">
        Waiting for host to start the next round…
      </p>
    `}
  `);

  document.querySelectorAll("[data-mp-res-pick]").forEach(row => {
    row.addEventListener("click", () => openMpRoundResultsModal(row.dataset.mpResPick));
  });
  document.getElementById("mp-res-opt-btn")?.addEventListener("click", () => {
    openMpRoundResultsModal(isOptimalTab ? state.mp?.myId : "__optimal__");
  });
  document.getElementById("mp-next-round")?.addEventListener("click", () => {
    closeModal();
    hostLaunchNextRound();
  });
  document.getElementById("mp-back-lobby")?.addEventListener("click", () => {
    closeModal();
    state.mp.returnToLobby();
  });
}

function openTargetHintModal() {
  const s = state.session;
  if (!s) return;
  const g = state.graph;
  const tm = g.movies[s.puzzle.targetId];
  const dirs = (tm.d || []).map(pid => g.people[pid]?.name).filter(Boolean);
  const comps = (tm.m || []).map(pid => g.people[pid]?.name).filter(Boolean);
  const writers = (tm.w || []).map(pid => g.people[pid]?.name).filter(Boolean);
  const cast = (tm.c || []).map(pid => g.people[pid]?.name).filter(Boolean);

  showModal(`
    <span class="slug-ink">Target Film Hint</span>
    <div style="display:flex;gap:16px;margin-top:12px;align-items:flex-start;">
      <div class="poster-frame" style="width:94px;flex-shrink:0;">
        <div class="poster-box">${renderPosterImgPriority(tm, "w185")}</div>
      </div>
      <div style="min-width:0;">
        <h2 class="marquee-text" style="font-size:32px;margin:0;color:var(--ticket-ink);">${esc(tm.t)}</h2>
        <div class="mono" style="font-size:12px;color:var(--ticket-muted);margin-top:4px;">
          ${tm.y || "—"} ${tm.r ? `· ★ ${tm.r.toFixed(1)}` : ""} ${tm.g?.length ? `· ${tm.g.join(", ")}` : ""}
        </div>
        ${tm.o ? `<p style="font-size:12px;line-height:1.5;color:var(--ticket-muted);margin:8px 0 0;">${esc(tm.o.slice(0, 180))}${tm.o.length > 180 ? "…" : ""}</p>` : ""}
      </div>
    </div>
    <hr class="perf" />
    <div style="display:flex;flex-direction:column;gap:10px;font-size:13px;">
      ${dirs.length ? `<div><span class="slug-ink" style="display:block;margin-bottom:3px;">Director</span><strong>${esc(dirs.join(", "))}</strong></div>` : ""}
      ${comps.length ? `<div><span class="slug-ink" style="display:block;margin-bottom:3px;">Music Composer</span><strong>${esc(comps.join(", "))}</strong></div>` : ""}
      ${writers.length ? `<div><span class="slug-ink" style="display:block;margin-bottom:3px;">Writers</span><span>${esc(writers.join(", "))}</span></div>` : ""}
      ${cast.length ? `<div><span class="slug-ink" style="display:block;margin-bottom:3px;">Full Cast (${cast.length})</span><span>${esc(cast.join(" · "))}</span></div>` : ""}
    </div>
    <div class="mt-4">
      <button type="button" class="btn-marquee w-full" style="padding:11px;font-size:18px;" id="hint-got-it">Got It</button>
    </div>
  `);
  document.getElementById("hint-got-it")?.addEventListener("click", closeModal);
}

function openTrailModal() {
  const s = state.session;
  if (!s) return;
  const links = s.chain.length - 1;
  showModal(`
    <span class="slug-ink">Current Connection</span>
    <h2 class="marquee-text" style="font-size:32px;margin:4px 0 0;">Your Trail · ${links} ${links === 1 ? "Link" : "Links"}</h2>
    <hr class="perf" />
    <ul class="path-vertical">
      ${s.chain.map((node, i) => `
        ${i > 0 ? `<li class="path-arrow-down">↓</li>` : ""}
        <li><span class="chain-chip ${node.type === "movie" ? "film" : "person"}">${esc(node.label)}</span></li>
      `).join("")}
    </ul>
    <hr class="perf" />
    <div style="display:flex;gap:10px;justify-content:center;">
      ${(s.puzzle.isFree || s.puzzle.isTutorial) && !s.puzzle.isMultiplayer && s.chain.length > 1 && !s.ended ? `
        <button type="button" class="btn-outline" style="padding:10px 16px;font-size:16px;" id="trail-undo">Step Back</button>
      ` : ""}
      <button type="button" class="btn-marquee" style="padding:10px 22px;font-size:16px;" id="trail-close">Keep Playing</button>
    </div>
  `);
  document.getElementById("trail-undo")?.addEventListener("click", () => { closeModal(); stepBackInChain(); });
  document.getElementById("trail-close")?.addEventListener("click", closeModal);
}

function openGiveUpConfirm() {
  showModal(`
    <span class="slug-ink">Give Up</span>
    <h2 class="marquee-text" style="font-size:34px;margin:6px 0 8px;">Give up on this puzzle?</h2>
    <p style="font-size:14px;line-height:1.5;color:var(--ticket-muted);margin:0 0 18px;">
      Giving up ends this attempt and reveals the shortest path. You can check the target film's cast for a hint first!
    </p>
    <div style="display:flex;flex-direction:column;gap:10px;">
      <button type="button" class="btn-marquee w-full" style="padding:12px;font-size:18px;" id="gu-hint">Show Target Cast Instead</button>
      <button type="button" class="btn-lobby w-full" style="padding:12px;font-size:18px;" id="gu-reveal">Give Up &amp; Reveal</button>
      <button type="button" class="btn-ticket w-full" style="padding:10px;font-size:16px;" id="gu-cancel">Keep Playing</button>
    </div>
  `);
  document.getElementById("gu-hint")?.addEventListener("click", () => { closeModal(); openTargetHintModal(); });
  document.getElementById("gu-reveal")?.addEventListener("click", () => { closeModal(); finishSession(false, true, false); });
  document.getElementById("gu-cancel")?.addEventListener("click", closeModal);
}

function showConfirmDialog({ title, description, confirmLabel, cancelLabel }) {
  return new Promise(resolve => {
    showModal(`
      <h2 class="marquee-text" style="font-size:32px;margin:0 0 8px;">${esc(title)}</h2>
      <p style="font-size:14px;color:var(--ticket-muted);line-height:1.5;margin:0 0 18px;">${esc(description)}</p>
      <div style="display:flex;gap:10px;justify-content:flex-end;">
        <button type="button" class="btn-ticket" style="padding:10px 16px;font-size:16px;" id="cf-no">${esc(cancelLabel)}</button>
        <button type="button" class="btn-lobby" style="padding:10px 18px;font-size:16px;" id="cf-yes">${esc(confirmLabel)}</button>
      </div>
    `);
    document.getElementById("cf-no")?.addEventListener("click", () => { closeModal(); resolve(false); });
    document.getElementById("cf-yes")?.addEventListener("click", () => { closeModal(); resolve(true); });
  });
}

function openResultModal(activeTab = "yours") {
  const s = state.session;
  if (!s) return;
  const g = state.graph;
  const p = s.puzzle;
  const links = s.chain.length - 1;
  const sm = g.movies[p.startId];
  const tm = g.movies[p.targetId];
  const tab = s.won ? activeTab : "optimal";
  const pathToRender = tab === "yours" ? s.chain : p.optimalPath;

  let badge = "";
  if (s.won) {
    if (links <= p.optimalLinks) badge = `<span class="sticker sticker-teal" style="transform:none;">★ Optimal Route!</span>`;
    else if (links <= p.optimalLinks + 2) badge = `<span class="sticker" style="transform:none;">Great Efficiency</span>`;
    else badge = `<span class="sticker sticker-paper" style="transform:none;">Connected!</span>`;
  } else if (s.outOfLinks) {
    badge = `<span class="sticker sticker-red" style="transform:none;">Out of Links (Max ${p.maxLinks})</span>`;
  } else {
    badge = `<span class="sticker sticker-red" style="transform:none;">Gave Up</span>`;
  }

  showModal(`
    <div class="text-center">
      <div style="margin-bottom:8px;">${badge}</div>
      <h2 class="marquee-text" style="font-size:44px;margin:0;color:var(--ticket-ink);">
        ${s.won ? (p.isTutorial ? "Tutorial Complete!" : "You Won!") : "Reel Ended"}
      </h2>
      <p style="margin:6px 0 0;font-size:13px;color:var(--ticket-muted);">
        <strong>${esc(sm.t)}</strong> → <strong>${esc(tm.t)}</strong>
      </p>
    </div>

    <div class="receipt-stats-grid">
      <div class="receipt-stat-box">
        <small>Your Links</small>
        <strong>${s.won ? links : "—"}</strong>
      </div>
      <div class="receipt-stat-box">
        <small>Time</small>
        <strong>${formatTime(s.elapsedMs)}</strong>
      </div>
      <div class="receipt-stat-box">
        <small>Optimal</small>
        <strong style="color:var(--ticket-accent);">${p.optimalLinks}</strong>
      </div>
    </div>

    <hr class="perf" />

    ${s.won ? `
      <div class="text-center" style="margin-bottom:10px;">
        <div class="pill-tabs">
          <button type="button" class="pill-tab ${tab === "yours" ? "active" : ""}" id="res-tab-yours">Your Path (${links})</button>
          <button type="button" class="pill-tab ${tab === "optimal" ? "active" : ""}" id="res-tab-opt">Shortest Path (${p.optimalLinks})</button>
        </div>
      </div>
    ` : `<div class="text-center slug-ink" style="margin-bottom:6px;">Shortest Possible Path (${p.optimalLinks} Links)</div>`}

    <ul class="path-vertical">
      ${pathToRender.map((node, i) => {
        const isEnd = i === pathToRender.length - 1 && node.id === p.targetId && node.type === "movie";
        const cls = isEnd ? "target" : node.type === "movie" ? "film" : "person";
        return `
          ${i > 0 ? `<li class="path-arrow-down">↓</li>` : ""}
          <li><span class="chain-chip ${cls}">${isEnd ? `<span class="mono" style="font-size:9px;opacity:0.85;">END</span>` : ""}${esc(node.label)}</span></li>
        `;
      }).join("")}
    </ul>

    <hr class="perf" />

    <div style="display:flex;flex-direction:column;gap:9px;">
      ${s.won && p.date && !p.isTutorial ? `
        <div id="res-lb-rank-line" class="text-center mono" style="font-size:12px;color:var(--reel);font-weight:700;">
          ${s.lbSubmission?.rank
            ? `🏆 Ranked <strong>#${s.lbSubmission.rank}</strong> of ${s.lbSubmission.totalPlayers} on Today's Leaderboard!`
            : `Posting score as ${esc(getOrCreatePlayerProfile().name)}…`}
        </div>
        <button type="button" class="btn-paper w-full" style="padding:11px;font-size:18px;" id="res-view-lb-btn">View Daily Leaderboard</button>
      ` : ""}
      ${s.won && !p.isTutorial ? `
        <button type="button" class="btn-marquee w-full" style="padding:12px;font-size:20px;" id="res-share-btn">Share Result</button>
      ` : ""}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <button type="button" class="btn-paper" style="padding:11px;font-size:17px;" id="res-random-btn">Play Random</button>
        <button type="button" class="btn-outline" style="padding:11px;font-size:17px;" id="res-home-btn">${p.isTutorial ? "Play Daily" : "Back Home"}</button>
      </div>
    </div>
  `);

  document.getElementById("res-view-lb-btn")?.addEventListener("click", () => {
    closeModal();
    state.lbTab = p.isHard ? "hard" : "daily";
    state.lbDate = p.date || getTodayDateStr();
    openLeaderboardView();
  });

  document.getElementById("res-tab-yours")?.addEventListener("click", () => openResultModal("yours"));
  document.getElementById("res-tab-opt")?.addEventListener("click", () => openResultModal("optimal"));
  document.getElementById("res-random-btn")?.addEventListener("click", () => {
    closeModal();
    openPuzzleEntry(getRandomPuzzle(g, "mixed"));
  });
  document.getElementById("res-home-btn")?.addEventListener("click", () => {
    closeModal();
    if (p.isTutorial) openDailyEntry(getTodayDateStr(), false);
    else goHome();
  });
  document.getElementById("res-share-btn")?.addEventListener("click", () => {
    const chainEmoji = s.chain.map((n, i) => i === s.chain.length - 1 ? "🟥" : n.type === "movie" ? "🟨" : "🟩").join("→");
    const modeLabel = p.isHard ? `Hard Mode (${p.rule.name})` : p.date ? `Daily · ${p.date}` : p.title;
    const text = [
      `🎟️ PadamLink ${g.name} · ${modeLabel}`,
      `${sm.t} → ${tm.t}`,
      `${links} links (Optimal: ${p.optimalLinks}) · ⏱️ ${formatTime(s.elapsedMs)}`,
      chainEmoji
    ].join("\n");
    navigator.clipboard?.writeText(text).then(() => showToast("Result copied to clipboard!"))
      .catch(() => showToast("Copy failed — select and copy manually."));
  });
}

function openFreePlayModal() {
  const g = state.graph;
  let startSel = null;
  let targetSel = null;

  showModal(`
    <span class="slug-ink">${esc(g.name)} Cinema · Endless</span>
    <h2 class="marquee-text" style="font-size:36px;margin:4px 0 8px;">Free Play &amp; Custom Pairs</h2>
    <p style="font-size:13px;color:var(--ticket-muted);margin:0 0 14px;">
      Mix curated 2–3 hop puzzles with wild random pairs across ${g.movies.length.toLocaleString()} ${esc(g.name)} movies — or open a <button type="button" id="fp-open-lobby" style="text-decoration:underline;font-weight:700;color:var(--ticket-accent);">Live Multiplayer Lobby</button>.
    </p>

    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:16px;">
      <button type="button" class="btn-marquee" style="padding:11px 6px;font-size:16px;" data-rand="mixed">Mixed<br/><small style="font-family:var(--font-mono);font-size:9px;">Curated + Random</small></button>
      <button type="button" class="btn-paper" style="padding:11px 6px;font-size:16px;" data-rand="tricky">3-Hop<br/><small style="font-family:var(--font-mono);font-size:9px;">6 links strict</small></button>
      <button type="button" class="btn-lobby" style="padding:11px 6px;font-size:16px;" data-rand="wildcard">Wildcard<br/><small style="font-family:var(--font-mono);font-size:9px;">Pure random</small></button>
    </div>

    <hr class="perf" />
    <span class="slug-ink">Custom Pair / Shareable Challenge</span>
    <div style="display:flex;flex-direction:column;gap:10px;margin-top:10px;">
      <div class="picker-box">
        <input type="text" class="search-input w-full" id="custom-start-in" placeholder="Search starting ${esc(g.name)} movie…" autocomplete="off" />
        <div class="picker-results hidden" id="custom-start-res"></div>
      </div>
      <div class="picker-box">
        <input type="text" class="search-input w-full" id="custom-target-in" placeholder="Search target ${esc(g.name)} movie…" autocomplete="off" />
        <div class="picker-results hidden" id="custom-target-res"></div>
      </div>
      <div id="custom-pair-info" class="mono" style="font-size:12px;color:var(--ticket-muted);min-height:18px;"></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <button type="button" class="btn-marquee" style="padding:11px;font-size:17px;" id="custom-play-btn" disabled>Play Pair</button>
        <button type="button" class="btn-outline" style="padding:11px;font-size:17px;" id="custom-link-btn" disabled>Copy Link</button>
      </div>
    </div>
  `);

  document.getElementById("fp-open-lobby")?.addEventListener("click", () => { closeModal(); openLobbyView(); });
  document.querySelectorAll("[data-rand]").forEach(btn => {
    btn.addEventListener("click", () => {
      closeModal();
      openPuzzleEntry(getRandomPuzzle(g, btn.dataset.rand));
    });
  });

  const updatePairInfo = () => {
    const infoEl = document.getElementById("custom-pair-info");
    const playBtn = document.getElementById("custom-play-btn");
    const linkBtn = document.getElementById("custom-link-btn");
    if (startSel !== null && targetSel !== null && startSel !== targetSel) {
      const sp = findShortestPath(g, startSel, targetSel, null);
      if (sp) {
        infoEl.textContent = `✓ Connected! Shortest path: ${sp.links} links.`;
        infoEl.style.color = "var(--reel)";
        playBtn.disabled = false;
        linkBtn.disabled = false;
        return;
      }
    }
    infoEl.textContent = startSel !== null && startSel === targetSel ? "Pick two different movies." : "";
    playBtn.disabled = true;
    linkBtn.disabled = true;
  };

  const bindPicker = (inputId, resId, onSelect) => {
    const inp = document.getElementById(inputId);
    const box = document.getElementById(resId);
    inp.addEventListener("input", () => {
      const q = inp.value.trim().toLowerCase();
      if (!q) { box.classList.add("hidden"); return; }
      const hits = g.movies.filter(m => m.t.toLowerCase().includes(q)).slice(0, 12);
      if (!hits.length) {
        box.innerHTML = `<div style="padding:10px;font-size:12px;color:var(--ticket-muted);">No matching movies</div>`;
      } else {
        box.innerHTML = hits.map(m => `
          <button type="button" class="picker-item" data-mid="${m.id}">
            ${m.p ? `<img src="${esc(posterUrl(m.p, "w92"))}" alt="" />` : ""}
            <div>
              <div style="font-size:13px;font-weight:700;">${esc(m.t)}</div>
              <div class="mono" style="font-size:10px;color:var(--ticket-muted);">${m.y || "—"} ${m.r ? `· ★ ${m.r}` : ""}</div>
            </div>
          </button>
        `).join("");
        box.querySelectorAll("[data-mid]").forEach(item => {
          item.addEventListener("click", () => {
            const id = Number(item.dataset.mid);
            inp.value = g.movies[id].t;
            box.classList.add("hidden");
            onSelect(id);
            updatePairInfo();
          });
        });
      }
      box.classList.remove("hidden");
    });
  };

  bindPicker("custom-start-in", "custom-start-res", id => { startSel = id; });
  bindPicker("custom-target-in", "custom-target-res", id => { targetSel = id; });

  document.getElementById("custom-play-btn")?.addEventListener("click", () => {
    const sp = findShortestPath(g, startSel, targetSel, null);
    closeModal();
    openPuzzleEntry({
      key: `custom:${startSel}-${targetSel}`,
      isFree: true,
      isChallenge: true,
      title: "Custom Match",
      startId: startSel,
      targetId: targetSel,
      optimalLinks: sp.links,
      optimalPath: sp.path
    });
  });

  document.getElementById("custom-link-btn")?.addEventListener("click", () => {
    const base = window.location.origin + window.location.pathname;
    const shareUrl = `${base}#challenge?lang=${g.lang}&s=${startSel}&t=${targetSel}`;
    navigator.clipboard?.writeText(shareUrl).then(() => showToast("Challenge link copied! Send it to a friend."))
      .catch(() => showToast(shareUrl));
  });
}

// ============================================================================
// Persistent Daily Leaderboard & Top Streaks View + Player Profile Modal
// ============================================================================
async function openLeaderboardView() {
  cancelCountdown();
  stopTimer();
  state.session = null;
  state.activePuzzle = null;
  state.view = "leaderboard";
  updateGameBanner();
  renderHeader();

  const g = state.graph;
  const todayStr = getTodayDateStr();
  if (!state.lbDate) state.lbDate = todayStr;
  const activeTab = state.lbTab || "daily";
  const profile = getOrCreatePlayerProfile();
  const stats = getLanguageStats(g.lang);

  // Build last 14 dates for the date dropdown
  const dateOptions = [];
  const base = new Date(todayStr + "T12:00:00");
  for (let i = 0; i < 14; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() - i);
    const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    dateOptions.push({ ds, label: i === 0 ? `Today (${formatShortDate(ds)})` : formatShortDate(ds) });
  }

  const app = document.getElementById("app");
  app.innerHTML = `
    <div class="archive-container">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:14px;margin-bottom:20px;">
        <div>
          <span class="slug">${esc(g.name)} Cinema · Daily Standings</span>
          <h1 class="marquee-text" style="font-size:clamp(38px,6vw,56px);margin:6px 0 0;">Leaderboard</h1>
        </div>
        <div class="pill-tabs" role="tablist">
          <button type="button" class="pill-tab ${activeTab === "daily" ? "active" : ""}" data-lbtab="daily">Daily</button>
          <button type="button" class="pill-tab ${activeTab === "hard" ? "active" : ""}" data-lbtab="hard">Hard Mode</button>
          <button type="button" class="pill-tab ${activeTab === "streaks" ? "active" : ""}" data-lbtab="streaks">🔥 Streaks</button>
        </div>
      </div>

      <div class="ticket ticket-punched" style="padding:20px;">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px;">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            ${activeTab !== "streaks" ? `
              <select class="sort-select" id="lb-date-sel" aria-label="Select puzzle date">
                ${dateOptions.map(o => `<option value="${o.ds}" ${o.ds === state.lbDate ? "selected" : ""}>${esc(o.label)}</option>`).join("")}
              </select>
            ` : `<span class="slug-ink">Top Active Daily Streaks · ${esc(g.name)}</span>`}
            <span id="lb-status-pill" class="mono" style="font-size:11px;color:var(--ticket-muted);">Loading standings…</span>
          </div>

          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <button type="button" class="schedule-link" id="lb-edit-name" style="font-size:12px;">
              Playing as <strong>${esc(profile.name)}</strong> (Edit)
            </button>
            ${activeTab !== "streaks" ? `
              <button type="button" class="schedule-play-pill" id="lb-play-this">Play This Puzzle</button>
            ` : ""}
          </div>
        </div>

        <div id="lb-table-area" style="min-height:180px;display:flex;align-items:center;justify-content:center;color:var(--ticket-muted);font-size:13px;">
          Loading leaderboard…
        </div>

        <hr class="perf" style="margin:18px 0 12px;" />
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;font-size:12px;color:var(--ticket-muted);">
          <span>Your current ${esc(g.name)} streak: <strong style="color:var(--ticket-ink);">🔥 ${stats.streak} ${stats.streak === 1 ? "day" : "days"}</strong> (Best: ${stats.bestStreak})</span>
          <span class="mono" style="font-size:11px;">Ranked by fewest links, then fastest time</span>
        </div>
      </div>
    </div>
  `;

  app.querySelectorAll("[data-lbtab]").forEach(btn => {
    btn.addEventListener("click", () => {
      state.lbTab = btn.dataset.lbtab;
      openLeaderboardView();
    });
  });
  document.getElementById("lb-date-sel")?.addEventListener("change", e => {
    state.lbDate = e.target.value;
    openLeaderboardView();
  });
  document.getElementById("lb-edit-name")?.addEventListener("click", () => openProfileModal(() => openLeaderboardView()));
  document.getElementById("lb-play-this")?.addEventListener("click", () => {
    openDailyEntry(state.lbDate, activeTab === "hard");
  });

  // Fetch standings
  const area = document.getElementById("lb-table-area");
  const statusEl = document.getElementById("lb-status-pill");

  if (activeTab === "streaks") {
    const res = await fetchTopStreaks(g.lang);
    if (state.view !== "leaderboard") return;
    if (statusEl) {
      statusEl.innerHTML = res.storageMode === "global"
        ? `<span class="live-dot" style="margin-right:4px;"></span>Global Persistent Board`
        : `Active Board`;
    }
    const entries = res.entries || [];
    if (!entries.length) {
      area.innerHTML = `<div class="text-center" style="padding:26px 8px;">No active streaks recorded yet. Solve today's ${esc(g.name)} puzzle to claim #1!</div>`;
      return;
    }
    area.style.display = "block";
    area.innerHTML = `
      <table class="standings-table">
        <thead>
          <tr><th>#</th><th>Player</th><th>Active Streak</th><th>Best Streak</th></tr>
        </thead>
        <tbody>
          ${entries.map((e, i) => {
            const isMe = e.playerId === profile.id;
            const rankCls = i === 0 ? "lb-rank-1" : i === 1 ? "lb-rank-2" : i === 2 ? "lb-rank-3" : "";
            return `
              <tr class="${isMe ? "selected-row" : ""}">
                <td><span class="lb-rank-badge ${rankCls}">${i + 1}</span></td>
                <td><strong>${esc(e.name)}</strong>${isMe ? ` <span class="mono" style="font-size:10px;opacity:0.7;">(You)</span>` : ""}</td>
                <td class="mono" style="font-weight:700;color:var(--ticket-accent);">🔥 ${e.streak} ${e.streak === 1 ? "day" : "days"}</td>
                <td class="mono">${e.bestStreak || e.streak} days</td>
              </tr>
            `;
          }).join("")}
        </tbody>
      </table>
    `;
    return;
  }

  const puzzle = getDailyPuzzle(g, state.lbDate, activeTab === "hard");
  const res = await fetchDailyLeaderboard({ lang: g.lang, date: state.lbDate, mode: activeTab });
  if (state.view !== "leaderboard") return;
  if (statusEl) {
    statusEl.innerHTML = res.storageMode === "global"
      ? `<span class="live-dot" style="margin-right:4px;"></span>Global Board · ${res.totalPlayers} ${res.totalPlayers === 1 ? "player" : "players"}`
      : `${res.totalPlayers} ${res.totalPlayers === 1 ? "player" : "players"}`;
  }
  const entries = res.entries || [];
  if (!entries.length) {
    area.innerHTML = `
      <div class="text-center" style="padding:28px 12px;">
        <div class="marquee-text" style="font-size:26px;color:var(--ticket-ink);margin-bottom:6px;">No scores posted yet for ${esc(formatShortDate(state.lbDate))}</div>
        <p style="margin:0 0 14px;font-size:13px;color:var(--ticket-muted);">Be the first to solve <strong>${esc(puzzle.title)}</strong> and take #1!</p>
        <button type="button" class="btn-marquee" style="padding:10px 22px;font-size:18px;" id="lb-empty-play">Play Now</button>
      </div>
    `;
    document.getElementById("lb-empty-play")?.addEventListener("click", () => openDailyEntry(state.lbDate, activeTab === "hard"));
    return;
  }

  area.style.display = "block";
  area.innerHTML = `
    <div style="margin-bottom:10px;font-size:12px;color:var(--ticket-muted);">
      Puzzle: <strong style="color:var(--ticket-ink);">${esc(puzzle.title)}</strong> · Optimal: <strong class="mono">${puzzle.optimalLinks} links</strong>
    </div>
    <table class="standings-table">
      <thead>
        <tr><th>#</th><th>Player</th><th>Links</th><th>Time</th><th>Streak</th></tr>
      </thead>
      <tbody>
        ${entries.map((e, i) => {
          const isMe = e.playerId === profile.id;
          const rankCls = i === 0 ? "lb-rank-1" : i === 1 ? "lb-rank-2" : i === 2 ? "lb-rank-3" : "";
          const isOpt = puzzle.optimalLinks && e.links <= puzzle.optimalLinks;
          return `
            <tr class="${isMe ? "selected-row" : ""}">
              <td><span class="lb-rank-badge ${rankCls}">${i + 1}</span></td>
              <td><strong>${esc(e.name)}</strong>${isMe ? ` <span class="mono" style="font-size:10px;opacity:0.7;">(You)</span>` : ""}</td>
              <td class="mono" style="font-weight:700;">${e.links}${isOpt ? ` <span style="color:var(--reel);font-size:11px;" title="Optimal route!">★</span>` : ""}</td>
              <td class="mono">${formatTime(e.timeMs)}</td>
              <td class="mono" style="font-size:12px;">${e.streak ? `🔥 ${e.streak}` : "—"}</td>
            </tr>
          `;
        }).join("")}
      </tbody>
    </table>
  `;
}

function openProfileModal(onSaved = null) {
  const profile = getOrCreatePlayerProfile();
  showModal(`
    <span class="slug-ink">Player Identity</span>
    <h2 class="marquee-text" style="font-size:34px;margin:4px 0 8px;">Your PadamLink Name</h2>
    <p style="font-size:13px;color:var(--ticket-muted);margin:0 0 14px;line-height:1.5;">
      Shown on the Daily Leaderboard and in Multiplayer lobbies. Leave a custom name or roll a random cinema handle!
    </p>
    <div style="display:flex;gap:8px;margin-bottom:14px;">
      <input type="text" id="profile-name-in" class="search-input" style="flex:1;min-width:0;" maxlength="22" value="${esc(profile.name)}" placeholder="Enter display name…" />
      <button type="button" class="btn-paper" style="padding:9px 12px;font-size:15px;flex-shrink:0;" id="profile-roll-btn" title="Generate random cinema username">🎲 Random</button>
    </div>
    <div style="display:flex;gap:8px;justify-content:flex-end;">
      <button type="button" class="btn-ticket" style="padding:10px 14px;font-size:16px;" id="profile-cancel">Cancel</button>
      <button type="button" class="btn-marquee" style="padding:10px 22px;font-size:17px;" id="profile-save">Save Name</button>
    </div>
  `);

  const inp = document.getElementById("profile-name-in");
  document.getElementById("profile-roll-btn")?.addEventListener("click", () => {
    const rolled = rerollRandomUsername();
    if (inp) inp.value = rolled;
  });
  document.getElementById("profile-cancel")?.addEventListener("click", closeModal);
  document.getElementById("profile-save")?.addEventListener("click", async () => {
    const saved = updatePlayerName(inp?.value || "");
    closeModal();
    renderHeader();
    showToast(`Playing as ${saved}`);
    // If the player already solved today's Daily or Hard puzzle, update their display name on today's board
    if (state.graph) {
      const today = getTodayDateStr();
      const syncTasks = [];
      for (const mode of ["daily", "hard"]) {
        const key = mode === "hard" ? `daily:${today}:hard` : `daily:${today}`;
        const rec = getPuzzleRecord(state.graph.lang, key);
        if (rec && rec.won) {
          syncTasks.push(submitDailyScore({
            lang: state.graph.lang,
            date: today,
            mode,
            links: rec.links,
            timeMs: rec.timeMs,
            optimal: rec.optimalLinks || 0
          }).catch(() => {}));
        }
      }
      if (syncTasks.length) await Promise.all(syncTasks);
    }
    if (onSaved) onSaved();
    else if (state.view === "home") goHome();
  });
}

function openStatsModal() {
  const g = state.graph;
  const st = getLanguageStats(g.lang);
  const profile = getOrCreatePlayerProfile();

  // Build last 14 days streak calendar
  const todayStr = getTodayDateStr();
  const base = new Date(todayStr + "T12:00:00");
  const wonSet = new Set(st.dailyWonDates || []);
  const cal14 = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(base);
    d.setDate(base.getDate() - i);
    const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    cal14.push({ ds, day: d.getDate(), won: wonSet.has(ds), isToday: i === 0 });
  }

  showModal(`
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding-right:34px;">
      <span class="slug-ink">${esc(g.name)} Cinema Statistics</span>
      <button type="button" class="schedule-link" id="stats-edit-name" style="font-size:11px;">${esc(profile.name)} (Edit)</button>
    </div>
    <h2 class="marquee-text" style="font-size:36px;margin:4px 0 8px;">Your Box Office Record</h2>

    <div class="receipt-stats-grid">
      <div class="receipt-stat-box"><small>Current Streak</small><strong style="color:var(--ticket-accent);">🔥 ${st.streak}</strong></div>
      <div class="receipt-stat-box"><small>Best Streak</small><strong>${st.bestStreak}</strong></div>
      <div class="receipt-stat-box"><small>Win Rate</small><strong>${st.winRate}%</strong></div>
      <div class="receipt-stat-box"><small>Played</small><strong>${st.played}</strong></div>
      <div class="receipt-stat-box"><small>Avg Links</small><strong>${st.avgLinks}</strong></div>
      <div class="receipt-stat-box"><small>Fastest</small><strong style="font-size:19px;">${st.fastestMs !== null ? formatTime(st.fastestMs) : "—"}</strong></div>
    </div>

    <div style="margin-top:14px;">
      <div style="display:flex;justify-content:space-between;align-items:baseline;">
        <span class="slug-ink">Last 14 Days · Daily Habit</span>
        <span class="mono" style="font-size:10px;color:var(--ticket-muted);">${st.playedToday ? "✓ Played today" : "Play today to extend streak!"}</span>
      </div>
      <div class="streak-strip-14">
        ${cal14.map(c => `<div class="streak-day-cell ${c.won ? "won" : ""} ${c.isToday ? "today" : ""}" title="${c.ds}${c.won ? " · Solved!" : ""}">${c.day}</div>`).join("")}
      </div>
    </div>

    <hr class="perf" />
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <span class="slug-ink">Recent Runs</span>
      <button type="button" class="schedule-link" id="stats-open-lb" style="font-size:12px;">Open Leaderboard →</button>
    </div>
    ${st.history.length ? `
      <div style="margin-top:8px;display:flex;flex-direction:column;gap:6px;max-height:190px;overflow-y:auto;">
        ${st.history.map(h => `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 10px;border-radius:7px;background:var(--ticket-paper-2);border:1px solid var(--ticket-rim);font-size:12px;">
            <div style="min-width:0;">
              <div style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(h.startTitle || h.title)} → ${esc(h.targetTitle || "")}</div>
              <div class="mono" style="font-size:10px;color:var(--ticket-muted);">${h.isHard ? "Hard Mode · " : ""}${formatTime(h.timeMs)}</div>
            </div>
            <span class="mono" style="font-weight:700;color:${h.won ? "var(--reel)" : "var(--lobby)"};flex-shrink:0;">
              ${h.won ? `${h.links} links` : "Gave up"}
            </span>
          </div>
        `).join("")}
      </div>
    ` : `<p style="font-size:13px;color:var(--ticket-muted);margin:10px 0 0;">No games played in ${esc(g.name)} yet. Try Today's Puzzle!</p>`}
  `);

  document.getElementById("stats-edit-name")?.addEventListener("click", () => openProfileModal(() => openStatsModal()));
  document.getElementById("stats-open-lb")?.addEventListener("click", () => { closeModal(); openLeaderboardView(); });
}

function openHowToPlayModal() {
  const g = state.graph;
  showModal(`
    <span class="slug-ink">How to Play PadamLink</span>
    <h2 class="marquee-text" style="font-size:36px;margin:4px 0 10px;">Connect the Movies</h2>
    <div style="font-size:13px;line-height:1.6;color:var(--ticket-muted);display:flex;flex-direction:column;gap:10px;">
      <p style="margin:0;">1. Click <strong>Reveal Target &amp; Start</strong> to flip open the target <strong>${esc(g.name)} film</strong> and get a 5-second countdown to plan your route.</p>
      <p style="margin:0;">2. From any film, click an <strong>actor, director, music composer, or writer</strong> (+1 link), then click any <strong>Tamil or Telugu</strong> film from their credits (+1 link).</p>
      <p style="margin:0;">3. <strong>Need a hint?</strong> Tap the red <strong>Target</strong> pill in the top banner anytime to see the target film's director, composer, and top cast.</p>
      <p style="margin:0;">4. <strong>Play with 2+ Friends:</strong> Open <strong>Multiplayer</strong>, create a lobby, share the 6-letter code or link, and watch everyone's live progress &amp; points across rounds!</p>
    </div>
    <div class="mt-4">
      <button type="button" class="btn-marquee w-full" style="padding:11px;font-size:19px;" id="howto-try-tut">Play Guided Tutorial</button>
    </div>
  `);
  document.getElementById("howto-try-tut")?.addEventListener("click", () => { closeModal(); startTutorial(); });
}

// ============================================================================
// Global Listeners & Boot
// ============================================================================
document.addEventListener("click", e => {
  if (state.dropdownOpen && !e.target.closest(".dropdown-wrap")) {
    state.dropdownOpen = false;
    document.getElementById("play-dropdown")?.classList.remove("open");
  }
});

document.addEventListener("keydown", e => {
  if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) {
    const searchEl = document.getElementById("film-search") || document.getElementById("credit-search");
    if (searchEl) {
      e.preventDefault();
      searchEl.focus();
      searchEl.select();
    }
    return;
  }
  if (e.key === "Escape") {
    closeModal();
    if (state.dropdownOpen) {
      state.dropdownOpen = false;
      document.getElementById("play-dropdown")?.classList.remove("open");
    }
    if (state.mobileOpen) {
      state.mobileOpen = false;
      renderMobileDrawer();
    }
  }
});

async function boot() {
  renderHeader();

  const hash = window.location.hash || "";

  // Direct Multiplayer Lobby invite link: #lobby?code=XXXXXX&lang=ta
  if (hash.startsWith("#lobby?")) {
    const params = new URLSearchParams(hash.slice("#lobby?".length));
    const code = (params.get("code") || "").trim().toUpperCase();
    const lang = params.get("lang") === "te" ? "te" : "ta";
    setSavedLang(lang);
    state.lang = lang;
    state.prefillLobbyCode = code;
    showLoadingScreen(`Joining ${lang === "ta" ? "Tamil" : "Telugu"} Multiplayer Lobby…`);
    state.graph = await loadGraph(lang);
    openLobbyView();
    return;
  }

  // Direct Friend Challenge link: #challenge?lang=ta&s=0&t=12
  if (hash.startsWith("#challenge?")) {
    const params = new URLSearchParams(hash.slice("#challenge?".length));
    const lang = params.get("lang");
    const s = Number(params.get("s"));
    const t = Number(params.get("t"));
    if ((lang === "ta" || lang === "te") && Number.isInteger(s) && Number.isInteger(t) && s !== t) {
      setSavedLang(lang);
      state.lang = lang;
      showLoadingScreen(`Loading ${lang === "ta" ? "Tamil" : "Telugu"} Friend Challenge…`);
      state.graph = await loadGraph(lang);
      if (state.graph.movies[s] && state.graph.movies[t]) {
        const sp = findShortestPath(state.graph, s, t, null);
        if (sp) {
          openPuzzleEntry({
            key: `challenge:${s}-${t}`,
            isChallenge: true,
            isFree: true,
            title: "Friend Challenge",
            startId: s,
            targetId: t,
            optimalLinks: sp.links,
            optimalPath: sp.path
          });
          return;
        }
      }
    }
  }

  const saved = getSavedLang();
  if (!saved) {
    openLanguageGate();
  } else {
    state.lang = saved;
    showLoadingScreen(`Loading ${saved === "ta" ? "Tamil" : "Telugu"} cinema catalog…`);
    state.graph = await loadGraph(saved);
    goHome();
  }
}

boot().catch(err => {
  console.error(err);
  document.getElementById("app").innerHTML = `
    <div style="max-width:520px;margin:80px auto;padding:24px;" class="ticket">
      <h2 class="marquee-text" style="font-size:34px;margin:0 0 8px;">Could not load movie catalog</h2>
      <p style="font-size:14px;color:var(--ticket-muted);line-height:1.5;">
        Make sure you are serving PadamLink over HTTP (e.g. deployed on Vercel or via <code>preview.ps1</code>).
      </p>
    </div>
  `;
});
