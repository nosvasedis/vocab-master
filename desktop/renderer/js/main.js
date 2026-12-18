/* ══════════════════════════════════════════════════════════════════
   Vocab Master — app shell: boot, navigation, top bar, sidebar, shortcuts.
   ══════════════════════════════════════════════════════════════════ */
import { desktop, hydrateStorage, applyProvider, isAiReady, getChatGPT, getProvider, PROVIDERS, readJSON } from "./bridge.js";
import { initSync } from "./sync/index.js";
import { askMerge } from "./sync/account-ui.js";
import * as engine from "../app.js";
import {
  CLASS_PROFILES, CPP_BOOKS, getSavedSession, getAllSavedSessions, normalizeWorksheetExercises,
  saveWorksheetSession, lookupCoursebookWord, splitEmojiText,
} from "../app.js";
import { $, $$, esc, icon, plural, toast, confirmDialog, closeTopDialog, hasOpenDialog, setNavProgress } from "./ui.js";
import {
  state, prefs, savePrefs, soundPrefs, emit, on, loadDraft, flushDraft, resetState, applyForm, filledWords,
  bookTitle, unitNumber, pageRange, isCpp, LEVEL_COLORS, BOOK_COLORS, coursebookQuery, pickFromQuery, buildForm,
} from "./state.js";
import { actions } from "./actions.js";
import { closeWordFinder } from "./word-finder.js";
import { registerMaker, closeMade, closeMaking, openMade, leaveView, enterMaker, deleteMade, reconcile, makerActsHtml, MAKER_VIEWS, SAVES_KEY, DOCS_KEY } from "./made.js";
import { startHtml, wireStart } from "./maker-start.js";
import { initSetup, loadPoolWords, validateSetup, renderSetup, highlightSetupGap } from "./views/setup.js";
import { initWsRelations } from "./views/ws-relations-panel.js";
import { initWords, renderWords } from "./views/words.js";
import { initExercises, enterExercises, runGenerate } from "./views/exercises.js";
import { initPreview, renderPreview, printSheet } from "./views/preview.js";
import { initLibrary, renderLibrary, updateLibraryCount } from "./views/library.js";
import { openProjector, isProjectorOpen, projectorHasContent } from "./views/projector.js";
import { openSettings, openHelp, applyTheme } from "./dialogs.js";
import { openArcade, isArcadeOpen } from "../arcade/arcade.js";
import { buildArcadeDeck } from "../arcade/deck.js";
import { configureAudio, play } from "../arcade/audio.js";
import { initInterfaceSounds } from "./sound-ui.js";
import { initVoice } from "../arcade/voice.js";
import { ensurePictureStyle, pictureSvg } from "./pictures.js";
import { initPics, picImg } from "./pics.js";
import { wireImageFallback } from "./img-fallback.js";
import { initLessons, renderLessons, lessonsToast } from "./views/lessons.js";
import { openLesson, isLessonOpen, loadLesson, lessonWords, lessonDeck, lessonLiveChecks, bookLabel } from "../lesson/lesson.js";
import { STUDIO_VIEWS, initStudio } from "./views/studio-views.js";
import { startPractice, playPracticeSet } from "./practice/view.js";
import { isPlayerOpen } from "./practice/play.js";
import { initHome, renderHome } from "./views/home.js";
import { initUpdates } from "./updates.js";
import { initAgentInbox } from "./agent-inbox.js";
import { openCommandPalette, closeCommandPalette, isCommandPaletteOpen } from "./command-palette.js";
import { initFluentMotion, triggerThemeMorph, runViewTransition } from "./fluent.js";

const FLOW = ["setup", "words", "exercises", "preview"];
const VIEW_META = {
  sheets: { title: "Worksheets", sub: "A Lingo Launcher and a Dictation sheet for one unit — start a new one, pick up a draft, or open one you made." },
  home: { title: "Home", sub: "Your teaching studio: make something, pick up where you left off, or take it to class." },
  setup: { title: "Worksheets", sub: "A Lingo Launcher and a Dictation sheet for one unit — step 1: the class and the unit." },
  words: { title: "Worksheets", sub: "Step 2: the words — check them, and let Lingo add the Greek, phrases and word families." },
  exercises: { title: "Worksheets", sub: "Step 3: the exercises — a smart mix or your own choice, then Lingo writes the sheets." },
  preview: { title: "Worksheets", sub: "Step 4: your sheets — click any line to edit it, then print, export or take it to class." },
  library: { title: "Library", sub: "Every worksheet, test and practice set you make — open, search or back up." },
  lessons: { title: "Lessons", sub: "Curated, animated and voiced lessons for every unit. Teach them on the projector." },
  ...Object.fromEntries(Object.entries(STUDIO_VIEWS).map(([k, v]) => [k, { title: v.title, sub: v.sub }])),
};

/* ── Navigation ──────────────────────────────────────────────────── */
let lastFlow = "setup";

