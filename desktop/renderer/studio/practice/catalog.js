/* Practice — the exercise types (pure data; tested in Node).
 * Each type says what it is in the teacher's words, which screen plays it (kind), how many words one question
 * uses, what a word needs for it (a Greek meaning, a picture, an example sentence…) and whether Lingo's fresh
 * sentences make it better (ai: "better") or are needed (ai: "required"). Everything else works for free from the
 * coursebook's own data. */

const has = (v) => String(v || "").trim().length > 0;
const letters = (w) => String(w?.english || "").replace(/[^a-z]/gi, "").length;
const singleWord = (w) => /^[a-z][a-z'-]*$/i.test(String(w?.english || "").trim());
const shortPhrase = (w) => /^[a-z][a-z' -]*$/i.test(String(w?.english || "").trim()) && String(w.english).trim().split(/\s+/).length <= 3;
/** A word with a real picture (an illustrated "@w-…" token or an emoji), not text. */
export const hasPic = (w) => /@(?:w|c|ui)-|\p{Extended_Pictographic}/u.test(String(w?.emojis || ""));
/** A picture that can stand alone as the whole clue: a drawn picture, or the emoji of a thing (a noun), not of an idea. */
export const clearPic = (w) => /@(?:w|c|ui)-/.test(String(w?.emojis || "")) || (hasPic(w) && /^n\b|noun/i.test(String(w?.type || "").trim()) && String(w.english || "").split(/\s+/).length <= 2);
export const hasGreek = (w) => has(w?.greek);
export const hasExample = (w) => has(w?.example) && String(w.example).split(/\s+/).length >= 3;
export const hasFamily = (w) => has(w?.synonyms) || has(w?.antonyms);

export const GROUPS = [
  { id: "meaning", label: "Meaning", icon: "💡", blurb: "Know what the words mean" },
  { id: "spelling", label: "Spelling", icon: "✏️", blurb: "Write them right" },
  { id: "sentences", label: "Sentences", icon: "🧩", blurb: "Use them in context" },
  { id: "listening", label: "Listening", icon: "🎧", blurb: "Hear and recognise them" },
  { id: "games", label: "Arcade games", icon: "🎮", blurb: "Fast, playful rounds" },
];

/**
 * id → { name, icon, group, kind (the screen), words (per question), blurb, needs(word, ctx), ai, levels (index 0–4
 * it suits best; others are "a stretch"), seconds (the timer's default for one question) }.
 * ctx: { greek: boolean (Greek may be shown), ai: object|null (Lingo's content for this set) }.
 */
export const TYPES = {
  meaning: { name: "What does it mean?", icon: "🔤", group: "meaning", kind: "choice", words: 1, seconds: 15, ai: false, levels: [0, 4],
    blurb: "See the English word, pick its Greek meaning.", needs: (w, c) => c.greek && hasGreek(w) },
  english: { name: "Say it in English", icon: "🇬🇧", group: "meaning", kind: "choice", words: 1, seconds: 15, ai: false, levels: [0, 4],
    blurb: "See the Greek, pick the English word.", needs: (w, c) => c.greek && hasGreek(w) },
  picture: { name: "What’s in the picture?", icon: "🖼️", group: "meaning", kind: "choice", words: 1, seconds: 12, ai: false, levels: [0, 2],
    blurb: "A picture, four words: find the one it shows.", needs: (w) => clearPic(w) },
  match: { name: "Match them up", icon: "🔗", group: "meaning", kind: "match", words: 5, seconds: 45, ai: false, levels: [0, 4],
    blurb: "Join each English word to its Greek meaning or picture.", needs: (w, c) => (c.greek && hasGreek(w)) || clearPic(w) },
  truefalse: { name: "True or false?", icon: "⚖️", group: "meaning", kind: "choice", words: 1, seconds: 12, ai: "better", levels: [0, 4],
    blurb: "Is it right? With Lingo: true-or-false sentences about the meaning.", needs: (w, c) => !!c.ai?.[key(w)]?.truth || clearPic(w) || (c.greek && hasGreek(w)) },
  family: { name: "Same or opposite", icon: "↔️", group: "meaning", kind: "choice", words: 1, seconds: 15, ai: false, levels: [1, 4],
    blurb: "Which word means the same — or the opposite?", needs: (w) => hasFamily(w) },
  odd: { name: "Odd one out", icon: "🕵️", group: "meaning", kind: "choice", words: 4, seconds: 20, ai: "better", levels: [1, 4],
    blurb: "Four words, one doesn’t belong. With Lingo: groups by meaning, with the reason.", needs: (w) => has(w.type) || has(w.english) },
  riddle: { name: "Riddles", icon: "🦉", group: "meaning", kind: "choice", words: 1, seconds: 20, ai: "required", levels: [1, 4],
    blurb: "Lingo writes a little riddle for each word; guess the word.", needs: (w, c) => !!c.ai?.[key(w)]?.riddle },

  spell: { name: "Spell it", icon: "✍️", group: "spelling", kind: "type", words: 1, seconds: 30, ai: false, levels: [0, 4],
    blurb: "From the picture or the Greek, type the word letter by letter.", needs: (w, c) => shortPhrase(w) && ((c.greek && hasGreek(w)) || hasPic(w)) },
  scramble: { name: "Unscramble", icon: "🔀", group: "spelling", kind: "tiles", words: 1, seconds: 30, ai: false, levels: [0, 4],
    blurb: "Tap the mixed-up letters in the right order.", needs: (w) => singleWord(w) && letters(w) >= 3 && letters(w) <= 12 },
  missing: { name: "Missing letters", icon: "🧩", group: "spelling", kind: "type", words: 1, seconds: 25, ai: false, levels: [0, 4],
    blurb: "Fill the letters that are missing from the word.", needs: (w) => shortPhrase(w) && letters(w) >= 3 },
  rescue: { name: "Balloon rescue", icon: "🎈", group: "spelling", kind: "rescue", words: 1, seconds: 60, ai: false, levels: [0, 4],
    blurb: "Guess the word letter by letter before the balloons pop.", needs: (w, c) => singleWord(w) && letters(w) >= 3 && ((c.greek && hasGreek(w)) || hasPic(w)) },
  mistake: { name: "Spot the mistake", icon: "🔎", group: "spelling", kind: "mistake", words: 1, seconds: 25, ai: "better", levels: [1, 4],
    blurb: "One word in the sentence is wrong — tap it. With Lingo: real mistakes of use, not only spelling.", needs: (w, c) => !!c.ai?.[key(w)]?.mistake || (singleWord(w) && letters(w) >= 4 && hasExample(w) && !!findWord(w.example, w.english)) },

  gap: { name: "Fill the gap", icon: "📝", group: "sentences", kind: "choice", words: 1, seconds: 20, ai: "better", levels: [0, 4],
    blurb: "A sentence with a gap and four words to choose from.", needs: (w, c) => !!c.ai?.[key(w)]?.gap || !!gapSentence(w) },
  typegap: { name: "Write the missing word", icon: "⌨️", group: "sentences", kind: "type", words: 1, seconds: 30, ai: "better", levels: [1, 4],
    blurb: "A sentence with a gap: type the word (the first letter is given).", needs: (w, c) => !!c.ai?.[key(w)]?.gap || !!gapSentence(w) },
  order: { name: "Build the sentence", icon: "🧱", group: "sentences", kind: "order", words: 1, seconds: 40, ai: "better", levels: [0, 4],
    blurb: "Put the words of a sentence in the right order.", needs: (w, c) => !!c.ai?.[key(w)]?.order || orderSentence(w.example, 12) },
  sort: { name: "Sort them", icon: "🧺", group: "sentences", kind: "sort", words: 6, seconds: 40, ai: "better", levels: [0, 4],
    blurb: "Put each word in the right basket — nouns and verbs, or Lingo’s groups.", needs: (w) => has(w.type) || has(w.english) },

  listen: { name: "Listen and choose", icon: "🎧", group: "listening", kind: "choice", words: 1, seconds: 15, ai: false, levels: [0, 4],
    blurb: "Hear the word, pick how it is written.", needs: (w) => has(w.english) },
  dictate: { name: "Listen and write", icon: "👂", group: "listening", kind: "type", words: 1, seconds: 30, ai: false, levels: [0, 4],
    blurb: "Hear the word and type it — a quick word dictation.", needs: (w) => shortPhrase(w) },

  rain: { name: "Word rain", icon: "🌧️", group: "games", kind: "rain", words: 3, seconds: 0, ai: false, levels: [0, 4],
    blurb: "Words fall from the sky: catch the right one before it lands.", needs: (w, c) => (c.greek && hasGreek(w)) || clearPic(w) },
  memory: { name: "Memory pairs", icon: "🃏", group: "games", kind: "memory", words: 4, seconds: 0, ai: false, levels: [0, 4],
    blurb: "Turn the cards over and find each word’s pair.", needs: (w, c) => (c.greek && hasGreek(w)) || clearPic(w) },
  speed: { name: "Lightning round", icon: "⚡", group: "games", kind: "speed", words: 6, seconds: 30, ai: false, levels: [0, 4],
    blurb: "30 seconds: right or wrong, as many as you can.", needs: (w, c) => (c.greek && hasGreek(w)) || clearPic(w) },
};
export const TYPE_IDS = Object.keys(TYPES);
/** The types Lingo writes content for (with ai: "better" or "required"), and what it writes for each. */
export const AI_FIELDS = { truefalse: "truth", riddle: "riddle", mistake: "mistake", gap: "gap", typegap: "gap", order: "order" };
export const AI_SET_FIELDS = { odd: "odd", sort: "sort" };

/** The lower-case key a word is known by (Lingo's content, word stats). */
export function key(w) { return String(w?.english ?? w ?? "").trim().toLowerCase().replace(/\s+/g, " "); }

const LEVEL_INDEX = { A_SENIOR: 0, B_SENIOR: 1, C_SENIOR: 2, D_SENIOR: 3, E_SENIOR: 4 };
export const levelIdx = (levelId) => LEVEL_INDEX[levelId] ?? 1;
/** "ok" or "stretch" (still playable; the setup marks it). */
export function fit(typeId, levelId) {
  const t = TYPES[typeId];
  if (!t) return "stretch";
  const i = levelIdx(levelId);
  return i >= t.levels[0] && i <= t.levels[1] ? "ok" : "stretch";
}

/* ── Ready-made mixes ──────────────────────────────────────────── */
export const PRESETS = [
  { id: "smart", label: "Lingo’s mix", icon: "✨", blurb: "A balanced mix that suits the class" },
  { id: "warmup", label: "Quick warm-up", icon: "🔥", blurb: "Pictures, meanings and a lightning round", types: ["picture", "meaning", "english", "match", "speed"] },
  { id: "spelling", label: "Spelling bee", icon: "🐝", blurb: "Write every word right", types: ["spell", "scramble", "missing", "dictate", "rescue"] },
  { id: "meaning", label: "Meaning & use", icon: "💡", blurb: "What they mean and how they are used", types: ["meaning", "english", "gap", "family", "odd", "truefalse"] },
  { id: "sentences", label: "Sentence builder", icon: "🧱", blurb: "Gaps, word order and mistakes", types: ["gap", "typegap", "order", "mistake", "sort"] },
  { id: "arcade", label: "Arcade mix", icon: "🎮", blurb: "The most playful rounds", types: ["rain", "memory", "speed", "match", "rescue", "scramble"] },
  { id: "all", label: "A bit of everything", icon: "🌈", blurb: "Every type the words allow" },
];
const SMART = [
  ["picture", "meaning", "match", "scramble", "listen", "spell", "rain", "memory", "gap"],
  ["meaning", "english", "picture", "gap", "scramble", "match", "dictate", "rain", "order", "rescue"],
  ["meaning", "english", "gap", "typegap", "missing", "order", "match", "family", "speed", "odd"],
  ["english", "gap", "typegap", "family", "order", "mistake", "odd", "sort", "dictate", "speed"],
  ["english", "typegap", "family", "order", "mistake", "odd", "sort", "truefalse", "dictate", "speed"],
];
/* What the teacher set in Settings → My classes moves Lingo's mix: the focus brings its own types in, more support
   takes the hardest ones out, more challenge adds the productive ones. */
const FOCUS_TYPES = {
  spelling: ["spell", "missing", "dictate", "rescue", "scramble"],
  grammar: ["gap", "typegap", "order", "mistake"],
  chunks: ["gap", "order", "typegap", "match"],
  meaning: ["meaning", "english", "family", "odd", "truefalse"],
};
const HARD = ["mistake", "typegap", "odd", "sort", "family"];
const PRODUCTIVE = ["typegap", "order", "dictate", "mistake", "spell"];
/** Lingo's mix for a class: its level's types, moved by the class's teaching preferences ({ support, focus }). */
export function smartTypes(levelId, teaching = {}) {
  let list = [...SMART[levelIdx(levelId)]];
  const add = (t) => { if (!list.includes(t)) list.push(t); };
  for (const t of (FOCUS_TYPES[teaching.focus] || []).slice(0, 3)) add(t);
  if (teaching.support === "guided") list = list.filter((t) => !HARD.includes(t) || t === "family");
  if (teaching.support === "stretch") PRODUCTIVE.slice(0, 3).forEach(add);
  return list.slice(0, 12);
}
/** How a class's support preference changes play: more time and hints with more support, fewer with more challenge. */
export function supportRules(support) {
  if (support === "guided") return { time: 1.5, hints: 3, options: -1 };
  if (support === "stretch") return { time: 0.75, hints: 1, options: 0 };
  return { time: 1, hints: 2, options: 0 };
}

/** The types a preset picks for a class (teaching: the class's preferences, for Lingo's mix). */
export function presetTypes(presetId, levelId, teaching = {}) {
  const p = PRESETS.find((x) => x.id === presetId);
  if (!p || p.id === "smart") return smartTypes(levelId, teaching);
  if (p.id === "all") return TYPE_IDS.filter((t) => TYPES[t].ai !== "required");
  return [...p.types];
}

/* ── What a word offers ───────────────────────────────────────── */
const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The word as written in a sentence ("uncles" for "uncle"), or "" when the sentence doesn't have it once. */
export function findWord(sentence, english) {
  const s = String(sentence || "");
  const e = String(english || "").trim();
  if (!s || !e) return "";
  const parts = e.split(/\s+/);
  // The whole phrase, its last word with a usual ending only (uncle → uncles, try → tried, swim → swimming;
  // never car → card).
  const lastWord = parts.pop();
  const end = (w) => {
    if (/[^aeiou]y$/i.test(w)) return `${escRe(w.slice(0, -1))}(?:y|ies|ied|ier|iest|ying)`;
    if (/e$/i.test(w)) return `${escRe(w.slice(0, -1))}(?:e|es|ed|ing|er|ers|est)`;
    return `${escRe(w)}(?:s|es|ed|ing|er|ers|est|${escRe(w.slice(-1))}(?:ed|ing|er|est))?`;
  };
  const rx = new RegExp(`\\b${[...parts.map(escRe), end(lastWord)].join("\\s+")}\\b`, "gi");
  const hits = s.match(rx) || [];
  return hits.length === 1 ? hits[0] : "";
}
/** A sentence with one gap for the word: { text: "I have two ____.", answer: "uncles" }, or null. */
export function gapSentence(w, sentence = w?.example) {
  const form = findWord(sentence, w?.english);
  if (!form || String(sentence).split(/\s+/).length < 3) return null;
  const text = String(sentence).replace(form, "____");
  if ((text.match(/____/g) || []).length !== 1) return null;
  // A capital only because the word starts the sentence would give it away.
  return { text, answer: /^[A-Z]/.test(w.english) ? form : form.toLowerCase() };
}
/** The words of a sentence to put in order (3 to max words, letters only), or null. */
export function orderSentence(sentence, max = 12) {
  const words = String(sentence || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (words.length < 3 || words.length > max) return null;
  if (words.some((t) => !/[a-z]/i.test(t))) return null;
  return words;
}
