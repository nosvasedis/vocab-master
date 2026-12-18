/* Read-aloud dictation — a step-by-step maker (like the Test Maker, in its own green): the words, the style, the
 * class and the sentences, then who writes them and how they are read; the last step is the paper with the
 * read-aloud player, print / PDF / Word for the student sheet, the teacher copy and the wall strips. */
import { recentSentences } from "../../studio/sentence-coach.js";
import { qualityHtml } from "../quality-ui.js";
import { schoolYearStart } from "../../studio/class-memory.js";
import { groupFor } from "../../studio/teaching.js";
import { CLASS_PROFILES, lookupCoursebookWord, downloadBlob } from "../../app.js";
import { state, prefs, LEVEL_COLORS, on } from "../state.js";
import { readJSON, writeJSON } from "../bridge.js";
import { productFileName } from "../../studio/file-names.js";
import {
  $, esc, icon, plural, toast, createSourcePicker, createPaper, fitPaper, askAi, aiErrorToast, profileBlock, levelLabel,
  makePicFor, safePaperHtml, pageControlsHtml, wirePageControls, printHtml, exportPdf, exportWord, packPdf, packWord, packBytes, savePack, recentDocs, saveDoc, segHtml, switchHtml, stepperHtml, owl, busyOverlay,
  wizardNav, createWizard, classMemoryBrief, classMemoryOn,
} from "./studio-common.js";
import { segmented, withBusy, setNavProgress, confirmDialog } from "../ui.js";
import { play } from "../../arcade/audio.js";
import { startHtml, wireStart } from "../maker-start.js";
import { actions } from "../actions.js";
import { dictationDefaults, dictationPrompt, bookSentences, buildDictationDoc, readAloudLines, dictationScore } from "../../studio/dictation.js";
import { DICTATION_STYLES } from "../../studio/tasks.js";
import { containsForm } from "../../studio/word-scope.js";
import { GRAMMAR_MENU, LEVEL_IDS, sentenceRange, DIFFICULTY, grammarLabel } from "../../studio/levels.js";
import { renderStudentPaper, renderTeacherPack, renderRunningStrips } from "../../studio/doc-render.js";
import { relabelDoc } from "../../studio/doc-model.js";
import { openHeaderDialog, paperWords } from "../header-dialog.js";
import { readDictation, dictationWav } from "../voices/listening.js";
import { voicePickerHtml, pickVoice, voiceNote, statusPill } from "./voice-ui.js";
import { openProjector } from "./projector.js";
import { registerMaker, openMade, closeMaking, deleteMade, rememberOpen, rememberedOpen, findMade, makerActsHtml, holdMaker, markDraft, draftMark } from "../made.js";

/** The header lines of the student paper and the teacher's pack the teacher can reword (Header dialog). */
const docWords = (meta = {}) => paperWords(meta, {
  schoolName: prefs.schoolName || "",
  titles: [["Title", meta.title || "Test"], ["Teacher’s pack", `${meta.title || "Test"} · Teacher’s pack`]],
  kinds: [["Subtitle", meta.subtitle || ""], ["Pack subtitle", "Answer key · scripts · marking"]],
});


const PREFS_KEY = "vm_dictation_prefs_v1";
const STYLE_ICON = { classic: "📝", gapped: "✏️", running: "🏃", dictogloss: "👂", picture: "🖼️" };
/** Which classes each style suits best (shown on the style cards). */
const STYLE_FOR = { classic: "Great for A–B", gapped: "Great for B–D", running: "Any class · gets them moving", dictogloss: "Great for D–E", picture: "Great for A–B" };
/** Mini paper specimens shown at the top of Step 2 style cards. */
const STYLE_PREVIEW = {
  classic: `<div class="sc-preview" aria-hidden="true"><div class="scp-line"><b>1.</b><i></i></div><div class="scp-line"><b>2.</b><i></i></div><div class="scp-line"><b>3.</b><i></i></div></div>`,
  gapped: `<div class="sc-preview" aria-hidden="true"><div class="scp-gap"><i></i><span class="scp-blank"></span><i></i></div><div class="scp-gap"><i></i><span class="scp-blank"></span><i></i></div></div>`,
  picture: `<div class="sc-preview" aria-hidden="true"><div class="scp-pic-row"><span class="scp-frame">🌄</span><span class="scp-write"><i></i><i></i></span></div></div>`,
  running: `<div class="sc-preview" aria-hidden="true"><div class="scp-strips"><span>#1 <i></i></span><span>#2 <i></i></span><span>#3 <i></i></span></div></div>`,
  dictogloss: `<div class="sc-preview" aria-hidden="true"><div class="scp-dg-words"><span>key</span><span>clue</span><span>plot</span></div><div class="scp-dg-lines"><i></i><i></i></div></div>`,
};
const STEPS = [
  { label: "Words", sub: "Unit or your list" },
  { label: "Style", sub: "How you dictate" },
  { label: "Sentences", sub: "Class and length" },
  { label: "Finish", sub: "Writer and reading" },
  { label: "Your dictation", sub: "Read aloud, print" },
];
const RESULT = STEPS.length - 1;

let picker;
let paper;
let wiz;
let built = false;
const dc = { spec: null, doc: null, sheet: "student", player: null, status: null, epoch: 0, stage: "start" };

function savePrefs() { writeJSON(PREFS_KEY, dc.spec); }
const grammarList = () => [...dc.spec.grammar, ...(dc.spec.grammarOwn?.trim() ? [grammarLabel(dc.spec.grammarOwn)] : [])];
const connectedStyle = () => dc.spec.style === "dictogloss" || dc.spec.style === "running";

export function initDictation() {
  const saved = readJSON(PREFS_KEY, null);
  dc.spec = saved?.levelId ? { ...dictationDefaults(saved.levelId), ...saved } : dictationDefaults("B_SENIOR");
  // Opening, closing and deleting go through js/made.js (the Library, Home and this screen's own list alike).
  registerMaker("dictation", {
    // Before the screen is first shown, the dictation left open last time counts as open.
    openId: () => (built ? dc.doc?.id : rememberedOpen("dictation")) || null,
    current: () => (built ? dc.doc : null),
    open(id) {
      const d = findMade("dictation", id);
      if (!d) return false;
      if (!built) build();
      openDoc(d);
      setStage("make");
      return true;
    },
    reveal() { dc.showResult = true; setStage("make"); },
    // Coming to the dictation maker from another screen: its start screen first (unless one was just opened, or Lingo is writing).
    enter(keep) { setStage(keep ? "make" : "start"); },
    // Choices made past Step 1 are saved nowhere until the dictation is made.
    precious: () => !dc.doc && (draftMark("dictation")?.step || 0) >= 1,
    discard() { if (!built) build(); resetDraft(); setStage("start"); renderAll(); },
    // Changed on another computer: the new version, on the sheet the teacher was looking at.
    reload(id) {
      const d = findMade("dictation", id);
      if (!d || !built || dc.doc?.id !== id) return false;
      const sheet = dc.sheet;
      openDoc(d);
      dc.sheet = sheet;
      dc.showResult = false;
      renderAll();
      return true;
    },
    close: () => closeDoc(),
    busy: () => !!dc.writing,
  });
}

