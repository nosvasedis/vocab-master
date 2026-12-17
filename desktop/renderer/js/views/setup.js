/* Step 1 — class level, coursebook/unit and the coursebook word pool. */
import {
  CLASS_PROFILES, CPP_BOOKS, BOOK_PRESETS, inferUnitFromPages, getAllSavedSessions, lookupCoursebookWord,
} from "../../app.js";
import { $, $$, esc, icon, plural, debounce, toast } from "../ui.js";
import {
  state, emit, on, prefs, savePrefs, LEVEL_COLORS, BOOK_COLORS, WORD_TARGETS, targetText,
  unitStructure, coursebookQuery, pickFromQuery, coursebookEntryToWord, isCpp, makeWord, filledWords, poolKeyWords,
} from "../state.js";
import { segmented } from "../ui.js";
import { parseOwnWords } from "../../studio/own-words.js";
import { smartPick, hasRelations } from "../../studio/word-pool.js";
import { barHtml, groupsHtml, groupWords, legendHtml } from "../word-pool-ui.js";
import { morphInto, loadLessonJson } from "./studio-common.js";

let sourceSeg;
let lastQuery = null;
let loadToastDismiss = null;
/** How the pool is shown (not saved): which words, the search, the parts showing all their words or folded away. */
const poolView = { show: "all", query: "", open: new Set(), folded: new Set() };
const LIMITS = ["smart", "10", "15", "20", "0"];

