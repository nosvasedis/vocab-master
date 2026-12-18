/* Practice — synthesized ambient soundtrack (Web Audio, zero audio files).
 * Harmonized in D Major / D Lydian to blend seamlessly with Vocab Master's "Paper & Tine" sound palette.
 * Three moods:
 *   • calm      — cozy lo-fi Rhodes/pad chords, soft woody bass, gentle marimba plucks & airy shaker (92 BPM)
 *   • arcade    — playful upbeat kalimba/marimba arpeggio, bouncy bass & crisp soft hats for game rounds (112 BPM)
 *   • celebrate — warm shimmering major chord swell with sparkling upper chimes for Results
 * Respects master volume, light-mode PCs, SFX mute, TTS speech ducking, and the Practice music toggle. */
import { audioOut, setMusicActive } from "../../arcade/audio.js";

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

let bus = null;          // { ctx, gain, filter, baseGain, light, noise }
let timer = null;
let currentMood = "";
let targetGain = 0.34;
let musicEnabled = true;
let duckLevel = 1;       // 1 normal, 0.25 under voice/sting
let urgent = false;
let step = 0;
let nextTime = 0;
let duckTimer = null;

function ensureBus() {
  const a = audioOut();
  if (!a) return null;
  if (!bus || bus.ctx !== a.ctx) {
    const gain = a.ctx.createGain();
    gain.gain.value = 0.0001;
    const filter = a.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 2600;
    filter.Q.value = 0.6;
    gain.connect(filter);
    filter.connect(a.out);
    bus = { ctx: a.ctx, gain, filter, light: a.quality === "light", noise: a.noise };
  } else {
    bus.light = a.quality === "light";
    bus.noise = a.noise;
  }
  return bus;
}

function applyGain(fade = 0.25) {
  if (!bus) return;
  try {
    const t = bus.ctx.currentTime;
    const to = musicEnabled ? Math.max(0.0001, targetGain * duckLevel) : 0.0001;
    bus.gain.gain.cancelScheduledValues(t);
    bus.gain.gain.setTargetAtTime(to, t, Math.max(0.03, fade / 3));
  } catch { /* context closed */ }
}

function tone(b, freq, t, { dur = 0.3, type = "sine", gain = 0.08, attack = 0.015 } = {}) {
  const o = b.ctx.createOscillator();
  const g = b.ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.02, dur));
  o.connect(g);
  g.connect(b.gain);
  o.start(t);
  o.stop(t + dur + 0.04);
}

/** Warm electric-piano / pad chord (gentle detuned sine + soft triangle body). */
function pad(b, midis, t, dur, gain = 0.038) {
  midis.forEach((m, i) => {
    const f = hz(m);
    tone(b, f, t, { dur, type: "sine", gain, attack: 0.22 + i * 0.04 });
    if (!b.light && i < 2) {
      tone(b, f * 1.003, t, { dur: dur * 0.96, type: "triangle", gain: gain * 0.28, attack: 0.3 });
    }
  });
}

/** Soft rosewood marimba / kalimba pluck. */
function pluck(b, midi, t, gain = 0.055, dur = 0.28) {
  const f = hz(midi);
  tone(b, f, t, { dur, type: "sine", gain, attack: 0.006 });
  if (!b.light) tone(b, f * 2, t, { dur: dur * 0.45, type: "triangle", gain: gain * 0.25, attack: 0.004 });
}

/** Gentle woody bass pulse. */
function bass(b, midi, t, dur = 0.32, gain = 0.14) {
  const f = hz(midi);
  tone(b, f, t, { dur, type: "sine", gain, attack: 0.012 });
  if (!b.light) tone(b, f * 2, t, { dur: dur * 0.4, type: "triangle", gain: gain * 0.12, attack: 0.008 });
}

