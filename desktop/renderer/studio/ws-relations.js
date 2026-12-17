/* Vocab Master — the word families, opposites and synonyms the class learned, for the Worksheet maker (pure).
 * The Test Maker keeps them per word (studio/word-relations.js); the Worksheet maker uses the same map
 * ({ describe: { derivatives: ["description"] } }) and writes it into the word list's own fields (Step 2's Family /
 * Opposite / Synonym columns), so the exercises that need those fields, the prompt, the word check and the smart mix
 * all see them. What the teacher typed is kept apart (state.rel) so it survives the unit's words being loaded again,
 * an AI fill and reopening the unit, and so the exercises can say "the class learned these — used first". */
import { REL_KINDS, relationTerms, relationsOf } from "./word-relations.js";
import { WS_TASKS, wsTaskFit } from "./worksheet-tasks.js";

const KINDS = Object.keys(REL_KINDS);
const key = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
const escHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** The Worksheet exercises each kind feeds, from the library (D02/D10/L07 families, D05/L04 opposites, D06/L03 synonyms). */
export const WS_REL_TASKS = Object.fromEntries(KINDS.map((k) => [k, Object.keys(WS_TASKS).filter((id) => WS_TASKS[id].needs === k)]));
/** The analyzeVocabFeatures flag for each kind. */
export const REL_FEATURE = { derivatives: "hasDerivatives", antonyms: "hasAntonyms", synonyms: "hasSynonyms" };

/** The English words of a word-list field ("competition (n.) - διαγωνισμός, competitor" → competition, competitor). */
export const fieldTerms = (text, english = "") => relationTerms(text, english);

/** A word of the list with the teacher's taught words added to its fields (those already there are not repeated). */
export function mergeTaught(word, rel = {}) {
  const mine = relationsOf(rel, word?.english);
  if (!word || !Object.keys(mine).length) return word;
  const out = { ...word };
  for (const k of KINDS) {
    const have = new Set(fieldTerms(out[k], out.english).map(key));
    const extra = (mine[k] || []).filter((t) => !have.has(key(t)) && have.add(key(t)));
    if (extra.length) out[k] = [String(out[k] || "").trim(), ...extra].filter(Boolean).join(", ");
  }
  return out;
}

/** Take one word off a field ("pull - τραβώ, drag" without "pull" → "drag"). */
export function dropTerm(text, term) {
  return String(text || "").split(/\s*[,;]\s*/).filter((part) => part.trim() && !fieldTerms(part).some((t) => key(t) === key(term))).join(", ");
}

/** The kinds the teacher added something for: { derivatives: 2, antonyms: 1 }. */
export function taughtCounts(rel = {}) {
  const out = {};
  for (const entry of Object.values(rel || {})) for (const k of KINDS) if (entry?.[k]?.length) out[k] = (out[k] || 0) + entry[k].length;
  return out;
}

/** Feature flags for the smart mix: the kinds the class learned ({ hasDerivatives: true }). */
export function taughtFlags(rel = {}) {
  const c = taughtCounts(rel);
  return Object.fromEntries(KINDS.filter((k) => c[k]).map((k) => [REL_FEATURE[k], true]));
}

/**
 * Every pair in the word list, the teacher's first: [{ english, kind, term, mine }]. Words: Step 2's rows (their fields
 * already hold the taught words); mine = the teacher said the class learned it.
 */
export function wordListPairs(words = [], rel = {}) {
  const out = [];
  for (const w of words) {
    if (!String(w?.english || "").trim()) continue;
    const mine = relationsOf(rel, w.english);
    for (const k of KINDS) {
      const own = new Set((mine[k] || []).map(key));
      for (const t of mine[k] || []) out.push({ english: w.english, kind: k, term: t, mine: true });
      for (const t of fieldTerms(w[k], w.english)) if (!own.has(key(t))) out.push({ english: w.english, kind: k, term: t, mine: false });
    }
  }
  return out.sort((a, b) => Number(b.mine) - Number(a.mine));
}

