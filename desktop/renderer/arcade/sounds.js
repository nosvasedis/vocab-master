/* Vocab Master — the sound palette. Every sound is a small synth recipe (no audio files).
   The engine (audio.js) renders each recipe once into an AudioBuffer, so playing a sound later
   costs one buffer source, even on a weak classroom PC. Recipes also run live as a fallback.

   Interface palette ("Paper & Tine"): wooden and paper touches with kalimba tines in D Lydian,
   short (≤ 200 ms for every click) and quiet. Games and lessons: soft mallets and glass bells in
   C major / pentatonic, airy noise for motion, warm low knocks instead of harsh buzzes. */

export const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
// Note names → MIDI, e.g. N.C5 = 72.
export const N = {};
["C", "Cs", "D", "Ds", "E", "F", "Fs", "G", "Gs", "A", "As", "B"].forEach((name, i) => {
  for (let o = 2; o <= 8; o++) N[`${name}${o}`] = 12 * (o + 1) + i;
});

const noiseCache = new WeakMap();
/** Two seconds of white noise per context, shared by every noise voice. */
export function noiseBuffer(c) {
  let buf = noiseCache.get(c);
  if (!buf) {
    const len = Math.floor(c.sampleRate * 2);
    buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    let seed = 1234567;
    for (let i = 0; i < len; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; d[i] = seed / 0x3fffffff - 1; }
    noiseCache.set(c, buf);
  }
  return buf;
}

