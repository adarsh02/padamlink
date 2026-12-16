// Synthesized Retro-Cinema Web Audio Sound Effects (Zero external audio files!)

const KEY_MUTE = "fls:muted";
let ctx = null;

export function isSoundMuted() {
  try { return localStorage.getItem(KEY_MUTE) === "1"; } catch { return false; }
}

export function toggleSoundMute() {
  const next = !isSoundMuted();
  try { localStorage.setItem(KEY_MUTE, next ? "1" : "0"); } catch {}
  if (!next) playLinkClick(true);
  return next;
}

function getCtx() {
  if (isSoundMuted()) return null;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) ctx = new AudioCtx();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq, duration, { type = "triangle", vol = 0.12, delay = 0, endFreq = null } = {}) {
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime + delay;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(vol, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(c.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

// Film-leader countdown blip (5, 4, 3, 2, 1)
export function playCountdownTick(sec = 3) {
  const freq = sec <= 1 ? 660 : 520;
  tone(freq, 0.11, { type: "sine", vol: 0.14 });
  tone(freq * 2, 0.06, { type: "triangle", vol: 0.05 });
}

// Bright "GO!" cinema chime
export function playGoChime() {
  tone(523.25, 0.14, { type: "triangle", vol: 0.14, delay: 0 });
  tone(659.25, 0.14, { type: "triangle", vol: 0.14, delay: 0.06 });
  tone(783.99, 0.22, { type: "triangle", vol: 0.16, delay: 0.12 });
  tone(1046.5, 0.32, { type: "sine", vol: 0.15, delay: 0.18 });
}

// Crisp tactile click when stepping to a Movie or Person
export function playLinkClick(isMovie = false) {
  if (isMovie) {
    tone(420, 0.075, { type: "triangle", vol: 0.09, endFreq: 540 });
  } else {
    tone(560, 0.065, { type: "sine", vol: 0.08, endFreq: 680 });
  }
}

// Joyous 4-note solve arpeggio when landing on Target Movie
export function playPuzzleSolved() {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((n, i) => {
    tone(n, 0.22 + (i === 3 ? 0.22 : 0), { type: "triangle", vol: 0.15, delay: i * 0.075 });
  });
}

// Grand victory fanfare for winning a Sprint Race or Multiplayer Round
export function playSprintVictory() {
  const seq = [
    { f: 523.25, d: 0.16, t: 0.00 },
    { f: 659.25, d: 0.16, t: 0.09 },
    { f: 783.99, d: 0.16, t: 0.18 },
    { f: 1046.5, d: 0.24, t: 0.27 },
    { f: 783.99, d: 0.14, t: 0.42 },
    { f: 1046.5, d: 0.48, t: 0.52 },
    { f: 1318.5, d: 0.48, t: 0.52 }
  ];
  seq.forEach(s => tone(s.f, s.d, { type: "triangle", vol: 0.14, delay: s.t }));
}

// Subtle marimba ping when a friend solves a puzzle in Sprint Race
export function playFriendScored() {
  tone(740, 0.12, { type: "sine", vol: 0.09, delay: 0 });
  tone(987.77, 0.16, { type: "sine", vol: 0.09, delay: 0.08 });
}

// Gentle blocked/error thud
export function playErrorBuzz() {
  tone(190, 0.14, { type: "sawtooth", vol: 0.07, endFreq: 140 });
}