/** The dictation on the paper (null = none); the open one is remembered for the next start. */
function setDoc(d) {
  dc.doc = d || null;
  rememberOpen("dictation", dc.doc?.id);
}

function openDoc(d) {
  stopReading();
  setDoc(relabelDoc(d));
  dc.spec = { ...dc.spec, ...d.spec };
  dc.sheet = d.sections?.[0]?.style === "running" ? "strips" : "student";
  dc.showResult = true;
}

/** Put the open dictation away (it stays in the Library) and start again at Step 1. */
function closeDoc() {
  dc.epoch++;
  // The dictation is in the Library: making it is over, so the start screen no longer offers to continue it.
  markDraft("dictation", null);
  if (!built) { rememberOpen("dictation", null); return; }
  stopReading();
  setDoc(null);
  dc.sheet = "student";
  renderAll();
  if (!dc.writing) { wiz.reset(); wiz.show(0, { scroll: false }); setStage("start"); }
}

/* ── The start screen (js/maker-start.js): what the teacher sees first on coming to the dictation maker ── */
function setStage(stage) {
  dc.stage = stage;
  const root = built && $("dictationView").querySelector(".mk");
  if (!root) return;
  root.dataset.stage = stage;
  if (stage === "start") renderStart();
  renderFoot();
}

function renderStart() {
  if (!built) return;
  const mark = draftMark("dictation");
  const styleOf = (d) => DICTATION_STYLES[d?.sections?.[0]?.style]?.label;
  let draft = null;
  if (dc.doc) {
    const sec = dc.doc.sections?.[0] || {};
    draft = { saved: true, title: `${styleOf(dc.doc) || "Read-aloud"} dictation`, sub: [dc.doc.meta?.label || dc.doc.meta?.bookTitle, plural(sec.sentences?.length || 0, "sentence")].filter(Boolean).join(" · "), step: RESULT, levelId: dc.doc.meta?.classProfile };
  } else if (mark) {
    const sel = picker.value();
    draft = { title: sel?.label || "Your dictation", sub: `${levelLabel(dc.spec.levelId)} · ${DICTATION_STYLES[dc.spec.style]?.label || ""} · ${plural(dc.spec.count, "sentence")}`, step: mark.step, levelId: dc.spec.levelId };
  }
  const recent = recentDocs("dictation").filter((d) => d.id !== dc.doc?.id).map((d) => ({
    id: d.id, levelId: d.meta?.classProfile, title: `${styleOf(d) || "Read-aloud"} dictation`, sub: d.meta?.label || d.meta?.bookTitle || "",
    meta: plural(d.sections?.[0]?.sentences?.length || 0, "sentence"), savedAt: d.savedAt,
  }));
  $("dcStart").innerHTML = startHtml("dictation", { levelId: dc.spec.levelId, draft, recent });
}

/** A new dictation: the class from the start screen with its own defaults; the teacher's writer choice and the book
 *  and unit stay, the rest starts afresh. */
function resetDraft(levelId = dc.spec.levelId) {
  dc.showResult = false;
  dc.epoch++;
  stopReading();
  setDoc(null);
  dc.spec = { ...dictationDefaults(levelId), source: dc.spec.source || "ai" };
  dc.sheet = "student";
  const sel = picker.value();
  picker.set({ kind: "unit", bookId: sel.bookId || "CPP1", units: sel.units?.length ? [sel.units[0]] : [1], sections: ["BQ", "A", "B"], focusMode: "key" });
  savePrefs();
  markDraft("dictation", null);
  wiz.reset();
}

function startNew(levelId) {
  if (dc.writing) { toast("Lingo is still writing — please wait a moment.", "warn"); return; }
  resetDraft(levelId);
  renderAll();
  wiz.show(0, { scroll: true });
  setStage("make");
  play("launch");
}

function wireStartScreen() {
  wireStart($("dcStart"), {
    onNew: (levelId) => {
      const unsaved = !dc.doc && (draftMark("dictation")?.step || 0) >= 1;
      if (!unsaved) { startNew(levelId); return; }
      confirmDialog({ title: "Start a new dictation?", body: "The dictation you were setting up hasn’t been made yet. Starting a new one clears it.", okLabel: "Start a new one", cancelLabel: "Keep it", tone: "brand", iconName: "plus" })
        .then((ok) => { if (ok) startNew(levelId); });
    },
    onContinue: () => {
      dc.showResult = false;
      if (dc.doc) { wiz.show(RESULT, { scroll: true }); setStage("make"); return; }
      wiz.show(Math.min(RESULT - 1, draftMark("dictation")?.step || 0), { scroll: true });
      setStage("make");
    },
    onDiscard: () => closeMaking("dictation"),
    onOpen: (id) => openMade("dictation", id),
    onLibrary: () => actions.go("library"),
    onAssistant: () => actions.go("assistant"),
  });
}

function stopReading() { if (dc.player) toggleRead(); }

