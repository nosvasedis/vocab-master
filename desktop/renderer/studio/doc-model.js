/* Vocab Master — the printable document model shared by unit tests and dictations (pure).
 * A doc is { kind, meta, sections[] }. Each section is one task (a test part or a dictation) with its
 * items, optional reading passage / listening script / word bank / writing frame, and points.
 * This module turns AI output into clean sections, balances answer keys, builds an A/B version and
 * totals the points. Rendering lives in doc-render.js. */
import { TASKS, SKILLS, tfLabels, rubricFor, partOpts } from "./tasks.js";
import { readingText } from "./reading-texts.js";
import { balancedPositions, binaryBalance } from "./answer-balance.js";
import { fitWordBox, countExtraWords, repeatedAnswers, withExtraWords } from "./word-box.js";
import { containsForm } from "./word-scope.js";
import { scriptKeys, isMark, numberedScript } from "./listening-sync.js";
import { gapFitProblem, passageGapSentence, standardiseBlanks, maskSingleAnswer } from "./gap-fit.js";

/** Letters for options, matching meanings and order boxes: enough for the longest part (12 questions + the example). */
export const LETTERS = "abcdefghijklmnopqrstuvwxyz";

const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const lc = (s) => clean(s).toLowerCase().replace(/[.!?]+$/, "");
const squash = (s) => String(s ?? "").toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9']+/g, " ").trim();

function shuffled(arr, rand = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Canonical two-answer value: 0 = yes / true, 1 = no / false, -1 = neither. */
export function tfValue(answer) {
  const a = lc(answer);
  if (/^(y|yes|t|true|σωστό)$/.test(a)) return 0;
  if (/^(n|no|f|false|λάθος)$/.test(a)) return 1;
  return -1;
}

/** One item, cleaned for its task's answer type. Returns { item, problems[] }. */
export function normalizeItem(raw, task, { levelId, picFor, greekFor } = {}) {
  const t = TASKS[task] || {};
  const problems = [];
  const item = { prompt: clean(raw?.prompt ?? raw?.question ?? raw?.text ?? "") };
  if (t.answer === "choice") {
    let options = (Array.isArray(raw?.options) ? raw.options : []).map(clean).filter(Boolean);
    options = options.filter((o, i) => options.findIndex((x) => lc(x) === lc(o)) === i);
    let answer = clean(raw?.answer);
    let idx = options.findIndex((o) => lc(o) === lc(answer));
    if (idx < 0 && /^[a-h]$/i.test(answer)) idx = LETTERS.indexOf(answer.toLowerCase());
    if (idx < 0 && answer) { options.push(answer); idx = options.length - 1; problems.push("answer was not among the options"); }
    if (options.length < 2) problems.push("needs at least two options");
    item.options = options;
    item.answerIndex = idx;
    item.answer = options[idx] ?? answer;
    if (["V-MC", "V-COLLOC", "V-FAMMC", "G-MC"].includes(task)) {
      item.prompt = standardiseBlanks(item.prompt);
      if (!raw?.byTeacher) item.prompt = maskSingleAnswer(item.prompt, item.answer);
      if (!/_{3,}/.test(item.prompt)) {
        // A space immediately before the final stop marks a lost final blank.
        item.prompt = item.prompt.replace(/\s+([.!?])$/, " ________$1");
        if (!/_{3,}/.test(item.prompt)) problems.push("the sentence needs a ________ gap for the answer");
      }
    }
    if (t.needs?.includes("pictures") && picFor) {
      const pics = options.map((o) => picFor(o));
      if (pics.every(Boolean)) item.optionPics = pics;
      // "Read and tick the picture" is nothing without its pictures.
      else if (task === "V-PICREAD") problems.push("every option must be a word from the picture list (it is printed as a picture)");
    }
  } else if (t.answer === "tf") {
    const v = tfValue(raw?.answer);
    if (v < 0) problems.push("answer must be yes/no or true/false");
    item.answer = tfLabels(levelId)[Math.max(0, v)];
    item.tf = v;
    if (raw?.evidence) item.evidence = clean(raw.evidence);
  } else {
    item.answer = clean(raw?.answer ?? raw?.sample ?? "");
    if (!item.answer && t.answer !== "open" && task !== "R-ORDER") problems.push("missing answer");
  }
  if (task === "V-SPELL" && raw?.jumble) item.jumble = clean(raw.jumble);
  // "Write the English word": the Greek meaning comes from the word list, never from the writer (who writes no Greek).
  // Greek the teacher typed on the paper stays.
  if (task === "V-GREEK") {
    if (!GREEK.test(item.prompt)) item.prompt = greekFor ? greekFor(item.answer) || "" : "";
    if (!item.prompt && item.answer) problems.push(`"${item.answer}" has no Greek meaning in the word list — use a tested word that has one`);
  }
  // "Find the wrong word": one real word in [brackets] that the answer replaces.
  if (task === "V-FIX") {
    const wrong = [...item.prompt.matchAll(/\[([^\]]+)\]/g)].map((m) => clean(m[1]));
    if (wrong.length !== 1) problems.push("the sentence needs exactly one wrong word in [brackets]");
    else if (item.answer && (lc(wrong[0]) === lc(item.answer) || containsForm(wrong[0], item.answer))) problems.push(`the word in brackets ("${wrong[0]}") is already the right word — it must be a wrong word the answer replaces`);
  }
  // "Use the word in a sentence": the model sentence uses the word in CAPITALS.
  if (task === "V-USE") {
    const word = useWord(item.prompt);
    if (!word) problems.push("the prompt needs the word in CAPITALS");
    else if (item.answer && !containsForm(item.answer, word.toLowerCase())) problems.push(`the model sentence doesn't use "${word.toLowerCase()}"`);
  }
  // The teacher’s own letter help for this question (kept while it fits the answer).
  if (LETTER_HELP_TASKS.includes(task)) { const r = cleanReveal(raw?.reveal, item.answer); if (r !== undefined) item.reveal = r; }
  if (task === "V-PIC" && picFor) {
    const p = picFor(item.answer);
    if (p) item.pic = p;
    else problems.push("no picture for this word");
  }
  // "Look and tick or cross": the picture is its own word; the printed word matches it (yes) or not (no).
  if (task === "V-TICK") {
    const word = clean(raw?.picture ?? raw?.pic ?? (item.tf === 0 ? String(item.prompt).replace(/^(an?|the)\s+/i, "") : ""));
    const p = word && picFor ? picFor(word) : null;
    if (word) item.picWord = word;
    if (p) item.pic = p;
    else if (picFor) problems.push("no picture for this word");
    // The key comes from the picture and the word, never from the writer: the same thing → yes, another → no
    // (the writer is given a yes/no order and once keyed "yes" for "happen" under a beehive).
    const shown = clean(item.prompt).replace(/^(an?|the|some)\s+/i, "");
    if (word && shown) {
      const v = sameThing(word, shown) ? 0 : 1;
      if (v !== item.tf) { item.tf = v; item.answer = tfLabels(levelId)[v]; }
      // The word under a picture names a thing children can see — a word with no picture ("happen") can't be one.
      if (v === 1 && picFor && !picFor(shown) && !picFor(singular(shown))) problems.push(`the word under the picture ("${shown}") should name a thing the children can see, like the picture words`);
    }
  }
  return { item, problems };
}

const GREEK = /[\u0370-\u03ff\u1f00-\u1fff]/;

/** The word of a "Use the word in a sentence" prompt: "NOISY — your street" → "NOISY" (the part before the idea). */
export const useWord = (prompt) => clean(String(prompt || "").split(/\s+[—–-]\s+/)[0]).replace(/[.:]+$/, "");

