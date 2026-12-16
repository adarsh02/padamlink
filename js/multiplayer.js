// Live Peer-to-Peer Multiplayer Lobby Engine (PeerJS WebRTC DataChannels)
// Supports 2 to 10+ friends simultaneously on static Vercel with zero backend!

const PEER_PREFIX = "padamlink-room-";
const AVATAR_COLORS = ["#f2a33b", "#63a292", "#e2694a", "#93c5b4", "#f5b845", "#c886e5", "#72b8a1", "#ef9255"];
const KEY_PLAYER_NAME = "fls:playerName";

export function getSavedPlayerName() {
  try { return localStorage.getItem(KEY_PLAYER_NAME) || ""; } catch { return ""; }
}

export function setSavedPlayerName(name) {
  try { localStorage.setItem(KEY_PLAYER_NAME, name.trim().slice(0, 22)); } catch {}
}

function makeRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function makePlayerId() {
  return "p_" + Math.random().toString(36).slice(2, 10);
}

export class MultiplayerClient {
  constructor(callbacks) {
    this.cb = callbacks || {};
    this.peer = null;
    this.isHost = false;
    this.myId = makePlayerId();
    this.myName = "";
    this.roomCode = "";
    this.conns = new Map();     // host: peerId -> DataConnection
    this.hostConn = null;       // guest: DataConnection to host
    this.room = null;           // synchronized room state
    this.closingTimer = null;
  }

  _emitState() {
    if (this.cb.onState) this.cb.onState(this.room);
  }

  _emitError(msg) {
    if (this.cb.onError) this.cb.onError(msg);
  }

  _broadcastRoom() {
    if (!this.isHost || !this.room) return;
    const payload = { type: "room-state", room: this.room };
    for (const conn of this.conns.values()) {
      if (conn.open) {
        try { conn.send(payload); } catch {}
      }
    }
    this._emitState();
  }

  createLobby(playerName, lang) {
    return new Promise((resolve, reject) => {
      if (typeof window.Peer === "undefined") {
        const err = "Live multiplayer library is still loading. Please check your connection and try again.";
        this._emitError(err);
        return reject(new Error(err));
      }
      this.destroy();
      this.isHost = true;
      this.myId = makePlayerId();
      this.myName = (playerName || "Host").trim().slice(0, 22);
      setSavedPlayerName(this.myName);
      this.roomCode = makeRoomCode();

      const peerId = PEER_PREFIX + this.roomCode;
      const peer = new window.Peer(peerId, {
        debug: 0,
        config: {
          iceServers: [
            { urls: "stun:stun.l.google.com:19302" },
            { urls: "stun:stun1.l.google.com:19302" }
          ]
        }
      });
      this.peer = peer;

      let settled = false;
      peer.on("open", () => {
        if (settled) return;
        settled = true;
        this.room = {
          code: this.roomCode,
          lang,
          hostId: this.myId,
          phase: "waiting", // "waiting" | "countdown" | "playing" | "round-over"
          roundNum: 0,
          mode: "classic", // "classic" | "sprint"
          settings: {
            gameFormat: "classic", // "classic" | "sprint"
            sprintGoal: 5,         // 3 | 5 | 10
            puzzleMode: "mixed",   // "mixed" | "tricky" | "wildcard" | "daily"
            closingSec: 45
          },
          puzzle: null,
          sprintDeck: null,
          sprintGoal: 5,
          sprintWinnerId: null,
          countdownEndsAt: null,
          closingDeadline: null,
          players: [
            {
              id: this.myId,
              name: this.myName,
              color: AVATAR_COLORS[0],
              isHost: true,
              score: 0,
              lastRoundPts: 0,
              round: null
            }
          ]
        };
        this._emitState();
        resolve(this.room);
      });

      peer.on("connection", conn => {
        this._attachHostConnection(conn);
      });

      peer.on("error", err => {
        const msg = err?.type === "unavailable-id"
          ? "Room code collision — click Create Lobby again."
          : `Connection issue (${err?.type || "network"}). Check internet and retry.`;
        if (!settled) {
          settled = true;
          this._emitError(msg);
          reject(new Error(msg));
        } else {
          this._emitError(msg);
        }
      });
    });
  }