/** Soft brushed shaker / hat. */
function shaker(b, t, gain = 0.022, dur = 0.045) {
  if (!b.noise || (b.light && gain < 0.02)) return;
  const src = b.ctx.createBufferSource();
  src.buffer = b.noise;
  const f = b.ctx.createBiquadFilter();
  f.type = "highpass";
  f.frequency.value = 5400;
  const g = b.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f);
  f.connect(g);
  g.connect(b.gain);
  src.start(t, Math.random() * Math.max(0.1, b.noise.duration - dur - 0.05), dur + 0.02);
}

/** Soft muffled kick for playful arcade groove. */
function kick(b, t, gain = 0.18) {
  const o = b.ctx.createOscillator();
  const g = b.ctx.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(125, t);
  o.frequency.exponentialRampToValueAtTime(44, t + 0.12);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  o.connect(g);
  g.connect(b.gain);
  o.start(t);
  o.stop(t + 0.2);
}

// D Major / D Lydian chord voicings (MIDI)
const CALM_CHORDS = [
  { root: 38, notes: [50, 54, 57, 61, 64] }, // Dmaj9
  { root: 35, notes: [47, 50, 54, 57, 61] }, // Bm9
  { root: 43, notes: [55, 59, 62, 66, 69] }, // Gmaj9
  { root: 45, notes: [57, 62, 64, 67, 71] }, // A13sus4
];
const CALM_MELODY = [
  [74, 0], [78, 6], [76, 10],
  [74, 2], [73, 8], [71, 12],
  [74, 0], [76, 4], [78, 8], [81, 12],
  [79, 2], [78, 6], [76, 10], [73, 14],
];

const ARCADE_CHORDS = [
  { root: 38, notes: [50, 54, 57, 62] }, // D
  { root: 45, notes: [57, 61, 64, 69] }, // A
  { root: 35, notes: [47, 50, 54, 59] }, // Bm
  { root: 43, notes: [55, 59, 62, 67] }, // G
];
const ARCADE_ARP = [0, 1, 2, 3, 2, 1, 0, 2, 1, 2, 3, 2, 1, 0, 2, 1];

const MOODS = {
  calm: {
    bpm: 92,
    gain: 0.36,
    cutoff: 2400,
    step(b, t, s, bar) {
      const ch = CALM_CHORDS[bar % 4];
      const beatDur = 60 / this.bpm;
      if (s === 0) {
        pad(b, ch.notes, t, beatDur * 3.85, 0.036);
        bass(b, ch.root, t, beatDur * 1.4, 0.14);
      }
      if (s === 8) bass(b, ch.root + 7, t, beatDur * 0.9, 0.085);
      // Gentle airy shaker groove
      if (s % 4 === 2) shaker(b, t, urgent ? 0.034 : 0.018, 0.045);
      if (urgent && s % 2 === 0) shaker(b, t, 0.022, 0.028);
      // Sparse kalimba melody sparkles (plays a couple notes per bar, never crowded)
      const hit = CALM_MELODY.find((x, idx) => Math.floor(idx / 3.5) === bar % 4 && x[1] === s);
      if (hit) pluck(b, hit[0], t, 0.048, 0.42);
      if (!b.light && (s === 6 || s === 14)) {
        const m = ch.notes[s === 6 ? 2 : 3] + 12;
        pluck(b, m, t, 0.026, 0.34);
      }
    },
  },
  arcade: {
    bpm: 112,
    gain: 0.38,
    cutoff: 4200,
    step(b, t, s, bar) {
      const ch = ARCADE_CHORDS[bar % 4];
      const beatDur = 60 / this.bpm;
      if (s === 0 || s === 8 || (urgent && s === 12)) kick(b, t, 0.16);
      if (s === 0 || s === 6 || s === 10) bass(b, ch.root + (s === 10 ? 7 : 0), t, beatDur * 0.45, 0.14);
      if (s === 0) pad(b, ch.notes.slice(0, 3), t, beatDur * 2.8, 0.022);
      if (s % 2 === 0) shaker(b, t, s % 4 === 2 ? 0.032 : 0.016, 0.038);
      if (s % 2 === 0 || !b.light) {
        const m = ch.notes[ARCADE_ARP[s] % ch.notes.length] + 12;
        pluck(b, m, t, s % 4 === 0 ? 0.058 : 0.036, 0.2);
      }
      if (bar % 2 === 1 && (s === 4 || s === 12)) pluck(b, ch.notes[2] + 24, t, 0.032, 0.24);
    },
  },
  celebrate: {
    bpm: 84,
    gain: 0.34,
    cutoff: 3800,
    step(b, t, s, bar) {
      const ch = CALM_CHORDS[bar % 4];
      const beatDur = 60 / this.bpm;
      if (s === 0) pad(b, ch.notes, t, beatDur * 3.9, 0.044);
      if ([0, 4, 8, 12].includes(s)) {
        const m = ch.notes[s / 4 % ch.notes.length] + 24;
        pluck(b, m, t, 0.042, 0.55);
      }
      if (!b.light && (s === 6 || s === 14)) pluck(b, ch.notes[1] + 24, t, 0.026, 0.48);
    },
  },
};

