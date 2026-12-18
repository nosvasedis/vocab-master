/* Step 3 — the worksheet's exercises, laid out like the Test Maker's parts: one row per exercise on each sheet (the
 * exercise is a button to the library), one opens at a time with what the children do beside its own settings
 * (lines, difficulty, word box, the teacher's wish). Lingo's mix fills it for the class; then AI generation. */
import {
  CLASS_PROFILES, EXERCISE_LABELS,
  pickGenerationPlan, analyzeVocabFeatures, generateWorksheets, regenerateDictationOnly,
  regenerateLingoPracticeOnly, normalizeWorksheetExercises, saveWorksheetSession, findVocabGaps,
  writeWorksheetExercises, exerciseStatus,
  normalizeTune, isDefaultTune, tunedProfile,
} from "../../app.js";
import { $, esc, icon, plural, toast, segmented, confirmDialog, withBusy } from "../ui.js";
import { state, emit, on, buildForm, filledWords, bookTitle, unitNumber, pageRange, worksheetFreshness, detachWorksheet, prefs } from "../state.js";
import { getApiKey, isAiReady, getProvider, chatgptUsageLimited, manageChatGPTUsage } from "../bridge.js";
import { art as teacherArt } from "../teacher-art.js";
import { actions } from "../actions.js";
import { groupFor } from "../../studio/teaching.js";
import { stepperHtml, classMemoryBrief } from "./studio-common.js";
import { patchChecks } from "./check-list.js";
import { persistSession } from "./preview.js";
import { WS_HELP, helpModes, defaultHelp } from "../../studio/ws-paper.js";
import { openWorksheetLibrary, wsTask, wsBadges, sampleHtml } from "./task-library.js";
import { wsRelationNote, wordListPairs, WS_REL_TASKS } from "../../studio/ws-relations.js";
import {
  worksheetPreset, WS_TASKS, WS_SHEETS, WS_KINDS, WS_LEVELS, WS_ITEMS, WS_EXTRAS, wsTaskFit, wsBlock, planEntries, withEntries, wsTasksFor,
} from "../../studio/worksheet-tasks.js";

let lengthSeg;
let levelSeg;
let genTimer = null;
/** The open exercise ("dictation:2"), one at a time. */
let openKey = null;

const SHEETS = ["dictation", "lingo"];
const STAGES = [
  [0, "Reading your word list"],
  [4, "Choosing exercise formats for your class level"],
  [10, "Writing the Lingo Launcher practice"],
  [24, "Writing the Dictation exercises"],
  [44, "Checking that every word is tested"],
  [68, "Polishing sentences — almost there"],
  [100, "Still working — bigger units take a little longer"],
];

