/* Step 2 — Vocabulary studio: editable word rows, AI fill, bulk paste, freeform brief. */
import {
  CLASS_PROFILES, CPP_BOOKS, EXERCISE_LABELS, autofillVocabulary, parseBulkVocabularyText, emojiHead, isJunkBankEmoji,
} from "../../app.js";
import { coursebookSenses, coursebookEntryById, coursebookPlace, normalizePartOfSpeech } from "../../coursebook-data.js";
import { $, esc, icon, plural, toast, openDialog, confirmDialog, segmented, el } from "../ui.js";
import {
  state, emit, on, FIELD_KEYS, FIELD_LABELS, WORD_TARGETS, BOOK_COLORS, targetText, isOpenTarget,
  makeWord, filledWords, duplicateKeys, isCpp, unitStructure, bookTitle, unitNumber, reapplyTaught, syncTaught,
} from "../state.js";
import { getApiKey, isAiReady, chatgptUsageLimited, manageChatGPTUsage } from "../bridge.js";
import { actions } from "../actions.js";
import { loadPoolWords } from "./setup.js";
import { speak } from "../../arcade/audio.js";
import { emojiDrawableCheck } from "../pictures.js";
import { patchChecks } from "./check-list.js";
import { WS_TASKS } from "../../studio/worksheet-tasks.js";
import { lingoRequestText } from "../../studio/word-pool.js";

let modeSeg;
let filling = false;

/** Step 2's columns, in the order the table shows them: the name on screen, what goes in it, and why it matters. */
const COLS = {
  type: { label: "Part of speech", head: "Type", ph: "n. / v.", why: "n., v., adj. beside the word" },
  emojis: { label: "Picture", head: "Pic", ph: "🙂", why: "An emoji beside the word, and picture exercises" },
  greek: { label: "Greek", head: "Greek", ph: "ελληνικά", why: "The meaning in Greek" },
  collocation: { label: "Phrase", head: "Phrase", ph: "a short phrase", why: "A phrase that shows the word in use" },
  derivatives: { label: "Word family", head: "Word family", ph: "e.g. competition (n.)", why: "Word families and word-building exercises" },
  synonyms: { label: "Same meaning", head: "Same meaning", ph: "same meaning", why: "Same-meaning exercises" },
  antonyms: { label: "Opposite", head: "Opposite", ph: "opposite meaning", why: "Opposite exercises" },
};
const COL_ORDER = ["type", "emojis", "greek", "collocation", "derivatives", "synonyms", "antonyms"];
/** Each column's width in the table: [smallest px, share of the room left]. */
const COL_W = { type: [70, 0], emojis: [54, 0], greek: [130, 1.35], collocation: [140, 1.2], derivatives: [150, 1.5], synonyms: [110, 1], antonyms: [110, 1] };
const REL_KEYS = ["derivatives", "synonyms", "antonyms"];
const colLabel = (k) => COLS[k]?.label || FIELD_LABELS[k] || k;
const onCols = () => COL_ORDER.filter((k) => state.fields[k]);

export function initWords() {
  modeSeg = segmented($("modeSeg"), {
    value: state.inputMode,
    onChange: (v) => { state.inputMode = v; emit("words"); },
  });

  $("fieldChips").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-field]");
    if (!chip) return;
    const k = chip.dataset.field;
    state.fields[k] = !state.fields[k];
    emit("words", "fields");
  });

  $("btnAddWord").addEventListener("click", () => addWordAndFocus());
  $("btnAiFill").addEventListener("click", () => fillWithAi(null));
  $("btnBookFill").addEventListener("click", () => fillFromBook());
  $("btnBulk").addEventListener("click", openBulkPaste);
  $("btnSortWords").addEventListener("click", () => {
    const filled = filledWords();
    if (filled.length < 2) return;
    const before = state.words;
    state.words = [...filled].sort((a, b) => a.english.localeCompare(b.english, "en", { sensitivity: "base" }));
    emit("words");
    toast("Sorted A–Z.", "ok", { ms: 2600, actions: [{ label: "Undo", run: () => { state.words = before; emit("words"); } }] });
  });
  $("btnCleanWords").addEventListener("click", cleanEmptyRows);
  $("btnClearWords").addEventListener("click", async () => {
    if (!filledWords().length) return;
    const ok = await confirmDialog({ title: "Clear all words?", body: "Every word in this unit will be removed. You can undo straight after.", okLabel: "Clear words" });
    if (!ok) return;
    const before = state.words;
    state.words = [];
    emit("words");
    toast("All words cleared.", "info", { actions: [{ label: "Undo", run: () => { state.words = before; emit("words"); } }] });
  });

  $("freeform").addEventListener("input", (e) => { state.freeform = e.target.value; emit("wordsMeta"); });
  $("linkedBanner").addEventListener("click", (e) => {
    if (e.target.closest("[data-action=change-unit]")) actions.go("setup");
    if (e.target.closest("[data-action=reload-unit]")) { loadPoolWords({ reason: "Unit words loaded", force: true, dropOwn: true }); emit("words", "setup"); }
  });
  // Lingo's check: its small buttons only do free things (turn a column on, show a word, tidy the list).
  $("wordsChecks").addEventListener("click", (e) => {
    const on = e.target.closest("[data-col-on]");
    if (on) { state.fields[on.dataset.colOn] = true; emit("words", "fields"); return; }
    const show = e.target.closest("[data-show-word]");
    if (show) { focusWord(show.dataset.showWord, show.dataset.showField); return; }
    if (e.target.closest("[data-clean]")) cleanEmptyRows();
    if (e.target.closest("[data-go-plan]")) actions.go("exercises");
    const sense = e.target.closest("[data-sense]");
    if (sense) chooseSense(sense.dataset.senseWord, sense.dataset.sense);
    if (e.target.closest("[data-open-settings]")) actions.openSettings();
  });
  $("fillCost").addEventListener("click", (e) => { if (e.target.closest("[data-open-settings]")) actions.openSettings(); });

  wireList();
  // The table squeezes into a stack of cards when its columns no longer fit side by side.
  if (typeof ResizeObserver === "function") new ResizeObserver(() => fitTable()).observe($("wordSheet"));
  on("words", renderWords);
  on("wordsMeta", scheduleCheck);
  on("fields", renderFieldList);
  on("level", () => { renderStats(); renderCheck(); });
  on("plan", () => { if (state.view === "words") { renderFieldList(); renderCheck(); } });
}