/** Voice kit bound to a context, an output node and a start time. All times are seconds from t0. */
export function kit(c, out, t0) {
  const env = (g, t, { attack = 0.004, dur = 0.2, gain = 0.2, hold = 0 }) => {
    // Silent until the note starts: a gain left at its default of 1 lets one sample through
    // when a source starts between two samples, which is heard as a click.
    g.gain.value = 0.0001;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    if (hold) g.gain.setValueAtTime(gain, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + hold + 0.01, dur));
  };
  const filter = (type, f, q = 0.7) => {
    const n = c.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    return n;
  };
  return {
    /** A plain oscillator note. slide = end frequency (exponential glide). lp = low-pass cutoff. */
    tone({ f, at = 0, dur = 0.15, type = "sine", gain = 0.15, attack = 0.004, hold = 0, slide = 0, lp = 0, detune = 0 }) {
      const t = t0 + at;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f, t);
      if (detune) o.detune.value = detune;
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
      env(g, t, { attack, dur, gain, hold });
      let head = o;
      if (lp) { const fl = filter("lowpass", lp); o.connect(fl); head = fl; }
      head.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + dur + 0.03);
    },
    /** A glassy FM bell: the modulator's index decays faster than the note, so it starts bright and mellows. */
    bell({ f, at = 0, dur = 0.6, gain = 0.12, ratio = 3.01, index = 1.6, attack = 0.002 }) {
      const t = t0 + at;
      const car = c.createOscillator();
      const mod = c.createOscillator();
      const mg = c.createGain();
      const g = c.createGain();
      car.frequency.value = f;
      mod.frequency.value = f * ratio;
      mg.gain.setValueAtTime(f * index, t);
      mg.gain.exponentialRampToValueAtTime(Math.max(1, f * 0.05), t + dur * 0.6);
      mod.connect(mg);
      mg.connect(car.frequency);
      env(g, t, { attack, dur, gain });
      car.connect(g);
      g.connect(out);
      car.start(t); mod.start(t);
      car.stop(t + dur + 0.03); mod.stop(t + dur + 0.03);
    },
    /** A soft mallet (marimba-ish): sine plus a quick 4th-harmonic tick. */
    mallet({ f, at = 0, dur = 0.35, gain = 0.14 }) {
      this.tone({ f, at, dur, type: "sine", gain, attack: 0.002 });
      this.tone({ f: f * 4, at, dur: 0.05, type: "sine", gain: gain * 0.35, attack: 0.001 });
      this.tone({ f: f * 2, at, dur: dur * 0.5, type: "triangle", gain: gain * 0.25, attack: 0.002 });
    },
    /** Filtered noise. sweep = end cutoff for a whoosh. */
    noise({ at = 0, dur = 0.1, gain = 0.05, type = "bandpass", f = 2000, q = 0.8, sweep = 0, attack = 0.003, hold = 0 }) {
      const t = t0 + at;
      const src = c.createBufferSource();
      const buf = noiseBuffer(c);
      src.buffer = buf;
      const fl = filter(type, f, q);
      // Anchor the sweep at the sound's own start (a ramp without an anchor starts at time 0 and can click).
      if (sweep) { fl.frequency.setValueAtTime(f, t); fl.frequency.exponentialRampToValueAtTime(Math.max(40, sweep), t + dur); }
      const g = c.createGain();
      env(g, t, { attack, dur, gain, hold });
      src.connect(fl);
      fl.connect(g);
      g.connect(out);
      const offset = (Math.abs(Math.sin(t * 977 + f)) * (buf.duration - dur - 0.1)) || 0;
      src.start(t, Math.max(0, offset), dur + 0.05);
    },
    /** A warm knock: a sine whose pitch drops fast (a soft kick / wood thump). */
    thump({ f = 160, to = 60, at = 0, dur = 0.16, gain = 0.2 }) {
      this.tone({ f, slide: to, at, dur, type: "sine", gain, attack: 0.002 });
    },
    /** A kalimba tine: a pure note, a short inharmonic "clang" from the metal (bright 0–1) and a faint octave. */
    tine({ f, at = 0, dur = 0.25, gain = 0.05, bright = 1 }) {
      this.tone({ f, at, dur, type: "sine", gain, attack: 0.0015 });
      this.tone({ f: f * 2.005, at, dur: dur * 0.4, type: "sine", gain: gain * 0.14, attack: 0.002 });
      // The clang sits near 6× the note; skipped when it would be above what light quality can carry.
      if (bright > 0 && f * 5.93 < 9500) this.tone({ f: f * 5.93, at, dur: Math.min(0.035, dur), type: "sine", gain: gain * 0.28 * bright, attack: 0.0008 });
    },
    /** A wooden / paper knock: a very short burst of noise through a narrow band (a pencil tip, a desk). */
    wood({ f = 1800, at = 0, dur = 0.025, gain = 0.08, q = 6 }) {
      this.noise({ at, dur, gain, type: "bandpass", f, q, attack: 0.0008 });
    },
    /** A warm rosewood marimba bar: sine body, wooden 4th overtone, and a soft felt transient. */
    marimba({ f, at = 0, dur = 0.36, gain = 0.14 }) {
      this.tone({ f, at, dur, type: "sine", gain, attack: 0.0018 });
      this.tone({ f: f * 3.98, at, dur: Math.min(0.055, dur * 0.4), type: "sine", gain: gain * 0.26, attack: 0.001 });
      this.tone({ f: f * 2, at, dur: dur * 0.45, type: "triangle", gain: gain * 0.16, attack: 0.002 });
    },
    /** A studio brass horn: detuned warm sawtooth through a bright-to-warm low-pass filter. */
    brass({ f, at = 0, dur = 0.3, gain = 0.05, lp = 2400 }) {
      this.tone({ f, at, dur, type: "sawtooth", gain, lp, attack: 0.014, detune: -4 });
      this.tone({ f, at, dur, type: "triangle", gain: gain * 0.85, lp: lp * 0.85, attack: 0.012, detune: 5 });
    },
    /** Paper fluttering: a few grains of noise whose band moves from f to `to` (a page turn, a riffle). */
    flutter({ at = 0, dur = 0.14, gain = 0.04, f = 1500, to = 4500, grains = 4 }) {
      const step = dur / grains;
      for (let i = 0; i < grains; i++) {
        const p = grains > 1 ? i / (grains - 1) : 0;
        const fc = f * (to / f) ** p;
        // Louder in the middle of the turn, like the page passing the ear.
        const g = gain * (0.55 + 0.45 * Math.sin(Math.PI * (i + 0.5) / grains));
        this.noise({ at: at + i * step, dur: Math.max(0.02, step * 0.9), gain: g, type: "bandpass", f: fc, sweep: fc * 1.35, q: 1.3, attack: 0.004 });
      }
    },
  };
}

const arp = (k, notes, { step = 0.07, dur = 0.5, gain = 0.1, at = 0, bell = true } = {}) =>
  notes.forEach((m, i) => (bell ? k.bell({ f: hz(m), at: at + i * step, dur, gain }) : k.mallet({ f: hz(m), at: at + i * step, dur, gain })));

/**
 * name → { bus: "ui" | "sfx", dur (s), wet (reverb 0–1), gap (min ms between plays), vary (± cents), play(kit) }
 */