export function initExercises() {
  lengthSeg = segmented($("tuneLength"), { value: state.ex.tune?.length || "class", onChange: (v) => setTune({ length: v }) });
  levelSeg = segmented($("tuneLevel"), { value: state.ex.tune?.level || "class", onChange: (v) => setTune({ level: v }) });
  $("tuneItems").addEventListener("change", (e) => setTune({ items: Number(e.target.value) }));
  $("tuneExtras").addEventListener("change", (e) => setTune({ extras: Number(e.target.value) }));
  $("tuneItemsPills")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-tune-items]");
    if (b) setTune({ items: Number(b.dataset.tuneItems) });
  });
  $("tuneExtrasPills")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-tune-extras]");
    if (b) setTune({ extras: Number(b.dataset.tuneExtras) });
  });
  $("btnTuneReset").addEventListener("click", () => setTune(null));
  // -1 = "none": the mix leaves that sheet out (a unit can be only a Lingo Launcher or only a Dictation), never both.
  $("dictCount").addEventListener("change", (e) => { state.ex.dictCount = Number(e.target.value); if (state.ex.dictCount < 0 && state.ex.lingoCount < 0) state.ex.lingoCount = 0; newMix(); });
  $("lingoCount").addEventListener("change", (e) => { state.ex.lingoCount = Number(e.target.value); if (state.ex.lingoCount < 0 && state.ex.dictCount < 0) state.ex.dictCount = 0; newMix(); });
  $("btnShuffle").addEventListener("click", () => newMix());
  $("wsPresets").addEventListener("click", (e) => {
    const p = e.target.closest("[data-preset]");
    if (p) applyPreset(p.dataset.preset);
  });
  const view = $("wsParts").closest("[data-view]");
  view.addEventListener("click", (e) => {
    const go = e.target.closest(".ex-crosslink")?.dataset.go;
    if (go === "practice") actions.practiseWorksheet?.();
    else if (go) actions.go(go);
  });
  $("wsParts").addEventListener("click", onPartsClick);
  $("wsParts").addEventListener("input", onPartsInput);
  $("wsParts").addEventListener("change", onPartsChange);

  $("btnGenerate").addEventListener("click", () => runGenerate("full"));
  $("btnRegenDict").addEventListener("click", () => runGenerate("dictation"));
  $("btnRegenLingo").addEventListener("click", () => runGenerate("lingo"));
  $("genError").addEventListener("click", (e) => {
    if (e.target.closest("[data-action=usage]")) manageChatGPTUsage().catch(() => actions.openSettings());
    if (e.target.closest("[data-action=retry]")) runGenerate("full");
    if (e.target.closest("[data-action=settings]")) actions.openSettings();
  });

  // A new class gets Lingo's mix for it — unless the teacher built the plan, which keeps its exercises (the badges
  // then say which ones are a stretch or easy for the new class).
  on("level", () => { if (state.plan?.exerciseMode !== "custom") state.plan = null; });
  on("data", () => { renderGenerateCard(); if (state.view === "exercises") renderParts(); });
  on("setup", detachIfUnitChanged);
  $("genSummary").addEventListener("click", (e) => { const b = e.target.closest("[data-write-changed]"); if (b) writeChanged(b); });
  // Lingo's check: its buttons only do free things (add a suggested exercise, open one, go to Step 2).
  $("planChecks").addEventListener("click", (e) => {
    const add = e.target.closest("[data-suggest]");
    if (add) { addSuggested(add.dataset.suggestSheet, add.dataset.suggest); return; }
    const open = e.target.closest("[data-open-ex]");
    if (open) { openKey = open.dataset.openEx; renderParts(); $("wsParts").querySelector(`[data-key="${openKey}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }); return; }
    if (e.target.closest("[data-go-words]")) actions.go("words");
  });
}

/** A different book or unit was chosen: the open worksheets belong to the old unit. Put them away
 *  (they are safe in the Library) so nothing of the old word list reaches the new generation. */
function detachIfUnitChanged() {
  const fr = worksheetFreshness();
  if (!fr?.unitChanged || state.busy) return;
  detachWorksheet();
  emit("data");
  toast(`${fr.label || "The previous unit"}: worksheets are saved in your library. The new unit starts fresh.`, "info", {
    ms: 4200,
    actions: [{ label: "Library", run: () => actions.go("library") }],
  });
}

/** Called when the Exercises view is shown. */
export function enterExercises() {
  if (state.profileId && !hasExercises(state.plan)) newMix({ quiet: true });
  renderExercises();
}

const features = () => analyzeVocabFeatures(buildForm());
/** Any exercise in the plan, on either sheet (a unit may hold only one of the two sheets). */
const hasExercises = (plan) => !!(plan?.dictationTypes?.length || plan?.lingoTypes?.length);
const SHEET_SHORT = { dictation: "Dictation", lingo: "Lingo practice" };
const levelName = () => CLASS_PROFILES[state.profileId] ? `${CLASS_PROFILES[state.profileId].label} · Group ${groupFor(state.profileId)}` : "";

/* ── The plan: state.plan is the one source (types, counts, each exercise's settings, the fine-tuning) ── */
function commit(sheet, list) {
  state.plan = withEntries(state.plan, sheet, list);
  if (!isDefaultTune(state.ex.tune)) state.plan.tune = { ...normalizeTune(state.ex.tune) };
  emit("plan");
  renderExercises();
}

/*
 * The written sheets follow Step 3 the way the Test Maker's paper follows its parts: an exercise removed here leaves
 * the sheet at once, a moved one moves (an added or changed one waits for "Generate"). The sheet's exercise for a
 * row is found by position while the sheet and the plan list the same exercises; otherwise by its type when only one
 * exercise has it, and the sheet is left alone when that is unclear.
 */
const sheetList = (data, sheet) => (sheet === "dictation" ? data?.dictation?.exercises : data?.lingoLauncher?.practice);

function sheetIndex(plan, sheet, i) {
  const list = sheetList(state.data, sheet);
  const types = planEntries(plan, sheet).map((e) => e.type);
  if (!list?.length || !types[i]) return -1;
  if (types.length === list.length && types.every((t, k) => list[k]?.typeId === t)) return i;
  const found = list.map((ex, k) => (ex?.typeId === types[i] ? k : -1)).filter((k) => k >= 0);
  return found.length === 1 ? found[0] : -1;
}

/** Change a written sheet's exercises (change(list) edits the array), renumber them and keep the sheet's plan in step. */
function editSheet(sheet, change) {
  const list = sheetList(state.data, sheet);
  if (!list) return null;
  const before = JSON.parse(JSON.stringify(state.data));
  const gp = state.data.generationPlan;
  const entries = gp ? planEntries(gp, sheet) : null;
  change(list, entries);
  list.forEach((ex, k) => { ex.number = k + 1; });
  if (gp && entries) state.data.generationPlan = { ...withEntries(gp, sheet, entries), ...(gp.exerciseMode ? { exerciseMode: gp.exerciseMode } : {}) };
  state.data = normalizeWorksheetExercises(state.data);
  persistSession();
  emit("data");
  return before;
}

function restoreSheet(data) {
  if (!data) return;
  state.data = data;
  persistSession();
  emit("data");
}

/** Lingo's mix for the class (the old plan comes back with Undo). */
function newMix({ quiet = false } = {}) {
  if (!state.profileId) { state.plan = null; renderExercises(); return; }
  const before = state.plan;
  const tune = state.ex.tune;
  state.plan = pickGenerationPlan(state.profileId, {
    exerciseMode: "random",
    forceRandom: !!before,
    vocabFeatures: features(),
    tune,
    ...(state.ex.dictCount ? { dictationCount: Math.max(0, state.ex.dictCount) } : {}),
    ...(state.ex.lingoCount ? { lingoCount: Math.max(0, state.ex.lingoCount) } : {}),
  });
  openKey = null;
  emit("plan");
  renderExercises();
  if (!quiet && hasExercises(before)) {
    toast(`A new mix for ${levelName()}.`, "ok", { ms: 3200, actions: [{ label: "Undo", run: () => { state.plan = before; emit("plan"); renderExercises(); } }] });
  }
}

/* ── Fine-tuning for every exercise: it rides on the plan, so changing it never reshuffles the exercises ── */
function setTune(patch) {
  state.ex.tune = patch ? normalizeTune({ ...state.ex.tune, ...patch }) : normalizeTune(null);
  if (state.plan) {
    const { tune: _old, ...rest } = state.plan;
    state.plan = isDefaultTune(state.ex.tune) ? rest : { ...rest, tune: { ...state.ex.tune } };
  }
  emit("plan");
  renderExercises();
}

function renderTune() {
  const t = normalizeTune(state.ex.tune);
  const base = tunedProfile(state.profileId, null);
  $("tunePanel").classList.toggle("hidden", !base);
  if (!base) return;
  const p = tunedProfile(state.profileId, t);
  const sel = $("tuneItems");
  sel.innerHTML = [`<option value="0">For the class (${base.itemsPerExercise})</option>`,
    ...[3, 4, 5, 6, 7, 8].filter((n) => n !== base.itemsPerExercise).map((n) => `<option value="${n}">${n} lines</option>`)].join("");
  const curItems = t.items && t.items !== base.itemsPerExercise ? t.items : 0;
  sel.value = String(curItems);
  const itemsHost = $("tuneItemsPills");
  if (itemsHost) {
    const opts = [[0, `Auto (${base.itemsPerExercise})`], ...[3, 4, 5, 6, 7, 8].filter((n) => n !== base.itemsPerExercise).map((n) => [n, String(n)])];
    itemsHost.innerHTML = opts.map(([v, label]) => `<button type="button" role="radio" aria-checked="${curItems === v}" class="tune-pill${curItems === v ? " active" : ""}" data-tune-items="${v}">${esc(label)}</button>`).join("");
  }
  $("tuneExtras").value = String(t.extras);
  const extrasHost = $("tuneExtrasPills");
  if (extrasHost) {
    const opts = [[0, "None"], [1, "+1"], [2, "+2"], [3, "+3"]];
    extrasHost.innerHTML = opts.map(([v, label]) => `<button type="button" role="radio" aria-checked="${t.extras === v}" class="tune-pill${t.extras === v ? " active" : ""}" data-tune-extras="${v}">${esc(label)}</button>`).join("");
  }
  lengthSeg?.set(t.length);
  levelSeg?.set(t.level);
  const level = { easier: "a bit easier", class: "", harder: "a bit harder" }[t.level];
  $("tuneHint").textContent = `${p.itemsPerExercise} lines per exercise · sentences up to ${p.maxSentenceWords} words${level ? ` · ${level}` : ""}${t.extras ? ` · +${t.extras} in word boxes` : ""}`;
  $("btnTuneReset").classList.toggle("hidden", isDefaultTune(t));
  $("tunePanel").classList.toggle("tuned", !isDefaultTune(t));
}

/* ── Presets: a starting set made of the exercises that suit the class and the word list ── */
function applyPreset(name) {
  if (!state.profileId) return;
  const before = state.plan;
  const { dictation: dict, lingo } = worksheetPreset(name, state.profileId, features(), state.ex);
  if ((!dict.length && state.ex.dictCount >= 0) || (!lingo.length && state.ex.lingoCount >= 0)) {
    toast("No matching exercises for this class and word list. Add word families, opposites or synonyms in Step 2.", "warn");
    return;
  }
  state.plan = withEntries(withEntries({ tune: before?.tune }, "dictation", dict), "lingo", lingo);
  if (!state.plan.tune) delete state.plan.tune;
  openKey = null;
  emit("plan");
  renderExercises();
  const label = $("wsPresets").querySelector(`[data-preset="${name}"] b`)?.textContent.trim() || name;
  toast(`Started from “${label}” — change any exercise below.`, "ok", {
    ms: 3200, actions: hasExercises(before) ? [{ label: "Undo", run: () => { state.plan = before; emit("plan"); renderExercises(); } }] : [],
  });
}

function planError() {
  if (!state.profileId) return "Choose a class level in Step 1.";
  if (state.inputMode === "structured" && !filledWords().length) return "Add some words in Step 2 first.";
  if (state.inputMode === "freeform" && state.freeform.trim().length < 10) return "Describe the unit in Step 2 first.";
  const p = state.plan;
  // Either sheet alone is fine (only a Lingo Launcher, only a Dictation), or both.
  if (!hasExercises(p)) return "Add at least one exercise — to the Dictation, the Lingo practice, or both.";
  const f = features();
  for (const id of [...(p.dictationTypes || []), ...(p.lingoTypes || [])]) {
    const block = wsBlock(id, f);
    if (block) return `“${EXERCISE_LABELS[id] || id}” ${block} — change it or fill that column.`;
  }
  return null;
}

/* ── Rendering ───────────────────────────────────────────────────── */
export function renderExercises() {
  $("dictCount").value = String(state.ex.dictCount || 0);
  $("lingoCount").value = String(state.ex.lingoCount || 0);
  $("btnShuffle").disabled = !state.profileId;
  renderParts();
  renderTune();
  renderGenerateCard();
}

/** The lines an exercise will have: its own number, else the worksheet's. */
function linesOf(e) {
  return e.items || tunedProfile(state.profileId, state.ex.tune)?.itemsPerExercise || 5;
}

/** What a closed row says on one line. */
function facts(e) {
  const t = WS_TASKS[e.type];
  const out = [];
  if ((e.level || 3) !== 3) out.push(WS_LEVELS[e.level].label);
  if (t?.knobs?.includes("extras")) {
    const n = e.extras ?? normalizeTune(state.ex.tune).extras;
    out.push(n ? `Word box: +${n} extra` : "Word box: one per gap");
  }
  const help = helpLabel(e);
  if (help) out.push(help);
  // A families / opposites / synonyms exercise says it builds on what the class learned (Step 1).
  const kind = t?.needs;
  if (WS_REL_TASKS[kind]) {
    const n = wordListPairs(filledWords(), state.rel).filter((p) => p.mine && p.kind === kind).length;
    if (n) out.push(`${n} your class learned`);
  }
  const fit = wsTaskFit(e.type, state.profileId);
  if (fit.fit !== "great") out.push(fit.label);
  return out;
}

/** "Letter help: First letter" for an exercise whose letter boxes the app draws ("" for the others). */
function helpLabel(e) {
  const h = WS_HELP[e.type];
  if (!h) return "";
  const mode = e.hint || defaultHelp(e.type, state.profileId);
  const label = helpModes(e.type).find(([v]) => v === mode)?.[1] || "None";
  return `${h.kind === "family" ? "Word help" : "Letter help"}: ${label}`;
}

/* ── A written worksheet and Step 3 (like the Test Maker's "Write this part") ─────────────────────────────────── */
const STATUS_TEXT = { new: "new — not on the sheet yet", changed: "changed — write it", settings: "settings changed — write it again" };
const WRITE_LABEL = { new: "Write this new exercise", changed: "Write this exercise", settings: "Write it with the new settings", "": "Write this exercise again" };

/** How Step 3's exercises stand against the written sheets ({ dictation: [...], lingo: [...] }; "" = as written). */
function statuses() {
  const out = {};
  for (const sh of SHEETS) out[sh] = state.data ? exerciseStatus(state.data, state.plan, sh) : [];
  return out;
}
/** Exercises can be written one by one while the sheets were made from the words in Step 2 now. */
const canWriteOne = () => !!state.data && !worksheetFreshness()?.wordsChanged;

function rowHtml(sheet, e, i, count, f, st = "") {
  const t = wsTask(e.type);
  if (!t) return "";
  const key = `${sheet}:${i}`;
  const expanded = openKey === key;
  const block = wsBlock(e.type, f);
  const lv = e.level || 3;
  const fit = wsTaskFit(e.type, state.profileId);
  const flag = block ? `<p class="pc-flag">${icon("alert", "i-xs")}<span>${esc(block[0].toUpperCase() + block.slice(1))}</span></p>`
    : st ? `<p class="pc-flag pc-flag-st">${icon("refresh", "i-xs")}<span>${esc(STATUS_TEXT[st][0].toUpperCase() + STATUS_TEXT[st].slice(1))}</span></p>` : "";
  const fx = facts(e);
  const head = `<div class="pc-head" data-expand="${key}">
      <span class="pc-num" aria-hidden="true">${i + 1}</span>
      <div class="pc-main">
        <div class="pc-name">
          <button type="button" class="pc-task" data-pick="${key}" data-tip="Change the exercise (${esc(e.type)})" aria-label="Change exercise ${i + 1}: ${esc(t.label)}"><span>${esc(t.label)}</span>${icon("chevron-down", "i-sm")}</button>
          <span class="tk-kind kind-${esc(t.kind)}">${esc(WS_KINDS[t.kind].label)}</span>
        </div>
        ${fx.length || e.note ? `<p class="pc-facts">${fx.map((x) => `<span${x === fit.label ? ` class="ws-fit-${fit.fit}"` : ""}>${esc(x)}</span>`).join("")}${e.note ? `<span class="pc-wish">${icon("pencil", "i-xs")}${esc(e.note)}</span>` : ""}</p>` : ""}
        ${flag}
      </div>
      <span class="pc-lines" data-tip="Lines in this exercise"><b>${linesOf(e)}</b> lines</span>
      <span class="part-acts">
        ${state.data ? `<button type="button" class="icon-btn sm ws-write${st ? " on" : ""}" data-write="${key}" ${canWriteOne() ? "" : "disabled"} data-tip="${esc(canWriteOne() ? `${WRITE_LABEL[st]} · one Lingo request` : "Your word list changed — Generate again")}" aria-label="${esc(WRITE_LABEL[st])}">${icon("refresh", "i-sm")}</button>` : ""}
        <button type="button" class="icon-btn sm" data-move="-1" data-key="${key}" data-tip="Move up" aria-label="Move exercise ${i + 1} up" ${i === 0 ? "disabled" : ""}>${icon("chevron-up", "i-sm")}</button>
        <button type="button" class="icon-btn sm" data-move="1" data-key="${key}" data-tip="Move down" aria-label="Move exercise ${i + 1} down" ${i === count - 1 ? "disabled" : ""}>${icon("chevron-down", "i-sm")}</button>
        <button type="button" class="icon-btn sm danger" data-remove="${key}" data-tip="${count <= 1 && !otherHas(sheet) ? "The unit needs at least one exercise" : count <= 1 ? `Remove it — this unit then has no ${esc(SHEET_SHORT[sheet])}` : "Remove this exercise"}" aria-label="Remove exercise ${i + 1}" ${count <= 1 && !otherHas(sheet) ? "disabled" : ""}>${icon("trash", "i-sm")}</button>
      </span>
      <button type="button" class="pc-toggle" data-expand="${key}" aria-expanded="${expanded}" aria-controls="wsBody-${key.replace(":", "-")}" aria-label="${expanded ? "Close the settings" : "Settings"}">${icon(expanded ? "chevron-up" : "sliders", "i-sm")}<span>${expanded ? "Done" : "Settings"}</span></button>
    </div>`;
  const cls = `part-card${block || st ? " stale" : ""}${expanded ? " open" : ""}${expanded && key !== shownOpen ? " just-open" : ""}`;
  if (!expanded) return `<li class="${cls}" data-key="${key}" data-skill="ws-${sheet}">${head}</li>`;
  const extras = t.knobs?.includes("extras")
    ? `<div class="pc-knob"><span class="pc-lbl">Word box</span><div class="pc-chips" role="radiogroup" aria-label="Extra words in the word box">${[["", "Like every exercise"], ...WS_EXTRAS].map(([v, label]) => {
      const on = String(e.extras ?? "") === String(v);
      return `<button type="button" class="pc-chip${on ? " active" : ""}" data-extras="${esc(v)}" data-key="${key}" role="radio" aria-checked="${on}">${esc(label)}</button>`;
    }).join("")}</div></div>`
    : "";
  return `<li class="${cls}" data-key="${key}" data-skill="ws-${sheet}">${head}
    <div class="pc-body" id="wsBody-${key.replace(":", "-")}">
      <div class="pc-about">
        <div class="pc-badges">${wsBadges(e.type, state.profileId)}</div>
        <p class="pc-blurb">${esc(t.blurb || "")}</p>
        ${relNote(e.type)}
        <div class="pc-sample" aria-label="How it looks on the paper">${sampleHtml(e.type, t)}</div>
        ${t.trains?.length ? `<p class="pc-trains">${icon("target", "i-xs")}<span>Trains: ${esc(t.trains.join(" · "))}</span></p>` : ""}
        ${fit.fit !== "great" ? `<p class="pc-trains ws-fit-note">${icon("info", "i-xs")}<span>Usually for ${esc(fit.range)} — ${fit.fit === "stretch" ? "a challenge for" : "easy for"} ${esc(levelName())}. Fine if you chose it on purpose.</span></p>` : ""}
      </div>
      <div class="pc-set">
        <div class="pc-ctl">
          <span class="part-ctl">${stepperHtml(`items:${key}`, linesOf(e), WS_ITEMS[0], WS_ITEMS[1])}<small>lines${e.items ? "" : " (like every exercise)"}</small></span>
          ${e.items ? `<button type="button" class="btn btn-ghost btn-sm" data-items-reset="${key}">Like every exercise</button>` : ""}
        </div>
        <div class="pc-level" style="--lv:${(lv - 1) * 25}%" data-lv="${lv}">
          <span class="pc-lbl">Difficulty</span>
          <input type="range" min="1" max="5" step="1" value="${lv}" data-level="${key}" aria-label="Difficulty of exercise ${i + 1}" aria-valuetext="${WS_LEVELS[lv].label}" />
          <b class="pc-level-v">${WS_LEVELS[lv].label}</b>
        </div>
        ${extras}
        ${helpHtml(e, key)}
        <div class="pc-knob"><span class="pc-lbl">Your wish</span><input class="input sm part-note" data-note="${key}" placeholder="Optional, e.g. “about a school trip”" value="${esc(e.note || "")}" maxlength="160" /></div>
        ${block ? `<p class="pc-new-words ws-block">${icon("alert", "i-xs")}<span>This exercise ${esc(block)}. Change the exercise, or add them in Step 2.</span></p>` : ""}
        ${state.data ? `<div class="pc-write">
          <button type="button" class="btn ${st ? "btn-primary" : "btn-ghost"} btn-sm part-rewrite" data-write="${key}" ${canWriteOne() && !block ? "" : "disabled"}>${icon("refresh", "i-sm")}${esc(WRITE_LABEL[st])}</button>
          <small>${!canWriteOne() ? "Your word list changed — <b>Generate again</b> writes everything with the new words." : st === "new" ? "Lingo writes just this exercise and adds it to the sheet; the rest stays as it is. One Lingo request (another only if a line needs fixing)." : st ? "Lingo writes just this exercise again; the rest stays as it is. One Lingo request (another only if a line needs fixing)." : "A new version of just this exercise; the rest stays as it is. One Lingo request (another only if a line needs fixing)."}</small>
        </div>` : ""}
      </div>
    </div>
  </li>`;
}

/** The other sheet of the plan has exercises (so this one may be left out). */
const otherSheet = (sheet) => (sheet === "dictation" ? "lingo" : "dictation");
const otherHas = (sheet) => planEntries(state.plan, otherSheet(sheet)).length > 0;

/** The letter-help chips of an exercise whose letter boxes the app draws (the Test Maker's knob). */
function helpHtml(e, key) {
  const h = WS_HELP[e.type];
  if (!h) return "";
  const mode = e.hint || defaultHelp(e.type, state.profileId);
  const label = h.kind === "family" ? "Word help" : "Letter help";
  return `<div class="pc-knob"><span class="pc-lbl">${label}</span><div class="pc-chips" role="radiogroup" aria-label="${label}">${helpModes(e.type).map(([v, l]) => {
    const on = v === mode;
    return `<button type="button" class="pc-chip${on ? " active" : ""}" data-help="${esc(v)}" data-key="${key}" role="radio" aria-checked="${on}">${esc(l)}</button>`;
  }).join("")}</div><small class="pc-knob-note">For the whole exercise, made by the app (no AI) — on the paper, click a line to choose its own letters.</small></div>`;
}

/** The exercise whose settings were open at the last redraw (its body only slides open the first time). */
let shownOpen = null;

/** A selector that finds the focused control again after a redraw ("" when the focus is elsewhere). */
function focusKey(host) {
  const el = document.activeElement;
  if (!el || !host.contains(el) || el === host) return "";
  const attrs = [...el.attributes].filter((a) => a.name.startsWith("data-") && !a.name.startsWith("data-tip"));
  const sel = attrs.map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join("");
  const stepper = el.closest("[data-stepper]");
  return sel ? `${stepper ? `[data-stepper="${CSS.escape(stepper.dataset.stepper)}"] ` : ""}${el.tagName.toLowerCase()}${sel}` : "";
}

function renderParts() {
  const host = $("wsParts");
  if (!state.profileId) {
    host.innerHTML = `<div class="callout warning plan-empty">${icon("info")}<span>Choose a class level in Step 1 to see the exercises.</span></div>`;
    $("wsPlanSum").textContent = "";
    $("planChecks").innerHTML = "";
    return;
  }
  const f = features();
  const lists = Object.fromEntries(SHEETS.map((sh) => [sh, planEntries(state.plan, sh)]));
  const all = [...lists.dictation, ...lists.lingo];
  const lines = all.reduce((n, e) => n + linesOf(e), 0);
  const status = statuses();
  const section = (sheet) => {
    const list = lists[sheet];
    const sh = WS_SHEETS[sheet];
    const changed = status[sheet].filter(Boolean).length;
    const writeAll = changed && canWriteOne()
      ? `<button type="button" class="btn btn-primary btn-sm ws-write-sheet" data-write-sheet="${sheet}" data-tip="Lingo writes just the changed exercises; the rest of the worksheet stays as it is">${icon("refresh", "i-sm")}Write the ${changed === 1 ? "changed one" : `${changed} changed`}</button>`
      : "";
    // A sheet can be left out (the unit is then only the other one) and brought back by adding an exercise.
    const leaveOut = list.length && otherHas(sheet)
      ? `<button type="button" class="btn btn-ghost btn-sm ws-leave-out" data-leave-out="${sheet}" data-tip="Make this unit without the ${esc(sh.label)} — only the ${esc(WS_SHEETS[otherSheet(sheet)].label)}">${icon("x", "i-sm")}Leave out</button>`
      : "";
    const empty = sheet === "dictation"
      ? "No Dictation in this unit — only the Lingo Launcher is made. Add an exercise to make a Dictation too."
      : "No Lingo Launcher in this unit — only the Dictation is made. Add an exercise to make a Lingo Launcher too.";
    return `<section class="ws-sheet${list.length ? "" : " ws-sheet-off"}" data-skill="ws-${sheet}">
      <div class="ws-sheet-head"><span class="ws-sheet-ico">${sh.icon}</span><div><b>${esc(sh.label)}</b><small>${esc(list.length ? sh.note : "left out of this unit")}</small></div>${writeAll}${leaveOut}<span class="badge">${list.length ? plural(list.length, "exercise") : "Left out"}</span></div>
      <ol class="part-list">${list.map((e, i) => rowHtml(sheet, e, i, list.length, f, status[sheet][i] || "")).join("") || `<li class="st-hint">${esc(empty)}</li>`}</ol>
      <button type="button" class="add-tile ws-add" data-add="${sheet}" data-skill="ws-${sheet}"><span>${sh.icon}</span>Add a ${SHEET_SHORT[sheet]} exercise${icon("plus", "i-xs")}</button>
    </section>`;
  };
  // A redraw (a stepper, a slider, a move) keeps the focus where it was and doesn't open the open card again.
  const keep = focusKey(host);
  host.innerHTML = `<div class="ws-sheets">${section("dictation")}${section("lingo")}</div>`;
  shownOpen = openKey;
  if (keep) host.querySelector(keep)?.focus({ preventScroll: true });
  $("wsPlanSum").textContent = [
    lists.dictation.length ? plural(lists.dictation.length, "Dictation exercise") : "",
    lists.lingo.length ? plural(lists.lingo.length, "practice exercise") : "",
    `≈ ${lines} lines`,
  ].filter(Boolean).join(" · ");
  renderPlanCheck(lists, f);
}

/* ── Lingo's check: the plan's balance, what it needs from the word list, and free one-tap fixes ──────────── */
const KIND_ORDER = ["recognise", "recall", "create"];

/** The best exercise of a kind the plan could add (fits the class, works with the word list, not used yet). */
function suggestion(kind, lists, f) {
  const used = new Set([...lists.dictation, ...lists.lingo].map((e) => e.type));
  const sheets = state.ex.dictCount < 0 ? ["lingo"] : state.ex.lingoCount < 0 ? ["dictation"] : ["dictation", "lingo"];
  for (const sheet of sheets) {
    const pick = wsTasksFor(sheet, state.profileId).find((t) => t.kind === kind && !used.has(t.id) && !wsBlock(t.id, f) && wsTaskFit(t.id, state.profileId).fit === "great");
    if (pick) return { sheet, id: pick.id, label: EXERCISE_LABELS[pick.id] || pick.label || pick.id };
  }
  return null;
}

function addSuggested(sheet, id) {
  if (!WS_TASKS[id] || !SHEETS.includes(sheet)) return;
  const before = state.plan;
  const list = planEntries(state.plan, sheet);
  list.push({ type: id });
  if (sheet === "dictation" && state.ex.dictCount < 0) state.ex.dictCount = 0;
  if (sheet === "lingo" && state.ex.lingoCount < 0) state.ex.lingoCount = 0;
  openKey = `${sheet}:${list.length - 1}`;
  commit(sheet, list);
  requestAnimationFrame(() => $("wsParts").querySelector(`[data-key="${openKey}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }));
  toast(`Added “${EXERCISE_LABELS[id] || id}” to the ${SHEET_SHORT[sheet]}.`, "ok", { ms: 3200, actions: [{ label: "Undo", run: () => { state.plan = before; openKey = null; emit("plan"); renderExercises(); } }] });
}

function renderPlanCheck(lists, f) {
  const all = [...lists.dictation, ...lists.lingo];
  const host = $("planChecks");
  if (!all.length) { host.innerHTML = `<p class="insp-note">Add an exercise, or start from Lingo's mix below.</p>`; return; }
  if (!host.querySelector(".wst-checks")) host.innerHTML = `<div class="pk-head"></div><ul class="wst-checks"></ul>`;
  const count = Object.fromEntries(KIND_ORDER.map((k) => [k, all.filter((e) => WS_TASKS[e.type]?.kind === k).length]));
  const bar = `<div class="pk-bar" role="img" aria-label="${esc(KIND_ORDER.map((k) => `${count[k]} ${WS_KINDS[k].label}`).join(", "))}">${KIND_ORDER.filter((k) => count[k]).map((k) => `<i class="kind-${k}" style="flex:${count[k]}"></i>`).join("")}</div>
    <div class="pk-legend">${KIND_ORDER.map((k) => `<span class="${count[k] ? "" : "zero"}" data-tip="${esc(WS_KINDS[k].hint)}"><i class="kind-${k}"></i>${count[k]} ${esc(WS_KINDS[k].label)}</span>`).join("")}</div>`;
  const items = [];
  const add = (key, tone, html, act = "") => items.push({ key, tone, html: `${icon(tone === "ok" ? "check" : tone === "warn" ? "alert" : "info", "i-sm")}<span>${html}</span>${act}` });
  const tryAdd = (kind, text) => {
    const s = suggestion(kind, lists, f);
    add(`kind-${kind}`, "todo", text, s ? `<button type="button" class="wc-act" data-suggest="${esc(s.id)}" data-suggest-sheet="${s.sheet}" data-tip="Adds it to the ${esc(SHEET_SHORT[s.sheet])} — no Lingo request">Add ${esc(s.label)}</button>` : "");
  };
  if (!count.recognise) tryAdd("recognise", "No exercise where the answer is on the page — a gentle start helps.");
  if (!count.recall) tryAdd("recall", "No exercise where the children write the word themselves.");
  if (count.recognise && count.recall && !count.create && state.profileId !== "A_SENIOR") tryAdd("create", "Room for one exercise where they write freely.");
  if (count.recognise && count.recall && (count.create || state.profileId === "A_SENIOR")) add("balance", "ok", "A good balance: recognise, then recall" + (count.create ? ", then write freely." : "."));
  // Exercises the word list can't feed yet: say which, and where to fix it (Step 2; filling there is its own button).
  for (const sheet of SHEETS) {
    lists[sheet].forEach((e, i) => {
      const block = wsBlock(e.type, f);
      if (block) add(`block-${sheet}-${i}`, "warn", `<b>${esc(EXERCISE_LABELS[e.type] || e.type)}</b> ${esc(block.replace(/ \(Step 2\)$/, ""))}.`, `<button type="button" class="wc-act" data-go-words>Step 2</button>`);
    });
  }
  // A stretch for the class, picked on purpose or not.
  const hard = all.filter((e) => wsTaskFit(e.type, state.profileId).fit === "stretch");
  if (hard.length) {
    const sheet = lists.dictation.includes(hard[0]) ? "dictation" : "lingo";
    add("stretch", "info", `${hard.length === 1 ? `<b>${esc(EXERCISE_LABELS[hard[0].type] || hard[0].type)}</b> is` : `${hard.length} exercises are`} a stretch for ${esc(levelName())}.`, `<button type="button" class="wc-act" data-open-ex="${sheet}:${lists[sheet].indexOf(hard[0])}">Show</button>`);
  }
  const n = filledWords().length;
  const dictLines = lists.dictation.reduce((m, e) => m + linesOf(e), 0);
  if (lists.dictation.length && n && dictLines < n) add("lines", "warn", `The Dictation has ${dictLines} lines for ${n} words — some words can't be tested. Add lines or an exercise.`);
  const taught = wordListPairs(filledWords(), state.rel).filter((p) => p.mine && all.some((e) => WS_REL_TASKS[p.kind]?.includes(e.type))).length;
  if (taught) add("taught", "ok", `${plural(taught, "pair")} your class learned ${taught === 1 ? "is" : "are"} used first.`);
  const head = host.querySelector(".pk-head");
  if (head.dataset.html !== bar) { head.innerHTML = bar; head.dataset.html = bar; }
  patchChecks(host.querySelector(".wst-checks"), items);
}

/* ── Interaction ─────────────────────────────────────────────────── */
const parseKey = (key) => { const [sheet, i] = String(key || "").split(":"); return { sheet, i: Number(i) }; };

function update(key, patch) {
  const { sheet, i } = parseKey(key);
  const list = planEntries(state.plan, sheet);
  if (!list[i]) return;
  list[i] = { ...list[i], ...patch };
  for (const k of Object.keys(patch)) if (patch[k] === undefined) delete list[i][k];
  commit(sheet, list);
}

/** The pairs a families / opposites / synonyms exercise will use (the class's first), as a Step 3 line ("" for others). */
function relNote(id) {
  const html = wsRelationNote(id, filledWords(), state.rel);
  return html ? `<p class="pc-new-words pc-rels">${icon("layers", "i-xs")}<span>${html}</span></p>` : "";
}

function libraryFor(sheet, i, mode) {
  const list = planEntries(state.plan, sheet);
  const recommended = sheet === "dictation" ? CLASS_PROFILES[state.profileId]?.seedCombos.flat() || [] : CLASS_PROFILES[state.profileId]?.seedLingo.flat() || [];
  openWorksheetLibrary({
    sheet,
    levelId: state.profileId,
    levelName: levelName(),
    current: mode === "change" ? list[i]?.type : "",
    // Where each exercise already is on this sheet ("Exercise 2"); the one being changed says "This exercise" instead.
    used: list.reduce((m, e, k) => { if (!(mode === "change" && k === i)) (m[e.type] ||= []).push(`Exercise ${k + 1}`); return m; }, {}),
    features: features(),
    // Each families / opposites / synonyms card says which pairs it would use (shown where the library supports notes).
    notes: Object.fromEntries(Object.keys(WS_TASKS).map((id) => [id, wsRelationNote(id, filledWords(), state.rel, { max: 3 })]).filter(([, v]) => v)),
    recommended,
    mode,
    partLabel: mode === "change" ? `${sheet === "dictation" ? "Dictation" : "Lingo"} ${i + 1}` : "",
    onPick: (id) => {
      const label = EXERCISE_LABELS[id] || id;
      if (mode === "change") {
        // A new exercise keeps the lines and the wish; the word box is its own.
        const { extras: _x, ...keep } = list[i];
        list[i] = { ...keep, type: id };
        openKey = `${sheet}:${i}`;
        commit(sheet, list);
        toast(`${sheet === "dictation" ? "Dictation" : "Lingo"} ${i + 1} is now “${label}”.`, "ok", { ms: 2000 });
        return;
      }
      list.push({ type: id });
      if (sheet === "dictation" && state.ex.dictCount < 0) state.ex.dictCount = 0;
      if (sheet === "lingo" && state.ex.lingoCount < 0) state.ex.lingoCount = 0;
      openKey = `${sheet}:${list.length - 1}`;
      commit(sheet, list);
      requestAnimationFrame(() => $("wsParts").querySelector(`[data-key="${openKey}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
    },
  });
}

function onPartsClick(e) {
  const w = e.target.closest("[data-write]");
  if (w) { const { sheet, i } = parseKey(w.dataset.write); writeExercises(sheet, [i], w); return; }
  const ws = e.target.closest("[data-write-sheet]");
  if (ws) {
    const sheet = ws.dataset.writeSheet;
    writeExercises(sheet, statuses()[sheet].map((s, i) => (s ? i : -1)).filter((i) => i >= 0), ws);
    return;
  }
  const ex = e.target.closest("[data-expand]");
  if (ex && (ex.matches("button") || !e.target.closest("button, input, a"))) {
    openKey = openKey === ex.dataset.expand ? null : ex.dataset.expand;
    renderParts();
    if (openKey) $("wsParts").querySelector(`[data-key="${openKey}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    return;
  }
  const lo = e.target.closest("[data-leave-out]");
  if (lo) { leaveOut(lo.dataset.leaveOut); return; }
  const add = e.target.closest("[data-add]");
  if (add) { libraryFor(add.dataset.add, -1, "add"); return; }
  const pick = e.target.closest("[data-pick]");
  if (pick) { const { sheet, i } = parseKey(pick.dataset.pick); libraryFor(sheet, i, "change"); return; }
  const step = e.target.closest("[data-stepper] [data-step]");
  if (step) {
    const key = step.closest("[data-stepper]").dataset.stepper.split("items:")[1];
    const { sheet, i } = parseKey(key);
    const cur = planEntries(state.plan, sheet)[i];
    if (!cur) return;
    const n = Math.max(WS_ITEMS[0], Math.min(WS_ITEMS[1], linesOf(cur) + Number(step.dataset.step)));
    update(key, { items: n });
    return;
  }
  const reset = e.target.closest("[data-items-reset]");
  if (reset) { update(reset.dataset.itemsReset, { items: undefined }); return; }
  const hb = e.target.closest("[data-help]");
  if (hb) {
    const { sheet, i } = parseKey(hb.dataset.key);
    const type = planEntries(state.plan, sheet)[i]?.type;
    update(hb.dataset.key, { hint: hb.dataset.help === defaultHelp(type, state.profileId) ? undefined : hb.dataset.help });
    // Letter boxes are the app's: a sheet already written changes at once.
    const ex = (sheet === "dictation" ? state.data?.dictation?.exercises : state.data?.lingoLauncher?.practice)?.[i];
    if (ex?.typeId === type) {
      ex.letterHelp = hb.dataset.help;
      state.data = normalizeWorksheetExercises(state.data);
      persistSession();
      emit("data");
      toast(`${sheet === "dictation" ? "Dictation" : "Lingo"} ${i + 1}: the letter boxes on the sheet changed too.`, "ok", { ms: 2400 });
    }
    return;
  }
  const chip = e.target.closest("[data-extras]");
  if (chip) { update(chip.dataset.key, { extras: chip.dataset.extras === "" ? undefined : Number(chip.dataset.extras) }); return; }
  const mv = e.target.closest("[data-move]");
  if (mv) {
    const { sheet, i } = parseKey(mv.dataset.key);
    const j = i + Number(mv.dataset.move);
    const list = planEntries(state.plan, sheet);
    if (j < 0 || j >= list.length) return;
    const a = sheetIndex(state.plan, sheet, i);
    const b = sheetIndex(state.plan, sheet, j);
    [list[i], list[j]] = [list[j], list[i]];
    if (openKey === `${sheet}:${i}`) openKey = `${sheet}:${j}`;
    else if (openKey === `${sheet}:${j}`) openKey = `${sheet}:${i}`;
    if (a >= 0 && b >= 0 && a !== b) {
      editSheet(sheet, (exs, entries) => {
        [exs[a], exs[b]] = [exs[b], exs[a]];
        if (entries?.[a] && entries?.[b]) [entries[a], entries[b]] = [entries[b], entries[a]];
      });
    }
    commit(sheet, list);
    return;
  }
  const rm = e.target.closest("[data-remove]");
  if (rm) {
    const { sheet, i } = parseKey(rm.dataset.remove);
    const list = planEntries(state.plan, sheet);
    // The unit keeps at least one exercise; the last one of a sheet may go when the other sheet has some.
    if (list.length <= 1 && !otherHas(sheet)) return;
    const before = state.plan;
    const at = sheetIndex(before, sheet, i);
    const [gone] = list.splice(i, 1);
    if (openKey?.startsWith(`${sheet}:`)) openKey = null;
    // The written sheet loses the exercise too; its last one only while the other written sheet has exercises.
    const written = sheetList(state.data, sheet) || [];
    const sheetBefore = at >= 0 && (written.length > 1 || sheetList(state.data, otherSheet(sheet))?.length)
      ? editSheet(sheet, (exs, entries) => { exs.splice(at, 1); entries?.splice(at, 1); })
      : null;
    commit(sheet, list);
    const name = EXERCISE_LABELS[gone.type] || gone.type;
    toast(sheetBefore ? `Removed “${name}” — from the ${sheet === "dictation" ? "Dictation" : "Lingo"} sheet too.` : `Removed “${name}”.`, "info", {
      ms: 3600,
      actions: [{ label: "Undo", run: () => { state.plan = before; restoreSheet(sheetBefore); emit("plan"); renderExercises(); } }],
    });
  }
}

/**
 * "Leave out": the unit is made without this sheet (only the other one). Its exercises leave Step 3 and a written
 * sheet at once; new mixes keep it out until the teacher adds an exercise to it again. Undo brings it all back.
 */
function leaveOut(sheet) {
  if (!otherHas(sheet)) return;
  const before = state.plan;
  const countBefore = { dictCount: state.ex.dictCount, lingoCount: state.ex.lingoCount };
  const sheetBefore = sheetList(state.data, sheet)?.length && sheetList(state.data, otherSheet(sheet))?.length
    ? editSheet(sheet, (exs, entries) => { exs.splice(0); entries?.splice(0); })
    : null;
  if (sheet === "dictation") state.ex.dictCount = -1;
  else state.ex.lingoCount = -1;
  if (openKey?.startsWith(`${sheet}:`)) openKey = null;
  commit(sheet, []);
  const label = WS_SHEETS[sheet].label;
  toast(`This unit is now only the ${WS_SHEETS[otherSheet(sheet)].label}${sheetBefore ? ` — the ${label} left the written sheets too` : ""}.`, "info", {
    ms: 4200,
    actions: [{ label: "Undo", run: () => { state.plan = before; Object.assign(state.ex, countBefore); restoreSheet(sheetBefore); emit("plan"); renderExercises(); } }],
  });
}

/** The difficulty slider moves its label live; the plan changes when it is let go (change). */
function onPartsInput(e) {
  const r = e.target.closest("[data-level]");
  if (!r) return;
  const lv = Number(r.value);
  const box = r.closest(".pc-level");
  box.dataset.lv = lv;
  box.style.setProperty("--lv", `${(lv - 1) * 25}%`);
  box.querySelector(".pc-level-v").textContent = WS_LEVELS[lv].label;
}

function onPartsChange(e) {
  const r = e.target.closest("[data-level]");
  if (r) { update(r.dataset.level, { level: Number(r.value) === 3 ? undefined : Number(r.value) }); return; }
  const n = e.target.closest("[data-note]");
  if (n) update(n.dataset.note, { note: n.value.trim() || undefined });
}

function renderGenerateCard() {
  if (state.busy) return;
  const profile = CLASS_PROFILES[state.profileId];
  const n = filledWords().length;
  const err = planError();
  const dn = state.plan?.dictationTypes?.length || 0;
  const ln = state.plan?.lingoTypes?.length || 0;
  const facts = [
    profile ? `<span class="badge brand">${esc(profile.label)} · ${esc(profile.cefr)}</span>` : "",
    state.inputMode === "structured" ? `<span class="badge">${plural(n, "word")}</span>` : `<span class="badge">Your brief</span>`,
    state.plan ? `<span class="badge">${[dn ? `${dn} Dictation` : "", ln ? `${ln} practice` : ""].filter(Boolean).join(" + ") || "No exercises"}</span>` : "",
  ].join("");
  const fr = worksheetFreshness();
  const st = statuses();
  const changed = SHEETS.reduce((m, sh) => m + st[sh].filter(Boolean).length, 0);
  const sheetsToWrite = SHEETS.filter((sh) => st[sh].some(Boolean)).length;
  const staleNote = fr?.wordsChanged
    ? `<div class="callout info">${icon("info")}<span>Your word list changed since these sheets were written. <strong>Generate again</strong> writes everything with the new words.</span></div>`
    : changed
      ? `<div class="callout info ws-changed-note">${icon("refresh")}<div><span>${changed === 1 ? "One exercise has" : `${changed} exercises have`} changed since the sheets were written. Lingo can write just ${changed === 1 ? "that one" : "those"}: ${sheetsToWrite > 1 ? "one Lingo request per sheet" : "one Lingo request"}.</span>
          <button type="button" class="btn btn-primary btn-sm" data-write-changed>${icon("refresh", "i-sm")}Write the ${changed === 1 ? "changed exercise" : `${changed} changed`}</button></div></div>`
      : "";
  $("genSummary").innerHTML = `
    <div class="gs-eyebrow">${icon("sparkles", "i-xs")}Write the sheets</div>
    <h3>${state.data ? (fr?.wordsChanged ? "New words — write them again" : "Your sheets are written") : "Ready when you are"}</h3>
    <div class="gs-facts">${facts}</div>
    ${err ? `<div class="callout warning">${icon("alert")}<span>${esc(err)}</span></div>` : ""}${staleNote}
    ${err ? "" : `<p class="gs-what">${esc(madeLine())}.</p><p class="gs-cost">${icon("info", "i-xs")}<span>One Lingo request (a retry only if a line needs fixing) · usually 30–90 seconds. Nothing is sent until you press.</span></p>`}`;
  $("btnGenerate").disabled = !!err;
  $("btnGenerate").innerHTML = `${icon("sparkles")}${state.data ? "Generate again" : "Generate worksheets"}`;
  $("genRegen").classList.toggle("hidden", !state.data || !!fr?.wordsChanged);
  $("btnRegenDict").disabled = $("btnRegenLingo").disabled = !!err;
  // "Rewrite … only" is for a unit with both sheets: with one sheet, Generate again rewrites it.
  const both = !!(dn && ln && state.data?.dictation?.exercises?.length && state.data?.lingoLauncher?.practice?.length);
  $("btnRegenDict").classList.toggle("hidden", !both);
  $("btnRegenLingo").classList.toggle("hidden", !both);
  $("genRegen").classList.toggle("hidden", !both || !state.data || !!fr?.wordsChanged);
}

/** What Generate makes, in the plan's words ("Lingo Launcher study sheet, Dictation test and a full teacher answer key"). */
function madeLine() {
  const dict = !!state.plan?.dictationTypes?.length;
  const lingo = !!state.plan?.lingoTypes?.length;
  if (dict && !lingo) return "Makes the Dictation test (no Lingo Launcher) and your answer key";
  if (lingo && !dict) return "Makes the Lingo Launcher study sheet (no Dictation) and your answer key";
  return "Makes the Lingo Launcher study sheet, the Dictation test and your answer key";
}

/* ── Writing some exercises of a written worksheet ───────────────────────────────────────────────────────────── */
let writing = false;

/** Ready to write these exercises (the class and words set, each of them possible with the word list, an AI connected)? Says why not. */
function readyToWrite(sheet, indices) {
  const err = planError();
  // Only these exercises matter: another exercise's problem waits for its own turn.
  if (err && !/^“/.test(err)) { toast(err, "warn"); return false; }
  const f = features();
  for (const i of indices) {
    const type = planEntries(state.plan, sheet)[i]?.type;
    const block = type && wsBlock(type, f);
    if (block) { toast(`“${EXERCISE_LABELS[type] || type}” ${block} — change it or fill that column.`, "warn"); return false; }
  }
  if (!isAiReady()) {
    toast("Connect an AI service in Settings to write exercises.", "warn", { actions: [{ label: "Open settings", run: () => actions.openSettings() }] });
    return false;
  }
  if (worksheetFreshness()?.wordsChanged) { toast("Your word list changed since these sheets were written — Generate again writes everything with the new words.", "warn"); return false; }
  return true;
}

/**
 * Lingo writes some of a sheet's exercises (Step 3's indices) and puts them in their places on the written worksheet;
 * the rest stays exactly as it is. The worksheet is saved, Step 4 shows it, and Undo brings the old exercises back.
 * Returns true when written.
 */
async function writeExercises(sheet, indices, btn, { quiet = false } = {}) {
  if (writing || state.busy || !state.data || !indices.length) return false;
  if (!readyToWrite(sheet, indices)) return false;
  writing = true;
  const before = state.data;
  const name = sheet === "dictation" ? "Dictation" : "Lingo";
  actions.setAiState("busy");
  try {
    return await withBusy(btn, async () => {
      const res = await writeWorksheetExercises(buildForm(), getApiKey(), state.data, { plan: state.plan, sheet, indices });
      // The sheets were replaced meanwhile (generated again, another unit opened): this exercise belongs to the old ones.
      if (state.data !== before) return false;
      state.data = normalizeWorksheetExercises(dropLeftOut(res.data));
      persistSession();
      actions.setAiState("on");
      emit("data", "library");
      renderExercises();
      if (!quiet) {
        const n = res.numbers;
        toast(`${name} ${n.length === 1 ? `exercise ${n[0]} is` : `exercises ${n.join(", ")} are`} written — the rest of the worksheet stayed as it was.`, "ok", {
          ms: 5200,
          actions: [
            { label: "See it", run: () => actions.go("preview") },
            { label: "Undo", run: () => { state.data = before; persistSession(); emit("data", "library"); renderExercises(); } },
          ],
        });
      }
      return true;
    });
  } catch (e) {
    actions.setAiState("error", e.message);
    toast(`Lingo couldn't write it: ${e.message || e}`, "error", { ms: 6000 });
    return false;
  } finally {
    writing = false;
  }
}

/**
 * A sheet left out in Step 3 that was still written (it was the unit's only sheet, so it stayed) goes once the other
 * sheet has its exercises: the written unit is what Step 3 says.
 */
function dropLeftOut(data) {
  for (const sheet of SHEETS) {
    const other = otherSheet(sheet);
    if (planEntries(state.plan, sheet).length || !sheetList(data, sheet)?.length || !sheetList(data, other)?.length) continue;
    sheetList(data, sheet).splice(0);
    if (data.generationPlan) data.generationPlan = { ...withEntries(data.generationPlan, sheet, []), ...(data.generationPlan.exerciseMode ? { exerciseMode: data.generationPlan.exerciseMode } : {}) };
  }
  return data;
}

/** Every exercise that changed in Step 3, on both sheets (one call per sheet). */
async function writeChanged(btn) {
  const st = statuses();
  const todo = SHEETS.map((sh) => [sh, st[sh].map((s, i) => (s ? i : -1)).filter((i) => i >= 0)]).filter(([, l]) => l.length);
  if (!todo.length) return;
  const before = state.data;
  let done = 0;
  for (const [sheet, list] of todo) {
    if (!await writeExercises(sheet, list, btn, { quiet: true })) break;
    done += list.length;
  }
  if (done) {
    toast(`${plural(done, "changed exercise")} written — the rest of the worksheet stayed as it was.`, "ok", {
      ms: 5200,
      actions: [
        { label: "See it", run: () => actions.go("preview") },
        { label: "Undo", run: () => { state.data = before; persistSession(); emit("data", "library"); renderExercises(); } },
      ],
    });
  }
}

/* ── Generation ──────────────────────────────────────────────────── */
function setBusy(on, title = "") {
  state.busy = on;
  $("genIdle").classList.toggle("hidden", on);
  $("genBusy").classList.toggle("hidden", !on);
  $("genError").classList.add("hidden");
  clearInterval(genTimer);
  emit("busy");
  if (!on) { renderGenerateCard(); return; }
  $("genBusyTitle").textContent = title;
  const orb = document.querySelector("#genBusy .gen-orb");
  if (orb && !orb.querySelector("img")) { orb.innerHTML = teacherArt("motion-writing", { size: 74 }); orb.classList.add("is-art"); }
  const started = Date.now();
  let lastStage = "";
  const tick = () => {
    const s = (Date.now() - started) / 1000;
    const stage = [...STAGES].reverse().find(([t]) => s >= t)[1];
    if (stage !== lastStage) {
      lastStage = stage;
      const p = $("genBusyStage");
      p.textContent = stage;
      p.style.animation = "none";
      void p.offsetWidth;
      p.style.animation = "";
    }
    // Honest progress: real elapsed time and provider; the bar only shows that work is going on.
    const clock = `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
    const offline = navigator.onLine === false;
    const t = $("genBusyTime");
    t.dataset.tone = offline ? "warn" : s > 120 ? "info" : "";
    t.textContent = offline ? `${clock} · this computer seems to be offline — Lingo will stop with a message if it stays offline`
      : s > 120 ? `${clock} · taking longer than usual, still working — nothing is lost if you wait`
      : `${clock} · usually 30–90 seconds`;
  };
  tick();
  genTimer = setInterval(tick, 1000);
}

function showGenError(message) {
  const chatgpt = getProvider() === "chatgpt";
  const limited = chatgptUsageLimited(message);
  const keyIssue = /api key|401|unauthor|quota|429/i.test(message) || chatgpt;
  $("genError").classList.remove("hidden");
  $("genError").innerHTML = `<div class="callout danger">${icon("alert")}<div><strong>Generation didn't finish.</strong> ${esc(message)}
    <div style="margin-top:8px;display:flex;gap:6px">
      ${limited ? `<button type="button" class="btn btn-primary btn-sm" data-action="usage">Manage usage</button>` : ""}
      <button type="button" class="btn btn-secondary btn-sm" data-action="retry">${icon("refresh", "i-sm")}Try again</button>
      ${keyIssue ? `<button type="button" class="btn btn-ghost btn-sm" data-action="settings">${icon("key", "i-sm")}${chatgpt ? "ChatGPT settings" : "Check API key"}</button>` : ""}
    </div></div></div>`;
  requestAnimationFrame(() => $("genError").scrollIntoView({ block: "nearest", behavior: "smooth" }));
}

export async function runGenerate(mode = "full") {
  if (state.busy) return;
  if (!hasExercises(state.plan) && state.profileId) newMix({ quiet: true });
  const err = planError();
  if (err) { toast(err, "warn"); return; }
  const apiKey = getApiKey();
  if (!isAiReady()) {
    toast("Connect an AI service in Settings to generate worksheets.", "warn", { actions: [{ label: "Open settings", run: () => actions.openSettings() }] });
    actions.openSettings();
    return;
  }
  const form = buildForm();
  // The worksheet's word table is exactly the Step 2 table, so empty fields stay empty — say so first.
  const gaps = Object.entries(findVocabGaps(form));
  if (mode === "full" && gaps.length) {
    const label = { type: "Part of speech", greek: "Greek", emojis: "Emojis", collocation: "Phrase" };
    const list = gaps.map(([k, w]) => `${label[k]}: ${w.slice(0, 3).join(", ")}${w.length > 3 ? ` +${w.length - 3}` : ""}`).join("  ·  ");
    const ok = await confirmDialog({
      title: "Some fields are empty",
      body: `${list}. The worksheet uses exactly what is in Step 2, so these will stay blank. Fill them in Step 2 (✨ Fill with AI) or generate anyway.`,
      okLabel: "Generate anyway", cancelLabel: "Back to Step 2", tone: "primary", iconName: "alert",
    });
    if (!ok) { actions.go("words"); return; }
  }
  // Step 3 is what gets written: the exercises, their order and their own settings.
  const plan = state.plan;
  // The current selection is the only source of words: a stale worksheet is rewritten in full, and a
  // worksheet for another unit becomes a new library entry instead of overwriting the old unit's.
  const fr = worksheetFreshness();
  if (fr?.wordsChanged) mode = "full";
  const group = groupFor(form.classProfile);
  const changedClass = state.data && (state.data.meta?.classProfile !== form.classProfile || (state.data.meta?.teachingGroup || 1) !== group);
  if (changedClass) mode = "full";
  const updateId = fr?.unitChanged || changedClass ? null : state.sessionId;
  const title = mode === "dictation" ? "Rewriting the Dictation…" : mode === "lingo" ? "Rewriting the Lingo practice…" : "Writing your worksheets…";
  setBusy(true, title);
  actions.setAiState("busy");
  try {
    let result;
    if (mode === "dictation" && state.data) result = await regenerateDictationOnly(form, apiKey, state.data, { plan, tune: state.ex.tune });
    else if (mode === "lingo" && state.data) result = await regenerateLingoPracticeOnly(form, apiKey, state.data, { plan, tune: state.ex.tune });
    else result = await generateWorksheets(form, apiKey, { plan, memory: classMemoryBrief(form.classProfile, form.vocabRows) });
    const keepTheme = state.data?.meta?.paperTheme;
    state.data = normalizeWorksheetExercises(result.data);
    // The unit keeps its paper design; a new unit starts with the teacher's last choice (Step 4 → Paper design).
    if (state.data.meta && !state.data.meta.paperTheme && (keepTheme || prefs.paperTheme)) state.data.meta.paperTheme = keepTheme || prefs.paperTheme;
    // A one-sheet rewrite keeps the other sheet as it is: the plan says what the worksheet now holds.
    state.plan = result.plan || state.plan;
    try {
      state.sessionId = saveWorksheetSession(form, state.data, state.plan, { updateId });
    } catch (saveErr) {
      state.sessionId = null;
      toast(`Generated, but saving to the library failed: ${saveErr.message}`, "error");
    }
    actions.setAiState("on");
    setBusy(false);
    emit("data", "library");
    if (state.sessionId) toast("Worksheets ready and saved to your library.", "ok");
    actions.go("preview");
  } catch (e) {
    setBusy(false);
    actions.setAiState("error", e.message);
    showGenError(e.message || String(e));
  }
}