function cleanEmptyRows() {
  const n = state.words.length - filledWords().length;
  if (!n) { toast("No empty rows to remove.", "info", { ms: 2200 }); return; }
  state.words = filledWords();
  emit("words");
  toast(`Removed ${plural(n, "empty row")}.`, "ok", { ms: 2400 });
}

/* ── Rendering ───────────────────────────────────────────────────── */
export function renderWords() {
  modeSeg?.set(state.inputMode);
  const structured = state.inputMode === "structured";
  $("structuredPane").classList.toggle("hidden", !structured);
  $("freeformPane").classList.toggle("hidden", structured);
  $("wordsTools").classList.toggle("hidden", !structured);
  $("wordsSide").classList.toggle("hidden", !structured);
  $("wordsSide").closest(".wst-layout").classList.toggle("wst-solo", !structured);
  if (document.activeElement !== $("freeform")) $("freeform").value = state.freeform;
  $("freeformLevel").textContent = CLASS_PROFILES[state.profileId]?.label || "your class level";
  renderBanner();
  renderFieldList();
  renderList();
  renderStats();
  renderCheck();
}

function renderBanner() {
  const banner = $("linkedBanner");
  const us = unitStructure();
  if (!isCpp() || !us || state.inputMode !== "structured") { banner.classList.add("hidden"); return; }
  banner.classList.remove("hidden");
  const id = state.cpp.bookId;
  banner.innerHTML = `
    <img class="lb-art" src="./assets/art/units/${esc(id)}-U${us.unit}.webp" alt="" loading="lazy" data-hide-on-error />
    <span class="book-cover lb-cover" style="--bk:${BOOK_COLORS[id]}">${esc(id.slice(-1))}</span>
    <div class="lb-text">
      <strong>Unit ${us.unit} · ${esc(us.unitTitle)}</strong>
      <span>${esc(CPP_BOOKS[id].title)} · ${state.cpp.pages ? `pages ${esc(state.cpp.pages)}` : `p. ${us.sbStart}–${us.sbEnd}`} · official words and their Greek</span>
    </div>
    <button type="button" class="btn btn-ghost btn-sm" data-action="reload-unit" data-tip="Load the unit's official list again">${icon("refresh", "i-sm")}<span>${filledWords().length ? "Reset" : "Load words"}</span></button>
    <button type="button" class="btn btn-ghost btn-sm" data-action="change-unit">${icon("book-open", "i-sm")}<span>Change</span></button>`;
}

/** How many filled words have something in a column. */
const filledIn = (k) => filledWords().filter((w) => String(w[k] || "").trim()).length;

/** Exercises in Step 3's plan that read a column ({ antonyms: ["Opposite match"] }). */
function planUses() {
  const out = {};
  for (const id of [...(state.plan?.dictationTypes || []), ...(state.plan?.lingoTypes || [])]) {
    const need = WS_TASKS[id]?.needs;
    if (need && COLS[need]) (out[need] ||= new Set()).add(EXERCISE_LABELS[id] || id);
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v]]));
}

function renderFieldList() {
  const n = filledWords().length;
  const uses = planUses();
  $("fieldChips").innerHTML = COL_ORDER.map((k) => {
    const on = !!state.fields[k];
    const have = filledIn(k);
    const used = uses[k];
    const pct = n ? Math.round((have / n) * 100) : 0;
    return `<button type="button" class="fl-row${on ? " on" : ""}" data-field="${k}" role="switch" aria-checked="${on}">
      <span class="fl-switch" aria-hidden="true"><i></i></span>
      <span class="fl-text"><b>${esc(colLabel(k))}</b><small>${used ? `Step 3 uses it: ${esc(used.slice(0, 2).join(", "))}` : esc(COLS[k].why)}</small></span>
      ${on && n ? `<span class="fl-count${have >= n ? " full" : ""}" title="${have} of ${n} words have it"><i style="--p:${pct}%"></i>${have}/${n}</span>` : ""}
    </button>`;
  }).join("");
}