export function setPracticeMusicEnabled(on) {
  musicEnabled = !!on;
  if (!musicEnabled) {
    applyGain(0.2);
    stopPracticeMusic(0.25, true);
  } else if (currentMood) {
    startPracticeMusic(currentMood);
  }
}
export const isPracticeMusicEnabled = () => musicEnabled;

export function setPracticeUrgent(on) {
  urgent = !!on;
  if (!bus) return;
  try {
    const mood = MOODS[currentMood];
    const base = mood?.cutoff || 2600;
    bus.filter.frequency.setTargetAtTime(urgent ? Math.min(8000, base * 1.9) : base, bus.ctx.currentTime, 0.25);
  } catch { /* ignore */ }
}

/** Temporarily dip music underneath a big sound effect or voice utterance. */
export function duckPracticeMusic(ms = 650, level = 0.26) {
  duckLevel = level;
  applyGain(0.08);
  clearTimeout(duckTimer);
  duckTimer = setTimeout(() => { duckLevel = 1; applyGain(0.5); }, ms);
}

/** Start (or smoothly switch) the Practice ambient soundtrack mood. */
export function startPracticeMusic(moodName = "calm") {
  currentMood = MOODS[moodName] ? moodName : "calm";
  if (!musicEnabled) return;
  const b = ensureBus();
  if (!b) return;
  const mood = MOODS[currentMood];
  targetGain = mood.gain;
  setMusicActive(true);
  try {
    const now = b.ctx.currentTime;
    b.filter.frequency.cancelScheduledValues(now);
    b.filter.frequency.setTargetAtTime(urgent ? mood.cutoff * 1.8 : mood.cutoff, now, 0.35);
  } catch { /* ignore */ }
  applyGain(0.6);
  if (timer) return; // already running — mood switches cleanly on the next scheduled bar/step!
  step = 0;
  nextTime = b.ctx.currentTime + 0.08;
  timer = setInterval(() => {
    if (!musicEnabled || !currentMood) return;
    const active = MOODS[currentMood];
    const c = b.ctx;
    if (c.state === "suspended") c.resume().catch(() => {});
    const stepDur = 60 / active.bpm / 4;
    if (nextTime < c.currentTime - 0.2) nextTime = c.currentTime + 0.05;
    while (nextTime < c.currentTime + 0.22) {
      try { active.step(b, nextTime, step % 16, Math.floor(step / 16)); } catch { /* ignore */ }
      nextTime += stepDur;
      step++;
    }
  }, 45);
}

export function stopPracticeMusic(fade = 0.4, keepMood = false) {
  clearInterval(timer);
  clearTimeout(duckTimer);
  timer = null;
  duckLevel = 1;
  urgent = false;
  if (!keepMood) currentMood = "";
  setMusicActive(false);
  if (!bus) return;
  try {
    const t = bus.ctx.currentTime;
    bus.gain.gain.cancelScheduledValues(t);
    bus.gain.gain.setTargetAtTime(0.0001, t, Math.max(0.04, fade / 3));
  } catch { /* ignore */ }
}