function go(view, { force = false, silent = false } = {}) {
  // "Worksheets" (sidebar, Ctrl+K) opens on its start screen; inside the maker, or while Lingo writes, it stays on the step.
  if (view === "worksheets") view = FLOW.includes(state.view) || state.busy ? lastFlow : "sheets";
  if (!VIEW_META[view]) view = "home";
  const idx = FLOW.indexOf(view);
  if (!force && idx >= 1) {
    const err = validateSetup();
    if (err) {
      if (!silent) { toast(err, "warn"); setTimeout(highlightSetupGap, 60); }
      view = "setup";
    }
  }
  if (!force && view === "preview" && !state.data) {
    if (!silent) toast("Generate the worksheets first — or open a unit from the Library.", "info");
    view = "exercises";
  }
  const from = state.view;
  if (!silent && from !== view) {
    const order = ["home", "sheets", ...FLOW, ...Object.keys(STUDIO_VIEWS), "lessons", "library"];
    play(order.indexOf(view) < order.indexOf(from) ? "navBack" : "nav");
  }
  const navOrder = ["home", "assistant", "sheets", ...FLOW, "tests", "practice", "lessons", "library"];
  const flowFrom = FLOW.indexOf(from), flowTo = FLOW.indexOf(view);
  const dir = flowFrom >= 0 && flowTo >= 0
    ? (flowTo >= flowFrom ? "forward" : "backward")
    : (navOrder.indexOf(view) < navOrder.indexOf(from) ? "nav-up" : "nav-down");
  // The Test Maker and Practice open on their start screen when the teacher comes from elsewhere.
  for (const kind of ["test", "practice"]) if (MAKER_VIEWS[kind].includes(view)) enterMaker(kind, !MAKER_VIEWS[kind].includes(from));
  state.view = view;
  if (from !== view) { leaveView(from, view); closeWordFinder(); }
  if (FLOW.includes(view)) lastFlow = view;
  const applyView = (useCssAnim = false) => {
    let targetEl = null;
    $$(".view").forEach((v) => {
      const on = v.dataset.view === view;
      if (on) {
        targetEl = v;
        v.dataset.navDir = dir;
        if (useCssAnim) v.dataset.cssAnim = "1";
        else delete v.dataset.cssAnim;
      } else {
        delete v.dataset.cssAnim;
      }
      v.classList.toggle("active", on);
    });
    if (useCssAnim && targetEl) {
      setTimeout(() => { delete targetEl.dataset.cssAnim; }, 380);
    }
    $("scroller").scrollTo({ top: 0, behavior: "instant" });
    if (view === "sheets") renderSheetsStart();
    if (view === "setup") renderSetup();
    if (view === "words") renderWords();
    if (view === "exercises") enterExercises();
    if (view === "preview") renderPreview();
    if (view === "library") renderLibrary();
    if (view === "lessons") renderLessons();
    if (view === "home") renderHome();
    STUDIO_VIEWS[view]?.render();
    renderChrome();
    emit("view");
  };
  if (!silent && from && from !== view && !isArcadeOpen()) {
    let fallbackNeeded = false;
    const { used } = runViewTransition(() => applyView(fallbackNeeded), { types: [dir] });
    if (!used) {
      fallbackNeeded = true;
      const activeEl = $$(".view").find((v) => v.dataset.view === view);
      if (activeEl) {
        activeEl.dataset.cssAnim = "1";
        setTimeout(() => { delete activeEl.dataset.cssAnim; }, 380);
      }
    }
  } else {
    applyView(false);
  }
}

/* ── Sidebar: architectural dock, expanded by default on desktop, clean 72px compact dock on Ctrl+B / < 1100px ── */
const narrow = window.matchMedia("(max-width: 1100px)");
function applySidebar() {
  const compact = !!prefs.sidebarCompact || narrow.matches;
  prefs.sidebarPinned = !prefs.sidebarCompact;
  $("app").classList.toggle("sb-compact", compact);
  $("sbPin").setAttribute("aria-pressed", String(!compact));
  $("sbPin").dataset.ftip = compact ? "Expand sidebar (Ctrl+B)" : "Collapse sidebar (Ctrl+B)";
}
function toggleSidebarPin() {
  if (narrow.matches) return;
  prefs.sidebarCompact = !prefs.sidebarCompact;
  prefs.sidebarPinned = !prefs.sidebarCompact;
  savePrefs();
  play(prefs.sidebarCompact ? "close" : "press");
  applySidebar();
}
function initSidebar() {
  if (prefs.sidebarCompact === undefined) prefs.sidebarCompact = false;
  prefs.sidebarPinned = !prefs.sidebarCompact;
  $("sbPin").addEventListener("click", toggleSidebarPin);
  narrow.addEventListener?.("change", applySidebar);
  applySidebar();
}

/* ── Chrome: sidebar, top bar, flow bar ──────────────────────────── */
const VIEW_ICON = { home: "home", sheets: "file", setup: "file", words: "file", exercises: "file", preview: "file", tests: "clipboard", practice: "target", assistant: "sparkles", library: "library", lessons: "graduation" };
/** The Worksheets maker's steps (its header pills, like the Test Maker's). */
const WS_STEPS = [
  { view: "setup", label: "Class & unit", sub: "Level, book, words" },
  { view: "words", label: "Words", sub: "Check & enrich" },
  { view: "exercises", label: "Exercises", sub: "Plan & write" },
  { view: "preview", label: "Your sheets", sub: "Edit, print, play" },
];