/** The table's columns for the words: the CSS grid both the head and every row use. */
function gridCols(cols) {
  const parts = ["22px", "26px", "minmax(130px, 1.25fr)"];
  for (const k of cols) {
    const [min, fr] = COL_W[k];
    parts.push(fr ? `minmax(${min}px, ${fr}fr)` : `${min}px`);
  }
  parts.push("auto");
  return parts.join(" ");
}
const tableMin = (cols) => 22 + 26 + 130 + cols.reduce((n, k) => n + COL_W[k][0], 0) + 84 + (cols.length + 3) * 8 + 24;

function fitTable() {
  const sheet = $("wordSheet");
  if (!sheet || !sheet.offsetWidth) return;
  sheet.classList.toggle("stacked", sheet.offsetWidth < tableMin(onCols()));
}

function rowHtml(w, i) {
  const input = (k, extra = "") => {
    const v = String(w[k] ?? "");
    return `<input class="input wr-${k}${v.trim() ? "" : " is-empty"}" data-k="${k}" value="${esc(v)}" title="${esc(v)}" placeholder="${esc(COLS[k].ph)}" aria-label="${esc(colLabel(k))} of word ${i + 1}" ${extra} autocomplete="off" spellcheck="false" />`;
  };
  const cells = onCols().map((k) => `<div class="wr-f ${k}"><label>${esc(COLS[k].head)}</label>${input(k, k === "greek" ? 'lang="el"' : "")}</div>`).join("");
  // Only a row that was not on screen before slides in; a redraw (a column, sort, an added word) leaves the rest still.
  const fresh = !shownRows.has(w.id);
  return `<article class="word-row${fresh ? " wr-new" : ""}" data-id="${esc(w.id)}"${fresh ? ` style="animation-delay:${Math.min(i, 20) * 14}ms"` : ""}>
    <div class="wr-grip" draggable="true" title="Drag to reorder (or Alt + ↑/↓)">${icon("grip", "i-sm")}</div>
    <div class="wr-num">${i + 1}</div>
    <div class="wr-main"><input class="input wr-english" data-k="english" value="${esc(w.english)}" placeholder="English word or phrase" aria-label="Word ${i + 1}" autocomplete="off" spellcheck="false" /></div>
    ${cells}
    <div class="wr-actions">
      <button type="button" class="icon-btn sm" data-act="speak" data-tip="Pronounce" data-tip-pos="left" aria-label="Pronounce">${icon("volume", "i-sm")}</button>
      <button type="button" class="icon-btn sm brand" data-act="fill" data-tip="Remake this word with Lingo · about 2 Lingo requests, more if Lingo has to ask again" data-tip-pos="left" aria-label="Remake this word with Lingo">${icon("sparkles", "i-sm")}</button>
      <button type="button" class="icon-btn sm danger" data-act="remove" data-tip="Remove" data-tip-pos="left" aria-label="Remove word">${icon("trash", "i-sm")}</button>
    </div>
  </article>`;
}

/** The words on screen at the last redraw. */
let shownRows = new Set();

function renderList() {
  if (!state.words.length) state.words.push(makeWord(), makeWord(), makeWord());
  const cols = onCols();
  const sheet = $("wordSheet");
  sheet.style.setProperty("--wl-cols", gridCols(cols));
  $("wordsHead").innerHTML = `<span></span><span>#</span><span>Word</span>${cols.map((k) => `<span>${esc(COLS[k].head)}</span>`).join("")}<span></span>`;
  // Card or table is decided before the rows go in, so they never switch (and transition) right after.
  fitTable();
  $("wordList").innerHTML = state.words.map(rowHtml).join("");
  shownRows = new Set(state.words.map((w) => w.id));
  markDuplicates();
}

function renderStats() {
  const n = filledWords().length;
  const target = WORD_TARGETS[state.profileId];
  if (state.inputMode !== "structured") { $("wordsStats").innerHTML = `<span class="badge brand">${icon("sparkles", "i-xs")}Lingo picks the words</span>`; return; }
  let meter = "";
  if (target) {
    const pct = Math.min(100, Math.round((n / target[1]) * 100));
    const cls = n > target[1] && !isOpenTarget(state.profileId) ? "over" : n >= target[0] ? "ok" : "";
    meter = `<span class="target-meter ${cls}" data-tip="${esc(`Recommended for ${CLASS_PROFILES[state.profileId].label}: ${targetText(state.profileId)} words`)}">
      <span class="tm-bar"><i style="width:${pct}%"></i></span><small>${targetText(state.profileId)} for ${esc(CLASS_PROFILES[state.profileId].label)}</small></span>`;
  }
  $("wordsStats").innerHTML = `<span class="ws-count"><b class="count-big">${n}</b><span>${n === 1 ? "word" : "words"}</span></span>${meter}`;
}

function markDuplicates() {
  const dups = duplicateKeys();
  $("wordList").querySelectorAll(".word-row").forEach((row) => {
    const w = state.words.find((x) => x.id === row.dataset.id);
    row.classList.toggle("dup", !!w && dups.has(w.english.trim().toLowerCase()));
  });
}