export function initSetup() {
  renderLevels();
  renderBooks();

  sourceSeg = segmented($("sourceSeg"), {
    value: state.source,
    onChange: (v) => {
      state.source = v;
      if (v === "cpp") loadPoolWords({ reason: "Switched to Cambridge Primary Path" });
      emit("setup", "words");
    },
  });

  $("levelGrid").addEventListener("click", (e) => {
    const card = e.target.closest("[data-level]");
    if (!card) return;
    if (state.profileId === card.dataset.level) return;
    state.profileId = card.dataset.level;
    resizeSmartPick();
    emit("setup", "level");
  });
  $("levelGrid").addEventListener("keydown", (e) => {
    if (!["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(e.key)) return;
    const ids = Object.keys(CLASS_PROFILES);
    const i = Math.max(0, ids.indexOf(state.profileId));
    const next = ids[(i + (e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : ids.length - 1)) % ids.length];
    state.profileId = next;
    resizeSmartPick();
    emit("setup", "level");
    $("levelGrid").querySelector(`[data-level="${next}"]`)?.focus();
    e.preventDefault();
  });

  $("bookGrid").addEventListener("click", (e) => {
    const card = e.target.closest("[data-book]");
    if (!card || card.dataset.book === state.cpp.bookId) return;
    state.cpp.bookId = card.dataset.book;
    state.cpp.pages = "";
    // The class stays as the teacher chose it: a B class may still be on Primary Path 1. Only an empty class gets the book's usual one.
    if (!state.profileId) state.profileId = CPP_BOOKS[state.cpp.bookId].recommendedProfile;
    loadPoolWords({ reason: `${CPP_BOOKS[state.cpp.bookId].title}` });
    emit("setup", "words", "level");
  });

  $("unitGrid").addEventListener("click", (e) => {
    const tile = e.target.closest("[data-unit]");
    if (!tile) return;
    const u = Number(tile.dataset.unit);
    if (u === state.cpp.unit && !state.cpp.pages) return;
    state.cpp.unit = u;
    state.cpp.pages = "";
    loadPoolWords({ reason: `Unit ${u}` });
    emit("setup", "words");
  });

  $("unitFocus").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-pages]");
    if (!chip) return;
    state.cpp.pages = chip.dataset.pages;
    loadPoolWords({ reason: chip.dataset.label || "Section" });
    emit("setup", "words");
  });
  const onPagesInput = debounce((value) => {
    state.cpp.pages = value.trim();
    const inferred = state.cpp.pages ? inferUnitFromPages(state.cpp.bookId, state.cpp.pages) : null;
    if (inferred) state.cpp.unit = inferred;
    loadPoolWords({ reason: state.cpp.pages ? `pages ${state.cpp.pages}` : `Unit ${state.cpp.unit}` });
    emit("setup", "words");
  }, 450);
  $("unitFocus").addEventListener("input", (e) => {
    if (e.target.id === "cppPages") onPagesInput(e.target.value);
  });

  // Custom book fields
  $("customBook").addEventListener("input", (e) => { state.custom.bookTitle = e.target.value; emit("setup"); });
  $("customUnit").addEventListener("input", (e) => {
    state.custom.unit = Math.max(1, Number.parseInt(e.target.value, 10) || 1);
    emit("setup");
  });
  $("customPages").addEventListener("input", (e) => { state.custom.pages = e.target.value; emit("setup"); });
  $$("[data-step-unit]").forEach((b) => b.addEventListener("click", () => {
    state.custom.unit = Math.max(1, Math.min(30, (Number(state.custom.unit) || 1) + Number(b.dataset.stepUnit)));
    $("customUnit").value = state.custom.unit;
    emit("setup");
  }));
  $("recentBooks").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-book-title]");
    if (!chip) return;
    state.custom.bookTitle = chip.dataset.bookTitle;
    $("customBook").value = state.custom.bookTitle;
    emit("setup");
  });

  // Pool filters
  const bindCheck = (id, key) => $(id).addEventListener("change", (e) => {
    state.cpp[key] = e.target.checked;
    loadPoolWords({ reason: "Word sources updated" });
    emit("setup", "words");
  });
  bindCheck("srcSb", "includeSb");
  bindCheck("srcWb", "includeWb");
  $("wbScope").addEventListener("change", (e) => {
    state.cpp.wbScope = e.target.value;
    loadPoolWords({ reason: "Workbook scope updated" });
    emit("setup", "words");
  });
  $("poolLimit").addEventListener("click", (e) => {
    const b = e.target.closest("[data-limit]");
    if (!b || b.dataset.limit === state.cpp.limit) return;
    state.cpp.limit = b.dataset.limit;
    loadPoolWords({ reason: b.dataset.limit === "smart" ? "Lingo's pick for the class" : b.dataset.limit === "0" ? "All the words" : "New word pick" });
    emit("setup", "words");
  });
  $("btnPoolReload").addEventListener("click", () => {
    loadPoolWords({ reason: "Fresh pick", force: true });
    emit("setup", "words");
  });
  $("poolBar").addEventListener("input", (e) => {
    if (e.target.dataset.poolSearch === undefined) return;
    poolView.query = e.target.value;
    renderPool();
  });
  $("poolBar").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pool-show]");
    if (!b || b.dataset.poolShow === poolView.show) return;
    poolView.show = b.dataset.poolShow;
    renderPool();
  });
  $("poolChips").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const words = lastQuery?.words || [];
    if (b.dataset.pw) {
      const entry = words.find((w) => w.english.toLowerCase() === b.dataset.pw);
      if (entry) togglePoolWord(entry);
      return;
    }
    const g = b.dataset.pgFold || b.dataset.pgMore;
    if (b.dataset.pgFold) { if (!poolView.folded.delete(g)) poolView.folded.add(g); renderPool(); return; }
    if (b.dataset.pgMore) { poolView.open.add(g); renderPool(); return; }
    const part = b.dataset.pgAll || b.dataset.pgNone;
    if (!part) return;
    const list = groupWords(words, part, { query: poolView.query, show: poolView.show, chosen: chosenKeys(), picks: pickKeys(words) });
    const before = state.words;
    if (b.dataset.pgAll) {
      const have = new Set(filledWords().map((w) => w.english.trim().toLowerCase()));
      state.words = [...filledWords(), ...list.filter((w) => !have.has(w.english.toLowerCase())).map(coursebookEntryToWord)];
    } else {
      const drop = new Set(list.map((w) => w.english.toLowerCase()));
      state.words = state.words.filter((w) => !drop.has(w.english.trim().toLowerCase()));
      toast(`Took ${plural(before.length - state.words.length, "word")} out.`, "info", { ms: 3000, actions: [{ label: "Undo", run: () => { state.words = before; emit("words", "setup"); } }] });
    }
    emit("words", "setup");
  });
  $("btnPoolAll").addEventListener("click", () => {
    const pool = lastQuery?.words || [];
    const have = new Set(state.words.map((w) => w.english.trim().toLowerCase()));
    const blanksRemoved = state.words.filter((w) => w.english.trim());
    state.words = [...blanksRemoved, ...pool.filter((p) => !have.has(p.english.toLowerCase())).map(coursebookEntryToWord)];
    emit("words", "setup");
  });
  $("btnPoolNone").addEventListener("click", () => {
    const pool = new Set((lastQuery?.words || []).map((p) => p.english.toLowerCase()));
    const before = state.words;
    state.words = state.words.filter((w) => !pool.has(w.english.trim().toLowerCase()));
    if (before.length !== state.words.length) {
      emit("words", "setup");
      toast(`Cleared ${plural(before.length - state.words.length, "word")} from your unit.`, "info", {
        actions: [{ label: "Undo", run: () => { state.words = before; emit("words", "setup"); } }],
      });
    }
  });

  // The teacher's own words (as in the Test Maker): Add or Enter adds what was typed; a pasted list (one per line) is added at once.
  $("btnOwnAdd").addEventListener("click", () => addOwnWords($("ownWordsInput").value));
  $("ownWordsInput").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    addOwnWords(e.target.value);
  });
  $("ownWordsInput").addEventListener("paste", (e) => {
    const text = e.clipboardData?.getData("text") || "";
    if (!/[\n\r]/.test(text)) return;
    e.preventDefault();
    addOwnWords(text);
  });
  $("ownWordList").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const before = state.words;
    const gone = b.dataset.ownDel ? state.words.filter((w) => w.id === b.dataset.ownDel) : state.words.filter((w) => w.own);
    if (!gone.length) return;
    state.words = state.words.filter((w) => !gone.includes(w));
    emit("words", "setup");
    toast(gone.length === 1 ? `Removed “${gone[0].english}”.` : `Removed ${plural(gone.length, "word")} of your own.`, "info", {
      ms: 3000,
      actions: [{ label: "Undo", run: () => { state.words = before; emit("words", "setup"); } }],
    });
  });

  $("welcomeCard").addEventListener("click", (e) => {
    if (e.target.closest('[data-action="dismiss-welcome"]')) {
      prefs.welcomeDismissed = true;
      savePrefs();
      $("welcomeCard").classList.add("hidden");
    }
  });

  on("setup", renderSetup);
  on("level", renderSetup);
  on("words", () => { if (state.view === "setup") renderPool(); });
}

