/* Vocab Master — application state, derived values and draft persistence. */
import {
  CLASS_PROFILES, CPP_BOOKS, resolveCoursebookId, getCppUnitStructure,
  queryCoursebookWords, selectSmartCoursebookWords, trustedBankEmoji, worksheetMatchesForm, unitIdentity,
} from "../app.js";
import { readJSON, writeJSON } from "./bridge.js";
import { uid, debounce } from "./ui.js";
import { smartPick } from "../studio/word-pool.js";
import { cleanRelations, addRelation, removeRelation } from "../studio/word-relations.js";
import { mergeTaught, dropTerm, fieldTerms } from "../studio/ws-relations.js";

/** Step 3 fine-tuning on the class defaults (app.js normalizeTune / tunedProfile read it). */
const TUNE_START = { items: 0, length: "class", level: "class", extras: 0 };

export const FIELD_KEYS = ["type", "greek", "emojis", "collocation", "derivatives", "synonyms", "antonyms"];
export const FIELD_LABELS = {
  type: "Part of speech", greek: "Greek", emojis: "Emojis", collocation: "Collocation",
  derivatives: "Derivatives", synonyms: "Synonyms", antonyms: "Opposites",
};
export const LEVEL_COLORS = { A_SENIOR: "var(--lvl-a)", B_SENIOR: "var(--lvl-b)", C_SENIOR: "var(--lvl-c)", D_SENIOR: "var(--lvl-d)", E_SENIOR: "var(--lvl-e)" };
export const BOOK_COLORS = { CPP1: "#0fb5a6", CPP2: "#22a75e", CPP3: "#f2780c" };
/** Words a unit aims for, per class. E Senior is open-ended ("20+"); its second number only sizes the meter. */
export const WORD_TARGETS = { A_SENIOR: [10, 12], B_SENIOR: [12, 15], C_SENIOR: [16, 18], D_SENIOR: [18, 20], E_SENIOR: [20, 24] };
const OPEN_TARGET = new Set(["E_SENIOR"]);
export const isOpenTarget = (profileId) => OPEN_TARGET.has(profileId);
/** "10–12", or "20+" for an open-ended class. */
export function targetText(profileId) {
  const t = WORD_TARGETS[profileId];
  return !t ? "" : isOpenTarget(profileId) ? `${t[0]}+` : `${t[0]}–${t[1]}`;
}
/** How many words "Smart pick" loads for a class: the top of its range (22 for the open-ended E Senior). */
export const SMART_PICK = { A_SENIOR: 12, B_SENIOR: 15, C_SENIOR: 18, D_SENIOR: 20, E_SENIOR: 22 };

const DRAFT_KEY = "vm_draft_v2";
const PREFS_KEY = "vm_prefs_v2";

export const state = {
  view: "setup",
  profileId: "",
  source: "cpp",
  cpp: { bookId: "CPP1", unit: 1, pages: "", includeSb: true, includeWb: true, wbScope: "unit", limit: "smart" },
  custom: { bookTitle: "", unit: 1, pages: "" },
  inputMode: "structured",
  words: [],
  fields: { type: true, greek: true, emojis: true, collocation: true, derivatives: false, synonyms: false, antonyms: false },
  freeform: "",
  // Word families, opposites and synonyms the class learned (Step 1), per word: { describe: { derivatives: ["description"] } }.
  rel: {},
  ex: { dictCount: 0, lingoCount: 0, tune: { ...TUNE_START } },
  plan: null,
  data: null,
  sessionId: null,
  preview: { sheet: "lingo", showAnswers: false, density: "standard", textSize: "standard", zoom: "fit", layout: {}, header: {} },
  busy: false,
};

export const prefs = Object.assign(
  { theme: "system", welcomeDismissed: false, sfx: true, tts: true, uiSounds: true, volume: 80, soundQuality: "auto", schoolName: "", pictureStyle: "emoji" },
  readJSON(PREFS_KEY, {}),
);
export function savePrefs() { writeJSON(PREFS_KEY, prefs); }
/** Every sound setting, for configureAudio (games and lessons pass only sfx/tts). */
export const soundPrefs = () => ({ sfx: prefs.sfx, tts: prefs.tts, ui: prefs.uiSounds !== false, volume: (prefs.volume ?? 80) / 100, quality: prefs.soundQuality || "auto" });

