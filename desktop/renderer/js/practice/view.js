/* Practice — the screen in the app (sidebar "Practice"). Three tabs and the setup:
 *  • Start: a class card starts a new practice; the latest practice sets; what is due for each class.
 *  • Students: the classes (shared with the Lingo Arcade: names, animals, team crests), each child's level,
 *    experience, trophies and tricky words; a class can be tied to a level.
 *  • Records: the rounds played (stars, scores, who won), the class's leaderboard, its words to review, trophies.
 *  • Setup: the words (units, parts, pages, single words, the class's review and tricky words, own words), the
 *    exercises (22 kinds, ready mixes, Lingo's mix moved by the class's teaching preferences), who plays (one child,
 *    turns, teams, the whole class) and the options; then Play. Lingo writes fresh sentences only on its own button,
 *    with its cost; everything else is free and instant. A set is kept in the Library and can be played again. */
import { esc, icon } from "../html.js";
import { toast, confirmDialog, openDialog, plural, timeAgo } from "../ui.js";
import { CLASS_PROFILES, trustedBankEmoji, lookupCoursebookWord, CPP_BOOKS } from "../../app.js";
import { state, prefs, savePrefs as saveAppPrefs, LEVEL_COLORS } from "../state.js";
import { actions } from "../actions.js";
import { classArt } from "../class-art.js";
import { registerMaker, holdMaker, deleteMade, findMade, rememberOpen, rememberedOpen, makerActsHtml, closeMaking } from "../made.js";
import { createSourcePicker, askAi, aiErrorToast, profileBlock, classMemoryOn, classMemoryFor, classMemoryBrief, askClassMemory, busyOverlay } from "../views/studio-common.js";
import { buildArcadeDeck } from "../../arcade/deck.js";
import { wordsOnPages, pagesSummary } from "../../arcade/deck-source.js";
import { parseNames, balanceTeams, fillTeams, TEAM_PRESETS } from "../../arcade/players.js";
import { avatarDisc, crestBadge, playerLook, teamCrest, setTeamCrest } from "../../arcade/avatars.js";
import { openAvatarPicker, openCrestPicker } from "../../arcade/avatar-picker.js";
import { sfx, play as playSound, configureAudio } from "../../arcade/audio.js";
import { teachingFor, groupFor, greekDefault, OPTIONS, teachingBrief, BANDS } from "../../studio/teaching.js";
import { reviewWords } from "../../studio/class-memory.js";
import { priorityWords, gameEvidence } from "../../studio/daily-teaching.js";
import { listResults, resultsCsv, resultsFileName } from "../../arcade/results.js";
import { TYPES, GROUPS, PRESETS, presetTypes, fit, key, supportRules } from "../../studio/practice/catalog.js";
import { buildRound, unplayable } from "../../studio/practice/build.js";
import { practicePrompt, mergeAi, aiNeeds, aiPlan, aiCost, joinAi, AI_PARALLEL } from "../../studio/practice/ai.js";
import { levelOf, TROPHIES, masteredCount, weakWords, cleanRecord } from "../../studio/practice/score.js";
import { loadClasses, updateClass, deleteClass, createClass, addNames as addNamesTo, removePlayer, onRosterChange, setCurrentClassId, classFor, allProgress, progressOf, classRecordId, history, removeHistory, practiceSets, findSet, saveSet, loadPrefs, savePrefs, SOURCE_KEY } from "./store.js";
import { openPlayer, isPlayerOpen } from "./play.js";
import { trophyBadge, heroArt, ukFlagSvg } from "./art.js";

const LEVELS = Object.keys(BANDS);
const COUNTS = [[10, "10"], [15, "15"], [20, "20"], [30, "30"], [0, "Every word"]];
const MODES = [
  { id: "solo", icon: "🧒", label: "On my own", sub: "One child at a time: hearts, levels and trophies" },
  { id: "players", icon: "🔁", label: "Take turns", sub: "Children answer in turn, each for their own points" },
  { id: "teams", icon: "🏆", label: "Teams", sub: "2–4 teams with their crests, members take turns" },
  { id: "class", icon: "👩‍🏫", label: "Whole class", sub: "Everyone together at the board, one class score" },
];
const DEFAULT_OPTS = { count: 15, timer: true, lives: 3, hints: 2, greek: null, second: true, lenient: true, read: false, auto: true };

const ps = {
  built: false, stage: "hub", tab: "start", step: 1, levelId: "B_SENIOR", setId: null, preset: "smart", types: [], opts: { ...DEFAULT_OPTS },
  who: { mode: "solo", classId: "", ids: [], soloId: "", teamCount: 2 }, useAi: false, ai: null, busy: false, title: "",
  studentClass: "", recordsClass: "", pages: "", pagesSrc: "sb",
};
const STEPS = [
  { n: 1, id: "words", label: "Words", title: "Choose the words", sub: "Pick a unit, pages, review words, or add your own." },
  { n: 2, id: "types", label: "Exercises", title: "Pick the exercises", sub: "Start with a ready mix or fine-tune any of the 22 types." },
  { n: 3, id: "who", label: "Who plays", title: "Who is playing?", sub: "One child, taking turns, teams, or the whole class together." },
  { n: 4, id: "opts", label: "Options", title: "Fine-tune & play", sub: "Adjust round length, timer, hints, Greek help, and reading aloud." },
];
let root = null;
let picker = null;

/* ── Saved choices ── */
function restore() {
  const p = loadPrefs();
  if (CLASS_PROFILES[p.levelId]) ps.levelId = p.levelId;
  if (Array.isArray(p.types)) ps.types = p.types.filter((t) => TYPES[t]);
  if (PRESETS.some((x) => x.id === p.preset) || p.preset === "custom") ps.preset = p.preset;
  ps.opts = { ...DEFAULT_OPTS, ...(p.opts || {}) };
  if (p.who && typeof p.who === "object") ps.who = { ...ps.who, ...p.who, ids: Array.isArray(p.who.ids) ? p.who.ids : [] };
  ps.useAi = !!p.useAi;
  if (!ps.types.length) ps.types = presetTypes("smart", ps.levelId, teachingFor(ps.levelId));
}
const remember = () => savePrefs({ levelId: ps.levelId, types: ps.types, preset: ps.preset, opts: ps.opts, who: ps.who, useAi: ps.useAi });

/* ── The words ── */
function lookup(eng) {
  const hit = lookupCoursebookWord(eng);
  return hit ? { ...hit, emojis: trustedBankEmoji(hit) } : null;
}
/** The chosen words as a playable deck (pictures, Greek, examples, word families from the coursebook). */
function deckOf(words) {
  return buildArcadeDeck(words.map((w) => ({ ...w, emojis: w.emojis || trustedBankEmoji(w) || "" })), lookup);
}
const chosenWords = () => (picker ? deckOf(picker.value().focus || []) : []);
const greekOn = () => (ps.opts.greek == null ? greekDefault(ps.levelId) : !!ps.opts.greek);

/* ── Class intelligence: the class's settings, its memory, its tricky words ── */
function classInfo(levelId = ps.levelId) {
  const t = teachingFor(levelId);
  return { group: groupFor(levelId), teaching: t, support: t.support, focus: t.focus };
}
/** Words due for review for a class (class memory, nudged by missed answers in games and practice). */
function dueWords(levelId, current = null) {
  if (!classMemoryOn()) return [];
  try {
    const mem = classMemoryFor(levelId);
    if (!mem.words.size) return [];
    const evidence = listResults().filter((r) => Date.parse(r.date) >= mem.since).flatMap((r) => gameEvidence(r, mem));
    return priorityWords(mem, { evidence, current, limit: 12 });
  } catch { return []; }
}
/** The words a class keeps missing in Practice (its class record). */
function trickyWords(classId, n = 12) { return classId ? weakWords(progressOf(classRecordId(classId)), n) : []; }

/* ── Mount ── */
export function initPractice() {
  restore();
  registerMaker("practice", {
    openId: () => ps.setId || (!ps.built ? rememberedOpen("practice") : null),
    current: () => (ps.setId ? findSet(ps.setId) : null),
    open(id) {
      const set = findSet(id);
      if (!set) return false;
      build();
      loadSet(set);
      return true;
    },
    reveal() { ps.stage = "setup"; },
    enter(keep) { if (!keep && !ps.busy) ps.stage = "hub"; },
    busy: () => ps.busy,
    close() { ps.setId = null; ps.ai = null; ps.title = ""; rememberOpen("practice", null); if (ps.built) render(); },
    discard() { ps.setId = null; ps.ai = null; ps.title = ""; rememberOpen("practice", null); ps.stage = "hub"; if (ps.built) render(); },
    reload(id) { const set = findSet(id); if (!set) return false; loadSet(set); render(); return true; },
  });
}
function build() {
  if (ps.built) return;
  root = document.getElementById("practiceView");
  if (!root) return;
  ps.built = true;
  root.addEventListener("click", onClick);
  root.addEventListener("change", onChange);
  root.addEventListener("input", onInput);
  root.addEventListener("keydown", onKeydown);
  picker = createSourcePicker({
    multiUnit: true, review: true, storeKey: SOURCE_KEY,
    level: () => ps.levelId,
    levelHint: () => CLASS_PROFILES[ps.levelId]?.label || "",
    onChange: () => { if (ps.stage === "setup") renderSide(); },
  });
  // One roster for the whole app: a class changed in Settings, the Arcade or by sync shows here at once.
  onRosterChange(() => { if (state.view === "practice" && (ps.stage === "hub" || ps.stage === "setup") && !document.querySelector(".pr-pick-host") && !root.contains(document.activeElement?.closest?.("input, textarea"))) render(); });
  const saved = rememberedOpen("practice");
  if (saved && findSet(saved)) loadSet(findSet(saved), { stage: ps.stage });
}
export function renderPracticeView() {
  build();
  if (!root) return;
  render();
}

function render() {
  if (!root) return;
  root.dataset.stage = ps.stage;
  if (ps.stage === "setup") renderSetup();
  else renderHub();
}

/* ══ The hub: Start · Students · Records ═══════════════════════════════════════ */
function hubHead() {
  const tabs = [["start", "target", "Start"], ["students", "users", "Students"], ["records", "trophy", "Records"]];
  return `<header class="mk-top pr-top"><div class="mk-brand"><span class="mk-badge">${icon("target")}</span><div><b>Practice</b><span>Games and exercises for every word</span></div></div>
    <nav class="pr-tabs" role="tablist" aria-label="Practice">${tabs.map(([id, ic, label]) => `<button type="button" role="tab" class="pr-tab${ps.tab === id ? " on" : ""}" aria-selected="${ps.tab === id}" data-tab="${id}">${icon(ic, "i-sm")}<span>${label}</span></button>`).join("")}</nav>
    <div class="mk-acts"></div></header>`;
}
function renderHub() {
  const body = ps.tab === "students" ? studentsHtml() : ps.tab === "records" ? recordsHtml() : startHtml();
  root.innerHTML = `${hubHead()}<div class="pr-body pr-${ps.tab}">${body}</div>`;
}