/* ── Word pool assignment ────────────────────────────────────────── */
/** "Smart pick" follows the class: a new class reloads the unit's words at its size (Undo in the toast). An empty list stays empty. */
function resizeSmartPick() {
  if (isCpp() && state.cpp.limit === "smart" && state.words.some((w) => w.english.trim())) loadPoolWords({ reason: `${CLASS_PROFILES[state.profileId].label} aims for ${targetText(state.profileId)} words` });
}

/** The unit's words, loaded again for the current choice. The teacher's own words stay (after the unit's) unless
 *  dropOwn ("Reset to unit words"). */
export function loadPoolWords({ reason = "", force = false, silent = false, dropOwn = false } = {}) {
  if (!isCpp()) return;
  const q = coursebookQuery();
  const picked = pickFromQuery(q);
  if (!picked.length) {
    if (!silent) toast("No coursebook words match these filters. Try turning on more sources or widening the pages.", "warn");
    return;
  }
  const before = state.words;
  const byKey = new Map(before.filter((w) => w.english.trim()).map((w) => [w.english.trim().toLowerCase(), w]));
  // Keep any AI-filled details for words that stay in the list.
  const unitWords = picked.map((entry) => byKey.get(entry.english.toLowerCase()) || coursebookEntryToWord(entry));
  const inUnit = new Set(unitWords.map((w) => w.english.trim().toLowerCase()));
  const own = dropOwn ? [] : before.filter((w) => w.own && w.english.trim() && !inUnit.has(w.english.trim().toLowerCase()));
  state.words = [...unitWords, ...own];
  const changed = force || before.map((w) => w.english).join("|") !== state.words.map((w) => w.english).join("|");
  if (!changed || silent) return;
  loadToastDismiss?.();
  const hadWords = before.some((w) => w.english.trim());
  loadToastDismiss = toast(`Loaded ${plural(unitWords.length, "word")}${own.length ? ` + ${plural(own.length, "of your own", "of your own")}` : ""}${reason ? ` · ${reason}` : ""}`, "ok", {
    ms: 3200,
    actions: hadWords ? [{ label: "Undo", run: () => { state.words = before; emit("words", "setup"); } }] : [],
  });
}

