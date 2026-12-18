/* Projector mode — anything the teacher made, on the board: a worksheet unit, a test (versions A and B, the
 * teacher's pack) or a read-aloud dictation (the student sheet, the teacher's copy, the wall strips), the open one
 * or any from the Library. Two ways to show it:
 *   Paper — the whole sheet, fitted to the screen's width; tap a line to reveal its answer.
 *   Focus — one part at a time, as large as the screen allows; ← → move between parts.
 * Pictures open large in a viewer. Space reveals the next answer, B blanks the screen, Esc steps back out.
 * What each thing shows is studio/projector-model.js (the same renderers as the paper). */
import { getAllSavedSessions, normalizeWorksheetExercises } from "../../app.js";
import { $, esc, icon, el, toast, timeAgo, hasOpenDialog, closeTopDialog } from "../ui.js";
import { actions } from "../actions.js";
import { facePic } from "../../arcade/avatars.js";
import { state, prefs } from "../state.js";
import { readJSON, writeJSON } from "../bridge.js";
import { openItem, recentDocs } from "../made.js";
import { play } from "../../arcade/audio.js";
import { solveLine, unsolveLine, placeLinks, resetLinks } from "./projector-solve.js";
import { classGame, fxLayer, countUp } from "./projector-game.js";
import { PROJECTOR_KINDS, projectorSheets, projectorCss, projectorTitle, firstSheet } from "../../studio/projector-model.js";

const PREFS_KEY = "vm_projector_v1";
const MAKER_OF = { tests: "test", dictation: "dictation", setup: "unit", words: "unit", exercises: "unit", preview: "unit" };

/* Inside the paper (shadow root): answers hidden until tapped, parts that can be focused, pictures that open large. */
const PJ_CSS = `
:host { all: initial; display: block; }
.worksheet { position: relative; display: flow-root; max-width: none; width: 210mm; margin: 0 auto; zoom: var(--pj-zoom, 1); }
.pj-focus > .pj-slide-on:last-child, .pj-focus .pj-slide-on { margin-bottom: 0; }
.pj-focus .st-strip { font-size: 1.5em; }
.pj-focus .key-grid { grid-template-columns: 1fr; }
.pj-focus .key-block .ex-item { font-size: 1.15em; }
.worksheet .ws-reuse { display: none; }
.pj:not(.revealed) .teacher-ans-pill, .pj.pj-solved .teacher-ans-pill,
.pj-mask-en:not(.revealed) .v-word, .pj-mask-el:not(.revealed) .v-greek,
.pj-mask-en:not(.revealed) > :not(.v-top), .pj-mask-el:not(.revealed) > :not(.v-top) {
  visibility: hidden;
}
.pj.pj-solved .teacher-ans-pill { display: none; }
.pj-mask-en:not(.revealed) .v-top, .pj-mask-el:not(.revealed) .v-top { background: #f3f1ff; }
.pj-mask-en.revealed .v-word, .pj-mask-el.revealed .v-greek { animation: pj-letter 420ms cubic-bezier(.34,1.56,.64,1) both; color: #4f3bd9; }
.teacher-ans-pill {
  display: inline-flex; align-items: center; margin-left: 8px; padding: 0 10px; min-height: 1.6em;
  border-radius: 99px; font: 700 0.95em/1.6 "Segoe UI", system-ui, sans-serif; color: #057a55; background: #d9f7ea;
  opacity: 0; transform: scale(0.6); transition: opacity 220ms, transform 320ms cubic-bezier(.34,1.56,.64,1);
  vertical-align: 1px; white-space: normal;
}
.pj.revealed .teacher-ans-pill { opacity: 1; transform: none; }

/* A line to tap: the next one breathes; a solved one glows once. */
.pj { position: relative; cursor: pointer; border-radius: 10px; transition: background 180ms, box-shadow 180ms; }
.ex-item.pj { margin-left: -8px; margin-right: -8px; padding-left: 8px; padding-right: 8px; }
.pj:hover { background: #f5f3ff; }
.pj.next { box-shadow: inset 4px 0 0 #7c5cff; background: linear-gradient(90deg, #f1edff, rgba(241, 237, 255, 0) 70%); }
td.pj.next, .pic-card.pj.next { box-shadow: inset 0 0 0 3px #7c5cff; background: #f7f5ff; }
.pj.next::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; border-radius: 4px; background: #7c5cff; animation: pj-breathe 1.8s ease-in-out infinite; }
td.pj.next::before, .pic-card.pj.next::before { display: none; }
.pj.revealed.pj-solved { animation: pj-glow 1.1s ease-out; }
@keyframes pj-breathe { 50% { box-shadow: 0 0 0 4px rgba(124, 92, 255, 0.25), 0 0 16px rgba(124, 92, 255, 0.6); } }
@keyframes pj-glow { 0% { background: #ede9fe; } 100% { background: transparent; } }

/* The answer, written in by hand (a felt pen, letter by letter). */
.pj-ink { font-family: "Fredoka", "Segoe Print", "Comic Sans MS", cursive; font-weight: 600; color: #4f3bd9; letter-spacing: 0.01em; white-space: pre-wrap; }
.pj-ink i, .pj-cell-ink { font-style: normal; display: inline-block; opacity: 0; transform: translateY(0.3em) scale(0.5) rotate(-10deg); animation: pj-letter 300ms cubic-bezier(.34,1.56,.64,1) var(--d, 0ms) forwards; }
@keyframes pj-letter { to { opacity: 1; transform: none; } }
.st-line:has(> .pj-ink) { width: auto; height: auto; padding: 0 0.35em 0.05em; line-height: 1.2; vertical-align: baseline; text-align: center; border-bottom: 2px solid #8b7dff; white-space: nowrap; }
.st-line.full:has(> .pj-ink), .st-line.grow:has(> .pj-ink) { text-align: left; white-space: normal; height: auto; min-height: 8mm; }
.st-line.full > .pj-ink { display: block; padding-top: 1.5mm; font-size: 1.05em; }
.pj-free { display: inline-block; margin: 0 0.3em; padding: 0 0.3em; border-bottom: 2px solid #8b7dff; }
td > .pj-free, .pic-line > .pj-free { margin: 0; }

/* A letter or a mark stamped into its box */
.pj-stamp { display: inline-block; animation: pj-stamp 440ms cubic-bezier(.2,1.5,.4,1) var(--d0, 0ms) both; }
.pj-stamp i { animation-duration: 1ms; }
@keyframes pj-stamp { 0% { opacity: 0; transform: scale(2.4) rotate(-18deg); } 60% { opacity: 1; transform: scale(0.9) rotate(4deg); } 100% { transform: none; } }
.st-tf-box:has(.pj-ink), .st-order-box:has(.pj-ink), .st-box:has(.pj-ink) { --pj-c: var(--pj-pair, #7c5cff); border-color: var(--pj-c); background: color-mix(in srgb, var(--pj-c) 10%, #fff); box-shadow: 0 0 0 3px color-mix(in srgb, var(--pj-c) 22%, transparent); transition: box-shadow 300ms; }
.st-tf-box .pj-ink, .st-order-box .pj-ink, .st-box .pj-ink { font-size: 1.15em; line-height: inherit; }
.pj-paired .pj-ink, .pj-paired.pj-ink { color: var(--pj-pair); }

/* The right option circled, the others faded */
.st-opt, .st-pic-opt { position: relative; transition: opacity 420ms, color 300ms; }
.pj-dim { opacity: 0.34; }
.st-opt.pj-right { color: #3b2ab3; font-weight: 700; }
.st-options.stack .st-opt.pj-right { align-self: flex-start; }
.st-opt.pj-right b { background: #6d4aff; border-color: #6d4aff; color: #fff; transition: background 300ms; }
.pj-ring { position: absolute; inset: -0.5em -0.7em; pointer-events: none; color: #e0368a; }
.st-pic-opt .pj-ring { inset: -6px; }
.pj-ring svg { display: block; width: 100%; height: 100%; overflow: visible; }
.pj-ring path { fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; vector-effect: non-scaling-stroke; stroke-dasharray: 1; stroke-dashoffset: 1; animation: pj-draw 560ms cubic-bezier(.6,0,.3,1) forwards; filter: drop-shadow(0 1px 2px rgba(224, 54, 138, 0.35)); }
@keyframes pj-draw { to { stroke-dashoffset: 0; } }

/* Letter boxes filled */
.st-cell.pj-filled { background: #f1edff; border-color: #a78bfa; }
.pj-cell-ink { font-family: "Fredoka", "Segoe Print", cursive; font-weight: 600; color: #4f3bd9; }

/* Matching: a line across the columns; the matched meaning lit in the pair's colour; the letter flying over. */
.pj-links { position: absolute; left: 0; top: 0; z-index: 2; pointer-events: none; overflow: visible; }
.pj-links path { fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-dasharray: 1; stroke-dashoffset: 1; opacity: 0.85; animation: pj-draw 620ms cubic-bezier(.6,0,.3,1) 120ms forwards; }
.pj-linked { background: color-mix(in srgb, var(--pj-pair) 12%, transparent); box-shadow: inset 3px 0 0 var(--pj-pair); border-radius: 6px; transition: background 300ms; }
.pj-linked > b { color: #fff; background: var(--pj-pair); border-radius: 5px; padding: 0 0.3em; }
.pj-fly { position: absolute; z-index: 5; pointer-events: none; padding: 2px 9px; border-radius: 99px; font: 700 15px/1.3 "Fredoka", system-ui, sans-serif; color: #fff; box-shadow: 0 6px 16px rgba(0, 0, 0, 0.25); }

/* The class game on the paper, in the line's margin so nothing covers the answer: the badge of whoever answers the
   next line (pulsing while the line waits to be marked), then the mark given. The ✓ ✗ ↷ buttons are in the footer. */
/* Their size and place are in screen pixels (divided by the paper's zoom), in the white margin left of the line. */
.pj-turn { --z: var(--pj-zoom, 1); position: absolute; left: calc(-35px / var(--z)); top: 0.1em; z-index: 3; display: grid; place-items: center; width: calc(27px / var(--z)); height: calc(27px / var(--z)); border-radius: 50%; font-size: calc(17px / var(--z)); line-height: 1; background: #fff; box-shadow: 0 0 0 2.5px var(--c), 0 4px 10px -2px color-mix(in srgb, var(--c) 70%, transparent); animation: pj-tag-in 380ms cubic-bezier(.34,1.56,.64,1) both, pj-tag 2.2s ease-in-out 400ms infinite; pointer-events: none; }
.pj-turn img.vpic { width: 84%; height: 84%; object-fit: contain; }
.ex-item.pj > .pj-turn { left: calc(8px - 35px / var(--z)); }
td > .pj-turn, .pic-card > .pj-turn { left: calc(-11px / var(--z)); top: calc(-11px / var(--z)); }
.pj-turn.wait { animation: pj-tag-in 380ms cubic-bezier(.34,1.56,.64,1) both, pj-wait 1.3s ease-out 380ms infinite; }
.pj-turn.nudge { animation: pj-nudge 650ms ease-out; }
@keyframes pj-tag-in { from { opacity: 0; transform: scale(0.3); } }
@keyframes pj-tag { 50% { transform: translateY(-2px); } }
@keyframes pj-wait { 0% { box-shadow: 0 0 0 2.5px var(--c), 0 0 0 0 color-mix(in srgb, var(--c) 55%, transparent); } 100% { box-shadow: 0 0 0 2.5px var(--c), 0 0 0 12px transparent; } }
@keyframes pj-nudge { 0%, 100% { transform: none; } 20% { transform: scale(1.35); box-shadow: 0 0 0 4px #fbbf24; } 45% { transform: scale(0.95); } 70% { transform: scale(1.12); } }
.pj.pj-pending { background: color-mix(in srgb, var(--pj-c, #7c5cff) 7%, transparent); box-shadow: inset 4px 0 0 var(--pj-c, #7c5cff); }
td.pj.pj-pending, .pic-card.pj.pj-pending { box-shadow: inset 0 0 0 3px var(--pj-c, #7c5cff); }
.pj-verdict { --z: var(--pj-zoom, 1); position: absolute; left: calc(-34px / var(--z)); top: 0.2em; z-index: 3; display: grid; place-items: center; width: calc(24px / var(--z)); height: calc(24px / var(--z)); border-radius: 50%; font: 800 calc(14px / var(--z))/1 system-ui, sans-serif; color: #fff; animation: pj-stamp 420ms cubic-bezier(.2,1.5,.4,1) both; pointer-events: none; }
.ex-item.pj > .pj-verdict { left: calc(8px - 34px / var(--z)); }
td > .pj-verdict, .pic-card > .pj-verdict { left: calc(-10px / var(--z)); top: calc(-10px / var(--z)); }
.pj-verdict.ok { background: #10b981; box-shadow: 0 0 0 3px #d1fae5; }
.pj-verdict.no { background: #f43f5e; box-shadow: 0 0 0 3px #ffe4e6; }
.pj-verdict.skip { background: #9ca3af; box-shadow: 0 0 0 3px #f3f4f6; }

img.pj-pic { cursor: zoom-in; transition: transform 160ms; }
img.pj-pic:hover { transform: scale(1.04); }
.pj-off { display: none !important; }
.pj-focus .ex-block, .pj-focus .key-block { break-inside: auto; margin-top: 0; }
.pj-slide-on { animation: pj-in 300ms cubic-bezier(.2,.8,.2,1) both; }
@keyframes pj-in { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
.st-strip { break-inside: avoid; }
.pj-split { display: flex; align-items: center; gap: 12px; margin: 14mm 0 6mm; font: 800 13pt/1 "Segoe UI", system-ui, sans-serif; letter-spacing: 0.08em; text-transform: uppercase; color: #5b4cf5; }
.pj-split::before, .pj-split::after { content: ""; flex: 1; height: 2px; background: #d9d4ff; }
@media (prefers-reduced-motion: reduce) {
  .pj.next::before, .pj-turn, .pj-ring path, .pj-links path { animation: none; stroke-dashoffset: 0; }
}
`;