function startHtml() {
  const lastSet = ps.setId ? findSet(ps.setId) : null;
  const sets = practiceSets().slice(0, 6);
  const classes = Object.values(CLASS_PROFILES).map((p) => {
    const due = dueWords(p.id);
    const on = p.id === ps.levelId;
    const info = classInfo(p.id);
    return `<button type="button" class="ms-class${on ? " last" : ""}" data-new="${p.id}" style="--lvl:${LEVEL_COLORS[p.id]}" tabindex="${on ? 0 : -1}" aria-label="New practice for ${esc(p.label)}">
      <span class="ms-class-art">${classArt(p.id)}</span>
      <span class="ms-class-t"><b>${esc(p.label)}</b><small>Group ${info.group}${due.length ? ` · ${due.length} words due` : ""}</small></span>
      ${on ? `<span class="ms-class-last">Last time</span>` : ""}
      <span class="ms-class-go" aria-hidden="true">${icon("arrow-right", "i-sm")}</span>
    </button>`;
  }).join("");
  const resume = lastSet ? `<section class="ms-resume" style="--lvl:${LEVEL_COLORS[lastSet.meta?.classProfile] || "var(--mk)"}">
      <span class="ms-resume-ico">${icon("check")}</span>
      <div class="ms-resume-t"><small>Open now</small><b>${esc(lastSet.meta?.title || "Practice set")}</b><span>${esc(setSub(lastSet))}</span></div>
      <div class="ms-resume-acts"><button type="button" class="btn btn-primary" data-act="continue">Open it${icon("arrow-right", "i-sm")}</button><button type="button" class="btn btn-ghost" data-act="close-set">${icon("x", "i-sm")}<span>Close it</span></button></div>
    </section>` : "";
  const recent = sets.length ? `<section class="ms-recent pr-sets"><header class="ms-sec-head"><h3>${icon("clock", "i-sm")}Your practice sets</h3><button type="button" class="btn btn-ghost btn-sm" data-act="library">All in your Library${icon("arrow-right", "i-sm")}</button></header>
    <div class="pr-set-grid">${sets.map(setCard).join("")}</div></section>` : "";
  const today = history().slice(0, 1)[0];
  return `<div class="ms">
    <section class="ms-hero pr-hero">
      <div class="ms-hero-copy">
        <span class="ms-kicker"><span class="mk-badge">${icon("target")}</span>Practice · ${Object.keys(TYPES).length} kinds of exercise</span>
        <h1>Practise the words, your way</h1>
        <p>Pick the words — units, pages or single words — and let the app turn them into games and exercises. One child at the computer, turns, teams or the whole class at the board.</p>
        <ul class="ms-perks"><li>${icon("check", "i-xs")}Spelling, meaning, listening, sentences and arcade rounds</li><li>${icon("check", "i-xs")}Levels, trophies and records for every child in your classes</li><li>${icon("check", "i-xs")}Follows each class’s settings and memory; missed words come back</li></ul>
      </div>
      <figure class="ms-hero-art" aria-hidden="true"><img src="./assets/studio/maker-practice.svg" alt="" decoding="async" /></figure>
    </section>
    ${resume}
    <section class="ms-new"><header class="ms-sec-head"><div><h2>${lastSet ? "Or start a new one — which class?" : "Which class is practising?"}</h2><p>The class sets the exercises, the help and the review words. You can change anything next.</p></div></header>
      <div class="ms-classes" role="group" aria-label="Class">${classes}</div>
      <footer class="ms-new-foot"><span class="pr-foot-note">${today ? `${icon("clock", "i-xs")}Last round: ${esc(today.title)} · ${esc(timeAgo(today.at))} · ${today.right}/${today.answered} right` : `${icon("users", "i-xs")}Your Arcade classes and avatars are used here too.`}</span>
      <button type="button" class="btn btn-ghost btn-sm ms-ask" data-act="assistant">${icon("sparkles", "i-sm")}<span>Or describe it to Lingo</span></button></footer>
    </section>
    ${recent}
  </div>`;
}
function setSub(set) {
  const n = set.words?.length || 0;
  return [CLASS_PROFILES[set.meta?.classProfile]?.label, plural(n, "word"), plural(set.types?.length || 0, "exercise type"), set.ai ? "with Lingo’s sentences" : ""].filter(Boolean).join(" · ");
}
function setCard(set) {
  const lv = set.meta?.classProfile;
  const plays = set.plays?.length || 0;
  return `<article class="pr-set" style="--lvl:${LEVEL_COLORS[lv] || "var(--brand)"}">
    <span class="ms-card-lvl">${esc((CLASS_PROFILES[lv]?.label || "?").charAt(0))}</span>
    <div class="pr-set-t"><b>${esc(set.meta?.title || "Practice set")}</b><span>${esc(setSub(set))}</span>
      <small>${plays ? `Played ${plural(plays, "time")} · best ${set.best || 0}` : "Not played yet"} · ${esc(timeAgo(set.savedAt))}</small></div>
    <div class="pr-set-acts"><button type="button" class="btn btn-primary btn-sm" data-play-set="${esc(set.id)}">${icon("play", "i-sm")}Play</button><button type="button" class="btn btn-ghost btn-sm" data-open-set="${esc(set.id)}">${icon("sliders", "i-sm")}Change</button></div>
  </article>`;
}

/* ── Students ── */
function studentsHtml() {
  const classes = loadClasses();
  const cls = classes.find((c) => c.id === ps.studentClass) || classes[0] || null;
  if (cls) ps.studentClass = cls.id;
  const tabs = `<div class="pr-classbar" role="tablist" aria-label="Classes">${classes.map((c) => `<button type="button" role="tab" class="pr-classtab${c.id === cls?.id ? " on" : ""}" data-student-class="${esc(c.id)}" style="--lvl:${LEVEL_COLORS[c.levelId] || "var(--brand)"}"><b>${esc(c.name)}</b><small>${c.levelId ? esc(CLASS_PROFILES[c.levelId]?.label || "") + " · " : ""}${plural(c.players.length, "child", "children")}</small></button>`).join("")}
    <button type="button" class="btn btn-secondary btn-sm" data-act="new-class">${icon("plus", "i-sm")}New class</button>
    <button type="button" class="btn btn-ghost btn-sm" data-act="roster-settings" title="The same classes, children and teams the Lingo Arcade uses">${icon("settings", "i-sm")}Students &amp; teams in Settings</button></div>`;
  if (!cls) return `${tabs}<div class="pr-empty"><div class="pr-empty-art">${heroArt()}</div><h3>Add your first class</h3><p>Type the children’s first names once; each child gets an animal, a level and trophies. The Lingo Arcade uses the same classes.</p><button type="button" class="btn btn-primary" data-act="new-class">${icon("plus", "i-sm")}New class</button></div>`;
  const rec = progressOf(classRecordId(cls.id));
  const tricky = weakWords(rec, 10);
  const players = cls.players.map((p) => ({ p, look: playerLook(cls, p), rec: progressOf(p.id) }));
  const rows = players.map(({ p, look, rec: r }) => {
    const lv = levelOf(r.xp);
    const won = Object.keys(r.trophies).filter((t) => TROPHIES[t]);
    return `<article class="pr-kid" data-kid="${esc(p.id)}">
      <button type="button" class="pr-kid-av" data-avatar="${esc(p.id)}" aria-label="Change ${esc(p.name)}’s animal">${avatarDisc(look.emoji, look.color)}</button>
      <div class="pr-kid-t"><b>${esc(p.name)}</b><small>Level ${lv.level} · ${esc(lv.title)}</small>
        <span class="pr-xp" title="${lv.into} of ${lv.need} XP to level ${lv.level + 1}"><i style="width:${Math.round(lv.share * 100)}%"></i></span></div>
      <div class="pr-kid-stats"><span title="Rounds played"><b>${r.rounds}</b><small>rounds</small></span><span title="Right answers"><b>${r.answered ? Math.round((r.right / r.answered) * 100) : 0}%</b><small>right</small></span><span title="Words mastered"><b>${masteredCount(r)}</b><small>words</small></span></div>
      <div class="pr-kid-tro">${won.slice(-4).map((t) => trophyBadge(t, { size: 28, title: TROPHIES[t].name })).join("")}${won.length > 4 ? `<small>+${won.length - 4}</small>` : ""}</div>
      <div class="pr-kid-acts"><button type="button" class="icon-btn sm" data-profile="${esc(p.id)}" aria-label="${esc(p.name)}’s progress" title="Progress, trophies and tricky words">${icon("trophy", "i-sm")}</button><button type="button" class="icon-btn sm danger" data-remove-kid="${esc(p.id)}" aria-label="Remove ${esc(p.name)}" title="Remove from the class">${icon("x", "i-sm")}</button></div>
    </article>`;
  }).join("");
  return `${tabs}
  <section class="pr-class-card">
    <div class="pr-class-head">
      <label class="field pr-class-name"><span class="label">Class name</span><input class="input" data-class-name value="${esc(cls.name)}" maxlength="30" /></label>
      <label class="field"><span class="label">Level</span><select class="select" data-class-level><option value="">Any level</option>${LEVELS.map((l) => `<option value="${l}" ${cls.levelId === l ? "selected" : ""}>${esc(CLASS_PROFILES[l].label)}</option>`).join("")}</select></label>
      <div class="pr-class-sum"><span><b>${rec.rounds}</b><small>rounds</small></span><span><b>${rec.answered ? Math.round((rec.right / rec.answered) * 100) : 0}%</b><small>right</small></span><span><b>${masteredCount(rec)}</b><small>words mastered</small></span></div>
      <button type="button" class="icon-btn sm danger" data-act="delete-class" title="Delete this class" aria-label="Delete this class">${icon("trash", "i-sm")}</button>
    </div>
    <p class="pr-class-note">${cls.levelId ? `Practice picks this class first for ${esc(CLASS_PROFILES[cls.levelId].label)}.` : "Tie the class to a level and Practice picks it first for that level."} Names stay on your computers (they sync with your account like the Arcade’s), and only first names are needed.</p>
    <div class="pr-add"><input class="input" data-add-names placeholder="Add children: Maria, Nikos, Eleni — or paste a list" aria-label="Add children" /><button type="button" class="btn btn-secondary" data-act="add-names">${icon("plus", "i-sm")}Add</button></div>
    <div class="pr-kids">${rows || `<p class="pr-muted">No children yet — add their names above.</p>`}</div>
    <div class="pr-teams-row"><span class="pr-label">Team crests</span>${Array.from({ length: Math.max(2, Math.min(4, cls.teamCount || 2)) }, (_, i) => { const t = teamCrest(cls, i); return `<button type="button" class="pr-crest" data-crest="${i}" title="Change the crest and name">${crestBadge(t)}<span>${esc(cls.teamNames?.[i] || TEAM_PRESETS[i].name)}</span></button>`; }).join("")}</div>
    ${tricky.length ? `<div class="pr-tricky"><span class="pr-label">The class keeps missing</span><div class="pr-chips">${tricky.map((w) => `<span class="pr-chip">${esc(w.english)}<small>${w.wrong}×</small></span>`).join("")}</div><button type="button" class="btn btn-primary btn-sm" data-tricky-class="${esc(cls.id)}">${icon("target", "i-sm")}Practise them</button></div>` : ""}
  </section>`;
}