function build() {
  const host = $("dictationView");
  const head = (title, sub) => `<header class="mk-page-head"><div><h2>${title}</h2><p>${sub}</p></div></header>`;
  host.innerHTML = `
  <div class="mk mk-dictation" data-stage="${dc.stage}">
    <header class="mk-top">
      <div class="mk-brand"><span class="mk-badge">${icon("mic")}</span><div><b>Read-aloud dictation</b><span id="dcSummary"></span></div></div>
      ${wizardNav(STEPS)}
      <div class="mk-acts" id="dcActs"></div>
    </header>
    <div class="mk-start" id="dcStart"></div>
    <div class="mk-body">
      <section class="mk-page">
        ${head("Which words?", "The sentences are built around these words: a coursebook unit, plus any words of your own.")}
        <div class="mk-card"><div id="dcSource"></div></div>
      </section>
      <section class="mk-page" hidden>
        ${head("How will you dictate?", "Not sure? <b>Classic</b> suits younger classes; <b>Gapped</b> or <b>Dictogloss</b> suit older ones.")}
        <div class="style-grid" id="dcStyles"></div>
      </section>
      <section class="mk-page" hidden>
        ${head("Your class &amp; the sentences", "The class sets the length and the language of every sentence — the numbers below start from its defaults.")}
        <div id="dcShape" class="mk-stack"></div>
      </section>
      <section class="mk-page" hidden>
        ${head("Final touches", "Who writes the sentences, how you read them, and what goes on the paper.")}
        <div class="mk-finish"><div class="mk-card" id="dcOptions"></div><aside class="mk-ready" id="dcReady"></aside></div>
      </section>
      <section class="mk-page mk-result" hidden>
        <aside class="mk-outline" id="dcOutline"></aside>
        <div class="mk-paper tb-paper">
          <div class="paper-toolbar tb-toolbar">
            <div id="dcSheetSeg">${segHtml("dcSheet", [["student", "Student sheet"], ["teacher", "Teacher copy"], ["strips", "Wall strips"]], dc.sheet)}</div>
            <span class="dc-actions">
              <button type="button" class="btn btn-sm" id="dcRead" disabled data-tip-pos="bottom" data-tip="Each sentence is read, then read again slowly, with time to write">${icon("volume", "i-sm")}<span>Read it aloud</span></button>
              <span class="export-pills tb-exports">
                <button type="button" class="btn btn-primary btn-sm" id="dcPack" disabled data-tip-pos="bottom" data-tip="The student sheet and the teacher copy (and the wall strips) as Word + PDF, and the reading as audio, in one folder">${icon("package", "i-sm")}<span>Export dictation pack</span></button>
                <button type="button" class="btn btn-secondary btn-sm" id="dcProject" disabled data-tip-pos="bottom" data-tip="Show it on the board: reveal each sentence to check, pictures large, wall strips one by one">${icon("monitor", "i-sm")}Projector</button>
                <button type="button" class="btn btn-secondary btn-sm" id="dcPrint" disabled>${icon("printer", "i-sm")}Print</button>
                <button type="button" class="btn btn-secondary btn-sm" id="dcPdf" disabled>${icon("pdf", "i-sm")}PDF</button>
                <button type="button" class="btn btn-secondary btn-sm" id="dcWord" disabled>${icon("word", "i-sm")}Word</button>
              </span>
            </span>
          </div>
          <div class="page-ctl-wrap hidden" id="dcPageCtl"></div>
          <div id="dcVoices"></div>
          <div id="dcProblems"></div>
          <div class="paper-stage tb-stage" id="dcStage"><div class="paper hidden" id="dcPaper"></div>
            <div class="mk-empty" id="dcEmpty">
              <div class="mk-empty-art"><img src="./assets/studio/maker-dictation.png" alt="" loading="lazy" /></div>
              <h3>Your dictation will appear here</h3>
              <p>Check the four steps, then press <b>Make my dictation</b>. You get a sheet for the children and a copy for you, and the app reads every sentence aloud with time to write.</p>
              <button type="button" class="btn btn-secondary" data-mk-go="3">${icon("arrow-left", "i-sm")}Back to Final touches</button>
            </div>
          </div>
        </div>
      </section>
    </div>
    <footer class="mk-foot">
      <button type="button" class="btn btn-ghost" id="dcBack">${icon("arrow-left", "i-sm")}<span>Back</span></button>
      <div class="mk-foot-mid"><div id="dcPlanNote"></div><div class="tb-meter" id="dcMeter"></div></div>
      <button type="button" class="btn btn-primary" id="dcNext"><span>Next</span>${icon("arrow-right", "i-sm")}</button>
    </footer>
  </div>`;
  wiz = createWizard(host.querySelector(".mk"), { onShow: () => { renderFoot(); if (wiz?.index === RESULT) fitPaper($("dcStage"), $("dcPaper")); } });
  picker = createSourcePicker({ multiUnit: false, onChange: () => { renderShape(); }, review: true, level: () => dc.spec.levelId, storeKey: "vm_dictation_source_v1" });
  picker.mount($("dcSource"));
  paper = createPaper($("dcPaper"));
  dc.sheetSeg = segmented(host.querySelector('[data-seg="dcSheet"]'), { value: dc.sheet, onChange: (v) => { dc.sheet = v; renderPaper(); } });
  new ResizeObserver(() => fitPaper($("dcStage"), $("dcPaper"))).observe($("dcStage"));

  $("dcBack").addEventListener("click", () => wiz.show(wiz.index - 1));
  $("dcNext").addEventListener("click", (e) => { if (wiz.index === RESULT - 1) generate(e.currentTarget); else wiz.show(wiz.index + 1); });
  $("dcStyles").addEventListener("click", (e) => {
    const b = e.target.closest("[data-style]");
    if (!b) return;
    dc.spec.style = b.dataset.style;
    savePrefs();
    renderStyles();
    renderShape();
  });
  const onControls = (e) => {
    const t = e.target;
    const step = t.closest("[data-stepper] [data-step]");
    if (step) {
      const box = step.closest("[data-stepper]");
      const k = box.dataset.stepper;
      dc.spec[k] = Math.max(Number(box.dataset.min), Math.min(Number(box.dataset.max), Number(dc.spec[k]) + Number(step.dataset.step) * (k === "textWords" ? 10 : 1)));
      savePrefs();
      renderShape();
      return;
    }
    const lvl = t.closest("[data-level]");
    if (lvl) { setLevel(lvl.dataset.level); return; }
    const src = t.closest("[data-source]");
    if (src) { dc.spec.source = src.dataset.source; savePrefs(); renderShape(); return; }
    const g = t.closest("[data-grammar]");
    if (g) {
      const v = g.dataset.grammar;
      if (v === "") { dc.spec.grammar = []; dc.spec.grammarOwn = ""; }
      else dc.spec.grammar = dc.spec.grammar.includes(v) ? dc.spec.grammar.filter((x) => x !== v) : [...dc.spec.grammar, v];
      savePrefs();
      renderShape();
    }
  };
  $("dcShape").addEventListener("click", onControls);
  $("dcShape").addEventListener("input", (e) => {
    if (e.target.id === "dcTopic") dc.spec.topic = e.target.value;
    if (e.target.id === "dcGrammarOwn") {
      dc.spec.grammarOwn = e.target.value;
      $("dcShape").querySelector('[data-grammar=""]')?.classList.toggle("active", !grammarList().length);
    }
    savePrefs();
    renderReady();
  });
  $("dcOptions").addEventListener("click", onControls);
  $("dcOptions").addEventListener("change", (e) => {
    const k = e.target.dataset.opt;
    if (k) { dc.spec[k] = e.target.checked; savePrefs(); if (dc.doc) { dc.doc.meta.greek = !!dc.spec.greek; renderPaper(); } }
  });
  $("dcReady").addEventListener("click", (e) => { const b = e.target.closest("#dcGenerate"); if (b) generate(b); });
  $("dcOutline").addEventListener("click", (e) => {
    const rating=e.target.closest("[data-sentence-feedback]")?.dataset.sentenceFeedback;
    if (rating && dc.doc && classMemoryOn()) {
      if (dc.doc.meta.sentenceFeedback===rating) delete dc.doc.meta.sentenceFeedback;
      else dc.doc.meta.sentenceFeedback=rating;
      saveDoc(dc.doc);
      renderOutline();
      return;
    }
    const again = e.target.closest("[data-again]");
    if (again) { generate(again); return; }
  });
  $("dcVoices").addEventListener("click", (e) => {
    // Other voices: a reading that was going starts again with them.
    if (pickVoice(e)) { const was = !!dc.player; if (was) toggleRead(); renderVoices(); if (was) toggleRead(); return; }
    const wav = e.target.closest("[data-dc-wav]");
    if (wav) saveReading(wav);
  });
  // Like the Test Maker's pack button: it says what it is doing (papers, audio, saving), so no spinner.
  $("dcPack").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    if (btn.disabled) return;
    btn.disabled = true;
    try { await exportDictationPack(btn); } catch (err) { toast(err.message || String(err), "error"); } finally { btn.disabled = !dc.doc; }
  });
  $("dcRead").addEventListener("click", toggleRead);
  $("dcPrint").addEventListener("click", () => printHtml(sheetHtml(), sheetTitle()));
  $("dcProject").addEventListener("click", () => { if (dc.doc) openProjector({ kind: "dictation", id: dc.doc.id }); });
  $("dcPdf").addEventListener("click", (e) => withBusy(e.currentTarget, () => exportPdf(sheetHtml(), sheetTitle(), fileBase())));
  $("dcWord").addEventListener("click", (e) => withBusy(e.currentTarget, () => exportWord(dc.doc, dc.sheet === "teacher" ? "teacher" : "student", fileBase()).catch((err) => toast(err.message, "error"))));
  wireStartScreen();
  $("dcActs").addEventListener("click", (e) => {
    if (e.target.closest("[data-mk-close]")) closeMaking("dictation");
    if (e.target.closest("[data-mk-del]") && dc.doc) deleteMade("dictation", dc.doc.id);
  });
  built = true;
  // The dictation that was open when the app last closed comes back (unless it was deleted meanwhile).
  const left = rememberedOpen("dictation");
  if (left) { const d = findMade("dictation", left); if (d) openDoc(d); else rememberOpen("dictation", null); }
  // Something saved, opened or deleted anywhere (Library, Home, another computer): refresh this screen's list.
  on("library", () => { if (state.view === "dictation") { if (dc.stage === "start") renderStart(); renderFoot(); } });
  wiz.show(0, { scroll: false });
}