/** "cats" → "cat", "boxes" → "box", "berries" → "berry" (enough to compare a picture's word with a printed one). */
const singular = (w) => {
  const s = clean(w).toLowerCase();
  if (/ies$/.test(s) && s.length > 4) return `${s.slice(0, -3)}y`;
  if (/(?:ch|sh|x|ss|z)es$/.test(s)) return s.slice(0, -2);
  if (/[^s]s$/.test(s) && s.length > 3) return s.slice(0, -1);
  return s;
};
/** Is the printed word the picture's thing? ("a dog" / "dogs" under a dog: yes.) */
export const sameThing = (picWord, printed) => {
  const a = clean(picWord).toLowerCase().replace(/^(an?|the|some)\s+/, "");
  const b = clean(printed).toLowerCase().replace(/^(an?|the|some)\s+/, "").replace(/[.!?]+$/, "");
  return a === b || singular(a) === singular(b);
};

const orderWords = (s) => clean(s).replace(/[.!?]+$/, "").split(/\s*\/\s*|\s+/).filter(Boolean);
const wordBag = (words) => words.map((w) => w.toLowerCase()).sort().join(" ");

/** "Put the words in order": the jumble must hold exactly the answer's words (the AI once gave "a" for "an").
 *  A jumble that doesn't is rebuilt from the answer, never left in answer order. Returns true when it was rebuilt. */
export function repairOrderItem(item, rand = Math.random) {
  const answer = orderWords(item.answer);
  if (answer.length < 2 || wordBag(orderWords(item.prompt)) === wordBag(answer)) return false;
  let jumble = shuffled(answer, rand);
  for (let t = 0; t < 8 && jumble.join(" ") === answer.join(" "); t++) jumble = shuffled(answer, rand);
  item.prompt = jumble.join(" / ");
  return true;
}

/** A word with its letters mixed up ("frog" → "g · o · r · f"), never in the right order. */
/** Are the mixed-up letters exactly the answer's letters? ("o · g · d" for "dog") */
export const sameLetters = (jumble, answer) => {
  const bag = (s) => String(s || "").toLowerCase().replace(/[^a-z]/g, "").split("").sort().join("");
  return !!jumble && bag(jumble) === bag(answer) && bag(answer).length > 0;
};

export function scramble(word, rand = Math.random) {
  const letters = String(word || "").toLowerCase().replace(/[^a-z]/g, "").split("");
  if (letters.length < 2) return letters.join("");
  let out = shuffled(letters, rand);
  for (let t = 0; t < 12 && out.join("") === letters.join(""); t++) out = shuffled(letters, rand);
  return out.join(" · ");
}

/** Tasks whose letter help the app makes (and the teacher can set per question). */
export const LETTER_HELP_TASKS = ["V-DEF", "V-PIC", "V-OPPW", "V-FORM", "V-SPELL", "V-FIX", "V-GREEK"];

/** A question’s letter help: its own choice when the teacher made one, else the part’s. */
function setHint(it, partHint) {
  const h = it.reveal === "none" ? "" : Array.isArray(it.reveal) ? revealHint(it.answer, it.reveal) : partHint;
  if (h) it.hint = h; else delete it.hint;
}

/** Letter help for a word: "first" → "g _ _ _ _ _", "count" → "_ _ _ _ _ _ (6 letters)", "first2", "firstlast", "some" (see revealFor), "none" → "". */
export function letterHint(word, mode) {
  const w = String(word || "").trim();
  if (!w || mode === "none" || !mode) return "";
  const n = w.replace(/[^A-Za-z]/g, "").length;
  const blanks = (s) => s.split(" ").map((part) => part.replace(/[A-Za-z]/g, "_").split("").join(" ")).join("   ");
  if (mode === "first") return `${w[0].toLowerCase()} ${blanks(w.slice(1)).trim()}`.trim();
  if (mode === "count") return `${blanks(w)} (${n} letters)`;
  const shown = revealFor(w, mode);
  return shown ? revealHint(w, shown) : "";
}

/** The positions of the letters in an answer ("ice-cream" → 0,1,2,4,5,…): only letters ever get a box. */
export const letterPositions = (answer) => [...String(answer || "")].map((c, i) => (/[A-Za-z]/.test(c) ? i : -1)).filter((i) => i >= 0);

/**
 * Which letters a kind of help shows, as positions in the answer (null: no letter help). Always leaves at least one
 * letter to write. "first", "first2" (first two), "firstlast", "some" (about a third, spread out so no two shown
 * letters touch, the first one included), "count" (boxes only), "root" (the word in CAPITALS inside the answer —
 * needs the prompt; else the first letter).
 */
