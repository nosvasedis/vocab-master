/* Practice — turns a set's words (and Lingo's content, when it wrote some) into questions (pure; tested in Node).
 * Each play builds a fresh round, so a saved set can be played again and again without repeating itself.
 * Item: { id, type, kind, words: [english…] (what it practises), …what its screen needs }. */
import { TYPES, AI_FIELDS, key, hasPic, clearPic, hasGreek, findWord, gapSentence, orderSentence, levelIdx, supportRules } from "./catalog.js";

/** A small seeded random (tests and "play the same round again"). */
export function seeded(seed = 1) {
  let s = (Math.abs(Math.trunc(seed)) % 2147483646) + 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
export function shuffled(list, rnd = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const uniq = (list) => { const seen = new Set(); return list.filter((x) => { const k = String(x).toLowerCase(); if (!x || seen.has(k)) return false; seen.add(k); return true; }); };
const firstPic = (w) => (String(w.emojis || "").match(/@(?:w|c|ui)-[a-z0-9-]+|\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/u) || [""])[0];
const greekOf = (w) => String(w.greek || "").split(/\s*[,;/]\s*/)[0].trim();
const greekSet = (w) => new Set(String(w?.greek || "").split(/\s*[,;/]\s*/).map((g) => g.trim().toLowerCase()).filter(Boolean));
const posOf = (w) => String(w.type || "").toLowerCase().replace(/[^a-z]/g, "");
const POS_NAME = { n: "nouns", v: "verbs", adj: "adjectives", adv: "adverbs", phr: "phrases", phrv: "phrasal verbs", prep: "prepositions" };
const POS_ONE = { n: "a noun", v: "a verb", adj: "an adjective", adv: "an adverb", phr: "a phrase", phrv: "a phrasal verb", prep: "a preposition" };
const FALLBACK = ["journey", "explore", "ancient", "protect", "discover", "habitat", "festival", "energy", "village", "machine", "ocean", "healthy", "careful", "brave", "invent", "neighbour"];

/** How a class plays: options per question, how many letters are hidden, how long a sentence may be. */
export function levelRules(levelId) {
  const i = levelIdx(levelId);
  return { options: i === 0 ? 3 : 4, hide: [0.34, 0.4, 0.5, 0.55, 0.6][i], maxOrder: [7, 9, 11, 13, 15][i], pairs: i === 0 ? 4 : 5, lives: 6 };
}

/** Wrong options for a word: same part of speech first, then other words of the set, then a fallback list. */
export function distractors(target, pool, n, rnd = Math.random, field = "english") {
  const t = key(target);
  const val = (w) => (field === "greek" ? greekOf(w) : w.english);
  const mine = String(val(target)).toLowerCase();
  const mineGreek = field === "greek" ? greekSet(target) : null;
  const sharesGreek = (w) => {
    if (!mineGreek || !mineGreek.size) return false;
    for (const g of greekSet(w)) if (mineGreek.has(g)) return true;
    return false;
  };
  const others = pool.filter((w) => key(w) !== t && val(w) && String(val(w)).toLowerCase() !== mine && !sharesGreek(w));
  const same = others.filter((w) => posOf(w) && posOf(w) === posOf(target));
  const out = uniq([...shuffled(same, rnd), ...shuffled(others, rnd)].map(val)).filter((v) => v.toLowerCase() !== mine && !(mineGreek?.has(v.toLowerCase())));
  if (field === "english") for (const f of shuffled(FALLBACK, rnd)) { if (out.length >= n) break; if (f !== mine && !out.some((o) => o.toLowerCase() === f)) out.push(f); }
  return out.slice(0, n);
}

/** Valid alternate orderings for a sentence with safe commutative pairs (e.g. "volleyball and basketball"). */
export function acceptedOrders(words) {
  const base = words.join(" ");
  const out = new Set([base]);
  const plainWord = (t) => /^[a-z][a-z'-]*$/i.test(t);
  const det = new Set(["a", "an", "the", "my", "your", "his", "her", "our", "their", "some", "many", "no"]);
  const skip = new Set(["i", "you", "he", "she", "it", "we", "they", "there", "here", "then", "now", "so", "not", "do", "does", "did", "is", "are", "was", "were", "have", "has", "had", "can", "will", "should", "must", "to", "in", "on", "at", "with", "for", "of", "from", "by", "as", "but", "or", "and", "that", "this", "these", "those", "if", "when", "because", "go", "get", "come", "take", "put", "try", "start"]);
  const addSwap = (i, lenA, j, lenB) => {
    const a = words.slice(i, i + lenA);
    const b = words.slice(j, j + lenB);
    const conj = words[i + lenA];
    const next = [...words.slice(0, i), ...b, conj, ...a, ...words.slice(j + lenB)];
    out.add(next.join(" "));
  };
  for (let c = 1; c < words.length - 1; c++) {
    const conj = words[c].toLowerCase();
    if (conj !== "and" && conj !== "or") continue;
    // Pattern 1: single symmetrical word pair: "... volleyball and basketball ..."
    const lw = words[c - 1], rw = words[c + 1];
    const rwNoEnd = rw.replace(/[.!?]+$/, "");
    const endPunct = rw.slice(rwNoEnd.length);
    if (plainWord(lw) && plainWord(rwNoEnd) && !skip.has(lw.toLowerCase()) && !skip.has(rwNoEnd.toLowerCase()) && !det.has(lw.toLowerCase()) && !det.has(rwNoEnd.toLowerCase())) {
      // Avoid swapping sentence-initial capitalized words unless both are proper/same case
      const leftCap = /^[A-Z]/.test(lw), rightCap = /^[A-Z]/.test(rwNoEnd);
      if (c - 1 > 0 || (leftCap && rightCap)) {
        const next = [...words];
        next[c - 1] = rwNoEnd;
        next[c + 1] = lw + endPunct;
        out.add(next.join(" "));
      }
      continue;
    }
    // Pattern 2: "<det> <noun> and <det> <noun>" (e.g. "your bag and my bag")
    if (c >= 2 && c + 2 < words.length) {
      const d1 = words[c - 2], n1 = words[c - 1], d2 = words[c + 1], n2 = words[c + 2];
      const n2NoEnd = n2.replace(/[.!?]+$/, "");
      const endP = n2.slice(n2NoEnd.length);
      if (det.has(d1.toLowerCase()) && plainWord(n1) && det.has(d2.toLowerCase()) && plainWord(n2NoEnd) && !skip.has(n1.toLowerCase()) && !skip.has(n2NoEnd.toLowerCase())) {
        if (c - 2 === 0) {
          const cap = (s) => s[0].toUpperCase() + s.slice(1);
          const low = (s) => (/^[A-Z]/.test(d1) && /^[a-z]/.test(d2) ? s.toLowerCase() : s);
          const next = [...words.slice(0, c - 2), cap(d2), n2NoEnd, words[c], low(d1), n1 + endP, ...words.slice(c + 3)];
          out.add(next.join(" "));
        } else {
          addSwap(c - 2, 2, c + 1, 2);
        }
      }
    }
  }
  return [...out];
}

/** The letters to hide in "Missing letters": about `share` of them, never all, never spaces or hyphens. */
export function hideLetters(word, share = 0.4, rnd = Math.random) {
  const idx = [...word].map((c, i) => (/[a-z]/i.test(c) ? i : -1)).filter((i) => i >= 0);
  const n = Math.max(1, Math.min(idx.length - 1, Math.round(idx.length * share)));
  // Keep the first letter when the word is short, so it can still be read.
  const pool = idx.length <= 4 ? idx.slice(1) : idx;
  return new Set(shuffled(pool, rnd).slice(0, n));
}

/** The word's letters in a new order (never the same order as the word, when that is possible). */
export function scramble(word, rnd = Math.random) {
  const chars = [...String(word)];
  if (new Set(chars.map((c) => c.toLowerCase())).size < 2) return chars;
  for (let i = 0; i < 12; i++) {
    const s = shuffled(chars, rnd);
    if (s.join("").toLowerCase() !== String(word).toLowerCase()) return s;
  }
  return [...chars.slice(1), chars[0]];
}

/** A believable misspelling: two letters swapped, a double letter made single or a vowel changed. */
export function misspell(word, rnd = Math.random) {
  const w = String(word);
  const tries = [];
  const dbl = w.match(/([a-z])\1/i);
  if (dbl) tries.push(w.replace(dbl[0], dbl[1]));
  const vowels = [...w].map((c, i) => (/[aeiou]/i.test(c) && i > 0 ? i : -1)).filter((i) => i >= 0);
  if (vowels.length) {
    const i = vowels[Math.floor(rnd() * vowels.length)];
    const swap = { a: "e", e: "i", i: "e", o: "u", u: "o" }[w[i].toLowerCase()];
    tries.push(w.slice(0, i) + swap + w.slice(i + 1));
  }
  if (w.length > 3) {
    const i = 1 + Math.floor(rnd() * (w.length - 3));
    if (w[i].toLowerCase() !== w[i + 1].toLowerCase()) tries.push(w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2));
  }
  const ok = tries.filter((t) => t.toLowerCase() !== w.toLowerCase());
  return ok.length ? ok[Math.floor(rnd() * ok.length)] : `${w}e`;
}

/* ── One question of each type ─────────────────────────────────── */
function clueOf(w, ctx) {
  return { pic: hasPic(w) && ctx.pictures !== false ? firstPic(w) : "", greek: ctx.greek && hasGreek(w) ? greekOf(w) : "" };
}

const MAKE = {
  meaning(w, ctx) {
    const answer = greekOf(w);
    const opts = distractors(w, ctx.pool, ctx.rules.options - 1, ctx.rnd, "greek");
    if (opts.length < 2) return null;
    return { ask: "What does it mean?", text: w.english, say: w.english, optionLang: "el", answer, options: shuffled([answer, ...opts], ctx.rnd) };
  },
  english(w, ctx) {
    const opts = distractors(w, ctx.pool, ctx.rules.options - 1, ctx.rnd);
    return { ask: "How do you say it in English?", text: greekOf(w), textLang: "el", pic: clueOf(w, ctx).pic, answer: w.english, options: shuffled([w.english, ...opts], ctx.rnd) };
  },
  picture(w, ctx) {
    const opts = distractors(w, ctx.pool, ctx.rules.options - 1, ctx.rnd);
    return { ask: "What is in the picture?", pic: firstPic(w), big: true, answer: w.english, options: shuffled([w.english, ...opts], ctx.rnd), greek: "" };
  },
  listen(w, ctx) {
    const opts = distractors(w, ctx.pool, ctx.rules.options - 1, ctx.rnd);
    return { ask: "Listen. Which word do you hear?", listen: true, say: w.english, answer: w.english, options: shuffled([w.english, ...opts], ctx.rnd) };
  },
  gap(w, ctx) {
    const g = aiGap(w, ctx) || gapSentence(w);
    if (!g) return null;
    const opts = distractors(w, ctx.pool, ctx.rules.options - 1, ctx.rnd).map((d) => inflect(d, w.english, g.answer));
    const options = uniq([g.answer, ...opts]);
    if (options.length < 3) return null;
    return { ask: "Choose the word for the gap.", text: g.text, gap: true, answer: g.answer, options: shuffled(options, ctx.rnd), ...clueOf(w, { ...ctx, pictures: false, greek: ctx.greek && ctx.support === "guided" }) };
  },
  typegap(w, ctx) {
    const g = aiGap(w, ctx) || gapSentence(w);
    if (!g) return null;
    return { ask: "Write the missing word.", text: g.text, gap: true, answer: g.answer, given: firstGiven(g.answer), greek: clueOf(w, ctx).greek };
  },
  family(w, ctx) {
    const syn = parts(w.synonyms);
    const ant = parts(w.antonyms);
    const useSyn = syn.length && (!ant.length || ctx.rnd() < 0.5);
    const clue = useSyn ? syn[0] : ant[0];
    if (!clue) return null;
    const opts = distractors(w, ctx.pool, ctx.rules.options - 1, ctx.rnd).filter((d) => d.toLowerCase() !== clue.toLowerCase());
    return { ask: useSyn ? `Which word means the same as “${clue}”?` : `Which word is the opposite of “${clue}”?`, answer: w.english, options: shuffled([w.english, ...opts], ctx.rnd) };
  },
  truefalse(w, ctx) {
    const ai = ctx.ai?.[key(w)]?.truth;
    if (ai && ctx.rnd() < 0.75) return { ask: "True or false?", text: ai.statement, tf: true, answer: ai.true ? "True" : "False", options: ["True", "False"], explain: ai.true ? "" : ai.fix || "" };
    const mineGreek = greekSet(w);
    const other = shuffled(ctx.pool.filter((o) => {
      if (key(o) === key(w)) return false;
      if (clearPic(w)) return true;
      if (!hasGreek(o)) return false;
      for (const g of greekSet(o)) if (mineGreek.has(g)) return false;
      return true;
    }), ctx.rnd)[0];
    const truth = !other || ctx.rnd() < 0.5;
    if (clearPic(w)) {
      return { ask: "Is this right?", pic: firstPic(w), text: truth ? w.english : other.english, tf: true, answer: truth ? "True" : "False", options: ["True", "False"], explain: truth ? "" : `It is “${w.english}”.` };
    }
    if (!ctx.greek || !hasGreek(w)) return null;
    return { ask: "Does it mean this?", text: `${w.english} = ${truth ? greekOf(w) : greekOf(other)}`, textLang: "el", tf: true, answer: truth ? "True" : "False", options: ["True", "False"], explain: truth ? "" : `${w.english} = ${greekOf(w)}` };
  },
  riddle(w, ctx) {
    const r = ctx.ai?.[key(w)]?.riddle;
    if (!r) return null;
    const opts = distractors(w, ctx.pool, ctx.rules.options - 1, ctx.rnd);
    return { ask: "Guess the word!", text: r, riddle: true, answer: w.english, options: shuffled([w.english, ...opts], ctx.rnd) };
  },
  spell(w, ctx) {
    const c = clueOf(w, ctx);
    return { ask: "Spell the word.", pic: c.pic, text: c.greek, textLang: "el", say: w.english, answer: w.english, shown: new Set() };
  },
  missing(w, ctx) {
    const shown = new Set([...w.english].map((_, i) => i));
    for (const i of hideLetters(w.english, ctx.rules.hide, ctx.rnd)) shown.delete(i);
    const c = clueOf(w, ctx);
    return { ask: "Fill the missing letters.", pic: c.pic, text: c.greek, textLang: "el", answer: w.english, shown };
  },
  dictate(w) {
    return { ask: "Listen and write the word.", listen: true, say: w.english, answer: w.english, shown: new Set() };
  },
  scramble(w, ctx) {
    const c = clueOf(w, ctx);
    return { ask: "Unscramble the word.", pic: c.pic, text: c.greek, textLang: "el", answer: w.english, tiles: scramble(w.english.toLowerCase(), ctx.rnd) };
  },
  rescue(w, ctx) {
    const c = clueOf(w, ctx);
    return { ask: "Save the balloons: guess the word!", pic: c.pic, text: c.greek, textLang: "el", answer: w.english.toLowerCase(), lives: ctx.rules.lives };
  },
  mistake(w, ctx) {
    const ai = ctx.ai?.[key(w)]?.mistake;
    if (ai && ctx.rnd() < 0.7) {
      const tokens = ai.sentence.split(/\s+/);
      const wrong = tokens.findIndex((t) => bare(t) === bare(ai.wrong));
      if (wrong >= 0) return { ask: "One word is wrong. Tap it!", tokens, wrong, fix: ai.right, why: ai.why || "" };
    }
    const form = findWord(w.example, w.english);
    if (!form || /\s/.test(form)) return null;
    const bad = misspell(form, ctx.rnd);
    const tokens = String(w.example).replace(/\s+/g, " ").trim().split(" ");
    const wrong = tokens.findIndex((t) => bare(t) === bare(form));
    if (wrong < 0) return null;
    const escForm = form.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    tokens[wrong] = tokens[wrong].replace(new RegExp(escForm, "i"), bad);
    return { ask: "One word is spelt wrong. Tap it!", tokens, wrong, fix: form, why: "" };
  },
  order(w, ctx) {
    const sentence = ctx.ai?.[key(w)]?.order && orderSentence(ctx.ai[key(w)].order, ctx.rules.maxOrder) ? ctx.ai[key(w)].order : w.example;
    const words = orderSentence(sentence, ctx.rules.maxOrder);
    if (!words) return null;
    const accepted = acceptedOrders(words);
    let tiles = shuffled(words.map((t, i) => ({ t, i })), ctx.rnd);
    const isValid = (arr) => accepted.includes(arr.map((x) => x.t).join(" "));
    if (isValid(tiles)) tiles = [...tiles.slice(1), tiles[0]];
    if (isValid(tiles)) tiles = [...tiles].reverse();
    return { ask: "Put the words in order.", answer: words.join(" "), accepted, tiles: tiles.map((x) => x.t), greek: clueOf(w, ctx).greek };
  },
};
/* Types that use several words in one question. */
const MAKE_MANY = {
  match(ws, ctx) {
    const useGreek = ctx.greek && ws.every((w) => hasGreek(w));
    const usePic = !useGreek && ws.every((w) => clearPic(w));
    if (!useGreek && !usePic) return null;
    const right = shuffled(ws.map((w) => ({ word: w.english, text: useGreek ? greekOf(w) : "", pic: usePic ? firstPic(w) : "" })), ctx.rnd);
    if (new Set(right.map((r) => (r.text || r.pic).toLowerCase())).size < ws.length) return null;
    return { ask: useGreek ? "Match each word to its meaning." : "Match each word to its picture.", left: shuffled(ws.map((w) => w.english), ctx.rnd), right, lang: useGreek ? "el" : "" };
  },
  memory(ws, ctx) {
    const useGreek = ctx.greek && ws.every((w) => hasGreek(w));
    const usePic = ws.every((w) => clearPic(w));
    if (!useGreek && !usePic) return null;
    const cards = shuffled(ws.flatMap((w) => [{ word: w.english, face: "word", text: w.english }, { word: w.english, face: usePic ? "pic" : "greek", text: usePic ? "" : greekOf(w), pic: usePic ? firstPic(w) : "" }]), ctx.rnd);
    return { ask: "Find the pairs!", cards };
  },
  rain(ws, ctx) {
    const rounds = ws.map((w) => {
      const c = clueOf(w, ctx);
      if (!c.greek && !c.pic) return null;
      return { word: w.english, pic: c.pic, text: c.greek, options: shuffled([w.english, ...distractors(w, ctx.pool, 3, ctx.rnd)], ctx.rnd) };
    }).filter(Boolean);
    return rounds.length ? { ask: "Catch the right word!", rounds } : null;
  },
  speed(ws, ctx) {
    const rounds = shuffled(ws, ctx.rnd).map((w, i) => {
      const truth = i % 2 === 0 ? ctx.rnd() < 0.7 : ctx.rnd() < 0.4;
      const other = shuffled(ctx.pool.filter((o) => key(o) !== key(w) && (clearPic(w) || hasGreek(o))), ctx.rnd)[0];
      const pic = clearPic(w) && (!ctx.greek || !hasGreek(w) || ctx.rnd() < 0.5);
      if (!pic && !(ctx.greek && hasGreek(w))) return null;
      const show = truth || !other ? w.english : other.english;
      return { word: w.english, pic: pic ? firstPic(w) : "", text: pic ? "" : greekOf(w), show, truth: show === w.english };
    }).filter(Boolean);
    return rounds.length >= 3 ? { ask: "Right or wrong? Quick!", rounds, seconds: 30 } : null;
  },
  odd(ws, ctx) {
    const ai = (ctx.aiSets?.odd || []).filter((g) => !ctx.usedSets.has(`odd|${g.odd}`));
    if (ai.length && ctx.rnd() < 0.8) {
      const g = ai[Math.floor(ctx.rnd() * ai.length)];
      ctx.usedSets.add(`odd|${g.odd}`);
      return { ask: "Which one doesn’t belong?", answer: g.odd, options: shuffled(g.words, ctx.rnd), explain: g.why || "", setWords: g.words };
    }
    // From the coursebook: three words of one part of speech, one of another.
    const by = new Map();
    for (const w of ctx.pool) { const p = posOf(w); if (POS_ONE[p] && /^[a-z][a-z' -]*$/i.test(w.english)) by.set(p, [...(by.get(p) || []), w]); }
    const big = shuffled([...by].filter(([, l]) => l.length >= 3), ctx.rnd)[0];
    if (!big) return null;
    const oddPos = shuffled([...by.keys()].filter((p) => p !== big[0]), ctx.rnd)[0];
    if (!oddPos) return null;
    const three = shuffled(big[1], ctx.rnd).slice(0, 3);
    const odd = shuffled(by.get(oddPos), ctx.rnd)[0];
    return { ask: `Three are ${POS_NAME[big[0]]}. Which one is not?`, answer: odd.english, options: shuffled([...three, odd].map((w) => w.english), ctx.rnd), explain: `“${odd.english}” is ${POS_ONE[oddPos]}.`, setWords: [...three, odd].map((w) => w.english) };
  },
  sort(ws, ctx) {
    const ai = (ctx.aiSets?.sort || []).filter((g) => !ctx.usedSets.has(`sort|${g.a}|${g.b}`));
    if (ai.length && ctx.rnd() < 0.8) {
      const g = ai[Math.floor(ctx.rnd() * ai.length)];
      ctx.usedSets.add(`sort|${g.a}|${g.b}`);
      const cards = shuffled([...g.aWords.slice(0, 4).map((t) => ({ text: t, bucket: 0 })), ...g.bWords.slice(0, 4).map((t) => ({ text: t, bucket: 1 }))], ctx.rnd);
      return { ask: "Put each word in the right basket.", buckets: [g.a, g.b], cards, setWords: cards.map((c) => c.text) };
    }
    const by = new Map();
    for (const w of ctx.pool) { const p = posOf(w); if (POS_NAME[p]) by.set(p, [...(by.get(p) || []), w]); }
    const two = shuffled([...by].filter(([, l]) => l.length >= 3), ctx.rnd).slice(0, 2);
    if (two.length < 2) return null;
    const cards = shuffled(two.flatMap(([, l], b) => shuffled(l, ctx.rnd).slice(0, 3).map((w) => ({ text: w.english, bucket: b }))), ctx.rnd);
    const cap = (s) => s[0].toUpperCase() + s.slice(1);
    return { ask: "Put each word in the right basket.", buckets: two.map(([p]) => cap(POS_NAME[p])), cards, setWords: cards.map((c) => c.text) };
  },
};

function aiGap(w, ctx) {
  const s = ctx.ai?.[key(w)]?.gap;
  if (!s || ctx.rnd() > 0.8) return null;
  // Lingo writes the sentence with the word in it; the app makes the gap (so the answer is always right).
  return gapSentence(w, s);
}
const parts = (v) => String(v || "").split(/[,;/|]+/).map((p) => p.replace(/\([^)]*\)/g, "").split(/\s+-\s+/)[0].trim()).filter((p) => /[a-z]/i.test(p));
const bare = (t) => String(t).toLowerCase().replace(/[^a-z'-]/g, "");
const firstGiven = (answer) => new Set(/^[a-z]/i.test(answer) ? [0] : []);
/** A distractor with the answer's ending: uncle → uncles makes aunt → aunts. */
function inflect(word, base, form) {
  if (form.toLowerCase() === base.toLowerCase() || /\s/.test(word)) return word;
  const end = form.slice(base.length).toLowerCase();
  if (form.toLowerCase().startsWith(base.toLowerCase()) && ["s", "es", "ed", "ing", "er", "est"].includes(end)) {
    if (end === "s" || end === "es") return /(s|x|z|ch|sh)$/i.test(word) ? `${word}es` : /[^aeiou]y$/i.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`;
    if (end === "ed") return /e$/i.test(word) ? `${word}d` : `${word}ed`;
    if (end === "ing") return /[^e]e$/i.test(word) ? `${word.slice(0, -1)}ing` : `${word}ing`;
  }
  return word;
}

/**
 * The questions of one round.
 * @param {object[]} words  the set's words (arcade deck items: english, greek, type, emojis, example, synonyms…)
 * @param {{ types: string[], count: number, levelId?: string, greek?: boolean, pictures?: boolean, ai?: object,
 *   aiSets?: object, seed?: number, focus?: string[], support?: string }} o  support: the class's support preference;  ai: Lingo's content by word key; aiSets: { odd: [], sort: [] };
 *   focus: words to ask first and more often (missed last time).
 */
export function buildRound(words, o = {}) {
  const rnd = seeded(o.seed ?? Date.now());
  const pool = (words || []).filter((w) => /[a-z]/i.test(String(w?.english || "")));
  const types = (o.types || []).filter((t) => TYPES[t]);
  if (!pool.length || !types.length) return [];
  const rules = levelRules(o.levelId);
  rules.options = Math.max(3, rules.options + supportRules(o.support).options);
  if (o.support === "guided") rules.hide = Math.max(0.25, rules.hide - 0.1);
  if (o.support === "stretch") rules.hide = Math.min(0.7, rules.hide + 0.1);
  const ctx = { pool, rnd, rules, greek: o.greek !== false, pictures: o.pictures !== false, ai: o.ai || null, aiSets: o.aiSets || null, usedSets: new Set(), support: o.support || "balanced" };
  const count = Math.max(1, Math.min(60, Math.round(o.count || 10)));
  const focus = new Set((o.focus || []).map(key));
  // Words come round fairly: the least asked first (focus words count as asked less), never the same twice in a row.
  const used = new Map(pool.map((w) => [key(w), focus.has(key(w)) ? -1 : 0]));
  const order = shuffled(pool, rnd);
  let last = "";
  const pickWords = (type, n) => {
    const t = TYPES[type];
    const ok = order.filter((w) => t.needs(w, ctx));
    if (ok.length < Math.min(n, n === 1 ? 1 : 3)) return null;
    // Lingo wrote for only some words of a long list: among the words asked equally often, those come first.
    const field = AI_FIELDS[type];
    const noAi = (w) => (field && ctx.ai ? (ctx.ai[key(w)]?.[field] ? 0 : 1) : 0);
    const ranked = [...ok].sort((a, b) => used.get(key(a)) - used.get(key(b)) || noAi(a) - noAi(b) || (key(a) === last) - (key(b) === last));
    return ranked.slice(0, Math.min(n, ranked.length));
  };
  const items = [];
  let typeOrder = shuffled(types, rnd);
  let guard = 0;
  while (items.length < count && guard++ < count * 8) {
    if (!typeOrder.length) typeOrder = shuffled(types, rnd);
    const type = typeOrder.shift();
    const t = TYPES[type];
    const ws = pickWords(type, t.words);
    if (!ws) continue;
    let item = null;
    if (t.words > 1) item = MAKE_MANY[type]?.(ws, ctx) || null;
    else if (key(ws[0]) !== last || pool.length === 1) item = MAKE[type]?.(ws[0], ctx) || null;
    if (!item) { types.length > 1 && typeOrder.length === 0 && (typeOrder = shuffled(types.filter((x) => x !== type), rnd)); continue; }
    const practised = item.setWords || (item.rounds ? item.rounds.map((r) => r.word) : ws.map((w) => w.english));
    for (const w of practised) used.set(key(w), (used.get(key(w)) || 0) + 1);
    last = key(practised[practised.length - 1]);
    items.push({ id: `q${items.length + 1}`, type, kind: TYPES[type].kind, words: practised, ...item });
  }
  return items;
}

/** Which of the chosen types the words can't play (for a note in the setup): [{ type, why }]. */
export function unplayable(words, types, { greek = true, ai = null } = {}) {
  const ctx = { greek, ai };
  return types.filter((t) => TYPES[t]).map((t) => {
    const n = (words || []).filter((w) => TYPES[t].needs(w, ctx)).length;
    const need = TYPES[t].words > 1 ? Math.min(3, TYPES[t].words) : 1;
    if (n >= need) return null;
    const why = TYPES[t].ai === "required" ? "needs Lingo’s sentences" : /pic|picture/i.test(TYPES[t].blurb) && !greek ? "needs pictures or the Greek" : "the words don’t have what it needs";
    return { type: t, why };
  }).filter(Boolean);
}