function setLevel(levelId) {
  const keep = { style: dc.spec.style, grammar: dc.spec.grammar || [], grammarOwn: dc.spec.grammarOwn || "", topic: dc.spec.topic, source: dc.spec.source };
  dc.spec = { ...dictationDefaults(levelId), ...keep };
  savePrefs();
  renderAll();
  picker?.render(); // the review words belong to the class
  toast(`${levelLabel(levelId)} defaults: ${dc.spec.count} sentences of ${sentenceRange(levelId).join("–")} words.`, "info", { ms: 2600 });
}

/* Step 2: the five styles as big cards. */
function renderStyles() {
  $("dcStyles").innerHTML = Object.entries(DICTATION_STYLES).map(([id, s]) => `<button type="button" class="style-card${dc.spec.style === id ? " active" : ""}" data-style="${id}" aria-pressed="${dc.spec.style === id}">${STYLE_PREVIEW[id] || ""}<div class="sc-title-row"><span class="sc-ico">${STYLE_ICON[id]}</span><b>${esc(s.label)}</b></div><small>${esc(s.hint)}</small><span class="sc-best">${esc(STYLE_FOR[id] || "")}</span><span class="mk-tick">${icon("check", "i-xs")}</span></button>`).join("");
}

/* Step 3: the class (Worksheets level cards), the sentence settings, and the grammar and theme. */
function renderShape() {
  const s = dc.spec;
  const lvl = s.levelId;
  const p = CLASS_PROFILES[lvl];
  const [min, max] = sentenceRange(lvl, s.length, s.difficulty);
  const connected = connectedStyle();
  const book = s.source === "book";
  const chosen = grammarList();
  const menu = [...new Set([...(GRAMMAR_MENU[lvl] || []), ...s.grammar])];
  const unused = book ? `<p class="callout info mk-unused">${icon("info")}<span>The coursebook writes these sentences (Final touches), so grammar and theme aren’t used.</span></p>` : "";
  $("dcShape").innerHTML = `
    <div class="mk-card">
      <div class="mk-card-head"><span class="mk-card-ico">${icon("graduation")}</span><div><h3>Class</h3><p>Sets the length and the language of every sentence.</p></div></div>
      <div class="level-grid" role="radiogroup" aria-label="Class">${LEVEL_IDS.map((id) => {
    const lp = CLASS_PROFILES[id];
    return `<button type="button" class="level-card${id === lvl ? " selected" : ""}" data-level="${id}" role="radio" aria-checked="${id === lvl}" style="--lvl:${LEVEL_COLORS[id]}"><span class="lc-top"><span class="lc-letter">${esc(lp.label[0])}</span><span class="lc-check">${icon("check")}</span></span><span class="lc-name">${esc(lp.label)}</span><span class="lc-cefr">CEFR ${esc(lp.cefr)}</span><span class="lc-grade">${esc(lp.greekGrades)}</span></button>`;
  }).join("")}</div>
      <div class="level-detail"><span class="ld-item">${icon("graduation")}<span><strong>${esc(p.label)}</strong> · ages ${esc(p.ageRange)}</span></span><span class="ld-item">${icon("file")}<span>Sentences of <strong>${min}–${max} words</strong></span></span></div>
    </div>
    <div class="mk-card">
      <div class="mk-card-head"><span class="mk-card-ico">${icon("sliders")}</span><div><h3>The sentences</h3><p>${connected ? `${esc(DICTATION_STYLES[s.style].label)} uses one connected text.` : "How many, how long and how hard."}</p></div></div>
      <div class="dc-fields">
        ${connected
    ? `<div class="tb-field"><span class="st-lbl">Length of the text <small>about ${s.textWords} words</small></span><span class="dc-ctl">${stepperHtml("textWords", s.textWords, 20, 160)}<small class="st-note">words</small></span></div>`
    : `<div class="tb-field"><span class="st-lbl">How many sentences <small>${s.count} sentences</small></span>${stepperHtml("count", s.count, 3, 15)}</div>`}
        <div class="tb-field"><span class="st-lbl">Sentence length <small>${min}–${max} words each</small></span>${segHtml("length", [["short", "Short"], ["level", "For the class"], ["long", "Long"]], s.length)}</div>
        ${s.style === "picture" ? "" : `<div class="tb-field"><span class="st-lbl">Unit words in each sentence</span>${segHtml("targets", [[1, "1"], [2, "2"], [3, "3"]], s.targets)}</div>`}
        ${s.style === "gapped" ? `<div class="tb-field"><span class="st-lbl">Gaps in each sentence</span>${segHtml("gapsPerSentence", [[1, "1"], [2, "2"], [3, "3"]], s.gapsPerSentence)}</div>` : ""}
        <div class="tb-field"><span class="st-lbl">Difficulty</span>${segHtml("difficulty", Object.entries(DIFFICULTY).map(([k, v]) => [k, v.label.replace("Right for the class", "Just right")]), s.difficulty)}</div>
      </div>
    </div>
    <div class="mk-focus${book ? " mk-muted" : ""}">
      <div class="mk-card">
        <div class="mk-card-head"><span class="mk-card-ico">${icon("pencil")}</span><div><h3>Grammar to practise</h3><p>Most sentences will use it. Leave it to the class level, or choose one or more.</p></div></div>
        <div class="gram-chips"><button type="button" class="chip tb-default${chosen.length ? "" : " active"}" data-grammar="">${icon("graduation", "i-xs")}What the class knows</button>${menu.map((g) => `<button type="button" class="chip${s.grammar.includes(g) ? " active" : ""}" data-grammar="${esc(g)}">${esc(g)}</button>`).join("")}</div>
        <input class="input" id="dcGrammarOwn" placeholder="…or type your own, e.g. There is / there are" value="${esc(s.grammarOwn || "")}" />
      </div>
      <div class="mk-card">
        <div class="mk-card-head"><span class="mk-card-ico">${icon("bulb")}</span><div><h3>A theme</h3><p>One situation, so the sentences make sense together — or leave it to Lingo.</p></div></div>
        <input class="input" id="dcTopic" placeholder="e.g. a trip to the mountains, a birthday party" value="${esc(s.topic || "")}" />
      </div>
    </div>
    ${unused}`;
  $("dcShape").querySelectorAll("[data-segmented]").forEach((root) => {
    segmented(root, { value: String(s[root.dataset.seg]), onChange: (v) => { s[root.dataset.seg] = /^\d+$/.test(v) ? Number(v) : v; savePrefs(); renderShape(); } });
  });
  renderOptions();
}