function wsSummary() {
  const p = CLASS_PROFILES[state.profileId];
  return [p?.label, bookTitle() ? `${isCpp() ? `Primary Path ${state.cpp.bookId.slice(-1)}` : bookTitle()}${unitNumber() ? ` · Unit ${unitNumber()}` : ""}` : "", state.inputMode === "freeform" ? "a description" : filledWords().length ? plural(filledWords().length, "word") : ""].filter(Boolean).join(" · ") || "Lingo Launcher + Dictation";
}

/** The Worksheets header: brand, what the unit is, the four steps, New unit. */
function renderWorksheetsTop(view) {
  const idx = FLOW.indexOf(view);
  const html = `<div class="mk-brand"><span class="mk-badge">${icon("file")}</span><div><b>Worksheets</b><span>${esc(wsSummary())}</span></div></div>
    <nav class="mk-steps" aria-label="Steps">${WS_STEPS.map((st, i) => {
      const locked = st.view === "preview" && !state.data;
      const done = i !== idx && stepDone(st.view);
      return `${i ? `<i class="mk-sep" aria-hidden="true"></i>` : ""}<button type="button" class="mk-pill${i === idx ? " active" : ""}${done ? " done" : ""}" data-goto="${st.view}"${i === idx ? ` aria-current="step"` : ""}${locked ? ` disabled title="Generate the worksheets first"` : ""}><span class="mk-pill-n"><span>${i + 1}</span>${icon("check", "i-xs")}</span><span class="mk-pill-t"><b>${st.label}</b><small>${st.sub}</small></span></button>`;
    }).join("")}</nav>
    <div class="mk-acts">${makerActsHtml("unit", { open: !!(state.data && state.sessionId), draft: !state.data && (filledWords().length > 0 || !!state.freeform.trim()) })}</div>`;
  $$("[data-ws-top]").forEach((el) => { if (el.closest(".view")?.dataset.view === view) el.innerHTML = html; else el.innerHTML = ""; });
}

/** The sidebar's Worksheets line: the four steps (the one on screen, or the last one opened) and the unit open now. */
let lastWsStep = 0;
function renderWsNavProgress(view) {
  const idx = FLOW.indexOf(view);
  if (idx >= 0) lastWsStep = idx;
  const unit = bookTitle() ? `${isCpp() ? `Primary Path ${state.cpp.bookId.slice(-1)}` : bookTitle()}${unitNumber() ? ` · Unit ${unitNumber()}` : ""}` : "";
  const words = state.inputMode === "freeform" ? (state.freeform.trim() ? "a description" : "") : filledWords().length ? plural(filledWords().length, "word") : "";
  // Nothing being made (closed, or never started) and not in the steps: the sidebar shows just "Worksheets".
  // The class and book a closed unit leaves behind are only defaults for the next one, not a unit in progress.
  if (idx < 0 && !state.data && !words) { setNavProgress("worksheets", {}); return; }
  setNavProgress("worksheets", {
    count: FLOW.length,
    step: idx >= 0 ? idx : view !== "sheets" && (state.data || words) ? lastWsStep : -1,
    done: FLOW.map((s, i) => (stepDone(s) ? i : -1)).filter((i) => i >= 0),
    text: unit || words || "New unit",
  });
}

/* ── Worksheets start screen (js/maker-start.js): what "Worksheets" opens on ── */
const wsDraftPrecious = () => !state.data && (filledWords().length > 0 || !!state.freeform.trim());

/** The open unit's words, class, book or exercises differ from what its saved sheets were made from: Step 2 and 3
 *  edits are kept on screen only (the Library entry changes when the sheets are made again), so Close must ask. */
function wsUnitEdited() {
  if (!state.data || !state.sessionId) return false;
  const saved = getSavedSession(state.sessionId);
  if (!saved) return false;
  const formKey = (f = {}) => JSON.stringify([f.classProfile || "", f.bookTitle || "", String(f.unit ?? ""), String(f.pageRange || ""), f.inputMode || "structured",
    String(f.freeform || "").trim(), (f.vocabRows || []).map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "fieldToggles").map(([k, v]) => [k, String(v ?? "").trim()])))]);
  const planKey = (p) => JSON.stringify(p ? [p.exerciseMode || "", p.dictationTypes || [], p.lingoTypes || [], p.dictationExerciseCount || 0, p.lingoPracticeCount || 0] : null);
  // The plan is compared only when the teacher set one on screen (a class change clears a random plan until Step 3).
  return formKey(buildForm()) !== formKey(saved.form) || (!!saved.plan && !!state.plan && planKey(state.plan) !== planKey(saved.plan));
}