  _attachHostConnection(conn) {
    let guestPlayerId = null;

    conn.on("data", msg => {
      if (!msg || typeof msg !== "object" || !this.room) return;

      if (msg.type === "hello") {
        guestPlayerId = msg.playerId;
        this.conns.set(guestPlayerId, conn);
        const existing = this.room.players.find(p => p.id === guestPlayerId);
        if (!existing) {
          const color = AVATAR_COLORS[this.room.players.length % AVATAR_COLORS.length];
          this.room.players.push({
            id: guestPlayerId,
            name: (msg.name || "Friend").trim().slice(0, 22),
            color,
            isHost: false,
            score: 0,
            lastRoundPts: 0,
            round: this.room.phase === "playing" ? {
              status: "playing",
              links: 0,
              timeMs: 0,
              currentLabel: this.room.puzzle?.startTitle || "Start",
              currentType: "movie",
              distance: this.room.puzzle?.optimalLinks || 4,
              heatLevel: 1,
              heatBars: 1,
              heatLabel: "Just joined",
              chain: this.room.puzzle ? [{ type: "movie", id: this.room.puzzle.startId, label: this.room.puzzle.startTitle }] : []
            } : null
          });
        } else {
          existing.name = (msg.name || existing.name).trim().slice(0, 22);
        }
        if (this.cb.onToast) this.cb.onToast(`${msg.name || "A friend"} joined the lobby!`);
        this._broadcastRoom();
      } else if (msg.type === "progress" && guestPlayerId) {
        this._applyPlayerProgress(guestPlayerId, msg.progress);
      }
    });

    conn.on("close", () => {
      if (guestPlayerId && this.room) {
        this.conns.delete(guestPlayerId);
        const p = this.room.players.find(x => x.id === guestPlayerId);
        if (p && this.room.phase === "waiting") {
          this.room.players = this.room.players.filter(x => x.id !== guestPlayerId);
          if (this.cb.onToast) this.cb.onToast(`${p.name} left the lobby.`);
        } else if (p && p.round && p.round.status === "playing") {
          p.round.status = "gaveup";
          p.round.heatLabel = "Disconnected";
          this._checkRoundCompletion();
        }
        this._broadcastRoom();
      }
    });
  }