/* Step 4: who writes the sentences, how they are read, the paper — and the summary with "Make my dictation". */
function renderOptions() {
  const s = dc.spec;
  const src = (id, ico, title, note) => `<button type="button" class="dc-src${s.source === id ? " active" : ""}" data-source="${id}" aria-pressed="${s.source === id}"><span class="dc-src-ico">${icon(ico, "i-sm")}</span><b>${title}</b><small>${note}</small></button>`;
  $("dcOptions").innerHTML = `
    <div class="mk-card-head"><span class="mk-card-ico">${icon("sparkles")}</span><div><h3>Who writes the sentences?</h3><p>The AI follows your grammar and theme; the coursebook’s own sentences are free and instant.</p></div></div>
    <div class="dc-srcs">${src("ai", "sparkles", "The AI, for my class", "Follows your grammar, theme and length · a few seconds")}${src("book", "book", "The coursebook", "Its own example sentences · free, instant, offline")}</div>
    <div class="mk-row"><span class="mk-lbl">Read each sentence</span>${segHtml("repeats", [[1, "once"], [2, "twice"], [3, "3 times"]], s.repeats)}</div>
    <div class="st-switches mk-switches">
      ${switchHtml("punctuationAloud", "Say the punctuation", "“comma”, “full stop” — great for younger classes", s.punctuationAloud)}
      ${switchHtml("greek", "Instructions also in Greek", "A small Greek line under the English one", s.greek)}
    </div>`;
  $("dcOptions").querySelectorAll("[data-segmented]").forEach((root) => {
    segmented(root, { value: String(s[root.dataset.seg]), onChange: (v) => { s[root.dataset.seg] = /^\d+$/.test(v) ? Number(v) : v; savePrefs(); renderOptions(); } });
  });
  renderReady();
  renderFoot();
}

function planProblem() {
  const words = picker?.value().focus || [];
  if (words.length < 3) return "Choose at least 3 words in step 1.";
  if (dc.spec.style === "picture" && words.filter((w) => makePicFor(words)(w.english)).length < 3) return "Picture dictation needs 3+ words that have pictures — choose more words or another style.";
  return "";
}

/** When the chosen words can't fill the sentence count: picture sentences need a different picture word
 *  each, book sentences need a book sentence per word. Said before making it, not discovered after. */
function countNote() {
  const s = dc.spec;
  if (connectedStyle() || !picker) return "";
  const sel = picker.value();
  const words = withExamples(sel.focus, sel.meta);
  if (s.style === "picture") {
    const n = words.filter((w) => makePicFor(words)(w.english)).length;
    if (n >= 3 && n < s.count) return `Only ${n} of your words have pictures, so this picture dictation will have ${n} sentences, not ${s.count}. Add words with pictures for more.`;
  }
  if (s.source === "book") {
    const n = words.filter((w) => w.example && containsForm(w.example, w.english)).length;
    if (n < s.count) return `Only ${n} of your words have a coursebook sentence, so the dictation will have ${n} sentences, not ${s.count}. Choose more words, or The AI as the writer.`;
  }
  return "";
}

function renderReady() {
  if (!picker || !$("dcReady")) return;
  const s = dc.spec;
  const sel = picker.value();
  const [min, max] = sentenceRange(s.levelId, s.length, s.difficulty);
  const prob = planProblem();
  // Own words the book has no example sentence for can't be in a coursebook dictation.
  const noBookSentence = withExamples(sel.focus.filter((w) => w.own), sel.meta).filter((w) => !w.example || !containsForm(w.example, w.english));
  const reads = { 1: "once", 2: "twice", 3: "3 times" }[s.repeats] || `${s.repeats} times`;
  const row =(ico, label, value, step) => `<button type="button" class="mk-ready-row" data-mk-go="${step}"><span>${icon(ico, "i-sm")}</span><small>${label}</small><b>${value}</b>${icon("pencil", "i-xs mk-ready-edit")}</button>`;
  $("dcReady").innerHTML = `
    <div class="mk-ready-head"><span class="mk-badge">${icon("mic")}</span><div><small>Ready to make</small><b>${STYLE_ICON[s.style] || ""} ${esc(DICTATION_STYLES[s.style]?.label || "")} dictation</b></div></div>
    <div class="mk-ready-rows">
      ${row(sel.kind === "unit" ? "book-open" : "list", "Words", `${esc(sel.label || "")}`, 0)}
      ${row("layers", "Style", esc(DICTATION_STYLES[s.style]?.label || ""), 1)}
      ${row("graduation", "Class", `${esc(levelLabel(s.levelId))} · ${connectedStyle() ? `≈ ${s.textWords} words` : `${s.count} × ${min}–${max} words`}`, 2)}
      ${row("pencil", "Grammar", s.source === "book" ? "The coursebook’s" : esc(grammarList().join(", ") || "What the class knows"), 2)}
      ${row(s.source === "book" ? "book" : "sparkles", "Writer", s.source === "book" ? "The coursebook" : "The AI", 3)}
      ${row("volume", "Reading", `Each sentence ${reads}`, 3)}
    </div>
    ${prob ? `<div class="callout warning">${icon("alert")}<span>${esc(prob)}</span></div>` : ""}
    ${!prob && countNote() ? `<div class="callout warning">${icon("alert")}<span>${esc(countNote())}</span></div>` : ""}
    ${s.source === "book" && noBookSentence.length ? `<div class="callout info">${icon("info")}<span>The coursebook has no sentence for ${esc(noBookSentence.map((w) => w.english).join(", "))}. Choose <b>The AI</b> as the writer to include ${noBookSentence.length === 1 ? "it" : "them"}.</span></div>` : ""}
    <button type="button" class="btn btn-magic btn-lg mk-go" id="dcGenerate"${prob ? " disabled" : ""}>${icon(s.source === "book" ? "book-open" : "sparkles")}${dc.doc ? "Make a new dictation" : "Make my dictation"}</button>
    <small class="mk-hint">${s.source === "book" ? "Instant — from the book’s example sentences." : "Usually 5–15 seconds."} Then press <b>Read it aloud</b> in class.</small>`;
}