/* ── Lingo's check: what the list still needs, in plain words, and what filling it costs ───────────────────── */
let checkQueued = false;
function scheduleCheck() {
  if (checkQueued) return;
  checkQueued = true;
  requestAnimationFrame(() => { checkQueued = false; renderStats(); renderCheck(); renderCounts(); });
}

/** Only the column counts (typing must not redraw the switches under the pointer). */
function renderCounts() {
  const n = filledWords().length;
  $("fieldChips").querySelectorAll(".fl-row").forEach((row) => {
    const c = row.querySelector(".fl-count");
    if (!c || !n) return;
    const have = filledIn(row.dataset.field);
    c.classList.toggle("full", have >= n);
    c.lastChild.textContent = `${have}/${n}`;
    c.querySelector("i")?.style.setProperty("--p", `${Math.round((have / n) * 100)}%`);
  });
}

/** Step 1's book part and pages, used to tell apart two meanings of one word in the unit. */
function bookScope() {
  if (!isCpp()) return null;
  const c = state.cpp;
  return { pageRange: c.pages, includeSb: c.includeSb, includeWb: c.includeWb, wbScope: c.wbScope };
}

/**
 * The coursebook meanings for a Step 2 word. A word that came from the pool (or whose meaning the teacher chose)
 * keeps that very entry. Otherwise: the Part of speech already in the row (seal as n. never gets "σφραγίζω"),
 * then Step 1's book part and pages (toss with "WB 60" → "ανακατεύω (τη σαλάτα)"). Several left → the teacher chooses.
 */
function bookSenses(w) {
  const type = w.type.trim();
  const own = coursebookEntryById(w.bankId);
  if (own && own.english.trim().toLowerCase() === w.english.trim().toLowerCase()
    && (!type || normalizePartOfSpeech(own.type) === normalizePartOfSpeech(type))) return [own];
  return coursebookSenses(w.english, bookTitle(), unitNumber(), { type, scope: bookScope() });
}

/** What the coursebook can put in a word's empty fields without guessing: { type, greek, bankId }. */
function bookFill(w) {
  const senses = bookSenses(w);
  if (!senses.length) return {};
  const out = {};
  const needType = state.fields.type && !w.type.trim();
  const needGreek = state.fields.greek && !w.greek.trim();
  // Two meanings of one Part of speech: the Part of speech is certain, the Greek is the teacher's choice.
  if (needType && senses[0].type && senses.every((e) => normalizePartOfSpeech(e.type) === normalizePartOfSpeech(senses[0].type))) out.type = senses[0].type;
  if (senses.length === 1) {
    if (needGreek && senses[0].greek) out.greek = senses[0].greek;
    if (out.type || out.greek) out.bankId = senses[0].id;
  }
  return out;
}

/** Words the coursebook can give an empty Part of speech or Greek (free, instant). */
function bookFillable() {
  return filledWords().filter((w) => { const f = bookFill(w); return !!(f.type || f.greek); });
}

/** Words with an empty Greek that have more than one coursebook meaning left: the teacher picks one. */
function bookChoices() {
  if (!state.fields.greek) return [];
  return filledWords().filter((w) => !w.greek.trim()).map((w) => ({ w, senses: bookSenses(w) })).filter((x) => x.senses.length > 1);
}

/** The teacher chose one coursebook meaning for a word: its Part of speech (if empty) and Greek go in. */
function chooseSense(wordId, entryId) {
  const w = state.words.find((x) => x.id === wordId);
  const e = coursebookEntryById(entryId);
  if (!w || !e) return;
  const before = state.words.map((x) => ({ ...x }));
  if (state.fields.type && !w.type.trim() && e.type) w.type = e.type;
  w.greek = e.greek;
  w.bankId = e.id;
  emit("words");
  toast(`${w.english}: “${e.greek}” (${coursebookPlace(e)}).`, "ok", { ms: 3200, actions: [{ label: "Undo", run: () => { state.words = before; emit("words"); } }] });
}

/** What Lingo would fill now: the words and how many empty fields. */
function aiPlan() {
  const suspect = suspectEmojiIds();
  const words = filledWords().filter((w) => wordNeedsFill(w, suspect));
  const fields = words.reduce((n, w) => n + FIELD_KEYS.filter((k) => state.fields[k] && (!String(w[k] || "").trim() || (k === "emojis" && suspect.has(w.id)))).length, 0);
  return { words, fields, suspect };
}