export const SOUNDS = {
  /* ── Interface: "Paper & Tine" ─────────────────────────────────
     Vocab Master's own voice: the desk of a teacher who makes worksheets. Every press is a small
     wooden or paper touch (a pencil tip, a page, a stamp) and, where it means something, a soft
     kalimba tine tuned to the app's key, D Lydian. The signature is D – A – F♯ (root, fifth, third
     above); the raised fourth, G♯, is kept for Lingo (the AI), so its sounds have their own colour. */
  tapUi: { bus: "ui", dur: 0.07, wet: 0.04, gap: 35, vary: 70, play(k) {
    // A pencil tip on a hardback cover.
    k.wood({ f: 2300, dur: 0.022, gain: 0.18, q: 6 });
    k.tine({ f: hz(N.D7), at: 0.003, dur: 0.05, gain: 0.02, bright: 0 });
  } },
  press: { bus: "ui", dur: 0.16, wet: 0.1, gap: 40, vary: 25, play(k) {
    // A rubber stamp pressed onto paper: a felt-soft body, a paper tick, and the fifth ringing.
    k.thump({ f: 260, to: 150, dur: 0.06, gain: 0.07 });
    k.wood({ f: 1500, dur: 0.02, gain: 0.08, q: 5 });
    k.tine({ f: hz(N.A5), at: 0.008, dur: 0.14, gain: 0.05 });
  } },
  select: { bus: "ui", dur: 0.13, wet: 0.08, gap: 40, vary: 20, play(k) {
    // Ticking a box on a worksheet: a short pencil stroke and the third.
    k.noise({ dur: 0.03, gain: 0.035, type: "bandpass", f: 4200, sweep: 6500, q: 1.4, attack: 0.004 });
    k.tine({ f: hz(N.Fs6), at: 0.012, dur: 0.11, gain: 0.03 });
  } },
  toggleOn: { bus: "ui", dur: 0.18, wet: 0.08, gap: 50, play(k) {
    // A latch clicks shut, then root → fifth.
    k.wood({ f: 2000, dur: 0.018, gain: 0.11, q: 7 });
    k.tine({ f: hz(N.D6), at: 0.01, dur: 0.07, gain: 0.045 });
    k.tine({ f: hz(N.A6), at: 0.06, dur: 0.11, gain: 0.05 });
  } },
  toggleOff: { bus: "ui", dur: 0.18, wet: 0.06, gap: 50, play(k) {
    // The same latch opening: fifth → root, darker.
    k.wood({ f: 1500, dur: 0.018, gain: 0.1, q: 7 });
    k.tine({ f: hz(N.A5), at: 0.01, dur: 0.07, gain: 0.04, bright: 0.5 });
    k.tine({ f: hz(N.D5), at: 0.06, dur: 0.11, gain: 0.045, bright: 0.5 });
  } },
  nav: { bus: "ui", dur: 0.24, wet: 0.14, gap: 80, vary: 20, play(k) {
    // A page turned forward: the paper lifts (rising flutter) and lands, a fifth sounds as it settles.
    k.flutter({ dur: 0.14, gain: 0.06, f: 1400, to: 4800 });
    k.wood({ f: 900, at: 0.13, dur: 0.03, gain: 0.04, q: 3 });
    k.tine({ f: hz(N.A6), at: 0.12, dur: 0.11, gain: 0.026, bright: 0.4 });
  } },
  navBack: { bus: "ui", dur: 0.24, wet: 0.14, gap: 80, vary: 20, play(k) {
    // A page turned back: falling flutter, the root.
    k.flutter({ dur: 0.14, gain: 0.06, f: 4800, to: 1400 });
    k.wood({ f: 800, at: 0.13, dur: 0.03, gain: 0.04, q: 3 });
    k.tine({ f: hz(N.D6), at: 0.12, dur: 0.11, gain: 0.026, bright: 0.4 });
  } },
  open: { bus: "ui", dur: 0.32, wet: 0.22, gap: 120, play(k) {
    // A notebook opening: the cover's soft knock, the pages breathe out, root and fifth.
    k.thump({ f: 190, to: 110, dur: 0.08, gain: 0.06 });
    k.noise({ at: 0.01, dur: 0.16, gain: 0.022, type: "lowpass", f: 700, sweep: 3600, attack: 0.04 });
    k.tine({ f: hz(N.D6), at: 0.05, dur: 0.2, gain: 0.03 });
    k.tine({ f: hz(N.A6), at: 0.1, dur: 0.22, gain: 0.026 });
  } },
  close: { bus: "ui", dur: 0.22, wet: 0.12, gap: 100, play(k) {
    // The notebook closing: pages breathe in, the cover settles, the low root.
    k.noise({ dur: 0.1, gain: 0.02, type: "lowpass", f: 3200, sweep: 600, attack: 0.02 });
    k.thump({ f: 170, to: 95, at: 0.07, dur: 0.09, gain: 0.035 });
    k.wood({ f: 700, at: 0.07, dur: 0.03, gain: 0.05, q: 3 });
    k.tine({ f: hz(N.D5), at: 0.075, dur: 0.13, gain: 0.025, bright: 0.3 });
  } },
  notify: { bus: "ui", dur: 0.45, wet: 0.25, gap: 200, play(k) {
    // A note slipped onto the desk: fifth → third, like a gentle "psst".
    k.wood({ f: 2600, dur: 0.015, gain: 0.04, q: 6 });
    k.tine({ f: hz(N.A5), dur: 0.3, gain: 0.045 });
    k.tine({ f: hz(N.Fs6), at: 0.1, dur: 0.33, gain: 0.04 });
  } },
  success: { bus: "ui", dur: 0.62, wet: 0.28, gap: 200, play(k) {
    // The signature, played through: D – A – F♯ – D.
    [N.D6, N.A6, N.Fs6, N.D7].forEach((m, i) => k.tine({ f: hz(m), at: i * 0.055, dur: i === 3 ? 0.45 : 0.25, gain: 0.04 }));
    k.tone({ f: hz(N.D4), dur: 0.4, gain: 0.025, attack: 0.01 });
  } },
  warn: { bus: "ui", dur: 0.36, wet: 0.15, gap: 200, play(k) {
    // "Look here": two quick taps and the third falling to the root, not an alarm.
    k.wood({ f: 1700, dur: 0.02, gain: 0.07, q: 6 });
    k.wood({ f: 1700, at: 0.07, dur: 0.02, gain: 0.06, q: 6 });
    k.tine({ f: hz(N.Fs5), at: 0.02, dur: 0.14, gain: 0.05, bright: 0.6 });
    k.tine({ f: hz(N.D5), at: 0.13, dur: 0.22, gain: 0.05, bright: 0.6 });
  } },
  error: { bus: "ui", dur: 0.42, wet: 0.12, gap: 250, play(k) {
    // A closed book set down firmly, and a low minor step: clear, never harsh.
    k.thump({ f: 210, to: 90, dur: 0.16, gain: 0.11 });
    k.wood({ f: 600, dur: 0.035, gain: 0.07, q: 3 });
    k.tine({ f: hz(N.F5), at: 0.03, dur: 0.15, gain: 0.04, bright: 0.4 });
    k.tine({ f: hz(N.Cs5), at: 0.15, dur: 0.26, gain: 0.045, bright: 0.3 });
  } },
  add: { bus: "ui", dur: 0.2, wet: 0.1, gap: 50, vary: 40, play(k) {
    // A word written in: a quick rising pencil stroke, then the fifth.
    k.noise({ dur: 0.06, gain: 0.03, type: "bandpass", f: 2400, sweep: 6000, q: 1.6, attack: 0.01 });
    k.tine({ f: hz(N.A6), at: 0.05, dur: 0.14, gain: 0.03 });
  } },
  remove: { bus: "ui", dur: 0.22, wet: 0.05, gap: 60, vary: 40, play(k) {
    // An eraser: two short rubs, falling, and a soft low tine.
    k.noise({ dur: 0.06, gain: 0.12, type: "bandpass", f: 1300, sweep: 700, q: 2.2, attack: 0.01 });
    k.noise({ at: 0.07, dur: 0.06, gain: 0.1, type: "bandpass", f: 1100, sweep: 550, q: 2.2, attack: 0.01 });
    k.tine({ f: hz(N.D5), at: 0.1, dur: 0.11, gain: 0.04, bright: 0.2 });
  } },
  pickup: { bus: "ui", dur: 0.1, wet: 0.04, gap: 60, play(k) {
    // A card lifted off the desk.
    k.noise({ dur: 0.05, gain: 0.04, type: "bandpass", f: 1800, sweep: 4200, q: 1, attack: 0.008 });
    k.tine({ f: hz(N.Fs6), at: 0.02, dur: 0.07, gain: 0.03, bright: 0.3 });
  } },
  drop: { bus: "ui", dur: 0.14, wet: 0.06, gap: 60, play(k) {
    // The card laid down in its new place.
    k.thump({ f: 300, to: 150, dur: 0.06, gain: 0.07 });
    k.wood({ f: 1200, dur: 0.025, gain: 0.07, q: 4 });
    k.tine({ f: hz(N.D6), at: 0.01, dur: 0.1, gain: 0.025, bright: 0.4 });
  } },
  themeLight: { bus: "ui", dur: 0.5, wet: 0.28, gap: 150, play(k) {
    // Curtains open: the chord climbs, bright tines.
    [N.D6, N.Fs6, N.A6, N.D7].forEach((m, i) => k.tine({ f: hz(m), at: i * 0.045, dur: 0.3, gain: 0.032 }));
  } },
  themeDark: { bus: "ui", dur: 0.5, wet: 0.28, gap: 150, play(k) {
    // Lamp lit at night: the chord steps down, warm and muted.
    [N.A5, N.Fs5, N.D5, N.A4].forEach((m, i) => k.tine({ f: hz(m), at: i * 0.05, dur: 0.32, gain: 0.04, bright: 0.25 }));
  } },
  aiStart: { bus: "ui", dur: 0.6, wet: 0.35, gap: 400, play(k) {
    // Lingo starts thinking: a quick Lydian run with the G♯ in it, over a breath of air.
    [N.D6, N.E6, N.Fs6, N.Gs6, N.A6, N.Cs7].forEach((m, i) => k.tine({ f: hz(m), at: i * 0.035, dur: 0.2, gain: 0.022, bright: 0.7 }));
    k.noise({ dur: 0.32, gain: 0.012, type: "highpass", f: 6000, attack: 0.08 });
  } },
  aiDone: { bus: "ui", dur: 1.1, wet: 0.4, gap: 400, play(k) {
    // Lingo has finished: the signature, opened up by the G♯, landing on a high D over a low one.
    [N.D6, N.A6, N.Fs6, N.Gs6, N.D7].forEach((m, i) => k.tine({ f: hz(m), at: i * 0.075, dur: i === 4 ? 0.75 : 0.45, gain: 0.04 }));
    k.bell({ f: hz(N.A7), at: 0.33, dur: 0.6, gain: 0.012, index: 0.6 });
    k.tone({ f: hz(N.D4), dur: 0.7, gain: 0.035, attack: 0.02 });
    k.noise({ at: 0.3, dur: 0.4, gain: 0.009, type: "highpass", f: 7000, attack: 0.1 });
  } },
  launch: { bus: "ui", dur: 0.9, wet: 0.32, gap: 300, play(k) {
    // A whole book riffled open for the class: page flutter, then the chord rising to the high third.
    k.flutter({ dur: 0.3, gain: 0.04, f: 900, to: 5200, grains: 7 });
    [N.D5, N.A5, N.D6, N.Fs6, N.A6].forEach((m, i) => k.tine({ f: hz(m), at: 0.14 + i * 0.05, dur: 0.42, gain: 0.045 }));
    k.bell({ f: hz(N.Fs7), at: 0.4, dur: 0.48, gain: 0.025, index: 0.8 });
  } },
  print: { bus: "ui", dur: 0.42, wet: 0.05, gap: 300, play(k) {
    // Sheets fed through, one after another, and the root when the stack is done.
    for (let i = 0; i < 4; i++) k.noise({ at: i * 0.07, dur: 0.05, gain: 0.028, type: "bandpass", f: 1600 + i * 250, sweep: 3200 + i * 250, q: 1.8 });
    k.wood({ f: 1100, at: 0.29, dur: 0.025, gain: 0.05, q: 4 });
    k.tine({ f: hz(N.D6), at: 0.3, dur: 0.11, gain: 0.035 });
  } },

  /* ── Games & lessons (D Lydian / D Major studio palette) ─────────
     Harmonized with the "Paper & Tine" interface voice (D – A – F♯, with G♯ sparkle):
     rosewood marimba, kalimba tines, glassy bells, warm wood knocks and studio brass. */
  tap: { bus: "sfx", dur: 0.1, wet: 0.08, gap: 35, vary: 50, play(k) {
    // The interface press, a size up for the projector: wood and the fifth.
    k.wood({ f: 1900, dur: 0.02, gain: 0.1, q: 5 });
    k.tine({ f: hz(N.A6), at: 0.004, dur: 0.08, gain: 0.06 });
  } },
  hover: { bus: "sfx", dur: 0.06, wet: 0.1, gap: 70, vary: 80, play(k) {
    k.tine({ f: hz(N.Fs7), dur: 0.05, gain: 0.012, bright: 0 });
  } },
  flip: { bus: "sfx", dur: 0.14, wet: 0.08, gap: 50, vary: 60, play(k) {
    // A flashcard turned over: one quick paper flick.
    k.flutter({ dur: 0.08, gain: 0.18, f: 2200, to: 5200, grains: 3 });
    k.wood({ f: 1300, at: 0.07, dur: 0.025, gain: 0.12, q: 4 });
  } },
  pop: { bus: "sfx", dur: 0.12, wet: 0.12, gap: 45, vary: 70, play(k) {
    k.tone({ f: hz(N.D6), slide: hz(N.A6), dur: 0.065, type: "sine", gain: 0.095 });
    k.wood({ f: 3400, dur: 0.014, gain: 0.045, q: 5 });
  } },
  wordPop: { bus: "sfx", dur: 0.22, wet: 0.26, gap: 140, vary: 90, play(k) {
    k.tone({ f: hz(N.Fs6), slide: hz(N.D7), dur: 0.055, type: "sine", gain: 0.036 });
    k.tine({ f: hz(N.A6), at: 0.025, dur: 0.16, gain: 0.022, bright: 0.8 });
  } },
  correct: { bus: "sfx", dur: 0.92, wet: 0.32, gap: 120, play(k) {
    // Joyful D major / Lydian marimba lift + crystalline D7 chime.
    [N.D6, N.Fs6, N.A6].forEach((m, i) => k.marimba({ f: hz(m), at: i * 0.065, dur: 0.36, gain: 0.11 }));
    k.bell({ f: hz(N.D7), at: 0.2, dur: 0.65, gain: 0.08, ratio: 3.01, index: 1.3 });
    k.tine({ f: hz(N.Fs7), at: 0.24, dur: 0.45, gain: 0.025, bright: 0.6 });
    k.noise({ at: 0.2, dur: 0.26, gain: 0.011, type: "highpass", f: 7200, attack: 0.04 });
  } },
  wrong: { bus: "sfx", dur: 0.48, wet: 0.12, gap: 150, play(k) {
    // Gentle wooden double-knock + soft minor step (clear, never harsh for children).
    k.wood({ f: 950, dur: 0.028, gain: 0.09, q: 4 });
    k.tone({ f: hz(N.F4), slide: hz(N.E4), dur: 0.15, type: "triangle", gain: 0.095, lp: 1500 });
    k.tone({ f: hz(N.C4), slide: hz(N.B3), at: 0.13, dur: 0.3, type: "triangle", gain: 0.095, lp: 1150 });
    k.thump({ f: 145, to: 68, at: 0.13, dur: 0.16, gain: 0.085 });
  } },
  match: { bus: "sfx", dur: 0.72, wet: 0.32, gap: 120, play(k) {
    k.bell({ f: hz(N.A5), dur: 0.38, gain: 0.095, index: 1.3 });
    k.bell({ f: hz(N.E6), at: 0.075, dur: 0.45, gain: 0.09, index: 1.3 });
    k.tine({ f: hz(N.D7), at: 0.15, dur: 0.5, gain: 0.045 });
    k.noise({ at: 0.1, dur: 0.22, gain: 0.01, type: "highpass", f: 8000, attack: 0.03 });
  } },
  tick: { bus: "sfx", dur: 0.06, wet: 0.05, gap: 50, play(k) {
    k.wood({ f: 2200, dur: 0.018, gain: 0.07, q: 6 });
    k.tone({ f: hz(N.A5), dur: 0.03, type: "sine", gain: 0.045 });
  } },
  urgent: { bus: "sfx", dur: 0.11, wet: 0.06, gap: 50, play(k) {
    k.wood({ f: 2900, dur: 0.022, gain: 0.09, q: 5 });
    k.tone({ f: hz(N.D6), dur: 0.055, type: "triangle", gain: 0.075 });
    k.tine({ f: hz(N.A6), at: 0.015, dur: 0.07, gain: 0.035, bright: 0.7 });
  } },
  whoosh: { bus: "sfx", dur: 0.32, wet: 0.2, gap: 90, vary: 40, play(k) {
    k.noise({ dur: 0.27, gain: 0.12, f: 480, sweep: 3200, q: 0.85, attack: 0.07 });
    k.tine({ f: hz(N.A6), at: 0.1, dur: 0.18, gain: 0.022, bright: 0.4 });
  } },
  back: { bus: "sfx", dur: 0.28, wet: 0.18, gap: 90, vary: 40, play(k) {
    k.noise({ dur: 0.24, gain: 0.1, f: 3000, sweep: 480, q: 0.85, attack: 0.05 });
    k.tine({ f: hz(N.D6), at: 0.08, dur: 0.16, gain: 0.02, bright: 0.3 });
  } },
  buzzer: { bus: "sfx", dur: 0.68, wet: 0.1, gap: 300, play(k) {
    // Firm game-show buzzer with warm low-passed body instead of harsh buzz.
    k.brass({ f: 146.8, dur: 0.54, gain: 0.065, lp: 820 });
    k.tone({ f: 148.5, dur: 0.52, type: "square", gain: 0.028, lp: 640, hold: 0.32 });
    k.thump({ f: 125, to: 52, dur: 0.26, gain: 0.13 });
  } },
  win: { bus: "sfx", dur: 1.85, wet: 0.36, gap: 500, play(k) {
    // Triumphant D Major marimba cascade + warm studio pad + shimmering upper chimes.
    const seq = [[N.D5, 0], [N.Fs5, 0.09], [N.A5, 0.18], [N.D6, 0.28], [N.A5, 0.42], [N.D6, 0.52], [N.Fs6, 0.64]];
    seq.forEach(([m, at], i) => k.marimba({ f: hz(m), at, dur: i === seq.length - 1 ? 0.85 : 0.26, gain: 0.115 }));
    [N.D4, N.A4, N.Fs5].forEach((m) => k.tone({ f: hz(m), at: 0.64, dur: 1.05, type: "triangle", gain: 0.048, lp: 2300, attack: 0.025 }));
    [N.D7, N.Fs7, N.A7].forEach((m, i) => k.bell({ f: hz(m), at: 0.7 + i * 0.06, dur: 0.68, gain: 0.038, index: 1.1 }));
    k.thump({ f: 135, to: 52, at: 0.64, dur: 0.28, gain: 0.14 });
  } },
  points: { bus: "sfx", dur: 0.45, wet: 0.22, gap: 70, play(k) {
    k.bell({ f: hz(N.A5), dur: 0.13, gain: 0.075, index: 1.1, ratio: 2 });
    k.bell({ f: hz(N.E6), at: 0.065, dur: 0.34, gain: 0.08, index: 1.1, ratio: 2 });
    k.tine({ f: hz(N.D7), at: 0.11, dur: 0.26, gain: 0.026, bright: 0.6 });
  } },
  pointsDown: { bus: "sfx", dur: 0.3, wet: 0.12, gap: 70, play(k) {
    k.marimba({ f: hz(N.E5), dur: 0.1, gain: 0.07 });
    k.marimba({ f: hz(N.A4), at: 0.07, dur: 0.18, gain: 0.06 });
  } },
  star: { bus: "sfx", dur: 0.72, wet: 0.36, gap: 120, play(k) {
    [N.A6, N.Cs7, N.D7, N.Fs7].forEach((m, i) => k.tine({ f: hz(m), at: i * 0.045, dur: 0.42, gain: 0.042 }));
    k.bell({ f: hz(N.D7), at: 0.14, dur: 0.48, gain: 0.04, index: 0.9 });
    k.noise({ dur: 0.32, gain: 0.011, type: "highpass", f: 8200, attack: 0.03 });
  } },
  enter: { bus: "sfx", dur: 0.85, wet: 0.32, gap: 300, play(k) {
    // Velvet portal bloom into Lingo Arcade: warm paper riffle + D Lydian chime rise.
    k.flutter({ dur: 0.24, gain: 0.045, f: 700, to: 4200, grains: 5 });
    [N.D5, N.A5, N.Fs6, N.Gs6, N.A6].forEach((m, i) => k.tine({ f: hz(m), at: 0.1 + i * 0.055, dur: 0.45, gain: 0.05 }));
    k.bell({ f: hz(N.D7), at: 0.38, dur: 0.42, gain: 0.035, index: 0.9 });
  } },
  /* ── Projector mode: the answer written into the paper ── */
  scribble: { bus: "sfx", dur: 0.5, wet: 0.16, gap: 60, vary: 60, play(k) {
    // A felt pen writing a word on the board's paper: quick strokes of filtered noise, a soft tine as it lands.
    const strokes = [[0, 0.06, 3600], [0.07, 0.05, 4400], [0.13, 0.07, 3200], [0.215, 0.05, 4800], [0.28, 0.08, 3900]];
    strokes.forEach(([at, d, f], i) => k.noise({ at, dur: d, gain: 0.05 + (i % 2) * 0.015, type: "bandpass", f, sweep: f * 1.3, q: 2.4, attack: 0.008 }));
    k.wood({ f: 2600, dur: 0.016, gain: 0.05, q: 6 });
    k.tine({ f: hz(N.A6), at: 0.34, dur: 0.14, gain: 0.03, bright: 0.5 });
  } },
  circle: { bus: "sfx", dur: 0.78, wet: 0.24, gap: 90, vary: 30, play(k) {
    // A pencil loop around the right option (a rising swirl), then the D–A–F♯ "that one".
    k.noise({ dur: 0.34, gain: 0.07, type: "bandpass", f: 1900, sweep: 5200, q: 2, attack: 0.06 });
    k.noise({ at: 0.12, dur: 0.22, gain: 0.04, type: "bandpass", f: 4200, sweep: 2600, q: 2.2, attack: 0.03 });
    [N.D6, N.A6, N.Fs7].forEach((m, i) => k.tine({ f: hz(m), at: 0.3 + i * 0.06, dur: 0.3, gain: 0.04, bright: 0.6 }));
  } },
  stamp: { bus: "sfx", dur: 0.36, wet: 0.14, gap: 70, vary: 40, play(k) {
    // A rubber stamp into the box: a soft thump, the paper's knock, a bright tine.
    k.thump({ f: 190, to: 72, dur: 0.14, gain: 0.16 });
    k.wood({ f: 1300, dur: 0.03, gain: 0.1, q: 3 });
    k.tine({ f: hz(N.D7), at: 0.03, dur: 0.22, gain: 0.04, bright: 0.7 });
  } },
  /* ── Showtime (arcade/showtime.js): title screens, round cards, countdowns, end screens ── */
  intro: { bus: "sfx", dur: 1.85, wet: 0.36, gap: 600, play(k) {
    // Cinematic game-show title reveal in D Lydian.
    k.noise({ dur: 0.5, gain: 0.065, f: 320, sweep: 5200, q: 0.75, attack: 0.36 });
    k.thump({ f: 130, to: 46, at: 0.48, dur: 0.42, gain: 0.22 });
    [[N.D5, 0.48], [N.A5, 0.6], [N.D6, 0.72], [N.Fs6, 0.84]].forEach(([m, at]) => k.marimba({ f: hz(m), at, dur: 0.32, gain: 0.1 }));
    [N.D4, N.A4, N.Fs5, N.D6].forEach((m) => k.tone({ f: hz(m), at: 0.96, dur: 0.78, type: "triangle", gain: 0.042, lp: 2600, attack: 0.025 }));
    [N.A6, N.D7, N.Fs7].forEach((m, i) => k.bell({ f: hz(m), at: 0.98 + i * 0.065, dur: 0.65, gain: 0.038, index: 1 }));
  } },
  swoosh: { bus: "sfx", dur: 0.6, wet: 0.26, gap: 200, play(k) {
    k.noise({ dur: 0.46, gain: 0.11, f: 360, sweep: 4400, q: 0.9, attack: 0.16 });
    k.thump({ f: 105, to: 48, at: 0.28, dur: 0.22, gain: 0.13 });
    k.tine({ f: hz(N.A6), at: 0.3, dur: 0.26, gain: 0.04 });
  } },
  count: { bus: "sfx", dur: 0.3, wet: 0.16, gap: 200, play(k) {
    k.marimba({ f: hz(N.A5), dur: 0.22, gain: 0.11 });
    k.thump({ f: 145, to: 62, dur: 0.14, gain: 0.11 });
  } },
  go: { bus: "sfx", dur: 0.72, wet: 0.32, gap: 300, play(k) {
    k.marimba({ f: hz(N.D6), dur: 0.52, gain: 0.11 });
    k.bell({ f: hz(N.A6), dur: 0.56, gain: 0.07, index: 1.1 });
    k.noise({ dur: 0.34, gain: 0.048, f: 900, sweep: 6400, attack: 0.02 });
    k.thump({ f: 165, to: 50, dur: 0.24, gain: 0.17 });
  } },
  turn: { bus: "sfx", dur: 0.48, wet: 0.3, gap: 250, play(k) {
    k.tine({ f: hz(N.Fs6), dur: 0.28, gain: 0.055 });
    k.tine({ f: hz(N.A6), at: 0.085, dur: 0.36, gain: 0.06 });
  } },
  drumroll: { bus: "sfx", dur: 1.9, wet: 0.2, gap: 900, play(k) {
    for (let i = 0; i < 24; i++) {
      const p = i / 23;
      k.noise({ at: i * 0.058, dur: 0.048, gain: 0.028 + p * 0.055, f: 1350 + p * 450, q: 1.2 });
    }
    k.thump({ f: 118, to: 45, at: 1.44, dur: 0.38, gain: 0.23 });
    k.noise({ at: 1.44, dur: 0.42, gain: 0.065, type: "highpass", f: 5200, attack: 0.005 });
  } },
  fanfare: { bus: "sfx", dur: 2, wet: 0.36, gap: 900, play(k) {
    // Grand studio brass + chord bed + sparkling bell victory fanfare in D Major.
    const seq = [[N.A4, 0, 0.14], [N.D5, 0.15, 0.14], [N.Fs5, 0.3, 0.14], [N.A5, 0.45, 0.36], [N.Fs5, 0.85, 0.14], [N.A5, 1.0, 0.88]];
    seq.forEach(([m, at, d]) => k.brass({ f: hz(m), at, dur: d, gain: 0.042, lp: 2600 }));
    [N.D4, N.A4, N.Fs5].forEach((m) => k.tone({ f: hz(m), at: 1.0, dur: 0.92, type: "triangle", gain: 0.048, lp: 2100, attack: 0.03 }));
    [N.D7, N.Fs7, N.A7].forEach((m, i) => k.bell({ f: hz(m), at: 1.04 + i * 0.065, dur: 0.72, gain: 0.036, index: 1 }));
    k.thump({ f: 135, to: 50, at: 1.0, dur: 0.3, gain: 0.17 });
  } },
  reveal: { bus: "sfx", dur: 0.6, wet: 0.3, gap: 150, play(k) {
    k.noise({ dur: 0.24, gain: 0.048, f: 620, sweep: 3600, attack: 0.04 });
    k.marimba({ f: hz(N.A5), at: 0.17, dur: 0.36, gain: 0.11 });
    k.bell({ f: hz(N.Fs7), at: 0.19, dur: 0.36, gain: 0.032, index: 0.9 });
  } },
  sparkle: { bus: "sfx", dur: 0.6, wet: 0.36, gap: 120, vary: 50, play(k) {
    [N.Fs7, N.Gs7, N.A7, N.D8].forEach((m, i) => k.tine({ f: hz(m), at: i * 0.045, dur: 0.32, gain: 0.028, bright: 0.7 }));
  } },
  exit: { bus: "sfx", dur: 0.5, wet: 0.2, gap: 300, play(k) {
    k.noise({ dur: 0.24, gain: 0.032, f: 3000, sweep: 420, attack: 0.04 });
    [N.A5, N.Fs5, N.D5].forEach((m, i) => k.marimba({ f: hz(m), at: i * 0.06, dur: 0.26, gain: 0.055 }));
  } },
};

export const SOUND_NAMES = Object.keys(SOUNDS);