/** The result page's side column. */
function renderOutline() {
  const d = dc.doc;
  if (!d) { $("dcOutline").innerHTML = `<div class="mk-outline-card"><small>Nothing made yet</small><b>Your dictation</b><p class="mk-hint">Press <b>Make my dictation</b> in Final touches.</p></div>`; return; }
  const sec = d.sections?.[0] || {};
  const n = sec.sentences?.length || 0;
  $("dcOutline").innerHTML = `
    <div class="mk-outline-card">
      <small>${esc(d.meta?.classLabel || levelLabel(d.meta?.classProfile))}</small>
      <b>${STYLE_ICON[sec.style] || ""} ${esc(DICTATION_STYLES[sec.style]?.label || "Read-aloud dictation")}</b>
      <span class="mk-hint">${esc(d.meta?.label || "")}</span>
      <div class="mk-outline-meter"><span><b>${n}</b> ${n === 1 ? "sentence" : "sentences"}</span><span><b>${readAloudLines(d).length}</b> to read</span></div>
    </div>
    <ol class="mk-outline-parts">${(sec.sentences || []).map((x, i) => `<li><div class="mk-op-row"><span class="mk-op-ico">${i + 1}</span><span class="mk-op-t"><b>${dc.sheet === "teacher" ? esc(x.text || "") : "Sentence " + (i + 1)}</b></span><span></span></div></li>`).join("")}</ol>
    <div class="mk-outline-acts">
      ${classMemoryOn() ? `<div class="dc-feedback" role="group" aria-label="How did these sentences suit the class?"><small>How did it suit the class? <span>Tap again to clear · helps the next dictations for this group</span></small><div class="dc-feedback-row">${[["hard","Too hard"],["right","Just right"]].map(([value,label])=>`<button type="button" data-sentence-feedback="${value}" class="chip${d.meta?.sentenceFeedback===value?" active":""}" aria-pressed="${d.meta?.sentenceFeedback===value}">${value === "right" ? icon("check", "i-xs") : icon("alert", "i-xs")}${label}</button>`).join("")}</div></div>` : ""}
      <button type="button" class="btn btn-secondary btn-sm" data-again>${icon("refresh", "i-sm")}Make it again</button>
      <button type="button" class="btn btn-ghost btn-sm" data-mk-go="1">${icon("layers", "i-sm")}Another style</button>
    </div>`;
}

/** The header line, the sticky bar (Back · what to fix or the size · Next / Make my dictation) and the step ticks. */
function renderFoot() {
  if (!picker || !wiz) return;
  const s = dc.spec;
  const sel = picker.value();
  const [min, max] = sentenceRange(s.levelId, s.length, s.difficulty);
  const prob = planProblem();
  $("dcSummary").textContent = `${sel?.label || "Choose the words"} · ${levelLabel(s.levelId)} · Group ${groupFor(s.levelId)} · ${DICTATION_STYLES[s.style]?.label || ""}`;
  const reads = { 1: "once", 2: "twice", 3: "3×" }[s.repeats] || `${s.repeats}×`;
  $("dcMeter").innerHTML = `${connectedStyle() ? `<b>≈${s.textWords}</b><span>words</span>` : `<b>${s.count}</b><span>${s.count === 1 ? "sentence" : "sentences"}</span>`}<i></i><b>${min}–${max}</b><span>each</span><i></i><b>${reads}</b><span>read</span>`;
  $("dcPlanNote").innerHTML = prob ? `<div class="callout warning">${icon("alert")}<span>${esc(prob)}</span></div>` : "";
  const i = wiz.index;
  const back = $("dcBack");
  back.style.visibility = i === 0 ? "hidden" : "visible";
  back.querySelector("span").textContent = i > 0 ? STEPS[i - 1].label : "";
  // Planning notes belong to the steps, not to the finished paper.
  $("dcPlanNote").hidden = i === RESULT;
  const next = $("dcNext");
  next.hidden = i === RESULT;
  next.className = `btn ${i === RESULT - 1 ? "btn-magic" : "btn-primary"}`;
  if (i < RESULT) next.querySelector("span").textContent = i === RESULT - 1 ? (dc.doc ? "Make a new dictation" : "Make my dictation") : `Next: ${STEPS[i + 1].label}`;
  next.disabled = i === RESULT - 1 && !!prob;
  const done = [1, 2];
  if ((sel?.focus || []).length >= 3) done.push(0);
  if (dc.doc) done.push(3);
  wiz.mark({ done, locked: dc.doc || dc.writing ? [] : [RESULT] });
  if (dc.stage === "start") {
    setNavProgress("dictation", dc.doc || draftMark("dictation") ? { count: STEPS.length, step: -1, done: [], text: sel?.label || "" } : {});
    $("dcActs").innerHTML = "";
    return;
  }
  setNavProgress("dictation", { count: STEPS.length, step: i, done: wiz.ticked, text: sel?.label || "Choose the words" });
  if (!dc.doc && !dc.writing) markDraft("dictation", i);
  $("dcActs").innerHTML = makerActsHtml("dictation", { open: !!dc.doc && !dc.writing, draft: !dc.doc && i >= 1 });
}

/* ── Generate ─────────────────────────────────────────────────────── */
/** Step 2 words carry no example sentence: borrow the coursebook's (same book and unit first). */
function withExamples(words, meta = {}) {
  return words.map((w) => (w.example ? w : { ...w, example: lookupCoursebookWord(w.english, meta.bookTitle || "", meta.unit)?.example || "" }));
}