function renderCheck() {
  if (state.inputMode !== "structured") return;
  const words = filledWords();
  const n = words.length;
  const items = [];
  // Each line has a key, so typing only changes the lines whose words changed (see patchChecks).
  let auto = 0;
  const add = (tone, html, act = "", key = `${tone}-${auto++}`) => items.push({ key, tone, html: `${icon(tone === "ok" ? "check" : tone === "warn" ? "alert" : "info", "i-sm")}<span>${html}</span>${act}` });
  const target = WORD_TARGETS[state.profileId];
  const cls = CLASS_PROFILES[state.profileId]?.label;
  if (!n) add("info", "Add the unit's words, or load them in Step 1.", "", "count");
  else if (target && cls) {
    if (n < target[0]) add("info", `<b>${n} ${n === 1 ? "word" : "words"}</b> — ${esc(cls)} units usually have ${targetText(state.profileId)}.`, "", "count");
    else if (n > target[1] && !isOpenTarget(state.profileId)) add("warn", `<b>${n} words</b> is a lot for ${esc(cls)} (${targetText(state.profileId)}). The sheets get long.`, "", "count");
    else add("ok", `<b>${n} words</b> — right for ${esc(cls)}.`, "", "count");
  }
  const dups = duplicateKeys();
  if (dups.size) {
    const first = words.find((w) => dups.has(w.english.trim().toLowerCase()));
    add("warn", `${dups.size === 1 ? "One word is" : `${dups.size} words are`} in the list twice.`, `<button type="button" class="wc-act" data-show-word="${esc(first?.id || "")}">Show</button>`, "dups");
  }
  const empty = state.words.length - n;
  if (empty > 1) add("info", `${plural(empty, "empty row")} at the end.`, `<button type="button" class="wc-act" data-clean>Remove</button>`, "empty");
  const { words: todo, fields, suspect } = aiPlan();
  if (n) {
    // The coursebook gives this word two meanings and Step 1's pages don't settle it: ask, never guess.
    const choices = bookChoices();
    for (const { w, senses } of choices.slice(0, 3)) {
      const opts = senses.map((e) => `<button type="button" class="wc-sense" data-sense-word="${esc(w.id)}" data-sense="${esc(e.id)}" title="${esc(e.example || "")}"><b>${esc(e.greek)}</b><small>${esc([e.type, coursebookPlace(e)].filter(Boolean).join(" · "))}</small></button>`).join("");
      add("todo", `<b>${esc(w.english)}</b> has ${senses.length} meanings in the coursebook. Which one?<span class="wc-senses">${opts}</span>`, "", `sense-${w.id}`);
    }
    if (choices.length > 3) add("todo", `…and ${plural(choices.length - 3, "more word")} with two meanings.`, "", "sense-more");
    const missing = onCols().map((k) => [k, words.filter((w) => !String(w[k] || "").trim()).length]).filter(([, m]) => m);
    for (const [k, m] of missing.slice(0, 4)) {
      const first = words.find((w) => !String(w[k] || "").trim());
      add("todo", `<b>${esc(colLabel(k))}</b> missing for ${m === n ? `all ${n} words` : plural(m, "word")}.`, m < n ? `<button type="button" class="wc-act" data-show-word="${esc(first.id)}" data-show-field="${k}">Show</button>` : "", `col-${k}`);
    }
    if (missing.length > 4) add("todo", `…and ${missing.length - 4} more ${missing.length - 4 === 1 ? "column" : "columns"}.`, "", "more");
    if (state.fields.emojis && suspect.size) add("todo", `${plural(suspect.size, "picture")} ${suspect.size === 1 ? "is" : "are"} generic or used twice.`, "", "pics");
    // The plan in Step 3 reads a column that is off or empty: say which exercise, and offer the free part (turning it on).
    const uses = planUses();
    for (const k of REL_KEYS) {
      if (!uses[k]) continue;
      const names = esc(uses[k].slice(0, 2).join(", "));
      if (!state.fields[k]) add("warn", `<b>${names}</b> in Step 3 needs the <b>${esc(colLabel(k))}</b> column.`, `<button type="button" class="wc-act" data-col-on="${k}">Turn on</button>`, `plan-${k}`);
      else if (!filledIn(k)) add("warn", `<b>${names}</b> in Step 3 needs at least one ${esc(colLabel(k).toLowerCase())}.`, "", `plan-${k}`);
    }
    if (!missing.length && !suspect.size && !dups.size && !items.some((x) => x.tone === "warn")) add("ok", "Every column is filled. Ready for the exercises.", `<button type="button" class="wc-act" data-go-plan>Step 3 ${icon("arrow-right", "i-xs")}</button>`, "ready");
  }
  patchChecks($("wordsChecks"), items);

  // The two ways to fill: the coursebook (free) first, then Lingo (paid, only on the button, with its cost).
  const book = bookFillable();
  $("btnBookFill").classList.toggle("hidden", !book.length || filling);
  $("btnBookFill").querySelector("span").textContent = `${book.length === 1 ? "Meaning" : "Meanings"} from the coursebook · ${book.length}`;
  const btn = $("btnAiFill");
  const ready = isAiReady();
  if (!filling) {
    btn.disabled = !todo.length;
    btn.querySelector("span").textContent = !n ? "Fill with Lingo" : todo.length ? `Fill ${plural(fields, "empty field")}` : "Nothing to fill";
  }
  const cost = !todo.length
    ? (n ? `Lingo checked the list: nothing is missing. ✨ on a row remakes one word.` : "")
    : !ready
      ? `Lingo needs an AI service. <button type="button" class="ex-crosslink" data-open-settings>Connect one in Settings</button>`
      : `${plural(todo.length, "word")} · ${lingoRequestText(todo.length)}. Nothing is sent until you press. Your own text stays as it is.`;
  if ($("fillCost").dataset.html !== cost) { $("fillCost").innerHTML = cost; $("fillCost").dataset.html = cost; }
}

