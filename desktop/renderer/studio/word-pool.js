/* Vocab Master — the smarts behind the word pools (pure, no DOM): Worksheets → Step 1 and the Test Maker /
 * read-aloud dictation's "Which words?".
 * - wordFit: how a word suits a class (its age and level): a phrase, a long or abstract word, a word the class
 *   met in an earlier unit or book.
 * - smartPick: the words to start from for a class — content words, the lesson's key words, new words before
 *   met ones, every part of the unit — sized for the class.
 * - poolGroups: the unit's words by part (Big Question, Lesson A, Lesson B, Workbook) with their pages.
 * - poolMeter: how the number of chosen words sits against the class's usual size.
 * - suggestRelations: word families, opposites and same-meaning words for the chosen words, free and offline,
 *   from the word bank itself and a hand-checked list (studio/relation-lexicon.js), limited by the class level.
 * Paid suggestions (Lingo) are never started from here: the screens offer them behind a button. */
import { CPP_WORDBANK } from "../coursebook-data.js";
import { LEX_OPPOSITES, LEX_SYNONYMS, LEX_FAMILIES, lexTerms } from "./relation-lexicon.js";
import { relatedTerms } from "./word-scope.js";

export const LEVEL_ORDER = ["A_SENIOR", "B_SENIOR", "C_SENIOR", "D_SENIOR", "E_SENIOR"];
/** Words a class usually works with per unit [min, max] (as Worksheets → Step 1 aims). */
export const POOL_TARGETS = { A_SENIOR: [10, 12], B_SENIOR: [12, 15], C_SENIOR: [16, 18], D_SENIOR: [18, 20], E_SENIOR: [20, 24] };
/** Lingo's pick size per class. */
export const PICK_SIZE = { A_SENIOR: 12, B_SENIOR: 15, C_SENIOR: 18, D_SENIOR: 20, E_SENIOR: 22 };
/** The book a class usually studies (A → Primary Path 1 …); D and E go beyond the series. */
const LEVEL_BOOK = { A_SENIOR: 1, B_SENIOR: 2, C_SENIOR: 3, D_SENIOR: 4, E_SENIOR: 5 };
/** How many related words of each kind to suggest per word. */
const REL_PER_KIND = { A_SENIOR: 1, B_SENIOR: 2, C_SENIOR: 2, D_SENIOR: 3, E_SENIOR: 3 };

export const GROUPS = ["BQ", "A", "B", "WB", "EXTRA"];
export const GROUP_LABEL = { BQ: "Big Question", A: "Lesson A", B: "Lesson B", WB: "Workbook", EXTRA: "Extras" };

const key = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
const levelIdx = (levelId) => Math.max(0, LEVEL_ORDER.indexOf(levelId));
const bookNum = (bookId) => Number(String(bookId || "").replace(/\D/g, "")) || 0;
const CONTENT = new Set(["n.", "v.", "adj.", "adv.", "phr. v.", "phr."]);
/** Classroom language the units teach for reading and writing tasks (heading, paragraph …): useful, but a
 *  vocabulary sheet starts from the unit's topic words. */
const CLASSROOM = new Set(["paragraph", "heading", "text", "section", "sentence", "discussion", "presentation", "oracy", "predict",
  "ground rules", "descriptive", "summary", "summarize", "title", "caption", "label", "underline", "unscramble", "rhyme", "rhyming",
  "conclusion", "introduction", "fact", "opinion", "fiction", "nonfiction", "character", "setting", "plot", "event", "sequence",
  "detail", "main idea", "clarification", "punctuation", "noun", "verb", "adjective", "adverb", "skim", "scan", "retell", "brainstorm",
  "countable", "uncountable", "affirmative", "negative", "interrogative", "exclamatory", "corresponding", "follow-up", "pronoun", "prefix", "suffix"]);
export const isClassroomWord = (w) => CLASSROOM.has(key(w?.english));

/** The part of the unit a word-bank entry is printed in. */
export function groupOf(entry) {
  if (entry?.source === "wb" || entry?.section === "WB") return "WB";
  return ["BQ", "A", "B"].includes(entry?.section) ? entry.section : "EXTRA";
}

/* ── Where each word first appears in the series (book, unit) ─────────────────────────────────────────── */
let firstSeen = null;
let bankWords = null;
function index() {
  if (firstSeen) return;
  firstSeen = new Map();
  bankWords = new Map();
  for (const e of CPP_WORDBANK) {
    const k = key(e.english);
    if (!k || e.type === "title") continue;
    const at = bookNum(e.bookId) * 100 + (Number(e.unit) || 0);
    const prev = firstSeen.get(k);
    if (!prev || at < prev.at) firstSeen.set(k, { at, bookId: e.bookId, unit: Number(e.unit) || 0 });
    if (!bankWords.has(k)) bankWords.set(k, { english: e.english, type: e.type || "" });
  }
}
/** { bookId, unit } where the series first teaches a word, or null. */
export function firstMet(english) {
  index();
  const f = firstSeen.get(key(english));
  return f ? { bookId: f.bookId, unit: f.unit } : null;
}