async function generate(btn) {
  const sel = picker.value();
  const s = dc.spec;
  const words = withExamples(sel.focus, sel.meta);
  if (words.length < 3) { toast("Choose at least 3 words first.", "warn"); return; }
  const picFor = makePicFor(words);
  const pictureWords = words.filter((w) => picFor(w.english)).map((w) => w.english);
  if (s.style === "picture" && pictureWords.length < 3) { toast("Picture dictation needs 3+ words that have word-bank pictures.", "warn"); return; }
  const spec = { ...s, grammar: [...s.grammar, ...(s.grammarOwn?.trim() ? [grammarLabel(s.grammarOwn)] : [])] };
  const ctx = { meta: { ...sel.meta, label: sel.label, classLabel: levelLabel(s.levelId) }, picFor,
    seen: classMemoryOn() && s.source==="ai" ? recentSentences(recentDocs("dictation"),s.levelId,groupFor(s.levelId),schoolYearStart()) : new Set() };
  // "Make it again" replaces the open dictation in the Library; "Make my dictation" adds a new one.
  const sameClass = dc.doc?.meta?.classProfile === s.levelId && (dc.doc.meta.teachingGroup || 1) === groupFor(s.levelId);
  const againId = sameClass && btn?.dataset?.again !== undefined ? dc.doc.id : null;
  const epoch = dc.epoch;
  stopReading();
  dc.writing = true;
  wiz.show(RESULT);
  const stopBusy = s.source === "ai" ? busyOverlay($("dcStage"), { art: "lingo-listening", title: "Lingo is writing your dictation…", note: "Usually 5–15 seconds", steps: [[0, "Reading your words"], [2, `Writing sentences for ${levelLabel(s.levelId)}`], [6, "Checking that every sentence uses your words"], [14, "Almost there…"]] }) : () => {};
  await withBusy(btn, async () => {
    try {
      let raw;
      if (s.source === "book") {
        const pool = s.style === "picture" ? words.filter((w) => pictureWords.includes(w.english)) : words;
        raw = { sentences: bookSentences(spec, pool) };
        if (!raw.sentences.length) { toast("These words have no book sentences — try AI-written sentences.", "warn"); return; }
        if (s.style === "dictogloss" || s.style === "running") raw.text = raw.sentences.map((x) => x.text).join(" ");
      } else {
        const { system, user } = dictationPrompt(spec, words, { profileBlock: [profileBlock(s.levelId, "dictation"), classMemoryBrief(s.levelId, words)].filter(Boolean).join("\n"), pictureWords, avoid: againId ? (dc.doc?.sections?.[0]?.sentences || []).map((x) => x.text).filter(Boolean).slice(0, 15) : [] });
        raw = await askAi(system, user);
        const first = buildDictationDoc(spec, raw, words, ctx);
        // Editorial advice can rank existing drafts, but never start an extra provider call.
        const bad = first.sections[0].problems.filter(p=>!first.sections[0].advice.includes(p));
        const short = !connectedStyle() && first.sections[0].sentences.length < spec.count;
        // One retry when sentences are missing or many miss the brief; the better of the two is kept.
        if (short || !first.sections[0].sentences.length || bad.length >= Math.max(2, Math.ceil(first.sections[0].sentences.length / 3))) {
          const hint = [short ? `Write EXACTLY ${spec.count} sentences — last time there were only ${first.sections[0].sentences.length}.` : "", bad.length ? `Fix these problems:\n${first.sections[0].problems.join("\n")}` : ""].filter(Boolean).join("\n");
          const again = await askAi(system, user, { retryHint: hint });
          const second = buildDictationDoc(spec, again, words, ctx);
          if (dictationScore(second) > dictationScore(first)) raw = again;
        }
      }
      const made = buildDictationDoc(spec, raw, words, ctx);
      if (!made.sections[0].sentences.length) throw new Error("No usable sentences. Your last dictation is unchanged. Try different words or use coursebook examples.");
      if (againId) {
        if (epoch !== dc.epoch) return; // the dictation was closed or deleted meanwhile
        made.id = againId;
      }
      made.meta.layout = { ...(made.meta.layout || {}), ...(dc.spec.page || {}) };
      setDoc(made);
      saveDoc(dc.doc);
      dc.sheet = dc.doc.sections[0].style === "running" ? "strips" : "student";
      renderAll();
      const section = dc.doc.sections[0];
      const review = section.problems.length;
      toast(`Dictation ready: ${plural(section.sentences.length, "sentence")}.` + (review ? ` Check ${plural(review, "suggestion")} before printing.` : ""), review ? "warn" : "ok");
    } catch (e) {
      aiErrorToast(e);
    } finally {
      dc.writing = false;
      stopBusy();
      // Nothing made (an error, or no book sentences): back to Final touches.
      if (!dc.doc) wiz.show(RESULT - 1); else renderFoot();
    }
  });
}

/* ── Paper ────────────────────────────────────────────────────────── */
function sheetHtml(sheet = dc.sheet) {
  if (!dc.doc) return "";
  const layout = { layout: { schoolName: prefs.schoolName || "" } };
  if (sheet === "teacher") return renderTeacherPack(dc.doc, layout);
  if (sheet === "strips") return renderRunningStrips(dc.doc) || renderStudentPaper(dc.doc, layout);
  return renderStudentPaper(dc.doc, layout);
}

/** The reading as a WAV, made with the chosen voice exactly as “Read it aloud” reads it. */
const readingWav = () => dictationWav(readAloudLines(dc.doc), {
  repeats: dc.spec.repeats, levelId: dc.doc.meta.classProfile, punctuation: !!dc.spec.punctuationAloud,
  onStatus: (st) => { if (st.phase === "fallback") toast(st.message, "warn"); dc.status = st; renderVoices(); },
});
const audioName = () => `${productFileName("Dictation audio", dc.doc?.meta || {})}.wav`;

/** ⤓ in the voice bar: the reading as one audio file (like a listening track in the Test Maker). */
async function saveReading(btn) {
  if (!dc.doc || btn.disabled) return;
  if (dc.player) toggleRead();
  btn.disabled = true;
  try {
    const { blob, seconds } = await readingWav();
    downloadBlob(blob, audioName());
    if (!window.desktop) toast(`The reading was saved as audio (${Math.round(seconds / 60) || 1} min).`, "ok", { ms: 2500 });
  } catch (e) {
    toast(e.message || "The audio file could not be made.", "error");
  } finally {
    btn.disabled = false;
    dc.status = null;
    renderVoices();
  }
}

/**
 * The whole dictation in one folder, like the worksheets' and tests' packs: the student sheet and the teacher copy as
 * Word + PDF, the wall strips (running dictation) as PDF, and the reading as a WAV file.
 */