/** Scroll to a word (and one of its fields) and put the cursor there. */
function focusWord(id, field = "") {
  const row = $("wordList").querySelector(`[data-id="${CSS.escape(id)}"]`);
  if (!row) return;
  row.scrollIntoView({ block: "center", behavior: "smooth" });
  const inp = row.querySelector(field ? `[data-k="${field}"]` : ".wr-english");
  setTimeout(() => inp?.focus({ preventScroll: true }), 250);
  row.classList.remove("flash");
  void row.offsetWidth;
  row.classList.add("flash");
}

/* ── List interactions ───────────────────────────────────────────── */
const findWord = (row) => state.words.find((w) => w.id === row?.dataset.id);

function addWordAndFocus(afterId = null) {
  const w = makeWord();
  const idx = afterId ? state.words.findIndex((x) => x.id === afterId) : -1;
  if (idx >= 0) state.words.splice(idx + 1, 0, w);
  else state.words.push(w);
  emit("words");
  requestAnimationFrame(() => {
    const row = $("wordList").querySelector(`[data-id="${w.id}"]`);
    row?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    row?.querySelector(".wr-english")?.focus();
  });
}

function moveWord(id, delta) {
  const i = state.words.findIndex((w) => w.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= state.words.length) return;
  [state.words[i], state.words[j]] = [state.words[j], state.words[i]];
  emit("words");
  requestAnimationFrame(() => $("wordList").querySelector(`[data-id="${id}"] .wr-english`)?.focus());
}

function wireList() {
  const list = $("wordList");
  list.addEventListener("input", (e) => {
    const inp = e.target.closest("[data-k]");
    const w = findWord(e.target.closest(".word-row"));
    if (!inp || !w) return;
    w[inp.dataset.k] = inp.value;
    inp.classList.toggle("is-empty", !inp.value.trim());
    if (inp.dataset.k !== "english") inp.title = inp.value;
    if (["derivatives", "synonyms", "antonyms"].includes(inp.dataset.k)) syncTaught(w, inp.dataset.k);
    if (inp.dataset.k === "english") { markDuplicates(); renderStats(); }
    emit("wordsMeta");
  });
  list.addEventListener("keydown", (e) => {
    const row = e.target.closest(".word-row");
    if (!row) return;
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      moveWord(row.dataset.id, e.key === "ArrowUp" ? -1 : 1);
      return;
    }
    if (e.key === "Enter" && e.target.classList.contains("wr-english")) {
      e.preventDefault();
      const next = row.nextElementSibling;
      if (next) next.querySelector(".wr-english")?.focus();
      else addWordAndFocus(row.dataset.id);
    }
  });
  list.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-act]");
    const row = e.target.closest(".word-row");
    const w = findWord(row);
    if (!btn || !w) return;
    if (btn.dataset.act === "speak") {
      if (w.english.trim()) speak(w.english, { force: true });
    } else if (btn.dataset.act === "remove") {
      const i = state.words.indexOf(w);
      row.style.transition = "opacity 160ms, transform 160ms";
      row.style.opacity = "0";
      row.style.transform = "translateX(-12px)";
      setTimeout(() => {
        state.words.splice(i, 1);
        emit("words");
        if (w.english.trim()) {
          toast(`Removed “${w.english}”.`, "info", { ms: 3000, actions: [{ label: "Undo", run: () => { state.words.splice(i, 0, w); emit("words"); } }] });
        }
      }, 150);
    } else if (btn.dataset.act === "fill") {
      fillWithAi([w], { regenerate: true });
    }
  });

  // Drag & drop reordering (grip handle)
  let dragId = null;
  list.addEventListener("dragstart", (e) => {
    const row = e.target.closest(".word-row");
    if (!row) return;
    dragId = row.dataset.id;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", dragId);
    e.dataTransfer.setDragImage(row, 30, 24);
    requestAnimationFrame(() => row.classList.add("dragging"));
  });
  list.addEventListener("dragover", (e) => {
    if (!dragId) return;
    e.preventDefault();
    const row = e.target.closest(".word-row");
    list.querySelectorAll(".drop-before, .drop-after").forEach((r) => r.classList.remove("drop-before", "drop-after"));
    if (!row || row.dataset.id === dragId) return;
    const rect = row.getBoundingClientRect();
    row.classList.add(e.clientY < rect.top + rect.height / 2 ? "drop-before" : "drop-after");
  });
  list.addEventListener("drop", (e) => {
    e.preventDefault();
    const row = list.querySelector(".drop-before, .drop-after");
    if (dragId && row) {
      const from = state.words.findIndex((w) => w.id === dragId);
      const [moved] = state.words.splice(from, 1);
      let to = state.words.findIndex((w) => w.id === row.dataset.id);
      if (row.classList.contains("drop-after")) to += 1;
      state.words.splice(to, 0, moved);
      emit("words");
    }
    dragId = null;
  });
  list.addEventListener("dragend", () => {
    dragId = null;
    list.querySelectorAll(".dragging, .drop-before, .drop-after").forEach((r) => r.classList.remove("dragging", "drop-before", "drop-after"));
  });
}

/* ── AI fill ─────────────────────────────────────────────────────── */
const AI_FIELDS = ["emojis", "collocation", "derivatives", "synonyms", "antonyms"];