function renderSheetsStart() {
  const root = $("wsStartRoot");
  if (!root) return;
  const open = !!(state.data && state.sessionId);
  const p = CLASS_PROFILES[state.profileId];
  const unit = bookTitle() ? `${isCpp() ? `Primary Path ${state.cpp.bookId.slice(-1)}` : bookTitle()}${unitNumber() ? ` · Unit ${unitNumber()}` : ""}` : "";
  const words = state.inputMode === "freeform" ? "from a description" : plural(filledWords().length, "word");
  const draft = open
    ? { saved: !wsUnitEdited(), title: getSavedSession(state.sessionId)?.label || unit || "Your worksheet unit", sub: [p?.label, words, wsUnitEdited() ? "changed since the sheets were made" : ""].filter(Boolean).join(" · "), step: wsUnitEdited() ? Math.max(1, FLOW.indexOf(lastFlow)) : 3, levelId: state.profileId }
    : wsDraftPrecious() ? { title: unit || "Your word list", sub: [p?.label, words].filter(Boolean).join(" · "), step: FLOW.indexOf(lastFlow), levelId: state.profileId } : null;
  const recent = (getAllSavedSessions() || []).filter((s) => s.id !== state.sessionId).map((s) => ({
    id: s.id, levelId: s.profileId, title: s.label || "Worksheet unit",
    sub: `${CLASS_PROFILES[s.profileId]?.label || ""}${s.pageRange ? ` · p. ${s.pageRange}` : ""}`,
    meta: plural(s.data?.lingoLauncher?.vocabulary?.length || 0, "word"), savedAt: s.savedAt,
  }));
  root.innerHTML = `<header class="mk-top"><div class="mk-brand"><span class="mk-badge">${icon("file")}</span><div><b>Worksheets</b><span>Lingo Launcher + Dictation</span></div></div></header>
    <div class="mk-start" id="wsStart">${startHtml("unit", { levelId: state.profileId, draft, recent })}</div>`;
}

/** A new worksheet unit for the class chosen on the start screen: the book and unit stay, the words start empty. */
async function startUnit(levelId) {
  if (state.busy) { toast("Please wait for the AI to finish first.", "warn"); return; }
  if (state.data && state.sessionId) closeMade("unit");
  else if (wsDraftPrecious()) {
    const ok = await confirmDialog({ title: "Start a new unit?", body: "The word list you were working on hasn’t been turned into worksheets yet. Starting a new unit clears it.", okLabel: "Start a new one", cancelLabel: "Keep it", tone: "brand", iconName: "plus" });
    if (!ok) return;
  }
  const view = state.view;
  resetState();
  state.view = view;
  state.profileId = levelId;
  lastFlow = "setup";
  emit("setup", "words", "data", "level", "library");
  play("launch");
  go("setup", { force: true, silent: true });
}

function wireSheetsStart() {
  wireStart($("wsStartRoot"), {
    onNew: (levelId) => startUnit(levelId),
    onContinue: () => go(state.data && !wsUnitEdited() ? "preview" : lastFlow, { force: !!state.data }),
    onDiscard: () => closeMaking("unit"),
    onOpen: (id) => openMade("unit", id),
    onLibrary: () => go("library"),
    onAssistant: () => go("assistant"),
  });
}

function stepDone(step) {
  if (step === "setup") return !validateSetup();
  if (step === "words") return state.inputMode === "freeform" ? state.freeform.trim().length > 10 : filledWords().length > 0;
  if (step === "exercises") return !!state.data;
  return false;
}

function renderChrome() {
  const view = state.view;
  const meta = VIEW_META[view];
  $("pageTitle").textContent = meta.title;
  $("pageIco").innerHTML = icon(VIEW_ICON[view] || "home");
  $("pageIco").dataset.view = FLOW.includes(view) || view === "sheets" ? "worksheets" : view;
  document.querySelector(".tb-ask")?.classList.toggle("hidden", view === "assistant");
  $("pageSub").textContent = meta.sub;

  const inFlow = FLOW.includes(view);
  $("app").dataset.view = view;
  $("app").dataset.mode = (inFlow || view === "sheets" || view === "tests" || view === "practice") ? "maker" : "studio";
  $$(".sb-item[data-nav]").forEach((b) => b.classList.toggle("active", b.dataset.nav === view || ((inFlow || view === "sheets") && b.dataset.nav === "worksheets")));
  if (inFlow) renderWorksheetsTop(view);
  renderWsNavProgress(view);
  const p = CLASS_PROFILES[state.profileId];
  // The projector shows any worksheet unit or test (open or in the Library), and old read-aloud dictations.
  document.querySelector('.sb-item[data-action="open-projector"]').disabled = !projectorHasContent();


  // Flow bar
  const idx = FLOW.indexOf(view);
  $("flowbar").classList.toggle("hidden", idx < 0);
  if (idx >= 0) {
    const facts = [
      p ? p.label : "",
      state.inputMode === "freeform" ? "described unit" : filledWords().length ? plural(filledWords().length, "word") : "",
      // "4 + 2 exercises", or "3 Dictation exercises" / "2 Lingo exercises" for a unit with one sheet.
      state.plan?.dictationExerciseCount && state.plan?.lingoPracticeCount ? `${state.plan.dictationExerciseCount} + ${state.plan.lingoPracticeCount} exercises`
        : state.plan?.dictationExerciseCount ? plural(state.plan.dictationExerciseCount, "Dictation exercise")
          : state.plan?.lingoPracticeCount ? plural(state.plan.lingoPracticeCount, "Lingo exercise") : "",
      state.data ? "sheets ready" : "",
    ].filter(Boolean);
    $("flowDots").innerHTML = `<span class="ws-dots">${FLOW.map((s, i) => `<span class="${i === idx ? "active" : i < idx || stepDone(s) ? "done" : ""}"></span>`).join("")}</span><span class="ws-foot-t"><b>Step ${idx + 1} of ${FLOW.length}</b>${facts.length ? ` · ${esc(facts.join(" · "))}` : ""}</span>`;
    $("flowBack").style.visibility = idx === 0 ? "hidden" : "visible";
    $("flowBack").querySelector("span").textContent = idx > 0 ? WS_STEPS[idx - 1].label : "";
    const next = $("flowNext");
    const label = {
      setup: "Continue to vocabulary",
      words: "Continue to exercises",
      exercises: state.data ? "Open the preview" : "Generate worksheets",
      preview: "Play classroom games",
    }[view];
    next.querySelector("span").textContent = label;
    next.className = `btn ${view === "exercises" && !state.data ? "btn-magic" : view === "preview" ? "btn-accent" : "btn-primary"}`;
    next.disabled = view === "exercises" && state.busy;
  }
}