export function revealFor(answer, mode, prompt = "") {
  const L = letterPositions(answer);
  if (!L.length || !mode || mode === "none") return null;
  let out;
  if (mode === "count") out = [];
  else if (mode === "first") out = L.slice(0, 1);
  else if (mode === "first2") out = L.slice(0, 2);
  else if (mode === "firstlast") out = L.length > 2 ? [L[0], L.at(-1)] : L.slice(0, 1);
  else if (mode === "some") {
    const k = Math.max(1, Math.round(L.length / 3));
    out = [...new Set(Array.from({ length: k }, (_, j) => L[Math.round((j * (L.length - 1)) / Math.max(k, 2))]))];
  } else if (mode === "root") {
    const base = (String(prompt || "").match(/\(\s*([A-Z][A-Z' -]*?)\s*\)\s*[.?!]?\s*$/) || [])[1];
    const span = base ? rootSpan(answer, base) : null;
    out = span ? L.filter((i) => i >= span[0] && i < span[1]) : L.slice(0, 1);
  } else return null;
  return out.length >= L.length ? out.slice(0, L.length - 1) : out;
}

/** The letter help for the shown positions, in the boxes' shape: "c _ e _ _ _", words three spaces apart. */
export function revealHint(answer, shown = []) {
  const show = new Set(shown);
  const chars = [...String(answer || "").trim()];
  const words = [];
  let cur = [];
  chars.forEach((c, i) => {
    if (/\s/.test(c)) { if (cur.length) words.push(cur); cur = []; return; }
    cur.push(/[A-Za-z]/.test(c) ? (show.has(i) ? c : "_") : c);
  });
  if (cur.length) words.push(cur);
  return words.map((w) => w.join(" ")).join("   ");
}

/**
 * A question's own letter help, chosen by the teacher: "none", or the positions of the letters to show (any letters,
 * not only the first ones; [] = empty boxes only). Kept only while it fits the answer — at least one letter to write.
 */
export function cleanReveal(reveal, answer) {
  if (reveal === "none") return "none";
  if (!Array.isArray(reveal)) return undefined;
  const L = new Set(letterPositions(answer));
  const out = [...new Set(reveal.map(Number).filter((i) => L.has(i)))].sort((a, b) => a - b);
  return L.size && out.length < L.size ? out : undefined;
}

/**
 * Word-family help, made from the answer and the base word in CAPITALS at the end of the prompt: "root" prints the
 * base word inside the answer's letter boxes (SUN → "s u n _ _"; HAPPY → "_ _ h a p p y"), else the first letter;
 * "count" gives the letter count.
 */
export function familyHint(prompt, answer, mode) {
  const w = String(answer || "").trim();
  if (!w || !mode || mode === "none") return "";
  if (mode === "count") return letterHint(w, "count");
  if (mode !== "root") return letterHint(w, mode);
  const base = (String(prompt || "").match(/\(\s*([A-Z][A-Z' -]*?)\s*\)\s*[.?!]?\s*$/) || [])[1];
  const span = base ? rootSpan(w, base) : null;
  if (!span) return letterHint(w, "first");
  const [from, to] = span;
  return w.split("").map((ch, i) => (i >= from && i < to) || !/[A-Za-z]/.test(ch) ? ch.toLowerCase() : "_").join(" ");
}

/**
 * Where the base word shows inside the answer, as [from, to): the whole base (SUN → sunny, HAPPY → unhappy), or its
 * stem when the spelling changes at the end (PRODUCE → produc|tion, AMAZE → amaz|ing, HAPPY → happ|iness) — so every
 * answer of a family gets the same kind of help. null when the base doesn't sit in the answer that way or would
 * leave nothing to write (BREATHE → breath, CREATURE → create): then the first letter is given.
 */
export function rootSpan(answer, base) {
  const w = String(answer || "").toLowerCase();
  const b = String(base || "").toLowerCase().trim();
  if (!w || !b) return null;
  const at = w.indexOf(b);
  if (at >= 0) return b.length < w.length ? [at, at + b.length] : null;
  let k = 0;
  while (k < b.length && k < w.length && b[k] === w[k]) k++;
  return k >= 3 && k >= b.length - 2 && k <= w.length - 2 ? [0, k] : null;
}

/**
 * The letters named in an instruction follow the part's real options: "Choose the right answer: a, b or c."
 * becomes "…a, b, c or d." when the questions have four options (English "or", Greek "ή"; any case, with or
 * without a comma before or). Text without such a list is returned as it is.
 */
const LETTER_LIST = /\b([a-h])\s*,\s*([a-h])(?:\s*,\s*[a-h])*\s*,?\s*(or|ή|ή\s*το)\s+([a-h])\b/gi;
const TWO_LETTERS = /\b(a)\s+(or|ή)\s+(b)\b/gi;
export function fitChoiceLetters(text, n) {
  const count = Math.max(2, Math.min(LETTERS.length, Number(n) || 0));
  if (!text || !n) return text || "";
  const list = (word) => (count === 2 ? `a ${word} b` : `${LETTERS.slice(0, count - 1).split("").join(", ")} ${word} ${LETTERS[count - 1]}`);
  return String(text)
    .replace(LETTER_LIST, (m, a, b, word) => (a.toLowerCase() === "a" ? list(word.toLowerCase().startsWith("ή") ? "ή" : "or") : m))
    .replace(TWO_LETTERS, (m, a, word) => (count === 2 ? m : list(word.toLowerCase() === "ή" ? "ή" : "or")));
}
/** The number of options a choice part offers (the most any question has). */
export const optionCount = (section) => (section?.answerType === "choice" ? Math.max(0, ...[section.example, ...(section.items || [])].filter(Boolean).map((it) => it.options?.length || 0)) : 0);
/** True when a part has a box of words to choose from for its gaps (not a matching list, not a writing word box). */
export const hasWordBox = (section) => !!TASKS[section?.task]?.bank && section.answerType !== "match" && Array.isArray(section.bank) && typeof section.bank[0] === "string";
/** How many words of a part's box fit no gap (the example's word is neither). */
export const boxExtras = (section) => (hasWordBox(section) ? countExtraWords(section.bank, (section.items || []).map((it) => it.answer), section.example?.answer ? [section.example.answer] : []) : 0);
/**
 * Whether a part's example (its solved question 0) is printed on the student's paper. The part's own switch (Step 5,
 * the part's title → Example) wins when the teacher set one; otherwise the test's Examples switch decides. An order
 * task keeps its first event, so its example always shows.
 */
export const showsExample = (section, layout = {}) => !!section?.example && (section.showExample ?? layout.examples !== false);

/**
 * "Put the events in order" as the paper lists it. With the example shown, the first event is written in (✓ 1) above
 * the lettered events. Hidden, it is not given away: it joins the others as one more lettered event (at a fixed place
 * that depends on the text, so the paper, Word file and key agree) and the children number every event.
 * → [{ ...item, letter, first }] (first: the example's event).
 */
export function orderList(section, layout = {}) {
  const items = section?.items || [];
  if (section?.task !== "R-ORDER" || !section.example || showsExample(section, layout)) return items.map((it) => ({ ...it, first: false }));
  let h = 0;
  for (const ch of String(section.example.prompt || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const at = items.length ? 1 + (h % items.length) : 0; // never first: the first event isn't handed over by its place
  const list = [...items];
  list.splice(at, 0, { ...section.example, answer: "1" });
  return list.map((it, i) => ({ ...it, letter: LETTERS[i], first: it === list[at] && i === at }));
}

/**
 * A matching part's list as printed: its meanings with their letters, the letter of each answer, and the example's
 * meaning (selected) when the example is printed. The example's meaning is one of the list only while the example is
 * printed: hidden, it is taken out and the letters run on from A over the rest, in the same order. The stored letters
 * are the shown case, so the doc itself never changes.
 */
export function matchList(section, layout = {}) {
  const exText = section?.example?.answer || null;
  const shown = showsExample(section, layout);
  const answers = new Set((section?.items || []).map((it) => it.answer));
  // A meaning that is also a question's answer stays: the example only shares it.
  const hide = !shown && exText && !answers.has(exText) ? exText : null;
  const defs = (section?.bank || []).filter((b) => b.text !== hide).map((b, i) => ({ letter: LETTERS[i], text: b.text }));
  const letters = new Map(defs.map((d) => [d.text, d.letter]));
  return { defs, letterOf: (text) => letters.get(text) || "", selected: shown ? exText : null };
}

/**
 * A part's instruction (English and Greek) with the letters of its real options, and — for a word box — the line
 * saying how many extra words it has ("There are two extra words you do not need."), counted from the box itself.
 */
/**
 * A sentence starter as printed before its writing line. The AI sometimes writes the gap itself ("I like ________
 * about my town.", "My name is ____."): a gap at the end becomes the writing line (so the paper never shows two
 * lines in a row), gaps inside stay as short gaps, and "..." is one ellipsis.
 */
/**
 * "Finish the sentences": the unit words are already in the starters, so there is no word box — the words are printed
 * in bold inside the starters instead. → [{ text, bold }] pieces of one starter.
 */
export function starterPieces(starter, words = []) {
  const text = starterText(starter);
  const list = [...new Set((words || []).map((w) => clean(w)).filter((w) => w && w.length > 1))].sort((a, b) => b.length - a.length);
  if (!list.length) return [{ text, bold: false }];
  const rx = new RegExp(`\\b(${list.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?:s|es|ed|ing)?\\b`, "gi");
  const out = [];
  let at = 0;
  for (const m of text.matchAll(rx)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index), bold: false });
    out.push({ text: m[0], bold: true });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at), bold: false });
  return out;
}
/** The words printed in bold in a part's starters: its own words and the test's unit words. */
export const starterWords = (section, doc) => [...(section?.bank || []), ...((doc?.focusWords || []).map((w) => w?.english || w))].filter((w) => typeof w === "string");
/**
 * Does a starter get a writing line after it? "always" / "never" (Step 3 "Writing line"); "auto": yes for an open
 * starter ("My best friend is…"), no for a whole sentence with its own gaps ("________ (name) is my ________ (family
 * member)." — the child writes in the gaps).
 */
export function starterHasLine(starter, mode = "auto") {
  if (mode === "always") return true;
  if (mode === "never") return false;
  const s = starterText(starter);
  return !(/_{3,}/.test(s) && /[.!?)]["'’”]?$/.test(s));
}
/** Parts whose word box is not printed: the words are in bold in the sentences ("Finish the sentences"). */
export const boldWordsInstead = (section) => section?.task === "W-SENT";

export function starterText(starter) {
  let s = clean(starter).replace(/\.{3,}/g, "…");
  // Trailing gap (with any full stop, ellipsis or other punctuation after it) → the line after the starter.
  s = s.replace(/\s*_{3,}[\s_.…!?,;:]*$/, "").trim();
  // Gaps inside keep the length they were typed with (the paper draws it).
  return s;
}

export function sectionRubric(section) {
  const n = optionCount(section);
  let en = section?.rubric || "";
  let el = section?.rubricEl || "";
  if (n) { en = fitChoiceLetters(en, n); el = fitChoiceLetters(el, n); }
  // Beginnings and endings: the instruction says how the children answer (letters or lines, Step 3).
  if (section?.task === "V-HALVES") {
    if (section.link === "line") { en = en.replace(/Write the letters?\.?/i, "Draw lines."); el = el.replace(/Γράψε το γράμμα\.?/, "Ένωσε με γραμμές."); }
    else { en = en.replace(/Draw (?:a )?lines?\.?/i, "Write the letter."); el = el.replace(/Ένωσε με γραμμές\.?/, "Γράψε το γράμμα."); }
  }
  if (hasWordBox(section)) {
    const k = boxExtras(section);
    en = withExtraWords(en, k, "en");
    if (el) el = withExtraWords(el, k, "el");
  }
  return { en, el };
}

/**
 * Give every lettered thing its letter again (match meanings, order boxes, picture-dictation pictures).
 * Documents saved when the letters stopped at "h" have empty boxes after it; this fills them. Returns the doc.
 */
export function relabelDoc(doc) {
  const unitTest = doc?.spec?.source?.kind === "unit";
  for (const d of [doc, doc?.versionB].filter(Boolean)) {
    // Unit tests saved with "Primary Path 2 · Unit 4" under the title: the header already shows the book and unit, so it becomes the label.
    if (unitTest && d.meta && !d.meta.label && /^Primary Path \d · Units? /.test(d.meta.subtitle || "")) {
      d.meta.label = d.meta.subtitle;
      d.meta.subtitle = "";
    }
    for (const s of d.sections || []) {
      // Instructions saved before they followed the options ("a, b or c" over four options).
      const r = sectionRubric(s);
      s.rubric = r.en;
      s.rubricEl = r.el;
      // "Look and tick or cross" saved with a key the writer got wrong: yes only when the word is the picture's thing.
      if (s.task === "V-TICK") [s.example, ...(s.items || [])].filter(Boolean).forEach((it) => {
        const shown = clean(it.prompt).replace(/^(an?|the|some)\s+/i, "");
        if (!it.picWord || !shown) return;
        const v = sameThing(it.picWord, shown) ? 0 : 1;
        if (v !== it.tf) { it.tf = v; it.answer = tfLabels(d.meta?.classProfile)[v]; }
      });
      if (s.answerType === "match" && Array.isArray(s.bank) && s.bank.length && typeof s.bank[0] === "object") {
        s.bank.forEach((b, i) => { b.letter = LETTERS[i]; });
        const byText = new Map(s.bank.map((b) => [String(b.text), b.letter]));
        [s.example, ...(s.items || [])].filter(Boolean).forEach((it) => { it.letter = byText.get(String(it.answer)) || ""; });
      } else if (s.task === "R-ORDER") {
        (s.items || []).forEach((it, i) => { it.letter = LETTERS[i]; });
      } else if (Array.isArray(s.pictures) && s.pictures.length) {
        s.pictures.forEach((p, i) => { p.letter = LETTERS[i]; const x = (s.sentences || []).find((y) => y.n === p.n); if (x) x.letter = p.letter; });
      }
    }
  }
  return doc;
}

/**
 * "Put the events in order": the example is event 1 and the items come in text order, so the app numbers them
 * 2, 3, 4… and mixes them up (never left in order). Items that already carry a full set of numbers (an edited part)
 * keep them. Each item gets a letter for the paper.
 */
export function orderEvents(example, items, rand = Math.random) {
  const want = items.map((_, i) => String(i + 2));
  const have = items.map((it) => String(it.answer || "").trim());
  if (example) example.answer = "1";
  let list = items;
  if ([...have].sort().join() !== [...want].sort().join()) {
    items.forEach((it, i) => { it.answer = want[i]; });
    list = shuffled(items, rand);
    for (let t = 0; t < 8 && list.length > 1 && list.every((it, i) => it === items[i]); t++) list = shuffled(items, rand);
  }
  list.forEach((it, i) => { it.n = i + 1; it.letter = LETTERS[i]; });
  if (example) example.letter = "";
  return list;
}

/**
 * A list printed before (a matching part's lettered meanings, a word box) after an edit: what is still in it keeps
 * its place and letter, a new entry takes the place of one that went, and any more are added at the end, mixed.
 */
export function keepLetters(all, before, rand = Math.random) {
  if (!Array.isArray(before) || !before.length) return shuffled(all, rand);
  const now = new Set(all);
  const fresh = shuffled(all.filter((t) => !before.includes(t)), rand);
  const list = before.map((t) => (now.has(t) ? t : fresh.shift())).filter((t) => t !== undefined);
  return [...new Set([...list, ...fresh])];
}

/** Option order that spreads the right answer evenly over a, b, c… across a section (other options keep their order). */
export function balanceChoices(items, rand = Math.random, fixed = null) {
  const idx = items.map((it, i) => (Array.isArray(it.options) && it.answerIndex >= 0 ? i : -1)).filter((i) => i >= 0);
  if (!idx.length) return;
  // Questions already on the paper (or set by the teacher) keep their order: only the others are placed, each where
  // the right answer is least used so far, so an edit never moves the letters of the questions it didn't touch.
  if (fixed?.size) {
    const free = idx.filter((i) => !fixed.has(items[i]));
    if (!free.length) return;
    const k = Math.min(...idx.map((i) => items[i].options.length));
    const used = Array(k).fill(0);
    idx.filter((i) => fixed.has(items[i])).forEach((i) => { if (items[i].answerIndex < k) used[items[i].answerIndex]++; });
    for (const i of free) {
      const it = items[i];
      const low = Math.min(...used);
      const spots = used.map((u, p) => (u === low ? p : -1)).filter((p) => p >= 0);
      const want = spots.includes(it.answerIndex) ? it.answerIndex : spots[Math.floor(rand() * spots.length)];
      used[want]++;
      if (want === it.answerIndex) continue;
      const move = (arr) => { if (!arr) return arr; const a = [...arr]; const [x] = a.splice(it.answerIndex, 1); a.splice(want, 0, x); return a; };
      it.options = move(it.options);
      it.optionPics = move(it.optionPics);
      it.answerIndex = want;
    }
    return;
  }
  const k = Math.min(...idx.map((i) => items[i].options.length));
  const targets = balancedPositions(idx.length, k, rand);
  idx.forEach((i, n) => {
    const it = items[i];
    const want = targets[n] - 1;
    if (want === it.answerIndex || want >= it.options.length) return;
    const move = (arr) => { if (!arr) return arr; const a = [...arr]; const [x] = a.splice(it.answerIndex, 1); a.splice(want, 0, x); return a; };
    it.options = move(it.options);
    it.optionPics = move(it.optionPics);
    it.answerIndex = want;
  });
}

/** How many pictures an open picture task prints (writing story pictures, speaking cards). */
const PICTURES_NEEDED = { "W-PICTURES": 3, "S-PICTURE": 3, "S-STORY": 4, "S-DISCUSS": 5 };

/** A speaking card's name on paper: "Card 2", or "Student A" / "Student B" in a role-play. */
export const speakingCardLabel = (task, i) => (task === "S-ROLE" ? `Student ${i % 2 ? "B" : "A"}` : `Card ${i + 1}`);

/**
 * How a speaking part is laid out (paper, Word, teacher's pack; pure).
 *   kind: "picture" (each card shows its own pictures), "story" (the story card above a picture strip read left to
 *   right), "discuss" (the situation in the middle, the options around it), "question" (the Big Question as a
 *   banner), "role" (Student A and B side by side, one situation a row) or "cards".
 *   lead: the card printed in the part's own shape (story / discuss / question), or null.
 *   cards: the other cards, each { card, index, label, pics }. pictures: pictures shown on no card.
 * Picture cards: a card gets the pictures its title, text or words name; a card naming none gets the next free one;
 * pictures left over go to the cards with the fewest (two at most a card), the rest in a strip.
 */
export function speakingPlan(section) {
  const task = section?.task;
  const pics = (section?.pictures || []).filter((p) => p?.pic);
  const all = (section?.cards || []).map((card, index) => ({ card, index, label: speakingCardLabel(task, index), pics: [] }));
  const leadKind = { "S-STORY": "story", "S-DISCUSS": "discuss", "S-BQ": "question" }[task];
  if (leadKind) {
    const lead = all.shift() || null;
    return { kind: leadKind, lead, cards: all, pictures: pics };
  }
  if (task !== "S-PICTURE") return { kind: task === "S-ROLE" ? "role" : "cards", lead: null, cards: all, pictures: pics };
  const free = new Set(pics);
  const said = all.map(({ card }) => ` ${squash([card.title, card.student, ...(card.keyWords || [])].join(" "))} `);
  pics.forEach((p) => {
    const k = said.findIndex((s) => squash(p.word) && s.includes(` ${squash(p.word)} `));
    if (k >= 0 && all[k].pics.length < 2) { all[k].pics.push(p); free.delete(p); }
  });
  all.forEach((c) => { if (!c.pics.length && free.size) { const p = free.values().next().value; c.pics.push(p); free.delete(p); } });
  for (const p of [...free]) {
    const c = [...all].sort((a, b) => a.pics.length - b.pics.length)[0];
    if (!c || c.pics.length >= 2) break;
    c.pics.push(p);
    free.delete(p);
  }
  all.forEach((c) => c.pics.sort((a, b) => pics.indexOf(a) - pics.indexOf(b)));
  return { kind: "picture", lead: null, cards: all, pictures: pics.filter((p) => free.has(p)) };
}

/** The picture of a word the AI wrote loosely ("Firefighters", "the hospital", { word: "park" }), or "". */
function picForLoose(picFor, w) {
  const word = clean(typeof w === "object" && w ? w.word || w.english || w.name : w).replace(/^(?:a|an|the)\s+/i, "").replace(/[.!?,;:]+$/, "");
  if (!word) return { word: "", pic: "" };
  const lc = word.toLowerCase();
  for (const c of [word, lc, lc.replace(/ies$/, "y"), lc.replace(/(?:ch|sh|s|x|z)es$/, (m) => m.slice(0, -2)), lc.replace(/s$/, "")]) {
    const pic = c ? picFor(c) : "";
    if (pic) return { word: c === word || c === lc ? word : c, pic };
  }
  return { word, pic: "" };
}

/**
 * The pictures of an open task. The AI's own choice first (read leniently); a picture task that came back with too
 * few is topped up with words that have pictures — from its word box, then the words its story or cards mention,
 * then the test's other words — so "Write about the pictures" is never printed without them.
 */
function openPictures(taskId, raw, ctx) {
  const out = [];
  const seen = new Set();
  const add = (w) => {
    const p = picForLoose(ctx.picFor, w);
    if (p.pic && !seen.has(p.pic)) { seen.add(p.pic); out.push(p); }
  };
  (Array.isArray(raw.pictures) ? raw.pictures : typeof raw.pictures === "string" ? raw.pictures.split(/[,;]/) : []).forEach(add);
  const need = PICTURES_NEEDED[taskId] || 0;
  if (!need || out.length >= need) return out;
  const said = squash([raw.prompt, raw.task, ...(Array.isArray(raw.frame) ? raw.frame : []), ...(Array.isArray(raw.sample) ? raw.sample : [raw.sample]),
    ...(Array.isArray(raw.cards) ? raw.cards.flatMap((c) => [c?.title, ...(c?.keyWords || []), c?.model]) : [])].map((x) => String(x || "")).join(" "));
  const mentioned = (w) => squash(w) && ` ${said} `.includes(` ${squash(w)} `);
  const bank = (Array.isArray(raw.bank) ? raw.bank : []).map(clean).filter(Boolean);
  const spare = (ctx.spareWords || []).map(clean).filter(Boolean);
  for (const w of [...bank.filter(mentioned), ...spare.filter(mentioned), ...bank, ...spare]) {
    if (out.length >= need) break;
    add(w);
  }
  return out;
}

/** Parts whose questions are sentences (or a text) with a gap for the answer: checked by studio/gap-fit.js. */
const WORDING_TASKS = new Set(["V-BANK", "V-MC", "V-COLLOC", "V-FAMMC", "V-FORM", "G-MC", "G-FORM", "L-GAP", "L-NOTES", "R-GAP", "R-MCCLOZE", "G-CLOZE"]);

/**
 * A planned section filled with the AI's content.
 * plan: { id, task, items, pointsEach?, points? } · raw: the AI's object for that section.
 * ctx: { levelId, picFor(word) → "@w-…" | "" , greek }
 */
export function normalizeSection(plan, raw = {}, ctx = {}) {
  const task = TASKS[plan.task] || {};
  const problems = [];
  let rawItems = Array.isArray(raw.items) ? raw.items : [];
  // The example sent as item 0 inside the items is the example, not question 1.
  // (Items numbered from 0 next to their own example are questions.)
  const zero = rawItems.find((r) => r && typeof r === "object" && String(r.n ?? "").trim() === "0");
  if (zero && (!raw.example || (plan.items && rawItems.length > plan.items))) { rawItems = rawItems.filter((r) => r !== zero); if (!raw.example) raw = { ...raw, example: zero }; }
  const want = plan.items || rawItems.length;
  let items = [];
  // ctx.keep (a part on the paper checked again): the raw items whose option order stays as it is.
  const kept = new Set();
  for (const r of rawItems) {
    if (items.length >= want) break;
    const { item, problems: p } = normalizeItem(r, plan.task, ctx);
    if (ctx.keep?.has(r)) kept.add(item);
    // (A Greek → English question whose word has no Greek stays, flagged, so the fixer replaces just that one.)
    if (task.answer !== "open" && !item.prompt && !item.options?.length && !item.pic && !(plan.task === "V-GREEK" && item.answer)) continue;
    items.push(item);
    p.forEach((x) => problems.push(`item ${items.length}: ${x}`));
  }
  if (task.answer !== "open" && items.length < want) problems.push(`has ${items.length} of ${want} items`);
  items.forEach((it, i) => { it.n = i + 1; });
  let example = raw.example && task.answer !== "open" ? normalizeItem(raw.example, plan.task, ctx).item : null;
  // "Is the word used correctly?" never goes without its solved example: the task's own one stands in.
  if (!example && plan.task === "V-RIGHT" && task.sample) example = normalizeItem({ prompt: task.sample.q, answer: task.sample.a }, plan.task, ctx).item;
  if (example) example.n = 0;

  const rubric = rubricFor(plan.task, ctx.levelId);
  const opts = partOpts(plan, ctx.levelId);
  // A reading text from the app's own unit texts is printed exactly as written (the AI only writes the questions).
  const given = opts.text ? readingText(opts.text) : null;
  const section = {
    id: plan.id,
    task: plan.task,
    skill: task.skill,
    answerType: task.answer,
    title: `${SKILLS[task.skill]?.label || ""}`,
    rubric: clean(raw.rubric) || rubric.en,
    rubricEl: rubric.el,
    items,
    example,
    passageTitle: given ? given.title : clean(raw.passageTitle),
    passage: given ? given.text : String(raw.passage || "").trim(),
    ...(given ? { textId: given.id } : {}),
    // The rubric is printed, so a narrator reading it aloud ("Teacher: Listen and tick…") is dropped.
    script: (Array.isArray(raw.script) ? raw.script : []).map((l) => ({ speaker: clean(l?.speaker) || "Narrator", text: clean(l?.text) }))
      .filter((l) => l.text && !(/^(teacher|narrator|announcer)$/i.test(l.speaker) && /^(now )?(listen|look|you will hear)\b/i.test(l.text))),
    frame: (Array.isArray(raw.frame) ? raw.frame : []).map(clean).filter(Boolean),
    prompts: (Array.isArray(raw.prompts) ? raw.prompts : []).map(clean).filter(Boolean),
    sample: Array.isArray(raw.sample) ? raw.sample.map(clean).join("\n") : String(raw.sample || "").trim(),
    task_prompt: clean(raw.prompt || raw.task),
    // Speaking: opening questions and the cards students hold (questions, follow-ups and a model answer for the teacher).
    warmup: (Array.isArray(raw.warmup) ? raw.warmup : []).map(clean).filter(Boolean).slice(0, 4),
    cards: (Array.isArray(raw.cards) ? raw.cards : []).map((c) => ({
      title: clean(c?.title), student: clean(c?.student),
      keyWords: (Array.isArray(c?.keyWords) ? c.keyWords : []).map(clean).filter(Boolean).slice(0, 6),
      questions: (Array.isArray(c?.questions) ? c.questions : []).map(clean).filter(Boolean).slice(0, 6),
      followUps: (Array.isArray(c?.followUps) ? c.followUps : []).map(clean).filter(Boolean).slice(0, 3),
      model: Array.isArray(c?.model) ? c.model.map(clean).join(" ") : clean(c?.model),
    })).filter((c) => c.title || c.student || c.questions.length).slice(0, 6),
    pictures: [],
    bank: [],
    plays: opts.plays === 1 ? 1 : 2,
    words: plan.words || null,
  };
  if (ctx.picFor) {
    section.pictures = openPictures(plan.task, raw, ctx);
    const need = PICTURES_NEEDED[plan.task] || 0;
    if (need && section.pictures.length < need) problems.push(`needs ${need} pictures (has ${section.pictures.length}) — use words from the picture list`);
  }

  // Word banks: shuffled, never in answer order. Matching: lettered definitions.
  if (task.answer === "match") {
    // Conversations and missing sentences: the replier's name off the replies, and the extra sentences that fit no gap.
    if (plan.task === "R-CONV") {
      section.replier = clean(raw.replier).replace(/:$/, "");
      const name = section.replier ? new RegExp(`^${section.replier.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*:\\s*`, "i") : null;
      [example, ...items].filter(Boolean).forEach((it) => { if (name) it.answer = it.answer.replace(name, ""); });
    }
    const spare = opts.spare ?? opts.ends;
    if (spare !== undefined) {
      const halves = plan.task === "V-HALVES";
      const taken = new Set([example, ...items].filter(Boolean).map((it) => lc(it.answer)));
      section.extras = (Array.isArray(raw.extras) ? raw.extras : []).map(clean).filter((x) => x && !taken.has(lc(x)) && (taken.add(lc(x)), true)).slice(0, spare);
      if (section.extras.length < spare) problems.push(halves ? `the right column needs ${spare} extra ending${spare > 1 ? "s" : ""} that finish no beginning (has ${section.extras.length})` : `the list needs ${spare} extra sentence${spare > 1 ? "s" : ""} that fit no gap (has ${section.extras.length})`);
      repeatedAnswers(items.map((it) => it.answer)).forEach((r) => problems.push(halves ? `item ${r.n}: same ending as item ${r.first} — each beginning needs its own ending` : `item ${r.n}: same sentence as item ${r.first} — each gap needs its own sentence`));
    }
    if (plan.task === "R-SENT") items.forEach((it) => { if (!new RegExp(`\\(${it.n}\\)\\s*_{3,}`).test(section.passage)) problems.push(`the text is missing the gap (${it.n}) ________`); });
    // The example's meaning is in the list too, so item 0 shows its letter (Cambridge style).
    // A part checked again keeps its letters (ctx.letters: the list as printed); a new meaning goes in at a random place.
    const defs = keepLetters([...new Set([...(example?.answer ? [example.answer] : []), ...items.map((it) => it.answer), ...(section.extras || [])])], ctx.letters);
    section.bank = defs.map((text, i) => ({ letter: LETTERS[i], text }));
    [example, ...items].filter(Boolean).forEach((it) => { it.letter = LETTERS[defs.indexOf(it.answer)] || ""; it.prompt ||= ""; });
  } else if (plan.task === "W-FRAME" && opts.box === "off") {
    section.bank = [];
  } else if (task.answer === "open" && task.skill === "writing" && Array.isArray(raw.bank) && raw.bank.length) {
    // A word box for writing with lots of support.
    section.bank = [...new Set(raw.bank.map(clean).filter(Boolean))].slice(0, 10);
  } else if (task.bank) {
    // One word per gap, plus exactly the extra words the part asks for (Step 3 "Extra words in the box").
    // raw.keepBank: the teacher typed this box on the paper — every word of it stays.
    const answers = items.map((it) => it.answer);
    const box = fitWordBox({
      bank: Array.isArray(raw.bank) ? raw.bank : [], answers, extras: opts.extras, keep: raw.extraWords, spare: ctx.spareWords,
      exclude: example?.answer ? [example.answer] : [], asIs: !!raw.keepBank,
    });
    section.bank = box.words;
    section.extraWords = box.extraWords;
    // Every word of the box is used once, so two gaps can't need the same word.
    repeatedAnswers(answers).forEach((r) => problems.push(`item ${r.n}: same answer as item ${r.first} ("${r.answer}") — each gap needs a different word from the box`));
  }
  if (plan.task === "V-SORT") sortGroups(section, raw, example, items, problems);
  // Settings that change only the paper (Step 3): gap length, writing lines, gap labels, letters or lines to draw.
  if (opts.gaps && opts.gaps !== "auto") section.gapSize = opts.gaps;
  if (opts.line && opts.line !== "auto") section.lineAfter = opts.line;
  if (opts.cues) section.cues = opts.cues;
  if (opts.link) section.link = opts.link;
  if (plan.task === "W-FRAME") section.frame.forEach((f, k) => {
    if (!/_{3,}/.test(f)) problems.push(`sentence ${k + 1} has no gap ________ for the child's own words`);
    else if (opts.cues !== "off" && /_{3,}(?!_|\s*\([^()]{1,32}\))/.test(f)) problems.push(`sentence ${k + 1}: every gap needs its label in brackets right after it, e.g. ________ (name)`);
  });
  if (task.answer === "choice") balanceChoices(items, Math.random, kept);
  if (plan.task === "G-ORDER") [example, ...items].filter(Boolean).forEach((it) => repairOrderItem(it));
  if (plan.task === "R-ORDER") section.items = items = orderEvents(example, items);
  if (task.answer === "choice" || hasWordBox(section)) { const r = sectionRubric(section); section.rubric = r.en; section.rubricEl = r.el; }
  // Letter help, made by the app from the answer (never left to the AI): mixed-up letters, a first letter or a letter count.
  // Unjumble: the mixed-up letters (kept while they are the answer's letters, so a re-check doesn't mix them again),
  // and letter boxes when the part or the question asks for them.
  if (plan.task === "V-SPELL") [example, ...items].filter(Boolean).forEach((it) => {
    if (!sameLetters(it.jumble, it.answer)) it.jumble = scramble(it.answer);
    setHint(it, letterHint(it.answer, opts.hint));
  });
  if (plan.task === "V-FORM") [example, ...items].filter(Boolean).forEach((it) => setHint(it, familyHint(it.prompt, it.answer, opts.family)));
  // Word families and opposites: the answer is never the word in capitals itself.
  if (plan.task === "V-FORM" || plan.task === "V-OPPW") items.forEach((it) => {
    const base = (String(it.prompt || "").match(/\(\s*([A-Z][A-Z' -]*?)\s*\)\s*[.?!]?\s*$/) || [])[1];
    if (base && lc(base) === lc(it.answer)) problems.push(`item ${it.n}: the answer is the word in capitals itself ("${base}")`);
  });
  if (["V-DEF", "V-PIC", "V-OPPW", "V-FIX", "V-GREEK"].includes(plan.task)) {
    const mode = opts.hint;
    [example, ...items].filter(Boolean).forEach((it) => setHint(it, letterHint(it.answer, mode)));
  }

  // Points: one per item; open tasks carry their own total.
  section.pointsEach = task.answer === "open" ? 0 : plan.pointsEach || 1;
  section.points = task.answer === "open" ? plan.points || 10 : items.length * section.pointsEach;

  if (task.needs?.includes("script") && !section.script.length) problems.push("missing the listening script");
  if (task.needs?.includes("passage") && !section.passage) problems.push("missing the reading text");
  if (task.skill === "speaking" && !section.cards.length && !section.prompts.length) problems.push("missing the speaking cards");
  // "Continue the story" needs the story's first lines on the paper — not an instruction ("Continue the story.").
  if (plan.task === "W-STORY" && (!section.task_prompt || /^(?:continue|write|read|finish|now)\b/i.test(section.task_prompt))) {
    if (section.passage) { section.task_prompt = section.passage.replace(/\s+/g, " ").trim(); section.passage = ""; }
    else problems.push("missing the beginning of the story");
  }
  if (task.answer === "tf") {
    const report = binaryBalance("TF", items.map((it) => ({ answer: it.tf === 0 ? "T" : it.tf === 1 ? "F" : "" })));
    if (!report.ok) problems.push(`the answers need a mix of ${tfLabels(ctx.levelId).join(" and ")} (items ${report.flip.map((i) => i + 1).join(", ")} should be "${tfLabels(ctx.levelId)[report.flipTo === "T" ? 0 : 1]}")`);
    // The AI quotes the words that decide each answer; a quote that isn't in the text means the key needs a look.
    const source = squash(`${section.passage} ${section.script.map((l) => l.text).join(" ")}`);
    const unsure = items.filter((it) => it.evidence && !source.includes(squash(it.evidence))).map((it) => it.n);
    if (source && unsure.length) problems.push(`check the answer${unsure.length > 1 ? "s" : ""} to item${unsure.length > 1 ? "s" : ""} ${unsure.join(", ")} against the ${section.script.length ? "script" : "text"}`);
  }
  // The words around each gap must fit its answer ("My ________ works on a farm." → farmer; "a ________" → apple).
  if (WORDING_TASKS.has(plan.task)) items.forEach((it) => {
    const text = /_{3,}/.test(it.prompt || "") ? it.prompt : section.passage ? passageGapSentence(section.passage, it.n) : "";
    const grammar = task.skill === "grammar";
    const p = text ? gapFitProblem(text, it.answer, { vocab: ctx.vocab || [], options: task.answer === "choice" && !grammar ? it.options : [] }) : "";
    if (p) problems.push(`item ${it.n}: ${p}`);
  });
  // The questions the recording was written for (kept through edits; a new script fits every question it has now).
  if (task.skill === "listening" && section.script.length) section.scriptFor = Array.isArray(raw.scriptFor) ? raw.scriptFor : scriptKeys(section);
  section.problems = problems;
  return section;
}

/**
 * "Put the words in groups": the group names (the writer's, in its order, then any group an answer names that it
 * didn't list), each answer written as its group is, and the box of words to sort (shuffled, the example's word too —
 * it is crossed out on the paper, as in Cambridge tasks).
 */
function sortGroups(section, raw, example, items, problems) {
  const groups = [];
  const add = (g) => { const x = clean(g); if (x && !groups.some((y) => lc(y) === lc(x))) groups.push(x); };
  (Array.isArray(raw.groups) ? raw.groups : []).forEach(add);
  [example, ...items].filter(Boolean).forEach((it) => add(it.answer));
  const all = [example, ...items].filter(Boolean);
  all.forEach((it) => { const g = groups.find((y) => lc(y) === lc(it.answer)); if (g) it.answer = g; });
  // Groups no word goes into are dropped (the table would have an empty column).
  section.groups = groups.filter((g) => all.some((it) => it.answer === g));
  if (section.groups.length < 2 || section.groups.length > 4) problems.push(`the words need 2 or 3 groups (there ${section.groups.length === 1 ? "is" : "are"} ${section.groups.length})`);
  for (const g of section.groups) if (items.filter((it) => it.answer === g).length < 2 && items.length >= 4) problems.push(`the group "${g}" needs at least two words`);
  repeatedAnswers(items.map((it) => it.prompt)).forEach((r) => problems.push(`item ${r.n}: "${r.answer}" is already item ${r.first} — every word once`));
  section.bank = shuffled(all.map((it) => it.prompt).filter(Boolean));
}

/**
 * The rows of a "Put the words in groups" table: as many as the biggest group (so the table gives nothing away) —
 * counting the example's word only while the example is printed.
 */
export const sortRows = (section, layout = {}) => {
  const ex = showsExample(section, layout) ? section.example : null;
  return Math.max(1, ...(section?.groups || []).map((g) => [ex, ...(section.items || [])].filter((it) => it?.answer === g).length));
};

/**
 * The box of words to sort, as printed: [{ word, done }]. While the example is printed its word is in the box,
 * crossed out (it is already in the table, as in Cambridge tasks); hidden, the example is not on the paper at all,
 * so its word is left out of the box too — never a crossed-out word with no example to explain it.
 */
export function sortBank(section, layout = {}) {
  const exWord = section?.example?.prompt || "";
  const shown = showsExample(section, layout);
  let met = false;
  return (section?.bank || []).flatMap((w) => {
    if (exWord && !met && w === exWord) { met = true; return shown ? [{ word: w, done: true }] : []; }
    return [{ word: w, done: false }];
  });
}

/**
 * A text with the example's gap "(0) ________" (gap-fill and missing-sentence texts): what stands in that gap.
 * While the example is printed it is written in, Cambridge style (its word, or the letter of its sentence);
 * hidden, the sentence is simply complete — the example's word or sentence as plain text, no "(0)", no empty line.
 * Returns { shown, text } or null when the text has no example gap or the example has no answer.
 */
export function exampleGapFill(section, layout = {}) {
  const ex = section?.example;
  if (!ex?.answer || !/\(\s*0\s*\)\s*_{3,}/.test(section?.passage || "")) return null;
  const shown = showsExample(section, layout);
  if (!shown) return { shown, text: String(ex.answer) };
  if (section.answerType === "match") return { shown, text: (matchList(section, layout).letterOf(ex.answer) || "").toUpperCase() || String(ex.answer) };
  if (section.answerType === "choice" && Number.isInteger(ex.answerIndex) && ex.options?.[ex.answerIndex]) return { shown, text: ex.options[ex.answerIndex] };
  return { shown, text: String(ex.answer) };
}

/**
 * A listening part's script as played and printed. "Listen for the main idea" (and any numbered recording) has one short recording per question,
 * opened by the narrator ("Example.", "Number 1." …): while the example is hidden from the paper, its recording is
 * left out too, so the children never hear an "Example" they can't see. Other parts keep the whole script (the
 * example's detail is just one more detail, like a distractor).
 */
export function playedScript(section, layout = {}) {
  const script = Array.isArray(section?.script) ? section.script : [];
  if ((section?.task !== "L-GIST" && !numberedScript(script)) || !section.example || showsExample(section, layout)) return script;
  const start = script.findIndex((l) => isMark(l) && /^example\b/i.test(l.text.trim()));
  if (start < 0) return script;
  let end = script.findIndex((l, i) => i > start && isMark(l));
  if (end < 0) end = script.length;
  return [...script.slice(0, start), ...script.slice(end)];
}

/** How own sentences are marked (teacher's pack, paper and Word). */
export const USE_MARKING = (s) => `Any sentence that shows the word's meaning is right — the model is one example. ${s.pointsEach >= 2 ? `${s.pointsEach} points each: 1 for using the word with the right meaning, ${s.pointsEach - 1} for a correct sentence (grammar, spelling).` : "1 point for a correct sentence that shows the meaning."}`;

/** Total points of a doc. */
export function docPoints(doc) {
  return (doc?.sections || []).reduce((sum, s) => sum + (Number(s.points) || 0), 0);
}

/** Answer key lines for a section: [{ n, text }]. layout: the doc's layout (a matching part's letters follow its list). */
export function answerKeyRows(section, layout = {}) {
  // Groups: one row per group with its words.
  if (section.task === "V-SORT") return (section.groups || []).map((g) => ({ n: g, text: (section.items || []).filter((it) => it.answer === g).map((it) => it.prompt).join(", ") }));
  const match = section.answerType === "match" ? matchList(section, layout) : null;
  if (section.task === "R-ORDER") return orderList(section, layout).map((it) => ({ n: (it.letter || "").toUpperCase() || it.n, text: `${it.answer} — ${it.prompt}` }));
  return (section.items || []).map((it) => {
    if (section.task === "V-USE") return { n: it.n, text: `e.g. ${it.answer}` };
    if (section.answerType === "choice") return { n: it.n, text: `${LETTERS[it.answerIndex] ?? "?"}) ${it.answer}` };
    if (match) return { n: it.n, text: `${match.letterOf(it.answer)} — ${it.answer}` };
    if (section.task === "R-ORDER") return { n: (it.letter || "").toUpperCase() || it.n, text: `${it.answer} — ${it.prompt}` };
    return { n: it.n, text: it.answer || "" };
  });
}

/**
 * Version B of a doc for the next desk: items in another order (listening keeps the order of the audio),
 * options moved, word banks reshuffled. Same tasks, same texts, same points.
 */
export function makeVersionB(doc, rand = Math.random, before = null) {
  const b = JSON.parse(JSON.stringify(doc));
  b.meta = { ...b.meta, version: "B" };
  for (const s of b.sections) {
    if (s.answerType === "open" || s.skill === "dictation") continue;
    // before: the version B made earlier. An edit changes only what it touched: the other questions keep their
    // place, their options and the list its letters, so a version B already printed still fits its teacher's pack.
    const old = before?.sections?.find((x) => x.id === s.id && x.task === s.task);
    // A question is found by its prompt (so one whose answer changed keeps its place), or, where prompts repeat (picture
    // questions have none), by prompt, picture and answer; one that can't be told apart is placed afresh.
    const once = (list, k) => list.filter((x) => promptKey(x) === k).length === 1;
    const itemKey = (it) => (old && once(old.items || [], promptKey(it)) && once(s.items, promptKey(it)) ? `p${promptKey(it)}` : `f${fullKey(it)}`);
    const keys = (old?.items || []).map(itemKey);
    const oldAt = new Map(keys.map((k, i) => [k, i]).filter(([k]) => keys.indexOf(k) === keys.lastIndexOf(k) && s.items.filter((it) => itemKey(it) === k).length === 1));
    const oldItem = (it) => (oldAt.has(itemKey(it)) ? old.items[oldAt.get(itemKey(it))] : null);
    // Listening and reading questions follow the order of the audio / text, so only their options move.
    const keepOrder = s.skill === "listening" || s.skill === "reading";
    if (!keepOrder) {
      const known = s.items.filter((it) => oldAt.has(itemKey(it))).sort((x, y) => oldAt.get(itemKey(x)) - oldAt.get(itemKey(y)));
      const list = known.length ? known : shuffled(s.items.filter((it) => !oldAt.has(itemKey(it))), rand);
      if (known.length) for (const it of s.items) if (!oldAt.has(itemKey(it))) list.splice(Math.floor(rand() * (list.length + 1)), 0, it);
      s.items = list;
      s.items.forEach((it, i) => { it.n = i + 1; });
    }
    if (s.answerType === "choice") {
      const fixed = new Set();
      s.items.forEach((it) => {
        const was = oldItem(it);
        const same = was && Array.isArray(was.options) && was.options.length === it.options.length && was.options.every((o) => it.options.includes(o));
        const order = same ? was.options.map((o) => it.options.indexOf(o)) : shuffled(it.options.map((_, i) => i), rand);
        it.options = order.map((i) => it.options[i]);
        if (it.optionPics) it.optionPics = order.map((i) => it.optionPics[i]);
        it.answerIndex = order.indexOf(it.answerIndex);
        if (same) fixed.add(it);
      });
      balanceChoices(s.items, rand, fixed.size ? fixed : null);
    }
    if (s.answerType === "match") {
      const defs = keepLetters(s.bank.map((x) => x.text), old?.answerType === "match" ? (old.bank || []).map((x) => x.text) : null, rand);
      s.bank = defs.map((text, i) => ({ letter: LETTERS[i], text }));
      [s.example, ...s.items].filter(Boolean).forEach((it) => { it.letter = LETTERS[defs.indexOf(it.answer)] || ""; });
    } else if (s.bank?.length) {
      const prev = Array.isArray(old?.bank) && old.bank.every((w) => typeof w === "string") ? old.bank : null;
      s.bank = prev ? keepLetters(s.bank, prev, rand) : shuffled(s.bank, rand);
    }
  }
  return b;
}

/** A question in both versions (version B moves questions and options, never rewrites them): its prompt; all of it. */
const promptKey = (it) => String(it?.prompt || "").trim().toLowerCase();
const fullKey = (it) => JSON.stringify([promptKey(it), it?.picWord || "", String(it?.answer || "").trim().toLowerCase()]);

/** Every problem in a doc, for the quality strip: ["Reading: item 2: …"]. */
export function docProblems(doc) {
  return (doc?.sections || []).flatMap((s) => (s.problems || []).map((p) => `${SKILLS[s.skill]?.label || s.task} (${TASKS[s.task]?.label || s.task}): ${p}`));
}

export const newDocId = (kind) => `${kind}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