let open = null;

/* ── What there is to show ─────────────────────────────────────────────────────────────────────────────── */
const loadPrefs = () => ({ mode: "paper", zoom: { paper: 1, focus: 1 }, game: { on: false, teams: 1, names: [] }, ...(readJSON(PREFS_KEY, {}) || {}) });
const unitDoc = (data) => normalizeWorksheetExercises(JSON.parse(JSON.stringify(data)));

/** The open worksheet unit, test and dictation: [{ kind, id, doc, title, sub, open: true }]. */
function openSources() {
  const out = [];
  if (state.data) out.push({ kind: "unit", id: state.sessionId || "open-unit", doc: () => state.data, label: libraryUnit(state.sessionId)?.label || "", open: true });
  for (const kind of ["test", "dictation"]) {
    const d = openItem(kind);
    if (d) out.push({ kind, id: d.id, doc: () => openItem(kind) || d, open: true });
  }
  return out.map(describe);
}

const libraryUnit = (id) => (id ? (getAllSavedSessions() || []).find((s) => s.id === id) : null);

/** Everything in the Library, newest first (what is open is listed once, under "Open now"). */
function librarySources() {
  const units = (getAllSavedSessions() || []).filter((s) => s?.data).map((s) => ({ kind: "unit", id: s.id, doc: () => unitDoc(s.data), label: s.label, savedAt: s.savedAt }));
  const docs = recentDocs().filter((d) => d?.kind === "test" || d?.kind === "dictation").map((d) => ({ kind: d.kind, id: d.id, doc: () => d, savedAt: d.savedAt || d.createdAt }));
  return [...units, ...docs].sort((a, b) => new Date(b.savedAt || 0) - new Date(a.savedAt || 0)).map(describe);
}

function describe(src) {
  const doc = src.doc();
  return { ...src, ...projectorTitle(src.kind, doc, { label: src.label }) };
}

/** What to show when the projector is opened without a choice: what the current screen has open, else the newest open thing. */
function defaultSource() {
  const list = openSources();
  const here = MAKER_OF[state.view];
  return list.find((s) => s.kind === here) || list[0] || null;
}