function flowNext() {
  const view = state.view;
  if (view === "setup") go("words");
  else if (view === "words") go("exercises");
  else if (view === "exercises") { if (state.data) go("preview"); else runGenerate("full"); }
  else if (view === "preview") worksheetGames();
}

function flowBack() {
  const i = FLOW.indexOf(state.view);
  if (i > 0) go(FLOW[i - 1]);
}

/* ── AI status ───────────────────────────────────────────────────── */
let aiState = "auto";
function setAiState(next = "auto", message = "") {
  if (next === "busy" && aiState !== "busy") play("aiStart");
  else if (aiState === "busy" && next === "error") play("error");
  else if (aiState === "busy" && next !== "busy") play("aiDone");
  aiState = next;
  const dot = $("aiDot");
  const hasKey = isAiReady();
  let cls = hasKey ? "on" : "off";
  let title = hasKey ? "AI ready" : "AI not connected";
  const providerName = PROVIDERS[getProvider()].name;
  let sub = hasKey ? `${providerName} key saved` : `Add a ${providerName} key`;
  if (getProvider() === "chatgpt") {
    const session = getChatGPT();
    const model = session.models.find((m) => m.slug === session.model);
    sub = hasKey ? `Using ChatGPT plan${model?.name || session.model ? ` · ${model?.name || session.model}` : ""}` : session.connected && !session.sharing ? "Allow ChatGPT plan usage in Settings" : "Connect ChatGPT and choose a model";
  }
  if (next === "busy") { cls = "busy"; title = "AI is working…"; sub = "This can take a minute"; }
  if (next === "error") { cls = "error"; title = "Last AI request failed"; sub = message || "Check your connection in Settings"; }
  dot.className = `ai-dot ${cls}`;
  $("aiTitle").textContent = title;
  $("aiSub").textContent = sub;
  $("aiStatusCard").title = message || sub;
}
window.addEventListener("chatgpt-state", () => { if (getProvider() === "chatgpt" && $("aiDot")) setAiState(aiState); });

/* ── Units, new unit, games ──────────────────────────────────────── */
function loadWorksheet(data) {
  state.data = normalizeWorksheetExercises(JSON.parse(JSON.stringify(data)));
  const meta = state.data.meta || {};
  const { lingo, dictation, answer, header } = meta.layout || {};
  Object.assign(state.preview, { layout: { lingo, dictation, answer }, header: header || {},
    density: meta.density || "standard", textSize: meta.textSize || "standard", showAnswers: false });
}

/** Open a complete unit ({ form, data, plan }) in the preview and save it (used by the desktop self-test). */
function openUnit({ form, data, plan }) {
  applyForm(form, plan);
  loadWorksheet(data);
  state.plan = plan;
  state.sessionId = null;
  try {
    state.sessionId = saveWorksheetSession(form, state.data, state.plan);
  } catch { /* storage unavailable */ }
  emit("setup", "words", "level", "data", "library");
  go("preview", { force: true });
}

/** The Worksheets maker in js/made.js: the open unit is state.data + state.sessionId. */
function registerWorksheets() {
  registerMaker("unit", {
    openId: () => (state.data && state.sessionId) || null,
    open(id) {
      const s = getSavedSession(id);
      if (!s) return false;
      applyForm(s.form || {}, s.plan || null);
      loadWorksheet(s.data);
      state.plan = s.plan || state.plan;
      state.sessionId = s.id;
      emit("setup", "words", "level", "data");
      return true;
    },
    // The open unit changed on another computer: its new version, on the same screen.
    reload(id) {
      const s = getSavedSession(id);
      if (!s || state.sessionId !== id) return false;
      const view = state.view;
      applyForm(s.form || {}, s.plan || null);
      loadWorksheet(s.data);
      state.plan = s.plan || state.plan;
      state.view = view;
      emit("setup", "words", "level", "data");
      if (view === "preview") renderPreview();
      return true;
    },
    // Closed (deleted here or on another computer): the unit's words and sheets go, the class and book stay.
    // Deleted or gone while the teacher is in the maker: its start screen (Close and New unit go on by themselves).
    close(reason) {
      const view = state.view;
      resetState();
      state.view = view;
      emit("setup", "words", "data", "level");
      lastFlow = "setup";
      if (FLOW.includes(view) && reason !== "closed") go("sheets", { force: true, silent: true });
      if (view === "sheets") renderSheetsStart();
    },
    // A word list not yet made into worksheets is saved nowhere.
    precious: () => wsDraftPrecious(),
    edited: () => wsUnitEdited(),
    // The header's Close: the draft goes (the class and book stay) and Worksheets shows its start screen.
    discard() {
      const view = state.view;
      resetState();
      state.view = view;
      lastFlow = "setup";
      emit("setup", "words", "data", "level", "library");
      play("close");
      go("sheets", { force: true, silent: state.view === "sheets" });
    },
    busy: () => state.busy,
    // A word list that hasn't become worksheets yet is in no library entry.
    unsaved: () => !state.data && filledWords().length > 0,
  });
}