/** Words whose picture is the word bank's generic filler, or is already used by an earlier word. */
function suspectEmojiIds() {
  const ids = new Set();
  const seen = new Set();
  for (const w of filledWords()) {
    const k = emojiHead(w.emojis);
    if (!k) continue;
    if (isJunkBankEmoji(w.english, w.emojis) || seen.has(k)) ids.add(w.id);
    else seen.add(k);
  }
  return ids;
}

function wordNeedsFill(w, suspect = suspectEmojiIds()) {
  return FIELD_KEYS.some((k) => state.fields[k] && !String(w[k] || "").trim()) || (state.fields.emojis && suspect.has(w.id));
}

/** Put the coursebook's Part of speech / Greek into these words' empty fields (free). Returns how many it filled. */
function bookInto(words) {
  let n = 0;
  words.forEach((w) => {
    const fill = bookFill(w);
    if (fill.type) { w.type = fill.type; n++; }
    if (fill.greek) { w.greek = fill.greek; n++; }
    if (fill.bankId) w.bankId = fill.bankId;
  });
  return n;
}

/** The free button: meanings from the coursebook only, no AI. */
function fillFromBook() {
  const words = bookFillable();
  if (!words.length) return;
  const before = state.words.map((w) => ({ ...w }));
  const n = bookInto(words);
  emit("words");
  const ask = bookChoices().length;
  toast(`Filled ${plural(n, "field")} from the coursebook.${ask ? ` ${ask === 1 ? "One word has" : `${ask} words have`} two meanings: choose in Lingo's check.` : ""}`, "ok", { ms: 3200, actions: [{ label: "Undo", run: () => { state.words = before; emit("words"); } }] });
}

/**
 * Fill words with AI. `targets` null = every word with an empty enabled field.
 * `regenerate` rewrites the AI fields (Part of speech + Greek stay as sense locks).
 */
export async function fillWithAi(targets, { regenerate = false } = {}) {
  if (filling) return;
  if (!state.profileId) { toast("Choose a class level in Step 1 first.", "warn"); actions.go("setup"); return; }
  let words = (targets || filledWords()).filter((w) => w.english.trim());
  if (!words.length) { toast("Add at least one English word first.", "warn"); return; }
  const suspect = suspectEmojiIds();
  if (!regenerate) words = words.filter((w) => wordNeedsFill(w, suspect));
  if (!words.length) {
    toast("Every column is already filled. Use ✨ on a row to remake one word.", "info");
    return;
  }

  // Free, instant: official coursebook meanings for empty Part of speech / Greek.
  const fromBook = bookInto(words);

  // Only ask the AI about words that still have something to generate.
  const lockedKeys = (w) => {
    const provided = {};
    if (w.type.trim()) provided.type = w.type.trim();
    if (w.greek.trim()) provided.greek = w.greek.trim();
    if (!regenerate) AI_FIELDS.forEach((k) => { if (w[k]?.trim() && !(k === "emojis" && suspect.has(w.id))) provided[k] = w[k].trim(); });
    return provided;
  };
  words = words.filter((w) => {
    const provided = lockedKeys(w);
    return FIELD_KEYS.some((k) => state.fields[k] && !provided[k]);
  });
  if (!words.length) {
    emit("words");
    toast(fromBook ? "Filled meanings from the coursebook." : "Nothing left to fill — turn on more columns (e.g. Phrase) first.", fromBook ? "ok" : "info");
    return;
  }

  const apiKey = getApiKey();
  if (!isAiReady()) {
    if (fromBook) emit("words");
    toast(fromBook ? "Filled meanings from the coursebook. Connect an AI service in Settings for phrases and word families." : "Connect an AI service in Settings to fill words with Lingo.", "warn", {
      actions: [{ label: "Open settings", run: () => actions.openSettings() }],
    });
    return;
  }

  filling = true;
  const ids = new Set(words.map((w) => w.id));
  const rows = [...$("wordList").querySelectorAll(".word-row")].filter((r) => ids.has(r.dataset.id));
  rows.forEach((r) => r.classList.add("filling"));
  $("btnAiFill").classList.add("is-loading");
  $("btnAiFill").disabled = true;
  $("fillProgress").classList.remove("hidden");
  $("btnBookFill").classList.add("hidden");
  $("fillTitle").textContent = `Lingo is writing for ${plural(words.length, "word")}…`;
  $("fillSub").textContent = "Phrases, emojis and word families matched to your class level.";
  actions.setAiState("busy");
  const started = Date.now();
  let stage = "Phrases, emojis and word families matched to your class level.";
  const tick = setInterval(() => {
    $("fillSub").textContent = `${stage.replace(/[.…]+$/, "")} · ${Math.round((Date.now() - started) / 1000)}s`;
  }, 1000);

  try {
    const requests = words.map((w) => ({ english: w.english.trim(), fields: { ...state.fields }, provided: lockedKeys(w) }));
    const emojiDrawable = await emojiDrawableCheck().catch(() => null);
    const fillIds = new Set(words.map((w) => w.id));
    const items = await autofillVocabulary(apiKey, state.profileId, requests, {
      emojiDrawable: emojiDrawable || undefined,
      // Pictures the other words already use — a word must never get the same one.
      siblingEmojis: filledWords().filter((w) => !fillIds.has(w.id)).map((w) => ({ english: w.english, emojis: w.emojis })),
      onStage: (msg) => { stage = msg; },
    });
    words.forEach((w, i) => {
      const item = items?.[i];
      if (!item) return;
      FIELD_KEYS.forEach((k) => {
        if (!state.fields[k]) return;
        const v = String(item[k] ?? "").trim();
        if (!v) return;
        const locked = k === "type" || k === "greek";
        if (locked ? !w[k].trim() : (regenerate || !w[k].trim() || (k === "emojis" && suspect.has(w.id)))) w[k] = v;
      });
    });
    // A remake keeps what the teacher said the class learned (Step 1's word families and opposites).
    reapplyTaught();
    actions.setAiState("on");
    emit("words");
    requestAnimationFrame(() => {
      [...$("wordList").querySelectorAll(".word-row")].filter((r) => ids.has(r.dataset.id)).forEach((r) => {
        r.classList.add("just-filled");
        setTimeout(() => r.classList.remove("just-filled"), 900);
      });
    });
    // Fields the AI says have no genuine answer (e.g. an opposite of "pencil") stay empty on purpose.
    const gaps = Object.entries(items.unavailable || {});
    if (gaps.length) {
      const list = gaps.slice(0, 3).map(([en, keys]) => `${en}: ${keys.map((k) => colLabel(k).toLowerCase()).join(", ")}`).join(" · ");
      toast(`Lingo filled ${plural(words.length, "word")}. No natural answer for ${list}${gaps.length > 3 ? ` (+${gaps.length - 3} more)` : ""}.`, "ok", { ms: 7000 });
    } else {
      toast(`Lingo filled every field for ${plural(words.length, "word")}.`, "ok");
    }
  } catch (err) {
    actions.setAiState("error", err.message);
    toast(err.message || String(err), "error", { actions: chatgptUsageLimited(err) ? [{ label: "Manage usage", run: () => manageChatGPTUsage().catch(() => actions.openSettings()) }] : [] });
    rows.forEach((r) => r.classList.remove("filling"));
  } finally {
    clearInterval(tick);
    filling = false;
    $("btnAiFill").classList.remove("is-loading");
    $("btnAiFill").disabled = false;
    $("fillProgress").classList.add("hidden");
    renderCheck();
  }
}

/* ── Bulk paste ──────────────────────────────────────────────────── */
function openBulkPaste() {
  openDialog({
    title: "Paste a word list",
    subtitle: "One word per line or comma-separated. Parts of speech, Greek and phrases are detected automatically.",
    iconName: "clipboard",
    size: "wide",
    body: `
      <div class="bulk-format">compete (v.) - συναγωνίζομαι | compete in a race &gt; competition (n.) ≈ contest ≠ give up</div>
      <textarea class="textarea" id="bulkText" rows="8" placeholder="1. explore (v.) - εξερευνώ | explore a cave&#10;2. equipment (n.) - εξοπλισμός&#10;3. exhausted (adj.) ≈ tired ≠ energetic&#10;rescue, brave, cliff" autofocus></textarea>
      <div class="bulk-preview" id="bulkPreview"><span class="hint">Your words will appear here as you paste…</span></div>`,
    foot: `
      <label class="switch"><input type="checkbox" id="bulkReplace" /><span class="track"></span><span>Replace current words</span></label>
      <span class="spacer"></span>
      <button type="button" class="btn btn-secondary" data-close>Cancel</button>
      <button type="button" class="btn btn-primary" id="bulkImport" disabled>Add words</button>`,
    onMount(root, close) {
      const text = root.querySelector("#bulkText");
      const preview = root.querySelector("#bulkPreview");
      const go = root.querySelector("#bulkImport");
      let parsed = [];
      const update = () => {
        parsed = parseBulkVocabularyText(text.value);
        go.disabled = !parsed.length;
        go.textContent = parsed.length ? `Add ${plural(parsed.length, "word")}` : "Add words";
        preview.innerHTML = parsed.length
          ? parsed.slice(0, 60).map((p) => `<span class="bp-word"><b>${esc(p.english)}</b>${p.type ? `<small>${esc(p.type)}</small>` : ""}${p.greek ? `<small lang="el">${esc(p.greek)}</small>` : ""}</span>`).join("") + (parsed.length > 60 ? `<span class="hint">+${parsed.length - 60} more</span>` : "")
          : `<span class="hint">Your words will appear here as you paste…</span>`;
      };
      text.addEventListener("input", update);
      text.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); if (parsed.length) go.click(); } });
      go.addEventListener("click", () => {
        const replace = root.querySelector("#bulkReplace").checked;
        const incoming = parsed.map((p) => makeWord(p));
        incoming.forEach((w) => {
          FIELD_KEYS.forEach((k) => { if (w[k] && ["derivatives", "synonyms", "antonyms"].includes(k)) state.fields[k] = true; });
        });
        state.words = replace ? incoming : [...filledWords(), ...incoming];
        reapplyTaught();
        emit("words", "fields");
        close();
        toast(`Added ${plural(incoming.length, "word")}.`, "ok");
      });
    },
  });
}