/**
 * How a word suits a class. tags: "phrase" (three words or more, or two for A Senior), "long" (a long single word for
 * a young class), "abstract" (the Greek needs a long explanation), "met" (taught in an earlier unit or book — a review
 * word), "stretch" (the word is heavy for this class). hard: 0 (easy) … 3 (heavy) for this class.
 */
export function wordFit(entry, levelId = "B_SENIOR", { bookId = "", unit = 0 } = {}) {
  const lv = levelIdx(levelId);
  const en = String(entry?.english || "").trim();
  const parts = en.split(/\s+/).filter(Boolean).length;
  const greek = String(entry?.greek || "");
  const tags = [];
  let hard = 0;
  if (parts >= 3 || (parts === 2 && lv === 0 && !/^(phr\. v\.)$/.test(entry?.type || ""))) { tags.push("phrase"); hard += lv <= 1 ? 1 : 0; }
  const longest = Math.max(0, ...en.split(/[\s-]+/).map((w) => w.length));
  if (longest >= [10, 11, 12, 13, 14][lv]) { tags.push("long"); hard += 1; }
  if (/,|\(|ικανότητα|που |όταν /.test(greek) || greek.split(/\s+/).length >= 4) { tags.push("abstract"); hard += lv <= 1 ? 1 : 0; }
  if (/(tion|sion|ment|ity|ance|ence|ous|ive|ical)$/i.test(en) && lv <= 1) hard += 1;
  const met = firstMet(en);
  const here = bookNum(bookId) * 100 + (Number(unit) || 0);
  if (met && here && bookNum(met.bookId) * 100 + met.unit < here) tags.push("met");
  // A word from a book above the class's usual one leans harder (an A class on Primary Path 3).
  if (bookId && bookNum(bookId) > (LEVEL_BOOK[levelId] || 2)) hard += 1;
  if (hard >= 2) tags.push("stretch");
  return { tags, hard: Math.min(3, hard) };
}

/** The usual size of a class's word list, and how the chosen number sits against it. */
export function poolMeter(count, levelId) {
  const [lo, hi] = POOL_TARGETS[levelId] || [12, 15];
  const n = Number(count) || 0;
  const status = n === 0 ? "none" : n < lo ? "few" : n <= hi ? "good" : n <= hi + 6 ? "many" : "lots";
  const text = {
    none: "No words chosen yet",
    few: `A short list — ${lo}–${hi} is usual for this class`,
    good: "A good size for this class",
    many: `A full list — ${lo}–${hi} is usual for this class`,
    lots: "A long list — the class may not learn them all at once",
  }[status];
  return { n, lo, hi, status, text, pct: Math.min(100, Math.round((n / Math.max(hi, 1)) * 100)) };
}

/**
 * Lingo's pick for a class: content words first, the lessons' key words, new words before ones met earlier, easier
 * words for younger classes — taken in turn from every part of the unit so none is skipped. Book order is kept.
 * size defaults to the class's usual size.
 */
export function smartPick(words = [], levelId = "B_SENIOR", { size = 0, keyWords = [], bookId = "", unit = 0 } = {}) {
  const cap = Number(size) || PICK_SIZE[levelId] || 15;
  if (!Array.isArray(words) || !words.length) return [];
  if (words.length <= cap) return [...words];
  const keys = new Set((keyWords || []).map(key));
  const lv = levelIdx(levelId);
  const scored = words.map((w, idx) => {
    const fit = wordFit(w, levelId, { bookId: bookId || w.bookId, unit: unit || w.unit });
    let score = (CONTENT.has(w.type) ? 10 : 0) + (w.source === "wb" || groupOf(w) === "WB" ? 0 : 4) + (keys.has(key(w.english)) ? 5 : 0);
    if (CLASSROOM.has(key(w.english))) score -= 7;
    score -= fit.hard * (lv <= 1 ? 4 : 2);
    if (fit.tags.includes("met")) score -= 2;
    if (/[^a-z' -]/i.test(String(w.english || ""))) score -= 6;
    if (fit.tags.includes("phrase")) score -= lv <= 1 ? 3 : 1;
    if (String(w.english || "").length >= 4) score += 1;
    return { w, idx, score };
  });
  const byGroup = new Map();
  for (const s of [...scored].sort((a, b) => b.score - a.score || a.idx - b.idx)) {
    const g = groupOf(s.w) === "WB" ? `WB-${s.w.wbSubSection || ""}` : groupOf(s.w);
    if (!byGroup.has(g)) byGroup.set(g, []);
    byGroup.get(g).push(s);
  }
  // Parts with more good words give more: a part's share follows its size, but every part gives at least one.
  const queues = [...byGroup.values()];
  const picked = [];
  while (picked.length < cap && queues.some((q) => q.length)) {
    for (const q of queues) {
      if (picked.length >= cap) break;
      if (q.length) picked.push(q.shift());
    }
  }
  return picked.sort((a, b) => a.idx - b.idx).map((x) => x.w);
}

/** The words by part of the unit, in book order, each part with its page span: [{ id, label, words, pages }]. */
export function poolGroups(words = []) {
  const out = new Map();
  for (const w of words) {
    const g = groupOf(w);
    if (!out.has(g)) out.set(g, { id: g, label: GROUP_LABEL[g], words: [], pages: [] });
    const grp = out.get(g);
    grp.words.push(w);
    const p = Number(g === "WB" ? w.wbPage || w.page : w.sbPage || w.page) || 0;
    if (p) grp.pages.push(p);
  }
  return GROUPS.filter((g) => out.has(g)).map((g) => {
    const grp = out.get(g);
    const lo = grp.pages.length ? Math.min(...grp.pages) : 0;
    const hi = grp.pages.length ? Math.max(...grp.pages) : 0;
    return { id: grp.id, label: grp.label, words: grp.words, pages: lo ? (lo === hi ? `${lo}` : `${lo}–${hi}`) : "" };
  });
}

/* ── Word families from the word bank ─────────────────────────────────────────────────────────────────── */
// [suffix, from-types, to-types]: a word of a from-type plus the suffix is a word of a to-type in the same family.
const SUFFIXES = [
  ["er", ["v."], ["n."]], ["or", ["v."], ["n."]], ["ion", ["v."], ["n."]], ["ation", ["v."], ["n."]], ["ment", ["v."], ["n."]],
  ["ance", ["v."], ["n."]], ["ence", ["v."], ["n."]], ["al", ["v.", "n."], ["n.", "adj."]], ["ing", ["v."], ["n.", "adj."]], ["ed", ["v."], ["adj."]],
  ["able", ["v."], ["adj."]], ["ible", ["v."], ["adj."]], ["ive", ["v."], ["adj."]], ["y", ["n."], ["adj."]], ["ful", ["n.", "v."], ["adj."]],
  ["less", ["n."], ["adj."]], ["ous", ["n."], ["adj."]], ["ic", ["n."], ["adj."]], ["ist", ["n."], ["n."]], ["ian", ["n."], ["n."]],
  ["ness", ["adj."], ["n."]], ["ity", ["adj."], ["n."]], ["ly", ["adj."], ["adv."]], ["ly", ["n."], ["adj."]], ["ery", ["n.", "adj."], ["n."]],
];
const PREFIXES = ["un", "dis", "im", "in", "non-"]; // not "re": present → represent is another word
/** Spellings of base + suffix: as is, without a final e, y → i, a doubled last consonant (swim → swimmer). */
function joins(base, suf) {
  const out = new Set([base + suf]);
  if (base.endsWith("e")) out.add(base.slice(0, -1) + suf);
  if (/[^aeiou]y$/.test(base)) out.add(base.slice(0, -1) + "i" + suf);
  if (/[^aeiou][aeiou][bdgmnprt]$/.test(base) && base.length <= 5) out.add(base + base.slice(-1) + suf);
  if (suf === "ation" && base.endsWith("e")) out.add(base.slice(0, -1) + "ation");
  if (suf === "ly" && base.endsWith("le")) out.add(base.slice(0, -1) + "y");
  return [...out];
}
/** Bank words in the same family as a word (one step: a suffix or a prefix away, either way). */
export function bankFamily(english, type = "") {
  index();
  const head = key(english);
  if (!/^[a-z-]+$/.test(head) || head.length < 3) return [];
  const t = String(type || bankWords.get(head)?.type || "");
  const out = new Set();
  const typeOf = (w) => bankWords.get(w)?.type || "";
  for (const [suf, from, to] of SUFFIXES) {
    if (from.includes(t)) for (const c of joins(head, suf)) if (c !== head && bankWords.has(c) && to.includes(typeOf(c))) out.add(c);
    // The other way: the word is the derived one (description ← describe).
    if (to.includes(t) && head.length > suf.length + 2 && head.endsWith(suf)) {
      const stem = head.slice(0, -suf.length);
      for (const base of [stem, `${stem}e`, stem.endsWith("i") ? `${stem.slice(0, -1)}y` : "", /(.)\1$/.test(stem) ? stem.slice(0, -1) : ""]) {
        if (base && base.length >= 3 && base !== head && bankWords.has(base) && from.includes(typeOf(base))) out.add(base);
      }
    }
  }
  for (const p of PREFIXES) {
    if (bankWords.has(p + head) && typeOf(p + head) === t) out.add(p + head);
    if (head.startsWith(p) && head.length - p.length >= 4 && bankWords.has(head.slice(p.length)) && typeOf(head.slice(p.length)) === t) out.add(head.slice(p.length));
  }
  return [...out].map((w) => bankWords.get(w)?.english || w);
}

/** True when a word has, or can be offered, a word family, an opposite or a same-meaning word. */
export function hasRelations(w) {
  if (!w?.english) return false;
  if (w.derivatives || w.antonyms || w.synonyms) return true;
  const k = key(w.english);
  return [LEX_OPPOSITES, LEX_SYNONYMS, LEX_FAMILIES].some((m) => m.has(k) && lexTerms(m, k, w.type).length > 0) || bankFamily(w.english, w.type).length > 0;
}

/**
 * Free suggestions of word families, opposites and same-meaning words for the chosen words, for this class:
 * [{ english, kind: "derivatives"|"antonyms"|"synonyms", term, from: "book"|"bank"|"list", known }]
 * known: the series teaches the term at or before the class's book (safe for the class). Words the word already
 * lists (its bank entry or what the teacher added, in `have`) are left out; so is anything heavy for a young class.
 */
export function suggestRelations(words = [], levelId = "B_SENIOR", { have = {}, bookId = "" } = {}) {
  index();
  const lv = levelIdx(levelId);
  const per = REL_PER_KIND[levelId] || 2;
  const ceiling = Math.max(bookNum(bookId), LEVEL_BOOK[levelId] || 2);
  const knownAt = (t) => {
    const f = firstSeen.get(key(t));
    return f ? bookNum(f.bookId) <= ceiling : null;
  };
  const out = [];
  const seen = new Set();
  for (const w of words) {
    const head = key(w?.english);
    if (!head) continue;
    const already = new Set([head]);
    for (const k of ["derivatives", "antonyms", "synonyms"]) {
      relatedTerms(w?.[k]).forEach((t) => already.add(key(t)));
      (have?.[head]?.[k] || []).forEach((t) => already.add(key(t)));
    }
    const cands = {
      derivatives: [...lexTerms(LEX_FAMILIES, head, w.type).map((t) => [t, "list"]), ...bankFamily(w.english, w.type).map((t) => [t, "bank"])],
      antonyms: lexTerms(LEX_OPPOSITES, head, w.type).map((t) => [t, "list"]),
      synonyms: lexTerms(LEX_SYNONYMS, head, w.type).map((t) => [t, "list"]),
    };
    for (const [kind, list] of Object.entries(cands)) {
      let n = 0;
      for (const [term, from] of list) {
        const k = key(term);
        // father ↔ mother once, not mother ↔ father again, when both are chosen.
        if (n >= per || already.has(k) || seen.has(`${head}|${kind}|${k}`) || (kind !== "derivatives" && seen.has(`${k}|${kind}|${head}`))) continue;
        const known = knownAt(term);
        // Young classes: no long abstract nouns they have never met (exploration, responsibility).
        if (lv <= 1 && known !== true && /(tion|sion|ment|ity|ance|ence)$/.test(k)) continue;
        if (lv === 0 && known === false) continue;
        seen.add(`${head}|${kind}|${k}`);
        already.add(k);
        out.push({ english: w.english, kind, term, from, known: known !== false });
        n += 1;
      }
    }
  }
  return out;
}

/**
 * Lingo requests for a fill of n words (autofillVocabulary, batches of 8). `about`: the usual run, a writing pass
 * and a check per batch. `most`: when answers come back empty or fail the check, each batch can also take a second
 * look, two rounds of picture fixes and a last-gaps pass. Error retries (another model) can add more still.
 */
export function lingoFillRequests(n) {
  const batches = Math.ceil((Number(n) || 0) / 8);
  return { about: batches * 2, most: batches * 6 };
}

/** The usual number of Lingo requests for a fill of n words (an estimate, not a limit: see lingoFillRequests). */
export function relationRequestCount(n) {
  return lingoFillRequests(n).about;
}

/** The cost line for a Lingo fill: an estimate, and plainly that retries can go past it. */
export function lingoRequestText(n) {
  const { about, most } = lingoFillRequests(n);
  if (!about) return "";
  return `About ${about} Lingo ${about === 1 ? "request" : "requests"} (an estimate). If an answer comes back empty or fails the check, Lingo asks again, so it can take more, up to about ${most}`;
}