/** Ctrl+N, the header's Close / Start over, Home's "New unit": an open unit is closed (it stays in the
 *  Library); a word list that isn't worksheets yet is cleared after asking. Then Step 1. */
async function newUnit() {
  if (state.busy) { toast("Please wait for the AI to finish first.", "warn"); return; }
  if (state.data && state.sessionId) {
    closeMade("unit");
    go("setup", { force: true });
    return;
  }
  if (filledWords().length > 0 || state.freeform.trim()) {
    const ok = await confirmDialog({
      title: "Start over?",
      body: "This word list hasn't been turned into worksheets yet, so it isn't in your library. Clear it?",
      okLabel: "Clear and start over",
      tone: "brand",
      iconName: "refresh",
    });
    if (!ok) return;
    toast("Word list cleared.", "info", { ms: 2400 });
  }
  // A new unit starts with no words: they load only when the teacher picks them (Step 1 or "Load unit words").
  resetState();
  emit("setup", "words", "data", "level", "library");
  go("setup", { force: true });
}

function deckContext() {
  // Word-bank emojis are mostly generic fillers; games only get the trusted ones.
  const trusted = (row) => (row ? { ...row, emojis: engine.trustedBankEmoji(row) } : row);
  const lookup = (eng) => trusted(lookupCoursebookWord(eng, bookTitle(), unitNumber()));
  const label = `${bookTitle() || "Your unit"}${unitNumber() ? ` · Unit ${unitNumber()}` : ""}`;
  // Step 2 rows saved before the emoji fix may still hold the bank's filler for that word.
  const words = filledWords().map((w) => (engine.isJunkBankEmoji(w.english, w.emojis) ? { ...w, emojis: "" } : w));
  if (words.length >= 3) return { deck: buildArcadeDeck(words, lookup), title: label };
  const vocab = state.data?.lingoLauncher?.vocabulary || [];
  if (vocab.length >= 3) return { deck: buildArcadeDeck(vocab, lookup), title: label };
  if (isCpp()) {
    const picked = pickFromQuery(coursebookQuery()).map(trusted);
    if (picked.length >= 3) return { deck: buildArcadeDeck(picked, lookup), title: `${CPP_BOOKS[state.cpp.bookId].title} · Unit ${state.cpp.unit}` };
  }
  return null;
}

/** Draw a word's emojis in the chosen picture style (games and lessons use the same style as the worksheets).
 *  Picture-set tokens ("@w-house", js/pics.js) become illustrations in every style except "No pictures".
 *  keepText: also keep (escaped) the non-emoji text around the pictures. */
function picture(text, keepText = false) {
  const style = prefs.pictureStyle || "emoji";
  const str = String(text || "");
  if (str.includes("@")) {
    return str.split(/(@(?:w|c|ui)-[a-z0-9][a-z0-9-]*)/).map((part, i) => (i % 2 ? (style === "none" ? "" : picImg(part.slice(1))) : picture(part, keepText))).join("").trim();
  }
  return splitEmojiText(str).map((p) => {
    if (!p.emoji) return keepText ? esc(p.text) : "";
    if (style === "none") return "";
    if (style === "emoji" || style === "pictures") return esc(p.text);
    return pictureSvg(p.text, style) || "";
  }).join("").trim();
}

const savePlayPrefs = ({ sfx, tts }) => { prefs.sfx = sfx; prefs.tts = tts; savePrefs(); };
/** Lingo Arcade on its own (sidebar, Home): its own remembered words, chosen inside the arcade. */
function openGames() {
  openDeck([], "Choose your words", { standalone: true });
}

/** "Play games" on a worksheet unit: that unit's words. */
function worksheetGames() {
  const ctx = deckContext();
  if (!ctx) {
    toast("This worksheet unit needs at least 3 words first.", "info", { actions: [{ label: "Add words", run: () => go("words") }] });
    return;
  }
  openDeck(ctx.deck, ctx.title);
}

/** Worksheets → Step 3's "Practise them": a practice set with the unit's words for its class. */
function practiseWorksheet() {
  const ctx = deckContext();
  if (!ctx) { toast("This worksheet unit needs at least 4 words first.", "info", { actions: [{ label: "Add words", run: () => go("words") }] }); return; }
  startPractice({ levelId: state.profileId, words: ctx.deck.map((w) => ({ english: w.english, greek: w.greek || "" })), title: `${ctx.title} · Practice` });
}