/**
 * Typed or pasted own words ("crater, ash cloud, volcano - ηφαίστειο") join the list after the unit's words. A word of
 * this unit's pool comes in as the pool's word; any other is looked up in the word bank (any book) for its type, Greek
 * and example, and is kept when the unit's words are loaded again. The teacher's Greek wins.
 */
function addOwnWords(text) {
  const input = $("ownWordsInput");
  const have = new Set(filledWords().map((w) => w.english.trim().toLowerCase()));
  const pool = new Map((lastQuery?.words || []).map((p) => [p.english.toLowerCase(), p]));
  const added = [];
  for (const w of parseOwnWords(text)) {
    const k = w.english.toLowerCase();
    if (have.has(k)) continue;
    have.add(k);
    const greek = w.greek ? { greek: w.greek } : {};
    const fromPool = pool.get(k);
    if (fromPool) { added.push(coursebookEntryToWord({ ...fromPool, ...greek })); continue; }
    const hit = lookupCoursebookWord(w.english, state.cpp.bookId, state.cpp.unit);
    const word = hit && hit.type !== "title" ? coursebookEntryToWord({ ...hit, ...greek }) : makeWord({ english: w.english, greek: w.greek });
    word.own = true;
    added.push(word);
  }
  if (!added.length) {
    if (String(text || "").trim()) toast("Those words are already in the list.", "info", { ms: 1800 });
    input.focus();
    return;
  }
  state.words = [...filledWords(), ...added];
  input.value = "";
  emit("words", "setup");
  toast(added.length === 1 ? `Added “${added[0].english}”.` : `Added ${plural(added.length, "word")}.`, "ok", { ms: 2200 });
  input.focus();
}

/** The own words as chips inside the expandable drawer, each with ✕ (and Remove all). */
function renderOwnWords() {
  const own = state.words.filter((w) => w.own && w.english.trim());
  const list = $("ownWordList");
  const badge = $("ownWordsBadge");
  if (badge) {
    badge.textContent = own.length ? `${own.length} added` : "Optional";
    badge.classList.toggle("has", own.length > 0);
  }
  const drawer = $("ownWords");
  if (drawer && own.length > 0 && !drawer.open) drawer.open = true;
  list.classList.toggle("hidden", !own.length);
  const html = own.map((w) => `<span class="word-chip own"><span>${esc(w.english)}</span>${w.greek ? `<small lang="el">${esc(w.greek)}</small>` : ""}<button type="button" class="mk-own-x" data-own-del="${esc(w.id)}" aria-label="Remove ${esc(w.english)}">${icon("x", "i-xs")}</button></span>`).join("")
    + (own.length > 1 ? `<button type="button" class="pk-clear" data-own-clear>Remove all</button>` : "");
  // Unchanged (e.g. a pool word was tapped): leave it, so these chips don't pop in again.
  if (list._html !== html) { list.innerHTML = html; list._html = html; }
}

function togglePoolWord(entry) {
  const key = entry.english.toLowerCase();
  const idx = state.words.findIndex((w) => w.english.trim().toLowerCase() === key);
  if (idx >= 0) state.words.splice(idx, 1);
  else {
    state.words = state.words.filter((w) => w.english.trim());
    state.words.push(coursebookEntryToWord(entry));
  }
  emit("words", "setup");
}

/* ── Rendering ───────────────────────────────────────────────────── */
function renderLevels() {
  $("levelGrid").innerHTML = Object.values(CLASS_PROFILES).map((p) => `
    <button type="button" class="level-card" data-level="${esc(p.id)}" role="radio" aria-checked="false" style="--lvl:${LEVEL_COLORS[p.id] || "var(--brand)"}">
      <span class="lc-top">
        <span class="lc-letter">${esc(p.label.charAt(0))}</span>
        <span class="lc-check">${icon("check")}</span>
      </span>
      <span class="lc-name">${esc(p.label)}</span>
      <span class="lc-cefr">CEFR ${esc(p.cefr)}</span>
      <span class="lc-grade">${esc(p.greekGrades)}</span>
    </button>`).join("");
  const sel = $("libLevel");
  if (sel && sel.options.length <= 1) {
    Object.values(CLASS_PROFILES).forEach((p) => sel.add(new Option(`${p.label} · ${p.cefr}`, p.id)));
  }
}