async function exportDictationPack(btn) {
  if (!dc.doc) return;
  if (dc.player) toggleRead();
  const meta = dc.doc.meta || {};
  const label = btn.querySelector("span");
  const say = (t) => { if (label) label.textContent = t; };
  const title = (sheet) => `${meta.title || "Read-aloud dictation"}${sheet === "teacher" ? " · Teacher" : sheet === "strips" ? " · Wall strips" : ""}`;
  try {
    say("Preparing the papers…");
    const student = productFileName("Dictation", meta);
    const teacher = productFileName("Dictation (teacher)", meta);
    const files = [
      await packWord(dc.doc, "student", student), await packPdf(sheetHtml("student"), title("student"), student),
      await packWord(dc.doc, "teacher", teacher), await packPdf(sheetHtml("teacher"), title("teacher"), teacher),
    ];
    if (renderRunningStrips(dc.doc)) { const strips = productFileName("Dictation (wall strips)", meta); files.push(await packPdf(sheetHtml("strips"), title("strips"), strips)); }
    if (readAloudLines(dc.doc).length) {
      say("Making the audio…");
      const { blob } = await readingWav();
      files.push(packBytes(new Uint8Array(await blob.arrayBuffer()), audioName()));
    }
    say("Saving…");
    await savePack({ folderName: productFileName("Dictation pack", meta), title: "Choose a folder for the dictation pack", files });
  } finally {
    say("Export dictation pack");
    dc.status = null;
    renderVoices();
  }
}
const sheetTitle = () => `${dc.doc?.meta?.title || "Read-aloud dictation"}${dc.sheet === "teacher" ? " · Teacher" : dc.sheet === "strips" ? " · Wall strips" : ""}`;
/** "Dictation, CPP1, Unit 5" · "Dictation (teacher), …" · "Dictation (wall strips), …" (studio/file-names.js). */
const fileBase = () => productFileName(dc.sheet === "teacher" ? "Dictation (teacher)" : dc.sheet === "strips" ? "Dictation (wall strips)" : "Dictation", dc.doc?.meta || {});

function renderPaper() {
  const has = !!dc.doc;
  $("dcPaper").classList.toggle("hidden", !has);
  $("dcEmpty").classList.toggle("hidden", has);
  $("dcSheetSeg").classList.toggle("hidden", !has);
  $("dictationView").classList.toggle("has-doc", has);
  ["dcRead", "dcPack", "dcProject", "dcPrint", "dcPdf", "dcWord"].forEach((id) => { $(id).disabled = !has; });
  renderVoices();
  renderOutline();
  renderFoot();
  const stripsBtn = document.querySelector('[data-seg="dcSheet"] [data-value="strips"]');
  if (stripsBtn) stripsBtn.hidden = dc.doc?.sections?.[0]?.style !== "running";
  if (dc.sheet === "strips" && stripsBtn?.hidden) dc.sheet = "student";
  dc.sheetSeg?.set(dc.sheet);
  $("dcPageCtl").classList.toggle("hidden", !has);
  if (!has) { paper.clear(); $("dcProblems").innerHTML = ""; return; }
  $("dcPageCtl").innerHTML = pageControlsHtml(dc.doc.meta.layout || {}, { strips: dc.sheet === "strips" });
  const setPage = (change) => {
    if (!dc.doc) return;
    dc.doc.meta.layout = { ...(dc.doc.meta.layout || {}), ...change };
    dc.spec.page = { ...(dc.spec.page || {}), ...change };
    savePrefs();
    saveDoc(dc.doc);
    renderPaper();
  };
  wirePageControls($("dcPageCtl"), setPage, () => openHeaderDialog({
    header: dc.doc.meta.layout?.header,
    words: docWords(dc.doc.meta), schoolName: prefs.schoolName || "", subtitle: "This dictation — and the next ones you make",
    onChange: (header) => setPage({ header }),
  }));
  paper.render(safePaperHtml(() => sheetHtml(), "dictation"));
  fitPaper($("dcStage"), $("dcPaper"));
  const probs = dc.doc.sections[0].problems || [];
  const advice = dc.doc.sections[0].advice || [];
  $("dcProblems").innerHTML = qualityHtml({
    what: "dictation",
    fix: probs.filter((p) => !advice.includes(p)).map((p) => ({ html: esc(p) })),
    optional: probs.filter((p) => advice.includes(p)),
  });
}

function toggleRead() {
  if (dc.player) { dc.player.stop(); dc.player = null; dc.status = null; setReadBtn(false); renderVoices(); return; }
  const lines = readAloudLines(dc.doc);
  if (!lines.length) return;
  setReadBtn(true);
  const items = () => dc.sheet === "teacher" ? [...paper.root.querySelectorAll(".st-key .ex-item")]
    : ["classic", "gapped"].includes(dc.doc.sections[0].style) ? [...paper.root.querySelectorAll(".st-item")] : [];
  let ctl = null;
  const mine = () => !!ctl && dc.player === ctl; // a stopped reading must not touch the next one
  ctl = readDictation(lines, {
    repeats: dc.spec.repeats,
    levelId: dc.doc.meta.classProfile,
    punctuation: !!dc.spec.punctuationAloud,
    onLine: (i) => { if (mine() || i === -1) items().forEach((el, k) => el.classList.toggle("st-playing", k === i)); },
    onStatus: (st) => {
      if (!mine()) return;
      if (st.phase === "fallback") toast(st.message, "warn");
      if (st.phase === "prepare" && dc.status?.phase === "play") return; // reading while the rest is made
      dc.status = st;
      renderVoices();
    },
    onEnd: () => { if (!mine()) return; dc.player = null; dc.status = null; setReadBtn(false); renderVoices(); },
  });
  dc.player = ctl;
}

/** Voices picker and the reader's status, above the paper. */
function renderVoices() {
  if (!dc.doc) { $("dcVoices").innerHTML = ""; return; }
  $("dcVoices").innerHTML = `<div class="listen-bar dc-voice-bar"><div class="lb-head">${icon("volume", "i-sm")}<b>Reading voice</b>${voicePickerHtml()}<button type="button" class="icon-btn sm" data-dc-wav data-tip="Save the reading as an audio file (WAV) — read exactly like Read it aloud, for a speaker or the class page" aria-label="Save the reading as audio">${icon("download", "i-sm")}</button>${statusPill(dc.status)}</div><small>${esc(voiceNote(readAloudLines(dc.doc).join(" ").length * Math.max(1, dc.spec.repeats || 2)))}</small></div>`;
}
function setReadBtn(on) {
  $("dcRead").innerHTML = `${icon(on ? "pause" : "volume", "i-sm")}<span>${on ? "Stop reading" : "Read it aloud"}</span>`;
}

function renderAll() {
  renderStyles();
  renderShape();
  renderPaper();
}

/** Called when the Dictation view is shown. */
export function renderDictationView(preset = null) {
  if (!built) build();
  if (preset) applyPreset(preset);
  renderAll();
  // A dictation opened from the Library shows its paper.
  if (dc.showResult && dc.stage === "make") { dc.showResult = false; wiz.show(RESULT, { scroll: false }); }
  setStage(dc.stage);
}

/** Settings handed over by the assistant: { levelId, style, count, grammar, topic, source: picker state }. */
export function applyPreset(p) {
  // The assistant's plan goes straight to the steps, not to the start screen.
  holdMaker("dictation");
  dc.stage = "make";
  dc.spec = { ...dictationDefaults(p.levelId || dc.spec.levelId), ...p.spec };
  if (p.picker) picker.set(p.picker);
  dc.epoch++;
  stopReading();
  setDoc(null);
  savePrefs();
  renderAll();
  wiz.show(RESULT - 1, { scroll: false });
}

/** Generate right away (assistant hand-off). */
export function generateNow() { return generate($("dcGenerate")); }

export const dictationState = dc;