/* ── Tiny event bus ──────────────────────────────────────────────── */
const listeners = new Map();
export function on(topic, fn) {
  if (!listeners.has(topic)) listeners.set(topic, new Set());
  listeners.get(topic).add(fn);
}
export function emit(...topics) {
  for (const t of topics) listeners.get(t)?.forEach((fn) => fn());
  listeners.get("*")?.forEach((fn) => fn());
  saveDraft();
}

/* ── Words ───────────────────────────────────────────────────────── */
export function makeWord(data = {}) {
  const w = { id: uid("w"), english: "" };
  FIELD_KEYS.forEach((k) => { w[k] = ""; });
  for (const k of ["english", ...FIELD_KEYS]) {
    const v = data[k];
    if (v == null) continue;
    w[k] = Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x : [x.text, x.type ? `(${x.type})` : "", x.greek ? `- ${x.greek}` : ""].filter(Boolean).join(" "))).join(", ") : String(v).trim();
  }
  // The teacher's own word (Step 1's "Add your own words"): it stays when the unit's words are loaded again.
  if (data.own) w.own = true;
  // The word-bank entry the word came from (Step 1's pool, or the meaning the teacher chose): Step 2's
  // "Meaning from the coursebook" then uses that very sense (toss on Workbook p. 60, not the Student's Book's).
  if (data.bankId) w.bankId = String(data.bankId);
  return w;
}

export const filledWords = () => state.words.filter((w) => w.english.trim());

export function duplicateKeys() {
  const seen = new Map();
  filledWords().forEach((w) => {
    const k = w.english.trim().toLowerCase();
    seen.set(k, (seen.get(k) || 0) + 1);
  });
  return new Set([...seen].filter(([, n]) => n > 1).map(([k]) => k));
}

/* ── Coursebook derived values ───────────────────────────────────── */
export const isCpp = () => state.source === "cpp";
export const unitStructure = () => (isCpp() ? getCppUnitStructure(state.cpp.bookId, state.cpp.unit) : null);

export function bookTitle() {
  return isCpp() ? CPP_BOOKS[state.cpp.bookId]?.title || "" : state.custom.bookTitle.trim();
}
export function unitNumber() {
  return isCpp() ? state.cpp.unit : state.custom.unit;
}
/** Page range as shown on worksheets. A CPP "full unit" uses the unit's Student's Book span. */
export function pageRange() {
  if (isCpp()) return state.cpp.pages.trim() || unitStructure()?.sections[0].pageRange || "";
  return state.custom.pages.trim();
}

export function coursebookQuery(overrides = {}) {
  if (!isCpp()) return null;
  const c = state.cpp;
  return queryCoursebookWords({
    bookId: c.bookId, unit: c.unit, pageRange: c.pages,
    includeSb: c.includeSb, includeWb: c.includeWb, wbScope: c.wbScope,    ...overrides,
  });
}

/** The lessons' key words per unit ("CPP2-4" → ["museum", …]), loaded by Step 1 for Lingo's pick. */
export const poolKeyWords = new Map();

export function pickFromQuery(query, limit = state.cpp.limit) {
  if (!query?.words?.length) return [];
  if (limit === "0") return [...query.words];
  if (limit === "smart") {
    const n = SMART_PICK[state.profileId] || 15;
    if (query.hasPageFilter && query.words.length <= Math.max(24, n)) return [...query.words];
    // For the class: content and key words first, easier words for younger classes, every part of the unit.
    return state.profileId ? smartPick(query.words, state.profileId, { size: n, bookId: query.bookId, unit: query.unit, keyWords: poolKeyWords.get(`${query.bookId}-${query.unit}`) || [] }) : selectSmartCoursebookWords(query.words, n);
  }
  return selectSmartCoursebookWords(query.words, Number(limit) || 15);
}

export function coursebookEntryToWord(entry) {
  // A word that brings its family, opposites or synonyms from the bank shows those columns (like a pasted list).
  ["derivatives", "synonyms", "antonyms"].forEach((k) => { if (entry[k]) state.fields[k] = true; });
  return withTaught(makeWord({
    english: entry.english, type: entry.type, greek: entry.greek, bankId: entry.id,
    // The word bank reuses one emoji for dozens of unrelated words: only the specific ones are kept, AI picks the rest.
    emojis: trustedBankEmoji(entry),
    collocation: entry.collocation,
    derivatives: entry.derivatives, synonyms: entry.synonyms, antonyms: entry.antonyms,
  }));
}