function openDeck(deck, title, { standalone = false, checks = null, start = "" } = {}) {
  // "Choose your words" in the arcade picks coursebook rows; they get the same trusted pictures as a worksheet's words.
  const buildDeck = (rows) => buildArcadeDeck(rows.map((row) => ({ ...row, emojis: engine.trustedBankEmoji(row) })));
  openArcade({ deck, title, prefs: { sfx: prefs.sfx, tts: prefs.tts }, picture, onPrefs: savePlayPrefs, buildDeck, standalone, checks, start,
    manageClasses: () => openSettings({ tab: "students", focusKey: false }) });
}

/** Teach a curated lesson in the full-screen player. */
function teachLesson(id) {
  openLesson(id, {
    picture,
    prefs: { sfx: prefs.sfx, tts: prefs.tts },
    onPrefs: savePlayPrefs,
    calm: !!prefs.calmMotion,
    onPlayGames: (deck, title) => openDeck(deck, title),
    onLiveQuiz: (deck, title, checks) => openDeck(deck, title, { checks, start: "live" }),
  }).catch(lessonsToast);
}

/** "Live quiz" on a lesson: Lingo Live with the lesson's check questions (phones or answer cards). */
async function lessonLive(id) {
  try {
    const lesson = await loadLesson(id);
    const words = lessonWords(lesson);
    openDeck(lessonDeck(words), `${bookLabel(lesson)} · ${lesson.title}`, { checks: lessonLiveChecks(lesson, words), start: "live" });
  } catch (e) { lessonsToast(e); }
}

async function lessonGames(id) {
  try {
    const lesson = await loadLesson(id);
    openDeck(lessonDeck(lessonWords(lesson)), `${bookLabel(lesson)} · ${lesson.title}`);
  } catch (e) { lessonsToast(e); }
}

/* ── Wiring ──────────────────────────────────────────────────────── */
function wire() {
  $$(".sb-item[data-nav]").forEach((b) => b.addEventListener("click", () => go(b.dataset.nav)));
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-action]");
    if (a?.dataset.action === "open-arcade") openGames();
    if (a?.dataset.action === "ws-games") worksheetGames();
    if (a?.dataset.action === "open-projector") openProjector();
    if (a?.dataset.action === "open-cmd") openCommandPalette({ newUnit });
    const g = e.target.closest("[data-goto]");
    if (g) go(g.dataset.goto);
  });
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-ws-top] [data-mk-close]")) closeMaking("unit");
    if (e.target.closest("[data-ws-top] [data-mk-del]") && state.sessionId) deleteMade("unit", state.sessionId);
  });
  initSidebar();
  initFluentMotion();
  $("sbCmdBtn")?.addEventListener("click", () => openCommandPalette({ newUnit }));
  $("btnCmdPalette")?.addEventListener("click", () => openCommandPalette({ newUnit }));
  $("btnSettings").addEventListener("click", () => openSettings({ tab: "ai" }));
  $("aiStatusCard").addEventListener("click", () => openSettings({ tab: "ai", focusKey: true }));
  $("btnHelp").addEventListener("click", openHelp);
  const toggleTheme = () => {
    const nextDark = document.documentElement.dataset.theme !== "dark";
    prefs.theme = nextDark ? "dark" : "light";
    play(prefs.theme === "dark" ? "themeDark" : "themeLight");
    savePrefs();
    triggerThemeMorph(() => applyTheme(), $("btnTheme"));
  };
  actions.toggleTheme = toggleTheme;
  actions.openCommandPalette = () => openCommandPalette({ newUnit });
  $("btnTheme").addEventListener("click", toggleTheme);
  window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", () => { if (prefs.theme === "system") applyTheme(); });
  $("flowNext").addEventListener("click", flowNext);
  $("flowBack").addEventListener("click", flowBack);

  function printCurrent() {
    const id = { tests: "tsPrint" }[state.view];
    if (!id) return printSheet();
    if (!$(id) || $(id).disabled) return toast("Open or create a paper first.", "warn");
    $(id).click();
  }
  window.addEventListener("keydown", (e) => {
    if (e.defaultPrevented) return;
    // Settings opened over the arcade (Students & teams) closes with Esc too.
    if (e.key === "Escape" && hasOpenDialog() && isArcadeOpen()) { e.preventDefault(); closeTopDialog(); return; }
    if (isArcadeOpen() || isProjectorOpen() || isLessonOpen() || isPlayerOpen()) return;
    const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
    if (e.key === "Escape" && isCommandPaletteOpen()) { e.preventDefault(); closeCommandPalette(); return; }
    if (e.key === "Escape" && hasOpenDialog()) { e.preventDefault(); closeTopDialog(); return; }
    if (hasOpenDialog()) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "k") { e.preventDefault(); openCommandPalette({ newUnit }); return; }
    if (isCommandPaletteOpen()) return;
    if (mod && e.key.toLowerCase() === "b") { e.preventDefault(); toggleSidebarPin(); return; }
    if (mod && e.key.toLowerCase() === "n") { e.preventDefault(); newUnit(); return; }
    if (mod && e.key.toLowerCase() === "p") { e.preventDefault(); printCurrent(); return; }
    if (mod && e.key === "Enter") { e.preventDefault(); flowNext(); return; }
    if (e.altKey && /^[1-4]$/.test(e.key)) { e.preventDefault(); go(FLOW[Number(e.key) - 1]); return; }
    if (e.key === "?" && !typing) { e.preventDefault(); openHelp(); }
  });

  const d = desktop();
  d?.onMenu?.((action) => {
    if (action === "new") newUnit();
    if (action === "print") printCurrent();
  });
  d?.onDownloadDone?.(({ state: st, filename, path: savedAt }) => {
    if (st === "completed") toast(`Saved ${filename}.`, "ok", { actions: savedAt && d.showItemInFolder ? [{ label: "Show in folder", run: () => d.showItemInFolder(savedAt) }] : [] });
    else if (st === "interrupted") toast(`Saving ${filename} was interrupted.`, "error");
  });
  window.addEventListener("beforeunload", flushDraft);

  on("*", () => renderChrome());
}