/* ── Records ── */
function recordsHtml() {
  const classes = loadClasses();
  const all = history();
  const cls = classes.find((c) => c.id === ps.recordsClass) || null;
  const list = cls ? all.filter((h) => h.classId === cls.id) : all;
  const filter = `<div class="pr-rec-filter"><label class="field"><span class="label">Class</span><select class="select" data-records-class><option value="">All classes</option>${classes.map((c) => `<option value="${esc(c.id)}" ${c.id === cls?.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>
    <span class="pr-muted">${plural(list.length, "round")} · kept on this computer</span></div>`;
  const leaders = (cls ? cls.players.map((p) => ({ p, cls })) : classes.flatMap((c) => c.players.map((p) => ({ p, cls: c }))))
    .map(({ p, cls: c }) => ({ p, c, r: progressOf(p.id) })).filter((x) => x.r.xp > 0).sort((a, b) => b.r.xp - a.r.xp).slice(0, 10);
  const board = `<section class="pr-panel"><h3>${icon("trophy", "i-sm")}Leaderboard</h3>${leaders.length ? `<ol class="pr-board">${leaders.map(({ p, c, r }, i) => { const look = playerLook(c, p); const lv = levelOf(r.xp); return `<li><span class="pr-rank r${i + 1}">${i + 1}</span>${avatarDisc(look.emoji, look.color)}<span class="pr-board-t"><b>${esc(p.name)}</b><small>${cls ? "" : `${esc(c.name)} · `}Level ${lv.level} · ${plural(Object.keys(r.trophies).length, "trophy", "trophies")}</small></span><b class="pr-board-xp">${r.xp} XP</b></li>`; }).join("")}</ol>` : `<p class="pr-muted">Play a round on your own, in turns or in teams and the children appear here.</p>`}</section>`;
  const rounds = `<section class="pr-panel wide"><h3>${icon("clock", "i-sm")}Rounds played</h3>${list.length ? `<div class="pr-rounds">${list.slice(0, 40).map((h) => `<button type="button" class="pr-round" data-round="${esc(h.id)}">
      <span class="pr-round-stars" aria-label="${h.stars} stars">${[0, 1, 2].map((k) => `<i class="${k < h.stars ? "on" : ""}">★</i>`).join("")}</span>
      <span class="pr-round-t"><b>${esc(h.title)}</b><small>${esc([h.className, { solo: "On my own", players: "Turns", teams: "Teams", class: "Whole class" }[h.mode], timeAgo(h.at)].filter(Boolean).join(" · "))}</small></span>
      <span class="pr-round-who">${(h.people || []).slice(0, 3).map((p) => avatarDisc(p.avatar || "⭐", p.color || "#fbbf24", { title: p.name })).join("")}</span>
      <span class="pr-round-n"><b>${h.answered ? Math.round((h.right / h.answered) * 100) : 0}%</b><small>${h.score} pts</small></span></button>`).join("")}</div>` : `<p class="pr-muted">No rounds yet.</p>`}</section>`;
  const rec = cls ? progressOf(classRecordId(cls.id)) : null;
  const words = rec ? weakWords(rec, 14) : [];
  const won = new Map();
  for (const c of cls ? [cls] : classes) for (const p of c.players) for (const t of Object.keys(progressOf(p.id).trophies)) won.set(t, (won.get(t) || 0) + 1);
  const cabinet = `<section class="pr-panel"><h3>${icon("star", "i-sm")}Trophy cabinet</h3><div class="pr-cabinet">${Object.entries(TROPHIES).map(([id, t]) => `<div class="pr-cab${won.get(id) ? "" : " locked"}" title="${esc(t.how)}">${trophyBadge(id, { size: 44, locked: !won.get(id) })}<b>${esc(t.name)}</b><small>${won.get(id) ? plural(won.get(id), "child", "children") : esc(t.how)}</small></div>`).join("")}</div></section>`;
  const review = cls ? `<section class="pr-panel"><h3>${icon("target", "i-sm")}Words to review</h3>${words.length ? `<div class="pr-chips">${words.map((w) => `<span class="pr-chip">${esc(w.english)}<small>${w.wrong}×</small></span>`).join("")}</div><button type="button" class="btn btn-primary btn-sm" data-tricky-class="${esc(cls.id)}">${icon("target", "i-sm")}Practise these</button>` : `<p class="pr-muted">Nothing missed often yet.</p>`}</section>` : "";
  return `${filter}<div class="pr-rec-grid">${rounds}<div class="pr-rec-side">${board}${review}</div></div>${cabinet}`;
}

/* ══ The setup (4-step animated wizard) ══════════════════════════════════════ */
function renderSetup() {
  const p = CLASS_PROFILES[ps.levelId];
  const set = ps.setId ? findSet(ps.setId) : null;
  const levelChips = LEVELS.map((l) => `<button type="button" class="pr-lvlchip${ps.levelId === l ? " on" : ""}" data-level-chip="${l}" style="--lvl:${LEVEL_COLORS[l]}" aria-pressed="${ps.levelId === l}"><i></i>${esc(CLASS_PROFILES[l].label)}</button>`).join("");
  root.innerHTML = `<header class="mk-top pr-top"><div class="mk-brand"><span class="mk-badge">${icon("target")}</span><div><b>Practice</b><span data-pr-sum>${esc(p?.label || "")}</span></div></div>
      <div class="pr-setup-title"><input class="input" data-title placeholder="${esc(autoTitle())}" value="${esc(ps.title)}" aria-label="Name of this practice set" maxlength="60" /></div>
      <div class="mk-acts">${makerActsHtml("practice", { open: !!set })}</div></header>
    <div class="pr-wiz-wrap">
      <nav class="pr-stepper" data-stepper aria-label="Practice setup steps"></nav>
      <div class="pr-setup">
        <div class="pr-main">
          <div class="pr-step-panels">
            <section class="pr-step pr-step-panel" data-step="1" aria-labelledby="prWords"${ps.step === 1 ? "" : " hidden"}>
              <header class="pr-step-h"><span class="pr-n">1</span><div><h2 id="prWords">${STEPS[0].title}</h2><p>${STEPS[0].sub}</p></div></header>
              <div class="pr-lvlbar" role="group" aria-label="Class level"><span class="pr-label">Level</span><div class="pr-lvlchips">${levelChips}</div></div>
              <div class="pr-quick" data-quick></div>
              <div class="pr-pages"><label class="field"><span class="label">Or pick by page</span><span class="pr-pages-row"><input class="input" data-pages placeholder="e.g. 24–27, 31" value="${esc(ps.pages)}" aria-label="Pages" /><select class="select" data-pages-src aria-label="Which book">${[["sb", "Student’s Book"], ["wb", "Workbook"], ["both", "Both"]].map(([v, l]) => `<option value="${v}" ${ps.pagesSrc === v ? "selected" : ""}>${l}</option>`).join("")}</select><button type="button" class="btn btn-secondary" data-act="pages">Use these pages</button></span></label></div>
              <div class="pr-picker" data-picker></div>
            </section>
            <section class="pr-step pr-step-panel" data-step="2" aria-labelledby="prTypes"${ps.step === 2 ? "" : " hidden"}>
              <header class="pr-step-h"><span class="pr-n">2</span><div><h2 id="prTypes">${STEPS[1].title}</h2><p>${STEPS[1].sub}</p></div></header>
              <div data-types></div>
            </section>
            <section class="pr-step pr-step-panel" data-step="3" aria-labelledby="prWho"${ps.step === 3 ? "" : " hidden"}>
              <header class="pr-step-h"><span class="pr-n">3</span><div><h2 id="prWho">${STEPS[2].title}</h2><p>${STEPS[2].sub}</p></div></header>
              <div data-who></div>
            </section>
            <section class="pr-step pr-step-panel" data-step="4" aria-labelledby="prOpts"${ps.step === 4 ? "" : " hidden"}>
              <header class="pr-step-h"><span class="pr-n">4</span><div><h2 id="prOpts">${STEPS[3].title}</h2><p>${STEPS[3].sub}</p></div></header>
              <div data-opts></div>
            </section>
          </div>
          <footer class="pr-wiz-nav" data-wiz-nav></footer>
        </div>
        <aside class="pr-side" data-side></aside>
      </div>
    </div>`;
  picker.mount(root.querySelector("[data-picker]"));
  renderQuick();
  renderTypes();
  renderWho();
  renderOpts();
  renderSide();
  renderStepper();
  renderWizNav();
}
function renderStepper() {
  const host = root?.querySelector("[data-stepper]");
  if (!host) return;
  const words = chosenWords();
  const types = ps.types.filter((t) => TYPES[t]);
  const cls = whoClass();
  const mode = MODES.find((x) => x.id === ps.who.mode);
  const count = ps.opts.count || Math.max(6, words.length);
  const minutes = Math.max(2, Math.round(types.reduce((s, t) => s + (TYPES[t].seconds || 40), 0) / Math.max(1, types.length) * count / 60 * 0.8));
  const naNow = unplayable(words, types, { greek: greekOn(), ai: ps.ai?.byWord || null });
  const need = aiNeeds(types);
  const aiFresh = ps.ai && words.every((w) => ps.ai.words?.includes(key(w)));
  const na = ps.useAi && need && !aiFresh ? naNow.filter((u) => TYPES[u.type].ai !== "required") : naNow;
  const playableCount = Math.max(0, types.length - na.length);
  const subs = [
    words.length ? plural(words.length, "word") : "Pick at least 4",
    types.length ? (playableCount !== types.length ? `${playableCount} playable` : plural(types.length, "kind")) : "Pick at least 1",
    mode ? `${mode.label}${cls && ps.who.mode !== "solo" ? ` · ${cls.name}` : ""}` : "",
    `${count} q · ~${minutes} min`,
  ];
  const done = [words.length >= 4, types.length >= 1, !((ps.who.mode === "players" || ps.who.mode === "teams") && !(cls?.players?.length)), true];
  const pct = ((ps.step - 1) / (STEPS.length - 1)) * 100;
  host.innerHTML = `<div class="pr-stepper-track" aria-hidden="true"><i style="width:${pct}%"></i></div>
    ${STEPS.map((st, idx) => {
      const active = ps.step === st.n;
      const past = st.n < ps.step && done[idx];
      return `<button type="button" class="pr-st${active ? " on" : ""}${past ? " done" : ""}${!done[idx] && st.n < ps.step ? " warn" : ""}" data-go-step="${st.n}" aria-current="${active ? "step" : "false"}">
        <span class="pr-st-n">${past ? icon("check", "i-xs") : st.n}</span>
        <span class="pr-st-t"><b>${st.label}</b><small>${esc(subs[idx])}</small></span>
      </button>`;
    }).join("")}`;
}
function renderWizNav() {
  const host = root?.querySelector("[data-wiz-nav]");
  if (!host) return;
  const words = chosenWords();
  const types = ps.types.filter((t) => TYPES[t]);
  const cls = whoClass();
  const need = aiNeeds(types);
  const aiFresh = ps.ai && words.every((w) => ps.ai.words?.includes(key(w)));
  const needWrite = ps.useAi && need && !aiFresh;
  const blocked = words.length < 4 || !types.length || ((ps.who.mode === "players" || ps.who.mode === "teams") && !(cls?.players?.length));
  const nextStep = STEPS[ps.step];
  host.innerHTML = `
    <div class="pr-wiz-l">${ps.step > 1 ? `<button type="button" class="btn btn-secondary" data-go-step="${ps.step - 1}">${icon("arrow-left", "i-sm")}Back</button>` : `<span class="pr-muted">Step 1 of 4</span>`}</div>
    <div class="pr-wiz-mid"><div class="pr-wiz-dots" aria-hidden="true">${STEPS.map((s) => `<i class="${s.n === ps.step ? "on" : s.n < ps.step ? "done" : ""}"></i>`).join("")}</div><small class="pr-muted">${ps.step > 1 ? `Step ${ps.step} of 4` : ""}</small></div>
    <div class="pr-wiz-r">${nextStep
      ? `<button type="button" class="btn btn-primary pr-wiz-next" data-go-step="${nextStep.n}">Next: ${nextStep.label}${icon("arrow-right", "i-sm")}</button>`
      : `<button type="button" class="btn ${needWrite ? "btn-magic" : "btn-primary"} pr-wiz-next" data-act="play" ${blocked || ps.busy ? "disabled" : ""}>${needWrite ? `${icon("sparkles", "i-sm")}Write &amp; Play` : `${icon("play", "i-sm")}Play now`}</button>`}</div>`;
}
function goStep(n) {
  const target = Math.max(1, Math.min(STEPS.length, Number(n) || 1));
  if (target === ps.step || !root) return;
  const dir = target > ps.step ? 1 : -1;
  ps.step = target;
  root.querySelectorAll(".pr-step-panel").forEach((el) => {
    const show = Number(el.dataset.step) === ps.step;
    el.hidden = !show;
    if (show) {
      el.animate?.([
        { opacity: 0, transform: `translateX(${dir * 20}px) scale(.99)` },
        { opacity: 1, transform: "none" },
      ], { duration: 280, easing: "cubic-bezier(.16,1,.3,1)" });
    }
  });
  if (ps.step === 2) renderTypes();
  if (ps.step === 3) renderWho();
  if (ps.step === 4) { renderOpts(); renderSide(); }
  renderStepper();
  renderWizNav();
  playSound(dir > 0 ? "nav" : "navBack");
  const scroller = root.closest(".view") || root;
  scroller.scrollTo?.({ top: 0, behavior: "smooth" });
}
function autoTitle() {
  const v = picker?.value();
  return v?.label ? v.label.replace(/^Primary Path (\d)/, "PP$1") : "Practice";
}

function renderQuick() {
  const host = root?.querySelector("[data-quick]");
  if (!host) return;
  const v = picker.value();
  const cur = v.kind === "unit" ? { bookId: v.bookId, unit: Math.min(...v.units) } : null;
  const due = dueWords(ps.levelId, cur);
  const cls = whoClass();
  const tricky = trickyWords(cls?.id);
  const ws = state.data?.lingoLauncher?.vocabulary || [];
  const chips = [
    due.length ? `<button type="button" class="pr-qchip" data-quick-add="due" title="${esc(due.map((w) => `${w.english} — ${w.why}`).join("\n"))}">${icon("clock", "i-xs")}Due for review <b>${due.length}</b></button>` : classMemoryOn() ? "" : `<button type="button" class="pr-qchip off" data-act="memory" title="Lingo reads your saved work for this class to find the words due for review">${icon("sparkles", "i-xs")}Turn on class memory for review words</button>`,
    tricky.length ? `<button type="button" class="pr-qchip" data-quick-add="tricky" title="${esc(tricky.map((w) => w.english).join(", "))}">${icon("target", "i-xs")}${esc(cls.name)} keeps missing <b>${tricky.length}</b></button>` : "",
    ws.length >= 3 ? `<button type="button" class="pr-qchip" data-quick-add="sheet">${icon("file", "i-xs")}The open worksheet unit <b>${ws.length}</b></button>` : "",
  ].filter(Boolean);
  host.innerHTML = chips.length ? `<span class="pr-label">Add in one click</span>${chips.join("")}` : "";
}

function renderTypes() {
  const host = root?.querySelector("[data-types]");
  if (!host) return;
  const words = chosenWords();
  const na = new Map(unplayable(words, Object.keys(TYPES), { greek: greekOn(), ai: ps.ai?.byWord || null }).map((u) => [u.type, u.why]));
  const info = classInfo();
  const presets = PRESETS.map((p) => `<button type="button" class="pr-preset${ps.preset === p.id ? " on" : ""}" data-preset="${p.id}" title="${esc(p.blurb)}"><span>${p.icon}</span><b>${esc(p.label)}</b></button>`).join("");
  const smartNote = ps.preset === "smart" ? `<p class="pr-note">${icon("sparkles", "i-xs")}Lingo’s mix for ${esc(CLASS_PROFILES[ps.levelId]?.label || "")} · Group ${info.group}: ${esc(OPTIONS.support[info.support])}${info.focus ? `, ${esc(OPTIONS.focus[info.focus])}` : ""}. <button type="button" class="link-btn" data-act="teaching">Change the class’s settings</button></p>` : "";
  host.innerHTML = `<div class="pr-presets" role="group" aria-label="Ready mixes">${presets}<button type="button" class="pr-preset${ps.preset === "custom" ? " on" : ""}" data-preset="custom"><span>🎛️</span><b>My own choice</b></button></div>${smartNote}
    ${GROUPS.map((g) => {
      const ids = Object.entries(TYPES).filter(([, t]) => t.group === g.id).map(([id]) => id);
      const allOn = ids.every((id) => ps.types.includes(id));
      return `<div class="pr-group"><div class="pr-group-h"><h4><span>${g.icon}</span>${esc(g.label)}<small>${esc(g.blurb)}</small></h4><button type="button" class="link-btn pr-group-tgl" data-group-toggle="${g.id}">${allOn ? "Clear group" : "Select all"}</button></div><div class="pr-type-grid">${Object.entries(TYPES).filter(([, t]) => t.group === g.id).map(([id, t]) => {
      const on = ps.types.includes(id);
      const why = na.get(id);
      const needsAi = t.ai === "required" && !ps.ai?.byWord;
      return `<button type="button" class="pr-type${on ? " on" : ""}${why ? " na" : ""}" data-type="${id}" aria-pressed="${on}" title="${esc(t.blurb)}${why ? ` — ${why}` : ""}">
        <span class="pr-type-ico">${t.icon === "🇬🇧" ? ukFlagSvg() : t.icon}</span><span class="pr-type-t"><b>${esc(t.name)}</b><small>${esc(t.blurb)}</small></span>
        <span class="pr-type-tags">${t.ai ? `<i class="ai${needsAi ? " need" : ""}">${t.ai === "required" ? "Needs Lingo" : "Better with Lingo"}</i>` : ""}${fit(id, ps.levelId) === "stretch" ? `<i class="st">A stretch</i>` : ""}${why && !needsAi ? `<i class="na">Not for these words</i>` : ""}</span>
        <span class="pr-type-check" aria-hidden="true">${icon("check", "i-xs")}</span></button>`;
    }).join("")}</div></div>`;
    }).join("")}`;
}

function whoClass() {
  const list = loadClasses();
  return list.find((c) => c.id === ps.who.classId) || classFor(ps.levelId, ps.who.classId) || null;
}
function renderWho() {
  const host = root?.querySelector("[data-who]");
  if (!host) return;
  const classes = loadClasses();
  const cls = whoClass();
  if (cls && ps.who.classId !== cls.id) ps.who.classId = cls.id;
  const m = ps.who.mode;
  const modes = `<div class="pr-modes" role="radiogroup" aria-label="Who plays">${MODES.map((x) => `<button type="button" role="radio" aria-checked="${m === x.id}" class="pr-mode${m === x.id ? " on" : ""}" data-mode="${x.id}"><span class="pr-mode-ico">${x.icon}</span><b>${esc(x.label)}</b><small>${esc(x.sub)}</small></button>`).join("")}</div>`;
  const pickClass = `<div class="pr-who-class"><label class="field"><span class="label">Class</span><select class="select" data-who-class>${classes.map((c) => `<option value="${esc(c.id)}" ${c.id === cls?.id ? "selected" : ""}>${esc(c.name)}${c.levelId ? ` · ${esc(CLASS_PROFILES[c.levelId]?.label || "")}` : ""} (${c.players.length})</option>`).join("")}${classes.length ? "" : `<option value="">No classes yet</option>`}</select></label>
    <button type="button" class="btn btn-secondary btn-sm" data-act="students">${icon("users", "i-sm")}${classes.length ? "Children and crests" : "Add a class"}</button></div>`;
  let detail = "";
  if (m === "solo") {
    const kids = cls?.players || [];
    detail = `<div class="pr-kidpick" role="radiogroup" aria-label="Who is practising">${kids.map((p) => { const look = playerLook(cls, p); const lv = levelOf(progressOf(p.id).xp); return `<button type="button" role="radio" aria-checked="${ps.who.soloId === p.id}" class="pr-kidbtn${ps.who.soloId === p.id ? " on" : ""}" data-solo="${esc(p.id)}">${avatarDisc(look.emoji, look.color)}<b>${esc(p.name)}</b><small>Level ${lv.level}</small></button>`; }).join("")}
      <button type="button" role="radio" aria-checked="${!kids.some((p) => p.id === ps.who.soloId)}" class="pr-kidbtn${kids.some((p) => p.id === ps.who.soloId) ? "" : " on"}" data-solo="">${avatarDisc("🦉", "#14b8a6")}<b>Guest</b><small>No record</small></button></div>`;
  } else if (m === "players" || m === "teams") {
    const ids = new Set(ps.who.ids.length ? ps.who.ids : (cls?.players || []).map((p) => p.id));
    const kids = cls?.players || [];
    if (!kids.length) detail = `<p class="pr-warn">${icon("alert", "i-xs")}Add the children’s names to a class first — or choose “Whole class”.</p>`;
    else if (m === "players") detail = `<p class="pr-label">Who is here today <small>(${[...ids].filter((id) => kids.some((p) => p.id === id)).length} of ${kids.length})</small></p><div class="pr-present">${kids.map((p) => { const look = playerLook(cls, p); return `<button type="button" class="pr-pchip${ids.has(p.id) ? " on" : ""}" data-present="${esc(p.id)}" aria-pressed="${ids.has(p.id)}">${avatarDisc(look.emoji, look.color)}${esc(p.name)}</button>`; }).join("")}</div>`;
    else {
      const n = Math.max(2, Math.min(4, ps.who.teamCount || 2));
      const here = kids.filter((p) => ids.has(p.id));
      fillTeams(cls, here.map((p) => p.id), n);
      detail = `<div class="pr-team-ctl"><span class="pr-label">Teams</span>${[2, 3, 4].map((k) => `<button type="button" class="chip${n === k ? " active" : ""}" data-teams="${k}">${k}</button>`).join("")}<button type="button" class="btn btn-ghost btn-sm" data-act="mix-teams">${icon("shuffle", "i-sm")}Mix the teams</button></div>
        <div class="pr-teamcols">${Array.from({ length: n }, (_, i) => { const t = teamCrest(cls, i); return `<div class="pr-teamcol" style="--c:${t.color}"><header>${crestBadge(t)}<b>${esc(cls.teamNames?.[i] || TEAM_PRESETS[i].name)}</b></header>${here.filter((p) => cls.assign[p.id] === i).map((p) => { const look = playerLook(cls, p); return `<button type="button" class="pr-member" data-move="${esc(p.id)}" title="Move to the next team">${avatarDisc(look.emoji, look.color)}${esc(p.name)}</button>`; }).join("") || `<small class="pr-muted">Nobody yet</small>`}</div>`; }).join("")}</div>
        <p class="pr-label">Who is here today</p><div class="pr-present">${kids.map((p) => { const look = playerLook(cls, p); return `<button type="button" class="pr-pchip${ids.has(p.id) ? " on" : ""}" data-present="${esc(p.id)}" aria-pressed="${ids.has(p.id)}">${avatarDisc(look.emoji, look.color)}${esc(p.name)}</button>`; }).join("")}</div>`;
    }
  } else {
    detail = `<p class="pr-note">${icon("info", "i-xs")}The class answers together; you press the answers on the board. The class’s record and trophies are kept${cls ? ` for ${esc(cls.name)}` : ""}.</p>`;
  }
  host.innerHTML = `${modes}${classes.length || m !== "class" ? pickClass : ""}${detail}`;
}

function renderOpts() {
  const host = root?.querySelector("[data-opts]");
  if (!host) return;
  const o = ps.opts;
  const solo = ps.who.mode === "solo" || ps.who.mode === "class";
  const musicOn = loadPrefs().music !== false;
  const sfxOn = prefs.sfx !== false;
  const swCard = (attr, keyName, ico, label, hint, on) => `<label class="pr-swcard${on ? " on" : ""}">
    <span class="pr-swcard-ico" aria-hidden="true">${ico}</span>
    <span class="pr-swcard-t"><b>${label}</b><small>${hint}</small></span>
    <span class="switch"><input type="checkbox" ${attr}="${keyName}" ${on ? "checked" : ""} /><span class="track"></span></span>
  </label>`;
  const seg = (k, list, value) => `<div class="pr-seg" role="group">${list.map(([v, l]) => `<button type="button" class="chip${String(v) === String(value) ? " active" : ""}" data-seg="${k}" data-v="${v}">${l}</button>`).join("")}</div>`;
  const sup = supportRules(classInfo().support);
  const pacePreset = !o.timer && o.second && o.lenient ? "relaxed" : o.timer && !o.lenient && o.hints === 0 ? "exam" : "balanced";
  host.innerHTML = `<div class="pr-opts">
    <div class="pr-opt-presets" role="group" aria-label="Quick round style">
      <span class="pr-label">Quick style</span>
      <button type="button" class="pr-opchip${pacePreset === "relaxed" ? " on" : ""}" data-pace="relaxed">🌿 Relaxed</button>
      <button type="button" class="pr-opchip${pacePreset === "balanced" ? " on" : ""}" data-pace="balanced">⚖️ Balanced</button>
      <button type="button" class="pr-opchip${pacePreset === "exam" ? " on" : ""}" data-pace="exam">🎯 Exam drill</button>
    </div>
    <section class="pr-opt-card">
      <h3>Round &amp; pacing</h3>
      <div class="pr-opt"><span class="pr-label">Questions</span>${seg("count", COUNTS, o.count)}</div>
      <div class="pr-opt"><span class="pr-label">Hints</span>${seg("hints", [[0, "None"], [1, "1"], [2, "2"], [3, "3"]], o.hints)}<small class="pr-muted">${sup.hints > 2 ? "+1 for more support" : sup.hints < 2 ? "−1 for more challenge" : "A hint halves the points"}</small></div>
      <div class="pr-opt${solo ? "" : " off"}"><span class="pr-label">Hearts</span>${seg("lives", [[0, "Off"], [3, "3"], [5, "5"]], o.lives)}<small class="pr-muted">${solo ? "A wrong answer costs a heart" : "Available on your own or as a class"}</small></div>
      <div class="pr-swgrid">
        ${swCard("data-opt", "timer", "⏱️", "Timer", sup.time > 1 ? "More time: extra class support" : sup.time < 1 ? "Faster clock for extra challenge" : "Faster answers earn bonus points", o.timer)}
        ${swCard("data-opt", "auto", "⚡", "Auto-advance", "Move on automatically after a right answer", o.auto)}
      </div>
    </section>
    <section class="pr-opt-card">
      <h3>Learning &amp; support</h3>
      <div class="pr-swgrid">
        ${swCard("data-opt", "greek", "ΕΛ", "Greek help", ps.opts.greek == null ? `Class default (${greekDefault(ps.levelId) ? "on" : "off"})` : "Show meanings and clues in Greek", greekOn())}
        ${swCard("data-opt", "second", "🔁", "Second chance", "Missed words return once at the end", o.second)}
        ${swCard("data-opt", "lenient", "💛", "Forgive small typos", "One slip in a long word earns half points", o.lenient)}
        ${swCard("data-opt", "read", "🗣️", "Read words aloud", "Speak each English word automatically", o.read)}
      </div>
    </section>
    <section class="pr-opt-card">
      <h3>Sound &amp; music</h3>
      <div class="pr-swgrid">
        ${swCard("data-audio", "music", "♪", "Ambient music", "D Lydian soundtrack (calm, arcade & celebrate)", musicOn)}
        ${swCard("data-audio", "sfx", "🔊", "Sound effects", "Clicks, chimes, streaks, drumrolls & fanfare", sfxOn)}
      </div>
    </section>
  </div>`;
}

function renderSide() {
  const host = root?.querySelector("[data-side]");
  if (!host) return;
  const words = chosenWords();
  const types = ps.types.filter((t) => TYPES[t]);
  const count = ps.opts.count || Math.max(6, words.length);
  const minutes = Math.max(2, Math.round(types.reduce((s, t) => s + (TYPES[t].seconds || 40), 0) / Math.max(1, types.length) * count / 60 * 0.8));
  const info = classInfo();
  const need = aiNeeds(types);
  const aiFor = ps.ai ? Object.keys(ps.ai.byWord || {}).length : 0;
  const aiFresh = ps.ai && words.every((w) => ps.ai.words?.includes(key(w)));
  const cls = whoClass();
  const mode = MODES.find((x) => x.id === ps.who.mode);
  const warn = [];
  if (words.length < 4) warn.push("Choose at least 4 words.");
  if (!types.length) warn.push("Choose at least one kind of exercise.");
  const naNow = unplayable(words, types, { greek: greekOn(), ai: ps.ai?.byWord || null });
  // Lingo is about to write the sentences: kinds that only need them (riddles) are not missing anything yet.
  const writing = ps.useAi && need && !aiFresh;
  const na = writing ? naNow.filter((u) => TYPES[u.type].ai !== "required") : naNow;
  const freeBlocked = naNow.length === types.length;
  // A ready mix just leaves out what these words can't make; the teacher's own choice is told why.
  const naText = na.length && words.length >= 4 ? `${na.map((u) => TYPES[u.type].name).join(", ")}: not for these words${na.some((u) => TYPES[u.type].ai === "required") ? " (riddles need Lingo’s sentences)" : ""}, so ${na.length === 1 ? "it is" : "they are"} left out.` : "";
  if (naText && ps.preset === "custom") warn.push(naText);
  if (words.length >= 4 && types.length && na.length === types.length) warn.push("None of the chosen exercises can be made with these words — choose another kind.");
  if ((ps.who.mode === "players" || ps.who.mode === "teams") && !(cls?.players?.length)) warn.push("Add children to a class, or choose “Whole class”.");
  const blocked = words.length < 4 || !types.length || na.length === types.length || ((ps.who.mode === "players" || ps.who.mode === "teams") && !(cls?.players?.length));
  const playable = types.filter((t) => !na.some((u) => u.type === t));
  const sum = root.querySelector("[data-pr-sum]");
  if (sum) sum.textContent = [CLASS_PROFILES[ps.levelId]?.label, plural(words.length, "word"), plural(types.length, "exercise type")].join(" · ");
  const t = root.querySelector("[data-title]");
  if (t) t.placeholder = autoTitle();
  const aiBlock = need ? `<div class="pr-ai${ps.useAi ? " on" : ""}">
      <label class="switch"><input type="checkbox" data-use-ai ${ps.useAi ? "checked" : ""} /><span class="track"></span><span class="sw-text">Fresh sentences by Lingo<small>${esc(types.filter((x) => TYPES[x].ai).map((x) => TYPES[x].name).join(", "))}</small></span></label>
      ${ps.useAi ? (aiFresh ? `<p class="pr-ok">${icon("check", "i-xs")}Lingo’s sentences are ready${aiFor && aiFor < words.length ? ` for ${aiFor} of the ${words.length} words` : ""} — saved with this set, so playing again is free.</p>`
        : `<p class="pr-cost">${icon("sparkles", "i-xs")}${costLine(words, types)}${ps.ai ? ` Lingo wrote for ${aiFor} words before; a changed list needs it again.` : ""} Nothing is sent until you press the button.</p>`)
        : `<p class="pr-muted">Off: every question comes from the coursebook’s own sentences and data — free and instant.</p>`}
    </div>` : `<p class="pr-muted pr-free">${icon("check", "i-xs")}These exercises use the coursebook’s own data: free and instant.</p>`;
  const needWrite = writing;
  host.innerHTML = `<div class="pr-ready">
    <h3>Ready to play</h3>
    <ul class="pr-facts">
      <li>${icon("book-open", "i-xs")}<b>${plural(words.length, "word")}</b>${picker.value().label ? ` · ${esc(picker.value().label)}` : ""}</li>
      <li>${icon("layers", "i-xs")}<b>${count} questions</b> · ${plural(playable.length, "kind")} of exercise · about ${minutes} min</li>
      <li>${icon("users", "i-xs")}<b>${esc(mode.label)}</b>${cls && ps.who.mode !== "solo" ? ` · ${esc(cls.name)}` : ps.who.mode === "solo" ? ` · ${esc(cls?.players.find((p) => p.id === ps.who.soloId)?.name || "Guest")}` : ""}</li>
      <li class="pr-class-line" style="--lvl:${LEVEL_COLORS[ps.levelId]}">${icon("sliders", "i-xs")}<span><b>${esc(CLASS_PROFILES[ps.levelId]?.label || "")} · Group ${info.group}</b> · ${esc(OPTIONS.support[info.support])} · ${esc(OPTIONS.focus[info.focus])}</span></li>
    </ul>
    ${aiBlock}
    ${warn.length ? `<ul class="pr-warns">${warn.map((w) => `<li>${icon("alert", "i-xs")}${esc(w)}</li>`).join("")}</ul>` : ""}
    <button type="button" class="btn ${needWrite ? "btn-magic" : "btn-primary"} btn-lg pr-play" data-act="play" ${blocked || ps.busy ? "disabled" : ""}>${needWrite ? `${icon("sparkles", "i-sm")}Write with Lingo and play` : `${icon("play", "i-sm")}Play`}</button>
    ${needWrite ? `<button type="button" class="btn btn-ghost btn-sm pr-play-free" data-act="play-free" ${blocked || freeBlocked || ps.busy ? "disabled" : ""} ${freeBlocked ? `title="These exercises need Lingo’s sentences"` : ""}>Play now without Lingo (free)</button>` : ""}
    <button type="button" class="btn btn-secondary btn-sm" data-act="save" ${words.length < 4 || !types.length || ps.busy ? "disabled" : ""}>${icon("library", "i-sm")}${ps.setId ? "Save the changes" : "Save to the Library"}</button>
  </div>`;
  renderStepper();
  renderWizNav();
}

/* ── Events ── */
async function onClick(e) {
  if (e.target.closest("[data-mk-close]")) { closeMaking("practice"); return; }
  if (e.target.closest("[data-mk-del]") && ps.setId) { deleteMade("practice", ps.setId); return; }
  const b = e.target.closest("button, [data-act]");
  if (!b || !root.contains(b)) return;
  const d = b.dataset;
  if (d.tab) { ps.tab = d.tab; playSound("select"); render(); return; }
  if (d.goStep) { goStep(Number(d.goStep)); return; }
  if (d.levelChip) { setLevel(d.levelChip); root.querySelectorAll("[data-level-chip]").forEach((x) => { const on = x.dataset.levelChip === ps.levelId; x.classList.toggle("on", on); x.setAttribute("aria-pressed", String(on)); }); playSound("select"); return; }
  if (d.groupToggle) {
    const ids = Object.entries(TYPES).filter(([, t]) => t.group === d.groupToggle).map(([id]) => id);
    const allOn = ids.every((id) => ps.types.includes(id));
    ps.types = allOn ? ps.types.filter((id) => !ids.includes(id)) : [...new Set([...ps.types, ...ids])];
    ps.preset = "custom";
    remember();
    playSound(allOn ? "remove" : "add");
    renderTypes();
    renderSide();
    return;
  }
  if (d.new) { newSetup(d.new); return; }
  if (d.playSet) { quickPlay(d.playSet); return; }
  if (d.openSet) { actions.openMade?.("practice", d.openSet); return; }
  if (d.studentClass) { ps.studentClass = d.studentClass; render(); return; }
  if (d.avatar) { pickAvatar(d.avatar); return; }
  if (d.crest != null && d.crest !== undefined && b.matches("[data-crest]")) { pickCrest(Number(d.crest)); return; }
  if (d.profile) { profileDialog(d.profile); return; }
  if (d.removeKid) { removeKid(d.removeKid); return; }
  if (d.trickyClass) { practiseTricky(d.trickyClass); return; }
  if (d.round) { roundDialog(d.round); return; }
  if (d.preset) { setPreset(d.preset); return; }
  if (d.type) { toggleType(d.type); return; }
  if (d.mode) { ps.who.mode = d.mode; remember(); playSound("select"); renderWho(); renderOpts(); renderSide(); return; }
  if (d.solo !== undefined && b.matches("[data-solo]")) { ps.who.soloId = d.solo; remember(); renderWho(); renderSide(); return; }
  if (d.present) { togglePresent(d.present); return; }
  if (d.teams) { ps.who.teamCount = Number(d.teams); const c = whoClass(); if (c) updateClass(c.id, (l) => { l.teamCount = ps.who.teamCount; }); remember(); renderWho(); return; }
  if (d.move) { moveMember(d.move); return; }
  if (d.seg) { ps.opts[d.seg] = Number(d.v); remember(); renderOpts(); renderSide(); return; }
  if (d.pace) {
    if (d.pace === "relaxed") Object.assign(ps.opts, { timer: false, hints: 3, second: true, lenient: true, lives: 0 });
    else if (d.pace === "exam") Object.assign(ps.opts, { timer: true, hints: 0, second: false, lenient: false, lives: 3 });
    else Object.assign(ps.opts, { timer: true, hints: 2, second: true, lenient: true, lives: 3 });
    remember();
    playSound("select");
    renderOpts();
    renderSide();
    return;
  }
  if (d.quickAdd) { quickAdd(d.quickAdd); return; }
  const act = d.act;
  if (!act) return;
  if (act === "continue") { ps.stage = "setup"; render(); }
  if (act === "close-set") closeMaking("practice");
  if (act === "library") actions.go("library");
  if (act === "assistant") actions.go("assistant");
  if (act === "students") { ps.stage = "hub"; ps.tab = "students"; ps.studentClass = ps.who.classId; render(); }
  if (act === "new-class") newClassDialog();
  if (act === "roster-settings") actions.openSettings?.({ tab: "students", focusKey: false });
  if (act === "delete-class") removeClass();
  if (act === "add-names") addNames();
  if (act === "mix-teams") mixTeams();
  if (act === "pages") usePages();
  if (act === "memory") { if (await askClassMemory()) { renderQuick(); } }
  if (act === "teaching") actions.openSettings?.({ tab: "teaching", levelId: ps.levelId });
  if (act === "play") play({ write: true });
  if (act === "play-free") play({ write: false });
  if (act === "save") saveCurrent({ toastIt: true });
}
function onChange(e) {
  const t = e.target;
  if (t.matches("[data-opt]")) {
    const k = t.dataset.opt;
    ps.opts[k] = t.checked;
    remember();
    if (k === "greek") { renderTypes(); }
    renderOpts();
    renderSide();
  }
  if (t.matches("[data-audio]")) {
    const k = t.dataset.audio;
    if (k === "music") savePrefs({ music: t.checked });
    if (k === "sfx") { prefs.sfx = t.checked; saveAppPrefs(); configureAudio({ sfx: t.checked }); }
    playSound(t.checked ? "toggleOn" : "toggleOff");
    renderOpts();
  }
  if (t.matches("[data-use-ai]")) { ps.useAi = t.checked; remember(); renderSide(); }
  if (t.matches("[data-level]")) { setLevel(t.value); }
  if (t.matches("[data-who-class]")) { ps.who.classId = t.value; if (t.value) setCurrentClassId(t.value); ps.who.ids = []; ps.who.soloId = ""; remember(); renderWho(); renderQuick(); renderSide(); }
  if (t.matches("[data-class-level]")) { if (updateClass(ps.studentClass, (l) => { if (t.value) l.levelId = t.value; else delete l.levelId; })) render(); }
  if (t.matches("[data-class-name]")) { const name = t.value.trim().slice(0, 30); if (name && updateClass(ps.studentClass, (l) => { l.name = name; })) render(); }
  if (t.matches("[data-records-class]")) { ps.recordsClass = t.value; render(); }
  if (t.matches("[data-pages-src]")) ps.pagesSrc = t.value;
}
function onInput(e) {
  if (e.target.matches("[data-title]")) ps.title = e.target.value;
  if (e.target.matches("[data-pages]")) ps.pages = e.target.value;
}
function onKeydown(e) {
  if (e.key === "Enter" && e.target.matches("[data-add-names]")) { e.preventDefault(); addNames(); }
  if (e.key === "Enter" && e.target.matches("[data-pages]")) { e.preventDefault(); usePages(); }
  const cur = e.target.closest?.("[data-new]");
  if (cur && ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(e.key)) {
    e.preventDefault();
    const all = [...root.querySelectorAll("[data-new]")];
    const i = all.indexOf(cur);
    const next = all[(i + (e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length];
    all.forEach((x) => { x.tabIndex = x === next ? 0 : -1; });
    next.focus();
  }
}

/* ── Setup actions ── */
function newSetup(levelId, { words = null, soloId = null, mode = null, classId = null } = {}) {
  if (ps.busy) { toast("Lingo is still writing — please wait a moment.", "warn"); return; }
  build();
  ps.setId = null;
  ps.ai = null;
  ps.title = "";
  ps.step = 1;
  rememberOpen("practice", null);
  setLevel(levelId, { render: false });
  if (classId) ps.who.classId = classId;
  if (mode) ps.who.mode = mode;
  if (soloId != null) ps.who.soloId = soloId;
  if (words?.length) picker.set({ ...picker.value(), kind: "unit", focusMode: "pick", picked: [], own: words.map((w) => ({ english: w.english || w, greek: w.greek || "" })) });
  ps.stage = "setup";
  holdMaker("practice");
  playSound("launch");
  if (state.view !== "practice") actions.go("practice", { force: true });
  else render();
}
function setLevel(levelId, { render: re = true } = {}) {
  if (!CLASS_PROFILES[levelId]) return;
  const changed = ps.levelId !== levelId;
  ps.levelId = levelId;
  if (changed || !ps.types.length) {
    if (ps.preset !== "custom") ps.types = presetTypes(ps.preset, levelId, teachingFor(levelId));
    const c = classFor(levelId, "");
    if (c?.levelId === levelId) { ps.who.classId = c.id; ps.who.ids = []; ps.who.soloId = ""; }
  }
  remember();
  if (re && ps.stage === "setup") {
    root?.querySelectorAll("[data-level-chip]").forEach((x) => { const on = x.dataset.levelChip === ps.levelId; x.classList.toggle("on", on); x.setAttribute("aria-pressed", String(on)); });
    picker.render(); renderQuick(); renderTypes(); renderWho(); renderOpts(); renderSide();
  }
}
function setPreset(id) {
  ps.preset = id;
  if (id !== "custom") ps.types = presetTypes(id, ps.levelId, teachingFor(ps.levelId));
  remember();
  playSound("select");
  renderTypes();
  renderSide();
}
function toggleType(id) {
  const on = ps.types.includes(id);
  ps.types = on ? ps.types.filter((t) => t !== id) : [...ps.types, id];
  ps.preset = "custom";
  if (!on && TYPES[id].ai === "required" && !ps.useAi) { ps.useAi = true; toast("Riddles need Lingo’s sentences — “Fresh sentences by Lingo” is now on (it shows its cost before anything is sent).", "info"); }
  remember();
  playSound(on ? "remove" : "add");
  renderTypes();
  renderSide();
}
function togglePresent(id) {
  const cls = whoClass();
  const all = (cls?.players || []).map((p) => p.id);
  const ids = new Set(ps.who.ids.length ? ps.who.ids.filter((x) => all.includes(x)) : all);
  if (ids.has(id)) ids.delete(id); else ids.add(id);
  ps.who.ids = ids.size === all.length ? [] : [...ids];
  remember();
  renderWho();
  renderSide();
}
function moveMember(id) {
  const cls = whoClass();
  if (!cls) return;
  const n = Math.max(2, Math.min(4, ps.who.teamCount || 2));
  updateClass(cls.id, (l) => { if (!l.players.some((p) => p.id === id)) return false; l.assign = { ...l.assign, [id]: ((l.assign?.[id] ?? 0) + 1) % n }; });
  playSound("pickup");
  renderWho();
}
function mixTeams() {
  const cls = whoClass();
  if (!cls) return;
  const ids = ps.who.ids.length ? ps.who.ids : cls.players.map((p) => p.id);
  updateClass(cls.id, (l) => { balanceTeams(l, ids.filter((i) => l.players.some((p) => p.id === i)), Math.max(2, Math.min(4, ps.who.teamCount || 2))); });
  sfx.whoosh?.();
  renderWho();
}
function quickAdd(kind) {
  const v = picker.value();
  const cur = v.kind === "unit" ? { bookId: v.bookId, unit: Math.min(...v.units) } : null;
  const list = kind === "due" ? dueWords(ps.levelId, cur) : kind === "tricky" ? trickyWords(whoClass()?.id) : (state.data?.lingoLauncher?.vocabulary || []);
  const own = list.map((w) => ({ english: String(w.english || "").trim(), greek: String(w.greek || "") })).filter((w) => w.english);
  if (!own.length) return;
  picker.set({ keep: true, own });
  playSound("add");
  toast(`${plural(own.length, "word")} added${kind === "due" ? " from class memory" : kind === "tricky" ? " that the class keeps missing" : " from the worksheet unit"}.`, "ok", { ms: 2600 });
  renderTypes();
  renderSide();
}
function usePages() {
  const v = picker.value();
  const bookId = v.bookId || "CPP1";
  const rows = wordsOnPages(bookId, ps.pages, { sb: ps.pagesSrc !== "wb", wb: ps.pagesSrc !== "sb" });
  if (!rows.length) { toast(`No words found on those pages of ${CPP_BOOKS[bookId]?.title || "the book"}. Choose the book above first.`, "warn"); return; }
  const units = [...new Set(rows.map((r) => r.unit))].filter((u) => u >= 1 && u <= 9).sort((a, b) => a - b);
  picker.set({ kind: "unit", bookId, units, sections: ["BQ", "A", "B", "WB", "SM"], focusMode: "pick", picked: rows.map((r) => r.english.toLowerCase()), own: v.own || [] });
  toast(`${plural(new Set(rows.map((r) => r.english.toLowerCase())).size, "word")} from ${pagesSummary(rows)}.`, "ok", { ms: 2600 });
  playSound("add");
  setTimeout(() => { renderTypes(); renderSide(); }, 60);
}

/* ── Sets ── */
function currentSet() {
  const words = chosenWords();
  const v = picker.value();
  const keep = ps.setId ? findSet(ps.setId) : null;
  return {
    id: ps.setId || `pr${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    kind: "practice",
    createdAt: keep?.createdAt || new Date().toISOString(),
    meta: { title: ps.title.trim() || autoTitle(), classProfile: ps.levelId, teachingGroup: groupFor(ps.levelId), bookTitle: v.meta?.bookTitle || "", unit: v.meta?.unit || "", label: v.label || "" },
    source: { kind: v.kind, bookId: v.bookId, units: v.units, sections: v.sections, own: v.own, topic: v.topic || "" },
    focusWords: words.map((w) => ({ english: w.english, greek: w.greek || "" })),
    words: words.map((w) => ({ english: w.english, greek: w.greek, type: w.type, emojis: w.emojis, example: w.example, collocation: w.collocation, synonyms: w.synonyms, antonyms: w.antonyms, derivatives: w.derivatives })),
    types: [...ps.types], preset: ps.preset, opts: { ...ps.opts }, who: { ...ps.who },
    ai: ps.ai, plays: keep?.plays || [], best: keep?.best || 0,
  };
}
function saveCurrent({ toastIt = false } = {}) {
  const set = currentSet();
  if (set.words.length < 4) return null;
  saveSet(set);
  ps.setId = set.id;
  rememberOpen("practice", set.id);
  if (toastIt) toast(`“${set.meta.title}” is in your Library.`, "ok", { actions: [{ label: "Open the Library", run: () => actions.go("library") }] });
  if (ps.stage === "setup") root.querySelector(".mk-acts").innerHTML = makerActsHtml("practice", { open: true });
  return set;
}
function loadSet(set, { stage = "setup" } = {}) {
  ps.setId = set.id;
  rememberOpen("practice", set.id);
  ps.levelId = CLASS_PROFILES[set.meta?.classProfile] ? set.meta.classProfile : ps.levelId;
  ps.types = (set.types || []).filter((t) => TYPES[t]);
  ps.preset = set.preset || "custom";
  ps.opts = { ...DEFAULT_OPTS, ...(set.opts || {}) };
  if (set.who) ps.who = { ...ps.who, ...set.who, ids: Array.isArray(set.who.ids) ? set.who.ids : [] };
  ps.ai = set.ai || null;
  ps.useAi = !!set.ai;
  ps.title = set.meta?.title || "";
  if (set.source?.kind) {
    // The set's own word list is what it plays: the unit with exactly those words picked, plus its own words.
    const picked = (set.words || []).map((w) => w.english.toLowerCase());
    picker.set({ kind: set.source.kind === "topic" ? "unit" : set.source.kind, bookId: set.source.bookId, units: set.source.units, sections: set.source.sections, focusMode: "pick", picked, own: set.source.own || [] });
  }
  ps.stage = stage;
}
function quickPlay(id) {
  const set = findSet(id);
  if (!set) { toast("That practice set isn’t in your Library any more.", "warn"); render(); return; }
  build();
  loadSet(set, { stage: ps.stage });
  launch(set, set.words);
}

/* ── Play ── */
async function play({ write }) {
  if (ps.busy || isPlayerOpen()) return;
  const words = chosenWords();
  if (words.length < 4) { toast("Choose at least 4 words.", "warn"); return; }
  const types = ps.types.filter((t) => TYPES[t]);
  const need = aiNeeds(types);
  const fresh = ps.ai && words.every((w) => ps.ai.words?.includes(key(w)));
  if (write && ps.useAi && need && !fresh) {
    const ok = await writeWithLingo(words, types);
    if (!ok) return;
  }
  const set = saveCurrent();
  if (set) launch(set, set.words);
}
/** The class's tricky words go to Lingo first when the list is long. */
const aiFocus = () => trickyWords(ps.who.classId, 16);
/** "About N Lingo requests (an estimate) …" — honest about parts and retries. */
function costLine(words, types) {
  const c = aiCost(words, types, { focus: aiFocus() });
  if (!c.about) return "";
  const which = c.words < words.length ? `for ${c.words} of the ${words.length} words (a round asks at most 40 questions; the class’s tricky words first)` : `for ${plural(words.length, "word")}`;
  return `About ${c.about} Lingo ${c.about === 1 ? "request" : "requests"} (an estimate) ${which}${c.about > 1 ? ", sent at the same time" : ""}. If a reply fails, Lingo tries once more on another model, so it can take up to about ${c.most}.`;
}
async function writeWithLingo(words, types) {
  const plan = aiPlan(words, types, { focus: aiFocus() });
  if (!plan?.parts.length) return true;
  const base = { levelId: ps.levelId, levelBlock: profileBlock(ps.levelId, "test"), teaching: teachingBrief(ps.levelId, "practice") };
  ps.busy = true;
  renderSide();
  const n = plan.words.length, parts = plan.parts.length;
  const stop = busyOverlay(root.querySelector(".pr-setup") || root, {
    art: "lingo-listening", title: "Lingo is writing fresh sentences…",
    steps: [[0, parts > 1 ? `Sentences for ${n} words, in ${parts} parts at once` : `Sentences for ${plural(n, "word")}`], [8, "Checking every sentence"], [20, "Almost there"]],
    note: `${parts === 1 ? "One request" : `${parts} small requests`}. Anything that doesn’t pass the checks is replaced by the coursebook’s own sentences.`,
  });
  let ready = 0, done = 0, firstError = null;
  const perWord = plan.parts.filter((p) => p.sets !== "only").reduce((a, p) => a + p.words.length, 0);
  const show = () => stop.progress?.(perWord ? `${ready} of ${perWord} words ready` : "", (done / parts) * 0.95 + 0.02);
  show();
  const runPart = async (part) => {
    try {
      const prompt = practicePrompt(part.words, types, { ...base, sets: part.sets, memory: classMemoryBrief(ps.levelId, part.words) });
      if (!prompt) return null;
      const merged = mergeAi(await askAi(prompt.system, prompt.user), part.words, { levelId: ps.levelId });
      if (part.sets !== "only") ready += part.words.length;
      return merged;
    } catch (e) {
      firstError = firstError || e;
      return null;
    } finally {
      done++;
      show();
    }
  };
  // AI_PARALLEL parts at a time; a part that fails leaves its words to the coursebook, the rest still count.
  const results = new Array(parts);
  let next = 0;
  const lane = async () => { while (next < parts) { const i = next++; results[i] = await runPart(plan.parts[i]); } };
  try {
    await Promise.all(Array.from({ length: Math.min(AI_PARALLEL, parts) }, lane));
    if (firstError && !results.some(Boolean)) throw firstError;
    const merged = joinAi(results);
    if (!merged.kept) throw new Error("Lingo’s sentences didn’t pass the checks — try again, or play without them.");
    ps.ai = { byWord: { ...(ps.ai?.byWord || {}), ...merged.byWord }, sets: merged.sets, words: words.map(key), at: new Date().toISOString() };
    const missed = results.filter((r) => !r).length;
    toast(`Lingo wrote ${plural(merged.kept, "item")}${merged.dropped ? ` (${merged.dropped} didn’t pass the checks and were left out)` : ""}${missed ? `. ${missed === 1 ? "One part" : `${missed} parts`} didn’t come back; those words use the coursebook’s sentences` : ""}.`, missed ? "info" : "ok", { ms: 4200 });
    return true;
  } catch (e) {
    aiErrorToast(e);
    return false;
  } finally {
    stop();
    ps.busy = false;
    if (root?.isConnected) { renderTypes(); renderSide(); }
  }
}

/** Play a set (or a list of words with the set's settings). */
function launch(set, words, { focus = [], title = "" } = {}) {
  const deck = words.map((w) => ({ ...w, english: w.english }));
  const opts = { ...DEFAULT_OPTS, ...(set.opts || ps.opts) };
  const levelId = set.meta?.classProfile || ps.levelId;
  const support = teachingFor(levelId).support;
  const types = (set.types || ps.types).filter((t) => TYPES[t]);
  const count = opts.count || Math.max(6, deck.length);
  const items = buildRound(deck, { types, count, levelId, greek: opts.greek == null ? greekDefault(levelId) : !!opts.greek, ai: set.ai?.byWord || null, aiSets: set.ai?.sets || null, seed: Date.now(), focus, support });
  if (!items.length) { toast("These words can’t make any of the chosen exercises — add some kinds or more words.", "warn"); return; }
  const who = { ...(set.who || ps.who) };
  const cls = loadClasses().find((c) => c.id === who.classId) || null;
  if ((who.mode === "players" || who.mode === "teams") && !(cls?.players?.length)) { toast("That class has no children yet — choose “Whole class” or add names.", "warn"); return; }
  if (who.mode === "teams" && cls) { fillTeams(cls, (who.ids.length ? who.ids : cls.players.map((p) => p.id)), Math.max(2, Math.min(4, who.teamCount || 2))); cls.teamCount = who.teamCount; updateClass(cls.id, (l) => { l.assign = { ...l.assign, ...cls.assign }; l.teamCount = cls.teamCount; }); }
  const multi = who.mode === "players" || who.mode === "teams";
  openPlayer({
    set: { id: set.id, title: title || set.meta?.title || "Practice", levelId, units: unitsOf(set) },
    items,
    who: { ...who, cls, ids: who.ids, soloId: who.soloId },
    opts: { ...opts, greek: opts.greek == null ? greekDefault(levelId) : !!opts.greek, lives: multi ? 0 : opts.lives, auto: opts.auto && !multi, support },
    picture: (t) => actions.picture?.(t) || esc(t),
    prefs: { sfx: prefs.sfx, tts: prefs.tts },
    onPrefs: ({ sfx: on, tts }) => { prefs.sfx = on; prefs.tts = tts; saveAppPrefs(); },
    onClose: () => { if (state.view === "practice") render(); },
    onAgain: () => launch(findSet(set.id) || set, words, { focus, title }),
    onMissed: (missed) => {
      const keys = new Set(missed.map(key));
      const sub = deck.filter((w) => keys.has(key(w)));
      if (sub.length) launch(set, sub.length >= 4 ? sub : [...sub, ...deck.filter((w) => !keys.has(key(w))).slice(0, 4 - sub.length)], { focus: missed, title: "Missed words" });
    },
  });
}
function unitsOf(set) {
  const s = set.source || {};
  return s.kind === "unit" && s.bookId ? (s.units || []).map((u) => `${s.bookId}|${u}`) : [];
}

/* ── Students: classes, names, animals, crests ── */
function newClassDialog() {
  openDialog({
    title: "New class", subtitle: "First names only. You can add more any time.", iconName: "users",
    body: `<label class="field"><span class="label">Class name</span><input class="input" data-nc-name placeholder="e.g. B Senior · Tuesday" maxlength="30" /></label>
      <label class="field"><span class="label">Level</span><select class="select" data-nc-level><option value="">Any level</option>${LEVELS.map((l) => `<option value="${l}" ${l === ps.levelId ? "selected" : ""}>${esc(CLASS_PROFILES[l].label)}</option>`).join("")}</select></label>
      <label class="field"><span class="label">Children</span><textarea class="input" data-nc-names rows="4" placeholder="Maria, Nikos, Eleni…"></textarea></label>`,
    foot: `<button class="btn btn-secondary" data-close>Cancel</button><button class="btn btn-primary" data-nc-ok>${icon("plus", "i-sm")}Create</button>`,
    onMount(panel, close) {
      panel.querySelector("[data-nc-name]").focus();
      panel.querySelector("[data-nc-ok]").onclick = () => {
        const name = panel.querySelector("[data-nc-name]").value.trim() || `${CLASS_PROFILES[panel.querySelector("[data-nc-level]").value]?.label || "My"} class`;
        const cls = createClass(name, { names: panel.querySelector("[data-nc-names]").value, levelId: panel.querySelector("[data-nc-level]").value });
        ps.studentClass = cls.id;
        if (!ps.who.classId) ps.who.classId = cls.id;
        close();
        playSound("success");
        toast(`“${cls.name}” is ready${cls.players.length ? ` with ${plural(cls.players.length, "child", "children")}` : ""}.`, "ok");
        render();
      };
    },
  });
}
function addNames() {
  const input = root.querySelector("[data-add-names]");
  if (!input || !parseNames(input.value).length) return;
  let added = [];
  if (!updateClass(ps.studentClass, (l) => { added = addNamesTo(l, input.value); })) return;
  input.value = "";
  playSound("add");
  toast(added.length ? `${plural(added.length, "child", "children")} added.` : "They are already in the class.", added.length ? "ok" : "info", { ms: 2200 });
  render();
  root.querySelector("[data-add-names]")?.focus();
}
async function removeKid(id) {
  const cls = loadClasses().find((c) => c.id === ps.studentClass);
  const p = cls?.players.find((x) => x.id === id);
  if (!p) return;
  const ok = await confirmDialog({ title: `Remove ${p.name}?`, body: "They leave this class in Practice and the Lingo Arcade. The rounds they already played stay in Records.", okLabel: "Remove" });
  if (!ok) return;
  // Remove from the class as it is now: a child added on another computer while the question was open stays.
  updateClass(cls.id, (l) => { if (!l.players.some((x) => x.id === id)) return false; removePlayer(l, id); });
  render();
}
async function removeClass() {
  const cls = loadClasses().find((c) => c.id === ps.studentClass);
  if (!cls) return;
  const ok = await confirmDialog({ title: `Delete “${cls.name}”?`, body: `The class and its ${plural(cls.players.length, "child", "children")} are removed from Practice and the Lingo Arcade. The rounds already played stay in Records.`, okLabel: "Delete the class" });
  if (!ok) return;
  deleteClass(cls.id);
  ps.studentClass = "";
  if (ps.who.classId === cls.id) ps.who.classId = "";
  remember();
  render();
}
function overlayHost(cls, open) {
  const host = document.createElement("div");
  host.className = "arcade pr-pick-host";
  document.getElementById("overlayRoot").append(host);
  const picker2 = open(host);
  const watch = new MutationObserver(() => { if (!host.querySelector(".avp")) { watch.disconnect(); host.remove(); render(); } });
  watch.observe(host, { childList: true });
  return picker2;
}
function pickAvatar(playerId) {
  const cls = loadClasses().find((c) => c.id === ps.studentClass);
  if (!cls) return;
  overlayHost(cls, (host) => openAvatarPicker({ root: host, cls, playerId, sfx, esc, onChange(patch, pid) { updateClass(cls.id, (l) => { const pl = l.players.find((x) => x.id === pid); if (!pl) return false; Object.assign(pl, patch); }); } }));
}
function pickCrest(i) {
  const cls = loadClasses().find((c) => c.id === ps.studentClass);
  if (!cls) return;
  overlayHost(cls, (host) => openCrestPicker({ root: host, cls, teamIndex: i, sfx, esc, teamName: (k) => cls.teamNames?.[k] || TEAM_PRESETS[k].name, onRename(k, name) { cls.teamNames = cls.teamNames || []; cls.teamNames[k] = name; updateClass(cls.id, (l) => { l.teamNames[k] = name; }); }, onChange(patch) { updateClass(cls.id, (l) => { setTeamCrest(l, i, patch); }); } }));
}
function practiseTricky(classId) {
  const cls = loadClasses().find((c) => c.id === classId);
  const words = trickyWords(classId, 16);
  if (words.length < 1) return;
  newSetup(cls?.levelId || ps.levelId, { words, classId, mode: ps.who.mode === "solo" ? "class" : ps.who.mode });
}
function profileDialog(id) {
  const cls = loadClasses().find((c) => c.players.some((p) => p.id === id));
  const p = cls?.players.find((x) => x.id === id);
  if (!p) return;
  const r = progressOf(id);
  const lv = levelOf(r.xp);
  const look = playerLook(cls, p);
  const weak = weakWords(r, 12);
  const rounds = history().filter((h) => h.people?.some((x) => x.id === id)).slice(0, 8);
  openDialog({
    title: p.name, subtitle: `${cls.name} · Level ${lv.level} · ${lv.title}`, size: "daily",
    body: `<div class="pr-prof">
      <div class="pr-prof-head">${avatarDisc(look.emoji, look.color, { cls: "lg" })}<div><b>${r.xp} XP</b><span class="pr-xp big"><i style="width:${Math.round(lv.share * 100)}%"></i></span><small>${lv.need - lv.into} XP to level ${lv.level + 1}</small></div>
        <div class="pr-kid-stats"><span><b>${r.rounds}</b><small>rounds</small></span><span><b>${r.answered ? Math.round((r.right / r.answered) * 100) : 0}%</b><small>right</small></span><span><b>${r.bestStreak}</b><small>best streak</small></span><span><b>${masteredCount(r)}</b><small>words mastered</small></span></div></div>
      <h4>Trophies</h4><div class="pr-cabinet small">${Object.entries(TROPHIES).map(([t, x]) => `<div class="pr-cab${r.trophies[t] ? "" : " locked"}" title="${esc(x.how)}">${trophyBadge(t, { size: 40, locked: !r.trophies[t] })}<b>${esc(x.name)}</b><small>${r.trophies[t] ? esc(new Date(r.trophies[t]).toLocaleDateString("en-GB", { day: "numeric", month: "short" })) : esc(x.how)}</small></div>`).join("")}</div>
      <h4>Tricky words</h4>${weak.length ? `<div class="pr-chips">${weak.map((w) => `<span class="pr-chip">${esc(w.english)}<small>${w.right}✓ ${w.wrong}✗</small></span>`).join("")}</div>` : `<p class="pr-muted">None yet — great!</p>`}
      ${rounds.length ? `<h4>Latest rounds</h4><ul class="pr-prof-rounds">${rounds.map((h) => { const me = h.people.find((x) => x.id === id); return `<li><b>${esc(h.title)}</b><span>${esc(timeAgo(h.at))} · ${me.right}/${me.answered} right · ${me.points} points${me.place && h.people.length > 1 ? ` · place ${me.place}` : ""}</span></li>`; }).join("")}</ul>` : ""}
    </div>`,
    foot: `<button class="btn btn-secondary" data-close>Close</button>${weak.length ? `<button class="btn btn-primary" data-prof-practise>${icon("target", "i-sm")}Practise ${esc(p.name)}’s tricky words</button>` : ""}`,
    onMount(panel, close) {
      panel.querySelector("[data-prof-practise]")?.addEventListener("click", () => { close(); newSetup(cls.levelId || ps.levelId, { words: weak, classId: cls.id, mode: "solo", soloId: id }); });
    },
  });
}
function roundDialog(id) {
  const h = history().find((x) => x.id === id);
  if (!h) return;
  openDialog({
    title: h.title, subtitle: `${new Date(h.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}${h.className ? ` · ${h.className}` : ""}`, size: "daily",
    body: `<div class="pr-round-detail">
      <p><b>${h.right} of ${h.answered} right</b> · ${h.score} points · ${"★".repeat(h.stars)}${"☆".repeat(3 - h.stars)}${h.finished ? "" : " · stopped early"}</p>
      ${h.teams?.length ? `<h4>Teams</h4><ol class="pr-board">${[...h.teams].sort((a, b) => b.points - a.points).map((t, i) => `<li><span class="pr-rank r${i + 1}">${i + 1}</span><span class="pr-board-t"><b>${esc(t.emoji || "")} ${esc(t.name)}</b></span><b class="pr-board-xp">${t.points}</b></li>`).join("")}</ol>` : ""}
      <h4>Players</h4><ol class="pr-board">${(h.people || []).map((p) => `<li><span class="pr-rank r${p.place}">${p.place}</span>${avatarDisc(p.avatar || "⭐", p.color || "#fbbf24")}<span class="pr-board-t"><b>${esc(p.name)}</b><small>${p.right}/${p.answered} right${p.bestStreak >= 3 ? ` · 🔥${p.bestStreak}` : ""}${p.trophies?.length ? ` · ${p.trophies.map((t) => TROPHIES[t]?.icon || "").join("")}` : ""}</small></span><b class="pr-board-xp">${p.points}</b></li>`).join("")}</ol>
      ${h.missed?.length ? `<h4>Missed words</h4><div class="pr-chips">${h.missed.map((m) => `<span class="pr-chip">${esc(m.english)}${m.missed > 1 ? `<small>×${m.missed}</small>` : ""}</span>`).join("")}</div>` : ""}
      <p class="pr-muted">Exercises: ${esc(h.types.map((t) => TYPES[t]?.name || t).join(", "))}</p></div>`,
    foot: `<button class="btn btn-ghost danger" data-del-round>${icon("trash", "i-sm")}Delete</button><button class="btn btn-secondary" data-csv>${icon("download", "i-sm")}Save as CSV</button>${h.missed?.length ? `<button class="btn btn-primary" data-again-missed>${icon("target", "i-sm")}Practise the missed words</button>` : ""}`,
    onMount(panel, close) {
      panel.querySelector("[data-del-round]").onclick = () => { removeHistory(h.id); close(); render(); };
      panel.querySelector("[data-csv]").onclick = () => {
        const rec = { game: "Practice", title: h.title, className: h.className, date: h.at, mode: h.mode, players: (h.people || []).map((p) => ({ name: p.name, points: p.points, right: p.right, answered: p.answered })), teams: (h.teams || []).map((t) => ({ name: t.name, points: t.points })), missed: (h.missed || []).map((m) => m.english) };
        const blob = new Blob([resultsCsv(rec)], { type: "text/csv;charset=utf-8" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = resultsFileName(rec);
        document.body.append(a);
        a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      };
      panel.querySelector("[data-again-missed]")?.addEventListener("click", () => {
        close();
        const set = findSet(h.setId);
        newSetup(set?.meta?.classProfile || h.levelId || ps.levelId, { words: h.missed.map((m) => ({ english: m.english })), classId: h.classId || null });
      });
    },
  });
}

/* ── From elsewhere in the app ── */
/** The assistant, Today's teaching, the Library or a worksheet: a practice for these words and this class. */
export function startPractice({ levelId = ps.levelId, words = [], source = null, mode = null, title = "", preset = null, count = null, useAi = null, play: playNow = false } = {}) {
  build();
  newSetup(levelId, { words: source ? null : words, mode });
  if (source) picker.set({ ...source, own: [...(source.own || []), ...words.map((w) => ({ english: w.english || w, greek: w.greek || "" }))] });
  if (title) ps.title = title;
  if (preset && PRESETS.some((p) => p.id === preset)) { ps.preset = preset; ps.types = presetTypes(preset, ps.levelId, teachingFor(ps.levelId)); }
  if (count != null) ps.opts.count = COUNTS.some(([n]) => n === count) ? count : COUNTS.reduce((b, [n]) => (n && Math.abs(n - count) < Math.abs(b - count) ? n : b), 15);
  if (useAi != null) ps.useAi = !!useAi;
  if (preset || count != null || useAi != null) remember();
  if (ps.stage === "setup" && root?.isConnected) setTimeout(() => { renderQuick(); renderTypes(); renderOpts(); renderSide(); const t = root.querySelector("[data-title]"); if (t) t.value = ps.title; }, 50);
  if (playNow) setTimeout(() => play({ write: false }), 120);
}
export const practiceBusy = () => ps.busy;
export { cleanRecord as _cleanRecord, allProgress as _allProgress, reviewWords as _reviewWords };
/** Play a saved set straight away (Library, Home). */
export const playPracticeSet = (id) => quickPlay(id);