/* ── Taught families, opposites and synonyms ─────────────────────── */
const REL_FIELDS = ["derivatives", "synonyms", "antonyms"];
/** A word with what the class learned for it added to its fields (and those columns shown). */
export function withTaught(w) {
  const out = mergeTaught(w, state.rel);
  if (out !== w) REL_FIELDS.forEach((k) => { if (out[k] !== w[k]) state.fields[k] = true; });
  return out;
}
/** Put the taught words back into every word of the list (after an AI fill, a paste or a reload). */
export function reapplyTaught() {
  state.words = state.words.map((w) => (w.english.trim() ? withTaught(w) : w));
}
/** The class learned this with a word: keep it, and write it into the word's field. Returns how many words were new. */
export function addTaught(english, kind, text, bank = {}) {
  const before = JSON.stringify(state.rel);
  state.rel = addRelation(state.rel, english, kind, text, bank);
  if (JSON.stringify(state.rel) === before) {
    // Already in the bank's list for that word: show the column, nothing new to keep.
    state.fields[kind] = true;
    return 0;
  }
  reapplyTaught();
  state.fields[kind] = true;
  return 1;
}
/** Take a taught word off (from the kept list and from the word's field). */
export function removeTaught(english, kind, term) {
  state.rel = removeRelation(state.rel, english, kind, term);
  const k = english.trim().toLowerCase();
  state.words = state.words.map((w) => (w.english.trim().toLowerCase() === k ? { ...w, [kind]: dropTerm(w[kind], term) } : w));
}
/** Step 2 edited a word's field by hand: a taught word typed away is no longer kept for it. */
export function syncTaught(w, kind) {
  const mine = state.rel[w.english.trim().toLowerCase()]?.[kind] || [];
  if (!mine.length) return;
  const have = new Set(fieldTerms(w[kind], w.english).map((t) => t.toLowerCase()));
  for (const t of mine) if (!have.has(t.toLowerCase())) state.rel = removeRelation(state.rel, w.english, kind, t);
}
/** The taught words of the words in the list now (a word taken off the list keeps them for when it comes back). */
export function taughtNow() {
  const have = new Set(filledWords().map((w) => w.english.trim().toLowerCase()));
  return Object.fromEntries(Object.entries(state.rel).filter(([w]) => have.has(w)));
}

/* ── Engine form ─────────────────────────────────────────────────── */
export function readWordRow(w) {
  const row = { english: w.english.trim(), fieldToggles: { ...state.fields } };
  FIELD_KEYS.forEach((k) => { row[k] = state.fields[k] ? String(w[k] || "").trim() : ""; });
  return row;
}

export function buildForm() {
  const rows = filledWords().map(readWordRow);
  return {
    bookTitle: bookTitle(),
    unit: String(unitNumber() || ""),
    pageRange: pageRange(),
    classProfile: state.profileId,
    inputMode: state.inputMode,
    vocabRows: rows,
    freeform: state.freeform.trim(),
    teacherHints: rows
      .filter((r) => r.derivatives || r.synonyms || r.antonyms)
      .map((r) => ({ english: r.english, derivatives: r.derivatives, synonyms: r.synonyms, antonyms: r.antonyms })),
    // Only the kinds whose column is on: a column the teacher turned off is not used on the sheets.
    taughtRelations: cleanRelations(Object.fromEntries(Object.entries(taughtNow()).map(([w, e]) => [w, Object.fromEntries(Object.entries(e).filter(([k]) => state.fields[k]))]))),
  };
}