/** Can the projector show anything at all (the sidebar and Home ask)? */
export function projectorHasContent() {
  return !!state.data || !!openItem("test") || !!openItem("dictation") || (getAllSavedSessions() || []).some((s) => s?.data) || recentDocs().some((d) => d?.kind === "test" || d?.kind === "dictation");
}

/* ── The projector ─────────────────────────────────────────────────────────────────────────────────────── */
/**
 * Open the projector. source: { kind: "unit" | "test" | "dictation", id?, item? } (an item from the Library, or the
 * open one of that kind); nothing = what the current screen has open, else the chooser.
 */
export function openProjector(source = null) {
  if (open) return;
  const pick = source && typeof source === "object" && source.kind ? resolve(source) : defaultSource();
  if (!pick && !projectorHasContent()) {
    toast("Make a worksheet unit, a test or a dictation first — then show it here.", "warn");
    return;
  }
  build(pick);
}

function resolve({ kind, id, item }) {
  if (item) return describe({ kind, id: item.id, doc: () => (kind === "unit" ? unitDoc(item.data) : item), label: item.label });
  const opened = openSources().find((s) => s.kind === kind && (!id || s.id === id));
  if (opened) return opened;
  return librarySources().find((s) => s.kind === kind && s.id === id) || null;
}

function build(initial) {
  const saved = loadPrefs();
  const st = {
    src: null, doc: null, sheets: [], sheet: "", mode: saved.mode === "focus" ? "focus" : "paper",
    zoom: { paper: Number(saved.zoom?.paper) || 1, focus: Number(saved.zoom?.focus) || 1 },
    slides: [], slide: 0, pics: [], pic: -1, blank: false, gamePrefs: saved.game,
  };
  const root = el(`<div class="projector" role="dialog" aria-modal="true" aria-label="Projector mode">
    <div class="pj-bar">
      <button type="button" class="pj-source" data-source aria-haspopup="dialog" data-tip="Show something else" data-tip-pos="bottom">
        <span class="pj-source-ico"></span>
        <span class="pj-title"><small>Projector</small><strong></strong></span>
        ${icon("chevron-down", "i-sm")}
      </button>
      <div class="pj-tabs" role="tablist" aria-label="Sheet"></div>
      <div class="pj-tools">
        <select class="pj-vocab hidden" aria-label="Words to learn: what to hide">
          <option value="">Both languages</option>
          <option value="en">Hide English</option>
          <option value="el">Hide Greek</option>
        </select>
        <div class="pj-seg" role="group" aria-label="How to show it">
          <button type="button" data-mode="paper" data-tip="The whole sheet" data-tip-pos="bottom">${icon("file", "i-sm")}<span>Paper</span></button>
          <button type="button" data-mode="focus" data-tip="One part at a time, as large as the screen allows" data-tip-pos="bottom">${icon("target", "i-sm")}<span>Focus</span></button>
        </div>
        <button type="button" class="pj-game-btn" data-game aria-haspopup="dialog" aria-pressed="false" data-tip="Class game: teams, points and streaks (G)" data-tip-pos="bottom">${icon("trophy", "i-sm")}<span>Game</span></button>
        <button type="button" class="pj-btn" data-reveal>${icon("eye", "i-sm")}<span>Reveal all</span></button>
        <button type="button" class="pj-exit" data-exit aria-label="Exit the projector" data-tip="Exit (Esc)" data-tip-pos="bottom">${icon("x", "i-sm")}<span>Exit</span></button>
      </div>
      <dialog class="pj-confirm">
        <form method="dialog">
          <span class="pj-confirm-ico">${icon("eye")}</span>
          <p>Show the answers to the whole class?</p>
          <div><button class="pj-btn" value="cancel" autofocus>Cancel</button><button class="pj-btn primary" value="show">Show answers</button></div>
        </form>
      </dialog>
    </div>
    <div class="pj-progress hidden" aria-hidden="true"><i></i></div>
    <div class="pj-stage"><div class="pj-sheet"><div class="pj-paper"></div></div></div>
    <div class="pj-foot">
      <div class="pj-foot-side pj-count" aria-live="polite"></div>
      <div class="pj-foot-mid">
        <div class="pj-dock hidden"></div>
        <div class="pj-nav hidden">
          <button type="button" class="pj-nav-btn" data-step="-1" aria-label="Previous part">${icon("chevron-left")}</button>
          <div class="pj-nav-mid"><b class="pj-nav-label"></b><span class="pj-dots"></span></div>
          <button type="button" class="pj-nav-btn" data-step="1" aria-label="Next part">${icon("chevron-right")}</button>
        </div>
      </div>
      <div class="pj-foot-side pj-foot-end"><div class="pj-hint"></div><div class="pj-view" role="group" aria-label="Screen">
        <div class="pj-zoom" role="group" aria-label="Size">
          <button type="button" class="pj-icon" data-zoom="-1" aria-label="Smaller" data-tip="Smaller (−)" data-tip-pos="bottom">${icon("zoom-out", "i-sm")}</button>
          <button type="button" class="pj-zoom-v" data-zoom="0" data-tip="Fit to the screen (0)" data-tip-pos="bottom">100%</button>
          <button type="button" class="pj-icon" data-zoom="1" aria-label="Larger" data-tip="Larger (+)" data-tip-pos="bottom">${icon("zoom-in", "i-sm")}</button>
        </div>
        <button type="button" class="pj-icon" data-blank aria-label="Blank the screen" data-tip="Blank the screen (B)" data-tip-pos="bottom">${icon("eye-off", "i-sm")}</button>
        <button type="button" class="pj-icon" data-full aria-label="Full screen" data-tip="Full screen (F)" data-tip-pos="bottom">${icon("maximize", "i-sm")}</button>
        </div></div>
    </div>
    <div class="pj-viewer hidden" role="dialog" aria-label="Picture">
      <button type="button" class="pj-viewer-nav prev" data-pic="-1" aria-label="Previous picture">${icon("chevron-left")}</button>
      <figure><img alt="" draggable="false"><figcaption></figcaption></figure>
      <button type="button" class="pj-viewer-nav next" data-pic="1" aria-label="Next picture">${icon("chevron-right")}</button>
      <button type="button" class="pj-viewer-x" data-pic-close aria-label="Close the picture">${icon("x")}</button>
    </div>
    <div class="pj-menu hidden"></div>
    <div class="pj-done hidden" aria-live="polite"></div>
    <div class="pj-final hidden" role="dialog" aria-label="Results"></div>
    <div class="pj-blank hidden"><span>Press <kbd>B</kbd> or click to come back</span></div>
    <div class="pj-picker hidden" role="dialog" aria-label="What to show"></div>
  </div>`);
  $("overlayRoot").appendChild(root);
  const q = (s) => root.querySelector(s);
  const stage = q(".pj-stage");
  const shadow = q(".pj-paper").attachShadow({ mode: "open" });
  const vocab = q(".pj-vocab");
  const confirmKey = q(".pj-confirm");
  const positions = new Map();
  const ws = () => shadow.querySelector(".worksheet");
  const sheetInfo = () => st.sheets.find((s) => s.id === st.sheet) || st.sheets[0];
  const savePrefs = () => writeJSON(PREFS_KEY, { mode: st.mode, zoom: st.zoom, game: st.gamePrefs });

  /* ── Answers: solved on the paper ── */
  const fx = fxLayer(root);
  const game = classGame({
    dock: q(".pj-dock"), menu: q(".pj-menu"), button: q("[data-game]"), fx,
    saved: saved.game || {},
    onSave: (g) => { st.gamePrefs = g; savePrefs(); },
    onChange: (o = {}) => {
      if (o.reset) restartSheet({ keepScores: true });
      if (o.stopped) setPending(null);
      markNext();
      hint();
    },
    onVerdict: (v) => { if (v === "skip") skipLine(); else markLine(v === "1"); },
    // Settings → Students & teams opens over the projector (out of full screen, where a dialog can't show).
    onManage: () => {
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      actions.openSettings({ tab: "students", focusKey: false });
    },
  });
  const verdicts = new Map();
  const solved = new Map();
  const celebrated = new Set();
  let pending = null;
  const SOUND_OF = { write: "scribble", cells: "scribble", circle: "circle", box: "stamp", steps: "stamp", match: "stamp", pill: "scribble", mask: "pop" };
  const hosts = () => {
    const list = [...shadow.querySelectorAll(".pj")].filter(n => !n.closest(".pj-off"));
    // The vocabulary table reads down the left column, then down the right.
    return list.sort((a, b) => (Number(a.dataset.vocabNum) || Number.MAX_SAFE_INTEGER) - (Number(b.dataset.vocabNum) || Number.MAX_SAFE_INTEGER));
  };
  const isOpen = (n) => n.classList.contains("revealed");
  const partOf = (n) => n.closest(".ex-block, table.vocab-table") || null;
  const partName = (part) => {
    if (!part) return "";
    if (part.matches("table.vocab-table")) return "Words to learn";
    return (part.querySelector(".ex-num")?.textContent || "").trim() || "This part";
  };
  /** The badge of whoever answers, in the margin of the next line (teams, players); it pulses while the line waits. */
  const turnBadge = (host, wait) => {
    shadow.querySelectorAll(".pj-turn").forEach((n) => n.remove());
    if (!game.on || !host || game.mode === "class") return;
    const { side, player } = game.upNow();
    const who = player || side;
    const tag = document.createElement("span");
    tag.className = `pj-turn${wait ? " wait" : ""}`;
    tag.dataset.pjAdd = "";
    tag.style.setProperty("--c", side.color);
    tag.title = player && game.mode === "teams" ? `${player.name} · ${side.name}` : who.name;
    tag.innerHTML = facePic(who.emoji, { team: !player && side.kind === "team" });
    // A picture that can't load shows the emoji.
    tag.querySelector("img")?.addEventListener("error", () => { tag.textContent = who.emoji; }, { once: true });
    host.append(tag);
  };
  const tagTurn = (next) => { if (!pending) turnBadge(next, false); };
  /** The line just shown waits for ✓ ✗ ↷ (by the answering side's card in the footer). */
  const setPending = (host) => {
    shadow.querySelectorAll(".pj-pending").forEach((n) => { n.classList.remove("pj-pending"); n.style.removeProperty("--pj-c"); });
    pending = host && game.on ? host : null;
    game.setPending(!!pending);
    hint();
    if (!pending) { shadow.querySelectorAll(".pj-turn.wait").forEach((n) => n.remove()); return; }
    pending.classList.add("pj-pending");
    pending.style.setProperty("--pj-c", game.turnSide.color);
    if (game.mode === "class") shadow.querySelectorAll(".pj-turn").forEach((n) => n.remove());
    else turnBadge(pending, true);
  };
  const markNext = () => {
    const list = hosts();
    shadow.querySelectorAll(".pj.next").forEach((n) => n.classList.remove("next"));
    const next = list.find((n) => !isOpen(n));
    next?.classList.add("next");
    tagTurn(next);
    const can = !!sheetInfo()?.reveal && list.length > 0;
    const shown = list.filter(isOpen).length;
    const all = can && shown === list.length;
    q("[data-reveal]").classList.toggle("hidden", !can);
    // The game is for the whole sheet: it stays on offer in a part with nothing to answer (Focus).
    q("[data-game]").classList.toggle("hidden", !game.on && !(sheetInfo()?.reveal && shadow.querySelector(".pj")));
    const label = all ? "Hide all" : st.mode === "focus" ? "Reveal this part" : "Reveal all";
    q("[data-reveal] span").textContent = label;
    q("[data-reveal]").setAttribute("aria-label", label);
    q("[data-reveal]").querySelector("use")?.setAttribute("href", all ? "#i-eye-off" : "#i-eye");
    // How far the class is: the bar under the toolbar and the count in the corner (the whole sheet).
    const every = [...shadow.querySelectorAll(".pj")];
    const done = every.filter(isOpen).length;
    const bar = q(".pj-progress");
    bar.classList.toggle("hidden", !can);
    bar.querySelector("i").style.width = `${every.length ? (done / every.length) * 100 : 0}%`;
    bar.classList.toggle("full", every.length > 0 && done === every.length);
    q(".pj-count").innerHTML = can && every.length ? `<span class="pj-ring-count" style="--p:${done / every.length}"><b>${done}</b></span><span class="pj-count-label"><b>${done === every.length ? "All done!" : `${done} of ${every.length}`}</b>answers shown</span>` : "";
  };
  /** Show a line's answer: written into the paper, with its sound. quiet: no sound or effects (Reveal all). */
  const reveal = (host, { quiet = false } = {}) => {
    if (!host || isOpen(host)) return null;
    if (pending && pending !== host) setPending(null);
    host.classList.add("revealed");
    const res = host.querySelector(".teacher-ans-pill") ? solveLine(host) : { kind: "mask", el: host, ms: 260 };
    solved.set(host, res);
    if (!quiet) {
      play(SOUND_OF[res.kind] || "pop");
      if (res.kind === "match") setTimeout(() => play("match"), 260);
      setTimeout(() => { if (isOpen(host)) fx.burst(res.el, { count: 10, color: "#8b7dff", size: 0.7 }); }, Math.min(900, res.ms));
      if (game.on) setPending(host);
    }
    return res;
  };
  const conceal = (host) => {
    if (!host || !isOpen(host)) return;
    host.classList.remove("revealed");
    unsolveLine(host);
    solved.delete(host);
    const rec = verdicts.get(host);
    if (rec) { game.unmark(rec); verdicts.delete(host); }
    if (pending === host) setPending(null);
    celebrated.delete(partOf(host));
    celebrated.delete("sheet");
  };
  /** Mark the answer of a line right or wrong (Y / N): the one waiting, else the next line (revealed now). */
  const markLine = (right) => {
    if (!game.on || !sheetInfo()?.reveal) return false;
    let host = pending;
    if (!host) {
      host = hosts().find((n) => !isOpen(n));
      if (!host) return false;
      reveal(host);
      host.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    const res = solved.get(host) || { el: host, ms: 0 };
    setPending(null);
    const rec = game.mark(host, res.el || host, right);
    verdicts.set(host, rec);
    const v = document.createElement("span");
    v.className = `pj-verdict ${right ? "ok" : "no"}`;
    v.dataset.pjAdd = "";
    v.textContent = right ? "✓" : "✗";
    host.append(v);
    markNext();
    setTimeout(() => checkDone(host), right ? 1200 : 600);
    return true;
  };
  /** The class game keeps the line just shown until it is marked (Y / N) or skipped (S): nothing else is shown. */
  const mustMark = () => {
    if (!game.on || !pending || !isOpen(pending) || !pending.isConnected) return false;
    const badge = pending.querySelector(".pj-turn");
    play("warn");
    game.nudge();
    if (badge) { badge.classList.remove("nudge"); void badge.offsetWidth; badge.classList.add("nudge"); badge.addEventListener("animationend", () => badge.classList.remove("nudge"), { once: true }); }
    pending.scrollIntoView({ block: "center", behavior: "smooth" });
    return true;
  };
  /** Skip the line waiting to be marked: no points, the streak and the turn stay as they are. */
  const skipLine = () => {
    if (!game.on || !pending) return false;
    const host = pending;
    setPending(null);
    play("whoosh");
    const v = document.createElement("span");
    v.className = "pj-verdict skip";
    v.dataset.pjAdd = "";
    v.textContent = "–";
    v.title = "Skipped";
    host.append(v);
    markNext();
    setTimeout(() => checkDone(host), 300);
    return true;
  };
  const revealNext = () => {
    if (mustMark()) return true;
    const next = hosts().find((n) => !isOpen(n));
    if (!next) return false;
    const res = reveal(next);
    next.scrollIntoView({ block: "center", behavior: "smooth" });
    markNext();
    if (!game.on) setTimeout(() => checkDone(next), (res?.ms || 300) + 250);
    return true;
  };
  const hideLast = () => {
    const shown = hosts().filter(isOpen);
    if (!shown.length) return false;
    play("back");
    conceal(shown[shown.length - 1]);
    markNext();
    return true;
  };
  const revealAll = (on) => {
    const list = hosts();
    setPending(null);
    let k = 0;
    list.forEach((n) => {
      if (on && !isOpen(n)) {
        const d = Math.min(40 * k++, 900);
        if (d) setTimeout(() => { if (open && !isOpen(n)) { reveal(n, { quiet: true }); markNext(); } }, d);
        else reveal(n, { quiet: true });
      } else if (!on) conceal(n);
    });
    list.forEach((n) => { if (on) celebrated.add(partOf(n)); });
    if (on) celebrated.add("sheet");
    play(on ? "reveal" : "back");
    markNext();
  };

  /* ── A part finished, the sheet finished ── */
  const doneBox = q(".pj-done");
  let doneTimer = 0;
  const hideDone = () => { clearTimeout(doneTimer); doneBox.classList.add("hidden"); };
  doneBox.addEventListener("click", hideDone);
  const checkDone = (host) => {
    if (!open || !host?.isConnected) return;
    const every = [...shadow.querySelectorAll(".pj")];
    if (every.length && every.every(isOpen) && !celebrated.has("sheet")) {
      celebrated.add("sheet");
      const part = partOf(host);
      if (part) celebrated.add(part);
      setTimeout(showFinal, 350);
      return;
    }
    const part = partOf(host);
    if (!part || celebrated.has(part)) return;
    const lines = [...part.querySelectorAll(".pj")];
    if (!lines.length || !lines.every(isOpen)) return;
    celebrated.add(part);
    const judged = lines.map((n) => verdicts.get(n)).filter(Boolean);
    const right = judged.filter((r) => r.right).length;
    const stars = game.on ? game.starsFor(right, judged.length) : 3;
    const points = judged.reduce((a, r) => a + r.points, 0);
    doneBox.innerHTML = `<div class="pj-done-card">
      <div class="pj-done-stars">${[0, 1, 2].map((i) => `<span class="${i < stars ? "on" : ""}" style="--i:${i}">★</span>`).join("")}</div>
      <b>${esc(partName(part))} · done!</b>
      <small>${game.on && judged.length ? `${right} of ${judged.length} right${points ? ` · +${points} points` : ""}` : `${lines.length} ${lines.length === 1 ? "answer" : "answers"} checked`}</small>
      ${st.mode === "focus" && st.slide < st.slides.length - 1 ? `<em><kbd>Space</kbd> next part</em>` : ""}
    </div>`;
    doneBox.classList.remove("hidden");
    for (let i = 0; i < stars; i++) setTimeout(() => play("star", { rate: 1 + i * 0.06 }), 260 + i * 220);
    setTimeout(() => play("sparkle"), 260 + stars * 220);
    fx.confetti({ count: 70, originY: 0.42, spread: 0.8 });
    clearTimeout(doneTimer);
    doneTimer = setTimeout(hideDone, 2600);
  };
  const finalBox = q(".pj-final");
  const showFinal = () => {
    hideDone();
    const every = [...shadow.querySelectorAll(".pj")];
    const judged = [...verdicts.values()];
    const right = judged.filter((r) => r.right).length;
    let body;
    if (game.on && game.sides.length > 1) {
      const rank = game.ranking();
      const top = rank.filter((s) => s.place === 1);
      const order = [rank[1], rank[0], rank[2]].filter(Boolean);
      const players = game.mode === "players";
      const star = game.star();
      const rest = rank.slice(3);
      body = `<div class="pj-final-kicker">${icon("trophy")}Results</div>
        <h2>${top.length > 1 ? "It's a draw!" : `${esc(top[0].name)} ${players ? "wins" : "win"}!`}</h2>
        <div class="pj-podium">${order.map((s) => `<div class="pj-pod p${s.place}" style="--c:${s.color}"><span class="pj-pod-emoji">${game.badge(s, s.place === 1 ? "lg" : "md")}</span><b>${esc(s.name)}</b><span class="pj-pod-score" data-to="${s.score}">0</span><small>${s.right}/${s.tried} right · best streak ${s.best}</small><i>${s.place}</i></div>`).join("")}</div>
        ${star ? `<p class="pj-final-star"><span>Star player</span>${game.badge({ ...star, kind: "player" }, "sm")}<b>${esc(star.name)}</b><small>${star.score} points · ${star.right}/${star.tried} right</small></p>` : ""}
        ${rest.length ? `<p class="pj-final-more">${rest.slice(0, 8).map((s) => `<span>${s.place}. ${esc(s.name)} <b>${s.score}</b></span>`).join("")}${rest.length > 8 ? `<span>+${rest.length - 8} more</span>` : ""}</p>` : ""}`;
    } else if (game.on) {
      const s = game.sides[0];
      const stars = game.starsFor(s.right, s.tried);
      body = `<div class="pj-final-kicker">${icon("trophy")}Sheet complete</div>
        <h2>${stars === 3 ? "Brilliant work!" : stars === 2 ? "Great job!" : "Well done!"}</h2>
        <div class="pj-done-stars big">${[0, 1, 2].map((i) => `<span class="${i < stars ? "on" : ""}" style="--i:${i}">★</span>`).join("")}</div>
        <div class="pj-final-stats"><span><b class="pj-pod-score" data-to="${s.score}">0</b><small>points</small></span><span><b>${s.right}/${s.tried}</b><small>right</small></span><span><b>${s.best}</b><small>best streak</small></span></div>`;
    } else {
      body = `<div class="pj-final-kicker">${icon("check-circle")}Sheet complete</div>
        <h2>All ${every.length} answers checked!</h2>
        <p class="pj-final-note">Play it as a game next time: ${icon("trophy", "i-sm")} <b>Game</b> gives the class points, streaks and stars.</p>`;
    }
    finalBox.innerHTML = `<div class="pj-final-card">${body}
      <div class="pj-final-actions"><button type="button" class="pj-btn" data-final="paper">${icon("file", "i-sm")}Back to the paper</button><button type="button" class="pj-btn primary" data-final="again">${icon("refresh", "i-sm")}Play again</button></div></div>`;
    finalBox.classList.remove("hidden");
    play(game.on ? "drumroll" : "win");
    setTimeout(() => {
      if (finalBox.classList.contains("hidden")) return;
      if (game.on) play(game.sides.length > 1 ? "fanfare" : "win");
      finalBox.querySelectorAll("[data-to]").forEach((n) => countUp(n, Number(n.dataset.to), 0, 1100));
      fx.confetti({ count: 180, originY: 0.3 });
    }, game.on ? 1450 : 120);
    setTimeout(() => finalBox.querySelector('[data-final="again"]')?.focus(), 60);
  };
  const closeFinal = () => finalBox.classList.add("hidden");
  /** Every line hidden again (and, unless kept, the scores back to nought). */
  const restartSheet = ({ keepScores = false } = {}) => {
    verdicts.clear();
    [...shadow.querySelectorAll(".pj")].forEach((n) => { if (isOpen(n)) conceal(n); });
    verdicts.clear();
    celebrated.clear();
    setPending(null);
    if (!keepScores) game.reset();
    markNext();
  };
  finalBox.addEventListener("click", (e) => {
    const b = e.target.closest("[data-final]");
    if (!b) return;
    closeFinal();
    if (b.dataset.final === "again") {
      play("swoosh");
      restartSheet();
      if (st.mode === "focus") { st.slide = 0; layout(); } else stage.scrollTo({ top: 0, behavior: "smooth" });
    } else play("tap");
  });

  /* ── Parts (Focus) ── */
  // A part: an exercise or a test part, a key block, the word table, the marking scheme, a wall strip. The title band
  // and the section labels ("Let's practise") stay on the paper; Focus names the part under the screen instead.
  const findSlides = () => {
    const w = ws();
    if (!w) return [];
    const parts = [...w.querySelectorAll(".ex-block, .st-strip, table.vocab-table, table.st-scheme")].filter((n) => !n.parentElement.closest(".ex-block, .st-strip"));
    return parts.map((n) => ({ el: n, label: slideLabel(n) }));
  };
  const slideLabel = (n) => {
    const group = n.closest("[data-pj-group]")?.dataset.pjGroup;
    const named = (s) => (group ? `${group} · ${s}` : s);
    if (n.matches("table.vocab-table")) return named("Words to learn");
    if (n.matches("table.st-scheme")) return named("Marking scheme");
    if (n.matches(".st-strip")) return `Strip ${n.querySelector("span")?.textContent || ""}`.trim();
    const num = n.querySelector(".ex-num")?.textContent?.trim() || "";
    const head = (n.querySelector(".ex-heading")?.textContent || "").trim().replace(/\s+/g, " ");
    return named([num, head].filter(Boolean).join(" · ") || "Part");
  };
  const applyFocus = () => {
    const w = ws();
    if (!w) return;
    w.querySelectorAll(".pj-off").forEach((n) => n.classList.remove("pj-off"));
    w.querySelectorAll(".pj-slide-on").forEach((n) => n.classList.remove("pj-slide-on"));
    w.classList.toggle("pj-focus", st.mode === "focus");
    if (st.mode !== "focus" || !st.slides.length) return;
    st.slide = Math.max(0, Math.min(st.slides.length - 1, st.slide));
    const cur = st.slides[st.slide].el;
    // Everything off the path from the paper to this part is put away (the title is in the projector's bar).
    for (let node = cur; node && node !== w; node = node.parentElement) {
      [...node.parentElement.children].forEach((sib) => { if (sib !== node) sib.classList.add("pj-off"); });
    }
    cur.classList.add("pj-slide-on");
  };
  const go = (d) => {
    if (st.mode !== "focus" || !st.slides.length) return false;
    const to = Math.max(0, Math.min(st.slides.length - 1, st.slide + d));
    if (to === st.slide) return false;
    st.slide = to;
    play(d > 0 ? "whoosh" : "back");
    layout();
    return true;
  };

  /* ── Size ── */
  const MM = 3.7795;
  const PAPER_W = 210 * MM;
  // A part is never laid out narrower than this (tables, picture grids and columns are made for paper).
  const NARROW_W = 150 * MM;
  /** The room inside the stage's and the white sheet's padding. */
  const room = () => {
    const pad = (node, a, b) => { const cs = getComputedStyle(node); return parseFloat(cs[a]) + parseFloat(cs[b]); };
    const sheet = q(".pj-sheet");
    return {
      w: stage.clientWidth - pad(stage, "paddingLeft", "paddingRight") - pad(sheet, "paddingLeft", "paddingRight") - 4,
      h: stage.clientHeight - pad(stage, "paddingTop", "paddingBottom") - pad(sheet, "paddingTop", "paddingBottom") - 4,
    };
  };
  /**
   * Paper: the A4 sheet fitted to the screen's width. Focus: the part as large as fits the screen — it is laid out
   * to the screen's shape (between 150 mm and A4 wide) at the largest size whose height still fits; a part too long
   * for the screen keeps the paper's width and scrolls. The teacher's − / + multiply what fits.
   */
  const applyZoom = () => {
    const w = ws();
    if (!w) return;
    const { w: sw, h: sh } = room();
    const factor = st.zoom[st.mode];
    let z;
    let width = PAPER_W;
    if (st.mode === "paper" || !st.slides.length) {
      z = Math.max(0.6, Math.min(sw / PAPER_W, 2)) * factor;
    } else {
      const heightAt = (zz) => {
        w.style.setProperty("--pj-zoom", 1);
        w.style.width = `${Math.max(NARROW_W, Math.min(PAPER_W, sw / zz))}px`;
        return w.getBoundingClientRect().height * zz;
      };
      const zMin = sw / PAPER_W;
      const zMax = Math.max(zMin, Math.min(3.2, sw / NARROW_W));
      // A part a little taller than the screen is shown smaller so it fits; a long one (a reading text) scrolls.
      const tall = heightAt(zMin);
      let best = tall > sh ? Math.max(zMin * (sh / tall), zMin * 0.6) : zMin;
      if (tall <= sh) {
        let lo = zMin;
        let hi = zMax;
        if (heightAt(hi) <= sh) lo = hi;
        else for (let i = 0; i < 9; i++) { const mid = (lo + hi) / 2; if (heightAt(mid) <= sh) lo = mid; else hi = mid; }
        best = lo;
      }
      z = best * factor;
      width = Math.max(NARROW_W, Math.min(PAPER_W, sw / z));
    }
    w.style.width = `${width}px`;
    w.style.setProperty("--pj-zoom", z.toFixed(3));
    q(".pj-zoom-v").textContent = `${Math.round(factor * 100)}%`;
    placeLinks(w);
  };
  const layout = () => {
    applyFocus();
    applyZoom();
    const focus = st.mode === "focus" && st.slides.length;
    q(".pj-nav").classList.toggle("hidden", !focus);
    root.classList.toggle("is-focus", st.mode === "focus");
    root.querySelectorAll("[data-mode]").forEach((b) => b.classList.toggle("active", b.dataset.mode === st.mode));
    if (focus) {
      q(".pj-nav-label").textContent = st.slides[st.slide].label;
      q(".pj-dots").innerHTML = st.slides.length <= 24
        ? st.slides.map((_, i) => `<button type="button" class="${i === st.slide ? "on" : ""}" data-dot="${i}" aria-label="Part ${i + 1}"></button>`).join("")
        : `<small>${st.slide + 1} / ${st.slides.length}</small>`;
      q("[data-step='-1']").disabled = st.slide === 0;
      q("[data-step='1']").disabled = st.slide === st.slides.length - 1;
    }
    stage.scrollTop = 0;
    markNext();
    hint();
  };
  const hint = () => {
    const reveal = sheetInfo()?.reveal;
    const bits = [
      reveal ? "<span><kbd>Space</kbd> answer</span>" : "",
      // While a line waits, its ✓ ✗ ↷ buttons show their keys.
      reveal && game.on && !pending ? "<span><kbd>Y</kbd> right</span><span><kbd>N</kbd> wrong</span><span><kbd>S</kbd> skip</span>" : "",
      st.mode === "focus" ? "<span><kbd>←</kbd><kbd>→</kbd> parts</span>" : reveal && !game.on ? "<span><kbd>←</kbd> undo</span>" : "",
      !game.on || st.mode !== "focus" ? "<span><kbd>B</kbd> blank</span>" : "",
    ].filter(Boolean);
    q(".pj-hint").innerHTML = bits.join("");
    q(".pj-hint").title = reveal ? "Tap a line to show its answer, tap again to hide it. Tap a picture to see it large." : "Tap a picture to see it large.";
    fitHint();
  };
  /** The key hints that fit beside the scoreboard: the last ones give way, none is ever cut in half. */
  const fitHint = () => {
    const h = q(".pj-hint");
    const bits = [...h.children];
    bits.forEach((b) => { b.style.display = ""; });
    // Measured from the start: what spills over the far end is counted (the start side can't scroll).
    h.style.justifyContent = "flex-start";
    for (let i = bits.length - 1; i >= 0 && h.scrollWidth > h.clientWidth + 1; i--) bits[i].style.display = "none";
    h.style.justifyContent = "";
  };

  /* ── Drawing a sheet ── */
  const maskVocabulary = () => {
    shadow.querySelectorAll(".vocab-cell").forEach(cell => {
      cell.classList.remove("pj", "pj-mask-en", "pj-mask-el", "revealed", "next");
      if (vocab.value && cell.querySelector(".v-greek")) cell.classList.add("pj", "pj-mask-" + vocab.value);
    });
  };
  vocab.addEventListener("change", () => { maskVocabulary(); markNext(); vocab.blur(); });
  const render = () => {
    const info = sheetInfo();
    let html = "";
    try { html = info ? info.html() : ""; } catch (err) {
      console.error("Projector: the sheet could not be drawn", err);
      html = `<div class="worksheet"><p style="padding:30px;font:600 16px system-ui">This sheet couldn't be drawn. ${esc(err?.message || "")}</p></div>`;
    }
    resetLinks(shadow.querySelector(".worksheet"));
    shadow.innerHTML = `<style>${projectorCss(st.src.kind)}${PJ_CSS}</style>${html}`;
    verdicts.clear();
    solved.clear();
    celebrated.clear();
    pending = null;
    game.setPending(false);
    hideDone();
    closeFinal();
    // Two sheets in one (the teacher's packs of versions A and B): one paper, B's parts named "Version B".
    const sheets = [...shadow.querySelectorAll(".worksheet")];
    sheets.slice(1).forEach((extra, k) => {
      const tag = st.src.kind === "test" ? `Version ${"BCDE"[k]}` : `Sheet ${k + 2}`;
      sheets[0].append(el(`<div class="pj-split"><span>${esc(tag)}</span></div>`));
      [...extra.children].forEach((n) => { n.dataset.pjGroup = tag; sheets[0].append(n); });
      extra.remove();
    });
    // The answers to reveal: each pill's line (a question, a table cell, a picture card).
    if (info?.reveal) {
      shadow.querySelectorAll(".teacher-ans-pill").forEach((pill) => {
        (pill.closest(".ex-item, td, .st-starter, .pic-card") || pill.parentElement)?.classList.add("pj");
      });
    } else shadow.querySelectorAll(".teacher-ans-pill").forEach((p) => { p.style.opacity = 1; p.style.transform = "none"; });
    shadow.querySelectorAll("img").forEach((img) => img.classList.add("pj-pic"));
    st.slides = findSlides();
    vocab.classList.toggle("hidden", st.sheet !== "lingo" || !shadow.querySelector(".v-greek"));
    maskVocabulary();
    st.slide = positions.get(st.sheet)?.slide || 0;
    q(".pj-tabs").innerHTML = st.sheets.map((s) => `<button type="button" role="tab" class="${s.id === st.sheet ? "active" : ""}" aria-selected="${s.id === st.sheet}" data-sheet="${esc(s.id)}">${esc(s.label)}</button>`).join("");
    layout();
    if (st.mode === "paper") stage.scrollTop = positions.get(st.sheet)?.scroll || 0;
    // Pictures load after the first fit: fit again once they have a size.
    shadow.querySelectorAll("img").forEach((img) => { if (!img.complete) img.addEventListener("load", () => applyZoom(), { once: true }); });
  };

  const show = (src, sheetId) => {
    positions.clear();
    vocab.value = "";
    st.src = src;
    root.classList.remove("is-empty");
    st.doc = src.doc();
    st.sheets = projectorSheets(src.kind, st.doc, { schoolName: prefs.schoolName || "" });
    st.sheet = st.sheets.some((s) => s.id === sheetId) ? sheetId : firstSheet(src.kind, st.doc);
    q(".pj-title strong").textContent = src.title;
    q(".pj-title small").textContent = `${PROJECTOR_KINDS[src.kind].label}${src.sub ? ` · ${src.sub}` : ""}`;
    q(".pj-source-ico").innerHTML = icon(PROJECTOR_KINDS[src.kind].icon);
    q(".pj-source").dataset.kind = src.kind;
    render();
  };

  /* ── The chooser: what is open now, and everything in the Library ── */
  const picker = q(".pj-picker");
  let pickerQuery = "";
  const pickerList = () => {
    const openNow = openSources();
    const openIds = new Set(openNow.map((s) => `${s.kind}:${s.id}`));
    const lib = librarySources().filter((s) => !openIds.has(`${s.kind}:${s.id}`));
    const match = (s) => !pickerQuery || `${s.title} ${s.sub}`.toLowerCase().includes(pickerQuery);
    const row = (s) => `<button type="button" class="pj-pick${st.src && s.kind === st.src.kind && s.id === st.src.id ? " current" : ""}" data-pick="${esc(`${s.kind}:${s.id}`)}" data-kind="${s.kind}">
        <span class="pj-pick-ico">${icon(PROJECTOR_KINDS[s.kind].icon)}</span>
        <span class="pj-pick-text"><b>${esc(s.title)}</b><small>${esc([PROJECTOR_KINDS[s.kind].label, s.sub, s.open ? "on your screen" : s.savedAt ? timeAgo(s.savedAt) : ""].filter(Boolean).join(" · "))}</small></span>
      </button>`;
    const a = openNow.filter(match);
    const b = lib.filter(match).slice(0, 40);
    return { all: [...openNow, ...lib], html: `${a.length ? `<h4>On your screen</h4>${a.map(row).join("")}` : ""}${b.length ? `<h4>From your Library</h4>${b.map(row).join("")}` : ""}${!a.length && !b.length ? `<p class="pj-pick-empty">${pickerQuery ? "Nothing matches." : "Nothing made yet — a worksheet unit, a test or a dictation shows here."}</p>` : ""}` };
  };
  let pickerItems = [];
  const drawPicker = () => {
    const { all, html } = pickerList();
    pickerItems = all;
    picker.querySelector(".pj-pick-list").innerHTML = html;
  };
  const openPicker = () => {
    picker.innerHTML = `<div class="pj-pick-card">
        <div class="pj-pick-head"><b>What to show</b>${st.src ? `<button type="button" class="pj-icon" data-pick-close aria-label="Close">${icon("x")}</button>` : ""}</div>
        <label class="pj-pick-search">${icon("search", "i-sm")}<input type="search" placeholder="Search tests, units, dictations…" value="${esc(pickerQuery)}" autocomplete="off"></label>
        <div class="pj-pick-list"></div>
      </div>`;
    drawPicker();
    picker.classList.remove("hidden");
    picker.querySelector("input").addEventListener("input", (e) => { pickerQuery = e.target.value.trim().toLowerCase(); drawPicker(); });
    setTimeout(() => picker.querySelector("input")?.focus(), 30);
  };
  const closePicker = () => { if (!st.src) return; picker.classList.add("hidden"); };
  picker.addEventListener("click", (e) => {
    if (e.target === picker || e.target.closest("[data-pick-close]")) { closePicker(); return; }
    const b = e.target.closest("[data-pick]");
    if (!b) return;
    const s = pickerItems.find((x) => `${x.kind}:${x.id}` === b.dataset.pick);
    if (!s) return;
    play("tap");
    picker.classList.add("hidden");
    show(s);
  });

  /* ── Pictures ── */
  const viewer = q(".pj-viewer");
  const visiblePics = () => [...shadow.querySelectorAll("img.pj-pic")].filter((img) => !img.closest(".pj-off") && img.getAttribute("src"));
  const showPic = (i) => {
    st.pics = visiblePics();
    if (!st.pics.length) return;
    st.pic = (i + st.pics.length) % st.pics.length;
    const img = st.pics[st.pic];
    viewer.querySelector("img").src = img.currentSrc || img.src;
    // The number of the line or card the picture belongs to — never its word (that may be the answer).
    const card = img.closest(".pic-card, .ex-item, .st-story-pic, .st-speak-card, .st-mind-pic");
    const num = card?.querySelector(":scope > .item-num, small")?.textContent?.trim();
    viewer.querySelector("figcaption").textContent = `${num ? `${/^\d+$/.test(num) ? "No. " : ""}${num} · ` : ""}Picture ${st.pic + 1} of ${st.pics.length}`;
    viewer.querySelectorAll(".pj-viewer-nav").forEach((b) => b.classList.toggle("hidden", st.pics.length < 2));
    viewer.classList.remove("hidden");
  };
  const closePic = () => { viewer.classList.add("hidden"); st.pic = -1; };
  viewer.addEventListener("click", (e) => {
    const nav = e.target.closest("[data-pic]");
    if (nav) { play("tap"); showPic(st.pic + Number(nav.dataset.pic)); return; }
    if (e.target.closest("[data-pic-close]") || !e.target.closest("figure")) closePic();
  });

  /* ── Blank screen ── */
  const setBlank = (on) => { st.blank = on; q(".pj-blank").classList.toggle("hidden", !on); };
  q(".pj-blank").addEventListener("click", () => setBlank(false));

  /* ── The bar ── */
  q("[data-source]").addEventListener("click", () => { play("tap"); openPicker(); });
  const switchSheet = id => {
    positions.set(st.sheet, { slide: st.slide, scroll: stage.scrollTop });
    if (id === "answer" && st.mode === "focus") {
      const offset = st.doc.lingoLauncher?.practice?.length || 0;
      positions.set(id, { slide: st.sheet === "dictation" ? offset + st.slide : Math.max(0, st.slide - 1) });
    }
    play("tap");
    st.sheet = id;
    render();
  };
  q(".pj-tabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-sheet]");
    if (!b || b.dataset.sheet === st.sheet) return;
    if (b.dataset.sheet === "answer" || (st.src.kind === "dictation" && b.dataset.sheet === "teacher")) {
      confirmKey.returnValue = "";
      confirmKey.onclose = () => { if (confirmKey.returnValue === "show") switchSheet(b.dataset.sheet); };
      confirmKey.showModal();
    } else switchSheet(b.dataset.sheet);
  });
  root.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => {
    if (st.mode === b.dataset.mode) return;
    play("tap");
    // Focus starts at the part the teacher was looking at.
    if (b.dataset.mode === "focus") {
      const top = stage.getBoundingClientRect().top + 80;
      const k = st.slides.findIndex((s) => s.el.getBoundingClientRect().bottom > top);
      st.slide = Math.max(0, k);
    }
    st.mode = b.dataset.mode;
    savePrefs();
    layout();
    if (st.mode === "paper") st.slides[st.slide]?.el.scrollIntoView({ block: "start" });
  }));
  q("[data-reveal]").addEventListener("click", () => revealAll(!hosts().every(isOpen)));
  q("[data-game]").addEventListener("click", () => (game.menuOpen() ? game.closeMenu() : game.openMenu()));
  const zoomBy = (d) => {
    st.zoom[st.mode] = d === 0 ? 1 : Math.max(0.5, Math.min(2.5, Math.round((st.zoom[st.mode] + d * 0.1) * 10) / 10));
    savePrefs();
    applyZoom();
  };
  root.querySelectorAll("[data-zoom]").forEach((b) => b.addEventListener("click", () => zoomBy(Number(b.dataset.zoom))));
  q("[data-blank]").addEventListener("click", () => setBlank(true));
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else root.requestFullscreen?.().catch(() => {});
  };
  q("[data-full]").addEventListener("click", toggleFull);
  q(".pj-nav").addEventListener("click", (e) => {
    const s = e.target.closest("[data-step]");
    if (s) { go(Number(s.dataset.step)); return; }
    const d = e.target.closest("[data-dot]");
    if (d) { const to = Number(d.dataset.dot); if (to !== st.slide) { play("tap"); st.slide = to; layout(); } }
  });

  /* ── The paper: tap a line, tap a picture ── */
  shadow.addEventListener("click", (e) => {
    const path = e.composedPath();
    const img = path.find((n) => n.classList?.contains("pj-pic"));
    if (img) { e.stopPropagation(); play("tap"); showPic(visiblePics().indexOf(img)); return; }
    const ending = path.find(n => n.dataset?.pairIndex !== undefined);
    const host = ending ? ending.closest(".ws-pairs").children[Number(ending.dataset.pairIndex)]
      : path.find((n) => n.classList?.contains("pj"));
    if (!host) return;
    if (isOpen(host)) { play("back"); conceal(host); markNext(); return; }
    if (mustMark()) return;
    const res = reveal(host);
    markNext();
    if (!game.on) setTimeout(() => checkDone(host), (res?.ms || 300) + 250);
  });

  /* ── Keys ── */
  const typing = (e) => e.target?.closest?.("input, textarea, select");
  const onKey = (e) => {
    if (confirmKey.open || e.isComposing) return;
    // A dialog over the projector (Settings → Students & teams) has the keys; Esc closes it.
    if (hasOpenDialog()) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeTopDialog(); }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) {
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyR") e.preventDefault();
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault(); e.stopPropagation();
      if (!viewer.classList.contains("hidden")) closePic();
      else if (st.blank) setBlank(false);
      else if (game.menuOpen()) game.closeMenu();
      else if (!finalBox.classList.contains("hidden")) closeFinal();
      else if (!picker.classList.contains("hidden") && st.src) closePicker();
      else close();
      return;
    }
    if (!picker.classList.contains("hidden") || game.menuOpen() || typing(e)) return;
    if (!finalBox.classList.contains("hidden")) return;
    if (!viewer.classList.contains("hidden")) {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); showPic(st.pic + (e.key === "ArrowRight" ? 1 : -1)); }
      return;
    }
    const k = ({ KeyB: "b", KeyR: "r", KeyF: "f", KeyY: "y", KeyN: "n", KeyG: "g", KeyS: "s" })[e.code] || e.key;
    if (st.blank) { if (/^[bB.]$/.test(k) || k === " ") { e.preventDefault(); setBlank(false); } return; }
    if (k === "b" || k === "B" || k === ".") { e.preventDefault(); setBlank(true); return; }
    if (k === "f" || k === "F") { e.preventDefault(); toggleFull(); return; }
    if (k === "+" || k === "=") { e.preventDefault(); zoomBy(1); return; }
    if (k === "-" || k === "_") { e.preventDefault(); zoomBy(-1); return; }
    if (k === "0") { e.preventDefault(); zoomBy(0); return; }
    if (k === "r" || k === "R") { e.preventDefault(); q("[data-reveal]").click(); return; }
    if (k === "g" || k === "G") { e.preventDefault(); game.openMenu(); return; }
    const reveal = sheetInfo()?.reveal;
    if ((k === "y" || k === "n") && game.on && reveal) { e.preventDefault(); markLine(k === "y"); return; }
    if (k === "s" && game.on && pending) { e.preventDefault(); skipLine(); return; }
    if (k === " " && !doneBox.classList.contains("hidden")) hideDone();
    if (k === " " || k === "Enter") {
      e.preventDefault();
      // In Focus, when this part's answers are all shown, Space moves on to the next part.
      if (!(reveal && revealNext()) && st.mode === "focus") go(1);
      return;
    }
    if (k === "ArrowRight" || k === "PageDown" || k === "ArrowDown" && st.mode === "focus") {
      if (st.mode === "focus") { e.preventDefault(); go(1); } else if (k === "ArrowRight" && reveal) { e.preventDefault(); revealNext(); }
      return;
    }
    if (k === "ArrowLeft" || k === "PageUp" || k === "ArrowUp" && st.mode === "focus") {
      if (st.mode === "focus") { e.preventDefault(); go(-1); } else if (k === "ArrowLeft" && reveal) { e.preventDefault(); hideLast(); }
      return;
    }
    if (k === "Home" && st.mode === "focus") { e.preventDefault(); st.slide = 0; layout(); }
    if (k === "End" && st.mode === "focus") { e.preventDefault(); st.slide = st.slides.length - 1; layout(); }
  };
  window.addEventListener("keydown", onKey, true);
  let resizeTimer = 0;
  // The key hints give way to the scoreboard as it grows (a team's ✓ ✗ ↷, a narrower window).
  const hintFit = typeof ResizeObserver === "function" ? new ResizeObserver(() => fitHint()) : null;
  hintFit?.observe(q(".pj-hint"));
  const onResize = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { applyZoom(); fitHint(); }, 120); };
  window.addEventListener("resize", onResize);
  document.addEventListener("fullscreenchange", onResize);

  const close = () => {
    if (!open) return;
    open = null;
    game.destroy();
    hintFit?.disconnect();
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("resize", onResize);
    document.removeEventListener("fullscreenchange", onResize);
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    root.classList.add("closing");
    play("close");
    setTimeout(() => root.remove(), 200);
  };
  q("[data-exit]").addEventListener("click", close);
  open = { close };
  if (initial) show(initial, initial.kind === "unit" && initial.open && state.view === "preview" && state.preview.sheet === "dictation" ? "dictation" : undefined);
  else { root.classList.add("is-empty"); openPicker(); }
  play("launch");
}

export function isProjectorOpen() { return !!open; }