/* ── Account sync (js/sync/) ─────────────────────────────────────── */
async function startSync() {
  try {
    await initSync({ askMerge });
  } catch (err) {
    console.error("sync start failed", err?.message || err); // the app works without it
  }
  // Settings are read once at start; take the synced copy, and keep it fresh when another computer changes it.
  Object.assign(prefs, readJSON("vm_prefs_v2", {}));
  window.addEventListener("vm-sync-changed", (e) => {
    const keys = e.detail?.keys || [];
    if (keys.includes("vm_prefs_v2")) { Object.assign(prefs, readJSON("vm_prefs_v2", {})); applyTheme(); configureAudio(soundPrefs()); }
    // Worksheets, tests or dictations changed on another computer: a maker whose open item was deleted there is emptied.
    // One changed there: the maker that has it open shows the new version (an edit here then builds on it, never on the old copy).
    if (keys.includes(SAVES_KEY) || keys.includes(DOCS_KEY)) { reconcile({ remote: true, changed: e.detail?.ids || {} }); emit("library"); }
    // The AI service chosen on another computer: the engine must use it too (not only the status card).
    if (keys.includes("vm_ai_provider")) void applyProvider().finally(() => setAiState());
    else if (keys.some((k) => k === "lingo_maker_api_key" || k === "vm_gemini_api_key")) setAiState();
  });
}

/* ── Boot ────────────────────────────────────────────────────────── */
async function boot() {
  wireImageFallback();
  try {
    const splash = window.__splash || { step() {}, done() {} };
    splash.step("Loading your units…", 18);
    await hydrateStorage();
    splash.step("Syncing your account…", 38);
    await startSync();
    applyTheme();
    splash.step("Preparing pictures and sounds…", 62);
    configureAudio(soundPrefs());
    await Promise.all([ensurePictureStyle(prefs.pictureStyle), initPics()]);
    initVoice();
    splash.step("Setting up your screens…", 82);

    loadDraft();
    if (state.sessionId) {
      const s = getSavedSession(state.sessionId);
      if (s) loadWorksheet(s.data);
      else state.sessionId = null;
    }
    registerWorksheets();
    wireSheetsStart();
    on("library", () => { if (state.view === "sheets") renderSheetsStart(); });

    Object.assign(actions, { go, openSettings, openArcade: openGames, openProjector, setAiState, picture, openMade,
      startPractice, playPractice: (id) => playPracticeSet(id), practiseWorksheet,
      settingsSaved: async () => { await ensurePictureStyle(prefs.pictureStyle); if (state.view === "preview") renderPreview(); } });
    initSetup();
    initWsRelations();
    initWords();
    initExercises();
    initPreview();
    initLibrary();
    initLessons({ teach: teachLesson, games: lessonGames, live: lessonLive });
    initStudio();
    initHome({ newUnit, openGames, worksheetGames });
    initInterfaceSounds();
    wire();
    // The pages started: tell the main process (a broken update is rolled back), and greet an update.
    initUpdates();
    // Worksheets an AI agent made through the Agent Bridge (if it is running) come into the Library.
    initAgentInbox();

    const d = desktop();
    if (d) {
      const info = await d.info().catch(() => null);
      $("appVersion").textContent = info ? `v${info.version}` : "";
    } else {
      const info = await fetch("/app-info").then((r) => (r.ok ? r.json() : null)).catch(() => null);
      $("appVersion").textContent = info?.version ? `v${info.version} · Web` : "Web";
    }
    setAiState();
    updateLibraryCount();
    if (FLOW.includes(state.view)) lastFlow = state.view;
    go("home", { silent: true });
    splash.done();
  } catch (err) {
    console.error(err);
    window.__splash?.done();
    const banner = document.createElement("div");
    banner.className = "callout danger";
    banner.style.cssText = "position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:999;max-width:640px";
    banner.textContent = `Vocab Master couldn't start: ${err.message}`;
    document.body.appendChild(banner);
  }
  // Hooks for the desktop smoke test.
  window.__LINGO_ENGINE__ = engine;
  window.__VM__ = { state, go, emit, openUnit, openGames, worksheetGames, openProjector, teachLesson, actions };
}

boot();