function renderBooks() {
  $("bookGrid").innerHTML = Object.values(CPP_BOOKS).map((b) => {
    const prof = CLASS_PROFILES[b.recommendedProfile];
    return `<button type="button" class="book-card" data-book="${esc(b.id)}" style="--bk:${BOOK_COLORS[b.id] || "var(--brand)"}">
      <span class="book-cover">${esc(b.id.slice(-1))}</span>
      <span class="book-meta">
        <strong>Primary Path ${esc(b.id.slice(-1))}</strong>
        <span>Usually ${esc(prof?.label || "")} · CEFR ${esc(b.cefr)}</span>
      </span>
    </button>`;
  }).join("");
}

function renderSetup() {
  // Welcome
  // The Home screen welcomes the teacher now; the old Step 1 card stays hidden.
  $("welcomeCard").classList.add("hidden");

  // Level cards
  $$(".level-card").forEach((c) => {
    const on = c.dataset.level === state.profileId;
    c.classList.toggle("selected", on);
    c.setAttribute("aria-checked", on ? "true" : "false");
    c.tabIndex = on || (!state.profileId && c === $("levelGrid").firstElementChild) ? 0 : -1;
  });
  const p = CLASS_PROFILES[state.profileId];
  const target = WORD_TARGETS[state.profileId];
  $("levelDetail").innerHTML = p
    ? `<span class="ld-item">${icon("graduation")}<span><strong>${esc(p.label)}</strong> · ${esc(p.greekGrades)} · ages ${esc(p.ageRange)}</span></span>
       <span class="ld-item">${icon("file")}<span>Sentences up to <strong>${p.maxSentenceWords} words</strong></span></span>
       <span class="ld-item">${icon("layers")}<span><strong>${p.allowDictation.length}</strong> dictation + <strong>${p.allowLingo.length}</strong> practice formats</span></span>
       ${target ? `<span class="ld-item">${icon("target")}<span>Aim for <strong>${targetText(state.profileId)} words</strong></span></span>` : ""}`
    : `<span class="ld-item">${icon("info")}<span>Choose the class level first — it shapes every sentence the AI writes.</span></span>`;

  // Source switch
  sourceSeg?.set(state.source);
  $("cppPane").classList.toggle("hidden", !isCpp());
  $("customPane").classList.toggle("hidden", isCpp());
  $("poolCard").classList.toggle("hidden", !isCpp());

  if (isCpp()) renderCpp();
  else renderCustom();
}