/** Restore UI state from a saved engine form (+ plan). */
export function applyForm(form = {}, plan = null) {
  state.profileId = CLASS_PROFILES[form.classProfile] ? form.classProfile : state.profileId;
  const bookId = resolveCoursebookId(form.bookTitle || "");
  const unit = Number.parseInt(form.unit, 10) || 1;
  if (bookId) {
    state.source = "cpp";
    state.cpp.bookId = bookId;
    state.cpp.unit = Math.min(9, Math.max(1, unit));
    const full = getCppUnitStructure(bookId, state.cpp.unit)?.sections[0].pageRange || "";
    const pr = String(form.pageRange || "").trim();
    state.cpp.pages = pr && pr.replace(/[–—−]/g, "-") !== full.replace(/[–—−]/g, "-") ? pr : "";
  } else {
    state.source = "custom";
    state.custom = { bookTitle: form.bookTitle || "", unit, pages: form.pageRange || "" };
  }
  state.inputMode = form.inputMode === "freeform" ? "freeform" : "structured";
  state.freeform = form.freeform || "";
  const rows = Array.isArray(form.vocabRows) ? form.vocabRows : [];
  state.words = rows.map((r) => makeWord(r));
  state.rel = cleanRelations(form.taughtRelations);
  if (rows.length) {
    const fields = {};
    FIELD_KEYS.forEach((k) => {
      fields[k] = rows.some((r) => (r.fieldToggles ? r.fieldToggles[k] : Boolean(r[k])));
    });
    state.fields = fields;
  }
  if (plan) {
    state.plan = plan;
    state.ex.tune = { ...TUNE_START, ...(plan.tune || {}) };
    // A unit made with one sheet keeps the other one out of new mixes (Step 3's "No Dictation" / "No Lingo Launcher").
    const dict = plan.dictationTypes?.length || 0;
    const lingo = plan.lingoTypes?.length || 0;
    state.ex.dictCount = !dict && lingo ? -1 : Math.max(0, state.ex.dictCount || 0);
    state.ex.lingoCount = !lingo && dict ? -1 : Math.max(0, state.ex.lingoCount || 0);
  }
}

/* ── The open worksheet vs the current selection ─────────────────── */
/** How the open worksheets relate to what is selected now (null when none are open).
 *  The current selection is the single source of truth: stale worksheets are never extended or re-saved under it. */
export function worksheetFreshness() {
  if (!state.data) return null;
  const form = buildForm();
  const meta = state.data.meta || {};
  const unitChanged = isCpp() || resolveCoursebookId(meta.bookTitle || "")
    ? unitIdentity(meta) !== unitIdentity(form)
    : String(meta.unit ?? "") !== String(form.unit ?? "");
  const wordsChanged = !worksheetMatchesForm(state.data, form);
  return { unitChanged, wordsChanged, stale: unitChanged || wordsChanged, label: [meta.bookTitle, meta.unit ? `Unit ${meta.unit}` : ""].filter(Boolean).join(" · ") };
}

/** Put away the open worksheets (they stay in the Library) so nothing of the old unit reaches the new one. */
export function detachWorksheet() {
  if (!state.data) return false;
  state.data = null;
  state.sessionId = null;
  return true;
}

/* ── Draft persistence (survives restarts) ───────────────────────── */
const persistDraft = debounce(() => {
  writeJSON(DRAFT_KEY, {
    v: 2,
    view: state.view,
    profileId: state.profileId,
    source: state.source,
    cpp: state.cpp,
    custom: state.custom,
    inputMode: state.inputMode,
    words: state.words,
    fields: state.fields,
    rel: state.rel,
    freeform: state.freeform,
    ex: state.ex,
    plan: state.plan,
    sessionId: state.sessionId,
    preview: state.preview,
  });
}, 400);

export function saveDraft() { persistDraft(); }
export function flushDraft() { persistDraft.flush(); }

export function loadDraft() {
  const d = readJSON(DRAFT_KEY, null);
  if (!d || d.v !== 2) return false;
  for (const k of ["view", "profileId", "source", "inputMode", "freeform", "plan", "sessionId"]) {
    if (d[k] !== undefined) state[k] = d[k];
  }
  Object.assign(state.cpp, d.cpp || {});
  Object.assign(state.custom, d.custom || {});
  Object.assign(state.fields, d.fields || {});
  Object.assign(state.preview, d.preview || {});
  if (d.ex) state.ex = { dictCount: Number(d.ex.dictCount) || 0, lingoCount: Number(d.ex.lingoCount) || 0, tune: { ...TUNE_START, ...(d.ex.tune || {}) } };
  state.words = Array.isArray(d.words) ? d.words.map((w) => ({ ...makeWord(w), id: w.id || uid("w") })) : [];
  state.rel = cleanRelations(d.rel);
  return true;
}

export function resetState() {
  state.view = "setup";
  state.inputMode = "structured";
  state.words = [];
  state.rel = {};
  state.freeform = "";
  state.plan = null;
  state.data = null;
  state.sessionId = null;
  state.cpp.pages = "";
  state.custom.pages = "";
  state.preview.sheet = "lingo";
  Object.assign(state.preview, { layout: {}, header: {}, showAnswers: false, density: "standard", textSize: "standard" });
}