  joinLobby(roomCode, playerName) {
    return new Promise((resolve, reject) => {
      if (typeof window.Peer === "undefined") {
        const err = "Live multiplayer library is still loading. Please try again.";
        this._emitError(err);
        return reject(new Error(err));
      }
      const cleanCode = String(roomCode || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (cleanCode.length < 4) {
        const err = "Please enter a valid 6-character room code.";
        this._emitError(err);
        return reject(new Error(err));
      }

      this.destroy();
      this.isHost = false;
      this.myId = makePlayerId();
      this.myName = (playerName || "Player").trim().slice(0, 22);
      setSavedPlayerName(this.myName);
      this.roomCode = cleanCode;

      const peer = new window.Peer(undefined, {
        debug: 0,
        config: {
          iceServers: [
            { urls: "stun:stun.l.google.com:19302" },
            { urls: "stun:stun1.l.google.com:19302" }
          ]
        }
      });
      this.peer = peer;

      let settled = false;
      const failTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.destroy();
          const err = `Could not reach room ${cleanCode}. Make sure the host still has the lobby open.`;
          this._emitError(err);
          reject(new Error(err));
        }
      }, 12000);

      peer.on("open", () => {
        const conn = peer.connect(PEER_PREFIX + cleanCode, { reliable: true });
        this.hostConn = conn;

        conn.on("open", () => {
          conn.send({ type: "hello", playerId: this.myId, name: this.myName });
        });

        conn.on("data", msg => {
          if (!msg || typeof msg !== "object") return;
          if (msg.type === "room-state" && msg.room) {
            const prevPhase = this.room?.phase;
            const prevRound = this.room?.roundNum;
            const prevRoom = this.room;
            this.room = msg.room;
            if (!settled) {
              settled = true;
              clearTimeout(failTimer);
              resolve(this.room);
            }
            if (prevRoom && this.room.mode === "sprint" && this.room.phase === "playing" && this.cb.onFriendScored) {
              for (const pl of this.room.players) {
                if (pl.id === this.myId) continue;
                const oldPl = prevRoom.players.find(x => x.id === pl.id);
                const oldCnt = oldPl?.round?.solvedCount || 0;
                const newCnt = pl.round?.solvedCount || 0;
                if (newCnt > oldCnt) {
                  this.cb.onFriendScored(pl.name, newCnt, this.room.sprintGoal);
                }
              }
            }
            this._emitState();
            if (this.cb.onPhaseChange && (prevPhase !== this.room.phase || prevRound !== this.room.roundNum)) {
              this.cb.onPhaseChange(this.room, prevPhase);
            }
          }
        });

        conn.on("close", () => {
          if (this.cb.onHostClosed) this.cb.onHostClosed();
        });

        conn.on("error", () => {
          if (!settled) {
            settled = true;
            clearTimeout(failTimer);
            const err = `Could not connect to room ${cleanCode}.`;
            this._emitError(err);
            reject(new Error(err));
          }
        });
      });

      peer.on("error", err => {
        if (!settled) {
          settled = true;
          clearTimeout(failTimer);
          const msg = err?.type === "peer-unavailable"
            ? `Room ${cleanCode} was not found. Double-check the code!`
            : `Multiplayer error (${err?.type || "network"}).`;
          this._emitError(msg);
          reject(new Error(msg));
        }
      });
    });
  }

  // Host controls
  updateSettings(patch) {
    if (!this.isHost || !this.room) return;
    this.room.settings = { ...this.room.settings, ...patch };
    this._broadcastRoom();
  }

  updateLang(lang) {
    if (!this.isHost || !this.room || this.room.phase !== "waiting") return;
    this.room.lang = lang;
    this._broadcastRoom();
  }

  startRound(puzzlePayload) {
    if (!this.isHost || !this.room) return;
    this._clearClosingTimer();
    this.room.roundNum += 1;
    this.room.mode = "classic";
    this.room.phase = "countdown";
    this.room.puzzle = puzzlePayload;
    this.room.sprintDeck = null;
    this.room.sprintWinnerId = null;
    this.room.countdownEndsAt = Date.now() + 5000;
    this.room.closingDeadline = null;

    for (const p of this.room.players) {
      p.lastRoundPts = 0;
      p.round = {
        status: "playing",
        solvedCount: 0,
        links: 0,
        timeMs: 0,
        currentLabel: puzzlePayload.startTitle,
        currentType: "movie",
        distance: puzzlePayload.optimalLinks,
        heatLevel: 1,
        heatBars: 1,
        heatLabel: "Starting…",
        chain: [{ type: "movie", id: puzzlePayload.startId, label: puzzlePayload.startTitle }]
      };
    }

    this._broadcastRoom();
    if (this.cb.onPhaseChange) this.cb.onPhaseChange(this.room, "waiting");

    setTimeout(() => {
      if (this.isHost && this.room && this.room.phase === "countdown") {
        this.room.phase = "playing";
        this._broadcastRoom();
      }
    }, 5200);
  }

  startSprint(sprintDeck, sprintGoal = 5) {
    if (!this.isHost || !this.room || !sprintDeck?.length) return;
    this._clearClosingTimer();
    this.room.roundNum += 1;
    this.room.mode = "sprint";
    this.room.phase = "countdown";
    this.room.sprintGoal = sprintGoal;
    this.room.sprintDeck = sprintDeck;
    this.room.puzzle = sprintDeck[0];
    this.room.sprintWinnerId = null;
    this.room.countdownEndsAt = Date.now() + 5000;
    this.room.closingDeadline = null;

    const first = sprintDeck[0];
    for (const p of this.room.players) {
      p.lastRoundPts = 0;
      p.round = {
        status: "playing",
        solvedCount: 0,
        puzzleIndex: 0,
        totalLinks: 0,
        links: 0,
        timeMs: 0,
        currentLabel: first.startTitle,
        currentType: "movie",
        distance: first.optimalLinks,
        heatLevel: 1,
        heatBars: 1,
        heatLabel: `Puzzle 1/${sprintGoal}`,
        solvedLog: [],
        chain: [{ type: "movie", id: first.startId, label: first.startTitle }]
      };
    }

    this._broadcastRoom();
    if (this.cb.onPhaseChange) this.cb.onPhaseChange(this.room, "waiting");

    setTimeout(() => {
      if (this.isHost && this.room && this.room.phase === "countdown") {
        this.room.phase = "playing";
        this._broadcastRoom();
      }
    }, 5200);
  }

  returnToLobby() {
    if (!this.isHost || !this.room) return;
    this._clearClosingTimer();
    this.room.phase = "waiting";
    this.room.closingDeadline = null;
    this._broadcastRoom();
    if (this.cb.onPhaseChange) this.cb.onPhaseChange(this.room, "round-over");
  }

  // Called by BOTH host and guest whenever they move/finish/give up
  sendProgress(progress) {
    if (!this.room) return;
    if (this.isHost) {
      this._applyPlayerProgress(this.myId, progress);
    } else if (this.hostConn && this.hostConn.open) {
      this.hostConn.send({ type: "progress", progress });
    }
  }

  _applyPlayerProgress(playerId, progress) {
    if (!this.isHost || !this.room || this.room.phase === "round-over") return;
    const p = this.room.players.find(x => x.id === playerId);
    if (!p) return;

    const prevSolved = p.round?.solvedCount || 0;
    p.round = { ...p.round, ...progress };

    if (this.room.mode === "sprint") {
      const newSolved = p.round.solvedCount || 0;
      if (newSolved > prevSolved && playerId !== this.myId && this.cb.onFriendScored) {
        this.cb.onFriendScored(p.name, newSolved, this.room.sprintGoal);
      }
      if (newSolved >= this.room.sprintGoal && !this.room.sprintWinnerId) {
        this.room.sprintWinnerId = playerId;
        p.round.status = "won";
        p.round.heatLabel = `🏆 ${newSolved}/${this.room.sprintGoal} WINNER!`;
        this._finalizeSprint();
        return;
      }
      const anyPlaying = this.room.players.some(x => x.round && x.round.status === "playing");
      if (!anyPlaying) {
        this._finalizeSprint();
        return;
      }
      this._broadcastRoom();
      return;
    }

    if (progress.status === "won" && !this.room.closingDeadline && this.room.settings.closingSec > 0) {
      const stillPlaying = this.room.players.some(x => x.round && x.round.status === "playing");
      if (stillPlaying) {
        const sec = this.room.settings.closingSec;
        this.room.closingDeadline = Date.now() + sec * 1000;
        this._clearClosingTimer();
        this.closingTimer = setTimeout(() => {
          if (!this.isHost || !this.room || this.room.phase === "round-over") return;
          for (const pl of this.room.players) {
            if (pl.round && pl.round.status === "playing") {
              pl.round.status = "timeout";
              pl.round.heatLabel = "Time's up";
            }
          }
          this._finalizeRound();
        }, sec * 1000);
      }
    }

    this._checkRoundCompletion();
    this._broadcastRoom();
  }

  _finalizeSprint() {
    this._clearClosingTimer();
    this.room.phase = "round-over";
    this.room.closingDeadline = null;

    const ranked = [...this.room.players].sort((a, b) => {
      if (a.id === this.room.sprintWinnerId) return -1;
      if (b.id === this.room.sprintWinnerId) return 1;
      const scDiff = (b.round?.solvedCount || 0) - (a.round?.solvedCount || 0);
      if (scDiff !== 0) return scDiff;
      return (a.round?.totalLinks || 999) - (b.round?.totalLinks || 999);
    });

    ranked.forEach((p, idx) => {
      const solved = p.round?.solvedCount || 0;
      let pts = solved * 25;
      if (p.id === this.room.sprintWinnerId) pts = 250;
      else if (idx === 1 && solved > 0) pts += 60;
      else if (idx === 2 && solved > 0) pts += 30;
      p.lastRoundPts = pts;
      p.score = (p.score || 0) + pts;
    });

    this._broadcastRoom();
    if (this.cb.onPhaseChange) this.cb.onPhaseChange(this.room, "playing");
  }

  _checkRoundCompletion() {
    if (!this.isHost || !this.room || this.room.phase === "round-over") return;
    const allDone = this.room.players.every(p => p.round && p.round.status !== "playing");
    if (allDone) {
      this._finalizeRound();
    }
  }

  _finalizeRound() {
    this._clearClosingTimer();
    this.room.phase = "round-over";
    this.room.closingDeadline = null;

    const winners = this.room.players.filter(p => p.round && p.round.status === "won");
    const opt = this.room.puzzle?.optimalLinks || 4;

    // Sort by fewest links for efficiency rank bonus
    const byLinks = [...winners].sort((a, b) => a.round.links - b.round.links || a.round.timeMs - b.round.timeMs);
    // Sort by fastest time for speed rank bonus
    const byTime = [...winners].sort((a, b) => a.round.timeMs - b.round.timeMs);

    const linkBonusTable = [50, 30, 15];
    const timeBonusTable = [25, 15, 5];

    for (const p of this.room.players) {
      if (!p.round || p.round.status !== "won") {
        p.lastRoundPts = 0;
        continue;
      }
      let pts = 100; // Base completion points
      const linkRank = byLinks.findIndex(w => w.round.links === p.round.links);
      if (linkRank >= 0 && linkRank < linkBonusTable.length) pts += linkBonusTable[linkRank];
      const timeRank = byTime.findIndex(w => w.id === p.id);
      if (timeRank >= 0 && timeRank < timeBonusTable.length) pts += timeBonusTable[timeRank];
      if (p.round.links <= opt) pts += 25; // Optimal route bonus!
      p.lastRoundPts = pts;
      p.score = (p.score || 0) + pts;
    }

    this._broadcastRoom();
    if (this.cb.onPhaseChange) this.cb.onPhaseChange(this.room, "playing");
  }

  _clearClosingTimer() {
    if (this.closingTimer) {
      clearTimeout(this.closingTimer);
      this.closingTimer = null;
    }
  }

  destroy() {
    this._clearClosingTimer();
    for (const c of this.conns.values()) { try { c.close(); } catch {} }
    this.conns.clear();
    if (this.hostConn) { try { this.hostConn.close(); } catch {} this.hostConn = null; }
    if (this.peer) { try { this.peer.destroy(); } catch {} this.peer = null; }
    this.room = null;
    this.isHost = false;
  }
}