function renderCpp() {
  const c = state.cpp;
  $$(".book-card").forEach((b) => b.classList.toggle("selected", b.dataset.book === c.bookId));
  const book = CPP_BOOKS[c.bookId];
  $("unitGrid").innerHTML = Array.from({ length: 9 }, (_, i) => i + 1).map((u) => {
    const sbStart = 6 + (u - 1) * 22;
    const title = book?.units?.[u]?.title || `Unit ${u}`;
    return `<button type="button" class="unit-tile${u === c.unit ? " selected" : ""}" data-unit="${u}" data-tip="${esc(title)}">
      <span>Unit</span><b>${u}</b><small>p.${sbStart}–${sbStart + 21}</small>
    </button>`;
  }).join("");

  const us = unitStructure();
  if (us) {
    const norm = (s) => String(s || "").replace(/[–—−]/g, "-").replace(/\s+/g, "");
    const cur = norm(c.pages);
    const matchesSection = us.sections.some((s) => s.id !== "FULL" && norm(s.pageRange) === cur);
    const focusedInput = document.activeElement?.id === "cppPages";
    const sections = us.sections.map((s) => {
      const isFull = s.id === "FULL";
      const active = isFull ? !cur : norm(s.pageRange) === cur;
      const label = isFull ? "Full unit" : s.shortLabel.replace(/\s*\(p\..*\)$/, "");
      return `<button type="button" class="chip${active ? " active" : ""}" data-pages="${esc(isFull ? "" : s.pageRange)}" data-label="${esc(label)}" data-tip="${esc(`${s.label} · ${s.wbRange}`)}">${esc(label)} <small>p.${esc(s.pageRange)}</small></button>`;
    }).join("");
    const pagesVal = focusedInput ? $("cppPages").value : (c.pages && !matchesSection ? c.pages : "");
    $("unitFocus").innerHTML = `
      <div class="uf-head">
        <img class="uf-art" src="./assets/art/units/${esc(c.bookId)}-U${us.unit}.webp" alt="" loading="lazy" onerror="this.hidden=true" />
        <div class="uf-title">
          <h3>Unit ${us.unit} · ${esc(us.unitTitle)}</h3>
          <p>Student's Book <b>p. ${us.sbStart}–${us.sbEnd}</b> · Workbook <b>p. ${us.wbStart}–${us.wbEnd}</b>${us.nonfictionTitle ? ` · Readings: <b>${esc(us.nonfictionTitle)}</b> (A), <b>${esc(us.fictionTitle)}</b> (B)` : ""}</p>
        </div>
        <span class="badge brand">${icon("book-open", "i-xs")}${esc(book.cefr)}</span>
      </div>
      <div class="uf-sections">
        ${sections}
        <div class="input-group uf-pages">
          ${icon("search", "i-xs")}
          <input class="input" id="cppPages" placeholder="Pages, e.g. 14–17" value="${esc(pagesVal)}" autocomplete="off" />
        </div>
      </div>`;
    if (focusedInput) {
      const inp = $("cppPages");
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  }

  $("srcSb").checked = c.includeSb;
  $("srcWb").checked = c.includeWb;
  $("wbScope").value = c.wbScope;
  $("wbScope").disabled = !c.includeWb;
  // Which Workbook words matters only for some pages of the unit.
  $("wbScope").hidden = !c.includeWb || !c.pages;
  const n = state.profileId ? smartSize() : 15;
  const limits = LIMITS.includes(c.limit) ? LIMITS : [...LIMITS.slice(0, -1), c.limit, "0"];
  const all = coursebookQuery()?.words?.length || 0;
  const label = (v) => (v === "smart" ? `${icon("sparkles", "i-xs")}Lingo’s pick <small>${n}</small>` : v === "0" ? `All <small>${all}</small>` : `Top ${v}`);
  const tip = (v) => (v === "smart" ? `The words that suit ${CLASS_PROFILES[state.profileId]?.label || "the class"}: content and key words, easier ones for younger classes, from every part of the unit` : v === "0" ? "Every word of the pages and sources above" : `The ${v} most useful words, from every part of the unit`);
  morphInto($("poolLimit"), limits.map((v) => `<button type="button" role="radio" aria-checked="${v === c.limit}" class="${v === c.limit ? "active" : ""}" data-limit="${esc(v)}" data-tip="${esc(tip(v))}">${label(v)}</button>`).join(""));

  const counts = coursebookQuery({ includeSb: true, includeWb: true })?.counts;
  $("countSb").textContent = counts?.sb ?? 0;
  $("countWb").textContent = counts?.wb ?? 0;
  renderPool();
}

const chosenKeys = () => new Set(state.words.map((w) => w.english.trim().toLowerCase()).filter(Boolean));
const smartSize = () => ({ A_SENIOR: 12, B_SENIOR: 15, C_SENIOR: 18, D_SENIOR: 20, E_SENIOR: 22 }[state.profileId] || 15);
/** The words Lingo's pick takes for this class (marked ★ on the tiles). */
function pickKeys(words) {
  const keyWords = poolKeyWords.get(`${state.cpp.bookId}-${state.cpp.unit}`) || [];
  return new Set(smartPick(words, state.profileId || "B_SENIOR", { size: smartSize(), bookId: state.cpp.bookId, unit: state.cpp.unit, keyWords }).map((w) => w.english.toLowerCase()));
}
/** The unit's lesson key words (once per unit, from the curated lessons), then the pool is drawn again. */
function loadKeyWords() {
  const id = `${state.cpp.bookId}-${state.cpp.unit}`;
  if (poolKeyWords.has(id)) return;
  poolKeyWords.set(id, []);
  Promise.all(["BQ", "A", "B"].map((sec) => loadLessonJson(`${state.cpp.bookId}/U${state.cpp.unit}-${sec}.json`))).then((ls) => {
    const sig = (list) => list.map((w) => w.english.trim().toLowerCase()).sort().join("|");
    const q = coursebookQuery();
    const untouched = q && state.cpp.limit === "smart" && `${state.cpp.bookId}-${state.cpp.unit}` === id
      && sig(pickFromQuery(q)) === sig(filledWords().filter((w) => !w.own));
    poolKeyWords.set(id, ls.flatMap((l) => (l?.focusWords || []).map((f) => String(f.english || "").toLowerCase())).filter(Boolean));
    // The list is still the pick made before the key words arrived: make it again with them (quietly).
    if (untouched) { loadPoolWords({ silent: true }); emit("words", "setup"); }
    else if (state.view === "setup") renderPool();
  });
}

function renderPool() {
  if (!isCpp()) return;
  loadKeyWords();
  lastQuery = coursebookQuery();
  const words = lastQuery?.words || [];
  const chosen = chosenKeys();
  const levelId = state.profileId || "";
  const filled = filledWords().length;
  // Only what changed is touched: the tiles don't pop in again, the search keeps its focus.
  morphInto($("poolBar"), barHtml({ count: filled, levelId: levelId || "B_SENIOR", show: poolView.show, query: poolView.query, smartLabel: "" }));
  morphInto($("poolChips"), groupsHtml(words, {
    chosen, picks: pickKeys(words), rel: hasRelations, show: poolView.show, query: poolView.query, levelId,
    bookId: state.cpp.bookId, unit: state.cpp.unit, open: poolView.open, folded: poolView.folded,
    emptyText: "No words here — turn on more word sources above or choose a wider page range.",
  }));
  const inPool = words.filter((w) => chosen.has(w.english.toLowerCase())).length;
  const extra = filled - inPool;
  $("poolSummary").innerHTML = `${legendHtml(levelId)}${extra > 0 ? `<span class="pool-own">+${plural(extra, "word")} of your own</span>` : ""}`;
  $("btnPoolAll").disabled = !words.length || inPool === words.length;
  $("btnPoolNone").disabled = !inPool;
  const us = lastQuery?.unitStructure;
  $("poolSub").textContent = us
    ? `${CPP_BOOKS[state.cpp.bookId].title} · Unit ${us.unit}${state.cpp.pages ? ` · p. ${state.cpp.pages}` : ""} — tap words to add or take them out. ★ marks Lingo’s pick for the class.`
    : "Tap words to add or take them out of your unit.";
  renderOwnWords();
}

function renderCustom() {
  const c = state.custom;
  if (document.activeElement !== $("customBook")) $("customBook").value = c.bookTitle;
  if (document.activeElement !== $("customUnit")) $("customUnit").value = c.unit;
  if (document.activeElement !== $("customPages")) $("customPages").value = c.pages;
  const saved = new Set();
  (getAllSavedSessions() || []).forEach((s) => { if (s.form?.bookTitle) saved.add(s.form.bookTitle.trim()); });
  const cppTitles = new Set(Object.values(CPP_BOOKS).map((b) => b.title));
  const all = [...new Set([...saved, ...(BOOK_PRESETS || [])])].filter((b) => !cppTitles.has(b));
  $("bookList").innerHTML = all.map((b) => `<option value="${esc(b)}"></option>`).join("");
  const recent = [...saved].filter((b) => !cppTitles.has(b)).slice(0, 5);
  $("recentBooks").innerHTML = recent.map((b) => `<button type="button" class="chip" data-book-title="${esc(b)}">${icon("clock", "i-xs")}${esc(b)}</button>`).join("");
}

/** Scroll to and pulse whichever Step 1 field is still missing. */
export function highlightSetupGap() {
  const target = !state.profileId ? $("levelGrid") : !isCpp() && !state.custom.bookTitle.trim() ? $("customBook") : null;
  if (!target) return;
  target.scrollIntoView({ block: "center", behavior: "smooth" });
  target.classList.remove("needs-attention");
  void target.offsetWidth;
  target.classList.add("needs-attention");
  if (target.id === "customBook") setTimeout(() => target.focus(), 350);
}

/** Returns an error message if the unit setup is incomplete, else null. */
export function validateSetup() {
  if (!state.profileId) return "Choose a class level first.";
  if (!isCpp() && !state.custom.bookTitle.trim()) return "Enter the coursebook title.";
  return null;
}

export { renderSetup };