/** How a pair is written: DESCRIBE → description, push ↔ pull, bug = insect. */
export function pairText(p) {
  return p.kind === "derivatives" ? `${p.english.toUpperCase()} → ${p.term}` : `${p.english} ${REL_KINDS[p.kind].sign} ${p.term}`;
}

/**
 * Which exercises a kind goes to for this class: the ones that suit it now (great), and the first class the rest start
 * at. { kind, fits: ["D05", "L04"], later: [{ id, range }] }.
 */
export function relationExercises(kind, levelId) {
  const ids = WS_REL_TASKS[kind] || [];
  const fits = ids.filter((id) => wsTaskFit(id, levelId).fit !== "stretch");
  const later = ids.filter((id) => !fits.includes(id)).map((id) => ({ id, range: wsTaskFit(id, levelId).range }));
  return { kind, fits, later };
}

/**
 * The line an exercise that needs families / opposites / synonyms shows in Step 3 and the library: the pairs it will
 * use, the class's first. "" for other exercises. Escaped HTML.
 */
export function wsRelationNote(id, words = [], rel = {}, { max = 4 } = {}) {
  const kind = WS_TASKS[id]?.needs;
  if (!REL_KINDS[kind]) return "";
  const pairs = wordListPairs(words, rel).filter((p) => p.kind === kind);
  const name = { derivatives: ["word family", "word families"], antonyms: ["opposite", "opposites"], synonyms: ["same-meaning pair", "same-meaning pairs"] }[kind];
  // None: the exercise's own "needs … in your word list" note says it.
  if (!pairs.length) return "";
  const mineN = pairs.filter((p) => p.mine).length;
  const shown = pairs.slice(0, max).map((p) => `<span class="pc-rel${p.mine ? " mine" : ""}">${escHtml(pairText(p))}</span>`).join(" ");
  const more = pairs.length > max ? ` <small>+${pairs.length - max} more</small>` : "";
  const lead = mineN ? `Uses the ${mineN === 1 ? name[0] : name[1]} your class learned first:` : `Uses the ${pairs.length === 1 ? name[0] : name[1]} in your word list:`;
  return `<b>${lead}</b> ${shown}${more}`;
}

/** The kinds of the plan's exercises: { derivatives: ["D02"], antonyms: ["L04"] } (only kinds the plan has). */
export function planRelationKinds(plan = {}) {
  const ids = [...(plan?.dictationTypes || []), ...(plan?.lingoTypes || [])];
  const out = {};
  for (const k of KINDS) {
    const hit = ids.filter((id) => WS_REL_TASKS[k].includes(id));
    if (hit.length) out[k] = hit;
  }
  return out;
}

/**
 * The prompt block for the taught pairs the plan's exercises can use ("" when none): the AI uses them first in
 * those exercises. rel: the teacher's map.
 */
export function taughtPromptBlock(rel = {}, plan = {}) {
  const kinds = planRelationKinds(plan);
  const lines = [];
  for (const [k, ids] of Object.entries(kinds)) {
    const pairs = [];
    for (const [w, entry] of Object.entries(rel || {})) for (const t of entry?.[k] || []) pairs.push(pairText({ english: w, kind: k, term: t }));
    if (!pairs.length) continue;
    const what = { derivatives: "WORD FAMILIES (base → the form the class learned)", antonyms: "OPPOSITES", synonyms: "SAME-MEANING WORDS" }[k];
    lines.push(`- ${what} for ${ids.join(", ")}: ${pairs.join(", ")}`);
  }
  if (!lines.length) return "";
  return `
TAUGHT IN CLASS — the teacher says the class learned these with the unit words. They are in the vocabulary table; in the exercises listed, build items on these pairs FIRST (one item each, as far as the exercise has items), then use the table's other listed pairs:
${lines.join("\n")}`;
}
